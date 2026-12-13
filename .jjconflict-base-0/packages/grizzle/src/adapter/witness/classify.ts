import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import * as Arr from "effect/Array"
import type { ReportedName, ReportedText, ServerError } from "#adapter/errors/failures.ts"
import {
	type DomainLaws,
	type KeyLaws,
	type RosterDomain,
	reportedOwner
} from "#adapter/witness/keylaw.ts"
import type {
	AboveJudgement,
	AboveLaw,
	AboveRefusedLaw,
	ConcurrentChange,
	HostJudgement,
	KeyDecoder,
	LawDetail,
	RecordedLaw,
	BrokenLaws,
	KeyWitness,
	RefusedLaw,
	RefusedLaws,
	Refuser,
	RefusingObject,
	Witness
} from "#compiler/plan/change.ts"
import type {
	DomainName,
	ConstraintName,
	ConstraintOwner,
	EntryName,
	LawId,
	NfcCheck,
	OutputText,
	RelationIdent,
	StoredRelationName
} from "#compiler/plan/common.ts"
import {
	defect,
	jsonText,
	namedAbove,
	namedLaw,
	readChangeDetail,
	readLawDetail,
	sqlstateClass,
	sqlstates,
	usesLaws
} from "#compiler/plan/runtime.ts"
import type { DescribedLaw, ServedParamDomain } from "#compiler/plan/serve.ts"

/**
 * The ErrorResponse fields a violation is classified by: the identity fields PostgreSQL reports and grizzle controls
 * (errors/failures.ts ServerError, whose message the classifier never reads), each unnamed or unsaid when the server
 * did not report it. `detail` is read only from a write statement's refusal.
 */
type ViolationFields = Pick<
	ServerError,
	"sqlstate" | "constraint" | "schema" | "table" | "column" | "dataType" | "detail"
>

