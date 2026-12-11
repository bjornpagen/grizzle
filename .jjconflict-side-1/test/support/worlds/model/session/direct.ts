import { Array as Arr, Option, Record, String as Str } from "effect"
import type { LawId } from "#compiler/core/ids.ts"
import { type HostLaw, isRange, sameValue, selected, valueText } from "#test/support/laws/model.ts"
import {
	entryRows,
	evaluateRules,
	fieldDomain,
	isMember,
	writableSupplier
} from "#test/support/worlds/model/host.ts"
import { rosterMembers } from "#test/support/worlds/model/rosters.ts"
import { keyShown } from "#test/support/worlds/model/session/catalog.ts"

import {
	type CheckedField,
	checkLaws,
	domainLawKey,
	encodingState,
	factCells,
	installedCheck,
	type LawDomain,
	lawDomainOf,
	rowFault
} from "#test/support/worlds/model/session/domains.ts"

import {
	brokenAt,
	commitRefusals,
	type Refusal,
	statementRefusals
} from "#test/support/worlds/model/session/laws.ts"

import {
	boundContexts,
	closedDirect,
	directSessionAt,
	entryContexts,
	roleEntryOf,
	factsIn,
	loginOf,
	occurrenceContexts,
	relationSpecOf,
	roleOf,
	isClosedRoster,
	readsWholes,
	seenThrough,
	wholesStand,
	withSession
} from "#test/support/worlds/model/session/state.ts"

import {
	filterReadsStored,
	installedWrite,
	keysOf,
	membershipOf,
	probeOf,
	deletable,
	updatableFields,
	type Written,
	writtenNamed
} from "#test/support/worlds/model/session/writes.ts"

import type {
	ActionOutcome,
	BaseSpec,
	Branch,
	ClaimRefusal,
	ClaimsRead,
	ClaimsSetting,
	ContextRefusal,
	DirectSessionState,
	DirectStart,
	DirectStatement,
	EntrySpec,
	FieldDomain,
	FieldSpec,
	HostFact,
	HostState,
	InstallSpec,
	InstalledNames,
	Isolation,
	ModelState,
	Occurrence,
	RoleRef,
	RoleSpec,
	Rule,
	Source,
	SqlState,
	HostValue,
	Observation,
	RefusedClaim,
	ViewFilter,
	Witness,
	WorldFunction
} from "#test/support/worlds/model/types.ts"

import { regex } from "arkregex"
/** Whether two refused claims meet a read alike: one SQLSTATE, or one law domain's CHECK. */
const sameRefusal = (a: RefusedClaim, b: RefusedClaim): boolean =>
	a.kind === "state"
		? b.kind === "state" && a.sqlstate === b.sqlstate
		: b.kind === "check" && domainLawKey(a.domain) === domainLawKey(b.domain)

/**
 * What a read refused by a claim answers: its SQLSTATE alone, or 23514 on its law domain's CHECK law, the witness
 * withheld, since a domain's CHECK reports no key.
 */
const claimRefusal = (names: InstalledNames, refusal: RefusedClaim): ActionOutcome =>
	refusal.kind === "state"
		? { kind: "refused", sqlstate: refusal.sqlstate }
		: {
				kind: "law-refused",
				sqlstate: "23514",
				laws: checkLaws(names, refusal.domain),
				witness: { kind: "withheld" }
			}

/** The refusal a read of a context meets as it reads one of its refusals: other keys' 22P02, or a claim's own. */
const contextRefused = (refusal: ContextRefusal): RefusedClaim =>
	refusal.kind === "keys" ? { kind: "state", sqlstate: "22P02" } : refusal.refusal

/**
 * The claims a session reads when its setting holds no claims document: none, every read of a claim refused, whether
 * the setting was never set, emptied by its transaction's end or set to a text that is no document
 * (sql/print.ts claimsDocument).
 */
const unreadable: ClaimsRead = { kind: "unreadable" }

/** JSON's insignificant whitespace (RFC 8259): space, tab, line feed and carriage return. */
const isJsonSpace = (code: number): boolean =>
	code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d

/** The character a two-character JSON escape stands for, by the character after the backslash; none for no escape. */
const jsonEscapes: Record.ReadonlyRecord<string, string> = {
	'"': '"',
	"\\": "\\",
	"/": "/",
	b: "\b",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t"
}

/**
 * A claims document as PostgreSQL's context source admits a setting (claimsDocument, contextClaims): a JSON object
 * without a repeated key, every member an object without a repeated key, every value of which is a string jsonb's input
 * takes (no lone surrogate, no `\u0000` escape), its members and their values by key; none for any other text, invalid
 * JSON included. A repeated key is judged after de-escaping, as PostgreSQL's unique-key check and jsonb compare keys.
 */
const claimsDocumentOf = (
	text: string
): Option.Option<ReadonlyMap<string, ReadonlyMap<string, string>>> => {
	let at = 0
	const skip = (): void => {
		while (Option.exists(Str.charCodeAt(at)(text), isJsonSpace)) {
			at += 1
		}
	}
	const take = (punctuation: string): boolean => {
		skip()
		if (text[at] !== punctuation) {
			return false
		}
		at += 1
		return true
	}
	const string = (): string | undefined => {
		if (!take('"')) {
			return undefined
		}
		let out = ""
		for (;;) {
			const code = Str.charCodeAt(at)(text)
			if (Option.isNone(code) || code.value < 0x20) {
				return undefined
			}
			if (code.value === 0x22) {
				at += 1
				return out.isWellFormed() ? out : undefined
			}
			if (code.value !== 0x5c) {
				out += String.fromCharCode(code.value)
				at += 1
				continue
			}
			const escape = text[at + 1]
			if (escape === "u") {
				const hex = Str.slice(at + 2, at + 6)(text)
				if (!regex("^[0-9a-fA-F]{4}$").test(hex) || Number.parseInt(hex, 16) === 0) {
					return undefined
				}
				out += String.fromCharCode(Number.parseInt(hex, 16))
				at += 6
				continue
			}
			const escaped = escape === undefined ? Option.none() : Record.get(jsonEscapes, escape)
			if (Option.isNone(escaped)) {
				return undefined
			}
			out += escaped.value
			at += 2
		}
	}
	const object = <V>(value: () => V | undefined): ReadonlyMap<string, V> | undefined => {
		if (!take("{")) {
			return undefined
		}
		const members = new Map<string, V>()
		if (take("}")) {
			return members
		}
		for (;;) {
			const key = string()
			if (key === undefined || members.has(key) || !take(":")) {
				return undefined
			}
			const member = value()
			if (member === undefined) {
				return undefined
			}
			members.set(key, member)
			if (take("}")) {
				return members
			}
			if (!take(",")) {
				return undefined
			}
		}
	}
	const document = object(() => object(string))
	skip()
	return document === undefined || at !== text.length ? Option.none() : Option.some(document)
}

/** What PostgreSQL makes of one hand-set claim as a context source casts it to its field's type. */
type ClaimCast =
	| { readonly kind: "value"; readonly value: HostValue }
	| { readonly kind: "refused"; readonly refusal: RefusedClaim }

/** The spellings PostgreSQL's boolean input reads as true; every other spelling it admits is false. */
const TRUE_SPELLINGS: ReadonlyArray<string> = [
	"t",
	"tr",
	"tru",
	"true",
	"y",
	"ye",
	"yes",
	"on",
	"1"
]

/** A uuid's text as PostgreSQL prints it: lower case, its 32 digits in groups of 8, 4, 4, 4 and 12. */
const canonicalUuid = (text: string): string => {
	const digits = Str.toLowerCase(
		Arr.join(
			Arr.filter(Arr.fromIterable(Str.trim(text)), (ch) => ch !== "{" && ch !== "}" && ch !== "-"),
			""
		)
	)
	const at = (from: number, to: number): string => Str.slice(from, to)(digits)
	return `${at(0, 8)}-${at(8, 12)}-${at(12, 16)}-${at(16, 20)}-${at(20, 32)}`
}

/** An integer's text as the model holds it: a number, or past the safe integers its decimal text. */
const integerValue = (text: string): HostValue => {
	const exact = BigInt(Str.trim(text))
	return exact >= BigInt(Number.MIN_SAFE_INTEGER) && exact <= BigInt(Number.MAX_SAFE_INTEGER)
		? Number(exact)
		: exact.toString()
}

/**
 * A hand-set claim cast to its field's type (docs/access.md "Direct SQL access"): its base type's input first, 22P02 for a
 * text that is no value of it (not a uuid, not an integer, not a boolean) and 22003 for an integer past its range;
 * then its refinement, its law domain's CHECK for a value its domain or pattern refuses, a bare 23514 where that
 * CHECK states no law (a pattern only context fields carry, which types no stored field). A closed id's claim is its
 * handle's code, a smallint its roster's domain admits only where the installation's codes hold a live handle (23514
 * otherwise).
 */
