import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isWellFormedText } from "@bjornpagen/grizzle-text/decode"
import { isAsciiDigit } from "@bjornpagen/grizzle-text/text"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { nominal } from "#compiler/core/brand.ts"
import { builder } from "#compiler/core/builder.ts"
import { Refusal } from "#compiler/core/canonical.ts"
import { CompileError, malformedDescription } from "#compiler/core/errors.ts"
import type { ConstantDigest, DefinitionDigest } from "#compiler/core/fingerprint.ts"
import type { Identifier, IdentityKind } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Comparator, compareStrings, type Direction } from "#compiler/core/order.ts"
import { base32Alphabet, sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"

/**
 * The size of PostgreSQL's name type, NAMEDATALEN, its terminating zero byte included: what an identifier and a
 * roster's handle in its names constant are held in.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope a name value, its terminating zero included: an identifier, a roster's handle
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/pg_config_manual.h#L39
 * @quote #define NAMEDATALEN 64
 * @verified 2026-11-20
 */
export const namedatalen = 64

/**
 * The most UTF-8 bytes of one roster handle. A roster's names constant holds its handles as one name[], and a name
 * keeps at most NAMEDATALEN - 1 bytes of its text, clipping a longer one at a character boundary: a longer handle would
 * decode clipped, and two that share their first NAMEDATALEN - 1 bytes would decode alike.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one roster handle in UTF-8, as its roster's names constant holds it in a name
 * @derivation NAMEDATALEN less its terminating zero, as namein clips a name: "len = pg_mbcliplen(s, len, NAMEDATALEN -
 *   1);" (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/name.c, verified 2026-11-20)
 * @from {@link namedatalen}
 */
export const handleMaxBytes = namedatalen - 1

declare const handleBrand: unique symbol

/**
 * A roster's handle, minted only by `parseHandle`: what a roster's Description holds (ir/desc.ts RelationDesc `closed`),
 * so a handle no name holds whole, built (schema/relation.ts admitRoster) or decoded (ir/desc.ts handleShape), cannot be
 * one of a roster's.
 */
export type Handle = string & { readonly [handleBrand]: true }

const handleOf = nominal<string, Handle>()

/**
 * What keeps a text from being a roster's handle: a handle is text its roster's names constant holds in a PostgreSQL
 * name, so it is not empty, which is a hole's name, holds no NUL, which ends a name, and no lone surrogate, which no
 * UTF-8 encodes, and takes at most handleMaxBytes UTF-8 bytes (`bytes` is what it takes).
 */
export type HandleFault =
	| { readonly kind: "empty" }
	| { readonly kind: "nul" }
	| { readonly kind: "loneSurrogate" }
	| { readonly kind: "tooLong"; readonly bytes: number }

/**
 * A text read as a roster's handle (HandleFault), the one reader of the rule: a roster's admission reads each of its
 * handles by it (schema/relation.ts admitRoster), and the command line each handle a `--rename` or `--drop` names
 * (cli/renames.ts).
 */
export const parseHandle = (text: string): Result.Result<Handle, HandleFault> => {
	if (text.length === 0) {
		return Result.err({ kind: "empty" })
	}
	if (text.includes("\u0000")) {
		return Result.err({ kind: "nul" })
	}
	if (!isWellFormedText(text)) {
		return Result.err({ kind: "loneSurrogate" })
	}
	const bytes = utf8Length(text)
	return bytes > handleMaxBytes ? Result.err({ kind: "tooLong", bytes }) : Result.ok(handleOf(text))
}

/** A handle fault as the rule states it, of the handle `handle`. */
export const handleFaultText = (handle: string, fault: HandleFault): string => {
	switch (fault.kind) {
		case "empty":
			return "a handle that is not empty, which is a hole's name"
		case "nul":
			return `a handle that holds no NUL, which ends a PostgreSQL name; ${JSON.stringify(handle)} holds one`
		case "loneSurrogate":
			return `a handle that holds no lone surrogate, which no UTF-8 encodes; ${JSON.stringify(handle)} holds one`
		case "tooLong":
			return `a handle of at most ${handleMaxBytes} UTF-8 bytes, the most a name holds (NAMEDATALEN - 1); ${JSON.stringify(handle)} has ${fault.bytes}`
	}
}

/**
 * The longest identifier PostgreSQL keeps, in bytes: a longer one is truncated, so two names that differ past it are
 * one name.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one identifier: an object's, a column's, a role's or a temporary table's name
 * @derivation NAMEDATALEN less its terminating zero: "The system uses no more than NAMEDATALEN-1 bytes of an
 *   identifier; longer names can be written in commands, but they will be truncated."
 *   (https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/syntax.sgml#L133-L135)
 * @from {@link namedatalen}
 */
export const maxIdentifierBytes = namedatalen - 1

/**
 * The naming door: every PostgreSQL identifier grizzle installs, declared or derived, is minted here from the object's
 * structured identity, its kind and the parts that define it, and nowhere else.
 *
 * Each kind renders by one rule: readable exactly when its identity maps one-to-one into PostgreSQL's
 * maxIdentifierBytes inside the namespace PostgreSQL puts the object in, otherwise hashed, and a name never changes form for its
 * length or a collision.
 *
 * - Readable: a declared name's conversion (its segments, lowercased, joined by single underscores: the schema, tables,
 *   derived relations, rosters' domains, columns, row checks, a relation's whole view and a role's query views), a
 *   closed id's decoded column `<field>_name` beside it in a view, a login's or role's
 *   `<key>__<name>`, its installation's key and its declared name (a role's schema and policies take its role's), or a
 *   word grizzle fixes under its kind's lead
 *   (`check` for a domain's CHECK; in the internals schema the per-installation singletons `ledger`, its files
 *   `ledger_files` and its head `ledger_head`, `refuse`, `borrow`, `borrow_escalating`, `borrow_counts`, `now`,
 *   `now_moved` and `snapshot_guard`; beside them their keys, checks and foreign keys, `__ledger_pk` and the rest).
 *   The declaration rules make each one-to-one in its
 *   namespace: declared names are compared by their conversions (`DeclaredNamespace`, every namespace of declared
 *   names: the schema's relations, rosters and domains, each relation's or view's columns, each table's row checks,
 *   each role's views), none starts with `_`, and one whose conversion is over maxIdentifierBytes is refused; the
 *   installation's key, which leads every client schema, login and role, is not `pg` or `grizzle` (parseInstallationKey),
 *   so none leads with PostgreSQL's `pg_` or grizzle's own word. A name a library derives (DerivedName) is compared in the same
 *   namespace by its conversion, at any length, and names no readable object. A readable constructor takes the name
 *   parsed (`DeclaredName`, minted by `parseDeclaredName`; `SchemaName`, by `parseSchemaName`), so no readable identity
 *   has a name the rule refuses; a login's or role's name is refused when it does not fit with its schema's
 *   (physical/ddl/names.ts).
 * - Hashed: its kind's lead, a readable stem cut to `stemBudget` bytes at a segment boundary, `_` and a digest of the
 *   identity's canonical encoding, the first `5 * digestChars` bits of its SHA-256 as `digestChars` characters of lowercase RFC
 *   4648 base32: keys, foreign keys, range, norm and law checks, indexes, declared dependencies, domain and
 *   text-pattern domains, named by their definitions, constants, sets' domains, law and arm tag columns, laws and their functions and triggers, filter functions, key and unique probes,
 *   a migration's temporaries, a query view's instances past its first, a level's schema of its relations' whole views,
 *   by the level's schema, and the table and whole view of a relation, and
 *   the domain and whole view of a roster,
 *   whose name a library derives, each named by that name, which its schema's namespace keeps unique (derivedTable,
 *   derivedWholeView, derivedRosterDomain).
 *   A kind's lead is its placement's (Placement, leadOf): none for a schema object of the installation's internals
 *   schema, and `__` everywhere else, so no declared name meets a name grizzle derives beside it. The internals
 *   schema holds one declared name, each variant's domain, which is refused a word grizzle fixes there
 *   (DeclaredNamespace.internals) and meets a hashed name only where the census refuses it; two distinct hashed identities meet only where their stems and their
 *   digests do, which the installation's census refuses as DigestCollision (`censusOf`), and a migration's census (`TemporaryCensus`) where a temporary
 *   meets a name standing while the migration runs or another temporary.
 *
 * Every identifier is quoted wherever it is printed, so a readable one that spells a keyword is still a name.
 *
 * The canonical encoding is injective and built once, at the identity's construction: the kind, then each part, a text
 * as its length and itself, a list bracketed, a nested identity by its own canonical encoding. The stem and the display
 * (what a hashed object's COMMENT holds: the identity spelled out) are read off the same parts, and are presentation
 * only.
 *
 * Identities are ordered by their kinds and parts (`compareIdentities`), never by their identifiers: a digest is no
 * order, and an installation-scoped identifier's digest differs from one installation to the next.
 */

/** The lead of a name grizzle derives beside declared ones (Placement `beside`), `__`, which no declared name has. */
const hashedLead = "__"
/** The separator of a hashed name's stem and its digest. */
const digestSeparator = "_"
/** The first segment of the stem of a name a migration sets an object or a role aside under (identity.aside,
 * identity.roleAside). */
const asideSegment = "aside"
/** The first segment of the stem of an installation's live source's name (identity.liveSource). */
const liveSegment = "live"
/** The first segment of the stem of an installation's function owner's name (identity.functionOwner). */
const ownerSegment = "owner"
/** The separator of a role prefix and the name of the role it leads, `<prefix>__<name>` (roleInSpace). */
const roleSeparator = "__"

/**
 * The width of a hashed name's digest, in base32 characters of five bits each: a format constant of the naming door,
 * whose change renames every hashed object.
 *
 * Collision arithmetic: two distinct hashed identities share an identifier only where their stems agree and the first
 * 5 * digestChars = 50 bits of their canonical encodings' SHA-256 do. Over n hashed identities of one installation
 * the chance of any shared digest is at most n(n - 1) / 2 / 2^50: below 4.5 * 10^-8 for n = 10^4 and 4.5 * 10^-6 for
 * n = 10^5, one half only near n = 2^25. One that happens is detected and refused, never installed: `censusOf` checks
 * every hashed identifier an installation mints, and `TemporaryCensus` every temporary a migration mints, and each
 * refuses two identities of one as DigestCollision, which a rename of either one's declaration resolves.
 *
 * @formatConstant the base32 characters of a hashed name's digest
 */
const digestChars = 10

/**
 * The lead PostgreSQL gives a type's array type, which it names `_` and the type's name cut on the right to fit
 * maxIdentifierBytes: "array type names are made by prepending an underscore to the base type name ... (1) truncate the
 * base name on the right as needed" (makeArrayTypeName,
 * https://github.com/postgres/postgres/blob/REL_19_0/src/backend/catalog/pg_type.c#L851-L865, verified 2026-12-08).
 */
const arrayTypeLead = "_"

/**
 * The bytes a hashed name's stem may take: the longest identifier (maxIdentifierBytes) less the lead of a type's array
 * type (arrayTypeLead), the hashed name's lead, its separator and its digest. So every hashed name is at most
 * maxIdentifierBytes - 1 bytes, and a hashed type's array type is `_` and the whole name, its digest's every character
 * spelt: no installed name is a hashed name clipped. No limit of its own: PostgreSQL's identifier length and its array
 * types' lead read against the hashed name's format, whose widths are the format's.
 */
const stemBudget: number =
	maxIdentifierBytes -
	arrayTypeLead.length -
	hashedLead.length -
	digestSeparator.length -
	digestChars

/**
 * The bytes an installation's role prefix may take: what the longest identifier leaves of `<prefix>__<name>` once the
 * longest hashed name the naming door mints for a cluster role has its bytes: the installation's decoder login's,
 * `__live_<digest>` (identity.liveSource), or a role's set aside while logins are renamed, `__aside_<digest>`
 * (identity.roleAside). Their stems are their lead words alone and their digests are of the whole identity, which
 * tells one installation's or one role's from another's, so their length is the same whatever the names they are of,
 * and the budget a constant. So every prefix within it leads the installation's decoder login and every
 * role set aside within maxIdentifierBytes, whatever the installation's names: a prefix too long for them is refused
 * where it is parsed (parseRolePrefix), before any connection or statement, never by a migration's statement. A
 * login's or a role's own name, which its declared names lengthen, is held to maxIdentifierBytes under the longest
 * prefix its configuration declares (RolePrefixBound) before generate writes anything, and with the prefix itself
 * where the role is named (roleInSpace). No limit of its own: maxIdentifierBytes less `<prefix>__<name>`'s separator
 * and the longest hashed role name, `__aside_<digest>`, each a width of the naming door's format.
 */
export const maxRolePrefixBytes: number =
	maxIdentifierBytes -
	roleSeparator.length -
	(hashedLead.length +
		Math.max(liveSegment.length, asideSegment.length, ownerSegment.length) +
		digestSeparator.length +
		digestChars)

/** One part of an identity: a text, a list of parts, or a nested identity. */
export type Part = string | ReadonlyArray<Part> | Identity<IdentityKind>

/**
 * The part of a law a rule judges (identity.lawTrigger, identity.lawFunction): the whole law, or one axis of a family
 * law, its holding axis or its owner copies', predecessor or last axis, each a rule of its own.
 */
export type RulePart =
	| { readonly kind: "law" }
	| { readonly kind: "axis"; readonly axis: "holding" | "owner" | "predecessor" | "last" }

/** What a block of the rule judge runs its rule's statement over (identity.ruleJudgeBlock): a probe's one side of one
 * table, or a whole rule's units. */
export type JudgeRegion =
	| { readonly kind: "probe"; readonly relation: string; readonly side: "added" | "removed" }
	| { readonly kind: "units" }

/**
 * A rule's part as one part of its names' identities, a list: empty for the whole law, the axis for an axis. One list,
 * never spread among its identity's other parts, so the parts after it cannot be read as an axis, nor an axis as one of
 * them: the canonical encoding stays injective.
 */
const rulePartParts = (part: RulePart): ReadonlyArray<string> =>
	part.kind === "law" ? [] : [part.axis]

/** How a rule's part reads in a display: nothing for the whole law. */
const rulePartDisplay = (part: RulePart): string =>
	part.kind === "law" ? "" : `, its ${part.axis} axis`

/** How a kind spells its identifier: readable, or hashed (`<lead><stem>_<digest>`, leadOf). */
type Form = "readable" | "hashed"

/** An identity, minted by its kind's constructor below: the parts that define it, its canonical encoding, its stem's
 * segments and the stem they join to, display, the form its kind renders in, and its identifier. */
export interface Identity<K extends IdentityKind> {
	readonly kind: K
	readonly parts: ReadonlyArray<Part>
	readonly canonical: string
	/** The stem's segments, as cut to the stem's budget: what an identity named for this one extends its stem by. */
	readonly segments: ReadonlyArray<string>
	readonly stem: string
	readonly display: string
	readonly form: Form
	readonly identifier: Identifier<K>
}

/**
 * A kind's rendering: readable as `text`, a declared name's conversion or a name of the installation's own, verbatim;
 * readable as a word grizzle fixes, `word` under its kind's lead (leadOf); or hashed, `<lead><stem>_<digest>`.
 */
type Rendering =
	| { readonly form: "readable"; readonly text: string }
	| { readonly form: "fixed"; readonly word: string }
	| { readonly form: "hashed" }

const readable = (text: string): Rendering => ({ form: "readable", text })
const fixed = (word: string): Rendering => ({ form: "fixed", word })
const hashed: Rendering = { form: "hashed" }

/**
 * Where PostgreSQL holds an object of a kind, which decides the lead of every name grizzle derives for it (leadOf):
 * `internals`, a schema object of the installation's internals schema (core/identity.ts identity.internals), a table, a
 * function, a type or a domain, where the one declared name is a variant's domain, which no word grizzle fixes there
 * and no hashed name there is (DeclaredNamespace.internals, censusOf), so its name takes no lead (`ledger`,
 * `<stem>_<digest>`); `beside`, everywhere else: a declared schema, a table's own namespace (a column, a constraint, an
 * index, a trigger, a policy), the cluster's (a role, a schema), or none, a law's identifier, a statement's variable or a
 * migration's temporary, whose derived names take the lead `__` no declared name has. One placement a kind, so a kind
 * spells its names one way wherever its objects stand: an index or a constraint of a table of the internals schema
 * keeps the lead its kind takes on a declared table.
 */
type Placement = "internals" | "beside"

/** Each kind's placement (Placement): a kind added is placed here, or no identity of it is minted. */
const placementOf: { readonly [K in IdentityKind]: Placement } = {
	schema: "beside",
	table: "beside",
	view: "internals",
	column: "beside",
	decodedColumn: "beside",
	lawColumn: "beside",
	domain: "internals",
	textDomain: "internals",
	paramDomain: "internals",
	rosterDomain: "beside",
	rosterConstant: "internals",
	rosterLive: "internals",
	bitsDomain: "internals",
	digestDomain: "internals",
	variantRow: "internals",
	variantDomain: "internals",
	variantAttribute: "beside",
	closedConstant: "internals",
	libraryFunction: "internals",
	rowFunction: "internals",
	head: "internals",
	headKey: "beside",
	stamp: "internals",
	unitHead: "internals",
	unitHeadKey: "beside",
	unitStamp: "internals",
	headInstant: "beside",
	headStamper: "beside",
	clockGuard: "internals",
	clockMoveGuard: "internals",
	clockTrigger: "beside",
	clockMoveTrigger: "beside",
	primaryKey: "beside",
	key: "beside",
	check: "beside",
	generatedCheck: "beside",
	rangeCheck: "beside",
	normCheck: "beside",
	nfcCheck: "beside",
	dateCheck: "beside",
	integerCheck: "beside",
	exactCheck: "beside",
	boundCheck: "beside",
	byteaCheck: "beside",
	subsetCheck: "beside",
	domainCheck: "beside",
	foreignKey: "beside",
	accessIndex: "beside",
	hashRow: "internals",
	derivedKey: "beside",
	law: "beside",
	patternLaw: "beside",
	variantLaw: "beside",
	login: "beside",
	role: "beside",
	roleSchema: "beside",
	roleView: "beside",
	roleViewInstance: "beside",
	wholeSchema: "beside",
	wholeView: "beside",
	filter: "internals",
	keyProbe: "internals",
	uniqueProbe: "internals",
	policy: "beside",
	ledger: "internals",
	ledgerKey: "beside",
	ledgerCheck: "beside",
	ledgerFiles: "internals",
	ledgerFilesKey: "beside",
	ledgerFilesCheck: "beside",
	ledgerFilesFolder: "beside",
	ledgerHead: "internals",
	ledgerHeadKey: "beside",
	ledgerRun: "internals",
	ledgerRunKey: "beside",
	ledgerRunTarget: "beside",
	sessions: "internals",
	sessionsKey: "beside",
	sessionsColumn: "beside",
	ledgerHeadCheck: "beside",
	ledgerHeadFolder: "beside",
	ledgerFileName: "internals",
	proofs: "internals",
	proofsKey: "beside",
	immutableGuard: "internals",
	immutableTrigger: "beside",
	truncateGuard: "internals",
	truncateTrigger: "beside",
	sealLaw: "beside",
	sealGuard: "internals",
	sealTrigger: "beside",
	founding: "internals",
	foundingKey: "beside",
	founder: "beside",
	foundingJudged: "beside",
	foundingFresh: "internals",
	foundingMarked: "internals",
	foundingFounded: "internals",
	lawTrigger: "beside",
	lawFunction: "internals",
	ruleCapture: "internals",
	heldCapture: "internals",
	captureTrigger: "beside",
	rowProbe: "internals",
	rowProbeBlock: "internals",
	rowProbeTrigger: "beside",
	ruleJudge: "internals",
	dataStepRecheck: "internals",
	ruleJudgePart: "internals",
	ruleNetting: "internals",
	ruleNettedRow: "internals",
	ruleJudgeBlock: "internals",
	storedUpkeep: "internals",
	ruleDelta: "internals",
	ruleDeltaSelection: "beside",
	judgeMarker: "internals",
	judgeSecret: "internals",
	refusal: "internals",
	borrow: "internals",
	borrowEscalating: "internals",
	borrowCounts: "internals",
	snapshotGuard: "internals",
	sessionSeal: "internals",
	claimsEntry: "internals",
	claimsReader: "internals",
	aside: "beside",
	roleAside: "beside",
	swap: "beside",
	liveSource: "beside",
	liveSecret: "internals",
	declaredFunction: "beside",
	rowType: "beside",
	functionOwner: "beside",
	clockNow: "internals",
	clockMoved: "internals",
	lockProtocol: "internals"
}

/**
 * The name an object of the internals schema named `name` held where a grizzle before this spelling laid it out, in its
 * root's schema or in the internals schema: `name` under the lead `__`, as every name grizzle derived was then. Read only
 * by the crossing that carries such an installation across (deploy/diff/relocate.ts, deploy/ledger/ledger.ts
 * formerLedgerStatements), never by a reader of this grizzle's own layout.
 */
export const formerInternalName = (name: string): string => `${hashedLead}${name}`

/**
 * The name of an attribute of a row type grizzle derives in the internals schema, after the object `name` names
 * (`name` of no lead there): `name` under the lead `__`, as a column takes beside its table (Placement `beside`), so a
 * type's attributes are spelled as they were before the internals schema's names dropped their lead, and the crossing
 * that renames the type carries it with its attributes unchanged.
 */
export const attributeOf = (name: string): string => `${hashedLead}${name}`

/** The name in the internals schema of an object a former layout named `former` (formerInternalName's inverse), or
 * undefined for a name of no lead. */
export const internalNameOfFormer = (former: string): string | undefined =>
	former.startsWith(hashedLead) ? former.slice(hashedLead.length) : undefined

/** The lead of a name grizzle derives for an object of kind `kind`: none in the internals schema, else hashedLead. */
const leadOf = (kind: IdentityKind): string => (placementOf[kind] === "internals" ? "" : hashedLead)

const isIdentity = (part: Part): part is Identity<IdentityKind> =>
	typeof part !== "string" && !Array.isArray(part) && Object.hasOwn(part, "canonical")

const encodePart = (part: Part): string => {
	if (typeof part === "string") {
		return `${part.length}:${part}`
	}
	if (isIdentity(part)) {
		return `{${part.canonical}}`
	}
	return `[${part.map(encodePart).join("")}]`
}

/**
 * The first 5 * digestChars bits of the canonical encoding's SHA-256, digestChars characters of lowercase base32: the
 * first digestChars characters of its whole digest's (core/sha256.ts sha256Base32), most significant bits first.
 */
const digestOf = (canonical: string): string =>
	sha256Base32(wellFormed(canonical)).slice(0, digestChars)

const isUpper = (ch: string): boolean => ch >= "A" && ch <= "Z"
const isLower = (ch: string): boolean => ch >= "a" && ch <= "z"

/** Whether a UTF-16 code unit is an ASCII capital, or an ASCII small letter. */
const upperUnit = (c: number): boolean => c >= 65 && c <= 90
const lowerUnit = (c: number): boolean => c >= 97 && c <= 122

/**
 * The segments of a name: split at case boundaries (a lowercase letter or digit before an uppercase one, and the last
 * capital of a run before a lowercase letter, so HTTPRoute is HTTP|Route), at the edges of digit runs, and at every
 * character outside ASCII letters and digits. Each segment is a slice of the name, read by its code units: a character
 * outside ASCII is no letter or digit, nor is either unit of a surrogate pair, so the units split as its code points do.
 */
const nameSegments = (name: string): ReadonlyArray<string> => {
	const segments: Array<string> = []
	let start = 0
	const flush = (end: number) => {
		if (end > start) {
			segments.push(name.slice(start, end).toLowerCase())
		}
	}
	for (let i = 0; i < name.length; i++) {
		const c = name.charCodeAt(i)
		const digit = isAsciiDigit(c)
		if (!(digit || upperUnit(c) || lowerUnit(c))) {
			flush(i)
			start = i + 1
			continue
		}
		if (i > start) {
			const prev = name.charCodeAt(i - 1)
			const next = name.charCodeAt(i + 1)
			if (
				digit !== isAsciiDigit(prev) ||
				(upperUnit(c) && lowerUnit(prev)) ||
				(upperUnit(c) && upperUnit(prev) && lowerUnit(next))
			) {
				flush(i)
				start = i
			}
		}
	}
	flush(name.length)
	return segments
}

/** The conversion of segments a name or a stem split into: joined by single underscores. */
const joined = (segments: ReadonlyArray<string>): string => segments.join("_")

/**
 * The conversion of a name: its segments, lowercased, joined by single underscores. A declared name's is its readable
 * identifier. The package root exports it beside parseDeclaredName, so a generator that writes declared names (den's
 * lowering) reads a name's segments and compares two names as grizzle's namespaces do, never by a rule of its own.
 */
export const conversionOf = (name: string): string => joined(nameSegments(name))

declare const declaredNameBrand: unique symbol
declare const derivedNameBrand: unique symbol
declare const schemaNameBrand: unique symbol

/** A name as declared that keeps the declared-name rule, minted only by `parseDeclaredName`: what every readable
 * identity's constructor takes. */
export type DeclaredName = string & { readonly [declaredNameBrand]: true }

/**
 * A name a library derives for a relation or roster (ir/desc.ts RelationNaming and RosterNaming `derived`: the package
 * root's derivedName, and records' own, program/records.ts), minted only by `parseDerivedName`: a declared name's
 * characters at any length, since no identifier is its conversion. The door names the objects it installs hashed over
 * it (identity.derivedTable, identity.derivedWholeView, identity.derivedRosterDomain), so no readable constructor takes
 * one.
 */
export type DerivedName = string & { readonly [derivedNameBrand]: true }

/**
 * A relation's or roster's name as its schema's namespace took it (DeclaredNamespace): a declared name, or a name a
 * library derives. Two of either kind that convert alike are one name of the namespace.
 */
export type HeldName = DeclaredName | DerivedName

/** A schema's declared name that keeps the schema's rule besides, minted only by `parseSchemaName`. */
export type SchemaName = DeclaredName & { readonly [schemaNameBrand]: true }

const declaredNameOf = nominal<string, DeclaredName>()
const derivedNameOf = nominal<string, DerivedName>()
const schemaName = nominal<DeclaredName, SchemaName>()

/**
 * The characters a declared name is written in: ASCII letters, digits and underscores, a letter first (`__` belongs to
 * grizzle's own names). A scope's name keeps them alone, since it names a rule's variables and never a PostgreSQL
 * identifier, as its type does (types/core/phantom.ts DeclaredName); a declared name keeps them and the rest of
 * parseDeclaredName's rule. The name, or the reason it breaks the rule.
 */
export const parseNameCharacters = (name: string): Result.Result<string, string> => {
	for (const ch of name) {
		if (!(isUpper(ch) || isLower(ch) || isAsciiDigit(ch.charCodeAt(0)) || ch === "_")) {
			return Result.err(
				`a name of ASCII letters, digits and underscores; ${JSON.stringify(ch)} is outside them`
			)
		}
	}
	if (name.startsWith("_")) {
		return Result.err(
			"a name not starting with an underscore, which grizzle keeps for its own names"
		)
	}
	if (name === "") {
		return Result.err("a name with at least one letter or digit")
	}
	if (isAsciiDigit(name.charCodeAt(0))) {
		return Result.err("a name not starting with a digit")
	}
	return Result.ok(name)
}

/** A declared name parsed, with its conversion, read once as the name is parsed. */
interface ParsedName {
	readonly name: DeclaredName
	readonly conversion: string
}

/**
 * How a name breaks the declared-name rule: its characters (parseNameCharacters's reason), or its conversion, the
 * identifier PostgreSQL would be given, whose `bytes` pass maxIdentifierBytes, which PostgreSQL would cut short.
 */
export type NameFault =
	| { readonly kind: "characters"; readonly why: string }
	| { readonly kind: "length"; readonly conversion: string; readonly bytes: number }

/**
 * How a schema's declared name breaks its rule: as any declared name does (NameFault), or by a conversion longer than
 * schemaNameMaxBytes, past which no installation's key and `_` lead it within maxIdentifierBytes (installedSchema).
 */
export type SchemaNameFault =
	| NameFault
	| { readonly kind: "levelTooLong"; readonly conversion: string; readonly bytes: number }

/** The word every schema grizzle names for itself carries, which no installation's key is (parseInstallationKey). */
const internalsWord = "grizzle"

/**
 * The lead of an installation's internals schema, `__grizzle_<key>`: the one PostgreSQL schema that holds everything
 * grizzle makes for the installation that PostgreSQL does not bind to a declared table (identity.internals), so one
 * database holds any number of installations, each with its own ledger, guard, functions and locks. Its spelling is
 * this constant's alone.
 */
export const internalsPrefix = `__${internalsWord}_`

declare const installationKeyBrand: unique symbol

/**
 * An installation's key, the one identity of a migration history (GRZ-2349): declared once, as the key of its entry in
 * its configuration's `installations`, and never derived from a level. Every name of the installation is the key's:
 * its migrations directory `<migrations>/<key>/`, its internals schema `__grizzle_<key>` (identity.internals), its
 * apply lock (sql/catalog.ts AdvisoryLock `apply`), and every client schema `<key>_<level>` (identity.schema), whose
 * roles and role schemas lead with it, so the root level is no different from any other and no two installations of
 * one database share a name. Minted only by parseInstallationKey.
 */
export type InstallationKey = string & { readonly [installationKeyBrand]: true }

const installationKeyOf = nominal<string, InstallationKey>()

/**
 * The most bytes an installation's key takes: maxIdentifierBytes less internalsPrefix, so its internals schema,
 * `__grizzle_<key>`, fits whole.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one installation's key
 * @derivation maxIdentifierBytes less the internals schema's lead (internalsPrefix)
 * @from {@link maxIdentifierBytes}
 */
export const installationKeyMaxBytes: number = maxIdentifierBytes - internalsPrefix.length

/**
 * How a text breaks the installation key's rule: a character outside lowercase ASCII letters and digits, or a first
 * that is no letter (`characters`); `pg` or grizzle's word, either of which would lead its client schemas and roles
 * with `pg_`, PostgreSQL's own, or with grizzle's (`reserved`); or more than installationKeyMaxBytes (`length`).
 */
export type InstallationKeyFault =
	| { readonly kind: "characters"; readonly key: string }
	| { readonly kind: "reserved"; readonly key: string }
	| { readonly kind: "length"; readonly key: string; readonly bytes: number }

/** An installation key fault as the rule states it. */
export const installationKeyFaultText = (fault: InstallationKeyFault): string => {
	switch (fault.kind) {
		case "characters":
			return `an installation key of lowercase ASCII letters and digits, a letter first, and no \`_\`, which separates it from the level in every name it leads; ${JSON.stringify(fault.key)} is not`
		case "reserved":
			return `an installation key other than pg, which PostgreSQL reserves as pg_, and ${internalsWord}, which leads grizzle's own names; ${JSON.stringify(fault.key)} is one`
		case "length":
			return `an installation key of at most ${installationKeyMaxBytes} bytes, so its internals schema ${internalsPrefix}<key> fits ${maxIdentifierBytes}; ${JSON.stringify(fault.key)} takes ${fault.bytes}`
	}
}

/**
 * The rule an installation's key keeps (InstallationKey): `[a-z][a-z0-9]*`, so the key and the `_` after it are the
 * whole lead of every name it leads; not `pg` or grizzle's word; at most installationKeyMaxBytes.
 */
export const parseInstallationKey = (
	key: string
): Result.Result<InstallationKey, InstallationKeyFault> => {
	if (
		key === "" ||
		!isLower(key.charAt(0)) ||
		![...key].every((ch) => isLower(ch) || isAsciiDigit(ch.charCodeAt(0)))
	) {
		return Result.err({ kind: "characters", key })
	}
	if (key === "pg" || key === internalsWord) {
		return Result.err({ kind: "reserved", key })
	}
	const bytes = utf8Length(key)
	return bytes > installationKeyMaxBytes
		? Result.err({ kind: "length", key, bytes })
		: Result.ok(installationKeyOf(key))
}

/**
 * The most bytes a level's conversion takes: maxIdentifierBytes less the shortest key's lead, one letter and `_`, so
 * some installation installs it within maxIdentifierBytes; an installation whose key leaves it no room is refused where
 * it is installed (installedSchema).
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one declared schema's conversion, any level's
 * @derivation maxIdentifierBytes less the shortest installation key and its separator
 * @from {@link maxIdentifierBytes}
 */
export const schemaNameMaxBytes: number = maxIdentifierBytes - 2

/**
 * The internals schema of the installation of key `key`, `__grizzle_<key>`: the identifier identity.internals mints,
 * which the apply runner names the installation's ledger, run, proofs and guard by.
 */
export const internalsSchema = (key: InstallationKey): string => `${internalsPrefix}${key}`

/**
 * The declared-name rule, the one judgement of a name every declaration of one reads (`parseDeclaredName`,
 * `admitDeclaredName`, `parseSchemaName`, `DeclaredNamespace`): its characters (parseNameCharacters), then its
 * conversion within maxIdentifierBytes. The name parsed, with its conversion, or how it breaks the rule.
 */
const parsedName = (name: string): Result.Result<ParsedName, NameFault> => {
	const named = parseNameCharacters(name)
	if (!named.ok) {
		return Result.err({ kind: "characters", why: named.error })
	}
	const conversion = conversionOf(named.value)
	const bytes = utf8Length(conversion)
	return bytes > maxIdentifierBytes
		? Result.err({ kind: "length", conversion, bytes })
		: Result.ok({ name: declaredNameOf(named.value), conversion })
}

/** A name fault as the rule states it. */
export const nameFaultText = (fault: SchemaNameFault): string => {
	switch (fault.kind) {
		case "characters":
			return fault.why
		case "length":
			return `a name whose conversion fits ${maxIdentifierBytes} bytes; its conversion ${fault.conversion} takes ${fault.bytes}`
		case "levelTooLong":
			return `a name whose conversion fits ${schemaNameMaxBytes} bytes, so an installation's key and \`_\` lead it within ${maxIdentifierBytes}; its conversion ${fault.conversion} takes ${fault.bytes}`
	}
}

/**
 * A name fault as the refusal of `declaration` (a kind and a name: `roster name "CatalogSyncNodesKind"`) at `loc`:
 * IdentifierTooLong, naming the identifier PostgreSQL would cut short and its bytes, for a conversion past
 * maxIdentifierBytes; MalformedDescription, the rule's statement of it, for any other.
 */
const faultRefusal = (
	fault: SchemaNameFault,
	declaration: string,
	loc: SourceLoc
): CompileError => {
	switch (fault.kind) {
		case "length":
		case "levelTooLong":
			return CompileError.make({
				_tag: "IdentifierTooLong",
				at: loc,
				declaration,
				identifier: fault.conversion,
				bytes: fault.bytes,
				limit: fault.kind === "length" ? maxIdentifierBytes : schemaNameMaxBytes
			})
		case "characters":
			return malformedDescription(loc, `the declared ${declaration} as ${nameFaultText(fault)}`)
	}
}

/**
 * The rule a declared name keeps: its characters' (parseNameCharacters), and a conversion (its segments, lowercased,
 * joined by single underscores) within maxIdentifierBytes. Two declared names of one namespace whose conversions agree are one
 * name, which the declaring passes refuse (`DeclaredNamespace`). The name, parsed, or how it breaks the rule
 * (`nameFaultText` states it). The package root exports it, so a generator that writes declared names (den's lowering)
 * judges each by this rule where it derives it, never by a rule of its own.
 */
export const parseDeclaredName = (name: string): Result.Result<DeclaredName, NameFault> =>
	Result.map(parsedName(name), (parsed) => parsed.name)

/**
 * The rule a name a library derives keeps (DerivedName): a declared name's characters (parseNameCharacters), at any
 * length, the rule every relation's or roster's name keeps, so a lookup of one by its text parses it so. The name,
 * parsed, or how it breaks the rule, its characters.
 */
export const parseDerivedName = (name: string): Result.Result<DerivedName, NameFault> => {
	const named = parseNameCharacters(name)
	return named.ok
		? Result.ok(derivedNameOf(named.value))
		: Result.err({ kind: "characters", why: named.error })
}

/**
 * A name a library derives admitted where its relation or roster is built, `declaration` (its kind and name) at `loc`:
 * the name, parsed by the derived-name rule (parseDerivedName), or its refusal, MalformedDescription for its characters.
 */
export const admitDerivedName = (
	name: string,
	declaration: string,
	loc: SourceLoc
): Result.Result<DerivedName, CompileError> =>
	Result.mapError(parseDerivedName(name), (fault) => faultRefusal(fault, declaration, loc))

/**
 * A declared name admitted where it is written, `declaration` (its kind and name) at `loc`: the name, parsed by the
 * declared-name rule, or its refusal (`faultRefusal`), IdentifierTooLong for an identifier PostgreSQL would cut short.
 * Every builder that takes a declared name admits it here (schema/protocol.ts requireDeclaredName), so a name past
 * PostgreSQL's identifiers is refused where it is written, never where a later stage reads it; ownership declares it by
 * the same rule (DeclaredNamespace).
 */
export const admitDeclaredName = (
	name: string,
	declaration: string,
	loc: SourceLoc
): Result.Result<DeclaredName, CompileError> =>
	Result.mapError(parseDeclaredName(name), (fault) => faultRefusal(fault, declaration, loc))

/**
 * Whether a lead `<lead>__...` starts its name with `pg_`, which PostgreSQL reserves for its own schemas and roles: a
 * lead of `pg_` and more, or `pg` itself, which the separator `__` follows. The one test of the reservation, a schema
 * name's conversion's and a role prefix's.
 */
const reservedLead = (lead: string): boolean => lead === "pg" || lead.startsWith("pg_")

/**
 * The rule a schema's declared name keeps: `parseDeclaredName`'s, and a conversion within schemaNameMaxBytes, so an
 * installation's key leads it (installedSchema). A level's conversion names no schema alone: every installation
 * installs it as `<key>_<conversion>`, so no conversion is reserved, the key's rule holding `pg_` and grizzle's word
 * off every lead (parseInstallationKey). The name, parsed, or how it breaks the rule.
 */
export const parseSchemaName = (name: string): Result.Result<SchemaName, SchemaNameFault> =>
	Result.flatMap(
		parsedName(name),
		({ name: declared, conversion }): Result.Result<SchemaName, SchemaNameFault> =>
			utf8Length(conversion) > schemaNameMaxBytes
				? Result.err({ kind: "levelTooLong", conversion, bytes: utf8Length(conversion) })
				: Result.ok(schemaName(declared))
	)

/**
 * A schema's declared name admitted where it is declared, at `loc`: the name, parsed by the schema's rule
 * (parseSchemaName), or its refusal (`faultRefusal`), IdentifierTooLong for an identifier PostgreSQL would cut short.
 */
export const admitSchemaName = (
	name: string,
	loc: SourceLoc
): Result.Result<SchemaName, CompileError> =>
	Result.mapError(parseSchemaName(name), (fault) =>
		faultRefusal(fault, `schema name ${JSON.stringify(name)}`, loc)
	)

declare const rolePrefixBrand: unique symbol

/** An installation's role prefix, verbatim as its connection gives it: minted only by `parseRolePrefix`. */
export type RolePrefix = string & { readonly [rolePrefixBrand]: true }

const rolePrefixOf = nominal<string, RolePrefix>()

/**
 * Why a text is no role prefix: not a string; empty; a character outside lowercase ASCII letters, digits and `_`; a
 * first character that is no letter, a digit or a `_`, which would lead `<prefix>__<stem>` as a hashed name's `__` does;
 * an `_` at `at` that stands between no two letters or digits, a `__` or a last `_`, either of which moves the first
 * `__` of `<prefix>__<stem>` off the prefix's end, so the role would read as another prefix's; `pg` or `pg_` first, which
 * leads its roles with `pg_`, PostgreSQL's own (reservedLead); or longer than maxRolePrefixBytes, past which the decoder
 * login or a role set aside would not fit under it.
 */
export type RolePrefixFault =
	| { readonly kind: "notText" }
	| { readonly kind: "empty" }
	| { readonly kind: "character"; readonly at: number; readonly character: string }
	| { readonly kind: "notLetterFirst" }
	| { readonly kind: "underscore"; readonly at: number }
	| { readonly kind: "reserved" }
	| { readonly kind: "length"; readonly bytes: number; readonly limit: number }

/** What a role prefix fault asks of the prefix, as a refusal states it. */
export const rolePrefixFaultText = (fault: RolePrefixFault): string => {
	switch (fault.kind) {
		case "notText":
			return "a string"
		case "empty":
			return "at least one character"
		case "character":
			return `lowercase ASCII letters, digits and _ alone, not ${JSON.stringify(fault.character)} at ${fault.at}`
		case "notLetterFirst":
			return "a letter first, not a digit or _"
		case "underscore":
			return `each _ between two letters or digits, not the _ at ${fault.at}, so the __ that parts a prefix from its role's stem is the first of the role`
		case "reserved":
			return "a first segment other than pg, which would lead every role with pg_, PostgreSQL's own"
		case "length":
			return `at most ${fault.limit} bytes, not ${fault.bytes}, so the installation's decoder login and a role set aside fit under it within PostgreSQL's ${maxIdentifierBytes}`
	}
}

/**
 * The index of the first `_` of `prefix`, a text of prefix units led by a letter, that stands between no two letters or
 * digits: one before another `_` or last; undefined where every `_` joins two words.
 */
const strayUnderscore = (prefix: string): number | undefined => {
	for (let at = 0; at < prefix.length; at++) {
		if (
			prefix.charCodeAt(at) === 0x5f &&
			(at === prefix.length - 1 || prefix.charCodeAt(at + 1) === 0x5f)
		) {
			return at
		}
	}
	return undefined
}

/** Whether `code` is a lowercase ASCII letter, a digit or `_`: a character of a lowercase PostgreSQL identifier. */
const isPrefixUnit = (code: number): boolean =>
	(code >= 0x61 && code <= 0x7a) || isAsciiDigit(code) || code === 0x5f

/**
 * The rule a role prefix keeps, used verbatim, never converted: words of lowercase ASCII letters and digits joined by
 * single `_`s, led by a letter, `[a-z][a-z0-9]*(_[a-z0-9]+)*`, so its last character is no `_` and it holds no `__`, and
 * `<prefix>__<stem>` parts at its first `__`, the prefix's end; leading no role with `pg_` (reservedLead); and within
 * maxRolePrefixBytes, so the hashed role names fit under it. Each role it leads is held to maxIdentifierBytes with its
 * name (roleInSpace). The prefix, as given, or the fault it breaks the rule by.
 */
export const parseRolePrefix = (prefix: string): Result.Result<RolePrefix, RolePrefixFault> => {
	if (prefix === "") {
		return Result.err({ kind: "empty" })
	}
	for (let at = 0; at < prefix.length; at++) {
		const code = prefix.charCodeAt(at)
		if (!isPrefixUnit(code)) {
			return Result.err({ kind: "character", at, character: prefix.charAt(at) })
		}
	}
	if (!lowerUnit(prefix.charCodeAt(0))) {
		return Result.err({ kind: "notLetterFirst" })
	}
	const loose = strayUnderscore(prefix)
	if (loose !== undefined) {
		return Result.err({ kind: "underscore", at: loose })
	}
	if (reservedLead(prefix)) {
		return Result.err({ kind: "reserved" })
	}
	const bytes = utf8Length(prefix)
	return bytes > maxRolePrefixBytes
		? Result.err({ kind: "length", bytes, limit: maxRolePrefixBytes })
		: Result.ok(rolePrefixOf(prefix))
}

/**
 * Where an installation's roles live in the cluster, whose roles every database shares: at their stems, the names a
 * login's or role's identity spells (`loginIdentity`, `roleIdentity`), which `grizzle generate` commits; or each under
 * the installation's role prefix, verbatim, `<prefix>__<stem>`. A stem is two conversions joined by its one `__`, a
 * letter first, and a prefix holds no `__` and ends in a letter or a digit (parseRolePrefix), so a prefixed role's first
 * `__` is its prefix's end, two prefixes part before the first `__` of either name, and no prefixed name is a stem: the
 * roles of two installations of distinct role spaces are disjoint, and a role's lead names its installation.
 */
export type RoleSpace =
	| { readonly kind: "stems" }
	| { readonly kind: "prefixed"; readonly prefix: RolePrefix }

/** The role space under the role prefix `text`, as parseRolePrefix admits it, or the fault it breaks the rule by. */
export const prefixedSpaceOf = (text: string): Result.Result<RoleSpace, RolePrefixFault> =>
	Result.map(parseRolePrefix(text), (prefix) => ({ kind: "prefixed", prefix }))

/** An installed role past PostgreSQL's maxIdentifierBytes, which no installation can create or log in as: the role,
 * its bytes and the limit. */
export interface InstalledRoleTooLong {
	readonly role: string
	readonly bytes: number
	readonly limit: number
}

/** The bytes of the PostgreSQL role `<prefix>__<name>` for a prefix of `prefixBytes` bytes: the one count of a prefixed
 * role's bytes, which longestRoleBytes reads. */
const prefixedBytes = (prefixBytes: number, name: string): number =>
	prefixBytes + roleSeparator.length + utf8Length(name)

declare const clusterRoleBrand: unique symbol

/**
 * A role in the cluster an installation of one role space creates or logs in as: the name the naming door mints under
 * the space, minted only by roleInSpace, which refuses one past maxIdentifierBytes, and hashedRoleInSpace, whose
 * names fit by construction.
 */
export type ClusterRole = string & { readonly [clusterRoleBrand]: true }

const clusterRoleOf = nominal<string, ClusterRole>()

/** `name` under role space `space`: itself among the stems, `<prefix>__<name>` under a prefix. */
const spaced = (space: RoleSpace, name: string): string =>
	space.kind === "stems" ? name : `${space.prefix}${roleSeparator}${name}`

/**
 * The PostgreSQL role the installation of role space `space` installs for a login's or role's stem `name`, the name
 * the naming door mints for it (loginIdentity, roleIdentity), or its refusal past maxIdentifierBytes, which a prefix
 * that lengthens it past PostgreSQL's identifier makes: the one place a stem's cluster role is made.
 */
export const roleInSpace = (
	space: RoleSpace,
	name: string
): Result.Result<ClusterRole, InstalledRoleTooLong> => {
	const role = spaced(space, name)
	const bytes = utf8Length(role)
	return bytes > maxIdentifierBytes
		? Result.err({ role, bytes, limit: maxIdentifierBytes })
		: Result.ok(clusterRoleOf(role))
}

/** The kinds of identity the naming door mints a cluster role of hashed, its stem its lead word alone. */
export type HashedRoleKind = "liveSource" | "functionOwner" | "roleAside"

/**
 * The PostgreSQL role the installation of role space `space` installs for the hashed role `role`, its decoder login
 * (identity.liveSource), its function owner (identity.functionOwner) or a role set aside (identity.roleAside): whose
 * stem is its lead word alone, so its length is one whatever it names, and every prefix within maxRolePrefixBytes
 * leads it within maxIdentifierBytes, so it has no refusal.
 */
export const hashedRoleInSpace = (
	space: RoleSpace,
	role: Identifier<HashedRoleKind>
): ClusterRole => clusterRoleOf(spaced(space, role))

declare const rolePrefixBoundBrand: unique symbol

/**
 * The bytes of the longest role prefix any installation of one configuration is under (GrizzleConfig
 * `rolePrefixBytes`), a fact of its deployment: 0 where every installation's roles are at their stems, as a production
 * database's alone on its cluster, else the bytes of the longest prefix one is under, as a test harness's that installs
 * each case under a prefix of its own. An integer from 0 to maxRolePrefixBytes, minted only by parseRolePrefixBound.
 */
export type RolePrefixBound = number & { readonly [rolePrefixBoundBrand]: true }

const rolePrefixBoundOf = nominal<number, RolePrefixBound>()

/** A configuration's `rolePrefixBytes`, read as its RolePrefixBound, or undefined for a value that is no integer from 0
 * to maxRolePrefixBytes. */
export const parseRolePrefixBound = (value: unknown): RolePrefixBound | undefined =>
	typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxRolePrefixBytes
		? rolePrefixBoundOf(value)
		: undefined

/**
 * The bytes of the longest PostgreSQL role the role the naming door names `name` installs as in an installation whose
 * role space is within `bound` (prefixPastBound): the name alone under a bound of 0, every role at its stem, else the
 * name under a prefix of the bound's bytes (roleInSpace), longer than at its stem. A configuration's roles that fit
 * maxIdentifierBytes so are each installed whole under every role space within its bound.
 */
export const longestRoleBytes = (bound: RolePrefixBound, name: string): number =>
	bound === 0 ? utf8Length(name) : prefixedBytes(bound, name)

/** The bytes of role space `space`'s prefix where they pass `bound`; undefined where the space is within it, its roles
 * at their stems or under a prefix of at most the bound's bytes. */
export const prefixPastBound = (space: RoleSpace, bound: RolePrefixBound): number | undefined => {
	if (space.kind === "stems") {
		return undefined
	}
	const bytes = utf8Length(space.prefix)
	return bytes > bound ? bytes : undefined
}

/** Whether `text` is a declared name's conversion, as the naming door spells one: what a stem's two parts each are. */
const isConversion = (text: string): boolean => parsedName(text).ok && conversionOf(text) === text

/**
 * The forms a drafted statement names a role of the installation in, each the identifier the naming door mints: a
 * login's or role's stem, `<key>__<name>`, its installation's key and its name's conversion joined by their one `__`
 * (loginIdentity, roleIdentity);
 * the name a migration sets a role aside under while it renames logins (identity.roleAside), hashed, `__aside_<digest>`;
 * the installation's live source's, its decoder login's (identity.liveSource), hashed, `__live_<digest>`; or the
 * installation's function owner's (identity.functionOwner), hashed, `__owner_<digest>`. A hashed
 * role name's stem is its lead word alone (maxRolePrefixBytes), so its form is read by its lead and its digest, with no
 * segment of any name to read back.
 *
 * These are the forms every committed folder holds: a folder is history, its files' digests in the installation's
 * ledger, and migrate reads all of them (adapter/migrate/input.ts), and no folder names a role in any other.
 */
export type RoleNameForm = "stem" | "former" | "aside" | "liveSource" | "functionOwner"

/**
 * How a folder names its installation's roles, decided by the installation's record, never by a name's text alone:
 * `keyed`, every folder of a keyed installation and every folder after its crossing, each role by its stem
 * `<key>__<name>`; or `former`, each folder before the crossing and the crossing's own, which also names roles as the
 * installation named them before it had a key, `<lead>__<conversion>`, the lead one of `leads`, the pre-key level
 * schemas the record names. A former name is filled under the space the crossing binds (adapter/migrate/former-roles.ts
 * bindFormerRoles), a stem under the connection's.
 */
export type RoleNaming =
	| { readonly kind: "keyed" }
	| { readonly kind: "former"; readonly leads: NonEmptyReadonlyArray<string> }

/** Whether `text` is a hashed name's digest: digestChars characters of lowercase base32. */
const isDigest = (text: string): boolean =>
	text.length === digestChars && Array.from(text).every((ch) => base32Alphabet.includes(ch))

/** The stem of a hashed name under the lead `lead`, read off it by the inverse of mint's rendering
 * (`<lead><stem>_<digest>` less its lead, its separator and its digest), or undefined for a name of no such shape. */
const hashedStem = (name: string, lead: string): string | undefined => {
	const digestAt = name.length - digestChars
	return name.startsWith(lead) &&
		digestAt - digestSeparator.length > lead.length &&
		utf8Length(name) <= maxIdentifierBytes &&
		name.slice(digestAt - digestSeparator.length, digestAt) === digestSeparator &&
		isDigest(name.slice(digestAt))
		? name.slice(lead.length, digestAt - digestSeparator.length)
		: undefined
}

/**
 * What an installed identifier says it is, for a migration's name to read (deploy/render/naming.ts): a hashed one's
 * stem, under the lead `__` beside a declared table or none in the internals schema (leadOf), and a readable one whole,
 * which is its conversion or a word the naming door fixes (`__instant`, `ledger`), of no hashed name's shape.
 */
export const stemOf = (identifier: string): string =>
	hashedStem(identifier, hashedLead) ?? hashedStem(identifier, "") ?? identifier

/** What an installed identifier's digest is (identifierDigest): a hashed one's, the digestChars characters its identity
 * minted it with, or none for a readable one. */
export type IdentifierDigest =
	| { readonly kind: "hashed"; readonly digest: string }
	| { readonly kind: "readable" }

/**
 * The digest an installed identifier ends in, under either lead (stemOf's companion): the cross-check a crossing pairs a
 * recorded identity with its target by, beside the recorded identity itself (deploy/diff/relocate.ts), so a stem changed
 * around one digest is the same object and no two digests are.
 */
export const identifierDigest = (identifier: string): IdentifierDigest =>
	hashedStem(identifier, hashedLead) === undefined && hashedStem(identifier, "") === undefined
		? { kind: "readable" }
		: { kind: "hashed", digest: identifier.slice(identifier.length - digestChars) }

/**
 * A login's or role's stem, `<key>__<conversion>`: its installation's key and its declared name's conversion joined by
 * their one `__`, the one spelling loginOf and roleOf mint and readRoleStem reads back.
 */
const roleStemText = (key: InstallationKey, conversion: string): string => `${key}__${conversion}`

/** A stem read back (readRoleStem): its key and its name's conversion, or `none` for a text of no stem's shape. */
type ReadRoleStem =
	| { readonly kind: "stem"; readonly key: InstallationKey; readonly conversion: string }
	| { readonly kind: "none" }

/**
 * The inverse of roleStemText: the key a stem leads with, by the key's own rule (parseInstallationKey), which holds no
 * `_`, so the first `__` ends it; then the declared name's conversion. Never the conversion rule for the key: a key
 * with a letter-digit boundary (`qti2`, a test's `gz108ao`) is no conversion of itself, and is a key.
 */
const readRoleStem = (stem: string): ReadRoleStem => {
	const at = stem.indexOf("__")
	if (at <= 0) {
		return { kind: "none" }
	}
	const key = parseInstallationKey(stem.slice(0, at))
	const conversion = stem.slice(at + 2)
	return key.ok && isConversion(conversion)
		? { kind: "stem", key: key.value, conversion }
		: { kind: "none" }
}

/**
 * Whether `name` is a former role's name under `naming`: `<lead>__<conversion>`, its lead one the record names. A
 * lead is a conversion, which holds no `__`, so the first `__` ends it.
 */
const isFormerName = (name: string, naming: RoleNaming): boolean => {
	if (naming.kind === "keyed") {
		return false
	}
	const at = name.indexOf("__")
	return at > 0 && naming.leads.includes(name.slice(0, at)) && isConversion(name.slice(at + 2))
}

/** The form `name` names a role of the installation in under `naming`, or undefined for any other text. */
export const roleNameForm = (name: string, naming: RoleNaming): RoleNameForm | undefined => {
	if (isFormerName(name, naming)) {
		return "former"
	}
	if (readRoleStem(name).kind === "stem") {
		return "stem"
	}
	const lead = hashedStem(name, hashedLead)
	if (lead === undefined) {
		return undefined
	}
	if (lead === asideSegment) {
		return "aside"
	}
	if (lead === ownerSegment) {
		return "functionOwner"
	}
	return lead === liveSegment ? "liveSource" : undefined
}

/**
 * The stem of the cluster role `role` when it lies in the namespace of the installation of key `key` and role space
 * `space`: `<key>__<conversion>` under the space (roleInSpace), the names its
 * migrations can create, a login's or a role's of any of its snapshots; undefined for every other role, another
 * installation's, another space's or none's. A conversion holds no `__`, so the parts are read without guessing.
 */
const namespaceStem = (
	space: RoleSpace,
	key: InstallationKey,
	role: string
): string | undefined => {
	const lead = space.kind === "stems" ? "" : `${space.prefix}__`
	if (!role.startsWith(lead)) {
		return undefined
	}
	const stem = role.slice(lead.length)
	const read = readRoleStem(stem)
	return read.kind === "stem" && read.key === key ? stem : undefined
}

/**
 * A cluster role an installation creates, by what it is: a login's or a role's, by its stem (namespaceStem); the
 * decoder login of the installation's live source (identity.liveSource); or its function owner
 * (identity.functionOwner).
 */
export type InstallationRole =
	| { readonly kind: "stem"; readonly stem: string }
	| { readonly kind: "liveSource" }
	| { readonly kind: "functionOwner" }

/**
 * The one reading of the roles the installation of key `key` and role space `space` creates in the cluster: a
 * classifier of a cluster role as one of them (InstallationRole), or undefined for every other
 * role, another installation's, another space's or none's. Every role an installation's migrations create is a stem
 * under the space, `<key>__<conversion>`, or one of the hashed roles minted from its key, its live source's decoder
 * login and its function owner, under the space (roleInSpace); a migration's renames set a role aside only
 * inside the migration's transaction (identity.roleAside), so no role aside outlives one. What collects an
 * installation's roles, uninstall's and a test template's sweep, reads it, and nothing else names them.
 */
export const installationRoleOf = (
	space: RoleSpace,
	key: InstallationKey
): ((role: string) => InstallationRole | undefined) => {
	const hashedRoles = new Map<string, InstallationRole>([
		[hashedRoleInSpace(space, identifierOf(identity.liveSource(key))), { kind: "liveSource" }],
		[hashedRoleInSpace(space, identifierOf(identity.functionOwner(key))), { kind: "functionOwner" }]
	])
	return (role) => {
		const stem = namespaceStem(space, key, role)
		return stem === undefined ? hashedRoles.get(role) : { kind: "stem", stem }
	}
}

/** Whether two names, declared or derived, are one name of a namespace: their segments agree, so the door renders both
 * as one conversion (TaskNote, Task_Note and task_note). */
export const declaredAlike = (a: HeldName, b: HeldName): boolean =>
	conversionOf(a) === conversionOf(b)

/**
 * The columns PostgreSQL holds in every table before any it declares, its system columns
 * (src/backend/catalog/heap.c, the SysAtt it reads by SystemAttributeByName): a table that declares
 * a column of one of their names is refused, 42701 "column name ... conflicts with a system column name". Every name
 * grizzle derives for a column of its own, a law column's or a hidden accumulator's, starts with `__` (hashedLead), so
 * none is one of them.
 */
const systemColumns: Held = {
	holder: "PostgreSQL's system columns, which every table holds",
	names: new Map(
		["ctid", "xmin", "cmin", "xmax", "cmax", "tableoid"].map(
			(column) => [column, `the system column ${column}`] as const
		)
	)
}

/**
 * The names a namespace holds before any declaration, each to the object holding it, and `holder`, who holds them, for a
 * refusal to name.
 */
interface Held {
	readonly holder: string
	readonly names: ReadonlyMap<string, string>
}

/** No name held: a namespace of declared names other than a relation's columns or the internals schema's. */
const noneHeld: Held = { holder: "no one", names: new Map() }

/** The suffix of a decoded column's name after its field's conversion. */
const decodedSuffix = "_name"

/**
 * The bytes a closed-id field's conversion may take: maxIdentifierBytes less its decoded column's suffix, `_name`, so
 * the decoded column `<field>_name` each role view shows beside the code fits PostgreSQL's identifier. No limit of its
 * own: PostgreSQL's identifier read against the decoded column's form.
 */
export const closedIdFieldBytes: number = maxIdentifierBytes - decodedSuffix.length

/**
 * One PostgreSQL namespace of declared names: the schema's relations, rosters and domains; a table's, closed
 * relation's, derived relation's or role view's columns; a table's row checks; a role's views. It holds each conversion
 * taken, with the declaration that took it and where, beside the names PostgreSQL holds there before any declaration
 * (`held`): a relation's columns its system columns (`columns`), which every table a relation may
 * install as holds, and no other namespace any. The door renders a declared name as its conversion, so two
 * declarations of one conversion would be one identifier: they are one name declared twice; and a declaration of a
 * conversion PostgreSQL holds would be an identifier it refuses.
 */
export class DeclaredNamespace {
	readonly #what: string
	readonly #held: Held
	readonly #taken = new Map<string, { readonly declaration: string; readonly loc: SourceLoc }>()

	private constructor(what: string, held: Held) {
		this.#what = what
		this.#held = held
	}

	/** A namespace PostgreSQL holds no name in, `what` naming it in a refusal: "relation Task's check". */
	static of(what: string): DeclaredNamespace {
		return new DeclaredNamespace(what, noneHeld)
	}

	/** A relation's columns, `what` naming them in a refusal ("relation Task's field"), PostgreSQL's system columns held. */
	static columns(what: string): DeclaredNamespace {
		return new DeclaredNamespace(what, systemColumns)
	}

	/**
	 * The installation's internals schema's names, where every variant's domain stands beside the objects grizzle makes
	 * there under words it fixes (internalsWords), each of no lead: `what` naming them in a refusal ("variant"). A
	 * variant whose conversion is one of those words would name grizzle's own object, so the namespace holds them.
	 */
	static internals(what: string): DeclaredNamespace {
		return new DeclaredNamespace(what, internalsHeld())
	}

	/**
	 * Declares `name`, a `kind` (relation, field, check...) at `loc`: the name, parsed, or its refusal,
	 * IdentifierTooLong for a conversion past maxIdentifierBytes, MalformedDescription for a name whose characters
	 * `parseDeclaredName` refuses or whose conversion PostgreSQL holds in the namespace,
	 * and IdentifierCollision, with both places, for a name whose conversion an earlier declaration took, the same name
	 * declared twice included.
	 */
	declare(name: string, kind: string, loc: SourceLoc): Result.Result<DeclaredName, CompileError> {
		return Result.flatMap(this.#parsed(name, kind, loc), (parsed) =>
			Result.map(this.#take(name, parsed.conversion, kind, loc), () => parsed.name)
		)
	}

	/** `name`, a `kind` at `loc`, parsed by the declared-name rule, or its refusal (`faultRefusal`): the one parse of a
	 * name the namespace declares. */
	#parsed(name: string, kind: string, loc: SourceLoc): Result.Result<ParsedName, CompileError> {
		const parsed = parsedName(name)
		return parsed.ok
			? Result.ok(parsed.value)
			: Result.err(faultRefusal(parsed.error, `${kind} name ${JSON.stringify(name)}`, loc))
	}

	/**
	 * Declares `name`, a closed-id column of the relation `relation`, at `loc`, with its decoded column `<field>_name`
	 * (identity.decodedColumn), which the namespace takes beside it: the name, parsed as `declare` parses it, or its
	 * refusal as `declare`'s, DecodedColumnTooLong where its conversion passes closedIdFieldBytes, so its decoded column
	 * would pass PostgreSQL's identifier, and IdentifierCollision where another column's conversion is its decoded
	 * column's, in either order. The one door of a decoded column's fit and its uniqueness, a relation's, a closed
	 * relation's, a derived relation's and a role query entry's columns alike.
	 */
	declareClosedId(
		name: string,
		relation: string,
		loc: SourceLoc
	): Result.Result<DeclaredName, CompileError> {
		return Result.flatMap(this.#parsed(name, "field", loc), ({ name: declared, conversion }) => {
			const bytes = utf8Length(conversion)
			if (bytes > closedIdFieldBytes) {
				return Result.err(
					CompileError.make({
						_tag: "DecodedColumnTooLong",
						at: loc,
						relation,
						field: name,
						conversion,
						bytes,
						limit: closedIdFieldBytes
					})
				)
			}
			return Result.flatMap(this.#take(name, conversion, "field", loc), () =>
				Result.map(
					this.#take(
						`${name}${decodedSuffix}`,
						`${conversion}${decodedSuffix}`,
						"decoded column of field",
						loc
					),
					() => declared
				)
			)
		})
	}

	/**
	 * Declares `name`, a name a library derives for a `kind` at `loc` (DerivedName), into the same namespace as every
	 * declared name: the name, parsed by the derived-name rule (parseDerivedName), at any length, since it names no
	 * identifier, or its refusal: MalformedDescription for its characters or a conversion PostgreSQL holds, and
	 * IdentifierCollision for a conversion an earlier declaration took, a declared name's or a derived one's, as
	 * `declare` refuses it.
	 */
	declareDerived(
		name: string,
		kind: string,
		loc: SourceLoc
	): Result.Result<DerivedName, CompileError> {
		const parsed = parseDerivedName(name)
		if (!parsed.ok) {
			return Result.err(faultRefusal(parsed.error, `${kind} name ${JSON.stringify(name)}`, loc))
		}
		return Result.map(this.#take(name, conversionOf(parsed.value), kind, loc), () => parsed.value)
	}

	/**
	 * Takes `conversion`, the conversion of `name`, a `kind` at `loc`, or refuses it: MalformedDescription where
	 * PostgreSQL holds it in the namespace, IdentifierCollision where an earlier declaration took it.
	 */
	#take(
		name: string,
		conversion: string,
		kind: string,
		loc: SourceLoc
	): Result.Result<string, CompileError> {
		const holding = this.#held.names.get(conversion)
		if (holding !== undefined) {
			return Result.err(
				malformedDescription(
					loc,
					`the declared ${kind} name ${JSON.stringify(name)} as a name whose conversion is none of ${this.#held.holder} (${[...this.#held.names.keys()].join(", ")}); its conversion ${conversion} is ${holding}'s`
				)
			)
		}
		const declaration = `${kind} ${name}`
		const prior = this.#taken.get(conversion)
		if (prior !== undefined) {
			return Result.err(
				CompileError.make({
					_tag: "IdentifierCollision",
					at: loc,
					other: prior.loc,
					identifier: conversion,
					what: this.#what,
					declaration,
					otherDeclaration: prior.declaration
				})
			)
		}
		this.#taken.set(conversion, { declaration, loc })
		return Result.ok(conversion)
	}
}