/**
 * Classifying one integrity violation or write refusal PostgreSQL reported into the laws it broke, as an outcome names
 * them (types/changeset RefusedLaw: each law as the schema states it, its identity, and the installed object that
 * refused it, the reported constraint or domain, or the write statement that raised it), and its witness, or a
 * concurrent change.
 *
 * The witness of `invariant-rejected` is built only from fields grizzle controls, for a statement or a COMMIT that
 * PostgreSQL refused, in the cases decided here:
 *
 * - SQLSTATE 23000 raised by a write statement's refusal (write/refusal.ts): the law's identifier as the constraint
 *   name and the DETAIL `k[...]`, the refused fact's relation with its values at the law's key fields, each the text of
 *   its column's result codec. The constraint must be a law of this installation; each key text converts through its
 *   column's codec, so the `key` witness carries the key values as the host types them.
 * - SQLSTATE 40Z01 raised by a write statement that met a concurrent change, a borrow statement's guard among them
 *   (write/borrow/statement.ts buildGuard): the DETAIL `a[...]` names the TransientFailure reason and the relation, and
 *   the outcome is that TransientFailure where the relation is one the reason names: a put's conflict
 *   (PutTargetConflict) one of the stored relations the role writes, a moved lookup (LookupMoved) one its writes'
 *   guards read held, which it need not write (ReportedNames).
 * - SQLSTATE 42Z01 raised by a query entry's precheck (write/entry/precheck.ts): the entry's name as the constraint name.
 *   The outcome is `outside-world` for that entry, which carries no value, where it is an entry the role writes
 *   through (ReportedNames); any other name is no outcome.
 * - SQLSTATE 23514 on one of the installation's roster domains, the data type PostgreSQL reports: a roster's code
 *   domain admits exactly its live handles' codes, its bits domain exactly the sets of them, and grizzle's codec
 *   writes only live handles, so no statement grizzle sends can raise it. It is grizzle's own defect, never a law
 *   outcome: the domains are the codes' range proof and discharge no law, and a law over closed relations is a table
 *   CHECK named by its law on its table, which the next case reads.
 * - SQLSTATE 23502, a column's NOT NULL: grizzle writes no NULL, and every generated field's term has a value at every
 *   row, its typing proving every node of it holds one, so no statement grizzle sends can raise it. It is grizzle's
 *   own defect, never a law outcome.
 * - Any other class 23 SQLSTATE on a native constraint (23505 a key or a partial UNIQUE index, 23503 a foreign key,
 *   23514 a table CHECK, a declared domain or a text refinement domain, 23P01 a range key) reports the laws its
 *   constraint name maps to under the owner PostgreSQL reports it on, the table, or the data type of a domain
 *   constraint, through the key-law map (keylaw.ts). The map holds native objects only, each under its table or
 *   domain, so a native violation is read under its owner alone. PostgreSQL
 *   states the violating key of a native violation only in its message and DETAIL prose, which for a CHECK holds the
 *   whole failing row with each value cut at 64 bytes, and the classifier reads neither: the witness is the host's
 *   (WrittenAt judge, runtime/write/witness.ts hostJudgement), the key of a fact the ChangeSet states for the failing
 *   statement that breaks what refused it, the table constraint or the domain's columns among the statement's tables,
 *   or `unreported` where it names none (hostJudgement). A table CHECK's refusal of a stated fact names `every` law
 *   of that table's CHECKs the fact, as its write fills it, breaks, in the schema's canonical order, whichever
 *   PostgreSQL tried first;
 *   where no stated fact breaks it, or the host leaves one of those CHECKs unjudged, the outcome names the CHECK
 *   PostgreSQL reported, `first`, since PostgreSQL tries a table's CHECKs in the order of their names. A table's CHECKs
 *   are the Db's own levels': a CHECK a level above installs there is neither judged nor counted. A domain's
 *   refusal of a stated fact names `every` law of the fact's columns it types whose values it refuses, a pattern's
 *   naming its relation and field, where the host judges each of those columns. A constraint of a level above the Db's
 *   own, which the map reads only where the Db's own tables name none, is refused `above`: its one law, as that level
 *   names it, and, where it is a row check over the relation of the table it stands on, what the host finds of its own
 *   CHECKs on the rows the ChangeSet states for the statement there (runtime/write/witness.ts aboveJudgement), with that
 *   finding's witness; of any other, a foreign key or a rule's trigger at COMMIT, nothing of its own laws.
 *   The outcome names exactly the laws the violation breaks wherever what grizzle controls decides them, and `some` of
 *   the laws the violated object discharges where it cannot decide among several:
 *   - one law, for an object that discharges one: a key, a table CHECK, a declared domain, or a pattern's domain
 *     that types one column of the tables the failing statement writes;
 *   - a domain several columns share (a text domain types every field of its pattern, each its own law, and domains
 *     of one definition share one): the laws of the columns it types in the tables the failing statement writes, which
 *     are the only values that statement coerced to it, or every law of the domain where it writes none of them (a
 *     statement into a carrier, which casts a value elsewhere, and a read's parameter), the laws of every declared
 *     domain of its definition, `some` of them where they are several and the host judges no stated fact whole;
 *   - `some` of the laws merged into one object, a family's axis foreign key carrying several containments: which pair
 *     of its columns failed is in PostgreSQL's DETAIL alone, which the classifier never reads.
 *
 * Every DETAIL read here is grizzle's own text, raised by grizzle's own statement, but it is the
 * database's answer: one the installation's encoding does not read is never a guess at a law or a reason, it is the
 * operational failure below.
 *
 * Everything else is not a law outcome, and the classifier answers `undefined` for the caller to map onto an
 * operational failure (an ExecutionFailure carrying the server's report): a SQLSTATE outside class 23, a violation
 * without a constraint name, a constraint no law of this installation names under the reported owner, a violation
 * reported in another schema than the installation's, a 23000 whose constraint is not a law the DETAIL's encoding
 * admits, and a DETAIL this installation's encoding does not read: none where one is raised, or one naming a relation,
 * field, law or reason that is not the installation's. Among the SQLSTATEs outside class 23 is the 21Z01 a read-back
 * statement raises when an attachment breaks the delivered type its evidence proved (write/refusal.ts): the database's
 * answer contradicting a proof, before COMMIT, so the write commits nothing and fails with the server's report, as a
 * read fails with it (wire/batch.ts asReadFailure). A deadlock PostgreSQL raises itself (40P01) is decided before this
 * classifier is consulted (packages/grizzle/src/adapter/outcomes/index.ts deadlockRefusal), and so is a 23505 or 23P01
 * an insert's INSERT raises at an object its statement gates it on, an unseen occupant
 * (packages/grizzle/src/adapter/outcomes unseenOccupantRefusal).
 *
 * The classifier is the hook the transaction outcome mapping consumes (packages/grizzle/src/adapter/outcomes classifyServerError, whose
 * context every write entry fills from the layer's witness, packages/grizzle/src/adapter/apply/entry.ts): its answers are exactly that
 * mapping's `rejected` and `aborted` cases (ViolationClassifier), and `undefined` is its ExecutionFailure.
 *
 * A violation's meaning as a law outcome, a fact outside a query entry, a concurrent change a write statement met, or
 * grizzle's defect (GrizzleBreak).
 */
