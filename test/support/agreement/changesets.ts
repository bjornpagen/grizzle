import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { keyOf, type Reached } from "@bjornpagen/testing/features"
import { element, type Gen, steeredAtList } from "@bjornpagen/testing/gen"
import type { Source } from "@bjornpagen/testing/source"
import { keep, type Swarm, swarm, swarmChoice } from "@bjornpagen/testing/swarm"
import { Array as Arr, Effect, Option, Record as Rec, Result, String as Str } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { readParams } from "#adapter/reader/params.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { CompileError, type CompileReason, compileReasonText } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import { unkeyedAggregateRefusals } from "#compiler/core/refusals.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { isSequence } from "#compiler/ir/family.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { Bit, Money, int8 } from "#compiler/public/fields.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { CompilePatterns } from "#compiler/scalar/regex/patterns.ts"
import { carrierSql } from "#compiler/scalar/registry.ts"
import { insertableNamesOf } from "#compiler/schema/world.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	changeSetDesc,
	changeSetOver,
	type MemberInput,
	parseChangeSet
} from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import { isCarried } from "#compiler/write/insert/statement.ts"
import { type CompiledWrite, compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import {
	Bin,
	Book,
	Budget,
	Cart,
	Chip,
	Clerk,
	Entry,
	Flag,
	Item,
	Kind,
	Ledger,
	Line,
	Node,
	Order,
	Other,
	Pair,
	Pool,
	Reader,
	Reports,
	Tag,
	Task,
	TaskCount,
	Ticket,
	toCents,
	Twin,
	Work,
	Writer
} from "#test/support/agreement/changeset-schema.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { messageOf } from "#test/support/message.ts"
import { refinedMember } from "#test/support/oracle/refinement.ts"
import { checking } from "#test/support/policy.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import {
	batchOwned,
	caseOwned,
	type Entry as ProgramEntry,
	type Program
} from "#test/support/types/batch/batch.ts"
import { upTo } from "#test/support/up-to.ts"

/**
 * The ChangeSet population: ChangeSets drawn over Work (./changeset-schema.ts), each read twice, as TypeScript source
 * for one program the type tier checks and through the engine's JavaScript view (the ChangeSet facade, compileWrite over
 * reality and over the applying role, and bindWrite over the facts), which builds, compiles and binds it as a change
 * member's once does. The engine is the oracle:
 *
 * - a ChangeSet, its workload as a member of the applying role's (workload(role, { m })) and its call through that
 *   member's handle (`once({ params, facts })`), typechecks exactly when the engine builds, compiles and binds it: a
 *   refused case stands under a directive, at its ChangeSet's, its workload's or its call's line, which the type-test
 *   batch disarms;
 * - the Refusal a refused case's directive names is the engine's reason (claimOf);
 * - an admitted ChangeSet's parameters, writes, read-backs and schema are the engine's, and so are the rows of each
 *   relation it writes, the fields its caller writes (Addition) and those its addition holds (AdditionIn); its
 *   call's error, success and service channels are a write's CallErrors over its role's base's laws, Work's
 *   (ShapeFailure<"write", LawNameOf<typeof Work>>), the WriteOutcome of its read-backs and the stored relations it writes
 *   (StoredWritesOf), and none, each asserted exactly.
 *
 * The engine is judged too where a stratum puts an owner and inserts it with its members nested (ownerPairings): at
 * one key the two are two rows at that key, which it refuses on the key before any SQL (README Families).
 *
 * A case is a valid ChangeSet by construction with at most one planted fault, so the one line the case is written on
 * raises at most the one diagnostic its directive names: a read-back name repeated by read, union or sequence over
 * rows of another type (otherRows), a
 * closed or derived relation written, a read-back of a derived relation's delta, a described member's head that is no
 * fact of its relation or writes an exact value into a plain field, a member fact with a field its relation lacks,
 * missing a field or holding a value outside one, two facts an addition, a deletion or a put lists
 * sharing a key with literal payloads that differ, a family's member fact that is no fact of its relation as the
 * nesting takes it (a root field below a tree's root, a field its relation lacks or a drawn one in a nested member, a
 * nested member missing a field, a counted member nested, an accumulated field or a count in a put, a generated field
 * in an insert), a family write the engine cannot plan (a sequence's member written
 * alone or by its row, a tree's row put, a counted member that owns a sequence put or deleted), a fold over a delta
 * reading no key, ChangeSets over schemas that are
 * no levels of one another, a role that does not write the relation (or a member its insert nests), a parameter left
 * unbound, an argument naming no parameter, ChangeSet.bind given a value that is no record. The floor's witnesses
 * (changeSetWitnesses), the same in every run, each aimed at a requirement, reach every fault and every construct.
 *
 * A built ChangeSet may write its inserts as one insertAll (callsOf): each insert of a relation no insert before it in
 * the call writes, under its relation's name, an appended owner and its members two keys. The engine reads the same
 * call, so every fault an insert's member carries, planted at an insertAll key, is refused there by the engine and by
 * the types alike.
 *
 * One equivalence, brands being type-only: a domain's value written as its bare base value (`cents: 5n`), which the
 * engine checks by value and admits, the types refuse for its missing brand, as the head no fact of its relation.
 *
 * The engine plans a ChangeSet by its strata, which the types hold too (types/changeset Stratum): an append to an
 * immutable owner's family in a stratum that inserts no such owner, which the engine refuses where it compiles, so the
 * types refuse at the application that compiles it; and a family's members written in more than one stratum, refused at
 * the call that makes the second such stratum.
 */

type RelName = "Task" | "Budget" | "Ticket" | "Pair" | "Ledger" | "Tag"
const relNames: Arr.NonEmptyReadonlyArray<RelName> = [
	"Task",
	"Budget",
	"Ticket",
	"Pair",
	"Ledger",
	"Tag"
]
const relations = { Task, Budget, Ticket, Pair, Ledger, Tag } as const

/** A value a case writes: its source and the value the engine's reading builds. */
interface Lit {
	readonly text: string
	readonly value: unknown
}

/**
 * The nth uuid as the tests' Id, its key's mint's (test/support/ids.ts toId): a domain's value is wider than one
 * literal (types/fields/field.ts domain), so no Id value claims a key the types read; a key the types judge is a
 * bigint's.
 */
const uuidLit = (n: number): Lit => {
	const text = `00000000-0000-4000-8000-${Str.padStart(12, "0")(String(n))}`
	return { text: `toId(${jsonText(text)})`, value: text }
}

/**
 * A value outside a field, by its shape: a value of another type, a text outside its roster, a text with fewer than four
 * hyphens at a uuid field, a plain `string`, or a text of another pattern.
 */
interface Outside {
	readonly shape: OutsideShape
	readonly lit: Lit
}

/** A field of a written relation: its name, its key, values of its type and ones outside it. */
interface FieldInfo {
	readonly name: string
	readonly key: boolean
	readonly values: Arr.NonEmptyReadonlyArray<Lit>
	readonly outside: Arr.NonEmptyReadonlyArray<Outside>
}

const uuids: Arr.NonEmptyReadonlyArray<Lit> = [uuidLit(1), uuidLit(2)]

/**
 * A bigint no single literal types: a call of `bigintOf`, which the program declares returning bigint, so its type is
 * the field's whole host type, while the engine reads 3n, a key no other drawn value holds.
 */
const wideBigint: Lit = { text: "bigintOf(3)", value: 3n }
const cents: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: "toCents(5n)", value: toCents(5n) },
	{ text: "toCents(0n)", value: toCents(0n) }
]
const plainNumber: Lit = { text: "1", value: 1 }
const kinds: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: '"Automatic"', value: "Automatic" },
	{ text: '"Manual"', value: "Manual" }
]
/** Pair's b, two literal numbers: a payload the key law reads, which two facts at one key differ at. */
const pairBs: readonly [Lit, Lit] = [
	{ text: "1", value: 1 },
	{ text: "2", value: 2 }
]
const bigints: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: "1n", value: 1n },
	{ text: "2n", value: 2n }
]
const textsOf = (texts: Arr.NonEmptyReadonlyArray<string>): Arr.NonEmptyReadonlyArray<Lit> =>
	Arr.map(texts, (t) => ({ text: jsonText(t), value: t }))
const answers = textsOf(["yes", "no"])
const grades = textsOf(["pass", "fail"])

/**
 * The program's `declare const plain: string`: a value whose type is every text, so the engine judges the inhabitant
 * of that type outside every narrower field, which the types refuse with it.
 */
const plainString: Lit = { text: "plain", value: "plain" }
const anotherType = (lit: Lit): Outside => ({ shape: "a value of another type", lit })
const plainOutside: Outside = { shape: "a plain string", lit: plainString }
const uuidOutside: Arr.NonEmptyReadonlyArray<Outside> = [
	anotherType(plainNumber),
	{ shape: "a uuid given a short text", lit: { text: '"0193d8f2"', value: "0193d8f2" } },
	plainOutside
]
const kindOutside: Arr.NonEmptyReadonlyArray<Outside> = [
	{ shape: "a text outside its roster", lit: { text: '"Paused"', value: "Paused" } },
	plainOutside
]
const otherPattern = (lit: Lit): Arr.NonEmptyReadonlyArray<Outside> => [
	{ shape: "another pattern's text", lit },
	plainOutside
]

const fieldsOf: { readonly [R in RelName]: Arr.NonEmptyReadonlyArray<FieldInfo> } = {
	Task: [
		{ name: "id", key: true, values: uuids, outside: uuidOutside },
		{ name: "account", key: false, values: uuids, outside: uuidOutside },
		{ name: "kind", key: false, values: kinds, outside: kindOutside }
	],
	Budget: [
		{ name: "task", key: true, values: uuids, outside: uuidOutside },
		{
			name: "cents",
			key: false,
			values: cents,
			outside: [anotherType(plainNumber)]
		}
	],
	Ticket: [
		{ name: "id", key: true, values: bigints, outside: [anotherType(plainNumber)] },
		{ name: "account", key: false, values: uuids, outside: uuidOutside },
		{
			name: "amount",
			key: false,
			values: cents,
			outside: [anotherType(plainNumber)]
		}
	],
	Pair: [
		{ name: "a", key: true, values: bigints, outside: [anotherType(plainNumber)] },
		{
			name: "b",
			key: false,
			values: pairBs,
			outside: [anotherType({ text: "1n", value: 1n })]
		},
		{ name: "note", key: false, values: uuids, outside: uuidOutside }
	],
	Ledger: [
		{ name: "id", key: true, values: bigints, outside: [anotherType(plainNumber)] },
		{
			name: "balance",
			key: false,
			values: [{ text: "5n", value: 5n }],
			outside: [anotherType(plainNumber)]
		},
		{
			name: "fee",
			key: false,
			values: [{ text: "Money.of(5n)", value: Money.of(5n) }],
			outside: [anotherType({ text: "5n", value: 5n })]
		}
	],
	Tag: [
		{ name: "id", key: true, values: uuids, outside: uuidOutside },
		{ name: "kind", key: false, values: kinds, outside: kindOutside },
		{
			name: "flags",
			key: false,
			values: [
				{ text: 'Bit.of(Flag, ["on"])', value: Bit.of(Flag, ["on"]) },
				{ text: "Bit.of(Flag, [])", value: Bit.of(Flag, []) }
			],
			outside: [anotherType(plainNumber)]
		},
		{
			name: "answer",
			key: false,
			values: answers,
			outside: otherPattern(Arr.headNonEmpty(grades))
		},
		{
			name: "grade",
			key: false,
			values: grades,
			outside: otherPattern(Arr.headNonEmpty(answers))
		}
	]
}

/** The shapes a value outside its field takes, each a feature of the fault that writes one. */
const outsideShapes = [
	"a value of another type",
	"a text outside its roster",
	"a uuid given a short text",
	"a plain string",
	"another pattern's text"
] as const
type OutsideShape = (typeof outsideShapes)[number]

/**
 * What a key law's conflict stands beside, beyond its two facts: a fact of the relation whose key no single literal
 * types (wideBigint), which claims nothing, so the conflict is judged among the facts whose keys are literals.
 */
const conflictShapes = ["a key conflict beside a fact no literal keys"] as const

/**
 * Where an application's call meets the key law that its ChangeSet does not: a union whose operands each hold an array
 * member of one op and relation, their facts at one literal key with different values (unionConflict). The ChangeSet is
 * admitted, and its application's call, which passes both operands' facts gathered under that op and relation, is
 * refused (callVerdictOf). A case notes it only where it is applied and so judged (caseOf).
 */
const callConflicts = ["a key conflict at the application's call"] as const

/**
 * Two read-backs of one name over one query, which the engine makes one read-back (write/changeset/value.ts
 * readBackSet) and the types one name over rows of one type: read twice in one ChangeSet, or read by both ChangeSets a
 * union or a sequence combines, each a read of the state, which no statement's place refuses. A case reaches one only
 * where it is aimed at it, so a kept case's tape draws as it did. One name over two queries whose rows are of one type
 * the engine refuses and no type sees, since a type holds a query's rows and never its identity: the agreement draws
 * none, a repeated name's second query delivering rows of another type (otherRows).
 */
const sharedReads = [
	"a read-back read twice over one query",
	"a read-back shared by a union or sequence"
] as const

/**
 * A bind of a ChangeSet with no parameters, whose bind map is NoParamsArg (types/core/phantom.ts), an object with no
 * key: `.bind({})` admitted by both, and `.bind(42)`, the fault of a value that is no record, refused by both, where the
 * map's keys once mapped to `{}`, which the types admitted `42` at. A case reaches it only where it is aimed at it, so
 * a kept case's tape draws as it did.
 */
const parameterlessBinds = ["a bind of a ChangeSet with no parameters"] as const

/**
 * Where a stratum's put of a mutable ordered owner and its insert with its members nested meet: at one key, two rows
 * at that key, since the put leaves the owner's sequence as it is and the insert states it (README Families), which
 * the engine refuses on the key before any SQL; or at different keys, each written.
 */
const ownerPairings = [
	"a put and a nested insert of one owner at one key",
	"a put and a nested insert of one owner at different keys"
] as const
type OwnerPairing = (typeof ownerPairings)[number]

/** The faults a case may plant, one at most, each a swarm feature; and the constructs it may use. */
const changeSetFaults = [
	"a read-back name repeated by read",
	"a read-back name repeated by union",
	"a read-back name repeated by sequence",
	"a closed relation written",
	"a derived relation written",
	"a derived relation's delta read",
	"a head with a field its relation lacks",
	"a head without a field",
	"a head literal outside its field",
	"an exact value into a plain field",
	"a fact with a field its relation lacks",
	"a fact missing a field",
	"a fact value outside its field",
	"two facts sharing a key",
	"a value missing its brand",
	"a nested root field",
	"a deep root field",
	"a nested field its relation lacks",
	"a nested drawn field",
	"a nested member missing a field",
	"a counted member nested",
	"an accumulated field written",
	"a count written by a put",
	"a generated field supplied",
	"a sequence member written alone",
	"a sequence member edited by its row",
	"a tree row edited",
	"a member owning a sequence edited",
	"an append to an owner its stratum does not insert",
	"a family's members edited in two strata",
	"a drawn count stated in a delete",
	"a put after a whole delete",
	"a whole delete after a put",
	"a put beside a whole delete by union",
	"a fold over a delta reading no key",
	"ChangeSets over unrelated schemas",
	"a role that does not write the relation",
	"a parameter left unbound",
	"an argument naming no parameter",
	"a parameter map of a wider type",
	"a bind of a value that is no record",
	"a put of a closed relation",
	"a delete of a closed relation"
] as const
type ChangeSetFault = (typeof changeSetFaults)[number]

/** The features a case's swarm weighs: its faults and constructs. */
const swarmedFeatures = [
	...changeSetFaults,
	"insert",
	"delete",
	"put",
	"insertAll",
	"array member",
	"a widened member",
	"a fact stated twice",
	"described member",
	"family member",
	"nested members",
	"a nested tree",
	"a tree deleted by its root",
	"a counted member",
	"a mutable family",
	"an immutable family",
	"an append beside its owner",
	...ownerPairings,
	"a parameter",
	"a narrowed exact value",
	"a head parameter",
	"a head literal",
	"read-back of added facts",
	"read-back of removed facts",
	"read-back of the state",
	"a keyed fold",
	"union",
	"sequence",
	"bind",
	"over an extension",
	"applied",
	"a partial write list",
	...outsideShapes
] as const

/**
 * Every feature a case may reach: the swarm's (swarmedFeatures), then the shapes of a fault that a case reaches only
 * where it is aimed at them or a plain choice of the fault's own draws them (conflictShapes), which no swarm weighs, so
 * a kept case's tape draws the same swarm whatever shapes a fault gains.
 */
const changeSetFeatures = [
	...swarmedFeatures,
	...conflictShapes,
	...callConflicts,
	...sharedReads,
	...parameterlessBinds
] as const
type ChangeSetFeature = (typeof changeSetFeatures)[number]