/**
 * The segments of an identity's stem: the segments of its names and words, led by the kind's words unless a letter
 * leads, up to the last whose join by single underscores fits the budget (the first cut to the budget itself when it is
 * longer). A segment is ASCII letters or digits (nameSegments), one byte a character.
 */
const stemSegments = (
	kind: IdentityKind,
	segments: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const led = isLower(segments[0]?.charAt(0) ?? "")
		? segments
		: [...nameSegments(kind), ...segments]
	const stem: Array<string> = []
	let bytes = 0
	for (const segment of led) {
		const next = stem.length === 0 ? segment.length : bytes + 1 + segment.length
		if (next > stemBudget) {
			return stem.length === 0 ? [segment.slice(0, stemBudget)] : stem
		}
		stem.push(segment)
		bytes = next
	}
	return stem
}

const brand = <K extends IdentityKind>(text: string): Identifier<K> =>
	nominal<string, Identifier<K>>()(text)

/** The identifier `rendering` spells for an identity of `kind`, its stem `stem` and canonical encoding `canonical`. */
const spellingOf = (
	kind: IdentityKind,
	rendering: Rendering,
	stem: string,
	canonical: string
): string => {
	switch (rendering.form) {
		case "readable":
			return rendering.text
		case "fixed":
			return `${leadOf(kind)}${rendering.word}`
		case "hashed":
			return `${leadOf(kind)}${stem}${digestSeparator}${digestOf(canonical)}`
	}
}

