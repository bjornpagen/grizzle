import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CompileError } from "#compiler/core/errors.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"

/**
 * The crossings of a committed snapshot from a format an installation holding data was drafted at to the next one,
 * oldest first, the last stepping to this grizzle's own (core/format.ts formatOf `snapshot`, which `to` of the last
 * states, the unit test crossing.test.ts holding the roster whole). A change of what snapshot.json or manifest.json
 * holds is a change of their shape (recordShapes `snapshot`), so it adds, in the same change, the crossing from the
 * format it leaves: the one step that reads that format again, run once, by `grizzle generate` alone
 * (deploy/snapshot/read.ts crossSnapshot), and never by any reader of this format. So an installation drafted at an
 * older format is carried, never purged: generate steps its committed record to this format, keeping its stored
 * fingerprint, which the ledger names as the database's snapshot, and drafts from it the ordinary migration to what the
 * schema compiles to now, which `grizzle migrate` applies in its transactions and the ledger records like any other.
 * What the compiler installs differently for the same schema is that migration's, carrying the rows; a crossing only
 * re-expresses records, and is O(the records).
 *
 * The roster starts at grizzle 95f9bdfb, metis production's last reinstall: an installation at an older format holds no
 * data and is purged and regenerated (core/format.ts formatRefusal).
 */
export interface Crossing {
	/** The grizzle commit that first wrote `from`: the pin an installation at that format was drafted at. */
	readonly pin: string
	/** The format a committed snapshot.json of that pin records (core/format.ts formatOf `snapshot` there). */
	readonly from: string
	/** The format the step's record is of: the next crossing's `from`, or this grizzle's. */
	readonly to: string
	/** What changed, in words: the commit that moved the shape, and what the step does about it. */
	readonly change: string
	/** The record of a committed snapshot at `from` (CrossedRecord), as `to` states it. */
	readonly step: (record: CrossedRecord) => Result.Result<CrossedRecord, CompileError>
}

/**
 * What a crossing reads and writes of a committed snapshot: its two files' members, their canonical tags revived, but
 * snapshot.json's `format` and `derived` and manifest.json's `seal` and `report`. Those are the files' and the
 * compile's: `grizzle generate` reads none of them of the snapshot it drafts from, and writes them again from its
 * compile, so no crossing restates them.
 */
export interface CrossedRecord {
	readonly snapshot: Readonly<Record<string, unknown>>
	readonly manifest: Readonly<Record<string, unknown>>
}

/** `value` with every plain record `rewrite` takes rewritten, its members and items first: a step's one walk. */
const rewritten = (
	value: unknown,
	rewrite: (record: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>
): unknown => {
	if (isList(value)) {
		return value.map((item) => rewritten(item, rewrite))
	}
	if (isPlainRecord(value)) {
		return rewrite(
			Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewritten(v, rewrite)]))
		)
	}
	return value
}