/** The Refusals the ChangeSet facade, its compilation and its binding name, by the engine's reason (claimOf). */
const refusalNotes = {
	"a read-back name reads one query: this ChangeSet already reads this name, over rows of another type":
		"refused: a read name",
	"a read-back name reads one query: the ChangeSets read one name over rows of two types":
		"refused: a shared read name",
	"a ChangeSet writes only the ordinary relations of its schema and the world relations its role writes":
		"refused: an ordinary relation",
	"the query's head is not a fact of the relation": "refused: a head",
	"a member's head writes each field at its type: an exact value re-enters a plain field only by Type.cast":
		"refused: an exact value",
	"a member fact is not a fact of the relation": "refused: a member fact",
	"a sequence's member is written under its owner: nest it in order at the owner's count field":
		"refused: a sequence member",
	"a count reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values":
		"refused: a fold",
	"a sum reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values":
		"refused: a fold",
	"a mean reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values":
		"refused: a fold",
	"a min reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values":
		"refused: a fold",
	"a max reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values":
		"refused: a fold",
	"the ChangeSets' schemas are not levels of one another": "refused: unrelated schemas",
	"a ChangeSet writes only relations its role's write list names": "refused: a write list",
	"two facts of one relation share a key with different values; a key names one fact":
		"refused: a shared key",
	"a parameter map names only its program's parameters": "refused: an undeclared parameter",
	"a put or a delete names its rows by their key, and no fact states a key field grizzle writes: key the relation by fields its caller writes":
		"refused: an unstated key",
	"a tree is rewritten whole: insert its root with the whole tree nested": "refused: a tree row",
	"a family's member that owns a sequence is written by inserting its owner with its rows nested":
		"refused: a member owning a sequence",
	"a put of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact":
		"refused: a put of a closed relation",
	"a delete of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact":
		"refused: a delete of a closed relation",
	"an immutable owner's family is fixed when its owner is inserted: declare the owner mutable to change it":
		"refused: a fixed family",
	"an immutable owner's family takes an append only beside an insert of its owner in the same stratum: insert the owner with it, or declare it mutable":
		"refused: an append to a stored owner",
	"a ChangeSet writes a family's members in one stratum: each stratum's family statements are proved against one stratum's edits alone":
		"refused: edits in two strata",
	"a stratum puts no row its deletes remove whole: a delete of a tree or of a family's owner removes every row nested under it, so put in another stratum (ChangeSet.sequence), or insert the rows again whole":
		"refused: a put beside a whole delete",
	"a served ChangeSet's facts name, under each op, only the relations of its array members of that op":
		"refused: a served fact's relation",
	"a served ChangeSet's facts name only the ops of its array members: insert, put and delete":
		"refused: a served fact's op",
	"a served ChangeSet's facts hold one array for each op and relation: merge the strata's array members of this op and relation into one":
		"refused: a repeated array"
} as const
type ChangeSetRefusal = keyof typeof refusalNotes
type RefusalNote = (typeof refusalNotes)[ChangeSetRefusal]
const changeSetRefusals: Arr.NonEmptyReadonlyArray<RefusalNote> = [
	"refused: a read name",
	"refused: a shared read name",
	"refused: an ordinary relation",
	"refused: a head",
	"refused: an exact value",
	"refused: a member fact",
	"refused: a sequence member",
	"refused: a fold",
	"refused: unrelated schemas",
	"refused: a write list",
	"refused: a shared key",
	"refused: an undeclared parameter",
	"refused: an unstated key",
	"refused: a tree row",
	"refused: a member owning a sequence",
	"refused: a put of a closed relation",
	"refused: a delete of a closed relation",
	"refused: an append to a stored owner",
	"refused: edits in two strata",
	"refused: a put beside a whole delete",
	"refused: a served fact's relation",
	"refused: a served fact's op"
]

/**
 * The facts a served call of an admitted ChangeSet takes through its workload handle (InputCheckOf), under each array
 * member's op and then its relation: its own array members' facts, which the engine admitted; with one op's left out,
 * refused, as a call states every array member, [] for none (FactsCheck, the served runtime's factShape); with a key
 * under an op naming no array member's relation of that op, or with a key naming no array member's op, which the
 * served runtime refuses as the facts' shape;
 * or with one fact carrying a field its relation lacks, judged as the engine judges that ChangeSet with that fact in its
 * member (servedOf).
 */
const servedVariants = [
	"as built",
	"an op left out",
	"an extra relation",
	"an extra op",
	"a fact with a field its relation lacks"
] as const
type ServedVariant = (typeof servedVariants)[number]
type ServedNote = `served: ${ServedVariant}`
const changeSetServed: Arr.NonEmptyReadonlyArray<ServedNote> = [
	"served: as built",
	"served: an op left out",
	"served: an extra relation",
	"served: an extra op",
	"served: a fact with a field its relation lacks"
]

/** What a case reached: its constructs and fault, the engine's verdict, and the Refusal its directive names. */
type ChangeSetNote =
	| ChangeSetFeature
	| "admitted"
	| "refused"
	| "refused: structurally"
	| RefusalNote
	| ServedNote

type Op = "insert" | "delete" | "put"
type Level = "Work" | "Reports" | "Other" | "Twin"

/** A field's value in a described member's match or head. */
type HeadTerm =
	| { readonly kind: "var"; readonly field: string }
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "literal"; readonly lit: Lit }
	| { readonly kind: "exact"; readonly field: string; readonly param: string }
	| { readonly kind: "narrowed"; readonly field: string; readonly param: string }

/** A parameter a described member declares: by its field's descriptor, or as a bigint amount. */
interface ParamSpec {
	readonly name: string
	readonly field: string | undefined
}

type MemberSpec =
	| {
			readonly kind: "array" | "widened"
			readonly op: Op
			readonly relation: RelName | "Kind"
			readonly facts: Arr.NonEmptyReadonlyArray<ReadonlyArray<readonly [string, Lit]>>
	  }
	| {
			readonly kind: "query"
			readonly op: Op
			readonly relation: RelName
			readonly params: ReadonlyArray<ParamSpec>
			readonly match: ReadonlyArray<readonly [string, HeadTerm]>
			readonly head: ReadonlyArray<readonly [string, HeadTerm]>
	  }
	| {
			readonly kind: "family"
			readonly op: Op
			readonly relation: FamilyRel
			readonly facts: Arr.NonEmptyReadonlyArray<FamilyFact>
	  }
	| {
			/** An insert of a counted family's owners, then of members appended to them, in one stratum. */
			readonly kind: "appended"
			readonly owner: CountedOwner
			readonly owners: Arr.NonEmptyReadonlyArray<FamilyFact>
			readonly members: Arr.NonEmptyReadonlyArray<FamilyFact>
	  }
	| { readonly kind: "derived"; readonly op: Op }

/** Work's families' owners, each immutable or mutable, and their members. */
type OrderedOwner = "Order" | "Cart"
type CountedOwner = "Pool" | "Bin"
const sequenceMembers = { Order: "Line", Cart: "Entry" } as const
const countedMembers = { Pool: "Item", Bin: "Chip" } as const
const mutableOwners: ReadonlyArray<OrderedOwner | CountedOwner> = ["Cart", "Bin"]

/** A relation of Work's families: an owner, an ordered or counted member, or a tree's node. */
type FamilyRel =
	| OrderedOwner
	| CountedOwner
	| (typeof sequenceMembers)[OrderedOwner]
	| (typeof countedMembers)[CountedOwner]
	| "Book"
	| "Node"

/** A field of a family member's fact: a value its caller writes, or the rows nested at a count field. */
type FamilyValue =
	| { readonly kind: "value"; readonly lit: Lit }
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<FamilyFact> }
type FamilyFact = ReadonlyArray<readonly [string, FamilyValue]>

/**
 * A read-back: of a written relation's added or removed facts, or of a relation's state, its fields or a count over
 * them; or of a derived relation's delta, which no ChangeSet writes, matched whole into an empty head.
 */
type ReadSpec =
	| {
			readonly kind: "relation"
			readonly name: string
			readonly source: "added" | "removed" | "state"
			readonly relation: RelName
			/** The fields its match binds and its head delivers, or a count over the facts it matches. */
			readonly fold: "none" | "keyed" | "unkeyed"
			readonly fields: Arr.NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "derived"; readonly name: string; readonly source: "added" | "removed" }

interface BuiltSpec {
	readonly kind: "built"
	readonly level: Level
	readonly members: ReadonlyArray<MemberSpec>
	/** Whether its inserts are written as one insertAll (callsOf). */
	readonly grouped: boolean
	readonly reads: ReadonlyArray<ReadSpec>
	/** What ChangeSet.bind is given, if the ChangeSet binds its parameters. */
	readonly bind: Argument | undefined
}

/**
 * A parameter argument: a record of values by name, written in the call or passed through a constant of its own type,
 * which no excess-property check reaches; or, for ChangeSet.bind, a value that is no record, a planted fault.
 */
type Argument =
	| {
			readonly kind: "record" | "variable"
			readonly entries: ReadonlyArray<readonly [string, Lit]>
	  }
	| { readonly kind: "value"; readonly lit: Lit }

type ChangeSpec =
	| BuiltSpec
	| { readonly kind: "union" | "sequence"; readonly a: ChangeSpec; readonly b: ChangeSpec }

/**
 * How a case's ChangeSet is applied: as the member of a role's workload, called through its handle's once with its
 * arguments and its array members' facts.
 */
interface ApplySpec {
	readonly role: RoleName
	readonly args: Argument
}

type RoleName = "Writer" | "Clerk" | "Reader"

interface CaseSpec {
	readonly change: ChangeSpec
	readonly apply: ApplySpec | undefined
	readonly fault: ChangeSetFault | undefined
}

/** One case's drawing: its swarm, the source its decisions come from, the constructs it reached and its names. */
class Drawing {
	readonly #source: Source
	readonly #swarm: Swarm<ChangeSetFeature>
	readonly #aim: ReadonlySet<ChangeSetFeature>
	#params = 0
	#reads = 0
	readonly reached = new Set<ChangeSetFeature>()

	/** A drawing aimed at the features `aim` names: a floor witness of a requirement keeps and chooses each of them. */
	constructor(source: Source, drawn: Swarm<ChangeSetFeature>, aim: ReadonlySet<ChangeSetFeature>) {
		this.#source = source
		this.#swarm = drawn
		this.#aim = aim
	}

	/** Whether the drawing is aimed at `feature`. */
	aimed(feature: ChangeSetFeature): boolean {
		return this.#aim.has(feature)
	}

	/** Whether the drawing is aimed at any feature, so it plants a fault only where its aim names one. */
	aiming(): boolean {
		return this.#aim.size > 0
	}

	keep(feature: ChangeSetFeature): boolean {
		const kept = this.wants(feature)
		if (kept) {
			this.reached.add(feature)
		}
		return kept
	}

	/** Whether the drawing keeps `feature`, which the case reaches only once it is noted. */
	wants(feature: ChangeSetFeature): boolean {
		return this.#aim.has(feature) || this.#source.draw(keep(this.#swarm, feature))
	}

	note(feature: ChangeSetFeature): void {
		this.reached.add(feature)
	}

	choose<O extends ChangeSetFeature>(options: Arr.NonEmptyReadonlyArray<O>): O {
		const aimed = Arr.findFirst(options, (o) => this.#aim.has(o))
		const chosen = Option.isSome(aimed)
			? aimed.value
			: this.#source.draw(swarmChoice(this.#swarm, options))
		this.reached.add(chosen)
		return chosen
	}

	from<A>(options: Arr.NonEmptyReadonlyArray<A>): A {
		return this.#source.draw(element(options))
	}

	param(field: string | undefined): ParamSpec {
		const name = `p${this.#params}`
		this.#params += 1
		this.note("a parameter")
		return { name, field }
	}

	readName(): string {
		const name = `r${this.#reads}`
		this.#reads += 1
		return name
	}
}

const fieldInfo = (relation: RelName, name: string): FieldInfo =>
	Option.getOrThrowWith(
		Arr.findFirst(fieldsOf[relation], (f) => f.name === name),
		() => new Error(`${relation} has no field ${name}`)
	)

/** A fact of `relation` as `op` writes it: every field. */
const factOf = (
	d: Drawing,
	relation: RelName,
	fault: ChangeSetFault | undefined,
	index: number
): ReadonlyArray<readonly [string, Lit]> => {
	const written = fieldsOf[relation]
	const base: ReadonlyArray<readonly [string, Lit]> = Arr.map(
		written,
		(f) =>
			[f.name, f.key ? Arr.getUnsafe(f.values, index % f.values.length) : d.from(f.values)] as const
	)
	if (fault === "a fact with a field its relation lacks") {
		return [...base, ["bogus", plainNumber]]
	}
	const payload = Arr.findFirst(written, (f) => !f.key)
	if (fault === "a fact missing a field" && Option.isSome(payload)) {
		return Arr.filter(base, ([name]) => name !== payload.value.name)
	}
	if (fault === "a fact value outside its field") {
		return Arr.match(outsideTargets(written), {
			onEmpty: () => base,
			onNonEmpty: (targets) => {
				const target = Option.getOrElse(
					Arr.findFirst(targets, (t) => d.aimed(t.outside.shape)),
					() => d.from(targets)
				)
				d.note(target.outside.shape)
				return Arr.map(base, ([name, lit]) =>
					name === target.field ? ([name, target.outside.lit] as const) : ([name, lit] as const)
				)
			}
		})
	}
	return base
}

/** The relations a fact of which may hold a value outside its field of each of `shapes`: with none, every relation. */
const offering = (shapes: ReadonlyArray<OutsideShape>): Arr.NonEmptyReadonlyArray<RelName> =>
	Arr.match(
		Arr.filter(relNames, (r) =>
			Arr.every(shapes, (shape) =>
				Arr.some(outsideTargets(fieldsOf[r]), (t) => t.outside.shape === shape)
			)
		),
		{
			onEmpty: () => {
				throw new Error(`no written relation's field takes ${Arr.join(shapes, " and ")}`)
			},
			onNonEmpty: (offered) => offered
		}
	)

/** The values outside its field a fact's field may be written, each at its field: no key's. */
const outsideTargets = (
	fields: ReadonlyArray<FieldInfo>
): ReadonlyArray<{ readonly field: string; readonly outside: Outside }> =>
	Arr.flatMap(fields, (f) =>
		f.key ? [] : Arr.map(f.outside, (outside) => ({ field: f.name, outside }))
	)

/**
 * A described member of `relation`: a copy of its facts, each field bound in the match and written in the head as its
 * variable, a key field through a parameter, Ledger's balance raised by a parameter amount under its narrowing guard. A
 * planted fault adds a field,
 * drops one, writes a literal outside its field or the raised balance unguarded.
 */
const describedOf = (
	d: Drawing,
	op: Op,
	relation: RelName,
	fault: ChangeSetFault | undefined
): MemberSpec => {
	d.note("described member")
	const fields = fieldsOf[relation]
	const keyParam = d.keep("a parameter") ? d.param(Arr.headNonEmpty(fields).name) : undefined
	const amount =
		relation === "Ledger" &&
		op !== "delete" &&
		(fault === "an exact value into a plain field" || d.keep("a narrowed exact value"))
			? d.param(undefined)
			: undefined
	const bound = (f: FieldInfo): HeadTerm =>
		f.key && keyParam !== undefined
			? { kind: "param", name: keyParam.name }
			: { kind: "var", field: f.name }
	const match = Arr.map(fields, (f) => [f.name, bound(f)] as const)
	const written = fields
	const headOf = (f: FieldInfo): HeadTerm =>
		f.name === "balance" && amount !== undefined
			? fault === "an exact value into a plain field"
				? { kind: "exact", field: f.name, param: amount.name }
				: { kind: "narrowed", field: f.name, param: amount.name }
			: bound(f)
	const headParam = d.keep("a head parameter")
	const headLiteral = d.keep("a head literal")
	const extraParams: Array<ParamSpec> = []
	const plain = (f: FieldInfo): HeadTerm => {
		if (f.key || f.name === "balance" || f.name === "flags") {
			return headOf(f)
		}
		if (headParam && extraParams.length === 0) {
			const p = d.param(f.name)
			extraParams.push(p)
			return { kind: "param", name: p.name }
		}
		return headLiteral ? { kind: "literal", lit: d.from(f.values) } : headOf(f)
	}
	const head = Arr.map(written, (f) => [f.name, plain(f)] as const)
	const planted = ((): ReadonlyArray<readonly [string, HeadTerm]> => {
		if (fault === "a head with a field its relation lacks") {
			const [first] = head
			return [...head, ["extra", first[1]]]
		}
		if (fault === "a head without a field") {
			const dropped = Arr.findFirst(written, (f) => !f.key)
			return Option.isNone(dropped)
				? head
				: Arr.filter(head, ([name]) => name !== dropped.value.name)
		}
		if (fault === "a value missing its brand") {
			const target = Arr.findFirst(written, (f) => f.name === "cents" || f.name === "amount")
			return Option.isNone(target)
				? head
				: Arr.map(head, ([name, term]) =>
						name === target.value.name
							? ([name, { kind: "literal", lit: { text: "5n", value: 5n } }] as const)
							: ([name, term] as const)
					)
		}
		if (fault === "a head literal outside its field") {
			const target = Arr.findFirst(written, (f) => !f.key)
			return Option.isNone(target)
				? head
				: Arr.map(head, ([name, term]) =>
						name === target.value.name
							? ([
									name,
									{ kind: "literal", lit: Arr.headNonEmpty(target.value.outside).lit }
								] as const)
							: ([name, term] as const)
					)
		}
		return head
	})()
	const used = new Set(
		Arr.flatMap([...match, ...planted], ([, t]) =>
			t.kind === "param" ? [t.name] : t.kind === "exact" || t.kind === "narrowed" ? [t.param] : []
		)
	)
	return {
		kind: "query",
		op,
		relation,
		params: Arr.filter(
			[
				...(keyParam === undefined ? [] : [keyParam]),
				...(amount === undefined ? [] : [amount]),
				...extraParams
			],
			(p) => used.has(p.name)
		),
		match,
		head: planted
	}
}

/** The faults a member may carry, by the kind of member that carries it. */
const factFaults: ReadonlyArray<ChangeSetFault> = [
	"two facts sharing a key",
	"a fact with a field its relation lacks",
	"a fact missing a field",
	"a fact value outside its field"
]
const headFaults: ReadonlyArray<ChangeSetFault> = [
	"a value missing its brand",
	"a head with a field its relation lacks",
	"a head without a field",
	"a head literal outside its field",
	"an exact value into a plain field"
]

/** A member: its operation and relation, then its facts, enumerated, or its description. */
const memberOf = (d: Drawing, fault: ChangeSetFault | undefined, clean: boolean): MemberSpec => {
	if (fault === "a closed relation written") {
		return {
			kind: "array",
			op: "insert",
			relation: "Kind",
			facts: [[["id", { text: '"Automatic"', value: "Automatic" }]]]
		}
	}
	if (fault === "a derived relation written") {
		return { kind: "derived", op: d.choose(["insert", "delete", "put"] as const) }
	}
	const plain = d.aimed("described member") || d.aimed("a partial write list")
	if (fault !== undefined && isFamilyFault(fault)) {
		return plantedFamilyMember(d, fault)
	}
	if (fault === undefined && !plain && d.keep("family member")) {
		return familyMemberOf(d, clean)
	}
	const narrowed = d.aimed("a narrowed exact value")
	const op = narrowed
		? d.choose(["insert", "put"] as const)
		: d.choose(["insert", "delete", "put"] as const)
	const relation: RelName =
		fault === "two facts sharing a key"
			? "Pair"
			: fault === "a value missing its brand"
				? d.from(["Budget", "Ticket"] as const)
				: fault === "an exact value into a plain field" || narrowed
					? "Ledger"
					: fault === "a fact value outside its field"
						? d.from(offering(Arr.filter(outsideShapes, (shape) => d.aimed(shape))))
						: d.aimed("a partial write list")
							? d.from(["Task", "Budget"] as const)
							: d.from(relNames)
	const described =
		fault !== undefined && Arr.contains(headFaults, fault)
			? true
			: fault !== undefined && Arr.contains(factFaults, fault)
				? false
				: d.keep("described member")
	if (described) {
		return describedOf(
			d,
			fault === "an exact value into a plain field" ? "put" : op,
			relation,
			fault
		)
	}
	if (fault === "two facts sharing a key") {
		d.note("array member")
		const first = factOf(d, relation, undefined, 0)
		const payload = Arr.findFirst(fieldsOf[relation], (f) => !f.key && f.values.length > 1)
		const second = Arr.map(first, ([n, l]) =>
			Option.isSome(payload) && n === payload.value.name
				? ([n, Arr.getUnsafe(payload.value.values, 1)] as const)
				: ([n, l] as const)
		)
		const bigintKeys = Arr.filter(fieldsOf[relation], (f) => f.key && f.values === bigints)
		const beside =
			Arr.isReadonlyArrayNonEmpty(bigintKeys) &&
			(d.aimed("a key conflict beside a fact no literal keys") || d.from([0, 1]) === 1)
				? [
						Arr.map(first, ([n, l]) =>
							Arr.some(bigintKeys, (f) => f.name === n)
								? ([n, wideBigint] as const)
								: ([n, l] as const)
						)
					]
				: []
		if (Arr.isReadonlyArrayNonEmpty(beside)) {
			d.note("a key conflict beside a fact no literal keys")
		}
		return { kind: "array", op, relation, facts: [first, second, ...beside] }
	}
	const planted = fault !== undefined && Arr.contains(factFaults, fault) ? fault : undefined
	const kind = planted === undefined && d.keep("a widened member") ? "widened" : "array"
	if (kind !== "widened") {
		d.note("array member")
	}
	const first = factOf(d, relation, planted, 0)
	const extra =
		planted === undefined && d.keep("a fact stated twice")
			? [first]
			: d.from([0, 1]) === 1
				? [factOf(d, relation, undefined, 1)]
				: []
	return { kind, op, relation, facts: [first, ...extra] }
}

/**
 * The faults a family's member fact carries, and the writes of a family's relation the engine cannot plan: a sequence's
 * member written alone or by its row, a tree's row put, a counted member that owns a sequence put or deleted, and a put
 * or a delete of a closed relation, an immutable family's owner, whose facts are inserted, never changed or deleted.
 */
const familyFaults = [
	"a nested root field",
	"a deep root field",
	"a nested field its relation lacks",
	"a nested drawn field",
	"a nested member missing a field",
	"a counted member nested",
	"an accumulated field written",
	"a count written by a put",
	"a generated field supplied",
	"a sequence member written alone",
	"a sequence member edited by its row",
	"a tree row edited",
	"a member owning a sequence edited",
	"an append to an owner its stratum does not insert",
	"a family's members edited in two strata",
	"a drawn count stated in a delete",
	"a put of a closed relation",
	"a delete of a closed relation"
] as const satisfies ReadonlyArray<ChangeSetFault>
type FamilyFault = (typeof familyFaults)[number]

/** Whether a fault is one a family's member carries. */
const isFamilyFault = (fault: ChangeSetFault): fault is FamilyFault =>
	Arr.some(familyFaults, (f) => f === fault)

const familyValue = (lit: Lit): FamilyValue => ({ kind: "value", lit })
const nestedRows = (rows: ReadonlyArray<FamilyFact>): FamilyValue => ({ kind: "rows", rows })

/** The ordinals 1 to `count`, none when it is 0. */
const ordinals = (count: number): ReadonlyArray<number> => upTo(count, (i) => i + 1)
const labels: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: "0", value: 0 },
	{ text: "1", value: 1 }
]
const zero: Lit = { text: "0n", value: 0n }