/**
 * The one minter of an identifier: an identity of `kind` over `parts`, stemmed from `stem`, the segments of the names and
 * words that stem it, each name split once by its constructor (a nested identity's are its own `segments`), shown as
 * `display`, and spelled as its kind renders.
 */
const mint = <K extends IdentityKind>(
	kind: K,
	parts: ReadonlyArray<Part>,
	stem: ReadonlyArray<string>,
	display: string,
	rendering: Rendering
): Identity<K> => {
	const canonical = `${kind}(${parts.map(encodePart).join("")})`
	const segments = stemSegments(kind, stem)
	const stemText = joined(segments)
	return Object.freeze({
		kind,
		parts,
		canonical,
		segments,
		stem: stemText,
		display,
		form: rendering.form === "hashed" ? "hashed" : "readable",
		identifier: brand<K>(spellingOf(kind, rendering, stemText, canonical))
	})
}

export const identifierOf = <K extends IdentityKind>(identity: Identity<K>): Identifier<K> =>
	identity.identifier

/**
 * The replication slot of a live source in database `database`: the source's identifier `stem` (identity.liveSource,
 * served/forms.ts ServedLive stem), `_`, and the digest of the database's name, `__live_<digest>_<digest>`, 28 bytes. A
 * slot's name is the cluster's and a logical slot is its database's, so two databases holding one installation on one
 * cluster (two clones of one template, staging beside production) each make their own, where a slot named by the
 * installation alone was one name for both and a database's leader met the other's slot (42710, TESTRESET4,
 * 2026-11-23, test/pg/net/network.test.ts on clones of one template). No role space leads it: within its database the
 * stem alone names the installation, whose root schema is the database's one of that name. Every drop of a database's
 * slot of the source finds it by the stem and `_` in that database (physical/ddl/live.ts dropLiveSlot,
 * adapter/migrate/uninstall.ts), which no other source's slot begins with, its stem of a length of its own.
 */
