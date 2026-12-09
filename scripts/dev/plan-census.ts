#!/usr/bin/env -S node

import { DevtoolFailure, failureFrom } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import { regex } from "arkregex"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Option,
	Path,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"
import { servedFile } from "#compiler/served/json.ts"

/**
 * The plan contract of a navigation change: the counts every statement a `grizzle generate` folder ships carries in its
 * plan advice (docs/operations.md "Plan advice"), the advice grizzle prints from its own plan of the statement, so they
 * are grizzle's decisions, never PostgreSQL's estimates: of one folder, its census; of two, the base's and the change's,
 * the law that the change worsens no count of any statement. A carrier is one statement's advice: an installed routine's
 * SET clause or a data step's set_config in the folder's SQL, by its file, its routine and its place among the routine's
 * settings; or a served read's, page's or write program's, read off each served file by the one reader of a served file
 * (served/json.ts servedFile), by its path in the file. Each carrier's counts:
 *
 * - statements per call: a write program's `statements`, the statements it may send, and `sends`, the statements a call
 *   of it sends;
 * - index scans against sequential scans: `index`, its index, index-only, bitmap and TID scans, and `seq`, its
 *   sequential ones: a scan of a stored table seeks it or reads it whole, so a change that turns a seek into a whole
 *   read moves one count into the other;
 * - plans per statement: `joinOrders`, the join problems its plan orders, each a search the planner runs once for the
 *   statement's one generic plan; beside them its `nested` and `hash` joins, a hash join building one side whole;
 * - `levels`, the subquery levels its advice names (`@rN`), reported and never bounded: a level is a fence the lowering
 *   places, an OFFSET 0 or a LIMIT inside the one plan, and a successor's one descent per row (analysis/theory/
 *   successor.ts) is a LIMIT 1 of its own, so reading n rows by n descents where a range read them all adds a level.
 *
 * The law, no goldens: both folders hold the same carriers, and no carrier's `seq`, `index` + `seq`, `joinOrders`,
 * `hash`, `statements` or `sends` is greater at the change than at the base. A navigation that reorders a chain moves no
 * count; one that turns a seek into a whole read, plans a join more, hashes a side more or sends a statement more breaks
 * the law, a defect of the change, never a number to tune. A routine is its name without its digest (`stemOf`), which a
 * change of its body renames. From the repository's root:
 *
 *   node scripts/dev/plan-census.ts <folder>                 the folder's census, its totals
 *   node scripts/dev/plan-census.ts <base> <change>          the law over the change: every count that moved, and
 *                                                            each breach
 *
 * each folder a configuration's migrations folder as `grizzle generate` drafted it afresh (grizzle's own
 * packages/cli-generator/test/grizzle config, a consumer's pantry or ledger), the base at the change's parent.
 */

/** A count of a carrier (see the module's doc). */
type Count = "seq" | "index" | "levels" | "joinOrders" | "nested" | "hash" | "statements" | "sends"

const counts: ReadonlyArray<Count> = [
	"seq",
	"index",
	"levels",
	"joinOrders",
	"nested",
	"hash",
	"statements",
	"sends"
]

type Counts = Readonly<Record<Count, number>>

/** One statement's advice and its counts, by where the folder holds it. */
interface Carrier {
	readonly at: string
	readonly counts: Counts
}

/** An advice atom's tag: the word before its parenthesis. */
const ATOM = regex("([A-Z_]+)\\(", "gu")

/** A plan level an atom names: `@rN`. */
const LEVEL = regex("@(r\\d+)", "gu")

/** The atoms of each kind a count sums (see the module's doc). */
const atomsOf: Readonly<
	Record<"seq" | "index" | "joinOrders" | "nested" | "hash", ReadonlyArray<string>>
> = {
	seq: ["SEQ_SCAN"],
	index: ["INDEX_SCAN", "INDEX_ONLY_SCAN", "BITMAP_HEAP_SCAN", "TID_SCAN"],
	joinOrders: ["JOIN_ORDER"],
	nested: ["NESTED_LOOP_PLAIN", "NESTED_LOOP_MEMOIZE", "NESTED_LOOP_MATERIALIZE"],
	hash: ["HASH_JOIN"]
}

/** Each match of `pattern` in `text`, global, with where it starts and its first group: none that holds no group. */
const firstGroups = (
	pattern: RegExp,
	text: string
): ReadonlyArray<{ readonly at: number; readonly group: string }> =>
	Arr.flatMap(Arr.fromIterable(Str.matchAll(pattern)(text)), (m) => {
		const group = m[1]
		const at = m.index
		return group === undefined || at === undefined ? [] : [{ at, group }]
	})