/**
 * An ordered family's owner with its members nested at its count field, in order, each a quantity; a planted fault
 * gives the first member a field its relation lacks or its drawn index.
 */
const orderOf = (d: Drawing, index: number, fault: ChangeSetFault | undefined): FamilyFact => {
	const planted =
		fault === "a nested field its relation lacks" ||
		fault === "a nested drawn field" ||
		fault === "a nested member missing a field"
	const count = planted || d.aimed("nested members") ? d.from([1, 2]) : d.from([0, 1, 2])
	if (count > 0) {
		d.note("nested members")
	}
	const lines = Arr.map(ordinals(count), (i): FamilyFact => {
		const line: FamilyFact = [["qty", familyValue(d.from(bigints))]]
		return i > 1 || !planted
			? line
			: fault === "a nested member missing a field"
				? []
				: [
						...line,
						fault === "a nested drawn field"
							? ["at", familyValue(zero)]
							: ["note", familyValue(plainNumber)]
					]
	})
	return [
		["id", familyValue(Arr.getUnsafe(uuids, index % uuids.length))],
		["n", nestedRows(lines)]
	]
}

/**
 * A tree, its root with up to two children and a child with a child of its own, the root stating its root field and no
 * node its key, which its nesting draws; a planted fault gives the first child, or the first child's first child, the
 * root field its nesting supplies.
 */
const treeOf = (d: Drawing, fault: ChangeSetFault | undefined): FamilyFact => {
	const nodeOf = (rooted: boolean, children: ReadonlyArray<FamilyFact>): FamilyFact => [
		...(rooted ? [["doc", familyValue(uuidLit(1))] as const] : []),
		["label", familyValue(d.from(labels))],
		["children", nestedRows(children)]
	]
	const nested = fault === "a nested root field"
	const deep = fault === "a deep root field"
	const children = Arr.map(
		ordinals(nested || deep || d.aimed("a nested tree") ? d.from([1, 2]) : d.from([0, 1, 2])),
		(i) => {
			const first = i === 1
			const below = Arr.map(ordinals(deep && first ? 1 : d.from([0, 0, 1])), (j) =>
				nodeOf(deep && first && j === 1, [])
			)
			return nodeOf(nested && first, below)
		}
	)
	if (Arr.isReadonlyArrayNonEmpty(children)) {
		d.note("a nested tree")
	}
	return nodeOf(true, children)
}

/** A counted family's member of `owner`: its value, distinct among a member's facts by their index. */
const countedFact = (owner: Lit, index: number): FamilyFact => [
	["owner", familyValue(owner)],
	["v", familyValue(Arr.getUnsafe(bigints, index % bigints.length))]
]

/** A family's member's written row: its owner's key and its quantity, or its value. */
const keyedRow = (d: Drawing): FamilyFact => [
	["owner", familyValue(d.from(uuids))],
	["qty", familyValue(d.from(bigints))]
]

/** A family member over `relation`, its family noted: a tree's, a mutable owner's, or an immutable owner's. */
const familyOf = (
	d: Drawing,
	op: Op,
	relation: FamilyRel,
	facts: Arr.NonEmptyReadonlyArray<FamilyFact>
): MemberSpec => {
	d.note(
		relation === "Node"
			? "a nested tree"
			: relation === "Book" ||
				  Arr.some(mutableOwners, (o) => o === relation || familyMemberRelation(o) === relation)
				? "a mutable family"
				: "an immutable family"
	)
	return { kind: "family", op, relation, facts }
}

/** A family's member carrying a planted fault: a fact its nesting does not take, or a write the engine cannot plan. */
const plantedFamilyMember = (d: Drawing, fault: FamilyFault): MemberSpec => {
	d.note("family member")
	switch (fault) {
		case "a nested root field":
		case "a deep root field":
			return familyOf(d, "insert", "Node", [treeOf(d, fault)])
		case "a nested field its relation lacks":
		case "a nested drawn field":
		case "a nested member missing a field":
			return familyOf(d, "insert", d.from(["Order", "Cart"] as const), [orderOf(d, 0, fault)])
		case "a counted member nested":
			return familyOf(d, "insert", d.from(["Pool", "Bin"] as const), [
				[
					["id", familyValue(d.from(uuids))],
					["k", nestedRows([[["v", familyValue(d.from(bigints))]]])]
				]
			])
		case "an accumulated field written":
		case "a count written by a put": {
			const owner = d.from(["Cart", "Bin"] as const)
			const field =
				fault === "a count written by a put"
					? ([owner === "Cart" ? "n" : "k", nestedRows([])] as const)
					: ([owner === "Cart" ? "total" : "size", familyValue(zero)] as const)
			return familyOf(d, "put", owner, [[["id", familyValue(d.from(uuids))], field]])
		}
		case "a generated field supplied":
			return familyOf(d, "insert", "Chip", [
				[...countedFact(d.from(uuids), 0), ["next", familyValue({ text: "2n", value: 2n })]]
			])
		case "a sequence member written alone":
			return familyOf(d, "insert", d.from(["Line", "Entry"] as const), [keyedRow(d)])
		case "a sequence member edited by its row":
			return familyOf(d, d.choose(["delete", "put"] as const), "Entry", [keyedRow(d)])
		case "a tree row edited":
			return familyOf(d, "put", "Node", [
				[
					["doc", familyValue(d.from(uuids))],
					["label", familyValue(d.from(labels))]
				]
			])
		case "a member owning a sequence edited":
			return familyOf(d, d.choose(["delete", "put"] as const), "Book", [
				[
					["id", familyValue(d.from(uuids))],
					["shelf", familyValue(d.from(uuids))]
				]
			])
		case "an append to an owner its stratum does not insert":
			d.note("a counted member")
			return familyOf(d, "insert", "Item", [countedFact(d.from(uuids), 0)])
		case "a family's members edited in two strata":
			d.note("a counted member")
			return familyOf(d, d.choose(["insert", "delete", "put"] as const), "Chip", [
				countedFact(d.from(uuids), 0)
			])
		case "a put of a closed relation":
		case "a delete of a closed relation":
			return familyOf(
				d,
				fault === "a put of a closed relation" ? "put" : "delete",
				d.from(["Order", "Pool"] as const),
				[[["id", familyValue(d.from(uuids))]]]
			)
		case "a drawn count stated in a delete": {
			const owner = d.from(["Cart", "Bin"] as const)
			return familyOf(d, "delete", owner, [
				[
					["id", familyValue(d.from(uuids))],
					[owner === "Cart" ? "n" : "k", familyValue(zero)]
				]
			])
		}
	}
}

/**
 * A member of one of Work's families, each over an immutable owner and a mutable one: an ordered family's owner
 * inserted with its members nested, and deleted and put where it is mutable, open; a counted family's owner inserted,
 * and deleted and put where it is mutable; a counted member inserted where its owner is mutable and beside an insert of
 * its owner where it is not, and put and deleted where its owner is mutable; or a tree inserted from its root, or deleted
 * by it. An immutable family's owner and member are closed, inserted alone. A counted member is
 * an edit of its family, which a ChangeSet writes in one stratum: a sequence of two cases that write one is refused, so
 * only a case that plants no fault (`clean`) writes one, and no planted fault meets that refusal first. A put of a
 * mutable owner meets a whole delete of it in its stratum, which the types refuse at the ChangeSet where a planted
 * fault's refusal may stand elsewhere, so only a clean case puts an owner too: a case carries the one fault it plants.
 */
const familyMemberOf = (d: Drawing, clean: boolean): MemberSpec => {
	d.note("family member")
	const relation = d.aimed("nested members")
		? d.from(["Order", "Cart"] as const)
		: d.aimed("a nested tree") || d.aimed("a tree deleted by its root")
			? "Node"
			: d.aimed("an append beside its owner")
				? "Item"
				: d.aimed("a counted member")
					? d.from(["Item", "Chip"] as const)
					: d.aimed("a mutable family")
						? d.from(["Cart", "Bin", "Chip"] as const)
						: d.aimed("an immutable family")
							? d.from(["Order", "Pool", "Item"] as const)
							: clean
								? d.from(["Order", "Cart", "Pool", "Bin", "Item", "Chip", "Node"] as const)
								: d.from(["Order", "Cart", "Pool", "Bin", "Node"] as const)
	if (relation === "Node") {
		if (d.choose(["a nested tree", "a tree deleted by its root"] as const) !== "a nested tree") {
			return familyOf(d, "delete", relation, [[["doc", familyValue(d.from(uuids))]]])
		}
		return familyOf(d, "insert", relation, [treeOf(d, undefined)])
	}
	const op = d.choose(
		relation === "Item" || relation === "Order" || relation === "Pool"
			? (["insert"] as const)
			: !clean
				? (["insert", "delete"] as const)
				: (["insert", "delete", "put"] as const)
	)
	const owner = d.from(uuids)
	const facts = nonEmpty(
		Arr.map(
			upTo(d.from([1, 2]), (i) => i + 1),
			(i): FamilyFact => {
				if (relation === "Item" || relation === "Chip") {
					d.note("a counted member")
					return countedFact(owner, i - 1)
				}
				return (relation === "Order" || relation === "Cart") && op === "insert"
					? orderOf(d, i - 1, undefined)
					: [["id", familyValue(Arr.getUnsafe(uuids, (i - 1) % uuids.length))]]
			}
		),
		"a write holds one or two facts"
	)
	const written: Arr.NonEmptyReadonlyArray<FamilyFact> = [
		Arr.headNonEmpty(facts),
		...facts.slice(1)
	]
	if (relation === "Item" && op === "insert") {
		d.note("an append beside its owner")
		d.note("an immutable family")
		return {
			kind: "appended",
			owner: "Pool",
			owners: [[["id", familyValue(owner)]]],
			members: written
		}
	}
	return familyOf(d, op, relation, written)
}

/** Whether a relation of Work's families owns one: an ordered or a counted family's owner. */
const isFamilyOwner = (relation: FamilyRel): relation is OrderedOwner | CountedOwner =>
	relation === "Order" || relation === "Cart" || relation === "Pool" || relation === "Bin"

/** The member relation of a family's owner. */
const familyMemberRelation = (owner: OrderedOwner | CountedOwner): FamilyRel =>
	owner === "Order" || owner === "Cart" ? sequenceMembers[owner] : countedMembers[owner]

/**
 * A put of the mutable ordered owner beside an insert of it with its members nested, in either order, met as
 * `pairing` says: both at one key, or the put at the first key and the insert at the second, so a union of two such
 * pairs stays at different keys.
 */
const ownerPair = (d: Drawing, pairing: OwnerPairing): Arr.NonEmptyReadonlyArray<MemberSpec> => {
	d.note("family member")
	const shared = d.from([0, 1])
	const [putAt, insertAt]: readonly [number, number] =
		pairing === "a put and a nested insert of one owner at one key" ? [shared, shared] : [0, 1]
	const put = familyOf(d, "put", "Cart", [[["id", familyValue(Arr.getUnsafe(uuids, putAt))]]])
	const insert = familyOf(d, "insert", "Cart", [orderOf(d, insertAt, undefined)])
	return d.from([0, 1]) === 0 ? [put, insert] : [insert, put]
}

/** The keys a stratum's members of the ordered owner `owner` state under `op`: each fact's id, by its literal. */
const ownerKeys = (
	members: ReadonlyArray<MemberSpec>,
	owner: OrderedOwner,
	op: Op
): ReadonlyArray<string> =>
	Arr.flatMap(members, (m) =>
		m.kind === "family" && m.relation === owner && m.op === op
			? Arr.flatMap(m.facts, (fact) =>
					Arr.flatMap(fact, ([name, value]) =>
						name === "id" && value.kind === "value" ? [value.lit.text] : []
					)
				)
			: []
	)

/** Each stratum's members of a ChangeSet: a built's one, a sequence's in turn, a union's aligned position by position. */
const strataOf = (c: ChangeSpec): ReadonlyArray<ReadonlyArray<MemberSpec>> => {
	switch (c.kind) {
		case "built":
			return [c.members]
		case "sequence":
			return [...strataOf(c.a), ...strataOf(c.b)]
		case "union": {
			const a = strataOf(c.a)
			const b = strataOf(c.b)
			const [longer, shorter] = a.length >= b.length ? [a, b] : [b, a]
			return Arr.map(longer, (members, i) => [...members, ...(shorter[i] ?? [])])
		}
	}
}

/**
 * How each stratum of a ChangeSet that puts the mutable ordered owner and inserts it with its members nested meets
 * them (ownerPairings): at one key where the two state one, else at different keys.
 */
const ownerPairingsOf = (c: ChangeSpec): ReadonlyArray<OwnerPairing> =>
	Arr.flatMap(strataOf(c), (members): ReadonlyArray<OwnerPairing> => {
		const put = ownerKeys(members, "Cart", "put")
		const inserted = ownerKeys(members, "Cart", "insert")
		return !Arr.isReadonlyArrayNonEmpty(put) || !Arr.isReadonlyArrayNonEmpty(inserted)
			? []
			: Arr.some(put, (k) => Arr.contains(inserted, k))
				? ["a put and a nested insert of one owner at one key"]
				: ["a put and a nested insert of one owner at different keys"]
	})