export const liveSlotOf = (stem: Identifier<"liveSource">, database: string): string =>
	`${liveSlotLead(stem)}${digestOf(`database(${encodePart(database)})`)}`

/** What the slot of the live source `stem` begins with in every database (liveSlotOf): the stem and `_`. */
export const liveSlotLead = (stem: Identifier<"liveSource">): string => `${stem}${digestSeparator}`

/**
 * The rule judge's tag of the judged relation `relation` (physical/ddl/rules.ts JudgeSettings): its digest
 * (`digestOf`), by its conversion as its captures are named, read as the number its base32 characters spell, below
 * 2^50. So a relation's tag is its own: the same whatever other relations the judge holds, and a capture, a netting and
 * a part of it print as they did where a migration adds or drops another judged relation. Two judged relations of one
 * tag are refused where the judge is drafted, at the odds of the hashed names' collision arithmetic (`digestChars`).
 */
export const judgeTagOf = (relation: string): number => {
	const digest = digestOf(`judgeTag(${encodePart(conversionOf(relation))})`)
	let tag = 0
	for (let at = 0; at < digest.length; at++) {
		tag = tag * base32Alphabet.length + base32Alphabet.indexOf(digest.charAt(at))
	}
	return tag
}

/** What a hashed object's COMMENT holds: its identity spelled out. */
export const displayOf = (identity: Identity<IdentityKind>): string => identity.display

/**
 * An installed identifier a decode boundary reads back (the snapshot, a server's ErrorResponse, the test catalog
 * reader), unchecked as every brand is.
 */
export const admittedIdentifier = <K extends IdentityKind>(text: string): Identifier<K> =>
	brand<K>(text)

/**
 * The order of two parts at one position: texts by code unit, lists element by element (a prefix first), nested
 * identities by `compareIdentities`; where the identities of one kind hold parts of different shapes at one position
 * (a range check's), a text comes first, then a list, then an identity.
 */
const compareParts = (a: Part, b: Part): number => {
	if (typeof a === "string") {
		return typeof b === "string" ? compareStrings(a, b) : -1
	}
	if (typeof b === "string") {
		return 1
	}
	if (isIdentity(a)) {
		return isIdentity(b) ? compareIdentities(a, b) : 1
	}
	return isIdentity(b) ? -1 : compareLists(a, b)
}

const compareLists = (a: ReadonlyArray<Part>, b: ReadonlyArray<Part>): number => {
	for (const [i, x] of a.entries()) {
		const y = b[i]
		if (y === undefined) {
			return 1
		}
		const order = compareParts(x, y)
		if (order !== 0) {
			return order
		}
	}
	return a.length === b.length ? 0 : -1
}

/**
 * The order of identities: by kind, then part by part (`compareParts`), so two of them tie exactly when their canonical
 * encodings are equal. An installation's identity is a part of every installation-scoped identity, at one position per
 * kind, so it orders no two objects of one installation: two installations of one schema order their objects alike.
 */
export const compareIdentities: Comparator<Identity<IdentityKind>> = (a, b) => {
	const kind = compareStrings(a.kind, b.kind)
	return kind === 0 ? compareLists(a.parts, b.parts) : kind
}

/** The refusal of two distinct objects, `display` and `otherDisplay`, whose hashed names are both `identifier`. */
const digestCollision = (identifier: string, display: string, otherDisplay: string): CompileError =>
	CompileError.make({
		_tag: "DigestCollision",
		at: SourceLoc("the naming door", []),
		identifier,
		display,
		otherDisplay
	})

/**
 * The first two distinct contents of one identifier among `named`, in their order, when there are two: what a digest
 * collision is, since every hashed identifier is its identity's stem and digest, and every content-addressed key its
 * content's digest.
 */
const firstCollision = <N extends { readonly identifier: string; readonly canonical: string }>(
	named: Iterable<N>
): readonly [N, N] | undefined => {
	const seen = new Map<string, N>()
	for (const i of named) {
		const prior = seen.get(i.identifier)
		if (prior !== undefined && prior.canonical !== i.canonical) {
			return [prior, i]
		}
		seen.set(i.identifier, i)
	}
	return undefined
}

/**
 * The digest of a content, `canonical` its canonical text, as a hashed name ends in its identity's: digestChars
 * characters of lowercase base32, the first 5 * digestChars bits of its SHA-256 (digestOf). The one rendering of a
 * digest grizzle names a thing by, a hashed object's and a content-addressed key's alike (physical/planned/graph.ts
 * PlannedReachKey), whose table's keys `contentCensus` holds apart.
 */
export const contentDigest = (canonical: string): string => digestOf(canonical)

/** A content a key of one table names: its key (contentDigest of `canonical`), its canonical text, and its display. */
export interface ContentKey {
	readonly key: string
	readonly canonical: string
	readonly display: string
}

/**
 * The census of one table's content-addressed keys, or its refusal: two distinct contents of one key, which the digest's
 * width makes rare, never impossible, refused as DigestCollision naming both, as censusOf refuses two hashed identities
 * of one identifier.
 */
export const contentCensus = (
	keys: ReadonlyArray<ContentKey>
): Result.Result<void, CompileError> => {
	const collision = firstCollision(keys.map((k) => ({ ...k, identifier: k.key })))
	if (collision !== undefined) {
		const [first, second] = collision
		return Result.err(digestCollision(first.key, first.display, second.display))
	}
	return Result.ok(undefined)
}

/**
 * The census of one installation: each hashed identifier it minted, to the identity it minted it from, and every
 * readable identifier it minted. A readable identifier spells its identity and names an object only within its
 * namespace, so one text may name many (a column of each table, every domain's `check`); a hashed one names one object
 * in the whole installation.
 */
export interface Census {
	readonly hashed: ReadonlyMap<string, Identity<IdentityKind>>
	readonly readable: ReadonlySet<string>
	/**
	 * Each readable identity grizzle generates rather than a declaration spells (`generatedKinds`), by its kind and its
	 * identifier (`generatedKey`): a word it fixes in the internals schema, a whole view, a role's schema or its query
	 * entry's view, each of whose COMMENT names what it is generated from (physical/install/comments.ts commentsOf).
	 */
	readonly generated: ReadonlyMap<string, Identity<IdentityKind>>
}

/**
 * The provenance a generated readable identity's COMMENT states before its display (physical/install/comments.ts): the
 * migration ledger's tables, the state the installation's runtime keeps, or its runtime's code and types; a whole view,
 * a role's schema and its query entry's view state theirs in their display alone.
 */
export type Provenance = "ledger" | "state" | "runtime" | "displayed"

/** The readable kinds grizzle generates, each with its provenance: every other readable kind is a declaration's own
 * name, which spells its identity and takes no COMMENT. */
export const generatedKinds: ReadonlyMap<IdentityKind, Provenance> = new Map<
	IdentityKind,
	Provenance
>([
	["ledger", "ledger"],
	["ledgerFiles", "ledger"],
	["ledgerHead", "ledger"],
	["ledgerRun", "ledger"],
	["proofs", "ledger"],
	["ledgerFileName", "ledger"],
	["sessions", "state"],
	["judgeSecret", "state"],
	["judgeMarker", "state"],
	["liveSecret", "state"],
	["digestDomain", "runtime"],
	["refusal", "runtime"],
	["borrow", "runtime"],
	["borrowEscalating", "runtime"],
	["borrowCounts", "runtime"],
	["snapshotGuard", "runtime"],
	["sessionSeal", "runtime"],
	["claimsEntry", "runtime"],
	["claimsReader", "runtime"],
	["clockNow", "runtime"],
	["clockMoved", "runtime"],
	["lockProtocol", "runtime"],
	["truncateGuard", "runtime"],
	["dataStepRecheck", "runtime"],
	["ruleJudge", "runtime"],
	["wholeView", "displayed"],
	["roleSchema", "displayed"],
	["roleView", "displayed"]
])

/** The key the census holds a generated readable identity under (Census `generated`). */
export const generatedKey = (kind: IdentityKind, identifier: string): string =>
	`${kind}\u0001${identifier}`

/**
 * The census of every identity an installation minted, or its refusal. The one site of the fact that distinct hashed
 * identities have distinct identifiers: two of one identifier share a stem and a digest of digestChars characters
 * (`firstCollision`), which no type rules out and the digest's width makes rare, never impossible, so it is refused as
 * DigestCollision, naming both, before anything is installed. In the internals schema, where a hashed name takes no
 * lead (leadOf), a readable name, a variant's domain or a word grizzle fixes, meets a hashed one only where the hashed
 * one's stem and digest spell it, refused alike.
 */
export const censusOf = (
	identities: ReadonlyArray<Identity<IdentityKind>>
): Result.Result<Census, CompileError> => {
	const hashedOnes = identities.filter((i) => i.form === "hashed")
	const collision = firstCollision(hashedOnes)
	if (collision !== undefined) {
		const [first, second] = collision
		return Result.err(digestCollision(first.identifier, first.display, second.display))
	}
	const byIdentifier = new Map(hashedOnes.map((i) => [i.identifier, i] as const))
	for (const named of identities) {
		const met = named.form === "readable" ? byIdentifier.get(named.identifier) : undefined
		if (
			met !== undefined &&
			placementOf[named.kind] === "internals" &&
			placementOf[met.kind] === "internals"
		) {
			return Result.err(digestCollision(named.identifier, named.display, met.display))
		}
	}
	return Result.ok({
		hashed: byIdentifier,
		readable: new Set(identities.filter((i) => i.form === "readable").map((i) => i.identifier)),
		generated: new Map(
			identities
				.filter((i) => i.form === "readable" && generatedKinds.has(i.kind))
				.map((i) => [generatedKey(i.kind, i.identifier), i] as const)
		)
	})
}

/** What an identifier the installation minted is: a hashed one with the identity it was minted from, or a readable one,
 * which spells its identity. */
export type Censused =
	| { readonly form: "hashed"; readonly identity: Identity<IdentityKind> }
	| { readonly form: "readable" }

/** What `identifier` is in the census, or undefined when the installation minted no such identifier. */
export const censused = (census: Census, identifier: string): Censused | undefined => {
	const named = census.hashed.get(identifier)
	if (named !== undefined) {
		return { form: "hashed", identity: named }
	}
	return census.readable.has(identifier) ? { form: "readable" } : undefined
}

/** The kinds of identity only a migration mints: the temporary names a holder is set aside under, and an index is built
 * under before it is swapped in. */
export type TemporaryKind = Extract<IdentityKind, "aside" | "roleAside" | "swap">

/**
 * A hashed name that stands while a migration runs: one the previous installation or the target installs, by its
 * identifier and the identity its COMMENT spells out (physical/install/comments.ts hashedNames).
 */
export interface StandingName {
	readonly identifier: string
	readonly display: string
}

/**
 * The census of one migration's temporaries: every hashed name standing while it runs, the previous installation's and
 * the target's, and each temporary minted so far. The one site of the fact that a temporary names no object but its
 * own: no installation mints a temporary's kind, so a temporary whose identifier a standing name has, or another
 * temporary of another identity, shares its stem and its digest, which no type rules out and the digest's width makes
 * rare, never impossible. It is refused as DigestCollision where the temporary is minted, before any statement drafts
 * it, so no statement of a migration creates, renames into or drops under a temporary name an object that stands.
 *
 * A readable name never meets a temporary: a declared name does not start with `_`, and no name grizzle fixes ends, as
 * a hashed one does, in `_` and digestChars characters of base32.
 */
export class TemporaryCensus {
	readonly #standing: ReadonlyMap<string, string>
	readonly #minted = new Map<string, Identity<TemporaryKind>>()

	constructor(standing: Iterable<StandingName>) {
		this.#standing = new Map(Array.from(standing, (n) => [n.identifier, n.display] as const))
	}