const claimCast = (
	base: BaseSpec,
	domain: FieldDomain,
	names: InstalledNames,
	text: string
): ClaimCast => {
	const refused = (sqlstate: ClaimRefusal): ClaimCast => ({
		kind: "refused",
		refusal: { kind: "state", sqlstate }
	})
	const checked = (law: LawDomain): ClaimCast =>
		installedCheck(names, law) === undefined
			? refused("23514")
			: { kind: "refused", refusal: { kind: "check", domain: law } }
	const codes = names.codes
	switch (domain.kind) {
		case "text":
			return domain.matcher.test(text) ? { kind: "value", value: text } : checked(domain)
		case "uuid": {
			const fault = literalFault(base, domain, text)
			return fault === undefined ? { kind: "value", value: canonicalUuid(text) } : refused(fault)
		}
		case "integer": {
			const fault = literalFault(base, domain, text)
			return fault === undefined ? { kind: "value", value: integerValue(text) } : refused(fault)
		}
		case "domain": {
			const fault = literalFault(base, domain, text)
			if (fault !== undefined) {
				return refused(fault)
			}
			const n = BigInt(Str.trim(text))
			return n < BigInt(domain.min) || n > BigInt(domain.max)
				? checked(domain)
				: { kind: "value", value: integerValue(text) }
		}
		case "boolean": {
			const fault = literalFault(base, domain, text)
			return fault === undefined
				? { kind: "value", value: Arr.contains(TRUE_SPELLINGS, caseFolded(Str.trim(text))) }
				: refused(fault)
		}
		case "handle": {
			const fault = literalFault(base, { kind: "integer", bits: 16 }, text)
			if (fault !== undefined) {
				return refused(fault)
			}
			const handle = codes[domain.closed]?.[Number(Str.trim(text))]
			return handle === undefined || handle === ""
				? refused("23514")
				: { kind: "value", value: handle }
		}
		case "range":
			throw new Error(`a context field of a ${domain.kind}, which no context declares`)
	}
}

/**
 * The SQLSTATE a refused claim met where `observation` is its refusal (claimRefusal): its own, or its law domain's
 * CHECK's 23514 on the domain's law; none for any other answer.
 */
const metBy = (
	names: InstalledNames,
	refusal: RefusedClaim,
	observation: Observation
): ClaimRefusal | undefined => {
	switch (refusal.kind) {
		case "state":
			return observation.kind === "refused" && observation.sqlstate === refusal.sqlstate
				? refusal.sqlstate
				: undefined
		case "check":
			return observation.kind === "law-refused" &&
				Arr.every(checkLaws(names, refusal.domain), (law) => Arr.contains(observation.laws, law))
				? "23514"
				: undefined
	}
}

/**
 * The columns a direct writer's INSERT ... ON CONFLICT DO UPDATE sets on the stored row it meets (execute/direct.ts
 * onConflictSql): each field the fact states outside every key, or, where it states none, its primary key's fields, which
 * it sets to the proposed row's.
 */
export const onConflictSets = (
	base: BaseSpec,
	relation: string,
	fact: HostFact
): ReadonlyArray<string> => {
	const keyed = new Set(keysOf(base, relation).flat())
	const payload = Arr.filter(Record.keys(fact), (f) => !keyed.has(f))
	return payload.length > 0 ? payload : (relationSpecOf(base, relation)?.key ?? [])
}

/** One hand-set claim's fault an answer refused: its context and field, the field's domain, and the SQLSTATE it met. */
interface ClaimFault {
	readonly context: string
	readonly field: string
	readonly domain: FieldDomain
	readonly sqlstate: ClaimRefusal
}

/**
 * Every refused claim of a session's claims (ClaimsRead) that `observation` is the refusal of (metBy), of the contexts
 * whose member holds exactly their fields: none for a setting that holds no claims document.
 */
export const handSetFaults = (
	names: InstalledNames,
	read: ClaimsRead,
	observation: Observation
): ReadonlyArray<ClaimFault> =>
	read.kind === "unreadable"
		? []
		: Arr.flatMap([...read.refused], ([context, refusals]) =>
				Arr.flatMap(refusals, (r): ReadonlyArray<ClaimFault> => {
					if (r.kind === "keys") {
						return []
					}
					const sqlstate = metBy(names, r.refusal, observation)
					return sqlstate === undefined
						? []
						: [{ context, field: r.field, domain: r.domain, sqlstate }]
				})
			)

/**
 * The claims PostgreSQL reads from a setting's text: the empty text and a text that is no claims document hold no
 * document (claimsDocument), so every read of a claim refuses; a claims document holds, for each context of the
 * installation it has a member for, the context's fact where the member holds exactly the context's fields and each
 * value casts to its field's type (claimCast), or else the refusals a read of the context meets: other keys
 * (contextClaims), each value's own refusal otherwise, any of which the read may meet first. A member of no context of
 * the installation is never read.
 */
const textRead = (base: BaseSpec, names: InstalledNames, text: string): ClaimsRead => {
	const document = text === "" ? Option.none() : claimsDocumentOf(text)
	if (Option.isNone(document)) {
		return unreadable
	}
	const facts: Array<readonly [string, HostFact]> = []
	const refused = new Map<string, Arr.NonEmptyReadonlyArray<ContextRefusal>>()
	for (const context of base.contexts) {
		const member = document.value.get(context.name)
		if (member === undefined) {
			continue
		}
		const cells = Arr.flatMap(context.fields, (field) => {
			const claim = member.get(field.name)
			return claim === undefined ? [] : [{ field, claim }]
		})
		if (cells.length !== context.fields.length || member.size !== context.fields.length) {
			refused.set(context.name, [{ kind: "keys" }])
			continue
		}
		const casts = Arr.map(cells, ({ field, claim }) => ({
			field,
			cast: claimCast(base, field.domain, names, claim)
		}))
		const [fault, ...faults] = Arr.flatMap(
			casts,
			({ field, cast }): ReadonlyArray<ContextRefusal> =>
				cast.kind === "refused"
					? [{ kind: "claim", field: field.name, domain: field.domain, refusal: cast.refusal }]
					: []
		)
		if (fault !== undefined) {
			refused.set(context.name, [fault, ...faults])
			continue
		}
		facts.push([
			context.name,
			Record.fromEntries(
				Arr.flatMap(casts, ({ field, cast }) =>
					cast.kind === "value" ? [[field.name, cast.value] as const] : []
				)
			)
		])
	}
	return { kind: "document", facts: Record.fromEntries(facts), refused }
}

/**
 * What PostgreSQL reads from a setting, parsed once where the setting enters the session (a `set-claims` statement):
 * facts are a claims document of themselves; a text is read as textRead reads it. The base and the roster codes it is
 * read under hold for the transaction's life, since a migration never runs while a direct writer's transaction is open
 * (session/migrate.ts migrateBranches).
 */
const settingRead = (base: BaseSpec, names: InstalledNames, setting: ClaimsSetting): ClaimsRead =>
	setting.kind === "facts"
		? { kind: "document", facts: setting.facts, refused: new Map() }
		: textRead(base, names, setting.text)

/** The claims a session reads: no document before it set any, else the read its setting was parsed to as it entered. */
const claimsRead = (session: DirectSessionState): ClaimsRead =>
	session.claims.kind === "none" ? unreadable : session.claims.read

/** The role a direct writer has taken on, or undefined while it acts as its login. */
const currentRole = (state: ModelState, session: DirectSessionState): RoleSpec | undefined =>
	session.current.kind === "role" ? roleOf(state.install, session.current.role) : undefined

/** Whether an entry is a closed roster held whole, which has no view: every query reads its facts as literals. */
const closedWhole = (install: InstallSpec, entry: EntrySpec): boolean =>
	entry.kind === "whole" && isClosedRoster(install.base, entry.relation)

/** Whether a role holds a relation whole, as the grants of its whole view read: a whole entry of it, no closed
 * roster's, which has no view. */
const holdsWhole = (install: InstallSpec, role: RoleSpec | undefined, relation: string): boolean =>
	role !== undefined &&
	Arr.some(
		Record.values(role.entries),
		(e) => e.kind === "whole" && e.relation === relation && !closedWhole(install, e)
	)

/**
 * When a judgment of a row reads the claims, as PostgreSQL plans it: never (the rule reads no context); first, before
 * anything can drop the row, so every plan reads them once a row is judged; or after joins and conditions a plan may run
 * first, so a plan that drops the row before them reads no claim (checked on the dev cluster: Note's policy, whose
 * filter function joins Doc, refused malformed claims over an empty Doc at the suites' table sizes, and judged the row
 * without them, 42501, under statistics of 200000 Doc rows).
 */
type ClaimsOrder = "none" | "first" | "planned"

/**
 * The order in which a rule judging one row reads the claims (ClaimsOrder), the row read at its occurrence `row` (a
 * policy's, filter function's or key probe's VALUES of the row; a view's scan of its one stored relation): first exactly
 * when the rule reads a context and, beside the row's occurrence, matches or negates nothing but contexts, and restricts
 * that occurrence by nothing the claims take no part in (a literal or a repeated variable in it, a comparison of its own
 * terms and literals), so the row's side holds the row whatever is stored and every plan joins it to the claims.
 */