/** A read-back of a written relation's added or removed facts, or of a relation's state, or a count over them. */
const readOf = (
	d: Drawing,
	name: string,
	written: ReadonlyArray<RelName>,
	fault: ChangeSetFault | undefined
): ReadSpec => {
	if (fault === "a derived relation's delta read") {
		const derivedSource = d.choose([
			"read-back of added facts",
			"read-back of removed facts"
		] as const)
		return {
			kind: "derived",
			name,
			source: derivedSource === "read-back of added facts" ? "added" : "removed"
		}
	}
	const delta =
		fault === "a fold over a delta reading no key" ||
		(Arr.isReadonlyArrayNonEmpty(written) && d.from([0, 1, 2]) > 0)
	const relation =
		delta && Arr.isReadonlyArrayNonEmpty(written) ? d.from(written) : d.from(relNames)
	const source = delta
		? d.choose(["read-back of added facts", "read-back of removed facts"] as const)
		: d.choose(["read-back of the state"] as const)
	const fields = fieldsOf[relation]
	const fold =
		fault === "a fold over a delta reading no key"
			? "unkeyed"
			: d.keep("a keyed fold")
				? "keyed"
				: "none"
	const chosen =
		fold === "keyed"
			? Arr.map(
					Arr.filter(fields, (f) => f.key),
					(f) => f.name
				)
			: fold === "unkeyed"
				? Arr.map(
						Arr.filter(fields, (f) => !f.key),
						(f) => f.name
					)
				: Arr.map(fields, (f) => f.name)
	return {
		kind: "relation",
		name,
		source:
			source === "read-back of added facts"
				? "added"
				: source === "read-back of removed facts"
					? "removed"
					: "state",
		relation,
		fold,
		fields: Arr.isReadonlyArrayNonEmpty(chosen) ? chosen : [Arr.headNonEmpty(fields).name]
	}
}

const memberFaults: ReadonlyArray<ChangeSetFault> = [
	...factFaults,
	...headFaults,
	...familyFaults,
	"a closed relation written",
	"a derived relation written"
]

/** The faults a case plants in its one member, which no other member's op may stand beside. */
const soleMemberFaults: ReadonlyArray<ChangeSetFault> = [
	"two facts sharing a key",
	"a derived relation written"
]

/** The value a parameter is bound or passed: one of its field's values, or an amount. */
const paramLiteral = (relation: RelName, p: ParamSpec): Lit =>
	p.field === undefined
		? { text: "5n", value: 5n }
		: Arr.headNonEmpty(fieldInfo(relation, p.field).values)

/** Each parameter a built ChangeSet declares, with the value bound or passed for it. */
const paramValuesOf = (b: BuiltSpec): ReadonlyArray<readonly [string, Lit]> =>
	Arr.flatMap(b.members, (m) =>
		m.kind === "query"
			? Arr.map(m.params, (p) => [p.name, paramLiteral(m.relation, p)] as const)
			: []
	)

/** A member of one relation: every member but an appended one, which inserts an owner and its members. */
type Part = Exclude<MemberSpec, { readonly kind: "appended" }>

/** The relation a part writes, by name. */
const partName = (p: Part): string => (p.kind === "derived" ? "TaskCount" : p.relation)

/** The inserts a member makes, each of one relation: an appended member's two, an insert itself, and none else. */
const insertParts = (m: MemberSpec): ReadonlyArray<Part> =>
	m.kind === "appended"
		? [
				{ kind: "family", op: "insert", relation: m.owner, facts: m.owners },
				{ kind: "family", op: "insert", relation: countedMembers[m.owner], facts: m.members }
			]
		: m.op === "insert"
			? [m]
			: []

/** One call of a built ChangeSet: a member's, or one insertAll of parts, each with the position of its member. */
type Call =
	| { readonly kind: "member"; readonly member: MemberSpec }
	| {
			readonly kind: "insertAll"
			readonly entries: Arr.NonEmptyReadonlyArray<{ readonly at: number; readonly part: Part }>
	  }

/**
 * The calls a built ChangeSet is written as, in its members' order: where it is grouped, each member whose inserts write
 * relations no member before it in the insertAll writes is among the insertAll's keys, the call placed where its first
 * member is; every other member is its own call.
 */
const callsOf = (b: BuiltSpec): ReadonlyArray<Call> => {
	const keys = new Set<string>()
	const grouped = Arr.map(b.members, (member) => {
		const parts = b.grouped ? insertParts(member) : []
		if (!Arr.every(parts, (p) => !keys.has(partName(p)))) {
			return { member, parts: [] }
		}
		for (const p of parts) {
			keys.add(partName(p))
		}
		return { member, parts }
	})
	const entries = Arr.flatMap(grouped, ({ parts }, at) => Arr.map(parts, (part) => ({ at, part })))
	return Arr.flatMap(grouped, ({ member, parts }, at): ReadonlyArray<Call> =>
		!Arr.isReadonlyArrayNonEmpty(parts)
			? [{ kind: "member", member }]
			: Arr.isReadonlyArrayNonEmpty(entries) && Arr.headNonEmpty(entries).at === at
				? [{ kind: "insertAll", entries }]
				: []
	)
}

/**
 * A ChangeSet over `level` with up to two members, one to four where its inserts are one insertAll, or, aimed at it, a
 * put and a nested insert of one owner; and up to two read-backs, the first named `readName` where one is given,
 * carrying `fault` where it is a member's or a read-back's.
 */
const builtOf = (
	d: Drawing,
	level: Level,
	fault: ChangeSetFault | undefined,
	readName: string | undefined,
	clean: boolean
): BuiltSpec => {
	if (level === "Other" || level === "Twin") {
		return { kind: "built", level, members: [], grouped: false, reads: [], bind: undefined }
	}
	if (d.aimed("a bind of a ChangeSet with no parameters")) {
		d.note("a bind of a ChangeSet with no parameters")
		return {
			kind: "built",
			level,
			members: [],
			grouped: false,
			reads: [],
			bind:
				fault === "a bind of a value that is no record"
					? { kind: "value", lit: { text: "42", value: 42 } }
					: { kind: "record", entries: [] }
		}
	}
	const memberFault = fault !== undefined && Arr.contains(memberFaults, fault) ? fault : undefined
	const unbound = fault === "a parameter left unbound"
	const grouped = d.wants("insertAll")
	const count =
		memberFault !== undefined && Arr.contains(soleMemberFaults, memberFault)
			? 1
			: grouped
				? d.from([1, 2, 3, 4])
				: memberFault !== undefined ||
					  unbound ||
					  fault === "a role that does not write the relation" ||
					  d.aimed("family member")
					? d.from([1, 2])
					: d.from([0, 1, 1, 2])
	const pairing = Arr.findFirst(ownerPairings, (p) => d.aimed(p))
	const members = Option.isSome(pairing)
		? ownerPair(d, pairing.value)
		: Arr.map(ordinals(count), (i): MemberSpec => {
				if (i === 1 && unbound) {
					return describedWithParam(d)
				}
				return memberOf(d, i === 1 ? memberFault : undefined, clean)
			})
	const written = Arr.flatMap(members, (m): ReadonlyArray<RelName> =>
		(m.kind === "array" || m.kind === "widened" || m.kind === "query") && m.relation !== "Kind"
			? [m.relation]
			: []
	)
	const repeated = fault === "a read-back name repeated by read"
	const folded =
		fault === "a fold over a delta reading no key" || fault === "a derived relation's delta read"
	const readCount = repeated
		? 2
		: fault === "a derived relation's delta read"
			? 1
			: readName !== undefined || folded
				? d.from([1, 2])
				: d.from([0, 0, 1, 2])
	const names = Arr.map(ordinals(readCount), (i) =>
		i === 1 && readName !== undefined ? readName : repeated && i === 2 ? "r0" : d.readName()
	)
	const drawn = Arr.map(names, (name, i) =>
		readOf(d, name, written, i === 0 && folded ? fault : undefined)
	)
	const [first] = drawn
	const planted = repeated && first !== undefined ? [first, otherRows(first)] : drawn
	const twice = !repeated && d.aimed("a read-back read twice over one query")
	if (twice) {
		d.note("a read-back read twice over one query")
	}
	const again = twice ? [stateRead(d)] : []
	const reads = [...planted, ...again, ...again]
	const built: BuiltSpec = { kind: "built", level, members, grouped, reads, bind: undefined }
	if (Arr.some(callsOf(built), (call) => call.kind === "insertAll")) {
		d.note("insertAll")
	}
	if (fault === "a bind of a value that is no record") {
		return { ...built, bind: { kind: "value", lit: { text: "42", value: 42 } } }
	}
	const values = paramValuesOf(built)
	return Arr.isReadonlyArrayNonEmpty(values) && !unbound && d.keep("bind")
		? { ...built, bind: { kind: "record", entries: values } }
		: built
}

/**
 * A read-back of `read`'s name whose rows are of another type than its: a keyed fold's count where it delivers the
 * relation's fields, the fields where it counts, so a repeated name's two read-backs are refused by the types as by the
 * engine. The relation's key fields hold a keyed fold's facts apart, as readOf's do.
 */
const otherRows = (read: ReadSpec): ReadSpec => {
	if (read.kind === "derived") {
		return {
			kind: "relation",
			name: read.name,
			source: "state",
			relation: "Task",
			fold: "none",
			fields: Arr.map(fieldsOf.Task, (f) => f.name)
		}
	}
	const fields = fieldsOf[read.relation]
	const keys = Arr.map(
		Arr.filter(fields, (f) => f.key),
		(f) => f.name
	)
	return read.fold === "keyed"
		? { ...read, fold: "none", fields: Arr.map(fields, (f) => f.name) }
		: {
				...read,
				fold: "keyed",
				fields: Arr.isReadonlyArrayNonEmpty(keys) ? keys : [Arr.headNonEmpty(fields).name]
			}
}

/** A read-back of every fact of a relation as it stands after the change, which no statement's place refuses. */
const stateRead = (d: Drawing): ReadSpec => {
	const relation = d.from(relNames)
	return {
		kind: "relation",
		name: d.readName(),
		source: "state",
		relation,
		fold: "none",
		fields: Arr.map(fieldsOf[relation], (f) => f.name)
	}
}

/** A described member whose key is a parameter, which a case leaves unbound. */
const describedWithParam = (d: Drawing): MemberSpec => {
	const key = d.param("id")
	return {
		kind: "query",
		op: "put",
		relation: "Task",
		params: [key],
		match: [
			["id", { kind: "param", name: key.name }],
			["account", { kind: "var", field: "account" }],
			["kind", { kind: "var", field: "kind" }]
		],
		head: [
			["id", { kind: "param", name: key.name }],
			["account", { kind: "var", field: "account" }],
			["kind", { kind: "var", field: "kind" }]
		]
	}
}

/**
 * A union of two ChangeSets over Work, each holding one array member of one op and of Pair, their facts at one literal
 * key, the second's b another number than the first's: the key law refuses a call that passes both.
 */
const unionConflict = (d: Drawing): ChangeSpec => {
	d.note("union")
	d.note("array member")
	const op = d.choose(["insert", "put"] as const)
	const first = factOf(d, "Pair", undefined, 0)
	const second = Arr.map(first, ([name, lit]) =>
		name === "b"
			? ([name, lit === pairBs[0] ? pairBs[1] : pairBs[0]] as const)
			: ([name, lit] as const)
	)
	const operand = (fact: ReadonlyArray<readonly [string, Lit]>): BuiltSpec => ({
		kind: "built",
		level: "Work",
		members: [{ kind: "array", op, relation: "Pair", facts: [fact] }],
		grouped: false,
		reads: [],
		bind: undefined
	})
	return { kind: "union", a: operand(first), b: operand(second) }
}

/** A case's ChangeSet: one built over Work or its extension, or a union or sequence of two. */
const changeOf = (d: Drawing, fault: ChangeSetFault | undefined): ChangeSpec => {
	const clean = fault === undefined
	if (clean && d.aimed("a key conflict at the application's call")) {
		return unionConflict(d)
	}
	const applied =
		fault === "a role that does not write the relation" ||
		fault === "a parameter left unbound" ||
		fault === "an append to an owner its stratum does not insert" ||
		fault === "an argument naming no parameter" ||
		fault === "a parameter map of a wider type"
	const derivedFault =
		fault === "a derived relation written" || fault === "a derived relation's delta read"
	const level = (): Level =>
		derivedFault || (!applied && d.keep("over an extension")) ? "Reports" : "Work"
	if (
		fault === "a read-back name repeated by union" ||
		fault === "a read-back name repeated by sequence"
	) {
		const name = d.readName()
		const a = builtOf(d, level(), undefined, name, clean)
		const b = builtOf(d, level(), undefined, name, clean)
		const first = Arr.findFirst(a.reads, (r) => r.name === name)
		return {
			kind: fault === "a read-back name repeated by union" ? "union" : "sequence",
			a,
			b: {
				...b,
				reads: Arr.map(b.reads, (r) =>
					r.name === name && Option.isSome(first) ? otherRows(first.value) : r
				)
			}
		}
	}
	if (fault === "ChangeSets over unrelated schemas") {
		const kind = d.choose(["union", "sequence"] as const)
		const other = d.from(["Other", "Twin"] as const)
		return d.from([0, 1]) === 0
			? {
					kind,
					a: builtOf(d, "Work", undefined, undefined, clean),
					b: builtOf(d, other, undefined, undefined, clean)
				}
			: {
					kind,
					a: builtOf(d, other, undefined, undefined, clean),
					b: builtOf(d, "Work", undefined, undefined, clean)
				}
	}
	if (
		fault === "a put after a whole delete" ||
		fault === "a whole delete after a put" ||
		fault === "a put beside a whole delete by union"
	) {
		return putBesideWholeDelete(d, fault)
	}
	if (fault === "a family's members edited in two strata") {
		return {
			kind: "sequence",
			a: builtOf(d, level(), fault, undefined, clean),
			b: builtOf(d, level(), fault, undefined, clean)
		}
	}
	if (d.aimed("a read-back shared by a union or sequence")) {
		d.note("a read-back shared by a union or sequence")
		const shared = stateRead(d)
		const reading = (b: BuiltSpec): BuiltSpec => ({ ...b, reads: [...b.reads, shared] })
		return {
			kind: d.choose(["union", "sequence"] as const),
			a: reading(builtOf(d, level(), undefined, undefined, clean)),
			b: reading(builtOf(d, level(), undefined, undefined, clean))
		}
	}
	const combined = d.keep("union") ? "union" : d.keep("sequence") ? "sequence" : undefined
	if (combined === undefined || (fault !== undefined && !Arr.contains(applicationFaults, fault))) {
		return builtOf(d, level(), fault, undefined, clean)
	}
	return {
		kind: combined,
		a: builtOf(d, level(), undefined, undefined, clean),
		b: builtOf(d, level(), undefined, undefined, clean)
	}
}

/**
 * Each owner a whole delete removes, beside the relation a put of its stratum writes at the key the delete names: the
 * owner itself where it is mutable, or a counted member below it.
 */
const wholeDeletePuts: Arr.NonEmptyReadonlyArray<
	readonly [CountedOwner | OrderedOwner, FamilyRel]
> = [
	["Bin", "Bin"],
	["Bin", "Chip"],
	["Cart", "Cart"],
	["Pool", "Item"]
]

/**
 * A delete of a family's owner, which removes its rows whole with every row nested under them, beside a put in its
 * stratum of the owner itself or of a counted member below it, at the key the delete names: after the delete in one
 * ChangeSet, before it, or in another ChangeSet the union aligns with it.
 */
const putBesideWholeDelete = (
	d: Drawing,
	fault:
		| "a put after a whole delete"
		| "a whole delete after a put"
		| "a put beside a whole delete by union"
): ChangeSpec => {
	d.note("family member")
	const [owner, put] = d.from(wholeDeletePuts)
	const key = d.from(uuids)
	const deleted = familyOf(d, "delete", owner, [[["id", familyValue(key)]]])
	const putMember = familyOf(d, "put", put, [
		put === owner ? [["id", familyValue(key)]] : countedFact(key, 0)
	])
	const built = (members: ReadonlyArray<MemberSpec>): BuiltSpec => ({
		kind: "built",
		level: "Work",
		members,
		grouped: false,
		reads: [],
		bind: undefined
	})
	switch (fault) {
		case "a put after a whole delete":
			return built([deleted, putMember])
		case "a whole delete after a put":
			return built([putMember, deleted])
		case "a put beside a whole delete by union":
			return d.from([0, 1]) === 0
				? { kind: "union", a: built([deleted]), b: built([putMember]) }
				: { kind: "union", a: built([putMember]), b: built([deleted]) }
	}
}

/** The level a ChangeSet is over: the higher of a combination's, which are levels of one another. */
const levelOf = (c: ChangeSpec): Level => {
	if (c.kind === "built") {
		return c.level
	}
	const a = levelOf(c.a)
	const b = levelOf(c.b)
	return a === "Reports" || b === "Reports" ? "Reports" : a
}

const builtsOf = (c: ChangeSpec): ReadonlyArray<BuiltSpec> =>
	c.kind === "built" ? [c] : [...builtsOf(c.a), ...builtsOf(c.b)]

/** The parameters a case's ChangeSet leaves free: every one its members declare that no bind closed. */
const freeParams = (c: ChangeSpec): ReadonlyArray<readonly [string, Lit]> =>
	Arr.flatMap(builtsOf(c), (b) => (b.bind === undefined ? paramValuesOf(b) : []))