	/**
	 * `temporary` admitted to the census, as its identifier, or its refusal: DigestCollision naming it and the standing
	 * name or the other temporary that has its identifier. A temporary minted again is the same name.
	 */
	admit<K extends TemporaryKind>(
		temporary: Identity<K>
	): Result.Result<Identifier<K>, CompileError> {
		const { identifier } = temporary
		const standing = this.#standing.get(identifier)
		if (standing !== undefined) {
			return Result.err(digestCollision(identifier, standing, temporary.display))
		}
		const prior = this.#minted.get(identifier)
		if (prior !== undefined && prior.canonical !== temporary.canonical) {
			return Result.err(digestCollision(identifier, prior.display, temporary.display))
		}
		this.#minted.set(identifier, temporary)
		return Result.ok(identifier)
	}
}

/**
 * A literal as an identity takes it: its canonical text, the one part two literals share exactly when they are one
 * value, its stem and its display (ir/expr.ts identityValueOf).
 */
export interface IdentityValue {
	readonly part: string
	readonly stem: string
	readonly display: string
}

/**
 * A column a key or a foreign key names: a field by its name, or a law column by its identity, whose stem and display
 * the naming key's read, never its digest.
 */
export type KeyColumnName = string | Identity<"lawColumn">

/**
 * Where a parameter's value of a pattern stands: a scalar parameter, by its `name`, or the `field` of a relation
 * parameter's facts, the parameter by its `name`. A refusal by its pattern names it as this data: a parameter's or a
 * field's name may hold any character, a `.` among them, so no text joining the two names one place alone.
 */
export type ParamPlace =
	| { readonly kind: "scalar"; readonly name: string }
	| { readonly kind: "field"; readonly name: string; readonly field: string }

/** A parameter place as a message spells it: the parameter, or `<parameter>.<field>`, which no reader parses. */
export const paramPlaceText = (place: ParamPlace): string =>
	place.kind === "scalar" ? place.name : `${place.name}.${place.field}`

/** A side of a foreign key: its relation and its columns in order. */
export interface KeySide {
	readonly relation: string
	readonly fields: ReadonlyArray<KeyColumnName>
}

/** The access methods of an index grizzle installs: B-tree, GiST, pgvector's HNSW, hash and GIN. */
export type IndexMethod = "btree" | "gist" | "hnsw" | "hash" | "gin"

/**
 * The parts of a stored relation's upkeep, each a function of the judge of its own (identity.storedUpkeep, physical/ddl
 * rules.ts upkeepBlock), run where a delta its statements read holds a row, in this order: a unit form's rows at the
 * units a transaction wrote made its definition's rows there (`units`); a founded form's rows at fresh units inserted
 * (`founded`, analysis/theory/unit.ts FoundedForm); a delta form's removal of the facts a write withdraws (`lost`), then
 * its insert of the facts it gains (`gained`).
 */
export const upkeepParts = ["units", "founded", "lost", "gained"] as const
export type UpkeepPart = (typeof upkeepParts)[number]

/** How an upkeep part's block's identity tells it after its relation. */
const upkeepPartDisplay: Readonly<Record<UpkeepPart, string>> = {
	units: "",
	founded: ": the facts of the units a transaction founded",
	lost: ": the facts a write withdraws",
	gained: ": the facts a write gains"
}

/**
 * What a B-tree entry does with a column: binds it by `equality`, reads its entries in its `order` (a seek, a page, a
 * range's last column), or matches a `prefix` of it (a prefix search's last column). A key's every column is an
 * equality. A lookup's entry leaves out, as a filter beside it, a column whose leaving takes no other column's order
 * with it: an equality's, or its last column whatever its role (schema/representability.ts lookupEntry).
 */
const entryRoleRoster = ["equality", "order", "prefix"] as const
export type EntryRole = (typeof entryRoleRoster)[number]

/** One key of an access index: its field, direction and operator class. */
interface IndexKey {
	readonly field: string
	readonly dir: Direction
	readonly opclass: "default" | "vectorCosine"
}

/** Which of a range column's CHECKs: its shape, its width, or the domain of its endpoint. */
export type RangeCheck =
	| { readonly kind: "shape" }
	| { readonly kind: "width" }
	| { readonly kind: "endpoint"; readonly domain: string }

/** A law as the theory states it (analysis/theory/theory.ts lawIdentityOf): its parts, stem and display. */
export interface LawStatement {
	readonly parts: ReadonlyArray<Part>
	readonly stem: ReadonlyArray<string>
	readonly display: string
}

/** A key column's stem segments: a field's name's, or a law column's own. */
const columnSegments = (c: KeyColumnName): ReadonlyArray<string> =>
	typeof c === "string" ? nameSegments(c) : c.segments

/** A key column's display: a field's name, or a law column's own display. */
const columnDisplay = (c: KeyColumnName): string => (typeof c === "string" ? c : c.display)

const sideDisplay = (side: KeySide): string => fieldsOf(side.relation, side.fields)

const fieldsOf = (relation: string, fields: ReadonlyArray<KeyColumnName>): string =>
	`${relation}(${fields.map(columnDisplay).join(", ")})`

/**
 * What a law column is, as the law model states it: a constant a selected target fixes on its source, by the target
 * relation, the field the constant meets and its value; a side's term, a field or pred of one, under the side's
 * selection, its conjuncts by their canonical texts, none for every row; a column the host draws for the family whose
 * law is `family`, its owner relation and count field named for its stem and display: ‹s›, a member's successor slot
 * (next), a counted family's index, a tree's parent start, or a fold's hidden accumulator before or after plane
 * `plane` of the fold whose law is `fold`, so removing another fold renames none of its columns; or a counted family's
 * predecessor, pred of its drawn index, which PostgreSQL generates from the row. A drawn column is named by the laws
 * that say what it holds, each by its identity, what the law is (a nested identity's canonical encoding, never its
 * identifier): so a family or fold that changes what it holds names a new column, which the migration draws again; one
 * a declared rename only renames keeps its name under the previous snapshot's spelling; and one whose law is only
 * spelled otherwise, its identifier's stem cut to another budget, keeps its name, as its keys over it do. Its relation
 * is the table the column is added to, whose namespace holds it.
 */
export type LawColumnStatement =
	| {
			readonly kind: "constant"
			readonly target: string
			readonly field: string
			readonly value: IdentityValue
	  }
	| {
			readonly kind: "term"
			readonly term: { readonly kind: "field" | "pred"; readonly field: string }
			/** Its selection's conjuncts by their canonical texts, which its identity states. */
			readonly selection: ReadonlyArray<string>
			/** Its selection's conjuncts as their author's predicates, in the same order, which its display reads. */
			readonly displays: ReadonlyArray<string>
	  }
	| {
			readonly kind: "next" | "index" | "predecessor"
			readonly owner: string
			readonly count: string
			/** The family's own law, by what it is: its spelling no part of the column's. */
			readonly family: Identity<"law">
	  }
	| {
			readonly kind: "before" | "after"
			readonly owner: string
			readonly count: string
			/** The family's own law, by what it is: its spelling no part of the column's. */
			readonly family: Identity<"law">
			/** The fold's own law, whose identity is no position among its family's folds. */
			readonly fold: Identity<"law">
			readonly plane: 0 | 1
	  }

/** What each drawn law column of a family is, in its display. */
const drawnWords = {
	next: "the successor",
	index: "the index",
	predecessor: "the predecessor of the index"
} as const

/**
 * An identity of a kind readable as one declared name's conversion, stemmed from that name: the name split once, its
 * segments the stem and joined the identifier.
 */
const readableAs = <K extends IdentityKind>(
	kind: K,
	name: DeclaredName,
	display: string
): Identity<K> => {
	const segments = nameSegments(name)
	return mint(kind, [name], segments, display, readable(joined(segments)))
}

/**
 * An identity of a kind hashed over a derived name, `name`, which its schema's namespace keeps unique, so two derived
 * relations or rosters are two identities whatever they are spelled after: `spelling`, the words its digest's readable
 * stem is spelled from, each split once, is its part beside the name, so no declared name's identity of the kind, its
 * one name, has its parts.
 */
const derivedAs = <K extends IdentityKind>(
	kind: K,
	name: DerivedName,
	spelling: ReadonlyArray<string>,
	display: string
): Identity<K> => mint(kind, [name, spelling], spelling.flatMap(nameSegments), display, hashed)

/** One constructor per kind: nothing else mints an identity. */
/** Where a ruleDelta identity's parts hold its relation's conversion and its side's stem (identity.ruleDelta). */
const ruleDeltaAt = { relation: 1, side: 2 } as const

/**
 * Whether `i` is the ruleDelta identity of `relation`'s side of stem `side` (identity.ruleDelta, which mints its parts
 * at ruleDeltaAt), whatever its installation and its declaration: how a reader of an installation finds the delta the
 * judge declares of a side, which no capture need set (physical/ddl/deltas.ts capturedSides).
 */
export const isRuleDeltaOf = (
	i: Identity<IdentityKind>,
	relation: string,
	side: "news" | "olds"
): boolean =>
	i.kind === "ruleDelta" &&
	i.parts[ruleDeltaAt.relation] === conversionOf(relation) &&
	i.parts[ruleDeltaAt.side] === side

/**
 * Where a stored canonical relation's table comes from (identity.view), selected once where the relation is admitted
 * (analysis/schema.ts subjectOf, the first derived relation in level and name order whose definition it is) and carried
 * with it to every reader, the snapshot's stored forms among them, never selected again: `declared`, a derived
 * relation's own definition, by its level's and its declared name; `unnamed`, a closed import no declaration names.
 */
export type StoredOrigin =
	| { readonly kind: "declared"; readonly level: string; readonly relation: string }
	| { readonly kind: "unnamed" }