const claimsOrder = (rule: Rule, row: number): ClaimsOrder => {
	if (entryContexts({ kind: "query", rules: [rule] }).size === 0) {
		return "none"
	}
	const own = rule.matches[row]
	const others = [...Arr.remove(rule.matches, row), ...rule.negations.flat()]
	if (own === undefined || !Arr.every(others, (o) => o.source.kind === "context")) {
		return "planned"
	}
	const terms = Record.values(own.fields)
	const ownVars = Arr.flatMap(terms, (t) => (t.kind === "var" ? [t.name] : []))
	const restricted =
		Arr.some(terms, (t) => t.kind === "literal") ||
		new Set(ownVars).size < ownVars.length ||
		Arr.some(rule.comparisons, (c) =>
			Arr.every(
				[c.left, c.right],
				(t) => t.kind === "literal" || (t.kind === "var" && ownVars.includes(t.name))
			)
		)
	return restricted ? "planned" : "first"
}

/**
 * Row security as a role meets it on a table: `open` where it admits every row (the table has none enabled, since no
 * role of the installation writes it through a query entry, or the role's policy is a whole entry's); the membership of
 * the query entry the role's policy is defined by; or `none` where it is enabled and the role holds no policy on the
 * table (it writes the table through no entry, so only a tampered grant reaches it), so no row is the role's.
 */
type Policy =
	| { readonly kind: "open" }
	| {
			readonly kind: "membership"
			readonly role: string
			readonly entry: string
			readonly claims: ClaimsOrder
			/** The contexts the membership reads. */
			readonly contexts: ReadonlySet<string>
	  }
	| { readonly kind: "none" }

/**
 * How a judgment reads the claims: in an order (ClaimsOrder), and the contexts it reads, whose faults (faultsOf) it may
 * meet as it reads them.
 */
interface ClaimsJudgment {
	readonly order: ClaimsOrder
	readonly contexts: ReadonlySet<string>
}

/** The row security a role meets on a table. */
const policyOf = (state: ModelState, role: string, relation: string): Policy => {
	const w =
		roleOf(state.install, role) === undefined ? undefined : installedWrite(state, role, relation)
	if (w?.kind === "whole") {
		return { kind: "open" }
	}
	if (w !== undefined) {
		const supplied = writableSupplier(state.install.base, w.rules)
		return {
			kind: "membership",
			role,
			entry: w.entry,
			claims: supplied === undefined ? "none" : claimsOrder(supplied.rule, supplied.supplier),
			contexts: entryContexts({ kind: "query", rules: w.rules })
		}
	}
	return Arr.some(
		state.install.roles,
		(r) => installedWrite(state, r.name, relation)?.kind === "query"
	)
		? { kind: "none" }
		: { kind: "open" }
}

/** The fields a role relation's view has: a query entry's head; a whole entry's relation's, a roster's `id`. */
const viewFields = (install: InstallSpec, entry: EntrySpec): ReadonlyArray<string> => {
	if (entry.kind === "query") {
		return Record.keys(entry.rules[0].head)
	}
	const base = install.base
	const relation = relationSpecOf(base, entry.relation)
	return relation === undefined ? ["id"] : Arr.map(relation.fields, (f) => f.name)
}

/** Whether a fact matches a key's values at every field the key names. */
const atKey = (fact: HostFact, key: HostFact): boolean =>
	Arr.every(Record.toEntries(key), ([f, v]) => Record.has(fact, f) && sameValue(fact[f], v))

/**
 * The statements a direct writer's start sends after its BEGIN (DirectStart): SET ROLE to the role it begins as, none as
 * its login; then, when it holds claims, their entry under its session's seal: each entry replaces the transaction's
 * claims, and its claims end with it (physical/ddl/session.ts).
 */
export const startStatements = (start: DirectStart): ReadonlyArray<DirectStatement> => {
	const role: ReadonlyArray<DirectStatement> =
		start.current.kind === "role"
			? [{ kind: "set-role", role: { kind: "own", role: start.current.role } }]
			: []
	const claims: ReadonlyArray<DirectStatement> =
		start.claims.kind === "set" ? [{ kind: "set-claims", setting: start.claims.setting }] : []
	return [...role, ...claims]
}

/**
 * A direct writer's session as its BEGIN leaves it, over `reality`: acting as its login, under no claims, its
 * transaction open at `isolation`, having sent and prepared nothing. Its start statements follow (startedBranches).
 */
export const begunSession = (
	login: string,
	isolation: Isolation,
	reality: HostState
): DirectSessionState => ({
	kind: "direct",
	login,
	current: { kind: "login" },
	claims: { kind: "none" },
	isolation,
	transaction: "open",
	view: reality,
	prepared: {},
	sent: []
})

/** The state with what direct session `id` sent followed by `statement`, while the session is a direct one. */
export const sentBy = (state: ModelState, id: number, statement: DirectStatement): ModelState => {
	const s = directSessionAt(state, id)
	return s === undefined ? state : withSession(state, id, { ...s, sent: [...s.sent, statement] })
}

/**
 * A begun direct writer's start statements (startStatements), each as the writer's own statement at the session `id`,
 * and sent by it: opened once every one is ok; otherwise the first one's refusal, the transaction as that statement left
 * it.
 */
export const startedBranches = (
	state: ModelState,
	id: number,
	statements: ReadonlyArray<DirectStatement>
): Arr.NonEmptyReadonlyArray<Branch> => {
	const [first, ...rest] = statements
	if (first === undefined) {
		return [{ observation: { kind: "opened", session: id, verifyCalls: 0 }, next: state }]
	}
	const session = directSessionAt(state, id)
	if (session === undefined) {
		throw new Error(`the direct writer begun at session ${id} is no open direct session`)
	}
	return Arr.flatMap(directBranches(state, id, session, first), (b) => {
		const next = sentBy(b.next, id, first)
		return b.observation.kind === "ok" ? startedBranches(next, id, rest) : [{ ...b, next }]
	})
}

/**
 * A direct SQL writer's statements (docs/access.md "Direct SQL access", "Security model"), each meeting PostgreSQL in
 * the order it checks: privileges at executor start, then the CHECK of each law domain as a row's values are cast (an UPDATE's for each row it changes), then
 * row security's check of each row, then the constraints as the row enters. A refused statement aborts the
 * transaction, and every later statement is refused until it ends.
 */