/**
 * Whether a case's ChangeSet takes no input at its call, as its typed handle reads it (NoInput): no parameter its binds
 * leave free (freeParams: a bound parameter is the ChangeSet's own, never the caller's) and no array member.
 */
const takesNoInput = (c: ChangeSpec, arrays: ReadonlyArray<unknown>): boolean =>
	Arr.isReadonlyArrayEmpty(freeParams(c)) && Arr.isReadonlyArrayEmpty(arrays)

/** The faults planted in a case's application rather than in its ChangeSet, whatever ChangeSet it applies. */
const applicationFaults: ReadonlyArray<ChangeSetFault> = [
	"a role that does not write the relation",
	"an argument naming no parameter",
	"a parameter map of a wider type"
]

/**
 * The relations a member writes as the types read them (WritesOf): its own, the lines an order's insert nests, and the
 * members of a family's owner its delete removes whole (DeletedWrites), which a role writes only where its write list
 * names them, as the engine's compile reaches each of them (write/frontend/compile.ts unitBelow).
 */
const memberWrites = (m: MemberSpec): ReadonlyArray<string> => {
	switch (m.kind) {
		case "derived":
			return ["TaskCount"]
		case "family":
			return (m.relation === "Order" || m.relation === "Cart") && m.op === "insert"
				? [m.relation, sequenceMembers[m.relation]]
				: m.op === "delete" && isFamilyOwner(m.relation)
					? [m.relation, familyMemberRelation(m.relation)]
					: [m.relation]
		case "appended":
			return [m.owner, countedMembers[m.owner]]
		case "array":
		case "widened":
		case "query":
			return [m.relation]
	}
}

/** The relations the clerk's write list names: no family's member, so an owner's nested insert is outside it. */
const clerkWrites: ReadonlyArray<string> = ["Task", "Budget", "Order", "Cart", "Pool", "Bin"]

/** One case: at most one fault, then its ChangeSet, then, where its level is Work, its application. */
const caseOver = (d: Drawing): CaseSpec => {
	const aimedFault = Arr.findFirst(changeSetFaults, (f) => d.aimed(f))
	const fault = Option.isSome(aimedFault)
		? d.choose([aimedFault.value])
		: !d.aiming() && d.from([0, 1]) === 1
			? d.choose(changeSetFaults)
			: undefined
	const change = changeOf(d, fault)
	const forced =
		fault === "a role that does not write the relation" ||
		fault === "a parameter left unbound" ||
		fault === "an append to an owner its stratum does not insert" ||
		fault === "an argument naming no parameter" ||
		fault === "a parameter map of a wider type"
	const applies = forced || d.keep("applied")
	if (!applies || levelOf(change) !== "Work" || (fault !== undefined && !forced)) {
		return { change, apply: undefined, fault }
	}
	d.note("applied")
	const free = freeParams(change)
	const writes = Arr.flatMap(builtsOf(change), (b) => Arr.flatMap(b.members, memberWrites))
	const clerkly = Arr.every(writes, (w) => Arr.contains(clerkWrites, w))
	const roleFault =
		fault === "a role that does not write the relation" && Arr.isReadonlyArrayNonEmpty(writes)
	const role: RoleName = roleFault
		? clerkly
			? "Reader"
			: d.from(["Reader", "Clerk"] as const)
		: clerkly && d.keep("a partial write list")
			? "Clerk"
			: "Writer"
	if (role === "Clerk") {
		d.note("a partial write list")
	}
	const entries =
		fault === "a parameter left unbound"
			? free.slice(1)
			: fault === "an argument naming no parameter" || fault === "a parameter map of a wider type"
				? [...free, ["x", plainNumber] as const]
				: free
	return {
		change,
		apply: {
			role,
			args: { kind: fault === "a parameter map of a wider type" ? "variable" : "record", entries }
		},
		fault
	}
}

/** The source of a case's ChangeSet and its application, with the names it uses. */
class Rendering {
	readonly uses = new Set<
		| "Logic"
		| "Num"
		| "Type"
		| "Money"
		| "int8"
		| Level
		| RelName
		| FamilyRel
		| "Kind"
		| "TaskCount"
		| "Cents"
		| "Bit"
		| "Flag"
		| RoleName
		| "plain"
		| "bigintOf"
	>()

	lit(l: Lit): string {
		if (l === plainString) {
			this.uses.add("plain")
		}
		if (l === wideBigint) {
			this.uses.add("bigintOf")
		}
		if (Str.startsWith("toCents(")(l.text)) {
			this.uses.add("Cents")
		}
		if (Str.startsWith("Money.")(l.text)) {
			this.uses.add("Money")
		}
		if (Str.startsWith("Bit.")(l.text)) {
			this.uses.add("Bit")
			this.uses.add("Flag")
		}
		return l.text
	}

	fact(f: ReadonlyArray<readonly [string, Lit]>): string {
		return `{ ${Arr.join(
			Arr.map(f, ([n, l]) => `${n}: ${this.lit(l)}`),
			", "
		)} }`
	}

	familyFact(f: FamilyFact): string {
		return `{ ${Arr.join(
			Arr.map(
				f,
				([n, x]) =>
					`${n}: ${
						x.kind === "value"
							? this.lit(x.lit)
							: `[${Arr.join(
									Arr.map(x.rows, (row) => this.familyFact(row)),
									", "
								)}]`
					}`
			),
			", "
		)} }`
	}

	term(t: HeadTerm): string {
		switch (t.kind) {
			case "var":
				return `s.${t.field}`
			case "param":
				return t.name
			case "literal":
				return this.lit(t.lit)
			case "exact":
				this.uses.add("Num")
				return `Num.add(s.${t.field}, ${t.param})`
			case "narrowed":
				this.uses.add("Logic")
				this.uses.add("Num")
				this.uses.add("Type")
				this.uses.add("int8")
				return `Logic.when(Num.within(Num.add(s.${t.field}, ${t.param}), -9223372036854775808n, 9223372036854775807n), (g) => Type.cast(g, int8), s.${t.field})`
		}
	}

	/** The members a part's call passes: its facts, enumerated, or its description. */
	part(p: Part): string {
		this.uses.add(p.kind === "derived" ? "TaskCount" : p.relation)
		switch (p.kind) {
			case "array":
				return `[${Arr.join(
					Arr.map(p.facts, (f) => this.fact(f)),
					", "
				)}]`
			case "widened":
				return `widen(${p.relation}, [${Arr.join(
					Arr.map(p.facts, (f) => this.fact(f)),
					", "
				)}])`
			case "family":
				return `[${Arr.join(
					Arr.map(p.facts, (f) => this.familyFact(f)),
					", "
				)}]`
			case "derived":
				return "[]"
			case "query": {
				const params = Arr.map(p.params, (param) => {
					if (param.field === undefined) {
						this.uses.add("int8")
					}
					return `const ${param.name} = param(${jsonText(param.name)}, ${param.field === undefined ? "int8" : `${p.relation}.fields.${param.field}`}); `
				})
				const record = (fields: ReadonlyArray<readonly [string, HeadTerm]>): string =>
					`{ ${Arr.join(
						Arr.map(fields, ([n, t]) => `${n}: ${this.term(t)}`),
						", "
					)} }`
				return `query(Work).rule((r) => { const s = v(${p.relation}, "s"); ${Arr.join(params, "")}return r.match(${p.relation}, ${record(p.match)}).find(${record(p.head)}) })`
			}
		}
	}

	member(m: MemberSpec): string {
		return m.kind === "appended"
			? Arr.join(
					Arr.map(insertParts(m), (p) => `.insert(${partName(p)}, ${this.part(p)})`),
					""
				)
			: `.${m.op}(${partName(m)}, ${this.part(m)})`
	}

	call(c: Call): string {
		return c.kind === "member"
			? this.member(c.member)
			: `.insertAll({ ${Arr.join(
					Arr.map(c.entries, (e) => `${partName(e.part)}: ${this.part(e.part)}`),
					", "
				)} })`
	}

	read(rd: ReadSpec): string {
		if (rd.kind === "derived") {
			this.uses.add("TaskCount")
			this.uses.add("Reports")
			return `.read(${jsonText(rd.name)}, (delta) => query(Reports).rule((r) => r.match(delta.${rd.source}(TaskCount), {}).find({})))`
		}
		this.uses.add(rd.relation)
		const source = rd.source === "state" ? rd.relation : `delta.${rd.source}(${rd.relation})`
		const bound = Arr.join(
			Arr.map(rd.fields, (f) => `${f}: x.${f}`),
			", "
		)
		const head =
			rd.fold === "none" ? bound : rd.fold === "keyed" ? "n: r.count()" : `${bound}, n: r.count()`
		return `.read(${jsonText(rd.name)}, (${rd.source === "state" ? "" : "delta"}) => query(Work).rule((r) => { const x = v(${source}, "x"); return r.match(${source}, { ${bound} }).find({ ${head} }) }))`
	}

	change(c: ChangeSpec): string {
		if (c.kind !== "built") {
			return `ChangeSet.${c.kind}(${this.change(c.a)}, ${this.change(c.b)})`
		}
		this.uses.add(c.level)
		const bind = c.bind === undefined ? "" : `.bind(${this.args(c.bind)})`
		return `ChangeSet.empty(${c.level})${Arr.join(
			Arr.map(callsOf(c), (call) => this.call(call)),
			""
		)}${Arr.join(
			Arr.map(c.reads, (rd) => this.read(rd)),
			""
		)}${bind}`
	}

	args(a: Argument): string {
		return a.kind === "value"
			? this.lit(a.lit)
			: `{ ${Arr.join(
					Arr.map(a.entries, ([n, l]) => `${n}: ${this.lit(l)}`),
					", "
				)} }`
	}
}

const levels = { Work, Reports, Other, Twin } as const
const closedRelations = { ...relations, Kind } as const
const familyRelations = { Order, Line, Cart, Entry, Pool, Item, Bin, Chip, Book, Node } as const

/** A family member's fact as the facade takes it: each value, and each nested row's fact in its place. */
const familyFactValue = (f: FamilyFact): Readonly<Record<string, unknown>> =>
	Rec.fromEntries(
		Arr.map(
			f,
			([n, x]) => [n, x.kind === "value" ? x.lit.value : Arr.map(x.rows, familyFactValue)] as const
		)
	)

/** The engine's reading of a ChangeSet: the same construct, built by the facade and the query builder's view. */
const buildChange = (c: ChangeSpec): unknown => {
	if (c.kind !== "built") {
		return c.kind === "union"
			? changeSetOver.union(buildChange(c.a), buildChange(c.b))
			: changeSetOver.sequence(buildChange(c.a), buildChange(c.b))
	}
	const withMembers = Arr.reduce(callsOf(c), changeSetOver.empty(levels[c.level]), (cs, call) =>
		call.kind === "insertAll"
			? cs.insertAll(
					Rec.fromEntries(
						Arr.map(call.entries, (e) => [partName(e.part), partInput(e.part)] as const)
					)
				)
			: Arr.reduce(
					call.member.kind === "appended" ? insertParts(call.member) : [call.member],
					cs,
					(at, p) => written(at, p.op, partRelation(p), partInput(p))
				)
	)
	const withReads = Arr.reduce(c.reads, withMembers, (cs, rd) =>
		cs.read(rd.name, (delta: DeltaValue) => readQuery(rd, delta))
	)
	return c.bind === undefined ? withReads : withReads.bind(argumentValue(c.bind))
}

/** The relation value a part names. */
const partRelation = (p: Part): unknown =>
	p.kind === "derived"
		? TaskCount
		: p.kind === "family"
			? familyRelations[p.relation]
			: closedRelations[p.relation]

/** The members a part passes, as the facade takes them: its facts, enumerated, or its query. */
const partInput = (p: Part): MemberInput => {
	const facts = (f: ReadonlyArray<readonly [string, Lit]>) =>
		Rec.fromEntries(Arr.map(f, ([n, l]) => [n, l.value] as const))
	switch (p.kind) {
		case "array":
		case "widened":
			return Arr.map(p.facts, facts)
		case "query":
			return describedQuery(p)
		case "family":
			return Arr.map(p.facts, familyFactValue)
		case "derived":
			return []
	}
}

/** The value an argument passes: its record of values by name, or the value that is no record. */
const argumentValue = (a: Argument): unknown =>
	a.kind === "value"
		? a.lit.value
		: Rec.fromEntries(Arr.map(a.entries, ([n, l]) => [n, l.value] as const))

/** A ChangeSet with one more member, written by `op`. */
const written = (
	cs: ReturnType<typeof changeSetOver.empty>,
	op: Op,
	target: unknown,
	source: MemberInput
): ReturnType<typeof changeSetOver.empty> =>
	op === "insert"
		? cs.insert(target, source)
		: op === "delete"
			? cs.delete(target, source)
			: cs.put(target, source)

/** The fields' descriptors of each written relation, which a parameter is declared by. */
const descriptors: { readonly [R in RelName]: Readonly<Record<string, unknown>> } = {
	Task: Task.fields,
	Budget: Budget.fields,
	Ticket: Ticket.fields,
	Pair: Pair.fields,
	Ledger: Ledger.fields,
	Tag: Tag.fields
}

const describedQuery = (m: Extract<MemberSpec, { readonly kind: "query" }>) =>
	queryOver(Work).rule((r: RuleValue) => {
		const target = relations[m.relation]
		const s = varsOver(target, "s")
		const params = new Map(
			Arr.map(
				m.params,
				(p) =>
					[
						p.name,
						paramValue(p.name, p.field === undefined ? int8 : descriptors[m.relation][p.field])
					] as const
			)
		)
		const term = (t: HeadTerm): unknown => {
			switch (t.kind) {
				case "var":
					return s[t.field]
				case "param":
					return params.get(t.name)
				case "literal":
					return t.lit.value
				case "exact":
					return computeCore.add(s[t.field], params.get(t.param))
				case "narrowed":
					return computeCore.when(
						computeCore.within(
							computeCore.add(s[t.field], params.get(t.param)),
							-9223372036854775808n,
							9223372036854775807n
						),
						(g: unknown) => computeCore.cast(g, int8),
						s[t.field]
					)
			}
		}
		const record = (fields: ReadonlyArray<readonly [string, HeadTerm]>) =>
			Rec.fromEntries(Arr.map(fields, ([n, t]) => [n, term(t)] as const))
		return r.match(target, record(m.match)).find(record(m.head))
	})

const readQuery = (rd: ReadSpec, delta: DeltaValue): unknown =>
	rd.kind === "derived"
		? queryOver(Reports).rule((r: RuleValue) =>
				r
					.match(rd.source === "added" ? delta.added(TaskCount) : delta.removed(TaskCount), {})
					.find({})
			)
		: relationRead(rd, delta)

const relationRead = (
	rd: Extract<ReadSpec, { readonly kind: "relation" }>,
	delta: DeltaValue
): unknown =>
	queryOver(Work).rule((r: RuleValue) => {
		const target = relations[rd.relation]
		const source =
			rd.source === "state"
				? target
				: rd.source === "added"
					? delta.added(target)
					: delta.removed(target)
		const x = varsOver(source, "x")
		const bound = Rec.fromEntries(Arr.map(rd.fields, (f) => [f, x[f]] as const))
		const head =
			rd.fold === "none"
				? bound
				: rd.fold === "keyed"
					? { n: r.count() }
					: { ...bound, n: r.count() }
		return r.match(source, bound).find(head)
	})

/** What a refused case's directive claims: a Refusal the types name, or a structural refusal in the engine's words. */
type Claim =
	| { readonly kind: "refusal"; readonly refusal: ChangeSetRefusal }
	| { readonly kind: "prose"; readonly why: string }

const oneLine = (text: string): string => Arr.join(Str.split(text, "\n"), " ")

/**
 * The Refusal the types name for a family write the engine's front end cannot plan, by the capability it states
 * (write/frontend/compile.ts); none for any other.
 */
const unplannedOf = (capability: string): ChangeSetRefusal | undefined =>
	Str.includes("a sequence's member is written under its owner")(capability)
		? "a sequence's member is written under its owner: nest it in order at the owner's count field"
		: Str.includes("a tree is rewritten whole")(capability)
			? "a tree is rewritten whole: insert its root with the whole tree nested"
			: Str.includes("both a family's member and a sequence's owner")(capability)
				? "a family's member that owns a sequence is written by inserting its owner with its rows nested"
				: Str.startsWith("a delete of")(capability) &&
					  Str.includes("an immutable owner's family is fixed")(capability)
					? "an immutable owner's family is fixed when its owner is inserted: declare the owner mutable to change it"
					: Str.includes("appending to an owner this stratum does not insert")(capability)
						? "an immutable owner's family takes an append only beside an insert of its owner in the same stratum: insert the owner with it, or declare it mutable"
						: Str.startsWith("family members written in more than one stratum")(capability)
							? "a ChangeSet writes a family's members in one stratum: each stratum's family statements are proved against one stratum's edits alone"
							: undefined

/** The Refusals the ChangeSet facade, its compilation and its binding name (refusalNotes). */
const changeSetRefusalMessages: ReadonlySet<string> = new Set(Rec.keys(refusalNotes))

/** Whether a named refusal is one the ChangeSet facade, its compilation or its binding names. */
const isChangeSetRefusal = (refusal: string): refusal is ChangeSetRefusal =>
	changeSetRefusalMessages.has(refusal)

