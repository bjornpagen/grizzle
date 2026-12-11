import { Array as Arr, Effect, String as Str } from "effect"
import type { Refused } from "#compiler/core/refusals.ts"
import {
	type AppendCase,
	appendCases,
	appendRefused,
	type Mutability
} from "#test/support/families/entry-owner-append.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The entry-owner-append program: every cell of the entry-owner-append box (test/support/families/entry-owner-append.ts),
 * each stratum built by successive inserts or by one insertAll (`Builder`), its write declared in a workload of its
 * writer with the typed builders, as the types check it (types/db/workload.ts PlannedStrata). The oracle is the box's
 * rule, which the engine's compile meets (test/unit/write/entry-owner-append.test.ts): a write is refused exactly when
 * an immutable owner's family takes an append in a stratum that inserts no such owner, its member under the directive
 * the type-test batch disarms naming the refusal; every other write typechecks, an insert through MyOwner counting as
 * an insert of Owner (types/changeset Stratum `inserts`, WorldWrittenName). Each case is a cell; the relations, and
 * each mutability's schema, entry and writers its cells write through, are the batch's own, declared once.
 */

/** How a case's strata are built: successive inserts, or one insertAll each. */
type Builder = "insert" | "insertAll"

/** A cell of the box as the types check it: a case of the box and how its strata are built. */
interface TypedAppendCase extends AppendCase {
	readonly builder: Builder
}

/** The cells of entryOwnerAppendBox, minted as a dictionary in its door
 * (test/types/changeset/entry-owner-append.dictionary.ts). */
export const entryOwnerAppendBoxItems: Arr.NonEmptyReadonlyArray<TypedAppendCase> = Arr.flatMap(
	appendCases,
	(c) =>
		Arr.map(["insert", "insertAll"] as const, (builder): TypedAppendCase => ({ ...c, builder }))
)

/** The refusal the types give a refused cell. */
const appendRefusal: Refused =
	"an immutable owner's family takes an append only beside an insert of its owner in the same stratum: insert the owner with it, or declare it mutable"

/** The prefix of a mutability's schema, entry and writers. */
const prefixOf = (mutability: Mutability): string => (mutability === "immutable" ? "fixed" : "open")

/** A mutability's schema, its entry MyOwner over Owner fixing `by` to the session's sub, and its two writers. */
const worldBlock = (mutability: Mutability): ReadonlyArray<string> => {
	const p = prefixOf(mutability)
	const opened =
		mutability === "mutable" ? `, unit("Owners", { o: Id }, "keyed"), mutable(Owner)` : ""
	const entries = `{ Owner, Member, Sheet, Line, MyOwner: ${p}Mine }`
	return Str.split(
		`export const ${p} = schema("${mutability === "immutable" ? "AppendFixed" : "AppendMutable"}", [Owner, Member, Sheet, Line], [counted(on(Member, "o"), fin(Owner, "members")), counted(on(Line, "o"), fin(Owner, "lines")), ordered(on(Line, "sheet", "at"), fin(Sheet, "count"))${opened}])
export const ${p}Mine = query(${p}).rule((r) => {
	const { o, by } = v(Owner, "mine")
	return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
})
export const ${p}Whole = role(${p}, "whole", ${entries}, { writes: { Owner: "insert", Member: "insert", Sheet: "insert", Line: "insert" }, contexts: [Session], scope: {} })
export const ${p}Entry = role(${p}, "entry", ${entries}, { writes: { MyOwner: "insert", Member: "insert", Sheet: "insert", Line: "insert" }, contexts: [Session], scope: {} })
`,
		"\n"
	)
}

/** A cell's write: its owner's insert and its appends, in one stratum or two, each built as its builder builds it. */
const writeText = (c: TypedAppendCase, writer: string): string => {
	const owner = c.owner === "whole" ? "Owner" : "MyOwner"
	const appended = c.appended === "members" ? "Member" : "Sheet"
	const empty = `ChangeSet.empty(${writer})`
	const inserting = (names: ReadonlyArray<string>): string =>
		c.builder === "insert"
			? Arr.join(
					Arr.map(names, (n) => `.insert(${writer}.relations.${n}, [])`),
					""
				)
			: `.insertAll({ ${Arr.join(
					Arr.map(names, (n) => `${n}: []`),
					", "
				)} })`
	return c.placement === "together"
		? `${empty}${inserting([owner, appended])}`
		: `ChangeSet.sequence(${empty}${inserting([owner])}, ${empty}${inserting([appended])})`
}

/** A cell's workload, its write under the directive naming the refusal where the box refuses it. */
const caseBlock = (c: TypedAppendCase, index: number): ReadonlyArray<string> => {
	const writer = `${prefixOf(c.mutability)}${c.owner === "whole" ? "Whole" : "Entry"}`
	const directive = appendRefused(c) ? `\t// @ts-expect-error -- refusal: ${appendRefusal}\n` : ""
	return Str.split(
		`// ${c.mutability} owner inserted ${c.owner}, ${c.appended} appended ${c.placement}, by ${c.builder}
export const appends${index} = workload(${writer}, {
${directive}	write: ${writeText(c, writer)}
})
`,
		"\n"
	)
}

/** The program's prelude (test/support/programs/entry-owner-append.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/entry-owner-append.ts"))

/** The program over a batch's cells: the relations, each mutability's world they write through, then each write. */
export const entryOwnerAppendProgram = (
	cells: Arr.NonEmptyReadonlyArray<TypedAppendCase>,
	entry: Entry
): Program => {
	const mutabilities = Arr.dedupe(Arr.map(cells, (c) => c.mutability))
	return [
		preludeModule(
			"index.ts",
			"// Generated by test/types/changeset/entry-owner-append.ts: appends beside an owner inserted through a query entry.",
			preludeFrom(prelude, entry),
			[
				{
					owner: batchOwned,
					lines: [
						'const Sub = str.regex("^[a-z]{1,8}$")',
						'export const Session = context.claims("Session", { sub: Sub })',
						'export const Owner = relation("Owner", { o: Id, by: Sub, members: drawn(natural), lines: drawn(natural) }, ["o"])',
						'export const Member = relation("Member", { id: Id, o: Id }, ["id"])',
						'export const Sheet = relation("Sheet", { id: Id, count: drawn(natural) }, ["id"])',
						'export const Line = relation("Line", { id: Id, sheet: Id, at: drawn(natural), o: Id }, ["id"])',
						"",
						...Arr.flatMap(mutabilities, worldBlock)
					]
				},
				...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
			]
		)
	]
}