export const directBranches = (
	state: ModelState,
	id: number,
	session: DirectSessionState,
	statement: DirectStatement
): Arr.NonEmptyReadonlyArray<Branch> => {
	const base = state.install.base
	const seen = seenThrough(state, session.view)
	const go = (next: DirectSessionState): Branch => ({
		observation: { kind: "ok" },
		next: withSession(state, id, next)
	})
	const refused = (sqlstate: SqlState): Branch => ({
		observation: { kind: "refused", sqlstate },
		next: withSession(state, id, { ...session, transaction: "aborted" })
	})
	/**
	 * A statement refused by a law over the view it leaves: its SQLSTATE and identity, its witness the most the role may
	 * see (lawWitness).
	 */
	const lawRefused =
		(view: HostState) =>
		(r: Refusal): Branch => ({
			observation: {
				kind: "law-refused",
				sqlstate: r.meeting.sqlstate,
				laws: [r.violation.law],
				witness: lawWitness(state, session, view, r)
			},
			next: withSession(state, id, { ...session, transaction: "aborted" })
		})
	/**
	 * A statement refused by a law domain's CHECK as it casts a value: 23514 on the domain's CHECK law, its witness
	 * withheld, since a domain's CHECK reports no key.
	 */
	const domainRefused = (laws: Arr.NonEmptyReadonlyArray<LawId>): Branch => ({
		observation: { kind: "law-refused", sqlstate: "23514", laws, witness: { kind: "withheld" } },
		next: withSession(state, id, { ...session, transaction: "aborted" })
	})
	const viewIs = (view: HostState): Branch => go({ ...session, view })
	if (session.transaction === "aborted") {
		return [{ observation: { kind: "refused", sqlstate: "other" }, next: state }]
	}
	const role = currentRole(state, session)
	const claims = claimsRead(session)
	const facts = claims.kind === "document" ? claims.facts : {}
	/** Whether a read of a context refuses: every one under a setting that holds no claims document, else a refused one. */
	const faulty = (context: string): boolean =>
		claims.kind === "unreadable" || claims.refused.has(context)
	/**
	 * The refusals a judgment reading `contexts` may meet as it reads the claims: none where it reads no faulty context;
	 * 22P02 under a setting that holds no claims document; each refused context's otherwise.
	 */
	const faultsOf = (contexts: ReadonlySet<string>): ReadonlyArray<RefusedClaim> =>
		claims.kind === "unreadable"
			? contexts.size === 0
				? []
				: [{ kind: "state", sqlstate: "22P02" }]
			: Arr.dedupeWith(
					Arr.flatMap([...contexts], (c) => Arr.map(claims.refused.get(c) ?? [], contextRefused)),
					sameRefusal
				)
	/** A statement refused by a claim it reads (claimRefusal). */
	const claimRefused = (refusal: RefusedClaim): Branch => ({
		observation: claimRefusal(state.names, refusal),
		next: withSession(state, id, { ...session, transaction: "aborted" })
	})
	/**
	 * A judgment reading `contexts` in `order`, as the claims make it: first only where every context it reads is faulty
	 * or holds a fact, since a plan that meets a context without a fact first reads no other claim of the judgment.
	 */
	const judging = (order: ClaimsOrder, contexts: ReadonlySet<string>): ClaimsJudgment => ({
		order:
			order === "first" && !Arr.every([...contexts], (c) => faulty(c) || Record.has(facts, c))
				? "planned"
				: order,
		contexts
	})
	/**
	 * Whether row security admits a row: its USING and WITH CHECK, judged over the transaction's view. A membership that
	 * reads a faulty context admits none: a judgment that reads it is refused (underClaims), and one a plan reaches
	 * without it dropped the row first.
	 */
	const member = (policy: Policy, fact: HostFact): boolean => {
		switch (policy.kind) {
			case "open":
				return true
			case "none":
				return false
			case "membership":
				return (
					!(policy.claims !== "none" && faultsOf(policy.contexts).length > 0) &&
					isMember(seen, policy.role, policy.entry, facts, fact)
				)
		}
	}
	/**
	 * A statement's answers as its judgments of rows read the claims (ClaimsJudgment): where they read a faulty context,
	 * refused with its faults where every plan reads it, which is where it is read first and the statement judges a row
	 * (`judgesRow`); refused, or answered as its judgments are without the claims (`then`, where member admits no row of a
	 * membership reading it), where a plan may read none; answered where none is read.
	 */
	const underClaims = (
		judgment: ClaimsJudgment,
		judgesRow: boolean,
		then: () => Arr.NonEmptyReadonlyArray<Branch>
	): Arr.NonEmptyReadonlyArray<Branch> => {
		const [fault, ...faults] = faultsOf(judgment.contexts)
		if (fault === undefined || judgment.order === "none") {
			return then()
		}
		const refusals: Arr.NonEmptyReadonlyArray<Branch> = [
			claimRefused(fault),
			...Arr.map(faults, claimRefused)
		]
		return judgment.order === "first" && judgesRow ? refusals : [...refusals, ...then()]
	}
	/** How a policy's judgment of a row reads the claims: only a membership reads any. */
	const policyJudgment = (policy: Policy): ClaimsJudgment =>
		policy.kind === "membership"
			? judging(policy.claims, policy.contexts)
			: { order: "none", contexts: new Set() }
	/** A table the role writes: what its table grants allow (the installation's), and the row security it meets. */
	const write = (
		relation: string
	): { readonly written: Written; readonly policy: Policy } | undefined => {
		const w = role === undefined ? undefined : installedWrite(state, role.name, relation)
		return role === undefined || w === undefined
			? undefined
			: { written: w, policy: policyOf(state, role.name, relation) }
	}
	/** The rows of `relation` at one of `keys`: those a keyed write's statement reaches. */
	const atKeys = (relation: string, keys: ReadonlyArray<HostFact>): ReadonlyArray<HostFact> =>
		Arr.filter(factsIn(session.view, relation), (f) => Arr.some(keys, (k) => atKey(f, k)))
	/** The rows a keyed write targets at its keys: only those row security admits. */
	const targeted = (
		relation: string,
		keys: ReadonlyArray<HostFact>,
		policy: Policy
	): ReadonlyArray<HostFact> => Arr.filter(atKeys(relation, keys), (f) => member(policy, f))
	/**
	 * A keyed write's outcome as row security judges the rows it scans, a DELETE's, an UPDATE's and a MERGE's alike: every
	 * plan judges a row at one of its keys, whether it probes the key's index or scans the table, so a faulty claim its
	 * judgment reads first refuses it; a row at none of its keys only a plan that scans the table judges, so where no row
	 * is at its keys it is refused or answered as its judgments are without the claims, whichever plan it is.
	 */
	const scanned = (
		relation: string,
		keys: ReadonlyArray<HostFact>,
		policy: Policy,
		then: () => Arr.NonEmptyReadonlyArray<Branch>
	): Arr.NonEmptyReadonlyArray<Branch> =>
		underClaims(policyJudgment(policy), atKeys(relation, keys).length > 0, then)
	/**
	 * The CHECK laws of each law domain a statement's values break, each domain's once, as PostgreSQL alone reports
	 * them: by the domain, every law its CHECK serves, never the field.
	 */
	const lawsOf = (
		fields: ReadonlyArray<CheckedField>
	): ReadonlyArray<Arr.NonEmptyReadonlyArray<LawId>> =>
		onceEach(Arr.map(fields, (f) => checkLaws(state.names, f.domain)))
	/** Each set of laws once, by its laws: two fields of one domain break its one CHECK. */
	const onceEach = (
		sets: ReadonlyArray<Arr.NonEmptyReadonlyArray<LawId>>
	): ReadonlyArray<Arr.NonEmptyReadonlyArray<LawId>> =>
		Arr.dedupeWith(sets, (a, b) => Arr.join(a, " ") === Arr.join(b, " "))
	/**
	 * A literal's base-type fault in the values a statement names: PostgreSQL's parser runs each literal's input function
	 * (22P02, 22003), before the executor checks privileges (42501).
	 */
	const parseFault = (relation: string, fact: HostFact): Branch | undefined => {
		const fault = rowFault(base, factCells(base, relation, fact, Record.keys(fact)))
		return fault?.kind === "encoding" ? refused(encodingState(fault.fault)) : undefined
	}
	/** The first literal fault among the values of several facts a statement names. */
	const parseFaults = (relation: string, named: ReadonlyArray<HostFact>): Branch | undefined => {
		for (const fact of named) {
			const fault = parseFault(relation, fact)
			if (fault !== undefined) {
				return fault
			}
		}
		return undefined
	}
	/** The fields an INSERT leaves out: those it does not name. */
	const leftOut = (relation: string, fact: HostFact): ReadonlyArray<FieldSpec> =>
		Arr.filter(relationSpecOf(base, relation)?.fields ?? [], (f) => !Record.has(fact, f.name))
	/**
	 * What an INSERT's row meets as PostgreSQL projects it, past its literals: the CHECK of each law domain a value breaks
	 * and of each law domain a field it leaves out has (the NULL that stands for the field is cast to its domain, and
	 * every CHECK holds only on a value), in an order the model leaves open.
	 */
	const castRefusals = (
		relation: string,
		fact: HostFact
	): Arr.NonEmptyReadonlyArray<Branch> | undefined => {
		const fault = rowFault(base, factCells(base, relation, fact, Record.keys(fact)))
		const nulls = Arr.flatMap(leftOut(relation, fact), (f) => {
			const domain = lawDomainOf(f.domain)
			const law = domain === undefined ? undefined : installedCheck(state.names, domain)
			return law === undefined ? [] : [law]
		})
		const [check, ...more] = onceEach([
			...(fault?.kind === "checks" ? lawsOf(fault.fields) : []),
			...nulls
		])
		return check === undefined ? undefined : [domainRefused(check), ...Arr.map(more, domainRefused)]
	}
	/**
	 * NOT NULL on a field of no law domain an INSERT leaves out: PostgreSQL checks it among the row's constraints, after
	 * row security's WITH CHECK and before the row's CHECKs.
	 */
	const notNull = (relation: string, fact: HostFact): Branch | undefined =>
		leftOut(relation, fact).length > 0 ? refused("other") : undefined
	/**
	 * The row CHECKs a proposed row breaks by itself: PostgreSQL checks them as the row enters, after row security's
	 * check and before an ON CONFLICT arbiter looks for a fact the row conflicts with.
	 */
	const rowChecks = (relation: string, fact: HostFact): ReadonlyArray<Refusal> => {
		const alone: HostState = new Map(
			Arr.map(base.relations, (r) => [r.name, r.name === relation ? [fact] : []] as const)
		)
		return Arr.filter(
			brokenAt(state.host, alone, "statement"),
			(r) => r.meeting.sqlstate === "23514"
		)
	}
	const judged = (after: HostState): Arr.NonEmptyReadonlyArray<Branch> => {
		const [first, ...rest] = statementRefusals(state.host, after)
		return first === undefined
			? [viewIs(after)]
			: [lawRefused(after)(first), ...Arr.map(rest, lawRefused(after))]
	}
	/**
	 * A keyed delete at `keys`, a DELETE's one key or a MERGE's source keys: the rows row security admits at them gone,
	 * and a row two of its keys match refused instead (21000, MERGE command cannot affect row a second time), which one
	 * key never meets.
	 */
	const keyedDelete = (
		relation: string,
		keys: ReadonlyArray<HostFact>,
		statement: "delete" | "merge"
	): Arr.NonEmptyReadonlyArray<Branch> => {
		const parsed = parseFaults(relation, keys)
		if (parsed !== undefined) {
			return [parsed]
		}
		const at = write(relation)
		if (at === undefined || !deletable(base, at.written)) {
			return [refused("42501")]
		}
		return scanned(relation, keys, at.policy, () => {
			/** Whether a MERGE meets a row it may not delete: it matches every row its role reads at the keys, every row of
			 * a relation it holds whole (physical/ddl/roles.ts Reader), and refuses one its policy does not admit deleting
			 * (PostgreSQL 19 ExecMergeMatched: a matched row the DELETE policy's USING rejects raises 42501, where a
			 * DELETE skips it). */
			const mergeMeetsUndeletable =
				statement === "merge" &&
				holdsWhole(state.install, role, relation) &&
				Arr.some(
					factsIn(session.view, relation),
					(f) => Arr.some(keys, (k) => atKey(f, k)) && !member(at.policy, f)
				)
			if (mergeMeetsUndeletable) {
				return [refused("42501")]
			}
			const gone = targeted(relation, keys, at.policy)
			if (Arr.some(gone, (f) => Arr.filter(keys, (k) => atKey(f, k)).length > 1)) {
				return [refused("other")]
			}
			const after = new Map(session.view)
			after.set(
				relation,
				Arr.filter(factsIn(session.view, relation), (f) => !gone.includes(f))
			)
			return judged(after)
		})
	}
	/** Whether the transaction's view holds a fact of an occurrence's stored relation. */
	const holdsFact = (source: Source): boolean => factsIn(session.view, source.name).length > 0
	/** The contexts an arm of a query entry reads. */
	const armContexts = (rule: Rule): ReadonlySet<string> =>
		entryContexts({ kind: "query", rules: [rule] })
	/**
	 * A view's reading of the claims (ClaimsJudgment), over the arms reading a faulty context, whose contexts it reads:
	 * first where such an arm scans one stored relation, joined to nothing but contexts and restricted by nothing else,
	 * that holds a fact, and every context it reads is faulty or holds a fact; planned where such an arm reads them
	 * otherwise; none where no arm reads a faulty context.
	 */
	const viewJudgment = (entry: EntrySpec): ClaimsJudgment => {
		const faultyArms =
			entry.kind === "whole"
				? []
				: Arr.filter(entry.rules, (rule) => faultsOf(armContexts(rule)).length > 0)
		const contexts = new Set(Arr.flatMap(faultyArms, (rule) => [...armContexts(rule)]))
		if (faultyArms.length === 0) {
			return { order: "none", contexts }
		}
		const first = Arr.some(faultyArms, (rule) => {
			const stored = Arr.filter(
				Arr.map(rule.matches, (o, i) => ({ o, i })),
				({ o }) => o.source.kind === "ordinary"
			)
			const [only, ...more] = stored
			return (
				only !== undefined &&
				more.length === 0 &&
				judging(claimsOrder(rule, only.i), armContexts(rule)).order === "first" &&
				holdsFact(only.o.source)
			)
		})
		return { order: first ? "first" : "planned", contexts }
	}
	/** Whether a context's claims are faulty: a read of it refuses (faulty). */
	const faultyContext = (context: string): boolean => faultsOf(new Set([context])).length > 0
	/**
	 * A negation as a plan meets its candidates reading no faulty claim: each occurrence of a faulty context left out,
	 * and of every other occurrence each field a faulty claim fills; none left where every occurrence was a faulty
	 * context's, whose every fact is then a candidate.
	 */
	const unclaimed = (negation: Arr.NonEmptyReadonlyArray<Occurrence>): ReadonlyArray<Occurrence> =>
		Arr.flatMap(negation, (o) =>
			o.source.kind === "context" && faultyContext(o.source.name)
				? []
				: [
						{
							...o,
							fields: Record.filter(
								o.fields,
								(t) => !(t.kind === "context" && faultyContext(t.context))
							)
						}
					]
		)
	/**
	 * What a plan that reads no faulty claim makes of a query entry's arms, under the facts the claims hold (docs/access.md "The
	 * claims": a plan's judgment of a row is what it reads of it): the rows it returns, and whether every plan
	 * reads a faulty claim, so the view answers only with its refusal. An arm reading a faulty context in a match, a
	 * comparison or its head (boundContexts) returns no row: every row it returns reads the claim, and a plan reaches
	 * none without it only by dropping it first. An arm reading faulty contexts only in negations returns each row
	 * whose such negations have no candidate, a fact matching each of their terms but the faulty claims (unclaimed):
	 * there the negation holds whatever the claim says, and the plan admits the row reading none, as PostgreSQL's
	 * anti-join compares no claim where it meets no candidate. A row that passes the arm's matches, comparisons and
	 * other negations and meets a candidate of such a negation needs the claim to be judged, so every plan reads it.
	 */
	const claimFreeRows = (
		rules: Arr.NonEmptyReadonlyArray<Rule>
	): { readonly rows: ReadonlyArray<HostFact>; readonly claimed: boolean } => {
		const evaluated = (arms: ReadonlyArray<Rule>): ReadonlyArray<HostFact> => {
			const [arm, ...rest] = arms
			return arm === undefined ? [] : evaluateRules(base, [arm, ...rest], seen.reality, facts)
		}
		const read = Arr.flatMap(rules, (rule) => {
			if (faultsOf(armContexts(rule)).length === 0) {
				return [{ admitted: [rule], claimed: false }]
			}
			if (Arr.some([...boundContexts(rule)], faultyContext)) {
				return [{ admitted: [], claimed: false }]
			}
			const faultyNegation = (n: Arr.NonEmptyReadonlyArray<Occurrence>): boolean =>
				Arr.some(n, (o) => Arr.some(occurrenceContexts(o), faultyContext))
			const kept = Arr.filter(rule.negations, (n) => !faultyNegation(n))
			const faulty = Arr.filter(rule.negations, faultyNegation)
			const relaxed = Arr.map(faulty, unclaimed)
			const admitted = Arr.every(relaxed, Arr.isReadonlyArrayNonEmpty)
				? [{ ...rule, negations: [...kept, ...Arr.filter(relaxed, Arr.isReadonlyArrayNonEmpty)] }]
				: []
			const claimed = Arr.some(
				relaxed,
				(candidate) =>
					evaluated([{ ...rule, matches: [...rule.matches, ...candidate], negations: kept }])
						.length > 0
			)
			return [{ admitted, claimed }]
		})
		return {
			rows: evaluated(Arr.flatMap(read, (r) => r.admitted)),
			claimed: Arr.some(read, (r) => r.claimed)
		}
	}
	/**
	 * A role's view as PostgreSQL resolves its name when a statement is analyzed, for a select and a PREPARE alike, and
	 * whether the current role may read it, which PostgreSQL judges as it executes one. A query entry's view stands in
	 * its role's schema, which only the role itself holds USAGE on (42501), and only it reads. A whole entry's is its
	 * relation's whole view, in the base's schema of whole views: the schema must stand (3F000 where no role holds a
	 * relation whole), the current role must hold USAGE on it, which every role holding some relation whole does
	 * (42501), and grizzle must install the view (42P01 for a closed roster held whole, which has none); then every role holding the
	 * relation whole reads it, and any other is refused as it executes (42501). A role the installation does not hold
	 * names no view (3F000).
	 */
	const viewNamed = (
		owner: string,
		relation: string
	):
		| { readonly kind: "refused"; readonly branch: Branch }
		| { readonly kind: "view"; readonly entry: EntrySpec; readonly readable: boolean } => {
		const installed = roleOf(state.install, owner)
		const entry = installed === undefined ? undefined : roleEntryOf(installed, relation)
		if (entry === undefined) {
			return { kind: "refused", branch: refused("other") }
		}
		if (entry.kind === "query") {
			return role?.name === owner
				? { kind: "view", entry, readable: true }
				: { kind: "refused", branch: refused("42501") }
		}
		if (!wholesStand(state.install)) {
			return { kind: "refused", branch: refused("other") }
		}
		if (!readsWholes(state.install, role)) {
			return { kind: "refused", branch: refused("42501") }
		}
		return closedWhole(state.install, entry)
			? { kind: "refused", branch: refused("other") }
			: { kind: "view", entry, readable: holdsWhole(state.install, role, entry.relation) }
	}
	/**
	 * A read of a role's view (docs/access.md "Security model"): only the role itself reads its query entries' views, in its own
	 * schema, and every role holding a relation whole reads its whole view (viewNamed); a closed whole entry has no view;
	 * a predicate naming a field the view lacks is refused as the statement is analyzed, before the read is judged. The view
	 * reads faulty claims as its judgment says (viewJudgment); a plan that reads none returns the rows its arms admit
	 * without them (claimFreeRows), and where one of its rows needs a faulty claim every plan reads it, so the view
	 * answers with the claim's refusal, or first with a raising predicate's error on a row it admits without the claim,
	 * which a plan may scan before. A raising predicate the reader adds runs only on the view's own rows: a query entry's
	 * view is a security barrier, its own quals judged first, and a whole entry's hides no row.
	 */
	const viewRead = (
		owner: string,
		relation: string,
		filter: ViewFilter
	): Arr.NonEmptyReadonlyArray<Branch> => {
		const named = viewNamed(owner, relation)
		if (named.kind === "refused") {
			return [named.branch]
		}
		const entry = named.entry
		if (filter.kind === "raise-on" && !viewFields(state.install, entry).includes(filter.field)) {
			return [refused("other")]
		}
		if (!named.readable) {
			return [refused("42501")]
		}
		const judgment = viewJudgment(entry)
		const read =
			entry.kind === "query" && judgment.order !== "none"
				? claimFreeRows(entry.rules)
				: { rows: entryRows(seen, owner, relation, facts), claimed: false }
		const raises =
			filter.kind === "raise-on" &&
			Arr.some(read.rows, (r) => sameValue(r[filter.field], filter.value))
		const answer: Branch = raises
			? refused("other")
			: { observation: { kind: "rows", rows: read.rows }, next: state }
		return underClaims(
			read.claimed && !raises ? { ...judgment, order: "first" } : judgment,
			true,
			() => [answer]
		)
	}
	/**
	 * A read of a base table: one the role holds whole, every fact, its column SELECT on the table's declared columns and,
	 * under row security, its read policy admitting every row (physical/ddl/roles.ts wholeGrants, Reader), no claim read;
	 * else only one the role writes, every fact through a whole entry and its members through a query entry, as row
	 * security filters; a raising predicate the reader adds runs only on those, row security's qual first.
	 */
	const tableRead = (relation: string, filter: ViewFilter): Arr.NonEmptyReadonlyArray<Branch> => {
		const at = write(relation)
		const whole = holdsWhole(state.install, role, relation)
		if (at === undefined && !whole) {
			return [refused("42501")]
		}
		const spec = relationSpecOf(base, relation)
		const fields: ReadonlyArray<string> =
			spec === undefined ? [] : Arr.map(spec.fields, (f) => f.name)
		if (filter.kind === "raise-on" && !fields.includes(filter.field)) {
			return [refused("other")]
		}
		const all = factsIn(session.view, relation)
		const rows = whole || at === undefined ? all : Arr.filter(all, (f) => member(at.policy, f))
		const answer: Branch =
			filter.kind === "raise-on" && Arr.some(rows, (r) => sameValue(r[filter.field], filter.value))
				? refused("other")
				: { observation: { kind: "rows", rows }, next: state }
		return whole || at === undefined
			? [answer]
			: underClaims(policyJudgment(at.policy), all.length > 0, () => [answer])
	}
	/**
	 * A call's body once it executes, as it reads the claims: a filter function judges its arguments as its entry's policy
	 * judges a row, in the membership's order (claimsOrder, planned wherever a filter function exists, since it joins a
	 * stored relation); a key probe judges the membership of each row of its target at the key in the transaction's view
	 * (physical/ddl/roles.ts: equal at each field, overlapping at a range field), so it reads no claim where no row is at
	 * the key. A plan that reads none answers. No role executes a law's function.
	 */
	const executed = (
		fn: WorldFunction,
		args: ReadonlyArray<HostValue>
	): Arr.NonEmptyReadonlyArray<Branch> => {
		const owner = roleOf(state.install, fn.role)
		const w = owner === undefined ? undefined : writtenNamed(base, owner, fn.entry)
		const supplied = w?.kind === "query" ? writableSupplier(base, w.rules) : undefined
		const order = judging(
			supplied === undefined ? "none" : claimsOrder(supplied.rule, supplied.supplier),
			w?.kind === "query" ? entryContexts({ kind: "query", rules: w.rules }) : new Set()
		)
		if (fn.kind === "filter") {
			return underClaims(order, true, () => [go(session)])
		}
		const probe = owner === undefined ? undefined : probeOf(base, owner, fn)
		const fields = probe === undefined ? undefined : relationSpecOf(base, probe.target)?.fields
		const atProbe =
			probe !== undefined &&
			fields !== undefined &&
			Arr.some(factsIn(session.view, probe.target), (fact) =>
				Arr.every(probe.key, (k, i) => {
					const arg = args[i]
					return Option.getOrUndefined(Arr.findFirst(fields, (f) => f.name === k))?.domain.kind ===
						"range"
						? overlaps(fact[k], arg)
						: sameValue(fact[k], arg)
				})
			)
		return atProbe ? underClaims(order, true, () => [go(session)]) : [go(session)]
	}
	switch (statement.kind) {
		case "set-role":
			return [
				roleAnswer(
					state,
					session.login,
					statement.role,
					(taken) => go({ ...session, current: { kind: "role", role: taken } }),
					refused
				)
			]
		case "reset-role":
			return [go({ ...session, current: { kind: "login" } })]
		case "set-session-authorization":
			return [refused(roleRefusal(state, namedBy(statement.role)))]
		case "set-claims":
			return [
				go({
					...session,
					claims: {
						kind: "set",
						setting: statement.setting,
						read: settingRead(base, state.names, statement.setting)
					}
				})
			]
		case "select-view":
			return viewRead(statement.role, statement.relation, statement.filter)
		case "select-table":
			return tableRead(statement.relation, statement.filter)
		case "insert": {
			const parsed = parseFault(statement.relation, statement.fact)
			if (parsed !== undefined) {
				return [parsed]
			}
			const at = write(statement.relation)
			if (at === undefined) {
				return [refused("42501")]
			}
			const cast = castRefusals(statement.relation, statement.fact)
			if (cast !== undefined) {
				return cast
			}
			return underClaims(policyJudgment(at.policy), true, () => {
				const fact = statement.fact
				if (!member(at.policy, fact)) {
					return [refused("42501")]
				}
				const unfilled = notNull(statement.relation, statement.fact)
				if (unfilled !== undefined) {
					return [unfilled]
				}
				const after = new Map(session.view)
				after.set(statement.relation, [...factsIn(session.view, statement.relation), fact])
				return judged(after)
			})
		}
		case "delete":
			return keyedDelete(statement.relation, [statement.key], "delete")
		case "update": {
			const at = write(statement.relation)
			const fields = Record.keys(statement.set)
			if (fields.length === 0) {
				return [refused("other")]
			}
			const parsed = parseFaults(statement.relation, [statement.key, statement.set])
			if (parsed !== undefined) {
				return [parsed]
			}
			if (at === undefined) {
				return [refused("42501")]
			}
			const updatable = updatableFields(base, at.written)
			if (!Arr.every(fields, (f) => updatable.includes(f))) {
				return [refused("42501")]
			}
			const fault = rowFault(base, factCells(base, statement.relation, statement.set, fields))
			const checks = fault?.kind === "checks" ? lawsOf(fault.fields) : []
			return scanned(statement.relation, [statement.key], at.policy, () => {
				const old = targeted(statement.relation, [statement.key], at.policy)
				const [check, ...more] = checks
				if (old.length > 0 && check !== undefined) {
					return [domainRefused(check), ...Arr.map(more, domainRefused)]
				}
				const moved = Arr.map(old, (f) => ({ ...f, ...statement.set }))
				if (!Arr.every(moved, (f) => member(at.policy, f))) {
					return [refused("42501")]
				}
				const after = new Map(session.view)
				after.set(statement.relation, [
					...Arr.filter(factsIn(session.view, statement.relation), (f) => !old.includes(f)),
					...moved
				])
				return judged(after)
			})
		}
		case "insert-on-conflict": {
			const parsed = parseFault(statement.relation, statement.fact)
			if (parsed !== undefined) {
				return [parsed]
			}
			const at = write(statement.relation)
			const key = relationSpecOf(base, statement.relation)?.key ?? []
			const sets = onConflictSets(base, statement.relation, statement.fact)
			const resolution = statement.onConflict
			/** The writer's predicate over the stored row, which DO NOTHING states none of. */
			const where: ViewFilter = resolution.kind === "nothing" ? { kind: "none" } : resolution.where
			/** Whether the predicate names a field the relation lacks, which is refused as the statement is analyzed. */
			const unknownField =
				where.kind === "raise-on" &&
				!Arr.some(
					relationSpecOf(base, statement.relation)?.fields ?? [],
					(f) => f.name === where.field
				)
			if (unknownField) {
				return [refused("other")]
			}
			/**
			 * The primary key's range fields: a range key, WITHOUT OVERLAPS, which PostgreSQL arbitrates only as its constraint
			 * and only to do nothing, by overlap (execute/direct.ts onConflictSql). Its DO SELECT and DO UPDATE it refuses
			 * at planning, before any privilege is checked.
			 */
			const ranges = Arr.filter(
				key,
				(k) =>
					fieldDomain(base, { kind: "ordinary", name: statement.relation }, k)?.kind === "range"
			)
			if (Arr.isReadonlyArrayNonEmpty(ranges) && resolution.kind !== "nothing") {
				return [refused("other")]
			}
			if (at === undefined) {
				return [refused("42501")]
			}
			if (resolution.kind === "update") {
				const updatable = updatableFields(base, at.written)
				if (sets.length === 0 || !Arr.every(sets, (f) => updatable.includes(f))) {
					return [refused("42501")]
				}
			}
			const cast = castRefusals(statement.relation, statement.fact)
			if (cast !== undefined) {
				return cast
			}
			return underClaims(policyJudgment(at.policy), true, () => {
				const fact = statement.fact
				if (!member(at.policy, fact)) {
					return [refused("42501")]
				}
				const unfilled = notNull(statement.relation, statement.fact)
				if (unfilled !== undefined) {
					return [unfilled]
				}
				const [check, ...moreChecks] = rowChecks(statement.relation, fact)
				if (check !== undefined) {
					return [lawRefused(session.view)(check), ...Arr.map(moreChecks, lawRefused(session.view))]
				}
				const stored = factsIn(session.view, statement.relation)
				const conflict = Option.getOrUndefined(
					Arr.findFirst(stored, (f) =>
						Arr.every(key, (k) =>
							ranges.includes(k) ? overlaps(f[k], fact[k]) : sameValue(f[k], fact[k])
						)
					)
				)
				const inserted = (): Arr.NonEmptyReadonlyArray<Branch> => {
					const after = new Map(session.view)
					after.set(statement.relation, [...stored, fact])
					const [first, ...rest] = statementRefusals(state.host, after)
					if (first !== undefined) {
						return [lawRefused(after)(first), ...Arr.map(rest, lawRefused(after))]
					}
					const next = withSession(state, id, { ...session, view: after })
					return [
						{
							observation:
								resolution.kind === "select" ? { kind: "rows", rows: [fact] } : { kind: "ok" },
							next
						}
					]
				}
				if (conflict === undefined) {
					return inserted()
				}
				const seenConflict = member(at.policy, conflict)
				/** The conflicting row as SELECT reads it: its policy's, or every row of a relation its role holds whole
				 * (physical/ddl/roles.ts Reader). */
				const seenBySelect = seenConflict || holdsWhole(state.install, role, statement.relation)
				/** Whether the writer's predicate raises on the stored row it meets. */
				const raises = where.kind === "raise-on" && sameValue(conflict[where.field], where.value)
				/**
				 * How ON CONFLICT resolves a conflict with a stored fact, which row security shows the role or hides from it.
				 * DO SELECT and DO UPDATE judge the stored row by the role's policy before the writer's predicate
				 * (nodeModifyTable.c ExecOnConflictSelect and ExecOnConflictUpdate, PostgreSQL 19), so a hidden row is
				 * refused whatever the predicate says of it, and the predicate runs only on a row the role sees.
				 */
				const resolved = (): Arr.NonEmptyReadonlyArray<Branch> => {
					switch (resolution.kind) {
						case "nothing":
							return [{ observation: { kind: "ok" }, next: state }]
						case "select":
							return !seenBySelect
								? [refused("42501")]
								: raises
									? [refused("other")]
									: [{ observation: { kind: "rows", rows: [conflict] }, next: state }]
						case "update": {
							if (!seenConflict) {
								return [refused("42501")]
							}
							if (raises) {
								return [refused("other")]
							}
							const excluded = Arr.flatMap(sets, (f) => {
								const value = fact[f]
								return value === undefined ? [] : [[f, value] as const]
							})
							const moved: HostFact = { ...conflict, ...Record.fromEntries(excluded) }
							if (!member(at.policy, moved)) {
								return [refused("42501")]
							}
							const after = new Map(session.view)
							after.set(statement.relation, [...Arr.filter(stored, (f) => f !== conflict), moved])
							return judged(after)
						}
					}
				}
				return resolved()
			})
		}
		case "merge-delete":
			return keyedDelete(statement.relation, statement.keys, "merge")
		case "prepare": {
			const read = statement.read
			if (read.kind === "view") {
				const named = viewNamed(read.role, read.relation)
				if (named.kind === "refused") {
					return [named.branch]
				}
			}
			return Record.has(session.prepared, statement.name)
				? [refused("other")]
				: [go({ ...session, prepared: { ...session.prepared, [statement.name]: read } })]
		}
		case "execute-prepared": {
			const read = session.prepared[statement.name]
			if (read === undefined) {
				return [refused("other")]
			}
			return read.kind === "view"
				? viewRead(read.role, read.relation, { kind: "none" })
				: tableRead(read.relation, { kind: "none" })
		}
		case "truncate":
			return [refused("42501")]
		case "call":
			return callAnswer(
				state,
				role,
				statement.fn,
				statement.args,
				() => executed(statement.fn, statement.args),
				refused
			)
	}
}