export const identity = Object.freeze({
	/**
	 * The client schema of level `level` in the installation of key `key`, `<key>_<conversion>`: readable, so it may pass
	 * maxIdentifierBytes; its one door is installedSchema, which refuses one that does.
	 */
	schema: (key: InstallationKey, level: SchemaName): Identity<"schema"> => {
		const segments = nameSegments(level)
		return mint(
			"schema",
			[key, level],
			[key, ...segments],
			`schema ${level} of installation ${key}`,
			readable(`${key}_${joined(segments)}`)
		)
	},
	/**
	 * The internals schema of the installation of key `key`, `__grizzle_<key>` (internalsSchema), which
	 * parseInstallationKey holds within maxIdentifierBytes and no client schema is, every one of those leading with the
	 * key; the one schema of every object grizzle makes for the installation that PostgreSQL does not bind to a declared
	 * table.
	 */
	internals: (key: InstallationKey): Identity<"schema"> =>
		mint(
			"schema",
			[key],
			[internalsWord, key],
			`the internals of installation ${key}`,
			readable(internalsSchema(key))
		),
	/** A stored relation's table, by its declared name. */
	table: (relation: DeclaredName): Identity<"table"> =>
		readableAs("table", relation, `relation ${relation}`),
	/**
	 * The table of a relation whose name a library derives (ir/desc.ts RelationNaming `derived`), any length, no
	 * identifier: hashed, `__<stem>_<digest>`, over the name, which the schema's namespace keeps unique, so two derived
	 * relations are two tables whatever their stems and paths; its stem spelled from `spelling`, its naming's stem and
	 * path (derivedAs).
	 */
	derivedTable: (relation: DerivedName, spelling: ReadonlyArray<string>): Identity<"table"> =>
		derivedAs("table", relation, spelling, `relation ${relation}`),
	/**
	 * A roster's domain over smallint, its codes' range proof: its one CHECK admits exactly the roster's live codes, so
	 * every closed id it types is one, and every digit a closed relation's constant is indexed by is in range.
	 */
	rosterDomain: (roster: DeclaredName): Identity<"rosterDomain"> =>
		readableAs("rosterDomain", roster, `roster ${roster}`),
	/**
	 * The domain of a roster whose name a library derives (ir/desc.ts RosterNaming `derived`), any length, no identifier:
	 * hashed over the name, which the schema's namespace keeps unique, and spelled after it (derivedAs), as the roster's
	 * constants are named by it.
	 */
	derivedRosterDomain: (roster: DerivedName): Identity<"rosterDomain"> =>
		derivedAs("rosterDomain", roster, [roster], `roster ${roster}`),
	/**
	 * A roster's names constant, named by its roster and the digest of its names in code order: a changed constant is a
	 * new function, never one replaced in place.
	 */
	rosterConstant: (
		roster: HeldName,
		digest: ConstantDigest<"roster-names">
	): Identity<"rosterConstant"> =>
		mint(
			"rosterConstant",
			[roster, digest],
			[...nameSegments(roster), "names"],
			`names of roster ${roster} (${digest})`,
			hashed
		),
	/**
	 * A roster's live codes as a bit string at a set's width, one bit per code, set where its names constant names a
	 * handle, its padding 0, which its domain's CHECK and its sets' domain's read: named by those bits' digest, so a
	 * removal or a growth is a new function and a handle's rename none.
	 */
	rosterLive: (roster: HeldName, digest: ConstantDigest<"roster-live">): Identity<"rosterLive"> =>
		mint(
			"rosterLive",
			[roster, digest],
			[...nameSegments(roster), "live"],
			`live codes of roster ${roster} (${digest})`,
			hashed
		),
	/**
	 * The domain of a set over a roster, bit(width) with width every code the roster has minted rounded up to whole hex
	 * digits, whose one CHECK admits only its live codes' bits: one per roster and width, so a growth past a whole digit
	 * is a new domain and a column moves to it.
	 */
	bitsDomain: (roster: HeldName, width: number): Identity<"bitsDomain"> =>
		mint(
			"bitsDomain",
			[roster, `${width}`],
			[...nameSegments(roster), "bits", ...nameSegments(`${width}`)],
			`sets over roster ${roster} of ${width} bits`,
			hashed
		),
	/**
	 * The installation's digest domain, bytea of exactly 32 bytes, which every SHA-256 digest column is typed by: one per
	 * installation, its definition fixed by SHA-256's length.
	 */
	digestDomain: (): Identity<"digestDomain"> =>
		mint("digestDomain", [], ["sha256"], "the SHA-256 digest domain", fixed("sha256")),
	/**
	 * A variant's composite (ir/scalar.ts VariantType): its tag's code, then every arm's fields, one attribute each, in
	 * arm order. Named by the variant's declared name, so an arm appended to it adds attributes to this one type in place,
	 * which no stored value is rewritten for.
	 */
	variantRow: (variant: DeclaredName): Identity<"variantRow"> =>
		mint(
			"variantRow",
			[variant],
			[...nameSegments(variant), "row"],
			`the composite of variant ${variant}`,
			hashed
		),
	/**
	 * A variant's domain over its composite, whose one CHECK holds every attribute of the arm its tag names present and
	 * every other arm's absent: every column, cast and parameter of the variant is typed by it, so a value of it is a sum
	 * value wherever it stands. Named by the variant's declared name, as a roster's domain is by its roster's.
	 */
	variantDomain: (variant: DeclaredName): Identity<"variantDomain"> =>
		readableAs("variantDomain", variant, `variant ${variant}`),
	/**
	 * One attribute of a variant's composite past its tag: an arm's field's value, or, for a float, whether it is -0
	 * (ir/codes.ts FieldLayout `zero`), by the arm's code, which its handle keeps across every rename, the field's name
	 * and the part, which no other attribute of the composite holds together.
	 */
	variantAttribute: (
		code: number,
		field: string,
		part: "value" | "zero"
	): Identity<"variantAttribute"> =>
		mint(
			"variantAttribute",
			[String(code), field, part],
			[`a${code}`, ...nameSegments(field), ...(part === "zero" ? ["zero"] : [])],
			`${part === "zero" ? "the zero sign of " : ""}field ${field} of the arm of code ${code}`,
			hashed
		),
	/**
	 * A closed relation's or a side's constant, named by the digest of its content alone: two of equal content are one
	 * function, and a changed one is a new function.
	 */
	closedConstant: (digest: ConstantDigest<"closed-constant">): Identity<"closedConstant"> =>
		mint("closedConstant", [digest], ["constant"], `closed constant ${digest}`, hashed),
	/**
	 * A function of grizzle's library (core/library.ts LibraryFn), by its name and the digest of its printed definition
	 * (sql/definition.ts definitionDigest): a library that changes a function's definition names a new function, which every
	 * statement calling it re-points at, as a changed constant is a new constant.
	 */
	libraryFunction: (fn: string, digest: DefinitionDigest): Identity<"libraryFunction"> =>
		mint(
			"libraryFunction",
			[fn, digest],
			nameSegments(fn),
			`library function ${fn} (${digest})`,
			hashed
		),
	/**
	 * A table CHECK's or stored generation's expression over its row, installed as a function of the columns it reads
	 * (physical/ddl/row-functions.ts), named by the digest of its printed definition alone, read in no schema
	 * (sql/definition.ts definitionDigest): an expression stated again, on any table of any installation, is the
	 * function already installed, and a changed one is a new function, which the CHECK or the column re-points at, as a
	 * changed constant is a new constant.
	 */
	rowFunction: (digest: DefinitionDigest): Identity<"rowFunction"> =>
		mint("rowFunction", [digest], ["row"], `row function ${digest}`, hashed),
	/**
	 * A canonical relation's stored table (analysis/derived/canonical.ts), identified by the digest of its canonical form
	 * alone: every derived relation's definition and every closed import of one built alike, named or not, is one table,
	 * and a changed definition is a new one. Its name's stem is its origin's (StoredOrigin): the derived relation whose
	 * own definition it is, `stored_<relation>_<digest>`, or `stored_<digest>` for one no declaration names; the digest
	 * is the identity's either way, so a stem changed around it is the same table.
	 */
	view: (digest: string, origin: StoredOrigin): Identity<"view"> => {
		switch (origin.kind) {
			case "declared":
				return mint(
					"view",
					[digest],
					["stored", ...nameSegments(origin.relation)],
					`stored table of derived relation ${origin.level}.${origin.relation} (canonical relation ${digest})`,
					hashed
				)
			case "unnamed":
				return mint(
					"view",
					[digest],
					["stored"],
					`stored table of a canonical relation no declaration names, imported by a definition (canonical relation ${digest})`,
					hashed
				)
		}
	},
	/** A field's column, in whatever table or view holds it: its name alone, so renaming a relation renames no column. */
	column: (field: DeclaredName): Identity<"column"> =>
		readableAs("column", field, `field ${field}`),
	/**
	 * A role view's decoded column beside a closed-id column's, `<field>_name`, the handle its code names, by the column's
	 * name. It is readable, and one-to-one and within maxIdentifierBytes in its view's column namespace by the namespace's
	 * door, where every closed-id column took it with its field (DeclaredNamespace declareClosedId): a field of its name
	 * is refused there as one name declared twice, a field too long for it as DecodedColumnTooLong.
	 */
	decodedColumn: (field: string): Identity<"decodedColumn"> => {
		const segments = nameSegments(field)
		return mint(
			"decodedColumn",
			[field],
			[...segments, "name"],
			`decoded name of field ${field}`,
			readable(`${joined(segments)}${decodedSuffix}`)
		)
	},
	/** A law column (`LawColumnStatement`). */
	lawColumn: (column: LawColumnStatement): Identity<"lawColumn"> => {
		switch (column.kind) {
			case "constant":
				return mint(
					"lawColumn",
					["constant", column.target, column.field, column.value.part],
					["tag", ...nameSegments(column.field), ...nameSegments(column.value.stem)],
					`tag ${column.target}.${column.field} = ${column.value.display}`,
					hashed
				)
			case "term": {
				const { term, selection, displays } = column
				const spelled = term.kind === "pred" ? `pred(${term.field})` : term.field
				return mint(
					"lawColumn",
					["term", [term.kind, term.field], selection],
					term.kind === "pred" ? ["pred", ...nameSegments(term.field)] : nameSegments(term.field),
					`${spelled}${displays.length === 0 ? "" : ` where ${displays.join(" and ")}`}`,
					hashed
				)
			}
			case "next":
			case "index":
			case "predecessor":
				return mint(
					"lawColumn",
					[column.kind, column.family],
					[column.kind, ...nameSegments(column.count)],
					`${drawnWords[column.kind]} of the family ${column.owner}.${column.count}`,
					hashed
				)
			case "before":
			case "after":
				return mint(
					"lawColumn",
					[column.kind, column.family, column.fold, `${column.plane}`],
					[column.kind, ...nameSegments(column.count), `${column.plane}`],
					`the accumulator ${column.kind} plane ${column.plane} of the fold ${identifierOf(column.fold)} over the family ${column.owner}.${column.count}`,
					hashed
				)
		}
	},
	/**
	 * A declared domain, by the digest of its printed definition alone, read in no schema (sql/definition.ts
	 * definitionDigest): two domains of one definition are one domain in every installation, and the domain a column is
	 * of stays its type's brand.
	 */
	domain: (definition: DefinitionDigest): Identity<"domain"> =>
		mint("domain", [definition], ["domain"], `domain of definition ${definition}`, hashed),
	/** A structural text domain, by the digest of its printed definition alone: equal definitions share it. */
	textDomain: (definition: DefinitionDigest): Identity<"textDomain"> =>
		mint("textDomain", [definition], ["text"], `text domain of definition ${definition}`, hashed),
	/**
	 * The pattern domain of a declared parameter, by the parameter's place, its name and, for a relation parameter's
	 * field, the field's, and the digest of the domain's whole definition, its base, the pattern's structural text
	 * domain, included (physical/ddl/domains.ts paramDomainIdentity): a placeholder of the parameter is cast to it, so a
	 * refusal by it names exactly the parameter and its pattern, whatever stored field shares the pattern.
	 */
	paramDomain: (place: ParamPlace, definition: DefinitionDigest): Identity<"paramDomain"> =>
		mint(
			"paramDomain",
			place.kind === "scalar"
				? [place.kind, place.name, definition]
				: [place.kind, place.name, place.field, definition],
			place.kind === "scalar"
				? ["param", ...nameSegments(place.name)]
				: ["param", ...nameSegments(place.name), ...nameSegments(place.field)],
			`pattern domain of parameter ${paramPlaceText(place)} of definition ${definition}`,
			hashed
		),
	/**
	 * The head table of a place, or of a clock no unit holds (ir/instant.ts Head), by its relation and its field: each
	 * child's last stamp, which the head's stamp function alone advances (physical/ddl/stamps.ts).
	 */
	head: (relation: string, field: string): Identity<"head"> =>
		mint(
			"head",
			[relation, field],
			["head", ...nameSegments(relation), ...nameSegments(field)],
			`head table of ${relation}.${field}`,
			hashed
		),
	/** The primary key of a head table, its child's fields, by the head's relation and field. */
	headKey: (relation: string, field: string): Identity<"headKey"> =>
		mint(
			"headKey",
			[relation, field],
			["head", ...nameSegments(relation), ...nameSegments(field), "pk"],
			`primary key of the head table of ${relation}.${field}`,
			hashed
		),
	/** The stamp function of a place, or of a clock no unit holds, by its relation and its field, which advances each
	 * child's head and returns it (physical/ddl/stamps.ts). */
	stamp: (relation: string, field: string): Identity<"stamp"> =>
		mint(
			"stamp",
			[relation, field],
			["stamp", ...nameSegments(relation), ...nameSegments(field)],
			`stamp function of ${relation}.${field}`,
			hashed
		),
	/**
	 * The head table of the unit `unit`'s clocks (ir/instant.ts ClockScope `unit`), in the installation's root schema:
	 * each key's last instant stamped in the unit, every clock of it alike, which the unit's stamp function alone
	 * advances (physical/ddl/stamps.ts).
	 */
	unitHead: (unit: string): Identity<"unitHead"> =>
		mint("unitHead", [unit], [...nameSegments(unit), "head"], `head table of unit ${unit}`, hashed),
	/** The primary key of the unit `unit`'s head table, over the unit's key. */
	unitHeadKey: (unit: string): Identity<"unitHeadKey"> =>
		mint(
			"unitHeadKey",
			[unit],
			[...nameSegments(unit), "head", "pk"],
			`primary key of the head table of unit ${unit}`,
			hashed
		),
	/** The stamp function of the unit `unit`'s clocks, which advances each key's head and returns it
	 * (physical/ddl/stamps.ts). */
	unitStamp: (unit: string): Identity<"unitStamp"> =>
		mint(
			"unitStamp",
			[unit],
			["stamp", ...nameSegments(unit)],
			`stamp function of unit ${unit}`,
			hashed
		),
	/** Every clock head table's column of each key's last instant (physical/ddl/stamps.ts), which no declared name is. */
	headInstant: (): Identity<"headInstant"> =>
		mint("headInstant", [], ["instant"], "the last instant stamped", fixed("instant")),
	/** Every head table's column of the transaction that last stamped each key, by its 64-bit id (xid8), which no
	 * declared name is (physical/ddl/stamps.ts). */
	headStamper: (): Identity<"headStamper"> =>
		mint("headStamper", [], ["stamper"], "the transaction that last stamped", fixed("stamper")),
	/** The guard of the clocks of `relation` (physical/ddl/clocked.ts): each row a statement inserts holds its
	 * transaction's stamp of each of its clocks at its scope's key. */
	clockGuard: (relation: string): Identity<"clockGuard"> =>
		mint(
			"clockGuard",
			[relation],
			["clocked", ...nameSegments(relation)],
			`clock guard of ${relation}`,
			hashed
		),
	/** The guard of the clocks of `relation` against an UPDATE that moves one (physical/ddl/clocked.ts): each row whose
	 * clock or scope key it changes holds its transaction's stamp there. */
	clockMoveGuard: (relation: string): Identity<"clockMoveGuard"> =>
		mint(
			"clockMoveGuard",
			[relation],
			["clock", "moved", ...nameSegments(relation)],
			`clock move guard of ${relation}`,
			hashed
		),
	/** Every clock relation's insert guard's trigger: one name, which PostgreSQL scopes to its table's triggers, and the
	 * constraint a refusal of either clock guard reports. */
	clockTrigger: (): Identity<"clockTrigger"> =>
		mint("clockTrigger", [], ["clocked"], "the clock trigger", fixed("clocked")),
	/** Every clock relation's move guard's trigger, beside its insert guard's. */
	clockMoveTrigger: (): Identity<"clockMoveTrigger"> =>
		mint(
			"clockMoveTrigger",
			[],
			["clock", "moved"],
			"the clock move trigger",
			fixed("clock_moved")
		),
	/**
	 * A stored relation's primary key, by its relation alone: a relation has exactly one, so a migration that moves it
	 * to other fields replaces it under its name, the one order PostgreSQL admits (a table holds at most one: 42P16).
	 */
	primaryKey: (relation: string): Identity<"primaryKey"> =>
		mint(
			"primaryKey",
			[relation],
			[...nameSegments(relation), "pk"],
			`primary key of ${relation}`,
			hashed
		),
	/** A candidate key or a generated unique, a range key's range field among its fields. */
	key: (relation: string, fields: ReadonlyArray<KeyColumnName>): Identity<"key"> =>
		mint(
			"key",
			[relation, fields],
			[...nameSegments(relation), "key", ...fields.flatMap(columnSegments)],
			`key ${fieldsOf(relation, fields)}`,
			hashed
		),
	/** A declared row check, by its declared name, in its table's constraint namespace. */
	check: (relation: string, name: DeclaredName): Identity<"check"> => {
		const segments = nameSegments(name)
		return mint(
			"check",
			[relation, name],
			[...nameSegments(relation), "check", ...segments],
			`check ${name} of ${relation}`,
			readable(joined(segments))
		)
	},
	/** The CHECK a law lowers to on a table: a closed law's, or a family's. */
	generatedCheck: (relation: string, law: Identity<"law">): Identity<"generatedCheck"> =>
		mint(
			"generatedCheck",
			[relation, law],
			[...nameSegments(relation), "check", ...law.segments],
			`check of ${relation} for law ${law.display}`,
			hashed
		),
	rangeCheck: (relation: string, field: string, check: RangeCheck): Identity<"rangeCheck"> =>
		mint(
			"rangeCheck",
			[relation, field, check.kind === "endpoint" ? ["endpoint", check.domain] : check.kind],
			[
				...nameSegments(relation),
				...nameSegments(field),
				...(check.kind === "endpoint"
					? nameSegments(check.domain)
					: [check.kind === "shape" ? "range" : "width"])
			],
			`range ${check.kind === "endpoint" ? `endpoint ${check.domain}` : check.kind} check of ${relation}.${field}`,
			hashed
		),
	normCheck: (relation: string, field: string): Identity<"normCheck"> =>
		mint(
			"normCheck",
			[relation, field],
			[...nameSegments(relation), "norm", ...nameSegments(field)],
			`cosine norm check of ${relation}.${field}`,
			hashed
		),
	/** A text column's NFC CHECK: every value in Unicode Normalization Form C (physical/text/storage.ts nfcText). */
	nfcCheck: (relation: string, field: string): Identity<"nfcCheck"> =>
		mint(
			"nfcCheck",
			[relation, field],
			[...nameSegments(relation), "nfc", ...nameSegments(field)],
			`NFC check of ${relation}.${field}`,
			hashed
		),
	/** A date column's range CHECK: the days a CalendarDate spells. */
	dateCheck: (relation: string, field: string): Identity<"dateCheck"> =>
		mint(
			"dateCheck",
			[relation, field],
			[...nameSegments(relation), "range", ...nameSegments(field)],
			`date range check of ${relation}.${field}`,
			hashed
		),
	/** An integer numeric column's CHECK, numeric(p, 0)'s: the integers a bigint spells, no NaN. */
	integerCheck: (relation: string, field: string): Identity<"integerCheck"> =>
		mint(
			"integerCheck",
			[relation, field],
			[...nameSegments(relation), "integer", ...nameSegments(field)],
			`integer check of ${relation}.${field}`,
			hashed
		),
	/** An exact field's column CHECK: the values its host spells, numeric at its carrier's one scale, never NaN or an infinity. */
	exactCheck: (relation: string, field: string): Identity<"exactCheck"> =>
		mint(
			"exactCheck",
			[relation, field],
			[...nameSegments(relation), "exact", ...nameSegments(field)],
			`exact value check of ${relation}.${field}`,
			hashed
		),
	/** A computed numeric column's bound CHECK, numeric.within's: the values within its bound. */
	boundCheck: (relation: string, field: string): Identity<"boundCheck"> =>
		mint(
			"boundCheck",
			[relation, field],
			[...nameSegments(relation), "bound", ...nameSegments(field)],
			`numeric bound check of ${relation}.${field}`,
			hashed
		),
	/** A refined bytea column's CHECK, bytea.within's or bytea.utf8's: the values within its refinement. */
	byteaCheck: (relation: string, field: string): Identity<"byteaCheck"> =>
		mint(
			"byteaCheck",
			[relation, field],
			[...nameSegments(relation), "bytea", ...nameSegments(field)],
			`bytea refinement check of ${relation}.${field}`,
			hashed
		),
	/** A closed id column's subset CHECK: the handles of its roster its field's subset holds. */
	subsetCheck: (relation: string, field: string): Identity<"subsetCheck"> =>
		mint(
			"subsetCheck",
			[relation, field],
			[...nameSegments(relation), "subset", ...nameSegments(field)],
			`closed id subset check of ${relation}.${field}`,
			hashed
		),
	/**
	 * A domain's, text domain's, roster's, set's, digest domain's or the ledger's file name domain's CHECK, `check` in its
	 * domain's constraint namespace.
	 */
	domainCheck: (
		domain: Identity<
			| "domain"
			| "textDomain"
			| "paramDomain"
			| "rosterDomain"
			| "bitsDomain"
			| "digestDomain"
			| "ledgerFileName"
			| "variantDomain"
		>
	): Identity<"domainCheck"> =>
		mint(
			"domainCheck",
			[domain],
			[...domain.segments, "check"],
			`check of ${domain.display}`,
			readable("check")
		),
	/** A foreign key from `from` to `to`, of the reference's form: over scalar columns, or PERIOD over a range's last. */
	foreignKey: (from: KeySide, to: KeySide, form: "period" | "scalar"): Identity<"foreignKey"> =>
		mint(
			"foreignKey",
			[from.relation, from.fields, to.relation, to.fields, form],
			[...nameSegments(from.relation), "fk", ...from.fields.flatMap(columnSegments)],
			`${form === "period" ? "PERIOD " : ""}foreign key ${sideDisplay(from)} to ${sideDisplay(to)}`,
			hashed
		),
	/**
	 * An index the engine creates: its relation, method and keys, and the columns its requests bind that its entry leaves
	 * out as filters beside it (schema/representability.ts lookupEntry), which its display states, so the draft's comment
	 * on the index says which lookups read past it; and its rows (sql/requests.ts IndexRows), every row or a partial
	 * index's by its predicate's text, which is a part of its identity and its display, so an index of every row is
	 * minted as before any index had one.
	 */
	accessIndex: (
		relation: string,
		method: IndexMethod,
		keys: ReadonlyArray<IndexKey>,
		filtered: ReadonlyArray<string>,
		rows: { readonly kind: "every" } | { readonly kind: "partial"; readonly predicate: string }
	): Identity<"accessIndex"> =>
		mint(
			"accessIndex",
			[
				relation,
				method,
				keys.map((k) => [k.field, k.dir, k.opclass]),
				filtered,
				...(rows.kind === "partial" ? [rows.predicate] : [])
			],
			[...nameSegments(relation), "ix", ...keys.flatMap((k) => nameSegments(k.field))],
			`${method} index ${relation}(${keys.map((k) => `${k.field}${k.dir === "desc" ? " desc" : ""}${k.opclass === "default" ? "" : ` ${k.opclass}`}`).join(", ")})${rows.kind === "partial" ? ` where ${rows.predicate}` : ""}${filtered.length === 0 ? "" : `, ${filtered.join(", ")} filtered beside it, not indexed: no byte bound fits the entry`}`,
			hashed
		),
	/**
	 * The composite type a hash index over several columns of `relation` holds the row of (physical/indexes/engine.ts
	 * createIndex): its fields, in the index's key order, each an attribute of the type, so one row type serves one index,
	 * dropped with it.
	 */
	hashRow: (relation: string, fields: ReadonlyArray<string>): Identity<"hashRow"> =>
		mint(
			"hashRow",
			[relation, fields],
			[...nameSegments(relation), "hr", ...fields.flatMap((f) => nameSegments(f))],
			`hash row ${relation}(${fields.join(", ")})`,
			hashed
		),
	/**
	 * A derived relation's unique index on a key its definition proves, in the stored table `table` holds its rows in
	 * (core/identity.ts view, a canonical relation's): minted from the table, so each table's indexes are its own and a
	 * definition whose new form is a new table names new ones, its name read from the relation's.
	 */
	derivedKey: (
		view: string,
		table: Identity<"view">,
		fields: ReadonlyArray<string>
	): Identity<"derivedKey"> =>
		mint(
			"derivedKey",
			[table, fields],
			[...nameSegments(view), "key", ...fields.flatMap(nameSegments)],
			`key ${fieldsOf(view, fields)}`,
			hashed
		),
	/** A law of the theory, as analysis/theory/theory.ts states it. */
	law: (law: LawStatement): Identity<"law"> =>
		mint("law", law.parts, law.stem.flatMap(nameSegments), law.display, hashed),
	/** The law of one stored field's text refinement, checked by its structural text domain's CHECK, which every field
	 * of one pattern shares: one law per field, so the field names it. */
	patternLaw: (
		domain: Identity<"textDomain">,
		relation: string,
		field: string
	): Identity<"patternLaw"> =>
		mint(
			"patternLaw",
			[domain, relation, field],
			[...nameSegments(relation), "pattern", ...nameSegments(field)],
			`pattern law of ${relation}.${field} under ${domain.display}`,
			hashed
		),
	/** The law of one stored field's variant, that its value is a value of the variant, checked by the variant's domain's
	 * CHECK and the domains of its arms' fields, which every field of one variant shares: one law per field, so the
	 * field names it. */
	variantLaw: (
		domain: Identity<"variantDomain">,
		relation: string,
		field: string
	): Identity<"variantLaw"> =>
		mint(
			"variantLaw",
			[domain, relation, field],
			[...nameSegments(relation), "variant", ...nameSegments(field)],
			`variant law of ${relation}.${field} under ${domain.display}`,
			hashed
		),
	/** A role's own schema of views, its role's name, which fits as its role does (roleIdentity). */
	roleSchema: (role: Fitted<"role">): Identity<"roleSchema"> =>
		mint(
			"roleSchema",
			[role],
			role.segments,
			`schema of ${role.display}`,
			readable(role.identifier)
		),
	/** A role's query entry's view in its role's schema, by the entry's declared name. */
	roleView: (role: Identity<"role">, entry: DeclaredName): Identity<"roleView"> => {
		const segments = nameSegments(entry)
		return mint(
			"roleView",
			[role, entry],
			segments,
			`query entry ${entry} of ${role.display}`,
			readable(joined(segments))
		)
	},
	/**
	 * The `k`-th instance of a role's query entry's view `view`, from the second: a statement reads the view with levels of
	 * its own as often as it reads it, each read through an instance of its own, whose levels PostgreSQL names apart from
	 * every other's (sql/bind.ts Binder #world), the view itself the first. Hashed, its stem the view's segments and `k`,
	 * its digest the view's identity and `k`'s: a view's name may take every byte PostgreSQL allows, so no readable
	 * spelling past it fits them all, and the digest keeps each instance of each view its own.
	 */
	roleViewInstance: (view: Identity<"roleView">, k: number): Identity<"roleViewInstance"> =>
		mint(
			"roleViewInstance",
			[view, `${k}`],
			[...view.segments, `${k}`],
			`instance ${k} of ${view.display}`,
			hashed
		),
	/**
	 * A level's schema of the whole views of its relations, minted from the level's PostgreSQL schema, `level`, its
	 * identifier: what every role holding one of them whole reads it through. Hashed, `__<schema>_<digest>`, so it has
	 * a hashed name's shape, as every name led by `__` but the per-schema singletons does, and fits PostgreSQL's
	 * identifier whatever the schema's length, its stem cut to the budget: no schema's name is refused for its whole
	 * views' schema.
	 */
	wholeSchema: (level: Identifier<"schema">): Identity<"wholeSchema"> =>
		mint("wholeSchema", [level], nameSegments(level), `whole views of schema ${level}`, hashed),
	/** A relation's whole view, in its level's schema of whole views (`wholeSchema`), by the relation's declared name,
	 * its table's. */
	wholeView: (relation: DeclaredName): Identity<"wholeView"> =>
		readableAs(
			"wholeView",
			relation,
			`whole view (generated projection) of declared relation ${relation}`
		),
	/**
	 * The whole view of a relation or roster whose name a library derives (ir/desc.ts RelationNaming and RosterNaming
	 * `derived`), in its level's schema of whole views, hashed over the name as its table or domain is (derivedAs),
	 * spelled after `spelling`.
	 */
	derivedWholeView: (
		relation: DerivedName,
		spelling: ReadonlyArray<string>
	): Identity<"wholeView"> =>
		derivedAs(
			"wholeView",
			relation,
			spelling,
			`whole view (generated projection) of declared relation ${relation}`
		),
	/** A writable entry's filter function. */
	filter: (role: Identity<"role">, entry: string): Identity<"filter"> =>
		mint(
			"filter",
			[role, entry],
			[...role.segments, ...nameSegments(entry), "filter"],
			`filter function of ${entry} of ${role.display}`,
			hashed
		),
	/** A writable query entry's key probe over one key of the relation it writes. */
	keyProbe: (
		role: Identity<"role">,
		entry: string,
		key: ReadonlyArray<string>
	): Identity<"keyProbe"> =>
		mint(
			"keyProbe",
			[role, entry, key],
			[...role.segments, ...nameSegments(entry), "key", ...key.flatMap(nameSegments)],
			`key probe (${key.join(", ")}) of ${entry} of ${role.display}`,
			hashed
		),
	/** A writable query entry's unique probe over one unique object of the relation it writes that no key subsumes, by
	 * the object's identity. */
	uniqueProbe: (
		role: Identity<"role">,
		entry: string,
		object: Identity<IdentityKind>
	): Identity<"uniqueProbe"> =>
		mint(
			"uniqueProbe",
			[role, entry, object],
			[...role.segments, ...nameSegments(entry), "unique"],
			`unique probe of ${object.display} of ${entry} of ${role.display}`,
			hashed
		),
	/** A role's row security policy on a table it writes, its role's name: a role writes a table through at most one
	 * entry. */
	policy: (role: Fitted<"role">, relation: string): Identity<"policy"> =>
		mint(
			"policy",
			[role, relation],
			role.segments,
			`policy of ${role.display} on ${relation}`,
			readable(role.identifier)
		),
	/** A role's read policy on a table it holds whole (physical/ddl/roles.ts Reader), beside its writable entry's policy
	 * there (`policy`), whose name is the role's: hashed over the role and the relation. */
	readPolicy: (role: Fitted<"role">, relation: string): Identity<"policy"> =>
		mint(
			"policy",
			[role, relation, "read"],
			[...role.segments, "read"],
			`read policy of ${role.display} on ${relation}`,
			hashed
		),
	/** The migrations ledger, its folders. */
	ledger: (): Identity<"ledger"> =>
		mint("ledger", [], ["ledger"], "the migrations ledger", fixed("ledger")),
	/** The migrations ledger's primary key. */
	ledgerKey: (): Identity<"ledgerKey"> =>
		mint("ledgerKey", [], ["ledger", "pk"], "the migrations ledger's key", fixed("ledger_pk")),
	/** One of the migrations ledger's CHECKs, by the column it bounds. */
	ledgerCheck: (column: string): Identity<"ledgerCheck"> => {
		const segments = nameSegments(column)
		return mint(
			"ledgerCheck",
			[column],
			["ledger", ...segments, "check"],
			`the migrations ledger's check of ${column}`,
			fixed(`ledger_${joined(segments)}_check`)
		)
	},
	/** The migrations ledger's files, beside its folders (deploy/ledger/ledger.ts filesTable). */
	ledgerFiles: (): Identity<"ledgerFiles"> =>
		mint(
			"ledgerFiles",
			[],
			["ledger", "files"],
			"the migrations ledger's files",
			fixed("ledger_files")
		),
	/** The migrations ledger's files' primary key. */
	ledgerFilesKey: (): Identity<"ledgerFilesKey"> =>
		mint(
			"ledgerFilesKey",
			[],
			["ledger", "files", "pk"],
			"the migrations ledger's files' key",
			fixed("ledger_files_pk")
		),
	/** One of the migrations ledger's files' CHECKs, by the column it bounds. */
	ledgerFilesCheck: (column: string): Identity<"ledgerFilesCheck"> => {
		const segments = nameSegments(column)
		return mint(
			"ledgerFilesCheck",
			[column],
			["ledger", "files", ...segments, "check"],
			`the migrations ledger's files' check of ${column}`,
			fixed(`ledger_files_${joined(segments)}_check`)
		)
	},
	/** The migrations ledger's files' foreign key: each file's folder is a folder of the ledger. */
	ledgerFilesFolder: (): Identity<"ledgerFilesFolder"> =>
		mint(
			"ledgerFilesFolder",
			[],
			["ledger", "files", "folder", "fk"],
			"the migrations ledger's files' folder",
			fixed("ledger_files_folder_fk")
		),
	/** The migrations ledger's head, the one row the snapshot guard reads (deploy/ledger/ledger.ts headTable). */
	ledgerHead: (): Identity<"ledgerHead"> =>
		mint(
			"ledgerHead",
			[],
			["ledger", "head"],
			"the migrations ledger's head",
			fixed("ledger_head")
		),
	/** The migrations ledger's head's primary key. */
	ledgerHeadKey: (): Identity<"ledgerHeadKey"> =>
		mint(
			"ledgerHeadKey",
			[],
			["ledger", "head", "pk"],
			"the migrations ledger's head's key",
			fixed("ledger_head_pk")
		),
	/**
	 * The migrations ledger's run, the earlier targets the head's folder is compatible with, which the snapshot guard
	 * admits beside the head's own (deploy/ledger/ledger.ts runTable).
	 */
	ledgerRun: (): Identity<"ledgerRun"> =>
		mint("ledgerRun", [], ["ledger", "run"], "the migrations ledger's run", fixed("ledger_run")),
	/** The migrations ledger's run's one column, its target, which no declared name is. */
	ledgerRunTarget: (): Identity<"ledgerRunTarget"> =>
		mint(
			"ledgerRunTarget",
			[],
			["ledger", "run", "target"],
			"the migrations ledger's run's target",
			fixed("target")
		),
	/** The migrations ledger's run's primary key, its target. */
	ledgerRunKey: (): Identity<"ledgerRunKey"> =>
		mint(
			"ledgerRunKey",
			[],
			["ledger", "run", "pk"],
			"the migrations ledger's run's key",
			fixed("ledger_run_pk")
		),
	/** The sealed sessions' table (physical/ddl/session.ts), one row a backend a seal sealed, keyed by its pid. */
	sessions: (): Identity<"sessions"> =>
		mint("sessions", [], ["sessions"], "the sealed sessions", fixed("sessions")),
	/** The sealed sessions' table's primary key. */
	sessionsKey: (): Identity<"sessionsKey"> =>
		mint("sessionsKey", [], ["sessions", "pk"], "the sealed sessions' key", fixed("sessions_pk")),
	/** A column of the sealed sessions' table (physical/ddl/session.ts): a backend's pid, its start or its secret, which
	 * no declared name is. */
	sessionsColumn: (column: "pid" | "started" | "secret"): Identity<"sessionsColumn"> =>
		mint(
			"sessionsColumn",
			[column],
			["sessions", column],
			`the sealed sessions' ${column}`,
			fixed(column)
		),
	/** The migrations ledger's head's CHECK, which holds it to its one row. */
	ledgerHeadCheck: (): Identity<"ledgerHeadCheck"> =>
		mint(
			"ledgerHeadCheck",
			[],
			["ledger", "head", "row", "check"],
			"the migrations ledger's head's check of its one row",
			fixed("ledger_head_row_check")
		),
	/** The migrations ledger's head's foreign key: its folder is a folder of the ledger. */
	ledgerHeadFolder: (): Identity<"ledgerHeadFolder"> =>
		mint(
			"ledgerHeadFolder",
			[],
			["ledger", "head", "folder", "fk"],
			"the migrations ledger's head's folder",
			fixed("ledger_head_folder_fk")
		),
	/**
	 * The migrations ledger's file name domain, text of at most a file name's bytes, which every folder's and file's
	 * name the ledger and its head record is typed by (deploy/ledger/ledger.ts fileNameDomainDdl).
	 */
	ledgerFileName: (): Identity<"ledgerFileName"> =>
		mint(
			"ledgerFileName",
			[],
			["ledger", "file", "name"],
			"the migrations ledger's file name domain",
			fixed("ledger_file_name")
		),
	/** The drift check's proofs, beside the migrations ledger (deploy/ledger/ledger.ts proofsTable). */
	proofs: (): Identity<"proofs"> =>
		mint("proofs", [], ["drift", "proofs"], "the drift check's proofs", fixed("drift_proofs")),
	/** The drift check's proofs' primary key. */
	proofsKey: (): Identity<"proofsKey"> =>
		mint(
			"proofsKey",
			[],
			["drift", "proofs", "pk"],
			"the drift check's proofs' key",
			fixed("drift_proofs_pk")
		),
	/**
	 * The immutability guard of the immutable relation `relation` (physical/ddl/immutable.ts): the function its table's
	 * guard trigger runs on every row an UPDATE finds, which refuses one that changes a field the relation's rows never
	 * change in place. Named by its relation's conversion, its table's name, so an alike spelling of the relation names
	 * the same guard and a rename another.
	 */
	immutableGuard: (relation: string): Identity<"immutableGuard"> =>
		mint(
			"immutableGuard",
			[conversionOf(relation)],
			["immutable", ...nameSegments(relation)],
			`immutability guard of ${relation}`,
			hashed
		),
	/** Every immutable relation's table's guard trigger of its rows: one name, which PostgreSQL scopes to its table's
	 * triggers. */
	immutableTrigger: (): Identity<"immutableTrigger"> =>
		mint(
			"immutableTrigger",
			[],
			["immutable"],
			"the immutability guard trigger",
			fixed("immutable")
		),
	/** The function every relation's and stored relation's table's TRUNCATE guard runs (physical/ddl/immutable.ts
	 * addTruncateGuards), which refuses the TRUNCATE: one a schema. */
	truncateGuard: (): Identity<"truncateGuard"> =>
		mint("truncateGuard", [], ["truncate", "guard"], "the TRUNCATE guard", fixed("truncate_guard")),
	/** Every relation's and stored relation's table's trigger of a TRUNCATE: one name, scoped to its table's triggers. */
	truncateTrigger: (): Identity<"truncateTrigger"> =>
		mint("truncateTrigger", [], ["truncate"], "the TRUNCATE guard trigger", fixed("truncate")),
	/**
	 * The law of the sealed unit `unit` (physical/ddl/seal.ts): every row of every relation under it at a key is inserted
	 * by one transaction, the one that founds it there. One law a unit, which every member's seal guard raises.
	 */
	sealLaw: (unit: string): Identity<"sealLaw"> =>
		mint("sealLaw", [unit], [...nameSegments(unit), "sealed"], `seal of unit ${unit}`, hashed),
	/**
	 * The seal guard of `relation`, a member of the sealed unit `unit` (physical/ddl/seal.ts): the function its seal
	 * trigger runs at the end of every statement that inserts into it, which founds each key the statement inserted at
	 * that no transaction founded and refuses the statement where another founded one. Its body names the unit's
	 * founding table and the relation's key columns in PL/pgSQL text, so a rename of the relation names another.
	 */
	sealGuard: (unit: string, relation: string): Identity<"sealGuard"> =>
		mint(
			"sealGuard",
			[unit, relation],
			["sealed", ...nameSegments(relation)],
			`seal guard of ${relation} under unit ${unit}`,
			hashed
		),
	/** Every sealed unit's member's seal trigger: one name, which PostgreSQL scopes to its table's triggers, and the
	 * constraint a seal guard's refusal reports. */
	sealTrigger: (): Identity<"sealTrigger"> =>
		mint("sealTrigger", [], ["sealed"], "the seal trigger", fixed("sealed")),
	/**
	 * The founding table of the sealed unit `unit` (physical/ddl/seal.ts): each key the unit is founded at, with the
	 * transaction that founded it there, which its members' seal guards write and read.
	 */
	founding: (unit: string): Identity<"founding"> =>
		mint(
			"founding",
			[unit],
			[...nameSegments(unit), "founding"],
			`founding of unit ${unit}`,
			hashed
		),
	/** The primary key of the founding table of the sealed unit `unit`, over the unit's key. */
	foundingKey: (unit: string): Identity<"foundingKey"> =>
		mint(
			"foundingKey",
			[unit],
			[...nameSegments(unit), "founding", "pk"],
			`key of the founding of unit ${unit}`,
			hashed
		),
	/** Every founding table's column of the transaction that founded each key, by its 64-bit id (xid8). */
	founder: (): Identity<"founder"> =>
		mint("founder", [], ["founder"], "the founding transaction", fixed("founder")),
	/**
	 * Every founding table's column of the judge run of its founding transaction that read each key's founded rows
	 * (physical/ddl/seal.ts), a UUID: none yet, a run's, or a migration's fill's.
	 */
	foundingJudged: (): Identity<"foundingJudged"> =>
		mint("foundingJudged", [], ["judged"], "the judge run that read the founding", fixed("judged")),
	/**
	 * The test of the sealed unit `unit`'s keys a judge run touched, whether each is fresh: founded by the run's
	 * transaction and read by no earlier run of it (physical/ddl/seal.ts foundingProbes).
	 */
	foundingFresh: (unit: string): Identity<"foundingFresh"> =>
		mint(
			"foundingFresh",
			[unit],
			[...nameSegments(unit), "founding", "fresh"],
			`fresh founding of unit ${unit}`,
			hashed
		),
	/**
	 * Whether the sealed unit `unit` is founded at a key, its founding table holding a row there, which a write's borrow
	 * statement asks of each key it may borrow the unit at (physical/ddl/seal.ts foundedProbe).
	 */
	foundingFounded: (unit: string): Identity<"foundingFounded"> =>
		mint(
			"foundingFounded",
			[unit],
			[...nameSegments(unit), "founding", "founded"],
			`founded test of unit ${unit}`,
			hashed
		),
	/**
	 * The mark of the sealed unit `unit`'s keys a judge run touched, each its transaction founded, as read by the run
	 * (physical/ddl/seal.ts foundingProbes).
	 */
	foundingMarked: (unit: string): Identity<"foundingMarked"> =>
		mint(
			"foundingMarked",
			[unit],
			[...nameSegments(unit), "founding", "judged"],
			`judged founding of unit ${unit}`,
			hashed
		),
	/**
	 * The live change source of the installation whose root level's PostgreSQL schema is `root`: one name for its
	 * publication, which PostgreSQL scopes to the database, and for its decoder login, cluster wide under the
	 * installation's role space (roleInSpace), and the stem of its replication slot in each database (liveSlotOf); the
	 * publication's name is also the fan-out channel and the prefix of the logical messages the installation announces.
	 * Hashed by the root's identifier, `__live_<digest>`, its stem the lead word alone, so its length is one whatever the
	 * root's (maxRolePrefixBytes) and every role prefix within maxRolePrefixBytes leads it within maxIdentifierBytes.
	 */
	liveSource: (key: InstallationKey): Identity<"liveSource"> =>
		mint("liveSource", [key], [liveSegment], `live source of installation ${key}`, hashed),
	/** The table of a schema's live secret, which only the installation's decoder login reads. */
	liveSecret: (): Identity<"liveSecret"> =>
		mint("liveSecret", [], ["live", "secret"], "the live secret", fixed("live_secret")),
	/** A declared function, its declared name's conversion, in the PostgreSQL schema of the level that declares it. */
	declaredFunction: (name: DeclaredName): Identity<"declaredFunction"> =>
		readableAs("declaredFunction", name, `function ${name}`),
	/**
	 * The row type of a heading a declared function takes rows of or returns, by the digest of its printed definition
	 * alone (sql/definition.ts definitionDigest): equal headings share it, and a changed heading is another type, which
	 * its functions take in its place.
	 */
	rowType: (definition: DefinitionDigest): Identity<"rowType"> =>
		mint("rowType", [definition], ["rows"], `row type of definition ${definition}`, hashed),
	/**
	 * The function owner of the installation whose root level's PostgreSQL schema is `root`: the role that owns every
	 * declared function and holds no privilege on any table, so a declared function, which runs as its owner, reads no
	 * table. Cluster-wide under the installation's role space (roleInSpace), hashed by the root's identifier, as the live
	 * source is, so every spelling of the root's declared name that installs one schema has one owner, and the
	 * installation's roles are read off its levels' schemas alone (installationRoleOf): `__owner_<digest>`, its stem the
	 * lead word alone, so its length is one whatever the root's (maxRolePrefixBytes).
	 */
	functionOwner: (key: InstallationKey): Identity<"functionOwner"> =>
		mint("functionOwner", [key], [ownerSegment], `function owner of installation ${key}`, hashed),
	refusal: (): Identity<"refusal"> =>
		mint("refusal", [], ["refuse"], "the refusal function", fixed("refuse")),
	/** The function a call's borrows take their locks by, in the order it is handed them (write/borrow/function.ts). */
	borrow: (): Identity<"borrow"> =>
		mint("borrow", [], ["borrow"], "the borrow function", fixed("borrow")),
	/**
	 * The function a call that borrows an escalating kind takes its locks by, a kind's own lock in place of its keys past
	 * the call's budget (write/borrow/function.ts).
	 */
	borrowEscalating: (): Identity<"borrowEscalating"> =>
		mint(
			"borrowEscalating",
			[],
			["borrow", "escalating"],
			"the escalating borrow function",
			fixed("borrow_escalating")
		),
	/**
	 * The function a loader's call holds the counts of the tables it writes by under no plan advice, so no VACUUM or
	 * ANALYZE counts one while the call's rows are its only ones, and none is planned at a count of 0
	 * (write/borrow/counts.ts).
	 */
	borrowCounts: (): Identity<"borrowCounts"> =>
		mint(
			"borrowCounts",
			[],
			["borrow", "counts"],
			"the count-holding function",
			fixed("borrow_counts")
		),
	/**
	 * The one reading of the database's clock every stamp and every clock's guard reads, moved only for a session whose
	 * login holds EXECUTE on it, which only the owner grants (physical/ddl/clock.ts).
	 */
	clockNow: (): Identity<"clockNow"> => mint("clockNow", [], ["now"], "the clock", fixed("now")),
	/**
	 * The installation's lock protocol, the digest of its lock order (core/certificate.ts LockOrder: every lock kind's
	 * rank, its class and whether it escalates) as the body of one function no statement calls
	 * (physical/ddl/lock-protocol.ts): a migration that moves the protocol replaces it, so its folder is breaking.
	 */
	lockProtocol: (): Identity<"lockProtocol"> =>
		mint("lockProtocol", [], ["lock", "protocol"], "the lock protocol", fixed("lock_protocol")),
	/** The clock's reading where a session states a moved clock, which honours it for a mover alone (physical/ddl/clock.ts). */
	clockMoved: (): Identity<"clockMoved"> =>
		mint("clockMoved", [], ["now", "moved"], "the moved clock", fixed("now_moved")),
	snapshotGuard: (): Identity<"snapshotGuard"> =>
		mint(
			"snapshotGuard",
			[],
			["snapshot", "guard"],
			"the snapshot guard function",
			fixed("snapshot_guard")
		),
	/**
	 * The function a session is sealed by, once, at its pool's first lease of it (physical/ddl/session.ts): the session's
	 * secret, which only the sealer holds and every Db transaction's claims are entered with.
	 */
	sessionSeal: (): Identity<"sessionSeal"> =>
		mint(
			"sessionSeal",
			[],
			["seal", "session"],
			"the session seal function",
			fixed("seal_session")
		),
	/** The function a transaction's claims are entered by, under its session's secret (physical/ddl/session.ts). */
	claimsEntry: (): Identity<"claimsEntry"> =>
		mint(
			"claimsEntry",
			[],
			["enter", "claims"],
			"the claims entry function",
			fixed("enter_claims")
		),
	/** The function every statement reads its transaction's entered claims through (physical/ddl/session.ts). */
	claimsReader: (): Identity<"claimsReader"> =>
		mint("claimsReader", [], ["claims"], "the claims reader function", fixed("claims")),
	/**
	 * The deferred constraint trigger a rule of a law is held by on every table it reads, `part` the part of the law it
	 * judges: one name for the rule, which PostgreSQL scopes to each table's triggers and constraints.
	 */
	lawTrigger: (law: Identity<"law">, part: RulePart): Identity<"lawTrigger"> =>
		mint(
			"lawTrigger",
			[law, rulePartParts(part)],
			["rule", ...law.segments, ...rulePartParts(part)],
			`trigger of rule ${law.display}${rulePartDisplay(part)}`,
			hashed
		),
	/**
	 * The function a rule of a law, the law's part `part`, runs on `relation`'s table, which reads the relations `reads`:
	 * its body names their tables in PL/pgSQL text, which a rename of a table never reaches, so a rename of one of them
	 * names another function, created in its place.
	 */
	lawFunction: (
		relation: string,
		law: Identity<"law">,
		part: RulePart,
		reads: ReadonlyArray<string>
	): Identity<"lawFunction"> =>
		mint(
			"lawFunction",
			[relation, law, rulePartParts(part), reads],
			["rule", ...nameSegments(relation), ...law.segments, ...rulePartParts(part)],
			`function of rule ${law.display}${rulePartDisplay(part)} on ${relation}`,
			hashed
		),
	/**
	 * The function a table's rule capture of `event` runs (physical/ddl/rules.ts addCapture), which appends the rows each
	 * statement of that event wrote of `relation` to the transaction's log of the judge and arms it: one function an event,
	 * so its trigger compiles that event's statements alone. Its body names the table's columns and the deltas in
	 * PL/pgSQL text, so it is replaced in place whenever they change, and a rename of the relation names another, an alike
	 * spelling of it none: it is named by the relation's conversion, its table's name.
	 */
	ruleCapture: (relation: string, event: "insert" | "update" | "delete"): Identity<"ruleCapture"> =>
		mint(
			"ruleCapture",
			[conversionOf(relation), event],
			["capture", ...nameSegments(relation), event],
			`rule capture of each ${event} of ${relation}`,
			hashed
		),
	/**
	 * The twin of a holder's rule capture of `event` (physical/ddl/rules.ts addCapture, sql/ast.ts TriggerTwin): the same
	 * capture of `relation`'s rows logging no lock id, which a data step's capture swap runs in its place while its
	 * transaction holds the table whole. Named as the capture it twins is, by the relation's conversion.
	 */
	heldCapture: (relation: string, event: "insert" | "update" | "delete"): Identity<"heldCapture"> =>
		mint(
			"heldCapture",
			[conversionOf(relation), event],
			["held", ...nameSegments(relation), event],
			`held rule capture of each ${event} of ${relation}`,
			hashed
		),
	/**
	 * A function of the rule judge's upkeep of stored derived relation `relation` (physical/ddl/rules.ts upkeepBlock,
	 * phase A): the one that runs one part of its form (`UpkeepPart`), which its part of the judge calls where a
	 * selection it reads holds a row, so a session compiles and plans the parts its writes touch alone. It is named by
	 * the selections it takes, `selections`, each an argument, so a part whose arguments change is another function,
	 * never one CREATE OR REPLACE would have to rename an argument of (42P13). A unit form's one part keeps the name of
	 * the relation alone beside them, by its conversion, its table's name, as every part does, so an alike spelling of
	 * the relation names the same parts.
	 */
	storedUpkeep: (
		relation: string,
		part: UpkeepPart,
		selections: ReadonlyArray<Identity<"ruleDeltaSelection" | "ruleDelta">>
	): Identity<"storedUpkeep"> =>
		mint(
			"storedUpkeep",
			part === "units"
				? [conversionOf(relation), ...selections]
				: [conversionOf(relation), part, ...selections],
			["upkeep", ...nameSegments(relation)],
			`the rule judge's upkeep of stored relation ${relation}${upkeepPartDisplay[part]}`,
			hashed
		),
	/**
	 * A table's rule capture of one statement event (sql/ast.ts CreateTransitionTrigger): one name per event, which
	 * PostgreSQL scopes to each table's triggers, as the immutability guard trigger's is.
	 */
	/**
	 * The function a table's row probes run (physical/ddl/rules.ts addRowProbes), each rule its own row triggers hold
	 * over `relation` probed in it at COMMIT for the one row its event wrote: its body names the table's columns and the
	 * rules' reads in PL/pgSQL text, so it is replaced in place whenever they change, and a rename of the relation names
	 * another, an alike spelling of it none: it is named by the relation's conversion, its table's name.
	 */
	rowProbe: (relation: string): Identity<"rowProbe"> =>
		mint(
			"rowProbe",
			[conversionOf(relation)],
			["probe", ...nameSegments(relation)],
			`row probe of ${relation}`,
			hashed
		),
	/**
	 * The function of one rule's probes of one side of `relation` its row probe calls (physical/ddl/rules.ts
	 * addRowProbes), named by the selections it takes, `selections`, each an argument, as a judge's block is
	 * (ruleJudgeBlock), so a block whose arguments change is another function, and by its rule's trigger as the
	 * installation names its law, `rule`, and `relation`'s conversion, as a judge's block is.
	 */
	rowProbeBlock: (
		rule: Identity<"lawTrigger">,
		law: Identity<"law">,
		relation: string,
		side: "added" | "removed",
		selections: ReadonlyArray<Identity<"ruleDeltaSelection" | "ruleDelta">>
	): Identity<"rowProbeBlock"> =>
		mint(
			"rowProbeBlock",
			[rule, conversionOf(relation), side, ...selections],
			["probe", ...law.segments],
			`the row probe of rule ${law.display} over the rows ${side === "added" ? "a write adds to" : "a write removes from"} ${relation}`,
			hashed
		),
	/**
	 * A table's row probe trigger (sql/ast.ts CreateConstraintTrigger): one name, which PostgreSQL scopes to each table's
	 * triggers and constraints, as a clock's move guard's is.
	 */
	rowProbeTrigger: (): Identity<"rowProbeTrigger"> =>
		mint(
			"rowProbeTrigger",
			[],
			["probe", "rows"],
			"the row probe of each written row",
			fixed("row_probe")
		),
	captureTrigger: (event: "insert" | "update" | "delete"): Identity<"captureTrigger"> =>
		mint(
			"captureTrigger",
			[event],
			["capture", event],
			`the rule capture of each ${event}`,
			fixed(`capture_${event}`)
		),
	/**
	 * The installation's rule judge (physical/ddl/rules.ts addRules): the one function the arm's deferred trigger runs, so
	 * it keeps its name, and its object, for as long as the installation holds a rule over a query: a migration replaces
	 * it in place, and PostgreSQL refuses to drop a function a trigger runs.
	 */
	ruleJudge: (): Identity<"ruleJudge"> =>
		mint("ruleJudge", [], ["judge"], "the rule judge", fixed("judge")),
	/**
	 * The installation's re-check of a data step (physical/ddl/recheck.ts): the function a custom migration's data step
	 * calls after its statements, inside its bracket (physical/ddl/immutable.ts dataStepBracket), which finds it by this
	 * one name in the installation's internals schema (adapter/migrate/apply.ts installedRechecks), as it finds the
	 * guards by their trigger's.
	 */
	dataStepRecheck: (): Identity<"dataStepRecheck"> =>
		mint("dataStepRecheck", [], ["recheck"], "the re-check of a data step", fixed("recheck")),
	/**
	 * A part of the rule judge (physical/ddl/rules.ts addRules): the function that judges every rule whose statements
	 * read one of the deltas `deltas`, each an argument, which the judge runs where the transaction wrote one of them. It
	 * is named by its deltas, an upkeep's by its stratum too, which two strata's parts over the same deltas tell apart,
	 * and its stem by the relation of the first, `relation`, so a part whose deltas change is another function, created
	 * in its place, never one whose arguments CREATE OR REPLACE would have to rename or retype (42P13).
	 */
	ruleJudgePart: (
		relation: string,
		deltas: NonEmptyReadonlyArray<Identity<"ruleDelta">>,
		pass: { readonly kind: "upkeep"; readonly stratum: number } | { readonly kind: "rules" }
	): Identity<"ruleJudgePart"> =>
		mint(
			"ruleJudgePart",
			pass.kind === "rules" ? deltas : ["upkeep", String(pass.stratum), ...deltas],
			["judge", ...nameSegments(relation)],
			pass.kind === "rules"
				? `the rule judge of the deltas of ${relation} and the relations its rules join it to`
				: `the upkeep of stratum ${String(pass.stratum)} of the stored relations over the deltas of ${relation} and the relations they read beside it`,
			hashed
		),
	/**
	 * The netting of a judged table's deltas (physical/ddl/rules.ts addRules): the function that claims the sides of
	 * `relation` the judge's parts read, `deltas`, from the rows the transaction's captures logged of it, nets them and logs
	 * them as one row, which every part that reads them claims, so a COMMIT nets each delta once however many parts read
	 * it. Named by its deltas, so a netting whose deltas change is another function, and its stem by `relation`.
	 */
	ruleNetting: (
		relation: string,
		deltas: NonEmptyReadonlyArray<Identity<"ruleDelta">>
	): Identity<"ruleNetting"> =>
		mint(
			"ruleNetting",
			deltas,
			["judge", "net", ...nameSegments(relation)],
			`the netting of the deltas of ${relation} the rule judge's parts read`,
			hashed
		),
	/**
	 * The row a judged table's netting returns to the one part that reads its deltas (physical/ddl/rules.ts addRules,
	 * Delivery `returned`): a composite type of one array of each delta's rows, `deltas`, the table's sides that part
	 * reads. Named by its deltas, as its netting is, and its stem by `relation`.
	 */
	ruleNettedRow: (
		relation: string,
		deltas: NonEmptyReadonlyArray<Identity<"ruleDelta">>
	): Identity<"ruleNettedRow"> =>
		mint(
			"ruleNettedRow",
			deltas,
			["judge", "netted", ...nameSegments(relation)],
			`the netted deltas of ${relation} its netting returns to the one rule judge part that reads them`,
			hashed
		),
	/**
	 * A block of the rule judge (physical/ddl/rules.ts addRules): the function that runs one rule's statement over what
	 * its region reads, a probe's one side of one table or a whole rule's units, which its part runs where one of the
	 * deltas the region reads holds a row, so a session compiles and plans the statements of the rules its writes can
	 * break alone. It is named by its rule's trigger, `rule`, its region and the selections it takes, `selections`, each
	 * an argument, so a block whose arguments change is another function, never one CREATE OR REPLACE would have to
	 * rename or retype an argument of (42P13); its stem by the rule's law, `law`. Its rule's trigger is minted from the law
	 * as the installation names it (physical/ddl/rules.ts installedTrigger), and a probe's region is named by its
	 * relation's conversion, its table's name, so an alike spelling of what the law reads names the same block.
	 */
	ruleJudgeBlock: (
		rule: Identity<"lawTrigger">,
		law: Identity<"law">,
		region: JudgeRegion,
		selections: ReadonlyArray<Identity<"ruleDeltaSelection" | "ruleDelta">>
	): Identity<"ruleJudgeBlock"> =>
		mint(
			"ruleJudgeBlock",
			region.kind === "probe"
				? [rule, conversionOf(region.relation), region.side, ...selections]
				: [rule, ...selections],
			["judge", ...law.segments],
			region.kind === "probe"
				? `the rule judge's block of rule ${law.display} over the rows ${region.side === "added" ? "a write adds to" : "a write removes from"} ${region.relation}`
				: `the rule judge's block of rule ${law.display} over its units`,
			hashed
		),
	/**
	 * A delta of `relation`'s writes on one side of the rules that read it (physical/ddl/deltas.ts Delta): its row type
	 * and the variable that holds its rows, by its installation, the identity of its root schema, by its relation's
	 * conversion, its table's name, and by its declaration's canonical text, its attributes and their types, so a
	 * migration that changes it names another, whose rows no capture of the old declaration writes, and an alike spelling
	 * of the relation, which changes none of them, the same. Its parts stand at ruleDeltaAt, which isRuleDeltaOf reads.
	 */
	ruleDelta: (
		installation: Identity<"schema">,
		relation: string,
		side: "news" | "olds",
		declaration: string
	): Identity<"ruleDelta"> =>
		mint(
			"ruleDelta",
			[installation, conversionOf(relation), side, declaration],
			["delta", side, ...nameSegments(relation)],
			`delta of ${side} of ${relation}`,
			hashed
		),
	/**
	 * A selection of a delta `delta` of `relation`'s writes on one side (physical/ddl/deltas.ts DeltaSelections): the
	 * variable, and the argument of each block that reads it, that holds the rows of the delta its conjuncts admit, each by
	 * its text in canonical order; named by the delta's identity and the conjuncts, so a migration that changes the
	 * delta's declaration or a read's selection names another.
	 */
	ruleDeltaSelection: (
		relation: string,
		side: "news" | "olds",
		delta: Identity<"ruleDelta">,
		selection: NonEmptyReadonlyArray<string>
	): Identity<"ruleDeltaSelection"> =>
		mint(
			"ruleDeltaSelection",
			[delta, selection],
			["selection", side, ...nameSegments(relation)],
			`a selection of the delta of ${side} of ${relation}`,
			hashed
		),
	/**
	 * The rule judge's marker of an installation (physical/ddl/rules.ts addRules, sql/ast.ts CreateJudgeMarker): the
	 * UNLOGGED table a transaction's first capture inserts one row of and deletes again, whose deferred trigger runs the
	 * judge. Its shape is fixed, one nonce, so one name serves every installation of the root.
	 */
	judgeMarker: (): Identity<"judgeMarker"> =>
		mint("judgeMarker", [], ["judge", "marker"], "the rule judge's marker", fixed("judge_marker")),
	/**
	 * The rule judge's secret (sql/ast.ts CreateSecret): the table of its one draw, which only the installation's owner
	 * reads, from which the names of the judge's settings derive (physical/ddl/rules.ts prefixAt).
	 */
	judgeSecret: (): Identity<"judgeSecret"> =>
		mint("judgeSecret", [], ["judge", "secret"], "the rule judge's secret", fixed("judge_secret")),
	/** The name a migration sets a held object aside under. */
	aside: (of: string): Identity<"aside"> =>
		mint("aside", [of], [asideSegment, ...nameSegments(of)], `${of} set aside`, hashed),
	/**
	 * The name a migration sets the cluster role `role` aside under while it renames logins (deploy/diff/declared.ts
	 * loginRenamed), `__aside_<digest>`: its stem the lead word alone, so its length is one whatever the role's
	 * (maxRolePrefixBytes) and every role prefix within maxRolePrefixBytes leads it within maxIdentifierBytes. An object's
	 * aside name (identity.aside) takes no prefix, so it keeps its readable stem.
	 */
	roleAside: (role: string): Identity<"roleAside"> =>
		mint("roleAside", [role], [asideSegment], `the role ${role} set aside`, hashed),
	/** The name an index is built under before it is swapped in for `of`. */
	swap: (of: string): Identity<"swap"> =>
		mint("swap", [of], ["next", ...nameSegments(of)], `the next ${of}`, hashed)
})

