/** What the properties of roundtrip.test.ts read: its spaces, models and helpers. */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	array,
	boolean,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	string,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { ALLEN } from "#compiler/allen/mask.ts"
import { type Direction, directions } from "#compiler/core/order.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { decodeDesc, descText, type QueryDesc } from "#compiler/ir/desc.ts"
import { toQueryDescription } from "#compiler/ir/describe.ts"
import { closedId, numeric } from "#compiler/public/fields.ts"
import { param as queryParam } from "#compiler/public/query.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import {
	isOrderedValue,
	isQueryValue,
	type OrderedValue,
	queryOver as query,
	type QueryValue,
	varsOver as v
} from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { queryState } from "#compiler/query/build/state.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { fromQueryDescription, queryFromDesc } from "#test/support/describe.ts"
import { AutomaticTask, Kind, Task, TaskNote, Work } from "#test/support/fixtures/api/work.ts"
import { at, Booking, descOf, Schedule } from "#test/support/unit/query/fixtures.ts"

const text = (q: unknown): string => {
	const t = descText(descOf(q))
	if (!t.ok) {
		throw t.error
	}
	return t.value
}

const rebuilt = (desc: QueryDesc, schema: unknown): QueryValue | OrderedValue => {
	const value = queryFromDesc(desc, schema)
	if (!value.ok) {
		throw value.error
	}
	return value.value
}

/** A rebuilt Query, checked to be one. */
export const rebuiltQuery = (desc: QueryDesc, schema: unknown): QueryValue => {
	const value = rebuilt(desc, schema)
	if (!isQueryValue(value)) {
		throw new Error("not a Query")
	}
	return value
}

/** The parent variables an attachment passes its child, as the builder's untyped core reads them. */
type ParentVars = Readonly<Record<string, unknown>>

const viaDescription = (desc: QueryDesc): QueryDesc => {
	const description = toQueryDescription(desc)
	if (!description.ok) {
		throw description.error
	}
	/** Transported as JSON text, as a caller stores and sends it. */
	const parsed = fromQueryDescription(trustedJson<unknown>(jsonText(description.value)))
	if (!parsed.ok) {
		throw parsed.error
	}
	const decoded = fromQueryDescription(description.value)
	if (!decoded.ok) {
		throw decoded.error
	}
	assert.deepEqual(descText(parsed.value), descText(decoded.value))
	return parsed.value
}

/** The names a heading carries: its fields in heading order, and its attachments. */
export const names = (q: unknown) => {
	const h = queryState(q)?.heading
	if (h === undefined) {
		throw new Error("not a query value")
	}
	return { fields: [...h.fields.keys()], attached: Arr.sort([...h.attached], Order.String) }
}

/** Generated queries: arms over a schema, then a chain of combinators, then an ending. */
type Op =
	| { readonly op: "rule"; readonly arm: number }
	| { readonly op: "named" }
	| { readonly op: "attach" }
	| {
			readonly op: "take"
			readonly k: number
			readonly dir: Direction
			readonly param: boolean
	  }
	| { readonly op: "import" }

/** The chain may end ordered: an Ordered is no Query, so the ending is drawn apart from the ops and applied last. */
type Ending = { readonly kind: "set" } | { readonly kind: "ordered"; readonly dir: Direction }

/** A schema's generated queries: the arms drawn over it, how each builds a rule, a key to order by, and a child. */
interface Grammar<A> {
	readonly schema: unknown
	readonly arms: Gen<A>
	readonly rule: (arm: A) => (r: RuleValue) => FinishedValue
	/** A field every arm's head has, to order by. */
	readonly key: string
	readonly child: (p: ParentVars) => QueryValue
}

/** An op of `kind` over `armCount` arms. */
const opOf = (kind: Op["op"], armCount: number): Gen<Op> => {
	switch (kind) {
		case "rule":
			return map(int(0, armCount - 1), (arm): Op => ({ op: "rule", arm }))
		case "named":
			return constant({ op: "named" })
		case "attach":
			return constant({ op: "attach" })
		case "take":
			return (source) => ({
				op: "take",
				k: source.draw(int(1, 5)),
				dir: source.draw(element(directions)),
				param: source.draw(boolean)
			})
		case "import":
			return constant({ op: "import" })
	}
}

const opGen = (armCount: number): Gen<Op> =>
	weighted<Op>([
		[1, opOf("rule", armCount)],
		[1, opOf("named", armCount)],
		[1, opOf("attach", armCount)],
		[1, opOf("take", armCount)],
		[1, opOf("import", armCount)]
	])