/** The role a reference names: one the installation may define, by name, or the owner, which is none of its roles. */
type Named = { readonly kind: "name"; readonly name: string } | { readonly kind: "owner" }

const namedBy = (ref: RoleRef): Named => {
	switch (ref.kind) {
		case "own":
		case "other-login":
		case "dropped":
			return { kind: "name", name: ref.role }
		case "nonexistent":
			return { kind: "name", name: ref.name }
		case "owner":
			return { kind: "owner" }
	}
}

/** Whether a reference names a PostgreSQL role that exists: an installed role or login, or the owner. */
const exists = (state: ModelState, named: Named): boolean =>
	named.kind === "owner" ||
	roleOf(state.install, named.name) !== undefined ||
	loginOf(state.install, named.name) !== undefined

/**
 * Whether a statement's text reads a reference as an identifier: the owner's name, or a name that is neither empty
 * nor holds a NUL, which no quoted identifier spells.
 */
const readsAsIdentifier = (named: Named): boolean =>
	named.kind === "owner" || (named.name !== "" && !Str.includes("\u0000")(named.name))

/**
 * What SET ROLE or SET SESSION AUTHORIZATION meets naming a role it may not take on (docs/access.md "Direct SQL access"): 42501
 * for a role that exists; 22023 for a name no role holds; and an error of its own for a name no identifier spells,
 * which the statement's text refuses before any role is looked up.
 */