/**
 * internalsSchemaNameOf(key): the PostgreSQL schema of the internals of the installation of key `key`,
 * `__grizzle_<key>` (identity.internals), which holds its ledger, guard, functions and locks; beside the client schemas
 * schemaNameOf names, `<key>_<level>`, and the roles roleNameOf names, `<key>__<name>`. A consumer derives the name
 * here, never by matching a pattern of it.
 */
export const internalsSchemaNameOf = builder(
	"internalsSchemaNameOf",
	[1, 1],
	(key: InstallationKey): string => identifierOf(identity.internals(key))
)

/**
 * Every word grizzle fixes in an installation's internals schema (Placement `internals`, a fixed rendering): the
 * installation's own tables, domains and functions there, one each. A variant's domain stands in the same schema under
 * its declared name's conversion, so none of these words is a variant's (DeclaredNamespace.internals). Every other
 * object grizzle makes there is hashed, and meets a variant's domain only where its stem and digest spell the variant's
 * conversion, which the installation's census refuses (censusOf).
 */
const internalsHeld = (): Held => ({
	holder: "the words grizzle fixes in an installation's internals schema",
	names: new Map(
		[
			identity.digestDomain(),
			identity.ledger(),
			identity.ledgerFiles(),
			identity.ledgerHead(),
			identity.ledgerRun(),
			identity.ledgerFileName(),
			identity.sessions(),
			identity.proofs(),
			identity.truncateGuard(),
			identity.liveSecret(),
			identity.refusal(),
			identity.borrow(),
			identity.borrowEscalating(),
			identity.borrowCounts(),
			identity.clockNow(),
			identity.clockMoved(),
			identity.lockProtocol(),
			identity.snapshotGuard(),
			identity.sessionSeal(),
			identity.claimsEntry(),
			identity.claimsReader(),
			identity.ruleJudge(),
			identity.dataStepRecheck(),
			identity.judgeMarker(),
			identity.judgeSecret()
		].map((i) => [i.identifier, i.display] as const)
	)
})