const endings: Arr.NonEmptyReadonlyArray<Ending> = [
	{ kind: "set" },
	{ kind: "ordered", dir: "asc" },
	{ kind: "ordered", dir: "desc" }
]

const endingGen: Gen<Ending> = element<Ending>(endings)

/** One op applied to the chain so far; `i` numbers its names. */
const applyOp = <A>(
	gen: Grammar<A>,
	out: QueryValue,
	arms: ReadonlyArray<A>,
	op: Op,
	i: number
): QueryValue => {
	switch (op.op) {
		case "rule":
			return out.rule(gen.rule(at(arms, op.arm)))
		case "named":
			return out.named(`stage${i}`)
		case "attach":
			return out.attach(`a${i}`, gen.child, "array")
		case "take":
			return out.orderBy([gen.key, op.dir]).take(op.param ? "batch" : op.k)
		case "import":
			return query(gen.schema).rule((r: RuleValue) => {
				const vars = v(out, "out")
				return r.match(out, vars).find(vars)
			})
	}
}

/** Applies `ops` to `q`, numbering names from `offset` so a split chain names its stages as the whole chain does. */
const applyOps = <A>(
	gen: Grammar<A>,
	q: QueryValue,
	arms: ReadonlyArray<A>,
	ops: ReadonlyArray<Op>,
	offset: number
): QueryValue => Arr.reduce(ops, q, (out, op, j) => applyOp(gen, out, arms, op, offset + j))

/** The chain's ending, applied after every op. */
const ended = <A>(gen: Grammar<A>, q: QueryValue, ending: Ending): QueryValue | OrderedValue =>
	ending.kind === "set" ? q : q.orderBy([gen.key, ending.dir])

/** A generated chain: its arms, its ops, its ending and where it is cut. */
type Chain<A> = readonly [ReadonlyArray<A>, ReadonlyArray<Op>, Ending, number]

/** A chain over a grammar of the ops, ending and cut drawn: one to three arms before them. */
const chainOf =
	<A>(
		gen: Grammar<A>,
		ops: Gen<ReadonlyArray<Op>>,
		ending: Gen<Ending>,
		cut: Gen<number>
	): Gen<Chain<A>> =>
	(source) =>
		[
			source.draw(array(gen.arms, { min: 1, max: 3 })),
			source.draw(ops),
			source.draw(ending),
			source.draw(cut)
		] as const

/** Up to four ops of any kind, and a cut anywhere. */
const anyOps = array(opGen(3), { min: 0, max: 4 })
const anyCut = int(0, 2 ** 31 - 1)

/** An op of `kind`, and then up to three of any kind. */
const opsLeadingWith =
	(kind: Op["op"]): Gen<ReadonlyArray<Op>> =>
	(source) => [source.draw(opOf(kind, 3)), ...source.draw(array(opGen(3), { min: 0, max: 3 }))]

/** What a generated chain reaches: each op, each ending, and a cut inside the chain. */
export type ChainFeature = `op ${Op["op"]}` | `ending ${Ending["kind"]}` | "a cut inside the chain"

export const chainFeatures = [
	"op rule",
	"op named",
	"op attach",
	"op take",
	"op import",
	"ending set",
	"ending ordered",
	"a cut inside the chain"
] as const satisfies ReadonlyArray<ChainFeature>

/**
 * A chain reaching `feature` on every draw: one whose first op is of its kind, one of its ending, or one of two to four
 * ops cut after its first, which a round trip cuts at the cut modulo the ops' count and one.
 */
const chainAim = <A>(gen: Grammar<A>, feature: (typeof chainFeatures)[number]): Gen<Chain<A>> => {
	switch (feature) {
		case "op rule":
			return chainOf(gen, opsLeadingWith("rule"), endingGen, anyCut)
		case "op named":
			return chainOf(gen, opsLeadingWith("named"), endingGen, anyCut)
		case "op attach":
			return chainOf(gen, opsLeadingWith("attach"), endingGen, anyCut)
		case "op take":
			return chainOf(gen, opsLeadingWith("take"), endingGen, anyCut)
		case "op import":
			return chainOf(gen, opsLeadingWith("import"), endingGen, anyCut)
		case "ending set":
			return chainOf(gen, anyOps, constant(endings[0]), anyCut)
		case "ending ordered":
			return chainOf(
				gen,
				anyOps,
				element<Ending>([
					{ kind: "ordered", dir: "asc" },
					{ kind: "ordered", dir: "desc" }
				]),
				anyCut
			)
		case "a cut inside the chain":
			return chainOf(gen, array(opGen(3), { min: 2, max: 4 }), endingGen, constant(1))
	}
}

