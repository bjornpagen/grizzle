/**
 * Witnesses: a case of a property's own space that reaches one of its required situations, found by a search of the
 * space and written as a value, for a situation whose reaching the system under test decides (a native model's verdict
 * over installed constraints, a proven key), which no sketch-level construction states short of restating it.
 *
 * The search is deterministic: it draws the space's cases in order from one stream (the toolchain's random.ts
 * floorSeed of the search's label, caseSeed of each index), judges each with the property's own check under a Case that
 * records what it notes, and stops at the first case after which every listed situation is reached, so the number of
 * cases it draws is the length of the shortest prefix of its stream reaching them all, derived, never stated. For each
 * situation it keeps the reaching case whose printing (JSON) is shortest, then least by its text, so the witness is a
 * function of the space, the check and the label alone, and a rerun writes the same file byte for byte
 * (each tier's writer, test/unit/witnesses/write.child.ts and test/pg/witnesses/write.child.ts, writeModules). A check that draws on its case's tape (a
 * put's row) is run under every one of its draws (the toolchain's enumerate.ts, each draw's every value), and a case
 * reaches what it notes under all of them, so a witness reaches its situation whatever its run draws. A case the check
 * fails fails the search: a witness is a passing case.
 */

import { deepEquals } from "@bjornpagen/testing/assert"
import { enumerated, firstBranch } from "@bjornpagen/testing/enumerate"
import { type Reached, keyOf } from "@bjornpagen/testing/features"
import { constant, type Gen, steeredAtList, type Steered } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { caseSeed, floorSeed, wordsOf } from "@bjornpagen/testing/random"
import { generate, randomChooser, recorder, type Source } from "@bjornpagen/testing/source"
import { Array as Arr, Console, Effect, FileSystem, Option, Order, String as Str } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { run, runOptions } from "#test/support/process.ts"

/**
 * A witnesses table: each distinct witness once, in `cases`, and each situation's witness by the situation's key
 * (features.ts keyOf) as its place in `cases`, so a case that is several situations' witness is written once.
 */
export type Witnesses<A> = Readonly<{
	cases: ReadonlyArray<A>
	situations: Readonly<Record<string, number>>
}>

/** What a search reads of a property: its space, the situations it finds witnesses for, and its check. */
export type WitnessSearch<A, F extends string, E> = Readonly<{
	label: string
	space: Gen<A>
	situations: Arr.NonEmptyReadonlyArray<Reached<F>>
	judge: (value: A, c: Case<F>) => Effect.Effect<unknown, E>
}>

/** A situation's witness as the search found it: the value, its printing, its place in the stream and its notes. */
export type Found = Readonly<{
	key: string
	printed: string
	index: number
	notes: ReadonlyArray<string>
}>

/** A Case that records every key a check notes, its draws from `source`; a check that observes is no witness's. */
const recordingCase = <F extends string>(notes: Set<string>, source: Source): Case<F> => ({
	note: (feature) => {
		notes.add(feature)
	},
	noteAll: (features) => {
		for (const feature of features) {
			notes.add(feature)
		}
	},
	pair: (first, second) => {
		notes.add(keyOf<F>([first, second]))
	},
	draw: (generator) => generator(source),
	measure: () => {},
	observe: () => {
		throw new Error(
			"a witness search's check observed a decision: a witness is a case its space draws alone"
		)
	}
})

/** What `judge` notes of `value` under every draw it makes (module doc): each draw path enumerated, their notes met. */
const reachedOf = <A, F extends string, E>(
	value: A,
	judge: WitnessSearch<A, F, E>["judge"]
): ReadonlySet<string> => {
	const recorded = recorder()
	let reached: Set<string> | undefined
	for (let branch = Option.some(firstBranch); Option.isSome(branch);) {
		const step = enumerated(
			recorded,
			(source) => {
				const notes = new Set<string>()
				Effect.runSync(judge(value, recordingCase<F>(notes, source)))
				return notes
			},
			branch.value
		)
		const notes = step.generated.value
		reached =
			reached === undefined
				? notes
				: new Set(Arr.filter(Arr.fromIterable(reached), (k) => notes.has(k)))
		branch = step.next
	}
	return reached ?? new Set()
}

/** A value's printing, which must read back as the value: JSON, so a witness is a literal of no undefined or bigint. */
const printedOf = (label: string, value: unknown): string => {
	const printed = jsonText(trusted<Json>(value))
	if (!deepEquals(trustedJson<unknown>(printed), value)) {
		throw new Error(`${label}: a case does not print as JSON that reads back as itself: ${printed}`)
	}
	return printed
}