/** The Refusal the types name for the engine's reason, the call a repeated read-back name meets telling which. */
const claimOf = (reason: CompileReason, spec: CaseSpec): Claim => {
	if (reason._tag === "Refused" && isChangeSetRefusal(reason.refusal)) {
		return { kind: "refusal", refusal: reason.refusal }
	}
	if (reason._tag === "MalformedDescription") {
		const what = compileReasonText(reason)
		return Str.startsWith("one query under each read-back name")(what)
			? {
					kind: "refusal",
					refusal:
						spec.change.kind === "built"
							? "a read-back name reads one query: this ChangeSet already reads this name, over rows of another type"
							: "a read-back name reads one query: the ChangeSets read one name over rows of two types"
				}
			: Str.includes("closed relation")(what) || Str.includes("derived relation")(what)
				? {
						kind: "refusal",
						refusal:
							"a ChangeSet writes only the ordinary relations of its schema and the world relations its role writes"
					}
				: Str.includes("levels of one schema")(what)
					? { kind: "refusal", refusal: "the ChangeSets' schemas are not levels of one another" }
					: Str.startsWith("a literal of")(what)
						? { kind: "refusal", refusal: "the query's head is not a fact of the relation" }
						: { kind: "prose", why: `the engine: ${oneLine(what)}` }
	}
	if (reason._tag === "UnstatedKey") {
		return {
			kind: "refusal",
			refusal:
				"a put or a delete names its rows by their key, and no fact states a key field grizzle writes: key the relation by fields its caller writes"
		}
	}
	if (reason._tag === "UnsupportedOperation") {
		const refusal = unplannedOf(compileReasonText(reason))
		if (refusal !== undefined) {
			return { kind: "refusal", refusal }
		}
	}
	if (reason._tag === "DescribedHeadingMismatch") {
		return reason.mismatch.kind === "type"
			? {
					kind: "refusal",
					refusal:
						"a member's head writes each field at its type: an exact value re-enters a plain field only by Type.cast"
				}
			: { kind: "refusal", refusal: "the query's head is not a fact of the relation" }
	}
	if (reason._tag === "FoldOverProjection") {
		return {
			kind: "refusal",
			refusal: unkeyedAggregateRefusals[reason.aggregate]
		}
	}
	if (reason._tag === "OutsideRole") {
		return {
			kind: "refusal",
			refusal: "a ChangeSet writes only relations its role's write list names"
		}
	}
	return { kind: "prose", why: `the engine: ${reason._tag}` }
}

/** What the engine admitted of a case: its free parameters, writes, read-backs and level, as the program spells them. */
interface Admitted {
	readonly params: ReadonlyArray<readonly [string, string]>
	readonly writes: ReadonlyArray<string>
	readonly reads: ReadonlyArray<readonly [string, string]>
	/** Each relation a member writes, with the fields its caller writes and those an addition of it holds. */
	readonly rows: ReadonlyArray<RowShape>
	/** Its array members, as the engine's Description holds them: each one's relation and op. */
	readonly arrays: ReadonlyArray<{ readonly relation: string; readonly op: Op }>
	/** Whether its call takes an input: none where its program declares no parameter and holds no array member. */
	readonly input: "none" | "given"
}

/** A written relation's caller-written fields (Addition) and the fields its addition in the schema holds (AdditionIn). */
interface RowShape {
	readonly relation: string
	readonly written: ReadonlyArray<string>
	readonly addition: ReadonlyArray<string>
}

/**
 * The row shape of `name`, read off the engine's law model: its fields a caller states (isCarried), and of those, an
 * addition's: with the count field of each sequence it owns, at which its members nest. A tree's root states its root fields; its nesting supplies them, and
 * the drawn parent, to the nodes below it only.
 */
const rowShapeOf = (laws: ReturnType<typeof writeOver>["laws"], name: string): RowShape => {
	const relation = laws.relations.get(name)
	if (relation === undefined) {
		throw new Error(`the law model holds no relation ${name}, which a member writes`)
	}
	const heading = relation.relation.heading
	const written = Arr.map(Arr.filter(heading, isCarried), (f) => f.name)
	return {
		relation: name,
		written,
		addition: [
			...written,
			...Arr.flatMap(laws.families, (f) =>
				f.owner.name === name && isSequence(f) ? [f.count.name] : []
			)
		]
	}
}

/**
 * Where a refusal lands: the ChangeSet's one line, its workload's, as a member of its applying role's, or its call's,
 * through its handle's once.
 */
type Site = "change" | "workload" | "call"

/** The engine's verdict on a case: admitted, or refused at its site with its claim. */
type Verdict =
	| { readonly kind: "admitted"; readonly admitted: Admitted }
	| {
			readonly kind: "refused"
			readonly at: Site
			readonly claim: Claim
	  }

/**
 * The host type a value of the engine's type has, as the program spells it: a pattern's text the inference of its
 * source, as its field's host type is (text/field.ts str.regex); natural's, a count's, the bigint it is unbranded.
 */
const hostText = (t: ScalarType): string => {
	const named = t.domain
	if (named !== undefined) {
		return named.name === "Cents" || named.name === "Id"
			? `Infer<typeof ${named.name}>`
			: named.name === "natural"
				? "bigint"
				: `unknown /* ${named.name} */`
	}
	switch (t.carrier) {
		case "int2":
		case "int4":
		case "float4":
		case "float8":
			return "number"
		case "int8":
		case "exactInteger":
			return "bigint"
		case "numeric":
			return "Numeric"
		case "money":
		case "exactMoney":
			return "Money"
		case "bool":
			return "boolean"
		case "uuid":
			return "Uuid"
		case "date":
			return "CalendarDate"
		case "inet":
			return "Inet"
		case "cidr":
			return "Cidr"
		case "text":
			return typeof t.text === "string"
				? "string"
				: Arr.join(
						Arr.map(
							t.text.patterns,
							(p) => `RegexInfer<${jsonText(p.source)}, ${jsonText(p.flags)}>`
						),
						" & "
					)
		case "sha256":
		case "bytes":
			return "Uint8Array<ArrayBuffer>"
		case "code":
			return Arr.join(
				Arr.map(t.roster.handles, (h) => jsonText(h)),
				" | "
			)
		case "bits":
			return `BitsOf<typeof ${t.roster.closed}>`
		case "variant":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
			return `unknown /* ${t.carrier} */`
	}
}

/**
 * The ParamType a parameter of the engine's type has, as the program spells it: a closed id's domain is its handles,
 * each branded by its roster, and its language the handles alone; a declared domain is its base's under its name and
 * its language its host type, its key's mint's (types/fields/field.ts Domain); any other's language is its domain.
 */
const paramText = (t: ScalarType): string => {
	const b = baseOf(t)
	const named = t.domain
	if (named !== undefined && (named.name === "Cents" || named.name === "Id")) {
		return `ParamType<DomainOf<typeof ${named.name}>, ${jsonText(carrierSql[t.carrier])}, ${hostText(t)}>`
	}
	return b.carrier === "code"
		? `ParamType<${Arr.join(
				Arr.map(
					b.roster.handles,
					(h) => `(${jsonText(h)} & Rostered<${jsonText(b.roster.closed)}>)`
				),
				" | "
			)}, "code", ${hostText(t)}>`
		: `ParamType<${hostText(t)}, ${jsonText(carrierSql[t.carrier])}>`
}

const refusedAt = (at: Site, thrown: unknown, spec: CaseSpec): Verdict => ({
	kind: "refused",
	at,
	claim:
		thrown instanceof CompileError
			? claimOf(thrown.reason, spec)
			: { kind: "prose", why: `the host: ${oneLine(messageOf(thrown))}` }
})

/** The artifacts and checked schema a level's ChangeSets compile against, over reality. */
const realityOf = (level: Level) => {
	const artifacts = testArtifacts(levels[level], testCompile)
	if (!artifacts.ok) {
		throw artifacts.error
	}
	return { checked: checking(levels[level]), options: writeOver(artifacts.value) }
}

const roles = { Writer, Clerk, Reader } as const

/** Each level's reality, computed once where a case first reads it: every case compiles its ChangeSet against its level's. */
const realities: { readonly [L in Level]: () => ReturnType<typeof realityOf> } = {
	Work: once(() => realityOf("Work")),
	Reports: once(() => realityOf("Reports")),
	Other: once(() => realityOf("Other")),
	Twin: once(() => realityOf("Twin"))
}

/**
 * The row a delete of `relation` takes, as the program spells it: a tree's root value, its root fields, which name one
 * tree whole (the engine's unit delete matches them, write/delete/unit.ts); any other relation's row as its caller
 * writes it.
 */
const deletedRowText = (relation: string): string => {
	const [root] = Arr.flatMap(realities.Work().options.laws.families, (f) =>
		f.shape.kind === "tree" && f.member.name === relation ? [f.shape.root] : []
	)
	return root === undefined
		? `Addition<typeof ${relation}>`
		: `Pick<Addition<typeof ${relation}>, ${unionOf(Arr.map(root, (r) => r.name))}>`
}

/** The world a role's Db compiles a ChangeSet in: its checked world and its compile options. */
const roleWorldOf = (name: RoleName) => {
	const artifacts = testArtifacts(roles[name], testCompile)
	if (!artifacts.ok) {
		throw artifacts.error
	}
	const world = artifacts.value.world
	if (world.kind !== "role") {
		throw new Error(`${name}'s artifacts hold no role world`)
	}
	return {
		checked: world.checked,
		options: writeOver(artifacts.value)
	}
}

/** Each role's world, computed once where an application first reads it: every application through a role's Db compiles in its role's. */
const roleWorlds: { readonly [R in RoleName]: () => ReturnType<typeof roleWorldOf> } = {
	Writer: once(() => roleWorldOf("Writer")),
	Clerk: once(() => roleWorldOf("Clerk")),
	Reader: once(() => roleWorldOf("Reader"))
}

/** The facts and arguments of an application, bound as a change member's once binds them: the engine's encoding is the oracle. */
const bound = (
	program: CompiledWrite,
	change: unknown,
	args: Readonly<Record<string, unknown>>
) => {
	const parsed = parseChangeSet(change)
	if (parsed === undefined) {
		throw new Error("a ChangeSet the facade built does not parse")
	}
	const members = collectInputs(program.binding.groups, parsed.inputs)
	const params = { ...args, ...Rec.fromEntries([...parsed.values]) }
	return bindWrite(flightOf(servableWrite(program), program.frontend.codes, noAdvice), {
		members,
		params,
		transport: inForce(bindFrame)
	})
}

/**
 * Whether a member fact holds a value outside its column's refinements (oracle/refinement.ts refinedMember): no host
 * check refuses it, and its column's domain refuses it when the ChangeSet applies.
 */
const outsideItsDomain = (laws: ReturnType<typeof writeOver>["laws"], c: ChangeSpec): boolean =>
	Arr.some(builtsOf(c), (b) =>
		Arr.some(b.members, (m) => {
			if (m.kind !== "array" && m.kind !== "widened") {
				return false
			}
			const relation = laws.relations.get(m.relation)
			if (relation === undefined) {
				throw new Error(`the law model holds no relation ${m.relation}, which a member writes`)
			}
			return Arr.some(relation.relation.heading, (f) => {
				const member = refinedMember(f.type, new CompilePatterns())
				return (
					member !== undefined &&
					Arr.some(m.facts, (fact) =>
						Arr.some(fact, ([name, lit]) => name === f.name && !member(lit.value))
					)
				)
			})
		})
	)

/**
 * The array members of a ChangeSet's Description, by relation and op, in its strata's order: what a served call's facts
 * key, one array for each op and relation.
 */
const arraysOf = (
	desc: NonNullable<ReturnType<typeof changeSetDesc>>
): ReadonlyArray<{ readonly relation: string; readonly op: Op }> =>
	Arr.flatMap(desc.strata, (st) =>
		Arr.flatMap(st.members, (m) =>
			m.member.kind !== "array"
				? []
				: m.op === "update"
					? defect("an agreement ChangeSet's update: the agreement writes none")
					: [{ relation: m.relation, op: m.op }]
		)
	)

/**
 * The engine's verdict on one ChangeSet: built, compiled over reality, bound, then, applied, compiled for the applying
 * role, as its workload's member (two array members of one op and relation being one call's facts twice, which generate
 * refuses, UnservedMember `repeated`).
 */
const verdictOf = (spec: CaseSpec): Verdict => {
	const built = Result.try(() => buildChange(spec.change))
	if (Result.isFailure(built)) {
		return refusedAt("change", built.failure, spec)
	}
	const reality = realities[levelOf(spec.change)]()
	const desc = changeSetDesc(built.success)
	if (desc === undefined) {
		throw new Error("a ChangeSet the facade built has no Description")
	}
	const program = compileWrite(reality.checked, desc, reality.options)
	if (!program.ok) {
		return refusedAt(
			spec.fault === "an append to an owner its stratum does not insert" ? "workload" : "change",
			program.error,
			spec
		)
	}
	const arrays = arraysOf(desc)
	if (
		spec.apply !== undefined &&
		Arr.dedupe(Arr.map(arrays, (a) => `${a.op} ${a.relation}`)).length !== arrays.length
	) {
		return {
			kind: "refused",
			at: "workload",
			claim: {
				kind: "refusal",
				refusal:
					"a served ChangeSet's facts hold one array for each op and relation: merge the strata's array members of this op and relation into one"
			}
		}
	}
	const entries =
		spec.apply === undefined || spec.apply.args.kind === "value"
			? freeParams(spec.change)
			: spec.apply.args.entries
	if (
		spec.apply !== undefined &&
		takesNoInput(spec.change, arrays) &&
		Arr.isReadonlyArrayNonEmpty(entries)
	) {
		return {
			kind: "refused",
			at: "call",
			claim: { kind: "prose", why: "a member that takes no input is called with no argument" }
		}
	}
	if (
		spec.apply !== undefined &&
		Result.isFailure(
			readParams(
				"the case's ChangeSet",
				program.value.params,
				Rec.fromEntries(Arr.map(entries, ([n]) => [n, 0] as const))
			)
		)
	) {
		return {
			kind: "refused",
			at: "call",
			claim: { kind: "refusal", refusal: "a parameter map names only its program's parameters" }
		}
	}
	const args = Rec.fromEntries(Arr.map(entries, ([n, l]) => [n, l.value] as const))
	const encoded = bound(program.value, built.success, args)
	if (!encoded.ok) {
		const failure = encoded.error
		if (failure instanceof CompileError) {
			return refusedAt("change", failure, spec)
		}
		if (
			failure._tag === "LiteralBound" ||
			failure._tag === "MessageBound" ||
			failure._tag === "FactsBound"
		) {
			throw new Error(`the engine refuses a drawn ChangeSet's input as too large: ${failure._tag}`)
		}
		const place = failure.place
		return place._tag === "Slot" && Arr.some(freeParams(spec.change), ([n]) => n === place.name)
			? {
					kind: "refused",
					at: "call",
					claim: { kind: "prose", why: `the engine: no value for ${place.name}` }
				}
			: {
					kind: "refused",
					at: "change",
					claim: { kind: "refusal", refusal: "a member fact is not a fact of the relation" }
				}
	}
	if (
		encoded.value.kind !== "invariant-rejected" &&
		Arr.contains(ownerPairingsOf(spec.change), "a put and a nested insert of one owner at one key")
	) {
		throw new Error(
			"the engine binds a put and a nested insert of one owner at one key, two rows at that key it refuses before any SQL"
		)
	}
	if (outsideItsDomain(reality.options.laws, spec.change)) {
		return {
			kind: "refused",
			at: "change",
			claim: { kind: "refusal", refusal: "a member fact is not a fact of the relation" }
		}
	}
	if (encoded.value.kind === "invariant-rejected" && spec.fault === "two facts sharing a key") {
		return {
			kind: "refused",
			at: "change",
			claim: {
				kind: "refusal",
				refusal: "two facts of one relation share a key with different values; a key names one fact"
			}
		}
	}
	if (spec.apply !== undefined) {
		const world = roleWorlds[spec.apply.role]()
		const applied = compileWrite(world.checked, desc, world.options)
		if (!applied.ok) {
			return refusedAt("workload", applied.error, spec)
		}
	}
	if (spec.fault === "a value missing its brand") {
		return {
			kind: "refused",
			at: "change",
			claim: { kind: "refusal", refusal: "the query's head is not a fact of the relation" }
		}
	}
	const free = new Set(Arr.map(freeParams(spec.change), ([n]) => n))
	return {
		kind: "admitted",
		admitted: {
			params: Arr.flatMap(program.value.params, (p) =>
				p.kind === "scalar" && free.has(p.name) ? [[p.name, paramText(p.type)] as const] : []
			),
			writes: Arr.dedupe([
				...Arr.flatMap(desc.strata, (st) => Arr.map(st.members, (m) => m.relation)),
				...Arr.flatMap(program.value.frontend.nested, (n) =>
					Arr.map(n.nesting.reached, (r) => r.family.member.name)
				),
				...Arr.flatMap(program.value.placements, (p) =>
					p.node.kind === "unit" ? Arr.map(p.node.below, (b) => b.relation.name) : []
				)
			]),
			rows: Arr.map(
				Arr.dedupe(
					Arr.flatMap(builtsOf(spec.change), (b) =>
						Arr.flatMap(b.members, (m) =>
							m.kind === "derived"
								? []
								: m.kind === "appended"
									? [m.owner, countedMembers[m.owner]]
									: [m.relation]
						)
					)
				),
				(name) => rowShapeOf(reality.options.laws, name)
			),
			arrays,
			input: takesNoInput(spec.change, arrays) ? "none" : "given",
			reads: Arr.map(
				program.value.frontend.ir.reads,
				(rd) =>
					[
						rd.name,
						`ReadonlyArray<{ ${Arr.join(
							Arr.map(rd.node.heading, (c) => `readonly ${c.name}: ${hostText(c.type)}`),
							"; "
						)} }>`
					] as const
			)
		}
	}
}

/** One drawn case: its source lines, the engine's verdict, the names it uses and what it reached. */
interface ChangeSetCase {
	readonly spec: CaseSpec
	readonly change: string
	readonly args: string
	/** The facts its application's call passes: each array member's own, under its op and relation's name. */
	readonly facts: string
	readonly verdict: Verdict
	/** The verdict on its application's call, which passes `facts` (callVerdictOf). */
	readonly called: Verdict
	/** Its ChangeSet's served calls, admitted with array members of distinct relations (servedOf). */
	readonly served: ReadonlyArray<ServedCall>
	readonly uses: ReadonlySet<string>
	readonly notes: ReadonlySet<ChangeSetNote>
}