/**
 * The generated-chain properties' space over a grammar: one to three arms, up to four ops after them, an ending and
 * where to cut it, and a steered case whose turn aims at a pending situation drawn at it (chainAim), so the steered
 * phase reaches every situation in at most as many cases as there are.
 */
export const generatedChains = <A>(gen: Grammar<A>): Steered<Chain<A>, ChainFeature> =>
	steeredAt(chainOf(gen, anyOps, endingGen, anyCut), {
		"op rule": chainAim(gen, "op rule"),
		"op named": chainAim(gen, "op named"),
		"op attach": chainAim(gen, "op attach"),
		"op take": chainAim(gen, "op take"),
		"op import": chainAim(gen, "op import"),
		"ending set": chainAim(gen, "ending set"),
		"ending ordered": chainAim(gen, "ending ordered"),
		"a cut inside the chain": chainAim(gen, "a cut inside the chain")
	})

/**
 * The round trip of one generated chain over a grammar: its Description decodes and is canonical, is built alike twice,
 * rebuilds to the same text directly and through a QueryDescription, keeps its heading's names, and a prefix rebuilt and
 * resumed is the whole chain.
 */
export const chainRoundTrip =
	<A>(gen: Grammar<A>) =>
	([armsIn, ops, ending, cut]: Chain<A>, c: Case<ChainFeature>): Effect.Effect<void> =>
		Effect.sync(() => {
			c.noteAll(Arr.map(ops, (op): ChainFeature => `op ${op.op}`))
			c.note(`ending ${ending.kind}`)
			const arms = [...armsIn, ...armsIn, ...armsIn]
			const chain = (part: ReadonlyArray<Op>, offset: number): QueryValue =>
				applyOps(gen, query(gen.schema).rule(gen.rule(at(arms, 0))), arms, part, offset)
			const q = ended(gen, chain(ops, 0), ending)
			/** descOf asserts the Description canonical: no provisional spelling, every clause variable listed. */
			const desc = descOf(q)
			assert.equal(decodeDesc("query", desc).ok, true)
			assert.equal(text(ended(gen, chain(ops, 0), ending)), text(q))
			const back = rebuilt(desc, gen.schema)
			assert.equal(text(back), text(q))
			assert.equal(text(rebuilt(viaDescription(desc), gen.schema)), text(q))
			assert.equal(isOrderedValue(back), ending.kind === "ordered")
			assert.deepEqual(names(back), names(q))
			/**
			 * Rebuilding a prefix of the chain and applying the rest, then the ending, gives the whole chain's Description.
			 */
			const k = cut % (ops.length + 1)
			if (k > 0 && k < ops.length) {
				c.note("a cut inside the chain")
			}
			const prefix = rebuiltQuery(descOf(chain(ops.slice(0, k), 0)), gen.schema)
			const resumed = ended(gen, applyOps(gen, prefix, arms, ops.slice(k), k), ending)
			assert.equal(text(resumed), text(q))
			assert.deepEqual(names(resumed), names(q))
		})

/**
 * Over the worked example's schema: matches, negations, parameter filters, between with parameter bounds (a bound that
 * is its argument is refused, query/build/self-comparison.ts selfComparison), Type.cast, cond and
 * base, in, an interior stage, a bound import, and aggregate heads. A cond's first branch is a term, never a literal
 * or a parameter, since it types the conditional (scalar/compute/builders.ts cond): condLiteral states its literal
 * second.
 */
interface WorkArm {
	/** The task's kind bound to a literal, or left free. */
	readonly kind: "Automatic" | "Manual" | "free"
	readonly budget: boolean
	readonly note: boolean
	readonly noNote: boolean
	readonly byAccount: boolean
	readonly between: boolean
	readonly compute: "none" | "cast" | "numeric" | "cond" | "condLiteral" | "base"
	readonly inList: boolean
	readonly interior: boolean
	readonly bind: boolean
	readonly head: "plain" | "count" | "sum"
}

const notesOf = query(Work).rule((r: RuleValue) => {
	const { note } = v(TaskNote, "taskNote")
	return r.match(TaskNote, { task: queryParam("task", TaskNote.fields.task), note }).find({ note })
})