/**
 * The name of the installation's re-check of a data step in its internals schema (identity.dataStepRecheck), by which a
 * custom migration's data step finds every one the catalog holds where it runs (adapter/migrate/apply.ts
 * installedRechecks).
 */
export const dataStepRecheckName: string = identifierOf(identity.dataStepRecheck())

declare const fittedBrand: unique symbol

/** The kinds of identity whose readable name joins a schema's name to more, so one may not fit PostgreSQL's
 * maxIdentifierBytes: a client schema, `<key>_<level>`, and a login's or role's PostgreSQL role, `<key>__<name>`. */
type FittedKind = "schema" | "login" | "role"

/** An identity of a FittedKind that fits PostgreSQL's maxIdentifierBytes: minted only by `fitted`, which refuses one that
 * does not. */
export type Fitted<K extends FittedKind> = Identity<K> & { readonly [fittedBrand]: true }

/** `named` as the Fitted identity it is, once its length is checked. */
const fittedOf = <K extends FittedKind>(named: Identity<K>): Fitted<K> =>
	nominal<Identity<K>, Fitted<K>>()(named)

/** An identity of a FittedKind, refused at `loc` as IdentifierTooLong of `declaration` when it does not fit PostgreSQL's
 * maxIdentifierBytes. */
const fitted = <K extends FittedKind>(
	named: Identity<K>,
	declaration: string,
	loc: SourceLoc
): Fitted<K> => {
	const bytes = utf8Length(named.identifier)
	if (bytes > maxIdentifierBytes) {
		throw new Refusal(
			CompileError.make({
				_tag: "IdentifierTooLong",
				at: loc,
				declaration,
				identifier: named.identifier,
				bytes,
				limit: maxIdentifierBytes
			})
		)
	}
	return fittedOf(named)
}

/**
 * The client schema of level `level` in the installation of key `key` (identity.schema), `<key>_<level>`, declared at
 * `loc`: refused as IdentifierTooLong where the key and the level's conversion pass maxIdentifierBytes, so generate
 * refuses every name PostgreSQL would cut short. The one door every reader of a level's schema passes, a login's and a
 * role's stem among them.
 */
export const installedSchema = (
	key: InstallationKey,
	level: SchemaName,
	loc: SourceLoc
): Fitted<"schema"> =>
	fitted(
		identity.schema(key, level),
		`schema name ${JSON.stringify(level)} in installation ${key}`,
		loc
	)

/**
 * A level's schema across the rename to keyed names: its declared name, its schema before (`was`, the level's bare
 * conversion, the name an installation before installation keys installed it under) and its schema under the key
 * (`is`, installedSchema). What the crossing that renames an installed installation reads (deploy/diff/relocate.ts),
 * one entry for each level, in the order given.
 */
export interface InstalledLevel {
	readonly level: SchemaName
	readonly was: string
	readonly is: Fitted<"schema">
}

/** Each level of `levels` across the rename to keyed names in the installation of key `key` (InstalledLevel). */
export const installedLevels = (
	key: InstallationKey,
	levels: ReadonlyArray<{ readonly level: SchemaName; readonly loc: SourceLoc }>
): ReadonlyArray<InstalledLevel> =>
	levels.map(({ level, loc }) => ({
		level,
		was: conversionOf(level),
		is: installedSchema(key, level, loc)
	}))

/**
 * A login's PostgreSQL role, `<key>__<login>`: roles are cluster-wide, so the installation's key leads it, and a login's
 * name is one of its installation's names whatever level it is over (cli/installations.ts takes every login and role
 * of an installation as one namespace), so no level is part of it. Readable, so it may pass maxIdentifierBytes: its one
 * door is loginIdentity, which refuses one that does.
 */
const loginOf = (key: InstallationKey, name: DeclaredName): Identity<"login"> => {
	const segments = nameSegments(name)
	return mint(
		"login",
		[key, name],
		[key, ...segments],
		`login ${name} of installation ${key}`,
		readable(roleStemText(key, joined(segments)))
	)
}

/**
 * A role's PostgreSQL role, its theory role, `<key>__<role>`, as a login's (loginOf). Readable, so it may pass
 * maxIdentifierBytes: its one door is roleIdentity, which refuses one that does.
 */
const roleOf = (key: InstallationKey, name: DeclaredName): Identity<"role"> => {
	const segments = nameSegments(name)
	return mint(
		"role",
		[key, name],
		[key, ...segments],
		`role ${name} of installation ${key}`,
		readable(roleStemText(key, joined(segments)))
	)
}

/** A login's PostgreSQL role, its stem, in the installation of key `key` (roles are cluster-wide), by the name its
 * ownership declared (schema/own.ts ownLogin), or its refusal at `loc` (fitted): what login(...) records as its stem
 * (schema/stem.ts) and the installer creates (physical/ddl/roles.ts). */
export const loginIdentity = (
	key: InstallationKey,
	name: DeclaredName,
	loc: SourceLoc
): Fitted<"login"> => fitted(loginOf(key, name), `login name ${JSON.stringify(name)}`, loc)

/** A role's PostgreSQL role, its theory role and its stem, in the installation of key `key`, by the name its ownership
 * declared (schema/own.ts ownRole). */
export const roleIdentity = (
	key: InstallationKey,
	name: DeclaredName,
	loc: SourceLoc
): Fitted<"role"> => fitted(roleOf(key, name), `role name ${JSON.stringify(name)}`, loc)
