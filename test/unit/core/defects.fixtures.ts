/** What the property of defects.test.ts reads: its space of compiles, each the items it runs, and the model's answer. */

import {
	type DefectLog,
	defect,
	defectsKept,
	type MetDefect
} from "@bjornpagen/grizzle-text/base/invariant"
import { array, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"

/** One item an inner compile runs: it answers, or dies of a defect. */
type Leaf = "answers" | "defect"

/**
 * One item a compile runs: it answers, dies of a defect, or is an inner compile of its own items over a log of its own
 * (a login's reads over its programs), which refuses (`refused`) or answers once it ran them.
 */
export type Item =
	| { readonly kind: "answers" }
	| { readonly kind: "defect" }
	| {
			readonly kind: "inner"
			readonly items: ReadonlyArray<Leaf>
			readonly refused: boolean
	  }

/** A compile: its items, in order, and whether it refuses once it ran them. */
export interface Compile {
	readonly items: ReadonlyArray<Item>
	readonly refused: boolean
}

const leafGen: Gen<Leaf> = element(["answers", "defect"])

const itemGen: Gen<Item> = weighted<Item>([
	[2, () => ({ kind: "answers" })],
	[1, () => ({ kind: "defect" })],
	[
		2,
		(source) => ({
			kind: "inner",
			items: source.draw(array(leafGen, { min: 0, max: 3 })),
			refused: source.draw(element([false, true]))
		})
	]
])

export const compileGen: Gen<Compile> = (source) => ({
	items: source.draw(array(itemGen, { min: 0, max: 5 })),
	refused: source.draw(element([false, true]))
})

export type DefectFeature =
	| "a compile that meets no defect"
	| "a defect of an item"
	| "a defect of an inner compile's item"
	| "defects of two items"
	| "a refusal beside a defect"

/** A place, its positions joined by dots. */
const dotted = (at: ReadonlyArray<number>): string => Arr.join(Arr.map(at, String), ".")

/** The defect item `at`'s run dies of, named by its place. */
const what = (at: ReadonlyArray<number>): string => `the item at ${dotted(at)} broke`

/** A refusal's message, named by the compile's place. */
const refusal = (at: ReadonlyArray<number>): string => `the compile at ${dotted(at)} refused`

/** A compile's answer: the items that answered, by place, or its refusal. */
type Answer = { readonly answered: ReadonlyArray<string>; readonly refused: string | undefined }

const refusals = (answer: Answer): ReadonlyArray<string> =>
	answer.refused === undefined ? [] : [answer.refused]

/** `items` run over `log`, each kept at its place, an inner one over a log of its own (defectsKept). */
const ran = (
	items: ReadonlyArray<Item | Leaf>,
	at: ReadonlyArray<number>,
	refused: boolean,
	log: DefectLog
): Answer => {
	const answered: Array<string> = []
	for (const [i, item] of items.entries()) {
		const place = [...at, i]
		const kept = log.kept(`item ${i}`, (): ReadonlyArray<string> => {
			const kind = typeof item === "string" ? item : item.kind
			if (kind === "defect") {
				return defect(what(place))
			}
			if (typeof item !== "string" && item.kind === "inner") {
				return defectsKept((inner) => ran(item.items, place, item.refused, inner), refusals)
					.answered
			}
			return [dotted(place)]
		})
		if (kept.ok) {
			for (const place of kept.value) {
				answered.push(place)
			}
		}
	}
	return { answered, refused: refused ? refusal(at) : undefined }
}

/** The compile run as a compile runs its items over a log (defectsKept): its answer, or the defects it throws. */
export const runCompile = (compile: Compile): Answer =>
	defectsKept((log) => ran(compile.items, [], compile.refused, log), refusals)

/**
 * The model: every defect item, each at the places of the items it stands in, outermost first, in the order the compile
 * reaches it; beside them every refusal, an inner compile's where one of its items met a defect or after it, in order,
 * and the compile's own last.
 */
export const modelOf = (
	compile: Compile
): { readonly met: ReadonlyArray<MetDefect>; readonly beside: ReadonlyArray<string> } => {
	const met: Array<MetDefect> = []
	const beside: Array<string> = []
	for (const [i, item] of compile.items.entries()) {
		if (item.kind === "defect") {
			met.push({ at: [`item ${i}`], what: what([i]) })
		}
		if (item.kind === "inner") {
			const inner = Arr.flatMap(item.items, (leaf, j): ReadonlyArray<MetDefect> =>
				leaf === "defect" ? [{ at: [`item ${i}`, `item ${j}`], what: what([i, j]) }] : []
			)
			for (const m of inner) {
				met.push(m)
			}
			if (inner.length > 0 && item.refused) {
				beside.push(refusal([i]))
			}
		}
	}
	if (compile.refused) {
		beside.push(refusal([]))
	}
	return { met, beside }
}

/** The answered items the model expects where no defect is met: every answering item's place, an inner's by its own. */
export const answeredOf = (compile: Compile): ReadonlyArray<string> =>
	Arr.flatMap(compile.items, (item, i) =>
		item.kind === "answers"
			? [`${i}`]
			: item.kind === "inner"
				? Arr.flatMap(item.items, (leaf, j) => (leaf === "answers" ? [`${i}.${j}`] : []))
				: []
	)