/** One served call: the facts it passes, the parameters, and the verdict on it. */
interface ServedCall {
	readonly variant: ServedVariant
	readonly facts: string
	readonly params: string
	readonly verdict: Verdict
}

/** A part whose facts are an array: an array or a widened array of facts, or a family member's facts. */
type ArraySpec =
	| {
			readonly kind: "array" | "widened"
			readonly op: Op
			readonly relation: RelName | "Kind"
			readonly facts: Arr.NonEmptyReadonlyArray<ReadonlyArray<readonly [string, Lit]>>
	  }
	| Extract<Part, { readonly kind: "family" }>

/**
 * A part an array member writes, with the level of the ChangeSet it is a member of, that member, and its stratum's
 * position: one for each stratum before it.
 */
interface ArrayPart {
	readonly level: Level
	readonly member: MemberSpec
	readonly part: ArraySpec
	readonly position: number
}

/**
 * Each built ChangeSet of c with its stratum's position, from `at`: a union aligns its arguments' strata, and a
 * sequence puts the second's after every stratum of the first.
 */
const positionedBuilts = (c: ChangeSpec, at: number): ReadonlyArray<readonly [BuiltSpec, number]> =>
	c.kind === "built"
		? [[c, at]]
		: [
				...positionedBuilts(c.a, at),
				...positionedBuilts(c.b, c.kind === "union" ? at : at + strataOf(c.a).length)
			]

/** The parts of a ChangeSet's array members in its members' order: an appended member's two, every other one's own. */
const arrayPartsOf = (c: ChangeSpec): ReadonlyArray<ArrayPart> =>
	Arr.flatMap(positionedBuilts(c, 0), ([b, position]) =>
		Arr.flatMap(b.members, (member) =>
			Arr.flatMap(
				member.kind === "appended" ? insertParts(member) : [member],
				(part): ReadonlyArray<ArrayPart> =>
					part.kind === "family"
						? [{ level: b.level, member, part, position }]
						: part.kind === "array" || part.kind === "widened"
							? [{ level: b.level, member, part: { ...part, kind: part.kind }, position }]
							: []
			)
		)
	)

/** The ChangeSet c with the member `from` replaced by `to`. */
const withMember = (c: ChangeSpec, from: MemberSpec, to: MemberSpec): ChangeSpec =>
	c.kind === "built"
		? { ...c, members: Arr.map(c.members, (m) => (m === from ? to : m)) }
		: { ...c, a: withMember(c.a, from, to), b: withMember(c.b, from, to) }

/** One op's array parts by relation, in its members' order. */
interface OpGroup {
	readonly op: string
	readonly relations: Arr.NonEmptyReadonlyArray<
		readonly [string, Arr.NonEmptyReadonlyArray<ArrayPart>]
	>
}

/**
 * A ChangeSet's array parts by op, then relation, in its members' order: the engine holds one relation's array members
 * of one op in one stratum as one member, whose facts are all of theirs.
 */
const arrayGroupsOf = (c: ChangeSpec): ReadonlyArray<OpGroup> => {
	const parts = arrayPartsOf(c)
	return Arr.flatMap(Arr.dedupe(Arr.map(parts, (p) => p.part.op)), (op) => {
		const relations = Rec.toEntries(
			Arr.groupBy(
				Arr.filter(parts, (p) => p.part.op === op),
				(p) => partName(p.part)
			)
		)
		return Arr.isReadonlyArrayNonEmpty(relations) ? [{ op, relations }] : []
	})
}

/** Whether `relation` is one of the relations a drawn member writes, whose fields `fieldsOf` holds. */
const isRelName = (relation: string): relation is RelName =>
	Arr.some(relNames, (r) => r === relation)

/** Whether a value is written as one literal, which the types read at its literal type: no constructor's call. */
const isLiteral = (lit: Lit): boolean => !Str.includes("(")(lit.text)

/**
 * Whether one op's array parts of `relation`, one array in a served call's facts, hold two facts of one key that differ
 * at a field both write as one literal: the key law FactsCheck reads of an insert's or a put's written-out array
 * (MemberCheck, types/schema relation.ts ConflictsAtKey), where each member's own array, or a widened one, showed it
 * none. A delete's facts are judged at no key (DeletedCheck), as the engine judges them, and a family's facts are none
 * of it.
 */
const literalConflict = (relation: string, parts: ReadonlyArray<ArrayPart>): boolean => {
	if (!isRelName(relation)) {
		return false
	}
	const keys = Arr.filter(fieldsOf[relation], (f) => f.key)
	const facts = Arr.flatMap(parts, ({ part }) => (part.kind === "family" ? [] : part.facts))
	const valueAt = (fact: ReadonlyArray<readonly [string, Lit]>, field: string) =>
		Arr.findFirst(fact, ([name]) => name === field)
	const keyOf = (fact: ReadonlyArray<readonly [string, Lit]>): Option.Option<string> =>
		Option.map(
			Option.all(
				Arr.map(keys, (k) =>
					valueAt(fact, k.name).pipe(
						Option.map(([, lit]) => lit),
						Option.filter(isLiteral)
					)
				)
			),
			(lits) =>
				Arr.join(
					Arr.map(lits, (lit) => lit.text),
					","
				)
		)
	return Arr.some(facts, (a, i) =>
		Arr.some(Arr.drop(facts, i + 1), (b) => {
			const ka = keyOf(a)
			const kb = keyOf(b)
			return (
				Option.isSome(ka) &&
				Option.isSome(kb) &&
				ka.value === kb.value &&
				Arr.some(a, ([name, lit]) =>
					Option.match(valueAt(b, name), {
						onNone: () => false,
						onSome: ([, other]) => isLiteral(lit) && isLiteral(other) && lit.text !== other.text
					})
				)
			)
		})
	)
}

/** Each op's relations a ChangeSet's array parts write, as `op relation` texts. */
const groupKeys = (groups: ReadonlyArray<OpGroup>): ReadonlyArray<string> =>
	Arr.flatMap(groups, (g) => Arr.map(g.relations, ([relation]) => `${g.op} ${relation}`))

/**
 * A call's facts as the program writes them: under each op of `of`, each relation's array of its parts' facts, under
 * its name, `besideFirst` beside the first op's relations and `beside` beside the ops.
 */
const factsText = (
	rendering: Rendering,
	of: ReadonlyArray<OpGroup>,
	besideFirst: ReadonlyArray<string>,
	beside: ReadonlyArray<string>
): string => {
	const relationsText = (
		relations: ReadonlyArray<readonly [string, Arr.NonEmptyReadonlyArray<ArrayPart>]>,
		besideThem: ReadonlyArray<string>
	): string =>
		`{ ${Arr.join(
			[
				...Arr.map(
					relations,
					([relation, parts]) =>
						`${relation}: [${Arr.join(
							Arr.flatMap(parts, ({ part }) =>
								part.kind === "family"
									? Arr.map(part.facts, (f) => rendering.familyFact(f))
									: Arr.map(part.facts, (f) => rendering.fact(f))
							),
							", "
						)}]`
				),
				...besideThem
			],
			", "
		)} }`
	return `{ ${Arr.join(
		[
			...Arr.map(
				of,
				(g, i) => `${g.op}: ${relationsText(g.relations, i === 0 ? besideFirst : [])}`
			),
			...beside
		],
		", "
	)} }`
}

/**
 * The verdict on a call that passes a case's array facts as built (factsText over its groups), the one rule a served
 * call and the case's application call are both judged by: where two facts of one relation an insert or a put passes
 * share a literal key with different literal values (literalConflict), refused at the call by the key law, as the
 * types refuse the call and the engine refuses its binding, when the ChangeSet is admitted or the engine refuses the
 * call for a reason no type names (a parameter left unbound, which its binding meets before the key): the call's line
 * then prints the key law's refusal beside the other, so the line is claimed by the refusal it prints; the ChangeSet's
 * verdict otherwise.
 */
const callVerdictOf = (groups: ReadonlyArray<OpGroup>, verdict: Verdict): Verdict =>
	(verdict.kind === "admitted" || (verdict.at === "call" && verdict.claim.kind === "prose")) &&
	Arr.some(
		groups,
		(g) =>
			g.op !== "delete" &&
			Arr.some(g.relations, ([relation, parts]) => literalConflict(relation, parts))
	)
		? {
				kind: "refused",
				at: "call",
				claim: {
					kind: "refusal",
					refusal:
						"two facts of one relation share a key with different values; a key names one fact"
				}
			}
		: verdict

/**
 * The served calls of an admitted ChangeSet whose array members are of distinct ops and relations, as a served workload
 * holds one (two of one op and relation are refused at generate), one of each variant (servedVariants). The facts a call
 * passes are its parts' own, under each op each relation's under its name, every array written as an array; the
 * parameters, those the ChangeSet leaves free.
 */
const servedOf = (
	spec: CaseSpec,
	admitted: Admitted,
	rendering: Rendering
): ReadonlyArray<ServedCall> => {
	const keys = Arr.map(admitted.arrays, (a) => `${a.op} ${a.relation}`)
	const groups = arrayGroupsOf(spec.change)
	if (!Arr.isReadonlyArrayNonEmpty(groups) || Arr.dedupe(keys).length !== keys.length) {
		return []
	}
	const drawn = groupKeys(groups)
	if (drawn.length !== keys.length || !Arr.every(drawn, (k) => keys.includes(k))) {
		throw new Error(
			`the engine's array members ${Arr.join(keys, ", ")} are not the drawn ChangeSet's ${Arr.join(drawn, ", ")}`
		)
	}
	const params = rendering.args({ kind: "record", entries: freeParams(spec.change) })
	const factsOf = (
		of: ReadonlyArray<OpGroup>,
		besideFirst: ReadonlyArray<string>,
		beside: ReadonlyArray<string>
	): string => factsText(rendering, of, besideFirst, beside)
	const asBuilt: ServedCall = {
		variant: "as built",
		facts: factsOf(groups, [], []),
		params,
		verdict: { kind: "admitted", admitted }
	}
	const called = callVerdictOf(groups, asBuilt.verdict)
	if (called.kind === "refused") {
		return [{ ...asBuilt, verdict: called }]
	}
	const kept = Arr.tailNonEmpty(groups)
	const leftOut: ServedCall = {
		variant: "an op left out",
		facts: factsOf(kept, [], []),
		params,
		verdict: {
			kind: "refused",
			at: "call",
			claim: {
				kind: "prose",
				why: "a served ChangeSet's facts state each of its array members, [] for none, never one left out"
			}
		}
	}
	const first = Arr.headNonEmpty(groups)
	const extra = Arr.findFirst(
		relNames,
		(r) => !Arr.some(first.relations, ([relation]) => relation === r)
	)
	const extraCall: ReadonlyArray<ServedCall> = Option.isSome(extra)
		? [
				{
					variant: "an extra relation",
					facts: factsOf(groups, [`${extra.value}: []`], []),
					params,
					verdict: {
						kind: "refused",
						at: "call",
						claim: {
							kind: "refusal",
							refusal:
								"a served ChangeSet's facts name, under each op, only the relations of its array members of that op"
						}
					}
				}
			]
		: []
	const ops: ReadonlyArray<Op> = ["insert", "delete", "put"]
	const extraOp = Arr.findFirst(ops, (op) => !Arr.some(groups, (g) => g.op === op))
	const extraOpCall: ReadonlyArray<ServedCall> = Option.isSome(extraOp)
		? [
				{
					variant: "an extra op",
					facts: factsOf(groups, [], [`${extraOp.value}: {}`]),
					params,
					verdict: {
						kind: "refused",
						at: "call",
						claim: {
							kind: "refusal",
							refusal:
								"a served ChangeSet's facts name only the ops of its array members: insert, put and delete"
						}
					}
				}
			]
		: []
	const target = Arr.findFirst(
		arrayPartsOf(spec.change),
		(p) => p.member.kind === "array" || p.member.kind === "widened"
	)
	const bogusCall: ReadonlyArray<ServedCall> = Option.match(target, {
		onNone: () => [],
		onSome: ({ member }) => {
			if (member.kind !== "array" && member.kind !== "widened") {
				return []
			}
			const [head, ...tail] = member.facts
			const bogus: MemberSpec = { ...member, facts: [[...head, ["bogus", plainNumber]], ...tail] }
			const change = withMember(spec.change, member, bogus)
			const engine = verdictOf({
				change,
				apply: undefined,
				fault: "a fact with a field its relation lacks"
			})
			return [
				{
					variant: "a fact with a field its relation lacks",
					facts: factsOf(arrayGroupsOf(change), [], []),
					params,
					verdict: engine.kind === "refused" ? { ...engine, at: "call" } : engine
				}
			]
		}
	})
	return [asBuilt, leftOut, ...extraCall, ...extraOpCall, ...bogusCall]
}

interface Drawn {
	readonly spec: CaseSpec
	readonly reached: ReadonlySet<ChangeSetFeature>
}

/**
 * The read-back a compile of `spec`'s ChangeSet refuses as crossing statements (ReadBackCrossesStatements), over
 * reality or as its applying role's workload member; none where no compile refuses one so. Where a statement makes a
 * delta is the schedule's (write/schedule/plan.ts placeReadBacks), which no type sees.
 */
const crossingRead = (spec: CaseSpec): string | undefined => {
	const built = Result.try(() => buildChange(spec.change))
	const desc = Result.isFailure(built) ? undefined : changeSetDesc(built.success)
	if (desc === undefined) {
		return undefined
	}
	const reality = realities[levelOf(spec.change)]()
	const worlds = spec.apply === undefined ? [] : [roleWorlds[spec.apply.role]()]
	for (const world of [reality, ...worlds]) {
		const compiled = compileWrite(world.checked, desc, world.options)
		if (!compiled.ok && compiled.error.reason._tag === "ReadBackCrossesStatements") {
			return compiled.error.reason.read
		}
	}
	return undefined
}

/** `change` without its read-back `name`. */
const withoutRead = (change: ChangeSpec, name: string): ChangeSpec =>
	change.kind === "built"
		? { ...change, reads: Arr.filter(change.reads, (r) => r.name !== name) }
		: { ...change, a: withoutRead(change.a, name), b: withoutRead(change.b, name) }

/** The features a read-back reaches (readOf). */
const readFeatures = (read: ReadSpec): ReadonlyArray<ChangeSetFeature> =>
	read.kind === "derived"
		? []
		: [
				read.source === "added"
					? "read-back of added facts"
					: read.source === "removed"
						? "read-back of removed facts"
						: "read-back of the state",
				...(read.fold === "keyed" ? ["a keyed fold" as const] : [])
			]

/**
 * A drawn case with every read-back a compile refuses as crossing statements left out, and the features its read-backs
 * reach read again from those it keeps: the types judge no statement's place, so the agreement holds no such case.
 */
const settled = (drawnCase: Drawn): Drawn => {
	const read = crossingRead(drawnCase.spec)
	if (read === undefined) {
		return drawnCase
	}
	const spec = { ...drawnCase.spec, change: withoutRead(drawnCase.spec.change, read) }
	const kept = Arr.flatMap(builtsOf(spec.change), (b) => Arr.flatMap(b.reads, readFeatures))
	const dropped = Arr.flatMap(builtsOf(drawnCase.spec.change), (b) =>
		Arr.flatMap(b.reads, readFeatures)
	)
	return settled({
		spec,
		reached: new Set([
			...Arr.filter([...drawnCase.reached], (f) => !Arr.contains(dropped, f)),
			...kept
		])
	})
}

/** A case drawn aimed at the features `aim` names: none for a plain draw. */
const drawnGen =
	(aim: ReadonlySet<ChangeSetFeature>): Gen<Drawn> =>
	(source) => {
		const d = new Drawing(source, source.draw(swarm(swarmedFeatures)), aim)
		return settled({ spec: caseOver(d), reached: d.reached })
	}

const caseOf = ({ spec, reached }: Drawn): ChangeSetCase => {
	const rendering = new Rendering()
	const change = rendering.change(spec.change)
	const args = spec.apply === undefined ? "" : rendering.args(spec.apply.args)
	const groups = arrayGroupsOf(spec.change)
	const facts = Arr.isReadonlyArrayNonEmpty(groups) ? factsText(rendering, groups, [], []) : "{}"
	if (spec.apply !== undefined) {
		rendering.uses.add(spec.apply.role)
	}
	const verdict = verdictOf(spec)
	const called = callVerdictOf(groups, verdict)
	const served = verdict.kind === "admitted" ? servedOf(spec, verdict.admitted, rendering) : []
	const notes = new Set<ChangeSetNote>(reached)
	if (spec.apply !== undefined && verdict.kind === "admitted" && called.kind === "refused") {
		notes.add("a key conflict at the application's call")
	}
	for (const call of served) {
		notes.add(`served: ${call.variant}`)
		if (call.verdict.kind === "refused" && call.verdict.claim.kind === "refusal") {
			notes.add(refusalNotes[call.verdict.claim.refusal])
		}
	}
	if (verdict.kind === "admitted") {
		notes.add("admitted")
	} else {
		notes.add("refused")
		notes.add(
			verdict.claim.kind === "refusal"
				? refusalNotes[verdict.claim.refusal]
				: "refused: structurally"
		)
	}
	for (const b of builtsOf(spec.change)) {
		for (const m of b.members) {
			notes.add(m.kind === "appended" ? "insert" : m.op)
		}
	}
	for (const pairing of ownerPairingsOf(spec.change)) {
		notes.add(pairing)
	}
	return { spec, change, args, facts, verdict, called, served, uses: rendering.uses, notes }
}

/**
 * The faults an insert's member carries, each refused at its insertAll key, by its stratum (an append its owner's
 * insert does not stand beside) or by its application (a role that does not write a key's relation).
 */