export const work: Grammar<WorkArm> = {
	schema: Work,
	arms: (source) => ({
		kind: source.draw(element(["Automatic", "Manual", "free"] as const)),
		budget: source.draw(boolean),
		note: source.draw(boolean),
		noNote: source.draw(boolean),
		byAccount: source.draw(boolean),
		between: source.draw(boolean),
		compute: source.draw(
			element(["none", "cast", "numeric", "cond", "condLiteral", "base"] as const)
		),
		inList: source.draw(boolean),
		interior: source.draw(boolean),
		bind: source.draw(boolean),
		head: source.draw(element(["plain", "count", "sum"] as const))
	}),
	rule: (arm) => (r: RuleValue) => {
		const { id, account } = v(Task, "task")
		const { budget } = v(AutomaticTask, "automaticTask")
		const { note } = v(TaskNote, "taskNote")
		let rule = r.match(
			Task,
			arm.kind === "free" ? { id, account } : { id, account, kind: arm.kind }
		)
		const needsBudget = arm.budget || arm.head === "sum" || arm.between || arm.compute !== "none"
		if (needsBudget) {
			rule = rule.match(AutomaticTask, { task: id, budget })
		}
		if (arm.note) {
			rule = rule.match(TaskNote, { task: id, note })
		}
		if (arm.interior) {
			const automatic = r.interior((r2: RuleValue) => {
				const { task, budget: b } = v(AutomaticTask, "automaticTask")
				return r2.match(AutomaticTask, { task, budget: b }).find({ task, budget: b })
			})
			const { budget: staged } = v(automatic, "automatic")
			rule = rule.match(automatic, { task: id, budget: staged })
		}
		if (arm.bind) {
			const bound = notesOf.bind({ task: id })
			const { note: imported } = v(bound, "bound")
			rule = rule.match(bound, { note: imported })
		}
		if (arm.noNote) {
			rule = rule.where(r.not(TaskNote, { task: id }))
		}
		if (arm.byAccount) {
			rule = rule.where(logicValue.eq(account, paramValue("account", Task.fields.account)))
		}
		if (arm.between) {
			rule = rule.where(
				logicValue.between(
					budget,
					queryParam("least", AutomaticTask.fields.budget),
					queryParam("most", AutomaticTask.fields.budget)
				)
			)
		}
		if (arm.inList) {
			rule = rule.where(logicValue.in(id, ["a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"]))
		}
		const extra =
			arm.compute === "cast"
				? { x: computeCore.cast(computeCore.base(budget), numeric(19, 0)) }
				: arm.compute === "numeric"
					? { x: computeCore.cast(computeCore.base(budget), numeric) }
					: arm.compute === "cond"
						? {
								x: computeCore.cond(
									logicValue.eq(account, paramValue("account", Task.fields.account)),
									computeCore.base(budget),
									0n
								)
							}
						: arm.compute === "condLiteral"
							? { x: computeCore.cond(logicValue.le(budget, 1n), computeCore.base(budget), 0n) }
							: arm.compute === "base"
								? { x: computeCore.base(budget) }
								: {}
		switch (arm.head) {
			case "plain":
				return rule.find({ id, account, ...extra })
			case "count":
				return rule.find({ account, n: r.count(), ...extra })
			case "sum":
				return rule.find({ account, total: r.sum(budget), ...extra })
		}
	},
	key: "account",
	child: (p: ParentVars) =>
		query(Work).rule((r: RuleValue) => {
			const { id } = v(Task, "task")
			return r.match(Task, { id, account: p["account"] }).find({ id })
		})
}

/** Over the range example's schedule: Allen masks and point membership between two range variables, and the producers. */
interface RangeArm {
	readonly allen: boolean
	readonly pointIn: boolean
	readonly producer: "none" | "intersection" | "difference" | "pack"
}