/** Whether `a` is a shorter witness than `b`: its printing shorter, then least by its text. */
const shorter = (a: string, b: string): boolean =>
	a.length < b.length || (a.length === b.length && a < b)

/** Each listed situation's witness, in the situations' order (module doc). */
const witnessesOf = <A, F extends string, E>(
	search: WitnessSearch<A, F, E>
): ReadonlyArray<Found> => {
	const wanted = new Set(Arr.map(search.situations, keyOf))
	const best = new Map<string, Found>()
	const stream = floorSeed(`witnesses ${search.label}`)
	const recorded = recorder()
	for (let index = 0; best.size < wanted.size; index += 1) {
		const value = generate(
			recorded,
			search.space,
			randomChooser(wordsOf(caseSeed(stream, index)))
		).value
		const notes = reachedOf(value, search.judge)
		const reached = Arr.filter(Arr.fromIterable(notes), (key) => wanted.has(key))
		if (reached.length === 0) {
			continue
		}
		const printed = printedOf(search.label, value)
		const sorted = Arr.sort(Arr.fromIterable(notes), Order.String)
		for (const key of reached) {
			const held = best.get(key)
			if (held === undefined || shorter(printed, held.printed)) {
				best.set(key, { key, printed, index, notes: sorted })
			}
		}
	}
	return Arr.map(search.situations, (situation) => {
		const found = best.get(keyOf(situation))
		if (found === undefined) {
			throw new Error(`${search.label}: no witness for ${keyOf(situation)}`)
		}
		return found
	})
}

/**
 * The aim at `situation` of a space aimed by its witnesses: the constant witness `table` holds for it. A situation with
 * no witness fails where the aim is built, at the module's load, naming it: the table is regenerated, never edited.
 */
export const witnessAim = <A, F extends string>(
	table: Witnesses<A>,
	situation: Reached<F>,
	module: string
): Gen<A> => {
	const place = table.situations[keyOf(situation)]
	const witness = place === undefined ? undefined : table.cases[place]
	if (witness === undefined) {
		throw new Error(`${module}: no witness for ${keyOf(situation)}; rerun the writer its doc names`)
	}
	return constant(witness)
}

/** `space`, each of `situations` aimed at its witness in `table` (witnessAim), the table read from `module`. */
export const witnessed = <A, F extends string>(
	space: Gen<A>,
	situations: ReadonlyArray<Reached<F>>,
	table: Witnesses<A>,
	module: string
): Steered<A, F> =>
	steeredAtList(
		space,
		Arr.map(situations, (situation) => [situation, witnessAim(table, situation, module)] as const)
	)

/** One table of a witnesses module: its name, the type its witnesses are of, and the search that finds them. */
export type WitnessTable = Readonly<{
	name: string
	type: string
	label: string
	found: () => ReadonlyArray<Found>
}>

/** A witnesses module: its path, what its doc says it holds, the imports of its witnesses' types, its tables. */
export type WitnessModule = Readonly<{
	path: string
	doc: string
	imports: Arr.NonEmptyReadonlyArray<string>
	tables: Arr.NonEmptyReadonlyArray<WitnessTable>
}>

/** A table of `name`, its witnesses of `type`, found by `search`. */
export const witnessTable = <A, F extends string, E>(
	name: string,
	type: string,
	search: WitnessSearch<A, F, E>
): WitnessTable => ({ name, type, label: search.label, found: () => witnessesOf(search) })

/** The situations of `all` but `except`, whose aims are constructions, not witnesses. */
export const witnessedOf = <F extends string>(
	all: Arr.NonEmptyReadonlyArray<Reached<F>>,
	except: ReadonlyArray<Reached<F>>
): Arr.NonEmptyReadonlyArray<Reached<F>> => {
	const kept = Arr.filter(all, (s) => !Arr.some(except, (e) => keyOf(e) === keyOf(s)))
	if (!Arr.isReadonlyArrayNonEmpty(kept)) {
		throw new Error("a witnesses table of no situation")
	}
	return kept
}