/** The counts of one advice text, with a program's statements and sends where it is one's. */
const countsOf = (
	advice: string,
	program: { readonly statements: number; readonly sends: number }
): Counts => {
	const atoms = Arr.map(firstGroups(ATOM, advice), (m) => m.group)
	const of = (tags: ReadonlyArray<string>): number =>
		Arr.filter(atoms, (a) => tags.includes(a)).length
	return {
		seq: of(atomsOf.seq),
		index: of(atomsOf.index),
		levels: new Set(Arr.map(firstGroups(LEVEL, advice), (m) => m.group)).size,
		joinOrders: of(atomsOf.joinOrders),
		nested: of(atomsOf.nested),
		hash: of(atomsOf.hash),
		...program
	}
}

/** No program: a read's, a page's or a routine's advice, one statement sent where it runs. */
const noProgram = { statements: 0, sends: 0 } as const

/** A routine's CREATE: its name, every setting after it and before the next CREATE its own. */
const CREATE = regex("CREATE (?:OR REPLACE )?FUNCTION ([^\\s(]+)", "gu")

/** An advice setting in SQL: a SET clause's or a set_config's quoted text. */
const SETTING = regex("pg_plan_advice\\.advice(?:'\\s*,\\s*| = )'((?:[^']|'')*)'", "gu")

/** A routine's name ends in a digest of what it holds (core/identity.ts), `_` and ten base-32 letters: a change of its
 * body renames it. */
const DIGESTED = regex('^(.*)_[a-z2-7]{10}("?)$', "u")

/** A routine by its name without its digest, so one routine whose body a change moves is one carrier at both sides. */
const stemOf = (name: string): string => {
	const m = DIGESTED.exec(name)
	return m === null ? name : `${m[1]}${m[2]}`
}

/** The carriers of one SQL file, `file` its path in the folder: each setting by its routine's stem and its place among
 * that stem's settings, in file order. */
const sqlCarriers = (file: string, text: string): ReadonlyArray<Carrier> => {
	const creates = firstGroups(CREATE, text)
	const routines = Arr.map(firstGroups(SETTING, text), (m) => ({
		routine: Option.match(
			Arr.findLast(creates, (c) => c.at < m.at),
			{ onNone: () => "the file", onSome: (c) => stemOf(c.group) }
		),
		advice: Str.replaceAll("''", "'")(m.group)
	}))
	return Arr.map(routines, (r, at) => ({
		at: `${file}: ${r.routine} #${Arr.filter(Arr.take(routines, at + 1), (o) => o.routine === r.routine).length}`,
		counts: countsOf(r.advice, noProgram)
	}))
}