export const ranges: Grammar<RangeArm> = {
	schema: Schedule,
	arms: (source) => ({
		allen: source.draw(boolean),
		pointIn: source.draw(boolean),
		producer: source.draw(element(["none", "intersection", "difference", "pack"] as const))
	}),
	rule: (arm) => (r: RuleValue) => {
		const a = v(Booking, "first")
		const b = v(Booking, "second")
		let rule = r.match(Booking, { room: a["room"], during: a["during"] })
		const pair =
			arm.allen || arm.pointIn || arm.producer === "intersection" || arm.producer === "difference"
		if (pair) {
			rule = rule.match(Booking, { room: a["room"], during: b["during"] })
		}
		if (arm.allen) {
			rule = rule.where(r.allen(a["during"], ALLEN.intersects, b["during"]))
		}
		if (arm.pointIn) {
			rule = rule.where(r.pointIn(computeCore.lower(b["during"]), a["during"]))
		}
		switch (arm.producer) {
			case "none":
				return rule.find({ room: a["room"], during: a["during"] })
			case "intersection":
				return rule.find({ room: a["room"], overlap: r.intersection(a["during"], b["during"]) })
			case "difference":
				return rule.find({ room: a["room"], rest: r.difference(a["during"], b["during"]) })
			case "pack":
				return rule.find({ room: a["room"], covered: r.pack(a["during"]) })
		}
	},
	key: "room",
	child: (p: ParentVars) =>
		query(Schedule).rule((r: RuleValue) => {
			const { during, guest } = v(Booking, "booking")
			return r.match(Booking, { room: p["room"], during, guest }).find({ guest })
		})
}

const automatic = () =>
	query(Work).rule((r: RuleValue) => {
		const { id, account } = v(Task, "task")
		const { budget } = v(AutomaticTask, "automaticTask")
		return r
			.match(Task, { id, account, kind: "Automatic" })
			.match(AutomaticTask, { task: id, budget })
			.find({ id, account, budget })
	})

const noteChild = (t: ParentVars) =>
	query(Work).rule((r: RuleValue) => {
		const { note } = v(TaskNote, "taskNote")
		return r.match(TaskNote, { task: t["id"], note }).find({ note })
	})

/**
 * A query with the note attachment, from an attach stage or from an arm's attach, and an operation on it once
 * rebuilt: the rebuilt query knows its attachment's name as the original did.
 */
export type Attached = "an attach stage" | "an arm's attach"

export type Operation = "attach the name again" | "attach another name" | "order by the attachment"

export const attachedQuery = (from: Attached): QueryValue =>
	from === "an attach stage"
		? automatic().attach("note", noteChild, "array")
		: query(Work).rule((r: RuleValue) => {
				const { id } = v(Task, "task")
				return r.match(Task, { id }).find({ id }).attach("note", noteChild, "array")
			})

export const operate = (q: QueryValue, operation: Operation) => () => {
	switch (operation) {
		case "attach the name again":
			return q.attach("note", noteChild, "array")
		case "attach another name":
			return q.attach("other", noteChild, "array")
		case "order by the attachment":
			return q.orderBy(["note", "asc"])
	}
}

/** Task's kinds as a recursive row typed by the roster, whose literal handles are checked against the roster. */
const kinds = () =>
	query(Work).recursive("Kinds", {
		row: { task: Task.fields.id, kind: closedId(Kind) },
		base: [
			(r: RuleValue) => {
				const { id, kind } = v(Task, "task")
				return r.match(Task, { id, kind }).find({ task: id, kind })
			}
		],
		rec: [
			(r: RuleValue, s: object) =>
				r
					.match(s, {})
					.find({ task: queryParam("t", Task.fields.id), kind: queryParam("k", closedId(Kind)) })
		]
	})

export const matchingKind = (q: unknown, handle: string) => () =>
	query(Work).rule((r: RuleValue) => {
		const { task } = v(q, "q")
		return r.match(q, { task, kind: handle }).find({ task })
	})

export const original = kinds()

export const back = rebuilt(descOf(original), Work)

export const handles: ReadonlyArray<string> = Kind.handles

export type Handle = "a roster handle" | "no handle"

/** A text a match compares a rebuilt row's handle with: one of Kind's handles, or a printable text of up to eight. */
const handleGen: Gen<string> = weighted([
	[1, element(nonEmpty(handles, "Kind's handles"))],
	[1, string(codePoint(0x20, 0x7e), { min: 0, max: 8 })]
])

/**
 * A text reaching `situation` on every draw: one of Kind's handles, or the empty text, which no roster's handle is (a
 * roster's handles are names).
 */
const handleAim = (situation: Handle): Gen<string> => {
	switch (situation) {
		case "a roster handle":
			return element(nonEmpty(handles, "Kind's handles"))
		case "no handle":
			return constant("")
	}
}

/**
 * The rebuilt-row property's space: handleGen, and a steered case whose turn aims at a pending situation drawn at it
 * (handleAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const handleSpace: Aimed<string, Handle> = aimed(handleGen, {
	"a roster handle": handleAim("a roster handle"),
	"no handle": handleAim("no handle")
})
