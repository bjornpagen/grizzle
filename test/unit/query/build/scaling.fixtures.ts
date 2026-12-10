/** What the properties of scaling.test.ts read: its spaces, models and helpers. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, type Aimed, array, constant, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { decodeDesc, type QueryDesc } from "#compiler/ir/desc.ts"
import { param } from "#compiler/public/query.ts"
import {
	type OrderedValue,
	queryOver as query,
	type QueryValue,
	varsOver as v
} from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { queryState } from "#compiler/query/build/state.ts"
import { containersOf, freshContainers, keyOrders } from "#test/support/containers.ts"
import { Task, Work } from "#test/support/fixtures/api/work.ts"
import { sitesRead } from "#test/support/sites.ts"

/** A query value's Description, read from its state, pending attachment children or not. */
const descOf = (value: unknown): QueryDesc => defined(queryState(value), "a query's state").desc

/** The i-th arm: a rule over Task with a parameter of its own. */
const arm = (i: number) => (r: RuleValue) => {
	const { account, kind } = v(Task, "task")
	const id = param(`task${i}`, Task.fields.id)
	return r.match(Task, { id, account, kind }).find({ id, account, kind })
}

/** An attachment child over the parent's account. */
const childOf = (p: Readonly<Record<string, unknown>>) =>
	query(Work).rule((r: RuleValue) => {
		const { id } = v(Task, "task")
		return r.match(Task, { id, account: p["account"] }).find({ id })
	})

/** A query over the chain so far, matching its rows. */
const importing = (q: QueryValue): QueryValue =>
	query(Work).rule((r: RuleValue) => {
		const vars = v(q, "out")
		return r.match(q, vars).find(vars)
	})

/** One step of each kind, with the Descriptions it adds that were built before it: an attachment's child. */
const stepKinds = ["rule", "named", "attach", "import"] as const

export type StepKind = (typeof stepKinds)[number]

/** A chain of steps of one kind, its length drawn from 2 to 400. */
interface Chain {
	readonly kind: StepKind
	readonly steps: number
}

/** A chain of `kind`'s steps. */
const chainOf =
	(kind: Gen<StepKind>): Gen<Chain> =>
	(source) => ({ kind: source.draw(kind), steps: source.draw(int(2, 400)) })

/**
 * The step-count property's space: chains of any step kind, and a steered case whose turn aims at a pending kind drawn
 * as a chain of it, so the steered phase reaches every situation in at most as many cases as there are.
 */
export const chainSpace: Aimed<Chain, StepKind> = aimed(chainOf(element(stepKinds)), {
	rule: chainOf(constant("rule")),
	named: chainOf(constant("named")),
	attach: chainOf(constant("attach")),
	import: chainOf(constant("import"))
})

/** Generated steps and how many rows a page of the chain takes. */
type Steps = readonly [ReadonlyArray<StepKind>, number]

/** The steps `kinds` draws, and a take of 1 to 5. */
const stepsOf =
	(kinds: Gen<ReadonlyArray<StepKind>>): Gen<Steps> =>
	(source) =>
		[source.draw(kinds), source.draw(int(1, 5))] as const

/**
 * The generated-chain property's space: up to eight steps of any kinds, and a steered case whose turn aims at a pending
 * kind drawn as one step of it followed by up to seven of any kinds, so the steered phase reaches every situation in at
 * most as many cases as there are.
 */
export const stepsSpace: Aimed<Steps, StepKind> = aimed(
	stepsOf(array(element(stepKinds), { min: 0, max: 8 })),
	{
		rule: stepsOf((source) => [
			"rule",
			...source.draw(array(element(stepKinds), { min: 0, max: 7 }))
		]),
		named: stepsOf((source) => [
			"named",
			...source.draw(array(element(stepKinds), { min: 0, max: 7 }))
		]),
		attach: stepsOf((source) => [
			"attach",
			...source.draw(array(element(stepKinds), { min: 0, max: 7 }))
		]),
		import: stepsOf((source) => [
			"import",
			...source.draw(array(element(stepKinds), { min: 0, max: 7 }))
		])
	}
)

/** The i-th step of `kind` on `q`, and the Descriptions built before it that the step's Description holds. */
const stepOf = (
	kind: StepKind,
	q: QueryValue,
	i: number
): { readonly after: QueryValue; readonly given: ReadonlyArray<unknown> } => {
	switch (kind) {
		case "rule":
			return { after: q.rule(arm(i)), given: [] }
		case "named":
			return { after: q.named(`stage${i}`), given: [] }
		case "attach": {
			const children: Array<unknown> = []
			const after = q.attach(
				`a${i}`,
				(p: Readonly<Record<string, unknown>>) => {
					const child = childOf(p)
					children.push(child)
					return child
				},
				"array"
			)
			return { after, given: Arr.map(children, descOf) }
		}
		case "import":
			return { after: importing(q), given: [] }
	}
}

/** The containers each of `n` steps of `kind` builds. */
export const counts = (kind: StepKind, n: number): ReadonlyArray<number> => {
	const out: Array<number> = []
	let before = query(Work).rule(arm(0))
	for (let i = 1; i <= n; i++) {
		const { after, given } = stepOf(kind, before, i)
		const known = containersOf(given, containersOf(descOf(before), new Set()))
		out.push(freshContainers(descOf(after), known))
		before = after
	}
	return out
}

/**
 * The old path's check: the Description equals a whole decode of a plain copy of it, keys in the same order, its
 * locations' sites read as JSON would carry them (sitesRead).
 */
export const asTheOldPath = (value: QueryValue | OrderedValue): void => {
	const desc = descOf(value)
	const read = sitesRead(desc)
	const whole = decodeDesc("query", structuredClone(read))
	if (!whole.ok) {
		throw whole.error
	}
	assert.deepEqual(read, whole.value)
	assert.deepEqual(keyOrders(read), keyOrders(whole.value))
	assert.ok(
		Arr.every([...containersOf(desc, new Set())], (c) => Object.isFrozen(c)),
		"the Description is frozen throughout"
	)
}

/** The values a chain of steps builds in turn from a one-arm query, each step drawn by kind, then ordered and taken. */
export const built = (
	kinds: ReadonlyArray<StepKind>,
	take: number
): ReadonlyArray<QueryValue | OrderedValue> => {
	const out: Array<QueryValue | OrderedValue> = []
	let at = query(Work).rule(arm(0))
	for (const [i, kind] of kinds.entries()) {
		at = stepOf(kind, at, i + 1).after
		out.push(at)
	}
	const ordered = at.orderBy(["account", "asc"])
	return [...out, ordered, ordered.take(take)]
}