const insertAllFaults = [
	"a closed relation written",
	"a derived relation written",
	"a fact with a field its relation lacks",
	"a fact missing a field",
	"a fact value outside its field",
	"two facts sharing a key",
	"a value missing its brand",
	"a head with a field its relation lacks",
	"a head literal outside its field",
	"a nested root field",
	"a nested field its relation lacks",
	"a counted member nested",
	"a generated field supplied",
	"a sequence member written alone",
	"an append to an owner its stratum does not insert",
	"a role that does not write the relation"
] as const satisfies ReadonlyArray<ChangeSetFault>

/**
 * The situations the witnesses reach: every construct and fault, each construct admitted and each fault refused; a value
 * outside its field in each of its shapes; a key conflict beside a fact no literal keys, refused as the engine refuses
 * it; a key two facts share and a derived relation written, under each op; a derived relation's delta, added and
 * removed; each fault an insert's member carries, at an insertAll key; a bind of a value that is no record, of a
 * ChangeSet with no parameters; and an admitted ChangeSet whose application's call the key law refuses.
 */
const changeSetRequired: ReadonlyArray<Reached<ChangeSetNote>> = [
	...changeSetFeatures,
	...Arr.map(
		Arr.filter(
			changeSetFeatures,
			(f) =>
				!Arr.contains(changeSetFaults, f) &&
				!Arr.contains(outsideShapes, f) &&
				!Arr.contains(conflictShapes, f)
		),
		(f) => [f, "admitted"] as const
	),
	...Arr.map(changeSetFaults, (f) => [f, "refused"] as const),
	...Arr.map(outsideShapes, (shape) => ["a fact value outside its field", shape] as const),
	...Arr.map(conflictShapes, (shape) => ["two facts sharing a key", shape] as const),
	...Arr.map(conflictShapes, (shape) => [shape, "refused"] as const),
	...Arr.flatMap(["two facts sharing a key", "a derived relation written"] as const, (f) =>
		Arr.map(["insert", "delete", "put"] as const, (op) => [f, op] as const)
	),
	...Arr.map(
		["read-back of added facts", "read-back of removed facts"] as const,
		(source) => ["a derived relation's delta read", source] as const
	),
	...Arr.map(insertAllFaults, (f) => [f, "insertAll"] as const),
	["a bind of a value that is no record", "a bind of a ChangeSet with no parameters"]
]

const caseGen =
	(aim: ReadonlySet<ChangeSetFeature>): Gen<ChangeSetCase> =>
	(source) =>
		caseOf(drawnGen(aim)(source))

/**
 * A drawn ChangeSet and, where it is applied, its application: its source lines, the engine's verdict on each, and what
 * it reached. The generator draws the swarm of constructs and faults itself, aimed at none.
 */
const changeSetCases: Gen<ChangeSetCase> = caseGen(new Set())

/**
 * The situations a ChangeSet search requires, the vocabulary its cases note: the verdicts, the Refusals, the served
 * variants and the constructs and pairs changeSetRequired names.
 */
export const changeSetSituations: Arr.NonEmptyReadonlyArray<Reached<ChangeSetNote>> = [
	"admitted",
	"refused",
	...changeSetRefusals,
	...changeSetServed,
	...changeSetRequired
]

const situationKeys: ReadonlySet<string> = new Set(Arr.map(changeSetSituations, keyOf))

/**
 * What a case reached of changeSetSituations: its notes, each construct with its verdict, and its fault with each of its
 * constructs, those the search requires alone. A pair the search requires nothing of, a fault beside a construct it
 * neither needs nor refuses, is a joint tuple of two draws, one of some forty faults by a hundred constructs, whose long
 * tail keeps a rotating stream meeting a new one long after every required situation has been seen.
 */
export const changeSetReached = (c: ChangeSetCase): ReadonlyArray<Reached<ChangeSetNote>> => {
	const fault = c.spec.fault
	return Arr.filter(
		[
			...c.notes,
			...Arr.flatMap([...c.notes], (n): ReadonlyArray<Reached<ChangeSetNote>> =>
				Arr.contains(changeSetFeatures, n)
					? [
							[n, c.verdict.kind],
							...(fault === undefined || n === fault ? [] : [[fault, n] as const])
						]
					: []
			)
		],
		(situation) => situationKeys.has(keyOf(situation))
	)
}

/**
 * The features a case aimed at a requirement is drawn toward: the features it names, and what each needs of its case
 * to be drawn at all (a narrowed value a described member, a family's construct a family member, a write list an
 * application). A verdict is no feature: a case aimed at a construct plants no fault, so it is admitted where the
 * engine admits it.
 */
const aimOf = (situation: Reached<ChangeSetNote>): ReadonlySet<ChangeSetFeature> => {
	const named: ReadonlyArray<ChangeSetNote> =
		typeof situation === "string" ? [situation] : situation
	return new Set(
		Arr.flatMap(changeSetFeatures, (f): ReadonlyArray<ChangeSetFeature> =>
			named.includes(f) ? [f, ...(prerequisites[f] ?? [])] : []
		)
	)
}

/** What a construct needs of its case to be drawn at all; a construct this names not needs nothing more. */
const prerequisites: { readonly [F in ChangeSetFeature]?: ReadonlyArray<ChangeSetFeature> } = {
	"a narrowed exact value": ["described member"],
	"a head parameter": ["described member"],
	"a head literal": ["described member"],
	"nested members": ["family member", "insert"],
	"a nested tree": ["family member"],
	"a tree deleted by its root": ["family member", "delete"],
	"a counted member": ["family member"],
	"a mutable family": ["family member"],
	"an immutable family": ["family member"],
	"an append beside its owner": ["family member", "a counted member", "insert"],
	"a partial write list": ["applied"],
	"a key conflict at the application's call": ["applied"],
	insertAll: ["insert"],
	bind: ["described member", "a parameter"],
	"a key conflict beside a fact no literal keys": ["two facts sharing a key"]
}

/**
 * The drawn ChangeSets aimed at the required situations: a case whose turn aims at a requirement is drawn toward the
 * features it names (aimOf), every other case from the swarm aimed at none.
 */
export const changeSetAimed = steeredAtList(
	changeSetCases,
	Arr.map(changeSetRequired, (situation) => [situation, caseGen(aimOf(situation))] as const)
)

/** The ChangeSet program's prelude (test/support/programs/changesets.ts), every name it reads. */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/changesets.ts"))

const directiveOf = (v: Verdict, at: Site): ReadonlyArray<string> =>
	v.kind === "refused" && v.at === at
		? [
				v.claim.kind === "refusal"
					? `\t// @ts-expect-error -- refusal: ${v.claim.refusal}`
					: `\t// @ts-expect-error -- refused: ${v.claim.why}`
			]
		: []

const unionOf = (names: ReadonlyArray<string>): string =>
	Arr.isReadonlyArrayNonEmpty(names)
		? Arr.join(
				Arr.map(names, (n) => jsonText(n)),
				" | "
			)
		: "never"

/**
 * One case's block: its ChangeSet under its directive and, admitted, the assertions of its parameters, writes,
 * read-backs and level; then its application, under its directive, and, admitted, the assertions of its channels.
 */
/**
 * The argument a handle's once of a case's ChangeSet takes, its params and facts spelled `params` and `facts`: none
 * where the engine admitted it taking no input (Admitted input), else its input.
 */
const inputOf = (v: Verdict, params: string, facts: string): string =>
	v.kind === "admitted" && v.admitted.input === "none"
		? ""
		: `{ params: ${params}, facts: ${facts} }`

const blockOf = (c: ChangeSetCase, i: number): string => {
	const v = c.verdict
	const change = [`export const c${i} =`, ...directiveOf(v, "change"), `\t${c.change}`]
	if (v.kind === "refused" && v.at === "change") {
		return Arr.join([...change, ""], "\n")
	}
	const reads =
		v.kind === "admitted"
			? `{ ${Arr.join(
					Arr.map(v.admitted.reads, ([n, t]) => `readonly ${n}: ${t}`),
					"; "
				)} }`
			: "never"
	const readsText =
		v.kind === "admitted" && Arr.isReadonlyArrayNonEmpty(v.admitted.reads)
			? reads
			: c.spec.change.kind === "built"
				? "unknown"
				: "{}"
	const assertions =
		v.kind === "admitted"
			? [
					`export type K${i} = [Expect<Equals<keyof ParamsOf<typeof c${i}>, ${unionOf(Arr.map(v.admitted.params, ([n]) => n))}>>${Arr.join(
						Arr.map(
							v.admitted.params,
							([n, t]) => `, Expect<Equals<ParamsOf<typeof c${i}>[${jsonText(n)}], ${t}>>`
						),
						""
					)}]`,
					`export type W${i} = Expect<Equals<WritesOf<typeof c${i}>, ${unionOf(v.admitted.writes)}>>`,
					`export type R${i} = Expect<Equals<ReadsOf<typeof c${i}>, ${readsText}>>`,
					`export type S${i} = Expect<Equals<SchemaOf<typeof c${i}>, typeof ${levelOf(c.spec.change)}>>`,
					...(Arr.isReadonlyArrayNonEmpty(v.admitted.rows)
						? [
								`export type V${i} = [${Arr.join(
									Arr.map(
										v.admitted.rows,
										(row) =>
											`Expect<Equals<keyof Addition<typeof ${row.relation}>, ${unionOf(row.written)}>>, Expect<Equals<keyof AdditionIn<typeof ${levelOf(c.spec.change)}, typeof ${row.relation}>, ${unionOf(row.addition)}>>`
									),
									", "
								)}]`
							]
						: [])
				]
			: []
	const servedHandle = `WorkloadHandles<typeof Writer, { readonly m: typeof c${i} }>["m"]`
	const served =
		v.kind === "admitted"
			? [
					`export type F${i} = [Expect<Equals<keyof ArraysOf<typeof c${i}>, ${unionOf(Arr.dedupe(Arr.map(v.admitted.arrays, (a) => a.op)))}>>, Expect<Equals<keyof InputOf<typeof c${i}>["facts"], ${unionOf(Arr.dedupe(Arr.map(v.admitted.arrays, (a) => a.op)))}>>${Arr.join(
						Arr.flatMap(c.served.length === 0 ? [] : arrayGroupsOf(c.spec.change), (g) => [
							`, Expect<Equals<keyof ArraysOf<typeof c${i}>[${jsonText(g.op)}], ${unionOf(Arr.map(g.relations, ([relation]) => relation))}>>`,
							...Arr.flatMap(g.relations, ([relation, parts]) => {
								const entry = `ArraysOf<typeof c${i}>[${jsonText(g.op)}][${jsonText(relation)}]`
								const rows = Arr.dedupe(
									Arr.map(parts, (p) =>
										g.op === "insert"
											? `AdditionIn<typeof ${p.level}, typeof ${relation}>`
											: g.op === "delete"
												? deletedRowText(relation)
												: `Addition<typeof ${relation}>`
									)
								)
								const { position } = Arr.headNonEmpty(parts)
								return [
									`, Expect<Equals<keyof ${entry}, "relation" | "row" | "at">>`,
									`, Expect<Equals<${entry}["relation"], typeof ${relation}>>`,
									`, Expect<Equals<${entry}["row"], ${Arr.join(rows, " & ")}>>`,
									...(Arr.every(parts, (p) => p.position === position)
										? [`, Expect<Equals<${entry}["at"]["length"], ${position}>>`]
										: [])
								]
							})
						]),
						""
					)}]`,
					...Arr.flatMap(c.served, (call, k) => [
						`export const s${i}_${k} = (h: ${servedHandle}) =>`,
						...directiveOf(call.verdict, "call"),
						`\th.once(${inputOf(v, call.params, call.facts)})`
					])
				]
			: []
	const apply = c.spec.apply
	if (apply === undefined) {
		return Arr.join([...change, ...assertions, ...served, ""], "\n")
	}
	const passed = apply.args.kind === "variable" ? `w${i}` : c.args
	const member = [
		`export const a${i} =`,
		...directiveOf(v, "workload"),
		`\tworkload(${apply.role}, { m: c${i} })`
	]
	if (v.kind === "refused" && v.at === "workload") {
		return Arr.join([...change, ...assertions, ...served, ...member, ""], "\n")
	}
	const channels =
		c.called.kind === "admitted"
			? [
					`export type E${i} = [Expect<Equals<Effect.Error<ReturnType<typeof b${i}>>, ShapeFailure<"write", LawNameOf<typeof Work>>>>, Expect<Equals<Effect.Success<ReturnType<typeof b${i}>>, WriteOutcome<${readsText}, StoredWritesOf<typeof c${i}>>>>, Expect<Equals<Effect.Services<ReturnType<typeof b${i}>>, CallDeadline>>]`
				]
			: []
	return Arr.join(
		[
			...change,
			...assertions,
			...served,
			...member,
			...(apply.args.kind === "variable" ? [`export const w${i} = ${c.args} as const`] : []),
			`export const b${i} = (h: WorkloadHandles<typeof ${apply.role}, { readonly m: typeof c${i} }>["m"]) =>`,
			...directiveOf(c.called, "call"),
			`\th.once(${inputOf(v, passed, c.facts)})`,
			...channels,
			""
		],
		"\n"
	)
}

/**
 * pantry's import, kept beside the drawn cases: one insertAll over the role's every top-level relation
 * (insertableNamesOf), its rows a record typed as insertAll takes them (InsertAllRowsOf), which its served call then
 * passes as its facts. The engine compiles that ChangeSet for Writer, which writes every one of those relations.
 */
const pantryShape = (): ReadonlyArray<string> => {
	const desc = changeSetDesc(
		changeSetOver
			.empty(Writer)
			.insertAll(Rec.fromEntries(Arr.map(insertableNamesOf(Work), (name) => [name, []] as const)))
	)
	if (desc === undefined) {
		throw new Error("a ChangeSet the facade built has no Description")
	}
	const world = roleWorlds.Writer()
	const compiled = compileWrite(world.checked, desc, world.options)
	if (!compiled.ok) {
		throw new Error(
			`the engine refuses pantry's insertAll for Writer: ${messageOf(compiled.error)}`
		)
	}
	return [
		"declare const pantryRows: { readonly [Name in keyof InsertAllRowsOf<typeof Work>]: ReadonlyArray<InsertAllRowsOf<typeof Work>[Name][number]> }",
		"export const pantry = ChangeSet.empty(Writer).insertAll(pantryRows)",
		'export const pantryServed = (h: WorkloadHandles<typeof Writer, { readonly m: typeof pantry }>["m"]) =>',
		"\th.once({ params: {}, facts: { insert: pantryRows } })"
	]
}

/**
 * Served calls whose facts are mapped inline, kept beside the drawn cases: an owner's insert whose facts, each with its
 * sequence's members nested at its count field, are a map of rows whose members are a map in turn, and a put and a
 * delete of one relation, each its own op's array, mapped from one list. Each infers its facts from the argument alone
 * and is admitted (InputCheckOf).
 */
const mappedShapes: ReadonlyArray<string> = [
	'declare const orderRows: ReadonlyArray<{ readonly id: AdditionIn<typeof Work, typeof Order>["id"]; readonly quantities: ReadonlyArray<bigint> }>',
	"declare const ledgerRows: ReadonlyArray<Addition<typeof Ledger>>",
	"export const mappedOrders = ChangeSet.empty(Writer).insert(Order, [])",
	'export const mappedOrdersServed = (h: WorkloadHandles<typeof Writer, { readonly m: typeof mappedOrders }>["m"]) =>',
	"\th.once({ params: {}, facts: { insert: { Order: orderRows.map((o) => ({ id: o.id, n: o.quantities.map((qty) => ({ qty })) })) } } })",
	"export const ledgerEdit = ChangeSet.empty(Writer).put(Ledger, []).delete(Ledger, [])",
	'export const ledgerEditServed = (h: WorkloadHandles<typeof Writer, { readonly m: typeof ledgerEdit }>["m"]) =>',
	"\th.once({ params: {}, facts: { put: { Ledger: ledgerRows.map((r) => ({ ...r, balance: r.balance + 1n })) }, delete: { Ledger: ledgerRows.map((r) => ({ id: r.id, balance: r.balance, fee: r.fee })) } } })"
]

/**
 * The program over a batch's cases: one module, each case a block of its own, then pantry's import and the mapped served
 * calls, the batch's own. Its helpers are exported, so a batch whose cases read none of them raises nothing on them.
 */
export const changeSetProgram = (
	cases: Arr.NonEmptyReadonlyArray<ChangeSetCase>,
	entry: ProgramEntry
): Program => {
	const uses = new Set(Arr.flatMap(cases, (c) => [...c.uses]))
	return [
		preludeModule(
			"index.ts",
			"// Generated by test/support/agreement/changesets.ts: the ChangeSet type/engine agreement.",
			preludeFrom(prelude, entry),
			[
				{
					owner: batchOwned,
					lines: [
						"export type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false",
						"export type Expect<T extends true> = T",
						...(uses.has("plain") ? ["declare const plain: string"] : []),
						...(uses.has("bigintOf") ? ["declare const bigintOf: (n: number) => bigint"] : []),
						"export const widen = <R>(_relation: R, facts: ReadonlyArray<Addition<R>>): ReadonlyArray<Addition<R>> => facts",
						"export type SchemaOf<C> = C extends Phantom<{ readonly schema: Invariant<infer S> }> ? S : never",
						'export type Hosts = [CalendarDate, Numeric, Money, Uuid, Infer<typeof Cents>, typeof int8, BitsOf<typeof Flag>, Rostered<"Kind">, RegexInfer<"", "u">]',
						""
					]
				},
				...Arr.map(cases, (c, at) => ({
					owner: caseOwned(at),
					lines: Str.split(blockOf(c, at), "\n")
				})),
				{ owner: batchOwned, lines: [...pantryShape(), ...mappedShapes] }
			]
		)
	]
}