export type Violation =
	| {
			readonly kind: "rejected"
			readonly refused: BrokenLaws
			readonly witness: Witness
	  }
	| { readonly kind: "outside"; readonly relation: EntryName }
	| { readonly kind: "aborted"; readonly reason: ConcurrentChange }
	| { readonly kind: "defect"; readonly broken: GrizzleBreak }
	| ({ readonly kind: "param" } & ServedParamDomain)
	| { readonly kind: "textNotNfc"; readonly at: NfcCheck }

/**
 * What a violation that only a defect of grizzle's raises broke: a roster domain's CHECK, by the domain and its roster,
 * which refuses a value grizzle wrote, since grizzle writes only live handles; or a column's NOT NULL (23502), by the
 * table and column the server reports, each unnamed where it reports none, since grizzle writes no NULL and every
 * generated field's term has a value at every row, its typing proving every node of it holds one.
 */
export type GrizzleBreak =
	| { readonly kind: "roster"; readonly domain: DomainName; readonly roster: RosterDomain }
	| {
			readonly kind: "notNull"
			readonly table: ReportedName<string>
			readonly column: ReportedName<string>
	  }

/**
 * What the failing statement wrote: the stored relations it writes or casts its facts into, by declared name (none for
 * a COMMIT, a read-back or a statement that states no fact), and the host's judgement of a native refusal there, over
 * the facts the ChangeSet states for it (runtime/write/witness.ts hostJudgement): the witness of the first that breaks
 * the refuser, or unreported where none does, and which laws the refusal names.
 */
export interface WrittenAt {
	readonly relations: ReadonlyArray<StoredRelationName>
	readonly judge: (refuser: Refuser) => HostJudgement
	/**
	 * The host's judgement of its own CHECKs on the table `owner` over the facts the ChangeSet states for the failing
	 * statement, which a CHECK of a level above refused there (runtime/write/witness.ts aboveJudgement).
	 */
	readonly above: (owner: RelationIdent) => AboveJudgement
}

/** The hook: a violation's law outcome, or undefined when it is not one, raised by a statement that wrote `written`. */
export type ViolationClassifier = (
	failure: ViolationFields,
	written: WrittenAt
) => Violation | undefined

/** A roster's live codes as its domains admit them, each with its handle, and its holes: `0 "a", 2 "c"; holes 1`. */
const liveCodesText = (roster: RosterDomain): string => {
	const live: Array<string> = []
	const holes: Array<string> = []
	for (const [code, name] of roster.codec.names.entries()) {
		if (name === "") {
			holes.push(String(code))
		} else {
			live.push(`${code} ${jsonText(name)}`)
		}
	}
	return holes.length === 0
		? Arr.join(live, ", ")
		: `${Arr.join(live, ", ")}; holes ${Arr.join(holes, ", ")}`
}

/**
 * What breaks when a violation only grizzle's defect raises is raised at `at`, a statement of grizzle's or its COMMIT
 * (GrizzleBreak): a roster domain, its roster and the codes it admits, which are every code grizzle's codec writes; or a
 * column's NOT NULL. A defect of grizzle's, which the write's flight dies of (adapter/apply/run.ts).
 */
export const grizzleBreakText = (broken: GrizzleBreak, at: string): string => {
	switch (broken.kind) {
		case "roster": {
			const { carrier, codec } = broken.roster
			const admits =
				carrier === "code"
					? `a live handle's code (${liveCodesText(broken.roster)})`
					: `a set of live handles' bits, bit(${codec.width}) with a 0 at every hole and every padding bit past code ${codec.size - 1} (${liveCodesText(broken.roster)})`
			return `grizzle writes only live handles, and ${carrier === "code" ? "the code" : "the bits"} domain ${broken.domain} of roster ${codec.roster} admits ${admits}, yet ${at} raised 23514 on it`
		}
		case "notNull":
			return `grizzle writes no NULL and every generated field's term has a value at every row, yet ${at} raised 23502 on column ${reportedText(broken.column)} of table ${reportedText(broken.table)}`
	}
}

