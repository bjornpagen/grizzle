import { Array as Arr, Effect } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * A key refusal pairs each subject with the faults its producer meets (core/errors.ts KeyRefusal, core/causes.ts):
 * a declared key's arm takes a key's faults and a primary key's range alone, never a fold's or a lookup's; a fold's
 * takes a FoldFault alone; a created index's a lookup's, never a declared key's range alone; a set's UNIQUE a B-tree's
 * alone; an undigested request's a digest's alone; and a derived relation's inherited key a B-tree key's, never a
 * GiST entry's. A fault's arm holds exactly its fields: a precision fold names its bytes, a digest its
 * lineage loses names the digest. No refusal names its subject by prose. Each cell is a producer's arm, a lawful value
 * of it and a value it refuses, under a `refused` directive: the claim is that the line does not compile, whichever
 * diagnostic the checker elaborates it to.
 */

/** A cell of the box: an arm's name, a lawful value of it, and a value the representation refuses, with why. */
interface KeyRefusalCell {
	readonly arm: string
	readonly lawful: string
	readonly refused: string
	readonly why: string
}

const loc = "at: loc"

/** The cells of keyRefusalsBox (test/types/api/key-refusals.dictionary.ts). */
export const keyRefusalsBoxItems: Arr.NonEmptyReadonlyArray<KeyRefusalCell> = [
	{
		arm: "declaredKey",
		lawful: `{ kind: "declaredKey", ${loc}, relation: "R", key: ["during"], fault: { kind: "rangeAlone", field: "during" } }`,
		refused: `{ kind: "declaredKey", ${loc}, relation: "R", key: ["k"], fault: { kind: "orderedColumns", bytes: 3000, limit: 2704, columns: [{ field: "k", role: "order", bytes: 3000 }] } }`,
		why: "a declared key meets a key's faults and a primary key's range alone, never a lookup's ordered columns"
	},
	{
		arm: "fold",
		lawful: `{ kind: "fold", ${loc}, fold: { monoid: "sum", step: { kind: "one" }, owner: "O", end: "n" }, fault: { kind: "precision", accumulator: "a", bytes: 3000, limit: 2704 } }`,
		refused: `{ kind: "fold", ${loc}, fold: { monoid: "sum", step: { kind: "one" }, owner: "O", end: "n" }, fault: { kind: "btreeEntry", bytes: 3000, limit: 2704, datums: [] } }`,
		why: "a fold meets a FoldFault alone"
	},
	{
		arm: "createdIndex",
		lawful: `{ kind: "createdIndex", ${loc}, role: "access", relation: "R", key: ["k"], fault: { kind: "columns", count: 33, limit: 32 } }`,
		refused: `{ kind: "createdIndex", ${loc}, role: "access", relation: "R", key: ["k"], fault: { kind: "rangeAlone", field: "k" } }`,
		why: "a created index meets a lookup's faults, never a primary key's range alone"
	},
	{
		arm: "setUnique",
		lawful: `{ kind: "setUnique", ${loc}, relation: "R", key: ["s"], fault: { kind: "btreeEntry", bytes: 3000, limit: 2704, datums: [] } }`,
		refused: `{ kind: "setUnique", ${loc}, relation: "R", key: ["s"], fault: { kind: "unboundedText", field: "s" } }`,
		why: "a set's UNIQUE meets a B-tree entry's faults alone"
	},
	{
		arm: "undigestedRequest",
		lawful: `{ kind: "undigestedRequest", ${loc}, request: { role: "access", relation: "R", columns: ["t"], rows: { kind: "every" }, use: "lookup" }, fault: { kind: "unreachedDigest", field: "t", digest: "h" } }`,
		refused: `{ kind: "undigestedRequest", ${loc}, request: { role: "access", relation: "R", columns: ["t"], rows: { kind: "every" }, use: "lookup" }, fault: { kind: "unreachedDigest", field: "t" } }`,
		why: "a digest the read's lineage loses is named; a relation that declares none is another arm"
	},
	{
		arm: "precision fold",
		lawful: `{ kind: "fold", ${loc}, fold: { monoid: "sum", step: { kind: "one" }, owner: "O", end: "n" }, fault: { kind: "unboundedText", accumulator: "a", limit: 2704, largest: 900, running: { before: "b", after: "a", end: "n" } } }`,
		refused: `{ kind: "fold", ${loc}, fold: { monoid: "sum", step: { kind: "one" }, owner: "O", end: "n" }, fault: { kind: "precision", accumulator: "a", limit: 2704 } }`,
		why: "a numeric fold of no precision names its widest value's bytes"
	},
	{
		arm: "subject",
		lawful: `{ kind: "lawIndex", ${loc}, index: { kind: "key", side: { relation: "R", rows: "selected", terms: ["k"] } }, key: ["k"], fault: { kind: "unboundedText", field: "k" } }`,
		refused: `{ kind: "lawIndex", ${loc}, subject: "key selected R(k)", key: ["k"], fault: { kind: "unboundedText", field: "k" } }`,
		why: "a planned index is named by its subject's structure, never by prose"
	}
]

/** A cell's lines: its lawful value, then its refused one under the directive. */
const cellLines = (cell: KeyRefusalCell, at: number): ReadonlyArray<string> => [
	`// ${cell.arm}`,
	`export const lawful${at}: KeyRefusal = ${cell.lawful}`,
	`// @ts-expect-error -- refused: ${cell.why}`,
	`export const refused${at}: KeyRefusal = ${cell.refused}`,
	""
]

/** The program's prelude (test/support/programs/key-refusals.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/key-refusals.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const keyRefusalsProgram = (
	cells: Arr.NonEmptyReadonlyArray<KeyRefusalCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/key-refusals.ts: each key refusal's arm, a lawful value and a refused one.",
		preludeFrom(prelude, entry),
		[
			{
				owner: batchOwned,
				lines: [
					"export declare const loc: SourceLoc",
					"// a derived relation's inherited key meets a B-tree key's faults, never a GiST entry's",
					'export const inherited: DerivedRefusal = { kind: "inheritedKey", relation: "D", key: ["k"], fault: { kind: "unboundedText", field: "k" } }',
					"// @ts-expect-error -- refused: an inherited key meets a B-tree key's faults alone",
					'export const inheritedGist: DerivedRefusal = { kind: "inheritedKey", relation: "D", key: ["k"], fault: { kind: "gistEntry", bytes: 3000, limit: 2032 } }',
					"export declare const foldFault: FoldFault",
					""
				]
			},
			...Arr.map(cells, (cell, at) => ({ owner: caseOwned(at), lines: cellLines(cell, at) }))
		]
	)
]