/** A record's every node rewritten by `rewrite` (rewritten), both files. */
const everyNode =
	(rewrite: (node: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>) =>
	(record: CrossedRecord): Result.Result<CrossedRecord, CompileError> =>
		Result.ok({
			snapshot: trusted<CrossedRecord["snapshot"]>(rewritten(record.snapshot, rewrite)),
			manifest: trusted<CrossedRecord["manifest"]>(rewritten(record.manifest, rewrite))
		})

/** A crossing whose record is the same at both formats: the shape moved only in what it never reads (CrossedRecord). */
const unchanged = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> =>
	Result.ok(record)

/** Each compute of fn "rem" is the compute of fn "mod" over the same arguments: one spelling of the remainder. */
const remainderIsMod = everyNode((node) =>
	node["kind"] === "compute" && node["fn"] === "rem" ? { ...node, fn: "mod" } : node
)

/** Each compute of fn "round" or "trunc" that states no scale states scale 0: round(x) is round(x, 0). */
const integralRoundingScale = everyNode((node) =>
	node["kind"] === "compute" &&
	(node["fn"] === "round" || node["fn"] === "trunc") &&
	!Object.hasOwn(node, "scale")
		? { ...node, scale: 0 }
		: node
)

/** Each rule capture's trigger, recorded before it named a twin, names none: it runs its own function alone
 * (sql/ast.ts TriggerTwin `alone`), as the installation holds it; the migration generate drafts from the crossed
 * record creates each holder's twin and its trigger again over it. */
const capturesAlone = everyNode((node) =>
	node["kind"] === "createTransitionTrigger" && !Object.hasOwn(node, "twin")
		? { ...node, twin: { kind: "alone" } }
		: node
)

/** Whether a recorded expression is the literal integer 0, the OFFSET of a fence before sql/ast.ts Fence. */
const literalZero = (e: unknown): boolean =>
	isPlainRecord(e) &&
	e["kind"] === "literal" &&
	isPlainRecord(e["value"]) &&
	e["value"]["kind"] === "int" &&
	e["value"]["value"] === 0n

/**
 * Each query whose OFFSET is the literal 0 is fenced by a barrier, its OFFSET none: before sql/ast.ts Fence, a literal
 * OFFSET 0 was the one spelling of a fence, which every reader took for none (sql/bind.ts fenceOnly, the isolation
 * extract's keepsEveryRow), and the barrier prints it as it printed.
 */
const offsetZeroIsBarrier = everyNode((node) => {
	if (node["kind"] !== "select" || !literalZero(node["offset"])) {
		return node
	}
	const { offset: _, ...query } = node
	return { ...query, fence: "barrier" }
})

/**
 * meta.json's format, fixed: the one every installation holding data was drafted at, and this grizzle's, which
 * crossing.test.ts holds core/format.ts formatOf `meta` to. An applied folder is held by the digest of its meta.json's
 * text, which the ledger records and `grizzle check` and migrate compare every folder's with, so no crossing can write
 * one again, and no command reads two formats: a migration's new facts are derived at migrate time from the snapshot
 * and the folder's own files, never added to meta.json.
 */
export const metaFormat = "14:63b5fde77202bd8e906d31f65a3b9b12ad4a1e58626a989a6eb3b45091cf6cd5"

export const crossings: NonEmptyReadonlyArray<Crossing> = [
	{
		pin: "95f9bdfba08bf98724f6552aa61c47d051d5f42b",
		from: "14:f9e6ff982a0004715a7f40454ea8fa25f1db8d5f29a57c43d4aaa66f93245ffa",
		to: "14:158171267cd060d3f1ec87fa5cf4dd0f3277d18f190cf0d8d4192f7ddba9e7e2",
		change:
			"bd513f8b deleted the compute function rem: a record's compute of fn rem is the compute of fn mod over the same arguments (numeric_mod, the remainder over the integers and numeric alike)",
		step: remainderIsMod
	},
	{
		pin: "bd513f8b9da77e1e109fdde3cbe202e5ccebb99a",
		from: "14:158171267cd060d3f1ec87fa5cf4dd0f3277d18f190cf0d8d4192f7ddba9e7e2",
		to: "14:70ae2ca2f836fc5128dce7b4cb9a403eb55c7d35b28a1c4b9ea2c3c92479cc2e",
		change:
			"0e8d61fd added the installation's borrow facts to derived.borrows, which generate derives again from its compile: the record is unchanged",
		step: unchanged
	},
	{
		pin: "e57dd178f6972685f6b0e0649ec45f21f4809102",
		from: "14:70ae2ca2f836fc5128dce7b4cb9a403eb55c7d35b28a1c4b9ea2c3c92479cc2e",
		to: "14:0c78185b24b3d631c5851a41ddf7be2d8ae33e8d7c0e9a77ec43f919f9412e88",
		change:
			"c7d50788 made a compute's scale required of round and trunc: a compute of fn round or trunc that states no scale states scale 0 (round(x) = round(x, 0))",
		step: integralRoundingScale
	},
	{
		pin: "c7d50788add0740a31b3b72790764d24161582c1",
		from: "14:0c78185b24b3d631c5851a41ddf7be2d8ae33e8d7c0e9a77ec43f919f9412e88",
		to: "14:73e5ba47a268fea8bf88e6d4e8b676c039e4b0df35151a1697f9b38a9e5de43e",
		change:
			"c44d13dc made a query's fence a type of its own (sql/ast.ts Fence): a query whose OFFSET is the literal 0 is fenced by a barrier and states no OFFSET",
		step: offsetZeroIsBarrier
	},
	{
		pin: "c44d13dc126220f5e0b39b112d11188303a2aafb",
		from: "14:73e5ba47a268fea8bf88e6d4e8b676c039e4b0df35151a1697f9b38a9e5de43e",
		to: "14:8363cd0dd605be27d76f9d40bf7c2d1dac5f5ae5f48ea96b7a49f63d50bfb89b",
		change:
			"lane M-APPLY (iso-borrows#1) gave every rule capture's trigger a twin, the capture of a holder of a stored relation's unit that logs no lock id, which a data step's capture swap runs: a recorded trigger names none, its own function alone",
		step: capturesAlone
	},
	{
		pin: "d5698adbafe4438a4d015b9c7747458e9c48bc65",
		from: "14:8363cd0dd605be27d76f9d40bf7c2d1dac5f5ae5f48ea96b7a49f63d50bfb89b",
		to: "14:0e068ab731aff1fdb924374c6a61406a7aa58ee94c6a9e8eb0a7cc73ea98012d",
		change:
			"lane R3-COMPUTE (pub-compute#7) added the compute functions netContains and netStrictlyContains, network >>= and >>: the record is unchanged",
		step: unchanged
	}
]

/** The crossing from the format `format`, what a committed snapshot.json's format member holds, or none: it is this
 * grizzle's, none, or one no installation holding data was drafted at. */
export const crossingFrom = (format: unknown): CrossingOf => {
	const at = crossings.findIndex((c) => c.from === format)
	const first = crossings[at]
	return first === undefined
		? { kind: "none" }
		: { kind: "crossing", chain: [first, ...crossings.slice(at + 1)] }
}

/** How a snapshot.json's recorded format is reached: by the chain of crossings from it to this grizzle's, oldest first,
 * or by none. */
export type CrossingOf =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "crossing"; chain: NonEmptyReadonlyArray<Crossing> }>

/** A record stepped through every crossing of `chain`, in order: the record this grizzle's format states. */
export const crossed = (
	chain: NonEmptyReadonlyArray<Crossing>,
	record: CrossedRecord
): Result.Result<CrossedRecord, CompileError> =>
	chain.reduce<Result.Result<CrossedRecord, CompileError>>(
		(at, c) => Result.flatMap(at, c.step),
		Result.ok(record)
	)