/** A name a violation reports, as a sentence states it: the name, or that the server reported none. */
const reportedText = (name: ReportedName<string>): string =>
	name._tag === "Named" ? name.name : "(none reported)"

/** The write statement that raised a law it refused under its identity (write/refusal.ts). */
const byStatement: RefusingObject = Object.freeze({ kind: "statement" })

/**
 * The rejection of `law` by a write statement's refusal, from its DETAIL; undefined when the DETAIL names a relation,
 * field or key value that is not this installation's.
 */
const refusalRejection = (
	law: DescribedLaw,
	refusal: Extract<LawDetail, { readonly kind: "law" }>,
	decoder: KeyDecoder
): Violation | undefined => {
	const witness = decoder.fromRefusal(refusal.relation, refusal.key)
	return witness === undefined
		? undefined
		: {
				kind: "rejected",
				refused: {
					kind: "every",
					laws: [{ law: namedLaw(law.described), id: law.law, by: byStatement }]
				},
				witness
			}
}

/** An update's fact at a key its relation holds no row at, raised by its held check (write/put/statement.ts
 * buildHeldCheck) under its relation's name with a law refusal's DETAIL at the fact's key: `missing`, that key its
 * witness; undefined for a DETAIL that is no such refusal's. */
const missingKey = (detail: string, decoder: KeyDecoder): Violation | undefined => {
	const read = readLawDetail(detail)
	const witness = read.kind === "law" ? decoder.fromRefusal(read.relation, read.key) : undefined
	return witness === undefined
		? undefined
		: { kind: "rejected", refused: { kind: "missing" }, witness }
}

/**
 * A concurrent change a write statement raised: its reason, at a relation `names` holds for it, a put's conflict at a
 * stored relation the role writes and a moved lookup at one its guards read held (ReportedNames); undefined for a
 * DETAIL that names no reason a write statement raises, or a relation no write of the role raises it at, or none.
 */
const concurrentChange = (
	detail: ReportedText,
	names: Pick<ReportedNames, "stored" | "guarded">
): Violation | undefined => {
	const read = detail._tag === "Said" ? readChangeDetail(detail.text) : undefined
	if (read === undefined) {
		return undefined
	}
	const raisedAt = read.reason === "LookupMoved" ? names.guarded : names.stored
	return raisedAt.has(read.relation)
		? { kind: "aborted", reason: { _tag: read.reason, relation: read.relation } }
		: undefined
}

/** The installed object a native violation reports, `constraint` under `owner`, as an outcome names it. */
const nativeObject = (constraint: ConstraintName, owner: ConstraintOwner): RefusingObject =>
	owner.kind === "table"
		? { kind: "constraint", table: owner.name, name: constraint }
		: { kind: "domain", domain: owner.name, name: constraint }

/** The domain's own laws (DomainLaws `domain`). */
type OwnDomainLaws = Extract<DomainLaws, { readonly kind: "domain" }>

/** The columns of the tables `written` a domain types. */
const coercedUses = (native: OwnDomainLaws, written: ReadonlySet<RelationIdent>) =>
	Arr.filter(native.uses, (use) => written.has(use.table))

/** The laws a table object's violation can name, each refused by `by`, the object that reported it: every law it discharges. */
const objectLaws = (
	laws: Arr.NonEmptyReadonlyArray<DescribedLaw>,
	by: RefusingObject
): Arr.NonEmptyReadonlyArray<RefusedLaw> =>
	Arr.map(laws, (l): RefusedLaw => ({ law: namedLaw(l.described), id: l.law, by }))

/**
 * The laws a domain's violation can name (see the header), each refused by `by`, the domain that reported it: of the
 * columns it types in the tables `written`, when it types any there, and every law of the domain otherwise (a COMMIT,
 * a read, or a value it casts elsewhere), each law once.
 */
const domainLaws = (
	native: OwnDomainLaws,
	written: ReadonlySet<RelationIdent>,
	by: RefusingObject
): Arr.NonEmptyReadonlyArray<RefusedLaw> => {
	const coerced = coercedUses(native, written)
	return objectLaws(Arr.isReadonlyArrayNonEmpty(coerced) ? usesLaws(coerced) : native.laws, by)
}