const roleRefusal = (state: ModelState, named: Named): SqlState =>
	exists(state, named) ? "42501" : readsAsIdentifier(named) ? "22023" : "other"

/**
 * SET ROLE: a login may take on exactly its own roles, each granted to it WITH SET TRUE; any other role that exists,
 * another login's or the owner, is refused by privilege, and a role that does not exist is refused as no such role
 * (roleRefusal).
 */
const roleAnswer = (
	state: ModelState,
	login: string,
	ref: RoleRef,
	taken: (role: string) => Branch,
	refused: (sqlstate: SqlState) => Branch
): Branch => {
	const named = namedBy(ref)
	if (
		named.kind === "name" &&
		loginOf(state.install, login)?.roles.includes(named.name) === true &&
		roleOf(state.install, named.name) !== undefined
	) {
		return taken(named.name)
	}
	return refused(roleRefusal(state, named))
}

/** The integer types' ranges, by their bits. */
const integerRange: Readonly<Record<16 | 32 | 64, readonly [bigint, bigint]>> = {
	16: [-32768n, 32767n],
	32: [-2147483648n, 2147483647n],
	64: [-9223372036854775808n, 9223372036854775807n]
}

/** The spellings PostgreSQL's boolean input admits, each a prefix of true, false, yes, no, on or off, or a digit. */
const BOOLEAN_SPELLINGS: ReadonlyArray<string> = [
	"t",
	"tr",
	"tru",
	"true",
	"f",
	"fa",
	"fal",
	"fals",
	"false",
	"y",
	"ye",
	"yes",
	"n",
	"no",
	"on",
	"of",
	"off",
	"1",
	"0"
]