/** `text` as JSDoc lines of at most 120 columns, a tab counted as 2, under `indent` tabs. */
const jsdoc = (text: string, indent: number): string => {
	const pad = Str.repeat(indent)("\t")
	const width = 120 - 2 * indent - " * ".length
	const lines = Arr.reduce(Str.split(" ")(text), Arr.empty<string>(), (done, word) => {
		const last = Arr.last(done)
		return Option.isSome(last) && last.value.length + 1 + word.length <= width
			? Arr.append(Arr.dropRight(done, 1), `${last.value} ${word}`)
			: Arr.append(done, word)
	})
	const [only, ...more] = lines
	return only !== undefined && more.length === 0 && only.length + 3 <= width
		? `${pad}/** ${only} */`
		: Arr.join([`${pad}/**`, ...Arr.map(lines, (line) => `${pad} * ${line}`), `${pad} */`], "\n")
}

/** A table's distinct witnesses, each once, in the order of the first situation it is the witness of. */
const distinctOf = (found: ReadonlyArray<Found>): ReadonlyArray<Found> =>
	Arr.dedupeWith(found, (a, b) => a.printed === b.printed)

/** A distinct witness's entry: its value alone, an array element no comment documents; each situation's entry names it. */
const caseEntryOf = (found: Found): string => `\t\t${found.printed},`

/**
 * A situation's entry: its comment, naming the situation, its witness's place in the stream and all else the witness
 * reaches, and the witness's place in `cases`.
 */
const situationEntryOf = (distinct: ReadonlyArray<Found>, found: Found): string => {
	const place = Arr.findFirstIndex(distinct, (d) => d.printed === found.printed).pipe(
		Option.getOrThrow
	)
	const also = Arr.filter(found.notes, (note) => note !== found.key)
	const reaches = also.length === 0 ? "" : `; it also reaches ${Arr.join(also, "; ")}`
	return `${jsdoc(`${found.key}: case ${found.index} of the search's stream, the shortest reaching it${reaches}.`, 2)}\n\t\t${jsonText(found.key)}: ${place},`
}

/** A table's text: its distinct witnesses, then each situation's place among them. */
const tableText = (t: WitnessTable, found: ReadonlyArray<Found>): string => {
	const distinct = distinctOf(found)
	return Arr.join(
		[
			`/** ${t.name}'s witnesses, each written once, and each situation's by its key. */`,
			`export const ${t.name}: Witnesses<${t.type}> = {`,
			"\tcases: [",
			...Arr.map(distinct, caseEntryOf),
			"\t],",
			"\tsituations: {",
			...Arr.map(found, (f) => situationEntryOf(distinct, f)),
			"\t}",
			"}"
		],
		"\n"
	)
}

/** A witnesses module's text as its writer writes it, before oxfmt formats it, and what each table's search drew. */
const moduleText = (
	m: WitnessModule,
	writer: string
): Readonly<{ text: string; drawn: ReadonlyArray<string> }> => {
	const tables = Arr.map(m.tables, (t) => ({ t, found: t.found() }))
	const text = Arr.join(
		[
			jsdoc(
				`The witnesses of ${m.doc}: for each situation, the shortest case of the property's own space a deterministic search of it reached the situation by (test/support/witnesses/search.ts). Written by ${writer}, never by hand.`,
				0
			),
			"",
			...m.imports,
			'import type { Witnesses } from "#test/support/witnesses/search.ts"',
			"",
			Arr.join(
				Arr.map(tables, ({ t, found }) => tableText(t, found)),
				"\n\n"
			),
			""
		],
		"\n"
	)
	const drawn = Arr.map(
		tables,
		({ t, found }) =>
			`${t.label}: ${found.length} situations, ${distinctOf(found).length} witnesses, the last at case ${Arr.reduce(found, 0, (most, f) => Math.max(most, f.index))}`
	)
	return { text, drawn }
}

/**
 * Writes `modules` as `writer` writes them (moduleText), each table's searches logged, then formats them by oxfmt: a
 * tier's writer's whole run.
 */
export const writeModules = (modules: Arr.NonEmptyReadonlyArray<WitnessModule>, writer: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		for (const m of modules) {
			const { text, drawn } = moduleText(m, writer)
			yield* fs.writeFileString(m.path, text)
			for (const line of drawn) {
				yield* Console.log(line)
			}
		}
		const formatted = yield* run(
			"pnpm",
			["exec", "toolchain-oxfmt", ...Arr.map(modules, (m) => m.path)],
			runOptions
		)
		if (formatted.status !== 0) {
			return yield* Effect.die(new Error(`oxfmt failed: ${formatted.stderr}`))
		}
	})