/** A refusal's laws in canonical order: by their identities, each a law's identity name, in code point order. */
const byIdentity = <L extends { readonly id: string }>(
	laws: Arr.NonEmptyReadonlyArray<L>
): Arr.NonEmptyReadonlyArray<L> => Arr.sort(laws, (a: L, b: L) => compareCodePoints(a.id, b.id))

/**
 * A refusal in the one order every refusal leaves the database in (Bjorn's canonical-order ruling): each of its lists,
 * its own laws and a level above's, by its laws' identities in code point order, pg_c_utf8's, the collation the
 * canonical result order sorts text by, whatever order PostgreSQL reported or the host judged them in. The two
 * constructors of a refusal a caller meets read it, a write's (errors/execution.ts InvariantRejected) and a read's
 * refusal by a domain (domainRefusal), so every reporter, the runtime's outcome, the command line's and an explain's,
 * names the laws alike.
 */
export const canonicalRefusal = (refused: BrokenLaws): BrokenLaws => {
	switch (refused.kind) {
		case "missing":
			return refused
		case "every":
		case "first":
			return { kind: refused.kind, laws: byIdentity(refused.laws) }
		case "some": {
			const [first, second, ...more] = byIdentity(refused.laws)
			if (second === undefined) {
				defect("a `some` refusal of one law")
			}
			return { kind: "some", laws: [first, second, ...more] }
		}
		case "above":
			return refused.own === "every"
				? {
						kind: "above",
						own: "every",
						above: byIdentity(refused.above),
						laws: byIdentity(refused.laws),
						witness: refused.witness
					}
				: { kind: "above", own: refused.own, above: byIdentity(refused.above) }
	}
}

/**
 * The laws an object's refusal names where nothing grizzle holds decides among them: its one law, decided, or `some`
 * of its several, at least one of which the row broke.
 */
const objectRefused = (laws: Arr.NonEmptyReadonlyArray<RefusedLaw>): BrokenLaws => {
	const [first, ...rest] = laws
	const [second, ...more] = rest
	return second === undefined
		? { kind: "every", laws: [first] }
		: { kind: "some", laws: [first, second, ...more] }
}

/**
 * The laws a native refusal names, as the host judged it (runtime/write/witness.ts RefusedLaws): every law of its
 * table's CHECKs or of its domain's columns the stated row breaks; some of its domain's laws on the row's table, where
 * the host leaves one of the row's columns unjudged; the CHECK PostgreSQL reported first, `broken`, where no stated row
 * breaks it or the host leaves one of its table's CHECKs unjudged; and for any other refusal the laws its one object
 * discharges that the statement can break, `broken`, decided where it is one.
 */
const refusedBy = (
	laws: RefusedLaws,
	broken: Arr.NonEmptyReadonlyArray<RefusedLaw>
): BrokenLaws => {
	switch (laws.kind) {
		case "every":
		case "some":
			return laws
		case "first":
			return { kind: "first", laws: broken }
		case "object":
			return objectRefused(broken)
	}
}

/** The law of a level above PostgreSQL named, refused by the object `by` that reported it. */
const aboveRefused = (
	law: DescribedLaw<LawId, AboveLaw<RecordedLaw>>,
	by: RefusingObject
): AboveRefusedLaw => ({
	law: namedAbove(law.described),
	id: law.law,
	by
})

/** Nothing said of the Db's own laws or of the row refused: a refusal by a level above's object other than a CHECK. */
const aboveUnjudged: AboveJudgement = Object.freeze({
	own: Object.freeze({ own: "unjudged" }),
	witness: Object.freeze({ kind: "unreported" })
})

const unreported: Witness = Object.freeze({ kind: "unreported" })

/**
 * A refusal by an object of a level above PostgreSQL named, naming every law of theirs it serves (`above`), beside what
 * the host finds of its own CHECKs there (`own`): every law of theirs the first stated row breaking one breaks,
 * witnessed by that row, or none, or nothing said; its witness the row the object above refused, where the host finds
 * it (AboveJudgement `witness`).
 */