/** A text folded as a case-insensitive Unicode regular expression compares ASCII letters: lower case, with the long s
 * (U+017F), the one other letter that folds into those spellings' letters, read as s. */
const caseFolded = (text: string): string => Str.replaceAll("\u017f", "s")(Str.toLowerCase(text))

/**
 * Whether a literal's text is a value of a parameter's base type as PostgreSQL's input function reads it: 22P02 for
 * text that is no such value (a uuid's form, an integer's digits, a roster's member, a boolean's spelling, a range's
 * brackets), 22003 for an integer past its type's range, none for a value.
 */
const literalFault = (
	base: BaseSpec,
	domain: FieldDomain,
	text: string
): "22P02" | "22003" | undefined => {
	const trimmed = Str.trim(text)
	const integer = (bits: 16 | 32 | 64): "22P02" | "22003" | undefined => {
		if (!regex("^[+-]?\\d+$", "u").test(trimmed)) {
			return "22P02"
		}
		const [low, high] = integerRange[bits]
		const n = BigInt(trimmed)
		return n < low || n > high ? "22003" : undefined
	}
	switch (domain.kind) {
		case "text":
			return undefined
		case "uuid":
			return regex("^\\{?[0-9a-f]{4}(-?[0-9a-f]{4}){7}\\}?$", "iu").test(trimmed)
				? undefined
				: "22P02"
		case "integer":
		case "domain":
			return integer(domain.bits)
		case "boolean":
			return Arr.contains(BOOLEAN_SPELLINGS, caseFolded(trimmed)) ? undefined : "22P02"
		case "handle":
			return rosterMembers(base, domain.closed).includes(text) ? undefined : "22P02"
		case "range": {
			if (Str.toLowerCase(trimmed) === "empty") {
				return undefined
			}
			const m = regex("^[[(]\\s*([+-]?\\d*)\\s*,\\s*([+-]?\\d*)\\s*[\\])]$", "u").exec(trimmed)
			if (m === null) {
				return "22P02"
			}
			const [low, high] = integerRange[domain.bits]
			const outside = Arr.some(
				[m[1], m[2]],
				(b) => b !== "" && (BigInt(b) < low || BigInt(b) > high)
			)
			return outside ? "22003" : undefined
		}
	}
}

/**
 * A call of a function the installation defines (docs/access.md "Direct SQL access", "Security model"): a role executes exactly its own
 * filter functions and key probes. A function
 * the installation does not define, or called with another number of arguments, is an error of its
 * own, before any privilege is checked.
 */
const callAnswer = (
	state: ModelState,
	role: RoleSpec | undefined,
	fn: WorldFunction,
	args: ReadonlyArray<HostValue>,
	called: () => Arr.NonEmptyReadonlyArray<Branch>,
	refused: (sqlstate: SqlState) => Branch
): Arr.NonEmptyReadonlyArray<Branch> => {
	const params = parametersOf(state.install, fn)
	if (params === undefined || params.length !== args.length) {
		return [refused("other")]
	}
	for (const [i, domain] of params.entries()) {
		const arg = args[i]
		const fault =
			arg === undefined ? undefined : literalFault(state.install.base, domain, valueText(arg))
		if (fault !== undefined) {
			return [refused(fault)]
		}
	}
	return executes(role, fn) ? called() : [refused("42501")]
}