/** A property of a decoded value, if it is an object that holds it. */
const field = (value: unknown, name: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined

/** How many entries a decoded collection holds: an array's, a map's, or none. */
const sizeOf = (value: unknown): number =>
	Arr.isArray(value) ? value.length : value instanceof Map ? value.size : 0

/** A decoded value's entries, each by its key: a map's, an array's by position, an object's; none of a scalar. */
const entriesOf = (value: unknown): ReadonlyArray<readonly [string, unknown]> =>
	value instanceof Map
		? Arr.map(Arr.fromIterable(value), ([k, v]) => [String(k), v] as const)
		: Arr.isArray(value)
			? Arr.map(value, (v, at) => [String(at), v] as const)
			: Predicate.isObject(value)
				? Rec.toEntries(value)
				: []

/**
 * The carriers of a served file as its reader decodes it, `file` its path in the folder: every object holding an advice
 * text, by its path, a write program's with its statements and its sends. Each decoded object once, as the file shares
 * it.
 */
const servedCarriers = (file: string, decoded: unknown): ReadonlyArray<Carrier> => {
	const found: Array<Carrier> = []
	const seen = new Set<unknown>()
	const walk = (value: unknown, at: string): void => {
		if (typeof value !== "object" || value === null || seen.has(value)) {
			return
		}
		seen.add(value)
		const advice = field(value, "advice")
		if (typeof advice === "string") {
			const sends = field(value, "sends")
			found.push({
				at: `${file}: ${at}`,
				counts: countsOf(
					advice,
					typeof sends === "number"
						? { statements: sizeOf(field(value, "statements")), sends }
						: noProgram
				)
			})
		}
		for (const [k, v] of entriesOf(value)) {
			walk(v, `${at}/${k}`)
		}
	}
	walk(decoded, "")
	return found
}

/** Every carrier of a generated folder, in its files' path order. */
const censusOf = Effect.fn("censusOf")(function* (folder: string) {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const listed = yield* fs
		.readDirectory(folder, { recursive: true })
		.pipe(Effect.mapError(failureFrom(`${folder} could not be read`)))
	const files = Arr.sort(listed, Str.Order)
	const carriers = yield* Effect.forEach(files, (file) => {
		const full = path.join(folder, file)
		const read = fs
			.readFileString(full)
			.pipe(Effect.mapError(failureFrom(`${full} could not be read`)))
		if (Str.endsWith(".sql")(file)) {
			return Effect.map(read, (text) => sqlCarriers(file, text))
		}
		if (path.basename(path.dirname(file)) === "served" && Str.endsWith(".json")(file)) {
			return Effect.flatMap(read, (text) => {
				const decoded = servedFile(trustedJson<unknown>(text))
				return decoded.ok
					? Effect.succeed(servedCarriers(file, decoded.value))
					: DevtoolFailure.make({ detail: `${full} is no served file of this grizzle` })
			})
		}
		return Effect.succeed([])
	})
	return Arr.flatten(carriers)
})

/** The sum of each count over `carriers`. */
const totals = (carriers: ReadonlyArray<Carrier>): Counts => {
	const sum = (c: Count): number => Arr.reduce(carriers, 0, (n, x) => n + x.counts[c])
	return {
		seq: sum("seq"),
		index: sum("index"),
		levels: sum("levels"),
		joinOrders: sum("joinOrders"),
		nested: sum("nested"),
		hash: sum("hash"),
		statements: sum("statements"),
		sends: sum("sends")
	}
}

const totalsText = (carriers: ReadonlyArray<Carrier>): string => {
	const t = totals(carriers)
	return `${carriers.length} statements: ${Arr.join(
		Arr.map(counts, (c) => `${c} ${t[c]}`),
		", "
	)}`
}

/** The counts the law holds the change to (see the module's doc), each with what it reads of a carrier's counts. */
const bounded: ReadonlyArray<readonly [string, (c: Counts) => number]> = [
	["seq", (c) => c.seq],
	["scans", (c) => c.seq + c.index],
	["joinOrders", (c) => c.joinOrders],
	["hash", (c) => c.hash],
	["statements", (c) => c.statements],
	["sends", (c) => c.sends]
]

/** Every breach of the law by `change` against `base`: a carrier one side holds alone, or a bounded count grown. */
const breaches = (
	base: ReadonlyArray<Carrier>,
	change: ReadonlyArray<Carrier>
): ReadonlyArray<string> => {
	const before = new Map(Arr.map(base, (c) => [c.at, c.counts] as const))
	const after = new Map(Arr.map(change, (c) => [c.at, c.counts] as const))
	return [
		...Arr.flatMap(base, (c) =>
			after.has(c.at) ? [] : [`${c.at}: the change holds no such statement`]
		),
		...Arr.flatMap(change, (c) => {
			const was = before.get(c.at)
			if (was === undefined) {
				return [`${c.at}: the base holds no such statement`]
			}
			return Arr.flatMap(bounded, ([name, of]) =>
				of(c.counts) > of(was)
					? [`${c.at}: ${name} ${of(was)} at the base, ${of(c.counts)} at the change`]
					: []
			)
		})
	]
}

/** Each carrier whose counts differ between the two sides at all, worse or not, with every count that moved. */
const moved = (
	base: ReadonlyArray<Carrier>,
	change: ReadonlyArray<Carrier>
): ReadonlyArray<string> => {
	const before = new Map(Arr.map(base, (c) => [c.at, c.counts] as const))
	return Arr.flatMap(change, (c) => {
		const was = before.get(c.at)
		const changed =
			was === undefined
				? []
				: Arr.flatMap(counts, (k) =>
						was[k] === c.counts[k] ? [] : [`${k} ${was[k]} to ${c.counts[k]}`]
					)
		return Arr.isReadonlyArrayNonEmpty(changed) ? [`${c.at}: ${Arr.join(changed, ", ")}`] : []
	})
}

const main = Effect.gen(function* () {
	const given = yield* Effect.sync((): ReadonlyArray<string> => process.argv.slice(2))
	const [first, second] = given
	if (first === undefined || given.length > 2) {
		return yield* DevtoolFailure.make({
			detail:
				"Name one generated folder, or a base's and a change's: node scripts/dev/plan-census.ts <base> [<change>]"
		})
	}
	const base = yield* censusOf(first)
	yield* Console.log(`plan-census: ${first}: ${totalsText(base)}`)
	if (second === undefined) {
		return 0
	}
	const change = yield* censusOf(second)
	yield* Console.log(`plan-census: ${second}: ${totalsText(change)}`)
	const shifted = moved(base, change)
	const found = breaches(base, change)
	yield* Console.log(`plan-census: ${shifted.length} statements' counts moved`)
	yield* Effect.forEach(shifted, (m) => Console.log(`  ${m}`), { discard: true })
	yield* Console.log(`plan-census: ${found.length} breach(es) of the law`)
	yield* Effect.forEach(found, (b) => Console.log(`  ${b}`), { discard: true })
	return found.length === 0 ? 0 : 1
})

main.pipe(runDevtool)