const aboveRejection = (
	above: Arr.NonEmptyReadonlyArray<AboveRefusedLaw>,
	judged: AboveJudgement
): Violation => {
	const own = judged.own
	switch (own.own) {
		case "every":
			return {
				kind: "rejected",
				refused: { kind: "above", own: "every", above, laws: own.laws, witness: own.witness },
				witness: judged.witness
			}
		case "none":
		case "unjudged":
			return {
				kind: "rejected",
				refused: { kind: "above", own: own.own, above },
				witness: judged.witness
			}
	}
}

/**
 * What a violation names the installation's relations by, as the server reports them: its stored relations, by declared
 * name, which a put's conflict names (PutTargetConflict); the relations its writes' guards read held, which a moved
 * lookup names (LookupMoved), a stored derived relation or one the role only reads among them (served/forms.ts
 * ServedRefusals `guarded`); and the query entries the role writes through, each by its name, which a precheck's
 * refusal reports as its constraint, so a name the role writes through no entry is no outcome.
 */
export interface ReportedNames {
	readonly stored: ReadonlySet<string>
	readonly guarded: ReadonlySet<string>
	readonly entries: ReadonlyMap<string, EntryName>
	/** The pattern domains the role's parameters are cast to, by identifier, each with the parameter it checks. */
	readonly params: ReadonlyMap<string, ServedParamDomain>
}

/**
 * A 23514 on a domain of the installation, before any law of it is read: a roster's domain, grizzle's defect, or a
 * parameter's pattern domain of `params`, the parameter and its pattern; none for any other domain, whose laws decide.
 */
const castRefusal = (
	laws: KeyLaws,
	params: ReadonlyMap<string, ServedParamDomain>,
	domain: DomainName
): Extract<Violation, { readonly kind: "defect" | "param" }> | undefined => {
	const roster = laws.rosterDomainOf(domain)
	if (roster !== undefined) {
		return { kind: "defect", broken: { kind: "roster", domain, roster } }
	}
	const param = params.get(domain)
	return param === undefined ? undefined : { kind: "param", ...param }
}

/**
 * A refusal by a domain of the installation as a read meets it, never judged against a stated row: a roster's domain,
 * grizzle's defect; a parameter's pattern domain's, the parameter and its pattern; or a domain's or a pattern's
 * domain's, every law it discharges, each refused by the domain, `every` where it discharges one and `some` where
 * several; or a level above's domain's, its laws as that level names them.
 */
export type DomainRefusal =
	| Extract<Violation, { readonly kind: "defect" | "param" }>
	| { readonly kind: "laws"; readonly refused: BrokenLaws }

/**
 * The refusal of a 23514 PostgreSQL reports on a domain of the installation in the schemas `laws` names (DomainRefusal);
 * none for any other failure.
 */
export const domainRefusal =
	(laws: KeyLaws, params: ReadonlyMap<string, ServedParamDomain>) =>
	(failure: ViolationFields): DomainRefusal | undefined => {
		if (failure.sqlstate !== sqlstates.checkViolation) {
			return undefined
		}
		const owner = reportedOwner(failure, laws.schemas)
		if (owner?.kind !== "domain") {
			return undefined
		}
		const cast = castRefusal(laws, params, owner.name)
		if (cast !== undefined) {
			return cast
		}
		if (failure.constraint._tag === "Unnamed") {
			return undefined
		}
		const constraint = failure.constraint.name
		const native = laws.domainLaws(constraint, owner.name)
		if (native === undefined) {
			return undefined
		}
		const by = nativeObject(constraint, owner)
		switch (native.kind) {
			case "domain":
				return {
					kind: "laws",
					refused: canonicalRefusal(objectRefused(domainLaws(native, new Set(), by)))
				}
			case "above":
				return {
					kind: "laws",
					refused: canonicalRefusal({
						kind: "above",
						own: "unjudged",
						above: Arr.map(native.laws, (law) => aboveRefused(law, by))
					})
				}
		}
	}

/** The key a witness query's DETAIL names, a law refusal's (write/refusal.ts lawKeyDetail), as `decoder` reads it. */
export const detailKey =
	(decoder: KeyDecoder) =>
	(detail: OutputText): KeyWitness | undefined => {
		const read = readLawDetail(detail)
		return read.kind === "law" ? decoder.fromRefusal(read.relation, read.key) : undefined
	}