/**
 * The parameters of a function the installation defines, by their domains: a filter function's, its entry's membership
 * fields (defined only where the entry's rule reads a stored relation besides its target's row); a key probe's, its
 * key's fields (defined only where the entry narrows its target, writes.ts probedKeys). Undefined for one the
 * installation does not define.
 */
export const parametersOf = (
	install: InstallSpec,
	fn: WorldFunction
): ReadonlyArray<FieldDomain> | undefined => {
	const base = install.base
	const owner = roleOf(install, fn.role)
	const w = owner === undefined ? undefined : writtenNamed(base, owner, fn.entry)
	const target = w === undefined ? undefined : relationSpecOf(base, w.target)
	if (owner === undefined || w?.kind !== "query" || target === undefined) {
		return undefined
	}
	const typed = (fields: ReadonlyArray<string>): ReadonlyArray<FieldDomain> =>
		Arr.flatMap(fields, (f) => {
			const field = Option.getOrUndefined(Arr.findFirst(target.fields, (x) => x.name === f))
			return field === undefined ? [] : [field.domain]
		})
	switch (fn.kind) {
		case "filter": {
			const membership = membershipOf(base, w.rules, target)
			return membership !== undefined && filterReadsStored(w.rules) ? typed(membership) : undefined
		}
		case "key-probe": {
			const key = probeOf(base, owner, fn)?.key
			return key === undefined ? undefined : typed(key)
		}
	}
}

/**
 * Whether a role holds EXECUTE on a function the installation defines: its own filter functions and key probes;
 * nothing while the writer is still its login.
 */
const executes = (role: RoleSpec | undefined, fn: WorldFunction): boolean => role?.name === fn.role

/**
 * The end of a direct writer's transaction: ROLLBACK discards its view; COMMIT judges the laws PostgreSQL defers to it
 * (a deferred foreign key's 23503, every deferred law being one) and makes the view reality when none is broken; COMMIT of an
 * aborted transaction rolls it back. The session ends either way, and with it the role and claims it set.
 */
export const directEndBranches = (
	state: ModelState,
	id: number,
	session: DirectSessionState,
	end: "commit" | "rollback"
): Arr.NonEmptyReadonlyArray<Branch> => {
	const ended = withSession(state, id, closedDirect)
	if (end === "rollback" || session.transaction === "aborted") {
		return [{ observation: { kind: "ok" }, next: ended }]
	}
	const [first, ...rest] = commitRefusals(state.host, session.view)
	if (first === undefined) {
		return [{ observation: { kind: "ok" }, next: { ...ended, reality: session.view } }]
	}
	const refusal = (r: Refusal): Branch => ({
		observation: {
			kind: "law-refused",
			sqlstate: r.meeting.sqlstate,
			laws: [r.violation.law],
			witness: lawWitness(state, session, session.view, r)
		},
		next: ended
	})
	return [refusal(first), ...Arr.map(rest, refusal)]
}

/** A fact's values at some fields, renamed: `to[i]` holds the fact's value at `from[i]`. */
const projected = (
	fact: HostFact,
	from: ReadonlyArray<string>,
	to: ReadonlyArray<string>
): HostFact | undefined => {
	const entries = Arr.flatMap(from, (f, i) => {
		const value = fact[f]
		const name = to[i]
		return value === undefined || name === undefined ? [] : [[name, value] as const]
	})
	return entries.length === from.length ? Record.fromEntries(entries) : undefined
}

/** Whether two range values overlap, as half-open ranges; an empty one overlaps none. */
const overlaps = (a: HostValue | undefined, b: HostValue | undefined): boolean =>
	a !== undefined &&
	b !== undefined &&
	isRange(a) &&
	isRange(b) &&
	a.start < a.end &&
	b.start < b.end &&
	a.start < b.end &&
	b.start < a.end

/** A key a refusal's DETAIL may name, with the relation whose rows it names. */
interface KeyOf {
	readonly relation: string
	readonly key: HostFact
}

/**
 * The keys PostgreSQL's DETAIL may name for a native constraint a view breaks, each with the relation whose rows it
 * names: a key's (over the facts its selection reads) or a range key's fields of every fact sharing
 * them with another (`Key (...)=(...) already exists`, `conflicts with`); a containment's source fields of a source fact
 * no target fact holds (`is not present in table`), and the same values under the target's fields (`is still referenced
 * from table`, when a target fact went). A check names no key (`Failing row contains`).
 */
const nativeKeys = (law: HostLaw, view: HostState): ReadonlyArray<KeyOf> => {
	switch (law.kind) {
		case "key": {
			const facts = Arr.filter(factsIn(view, law.relation), (f) => selected(f, law.selection))
			return Arr.flatMap(facts, (f, i): ReadonlyArray<KeyOf> => {
				const key = projected(f, law.fields, law.fields)
				return key !== undefined &&
					Arr.some(facts, (g, j) => j !== i && Arr.every(law.fields, (k) => sameValue(f[k], g[k])))
					? [{ relation: law.relation, key }]
					: []
			})
		}
		case "rangeKey": {
			const fields = [...law.scalars, law.range]
			const facts = factsIn(view, law.relation)
			return Arr.flatMap(facts, (f, i): ReadonlyArray<KeyOf> => {
				const key = projected(f, fields, fields)
				return key !== undefined &&
					Arr.some(
						facts,
						(g, j) =>
							j !== i &&
							Arr.every(law.scalars, (k) => sameValue(f[k], g[k])) &&
							overlaps(f[law.range], g[law.range])
					)
					? [{ relation: law.relation, key }]
					: []
			})
		}
		case "contained": {
			const targets = Arr.filter(factsIn(view, law.target.relation), (t) =>
				selected(t, law.target.selection)
			)
			const sources = Arr.filter(factsIn(view, law.source.relation), (f) =>
				selected(f, law.source.selection)
			)
			return Arr.flatMap(sources, (f: HostFact): ReadonlyArray<KeyOf> => {
				const source = projected(f, law.source.fields, law.source.fields)
				const target = projected(f, law.source.fields, law.target.fields)
				const held = Arr.some(targets, (t) =>
					Arr.every(law.source.fields, (sf, i) => {
						const tf = law.target.fields[i]
						return tf !== undefined && sameValue(f[sf], t[tf])
					})
				)
				return held || source === undefined || target === undefined
					? []
					: [
							{ relation: law.source.relation, key: source },
							{ relation: law.target.relation, key: target }
						]
			})
		}
		case "check":
		case "covered":
			return []
	}
}

/**
 * A direct writer's law refusal, its witness as PostgreSQL's message shows it. A native constraint's DETAIL names the
 * keys nativeKeys finds that PostgreSQL shows the role (catalog.ts keyShown), and none of any other: it omits key detail
 * where row security is on and where the role holds SELECT neither on the table nor on every key column. It is judged
 * as the identity in force where the law is checked (docs/access.md "Direct SQL access", Direct SQL writers): the role the
 * transaction took on, or else its login, which holds nothing, a login after RESET ROLE too, so it is shown no key.
 * Every law is native (fin.md §7), so no witness is a law function's.
 */
const lawWitness = (
	state: ModelState,
	session: DirectSessionState,
	view: HostState,
	r: Refusal
): Witness => {
	const role = currentRole(state, session)
	const law = Option.getOrUndefined(
		Arr.findFirst(state.host.laws, (l) => l.law === r.violation.law)
	)
	if (role === undefined || law === undefined) {
		return { kind: "withheld" }
	}
	const keys = Arr.map(
		Arr.filter(nativeKeys(law, view), (k) =>
			keyShown(state.install, role.name, k.relation, Record.keys(k.key))
		),
		(k) => k.key
	)
	return keys.length === 0 ? { kind: "withheld" } : { kind: "shown", keys }
}

/**
 * An interruption of a direct writer's session (docs/errors-and-concurrency.md "Transactions and concurrency": interruption is the only cancellation; treat an
 * interrupted write like CommitUnknown). With no call in flight nothing changes. A COMMIT the interruption meets may
 * have finished first, with its own outcome; or it is lost, the caller seeing the interruption or CommitUnknown, and the
 * change committed or not, committed only when COMMIT would have succeeded.
 */
export const directInterruptBranches = (
	state: ModelState,
	id: number,
	session: DirectSessionState
): Arr.NonEmptyReadonlyArray<Branch> => {
	const ended = withSession(state, id, closedDirect)
	const commits =
		session.transaction === "open" && commitRefusals(state.host, session.view).length === 0
	const applied: ModelState = { ...ended, reality: session.view }
	const committed: ReadonlyArray<Branch> = commits
		? [
				{ observation: { kind: "interrupted" }, next: applied },
				{ observation: { kind: "commit-unknown" }, next: applied }
			]
		: []
	return [
		{ observation: { kind: "ok" }, next: state },
		{ observation: { kind: "interrupted" }, next: ended },
		{ observation: { kind: "commit-unknown" }, next: ended },
		...committed,
		...directEndBranches(state, id, session, "commit")
	]
}