/** The classifier of one installation's violations (see the header), whose relations it names are `names`. */
export const violationClassifier =
	(laws: KeyLaws, decoder: KeyDecoder, names: ReportedNames): ViolationClassifier =>
	(failure, written) => {
		if (failure.sqlstate === sqlstates.grizzleConcurrentChange) {
			return concurrentChange(failure.detail, names)
		}
		if (failure.sqlstate === sqlstates.grizzleMissingKey) {
			return failure.detail._tag === "Unsaid" ? undefined : missingKey(failure.detail.text, decoder)
		}
		if (failure.sqlstate === sqlstates.grizzleOutsideWorld) {
			const entry =
				failure.constraint._tag === "Named" ? names.entries.get(failure.constraint.name) : undefined
			return entry === undefined ? undefined : { kind: "outside", relation: entry }
		}
		if (sqlstateClass(failure.sqlstate) !== sqlstateClass(sqlstates.integrityConstraintViolation)) {
			return undefined
		}
		if (failure.sqlstate === sqlstates.notNullViolation) {
			return {
				kind: "defect",
				broken: { kind: "notNull", table: failure.table, column: failure.column }
			}
		}
		/**
		 * The reported table or data type names an object of the installation only when the reported schema is the
		 * installation's.
		 */
		const owner = reportedOwner(failure, laws.schemas)
		if (failure.sqlstate === sqlstates.checkViolation && owner?.kind === "domain") {
			const cast = castRefusal(laws, names.params, owner.name)
			if (cast !== undefined) {
				return cast
			}
		}
		if (failure.constraint._tag === "Unnamed") {
			return undefined
		}
		const constraint = failure.constraint.name
		if (failure.schema._tag === "Named" && !laws.schemas.has(failure.schema.name)) {
			return undefined
		}
		if (failure.sqlstate === sqlstates.integrityConstraintViolation) {
			const law = laws.raised.get(constraint)
			const detail = failure.detail
			if (law === undefined || detail._tag === "Unsaid") {
				return undefined
			}
			/** A write statement's refusal, by its DETAIL's tag: no other DETAIL is grizzle's. */
			const refusal = readLawDetail(detail.text)
			return refusal.kind === "law" ? refusalRejection(law, refusal, decoder) : undefined
		}
		if (owner === undefined) {
			return undefined
		}
		if (failure.sqlstate === sqlstates.checkViolation && owner.kind === "table") {
			const nfc = laws.nfcCheck(constraint, owner.name)
			if (nfc !== undefined) {
				return { kind: "textNotNfc", at: nfc }
			}
		}
		const by = nativeObject(constraint, owner)
		const tables = new Set(Arr.map(written.relations, (relation) => laws.tableOf(relation)))
		if (owner.kind === "domain") {
			const native = laws.domainLaws(constraint, owner.name)
			if (native === undefined) {
				return undefined
			}
			switch (native.kind) {
				case "above":
					return aboveRejection(
						Arr.map(native.laws, (law) => aboveRefused(law, by)),
						aboveUnjudged
					)
				case "domain": {
					const judged = written.judge({
						kind: "domain",
						domain: owner.name,
						name: constraint,
						uses: coercedUses(native, tables)
					})
					return {
						kind: "rejected",
						refused: refusedBy(judged.laws, domainLaws(native, tables, by)),
						witness: judged.witness
					}
				}
			}
		}
		const native = laws.tableLaws(constraint, owner.name)
		if (native === undefined) {
			return undefined
		}
		switch (native.kind) {
			case "aboveCheck":
				return aboveRejection(
					Arr.map(native.laws, (law) => aboveRefused(law, by)),
					written.above(native.table)
				)
			case "above":
				return aboveRejection(
					Arr.map(native.laws, (law) => aboveRefused(law, by)),
					aboveUnjudged
				)
			case "check":
			case "unique": {
				const discharged = objectLaws(native.laws, by)
				const judged = written.judge(
					native.kind === "check"
						? { kind: "check", owner: owner.name, name: constraint }
						: { kind: "unique", owner: owner.name, name: constraint }
				)
				return {
					kind: "rejected",
					refused: refusedBy(judged.laws, discharged),
					witness: judged.witness
				}
			}
			case "foreignKey":
			case "seal":
			case "trigger":
				return {
					kind: "rejected",
					refused: objectRefused(objectLaws(native.laws, by)),
					witness: unreported
				}
		}
	}
