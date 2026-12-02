/** What the properties of shape.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import type { CheckoutDir } from "@bjornpagen/testing/checkout"
import {
	aimed,
	type Aimed,
	array,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string,
	subarray,
	uniqueArray,
	weighted
} from "@bjornpagen/testing/gen"
import { type Drawn, wild, type WildKind } from "@bjornpagen/testing/lsw"
import { double } from "@bjornpagen/testing/values"
import { Array as Arr, Data, Record as Rec } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import * as S from "#compiler/ir/shape.ts"
import type { Place } from "#test/support/assert.ts"
import { pickGen, pickOf } from "#test/support/pick.ts"
import { run } from "#test/support/process.ts"

/** A point: an integer x and an optional nonempty label. */
const point = S.structWith({ x: S.integer }, { label: S.nonEmptyString })

/** A list of points. */
const points = S.array(point)

/**
 * A case whose own optional field is named like the discriminator, of a text no tag of the case is: the decode reads
 * that member as the discriminator, so a field read in its place would refuse it.
 */
const mark = S.structWith(
	{},
	{ kind: S.refine(S.string, (text) => text !== "mark", "a text other than the case's tag") }
)

/** A point as shape decodes it: its x, and its label where it states one. */
type Point = { readonly x: number; readonly label?: string }

/** What shape decodes: a point, a list of points, or a mark, by kind. */
type Shaped =
	| ({ readonly kind: "point" } & Point)
	| { readonly kind: "list"; readonly items: ReadonlyArray<Point> }
	| { readonly kind: "mark" }

/** The shape every property decodes: a point, a list of points, or a mark, by kind. */
export const shape = S.tagged<Shaped>()("kind", { point, list: S.struct({ items: points }), mark })

/** A 32-bit integer: a point's coordinate, a list's item and a record's value. */
const int4Gen = int(-(2 ** 31), 2 ** 31 - 1)

/** A point, its label stated or not. */
const pointGen: Gen<{ readonly x: number; readonly label?: string }> = oneOf<{
	readonly x: number
	readonly label?: string
}>([
	(source) => ({ x: source.draw(int4Gen) }),
	(source) => ({
		x: source.draw(int4Gen),
		label: source.draw(string(codePoint(0x20, 0x7e), { min: 1, max: 4 }))
	})
])

/**
 * A live value of `shape`: a point, its label stated or not, a list of them, or the case that names a field like the
 * discriminator.
 */
const liveGen: Gen<unknown> = oneOf<unknown>([
	map(pointGen, (p) => ({ kind: "point", ...p })),
	map(array(pointGen, { min: 0, max: 4 }), (items) => ({ kind: "list", items })),
	constant({ kind: "mark" })
])

/** A path from a value's root to one of its members. */
type Path = ReadonlyArray<string | number>

/** Whether a value is a plain object: an object that is no array. */
const isObject = (v: unknown): v is Readonly<Record<string, unknown>> =>
	typeof v === "object" && v !== null && !Arr.isArray(v)

/** The own enumerable string keys of a plain object, as Object.keys lists them. */
export const keysOf = (fields: Readonly<Record<string, unknown>>): ReadonlyArray<string> =>
	Rec.keys(fields)

/** Every path of a plain value a member can be replaced at: the root first, then each member's, depth first. */
export const sitesOf = (value: unknown): readonly [Path, ...Array<Path>] => {
	const below = (v: unknown, at: Path): ReadonlyArray<Path> =>
		Arr.isArray(v)
			? Arr.flatMap(v, (item: unknown, i) => [[...at, i], ...below(item, [...at, i])])
			: isObject(v)
				? Arr.flatMap(Rec.toEntries(v), ([key, member]) => [
						[...at, key],
						...below(member, [...at, key])
					])
				: []
	return [[], ...below(value, [])]
}

/** The member of `value` at `path`. */
const memberAt = (value: unknown, path: Path): unknown =>
	Arr.reduce(path, value, (v: unknown, step) =>
		Arr.isArray(v)
			? v[Number(step)]
			: isObject(v)
				? new Map<string | number, unknown>(Rec.toEntries(v)).get(step)
				: v
	)

/** `value` with its member at `path` replaced by `edit` of it, every container on the way a fresh copy. */
export const edited = (value: unknown, path: Path, edit: (member: unknown) => unknown): unknown => {
	const [head, ...rest] = path
	if (head === undefined) {
		return edit(value)
	}
	if (Arr.isArray(value)) {
		return Arr.map(value, (item: unknown, i) => (i === head ? edited(item, rest, edit) : item))
	}
	if (isObject(value)) {
		return Rec.fromEntries(
			Arr.map(
				Rec.toEntries(value),
				([key, member]) => [key, key === head ? edited(member, rest, edit) : member] as const
			)
		)
	}
	return value
}

/** The place of a refusal at `path` of a value decoded as "v": its label and path. */
export const placeAt = (path: Path): Place => ({ label: "v", path })

/** A plain object's own fields in an instance of a class, whose prototype is no plain object's. */
class Instance {
	constructor(fields: object) {
		Object.assign(this, fields)
	}

	/** Its prototype's own method, which no plain object has. */
	label(): string {
		return "a class instance"
	}
}

/**
 * One way to break a live value at one site, and what the decode must answer: a refusal at a path, or, for a symbol
 * key on the tagged root, which a copy of its string keys drops, the live value's decode.
 */
export type Break =
	| "null"
	| "unknown key"
	| "symbol key refused"
	| "symbol key passed over"
	| "hole"
	| "unknown tag"
	| "missing member"
	| "class instance"

/** What the decode of a broken value must answer: a refusal at a path, or the live value's decode. */
type Outcome = { readonly kind: "refused"; readonly at: Path } | { readonly kind: "passed over" }

/** A live value broken one way at one site, and what its decode must answer. */
interface Broken {
	readonly break: Break
	readonly value: unknown
	readonly outcome: Outcome
}

/** A refusal at `at`. */
const refusedAt = (at: Path): Outcome => ({ kind: "refused", at })

/** Every way to break `live` at one of its sites, by kind: only the kinds the value has a site for. */
export const breaksOf = (live: unknown): ReadonlyArray<Arr.NonEmptyReadonlyArray<Broken>> => {
	const sites = sitesOf(live)
	const objects = Arr.flatMap(sites, (path) => {
		const member = memberAt(live, path)
		return isObject(member) ? [{ path, member }] : []
	})
	const arrays = Arr.flatMap(sites, (path) => {
		const member = memberAt(live, path)
		return Arr.isArray(member) ? [{ path, member }] : []
	})
	const replaced = (path: Path, by: unknown) => edited(live, path, () => by)
	const kinds: ReadonlyArray<ReadonlyArray<Broken>> = [
		Arr.map(sites, (p) => ({ break: "null", value: replaced(p, null), outcome: refusedAt(p) })),
		Arr.map(objects, ({ path, member }) => ({
			break: "unknown key",
			value: replaced(path, { ...member, y: 1 }),
			outcome: refusedAt([...path, "y"])
		})),
		Arr.map(objects, ({ path, member }) => ({
			break: path.length === 0 ? "symbol key passed over" : "symbol key refused",
			value: replaced(path, { ...member, [Symbol("s")]: 1 }),
			outcome: path.length === 0 ? { kind: "passed over" } : refusedAt(path)
		})),
		Arr.map(arrays, ({ path, member }) => {
			const holed: Array<unknown> = [...member]
			holed.length = member.length + 1
			return {
				break: "hole",
				value: replaced(path, holed),
				outcome: refusedAt([...path, member.length])
			}
		}),
		[{ break: "unknown tag", value: replaced(["kind"], "circle"), outcome: refusedAt(["kind"]) }],
		Arr.flatMap(objects, ({ path, member }) =>
			Arr.map(
				Arr.filter(keysOf(member), (key) => key !== "label"),
				(key): Broken => ({
					break: "missing member",
					value: replaced(
						path,
						Rec.fromEntries(Arr.filter(Rec.toEntries(member), ([k]) => k !== key))
					),
					outcome: refusedAt([...path, key])
				})
			)
		),
		Arr.map(objects, ({ path, member }) => ({
			break: "class instance",
			value: replaced(path, new Instance(member)),
			outcome: refusedAt(path)
		}))
	]
	return Arr.filter(kinds, Arr.isReadonlyArrayNonEmpty)
}

/** The case a decoded live value is. */
export type Decoded = "a list of points" | "a point" | "a mark"

/** Where a read threw: a proxy or a throwing getter, at the root or nested. */
export type UnreadableFeature =
	| "proxy at the root"
	| "proxy nested"
	| "throwing getter at the root"
	| "throwing getter nested"

/** A decoder's own throw: one decoder step that throws `defect`, and a value its base shape accepts. */
export class Defect extends Data.Error<{ readonly site: string }> {}

/** The decoder step that throws: a normalization, a refinement or a brand. */
export type DefectKind = "normalize" | "refine" | "brand"

/** Where a shape holds the defective decoder. */
export type DefectSite =
	| "the root"
	| "an array item"
	| "a struct field"
	| "a union's first alternative"
	| "a tagged case"

/** A decoder whose step of `kind` throws `defect`, and a value its base shape accepts. */
export const defective = (
	kind: DefectKind,
	defect: Defect
): { readonly shape: S.Shape<unknown>; readonly value: unknown } => {
	const thrown = (): never => {
		throw defect
	}
	switch (kind) {
		case "normalize":
			return { shape: S.normalized(S.integer, thrown), value: 3 }
		case "refine":
			return { shape: S.refine(S.integer, thrown, "an integer its test passes"), value: 3 }
		case "brand":
			return { shape: S.branded(thrown, S.string), value: "s" }
	}
}

/**
 * The defective decoder placed at `site`, and a value that reaches it there. The union's second alternative accepts the
 * value, so a defect taken for a mismatch would be repaired by it.
 */
export const placed = (
	site: DefectSite,
	inner: { readonly shape: S.Shape<unknown>; readonly value: unknown }
): { readonly shape: S.Shape<unknown>; readonly value: unknown } => {
	switch (site) {
		case "the root":
			return inner
		case "an array item":
			return { shape: S.array(inner.shape), value: [inner.value] }
		case "a struct field":
			return { shape: S.struct({ n: inner.shape }), value: { n: inner.value } }
		case "a union's first alternative":
			return { shape: S.unionShape(inner.shape, S.integer, S.string), value: inner.value }
		case "a tagged case":
			return {
				shape: S.tagged<{ readonly kind: "a"; readonly n: unknown }>()("kind", {
					a: S.struct({ n: inner.shape })
				}),
				value: { kind: "a", n: inner.value }
			}
	}
}

/** A chain of links to an end: a recursive tagged union, each link a container of its own. */
type Chain = { readonly kind: "end" } | { readonly kind: "link"; readonly next: Chain }

/** A chain, decoded through a reference to its body. */
const chainShape: S.Shape<Chain> = S.ref("a chain", () => chainBody)

/** The decoder chainShape refers to (S.ref). */
const chainBody: S.Shape<Chain> = S.tagged<Chain>()("kind", {
	end: S.struct({}),
	link: S.struct({ next: chainShape })
})

/** Arrays inside arrays around an integer: a recursive union whose first alternative refuses every array. */
type Nested = number | ReadonlyArray<Nested>

/** A nested array, decoded through a reference to its body. */
const nestedShape: S.Shape<Nested> = S.ref("a nested array", () => nestedBody)

/** The decoder nestedShape refers to (S.ref). */
const nestedBody: S.Shape<Nested> = S.unionShape(S.integer, S.array(nestedShape))

/** The two recursive shapes, read through the shape of any value. */
type Form = "chain" | "nested array"

/** The recursive shape of a form. */
export const formShape = (form: Form): S.Shape<unknown> =>
	form === "chain" ? chainShape : nestedShape

/** The step each container of a form takes to the next. */
export const stepOf = (form: Form): string | number => (form === "chain" ? "next" : 0)

/** `depth` containers of a form, the innermost around its end. */
export const built = (form: Form, depth: number): unknown => {
	let v: unknown = form === "chain" ? { kind: "end" } : 1
	for (let i = 0; i < depth; i++) {
		v = form === "chain" ? { kind: "link", next: v } : [v]
	}
	return v
}

/** How many containers a decoded value of a form nests, counted down its one path. */
export const depthOf = (form: Form, value: unknown): number => {
	let depth = 0
	for (let v = value; ; depth++) {
		const next: unknown =
			form === "chain" ? (isObject(v) ? v["next"] : undefined) : Arr.isArray(v) ? v[0] : undefined
		if (next === undefined) {
			return depth
		}
		v = next
	}
}

/**
 * The reads of a cycle's links, against the most a decode that refuses the cycle where it meets itself makes: the link
 * of each of its `length` containers once, on the way in, and the link of the one the cycle meets once more, read
 * before that container is refused. A read past them is a decode going round the cycle with no container on its path
 * refused: it throws, which the decode refuses as unreadable, so such a decode ends one read past the cycle, in the
 * memory one pass takes, rather than going round without end.
 */
export class CycleReads {
	readonly most: number
	#made = 0

	constructor(length: number) {
		this.most = length + 1
	}

	/** The reads made so far. */
	get made(): number {
		return this.#made
	}

	/** One read of a link, which answers `next`, or throws once past the most a refusing decode makes. */
	read<A>(next: A): A {
		this.#made++
		if (this.#made > this.most) {
			throw new Error(`a read past the ${this.most} a decode that refuses this cycle makes`)
		}
		return next
	}
}

/**
 * `length` containers of a form, each holding the next and the last holding the one `back` below the root: the root.
 * Each link is an own enumerable getter, read through `reads`, so a plain object or array still holds it.
 */
export const cyclic = (form: Form, length: number, back: number, reads: CycleReads): unknown => {
	const linked = <C extends object>(
		nodes: ReadonlyArray<C>,
		key: string | number
	): C | undefined => {
		for (const [i, container] of nodes.entries()) {
			const next = nodes[i + 1] ?? nodes[back]
			Object.defineProperty(container, key, { enumerable: true, get: () => reads.read(next) })
		}
		return nodes[0]
	}
	return form === "chain"
		? linked(
				Arr.map(indices(length), (): Record<string, unknown> => ({ kind: "link" })),
				"next"
			)
		: linked(
				Arr.map(indices(length), (): Array<unknown> => []),
				0
			)
}

/**
 * The levels a recursion of one frame per container holds on the small stack: at 160 KB, a recursion over a list of
 * 1,000 elements overflows (the testing library's SMALL_STACK).
 */
const smallStackRecursion = 1_000

/**
 * A count of containers: within the levels a recursion holds on the small stack, or past them up to 100,000; a deeper
 * value costs its depth to build and read, so the deepest are drawn the least.
 */
const containers: Gen<number> = weighted([
	[3, int(1, smallStackRecursion)],
	[2, int(smallStackRecursion + 1, 10_000)],
	[1, int(10_001, 100_000)]
])

/** A form: a chain or a nested array. */
const formGen = element<Form>(["chain", "nested array"])

/** What a nested or cyclic value's case reached: its form, and its containers against the small stack. */
export type NestingFeature =
	| Form
	| "no container"
	| "within a small stack's recursion"
	| "past a small stack's recursion"
	| "a cycle back to its root"
	| "a cycle back to its last container"
	| "a cycle back to a container between"

/** What a count of containers reached against the small stack: none, within its recursion, or past it. */
export const depthFeature = (n: number): NestingFeature =>
	n === 0
		? "no container"
		: n > smallStackRecursion
			? "past a small stack's recursion"
			: "within a small stack's recursion"

/** Where a record is decoded: in this test process, or in a child Node started as a library consumer's is. */
export type DecodedIn = "this process" | "a consumer's process"

/**
 * The record `entries` decoded in a child Node started in the checkout a worker runs the repository's code from (a
 * worker tree, under a mutant), with no flag, none of the hardened ones (test/support/process.ts hardenedNode), as a
 * library consumer's is (shape-record.child.ts); this Node reads no NODE_OPTIONS, so none reaches it either. It is Node
 * itself, so the worker's guard records what it reads in its own process. The child is the case's own, run to its exit
 * before the case goes on: one kept across cases would still be running as its unit ended, which the toolchain's runner
 * reads as an observation past every key, so no property of its worker after it would ever be cached.
 */
export const consumerRun = (
	checkout: CheckoutDir,
	entries: ReadonlyArray<readonly [string, number]>
) =>
	run(process.execPath, [`${import.meta.dirname}/shape-record.child.ts`, jsonText(entries)], {
		cwd: checkout,
		env: {}
	})

/** A number a refinement is tried on: an edge case, a 32-bit integer, or a double, a NaN or an infinity. */
const numberGen = oneOf([
	element([
		0,
		-0,
		1,
		-1,
		1.5,
		Number.NaN,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		Number.MAX_SAFE_INTEGER,
		Number.MAX_SAFE_INTEGER + 1,
		-Number.MAX_SAFE_INTEGER - 1
	]),
	int4Gen,
	weighted([
		[8, double(-Number.MAX_VALUE, Number.MAX_VALUE)],
		[1, element([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])]
	])
])

/** A record's key: __proto__, a key of Object.prototype, or printable text. */
const keyGen = oneOf([
	constant("__proto__"),
	element(["constructor", "toString", "a"]),
	string(codePoint(0x20, 0x7e), { min: 1, max: 4 })
])

/** A record's entries: up to five distinct keys, each with its integer. */
const entriesGen: Gen<ReadonlyArray<readonly [string, number]>> = uniqueArray(
	keyGen,
	(key) => (source) => [key, source.draw(int4Gen)] as const,
	{ min: 0, max: 5 }
)

/** Where a record is decoded: in this process seven times in eight. */
const decodedIn = weighted<DecodedIn>([
	[7, constant("this process")],
	[1, constant("a consumer's process")]
])

/** A list of one to four points: a live value holding every break (a nested object, an array, a member to drop). */
const pointListGen: Gen<unknown> = map(array(pointGen, { min: 1, max: 4 }), (items) => ({
	kind: "list",
	items
}))

/** A live value and the picks of its break's kind and site. */
export interface BreakSketch {
	readonly live: unknown
	readonly kind: number
	readonly site: number
}

/** A live value, a break's kind and its site drawn as picks. */
const breakSketchGen: Gen<BreakSketch> = (source) => ({
	live: source.draw(liveGen),
	kind: source.draw(pickGen),
	site: source.draw(pickGen)
})

/**
 * A sketch that breaks a list of points by `name` on every draw: the picks of a kind and a site among its breaks at
 * which the break is `name`, one drawn among them.
 */
const breakAt =
	(name: Break): Gen<BreakSketch> =>
	(source) => {
		const live = source.draw(pointListGen)
		const groups = breaksOf(live)
		const at = Arr.flatMap(groups, (group, g) =>
			Arr.flatMap(group, (broken, i) => (broken.break === name ? [[g, i] as const] : []))
		)
		const [g, i] = defined(
			at[source.draw(int(0, at.length - 1))],
			`a list of points broken by ${name}`
		)
		return {
			live,
			kind: pickOf(g, groups.length),
			site: pickOf(i, defined(groups[g], "the break's kind").length)
		}
	}

/**
 * The break property's space: a live value broken at a picked site, and a steered case whose turn aims at a pending
 * break drawn at it (breakAt), so the steered phase reaches every break in at most as many cases as there are.
 */
export const breakSketches: Aimed<BreakSketch, Break> = aimed(breakSketchGen, {
	null: breakAt("null"),
	"unknown key": breakAt("unknown key"),
	"symbol key refused": breakAt("symbol key refused"),
	"symbol key passed over": breakAt("symbol key passed over"),
	hole: breakAt("hole"),
	"unknown tag": breakAt("unknown tag"),
	"missing member": breakAt("missing member"),
	"class instance": breakAt("class instance")
})

/** A live value of the case `decoded` names, on every draw. */
const liveAt = (decoded: Decoded): Gen<unknown> => {
	switch (decoded) {
		case "a list of points":
			return map(array(pointGen, { min: 0, max: 4 }), (items) => ({ kind: "list", items }))
		case "a point":
			return map(pointGen, (p) => ({ kind: "point", ...p }))
		case "a mark":
			return constant({ kind: "mark" })
	}
}

/**
 * The decode-again property's space: liveGen, and a steered case whose turn aims at a pending case drawn of it
 * (liveAt), so the steered phase reaches every case in at most as many cases as there are.
 */
export const decodedLives: Aimed<unknown, Decoded> = aimed(liveGen, {
	"a list of points": liveAt("a list of points"),
	"a point": liveAt("a point"),
	"a mark": liveAt("a mark")
})

/** A live value, the pick of its site, and the unreadable value put there. */
export interface UnreadableSketch {
	readonly live: unknown
	readonly site: number
	readonly wild: Drawn<never, never>
}

/** A proxy or an object with a throwing getter, as a drawn wild value. */
const unreadableOf = (kinds: Arr.NonEmptyReadonlyArray<WildKind>): Gen<Drawn<never, never>> =>
	map(wild(kinds), (w): Drawn<never, never> => ({ kind: "wild", wild: w }))

/** The unreadable property's sketch: a live value, a picked site, a proxy or a throwing getter. */
const unreadableSketchGen: Gen<UnreadableSketch> = (source) => ({
	live: source.draw(liveGen),
	site: source.draw(pickGen),
	wild: source.draw(unreadableOf(["proxy", "throwing-getter"]))
})

/**
 * A sketch that reaches `feature` on every draw: its unreadable value of the kind it names, at the root (the first
 * site, pick 0) or at a member below it, every live value holding one, its discriminator.
 */
const unreadableAt = (feature: UnreadableFeature): Gen<UnreadableSketch> => {
	const at =
		(kind: "proxy" | "throwing-getter", nested: boolean): Gen<UnreadableSketch> =>
		(source) => {
			const live = source.draw(liveGen)
			const sites = sitesOf(live)
			return {
				live,
				site: nested ? pickOf(source.draw(int(1, sites.length - 1)), sites.length) : 0,
				wild: source.draw(unreadableOf([kind]))
			}
		}
	switch (feature) {
		case "proxy at the root":
			return at("proxy", false)
		case "proxy nested":
			return at("proxy", true)
		case "throwing getter at the root":
			return at("throwing-getter", false)
		case "throwing getter nested":
			return at("throwing-getter", true)
	}
}

/**
 * The unreadable property's space: unreadableSketchGen, and a steered case whose turn aims at a pending situation
 * drawn at it (unreadableAt), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const unreadableSketches: Aimed<UnreadableSketch, UnreadableFeature> = aimed(
	unreadableSketchGen,
	{
		"proxy at the root": unreadableAt("proxy at the root"),
		"proxy nested": unreadableAt("proxy nested"),
		"throwing getter nested": unreadableAt("throwing getter nested")
	}
)

/** What the refinements property reaches. */
export type RefinementFeature =
	| "names accepted"
	| "a repeated name refused"
	| "an empty name refused"
	| "an empty list refused"
	| "an integer refused"
	| "a positive integer refused"
	| "a positive integer accepted"

/** The refinements property's sketch: names, a list of integers and a number. */
export interface RefinementSketch {
	readonly names: ReadonlyArray<string>
	readonly list: ReadonlyArray<number>
	readonly n: number
}

/** Names of up to four from a pool holding the empty name, a list of up to three integers, and a number. */
const refinementGen: Gen<RefinementSketch> = (source) => ({
	names: source.draw(array(element(["", "a", "b", "c"]), { min: 0, max: 4 })),
	list: source.draw(array(int4Gen, { min: 0, max: 3 })),
	n: source.draw(numberGen)
})

/** A nonempty name. */
const nameGen = element(["a", "b", "c"])

/**
 * A sketch that reaches `feature` on every draw, the rest drawn: distinct nonempty names; a nonempty name twice; the
 * empty name; the empty list; a number no safe integer is; a safe integer of no sign or a negative one; a positive
 * 32-bit integer.
 */
const refinementAt = (feature: RefinementFeature): Gen<RefinementSketch> => {
	const drawn =
		(part: Gen<Partial<RefinementSketch>>): Gen<RefinementSketch> =>
		(source) => ({ ...source.draw(refinementGen), ...source.draw(part) })
	switch (feature) {
		case "names accepted":
			return drawn((source) => ({ names: source.draw(subarray(["a", "b", "c"])) }))
		case "a repeated name refused":
			return drawn((source) => {
				const name = source.draw(nameGen)
				return { names: [name, name] }
			})
		case "an empty name refused":
			return drawn(() => ({ names: [""] }))
		case "an empty list refused":
			return drawn(() => ({ list: [] }))
		case "an integer refused":
			return drawn((source) => ({
				n: source.draw(
					element([
						1.5,
						Number.NaN,
						Number.POSITIVE_INFINITY,
						Number.NEGATIVE_INFINITY,
						Number.MAX_SAFE_INTEGER + 1,
						-Number.MAX_SAFE_INTEGER - 1
					])
				)
			}))
		case "a positive integer refused":
			return drawn((source) => ({ n: source.draw(element([0, -0, -1])) }))
		case "a positive integer accepted":
			return drawn((source) => ({ n: source.draw(int(1, 2 ** 31 - 1)) }))
	}
}

/**
 * The refinements property's space: refinementGen, and a steered case whose turn aims at a pending situation drawn at
 * it (refinementAt), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const refinementSketches: Aimed<RefinementSketch, RefinementFeature> = aimed(refinementGen, {
	"names accepted": refinementAt("names accepted"),
	"a repeated name refused": refinementAt("a repeated name refused"),
	"an empty name refused": refinementAt("an empty name refused"),
	"an empty list refused": refinementAt("an empty list refused"),
	"an integer refused": refinementAt("an integer refused"),
	"a positive integer refused": refinementAt("a positive integer refused"),
	"a positive integer accepted": refinementAt("a positive integer accepted")
})

/** A record's entries and where they are decoded. */
export type RecordSketch = readonly [ReadonlyArray<readonly [string, number]>, DecodedIn]

/** Entries holding an own __proto__ key, inserted at a drawn place among drawn entries of other keys. */
const protoEntriesGen: Gen<ReadonlyArray<readonly [string, number]>> = (source) => {
	const others = Arr.filter(source.draw(entriesGen), ([key]) => key !== "__proto__")
	const at = source.draw(int(0, others.length))
	return [...others.slice(0, at), ["__proto__", source.draw(int4Gen)] as const, ...others.slice(at)]
}

/** Entries holding __proto__, decoded where `feature` names. */
const recordAt = (feature: `an own __proto__ key in ${DecodedIn}`): Gen<RecordSketch> => {
	const where: DecodedIn =
		feature === "an own __proto__ key in this process" ? "this process" : "a consumer's process"
	return (source) => [source.draw(protoEntriesGen), where] as const
}

/**
 * The record property's space: entries and where they are decoded, and a steered case whose turn aims at a pending
 * situation drawn at it (recordAt), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const recordSketches: Aimed<RecordSketch, `an own __proto__ key in ${DecodedIn}`> = aimed(
	(source) => [source.draw(entriesGen), source.draw(decodedIn)] as const,
	{
		"an own __proto__ key in this process": recordAt("an own __proto__ key in this process"),
		"an own __proto__ key in a consumer's process": recordAt(
			"an own __proto__ key in a consumer's process"
		)
	}
)

/** A count of containers within the levels a recursion holds on the small stack. */
const withinSmallStack = int(1, smallStackRecursion)

/** A count of containers past the levels a recursion holds on the small stack, the cheaper part of containers' range. */
const pastSmallStack = int(smallStackRecursion + 1, 10_000)

/** A nested value's depth and form. */
export type NestedSketch = readonly [number, Form]

/** What the nesting property must reach. */
export const nestedSituations = [
	"chain",
	"nested array",
	"no container",
	"within a small stack's recursion",
	"past a small stack's recursion"
] as const satisfies ReadonlyArray<NestingFeature>

/** A depth, no container one time in seven. */
const depthGen: Gen<number> = weighted([
	[1, constant(0)],
	[6, containers]
])

/** A nested value's sketch reaching `feature` on every draw: its form, or its depth, fixed there, the rest drawn. */
const nestedAt = (feature: (typeof nestedSituations)[number]): Gen<NestedSketch> => {
	const of =
		(depth: Gen<number>, form: Gen<Form>): Gen<NestedSketch> =>
		(source) =>
			[source.draw(depth), source.draw(form)] as const
	switch (feature) {
		case "chain":
		case "nested array":
			return of(depthGen, constant(feature))
		case "no container":
			return of(constant(0), formGen)
		case "within a small stack's recursion":
			return of(withinSmallStack, formGen)
		case "past a small stack's recursion":
			return of(pastSmallStack, formGen)
	}
}

/**
 * The nesting property's space: a depth and a form, and a steered case whose turn aims at a pending situation drawn at
 * it (nestedAt), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const nestedSketches: Aimed<NestedSketch, NestingFeature> = aimed(
	(source) => [source.draw(depthGen), source.draw(formGen)] as const,
	{
		chain: nestedAt("chain"),
		"nested array": nestedAt("nested array"),
		"no container": nestedAt("no container"),
		"within a small stack's recursion": nestedAt("within a small stack's recursion"),
		"past a small stack's recursion": nestedAt("past a small stack's recursion")
	}
)

/** A cycle's containers, the container it goes back to, and its form. */
export type CycleSketch = readonly [number, number, Form]

/** What the cycle property must reach. */
export const cycleSituations = [
	"chain",
	"nested array",
	"within a small stack's recursion",
	"past a small stack's recursion",
	"a cycle back to its root",
	"a cycle back to its last container",
	"a cycle back to a container between"
] as const satisfies ReadonlyArray<NestingFeature>

/** A cycle of `lengths` containers going back to the one `back` draws of its length, of a form `form` draws. */
const cycleOf =
	(
		lengths: Gen<number>,
		back: (length: number) => Gen<number>,
		form: Gen<Form>
	): Gen<CycleSketch> =>
	(source) => {
		const length = source.draw(lengths)
		return [length, source.draw(back(length)), source.draw(form)] as const
	}

/** The container a cycle of `length` goes back to: its root, its last, or any, one time in three each. */
const backGen = (length: number): Gen<number> =>
	weighted([
		[1, constant(0)],
		[1, constant(length - 1)],
		[1, int(0, length - 1)]
	])

/**
 * A cycle's sketch reaching `feature` on every draw: its form or its length fixed there; back to its root; back to its
 * last container of two or more; back to a container strictly between, of three or more.
 */
const cycleAt = (feature: (typeof cycleSituations)[number]): Gen<CycleSketch> => {
	switch (feature) {
		case "chain":
		case "nested array":
			return cycleOf(containers, backGen, constant(feature))
		case "within a small stack's recursion":
			return cycleOf(withinSmallStack, backGen, formGen)
		case "past a small stack's recursion":
			return cycleOf(pastSmallStack, backGen, formGen)
		case "a cycle back to its root":
			return cycleOf(containers, () => constant(0), formGen)
		case "a cycle back to its last container":
			return cycleOf(int(2, smallStackRecursion), (length) => constant(length - 1), formGen)
		case "a cycle back to a container between":
			return cycleOf(int(3, smallStackRecursion), (length) => int(1, length - 2), formGen)
	}
}

/**
 * The cycle property's space: a cycle's length, the container it goes back to and its form, and a steered case whose
 * turn aims at a pending situation drawn at it (cycleAt), so the steered phase reaches every situation in at most as
 * many cases as there are.
 */
export const cycleSketches: Aimed<CycleSketch, NestingFeature> = aimed(
	cycleOf(containers, backGen, formGen),
	{
		chain: cycleAt("chain"),
		"nested array": cycleAt("nested array"),
		"within a small stack's recursion": cycleAt("within a small stack's recursion"),
		"past a small stack's recursion": cycleAt("past a small stack's recursion"),
		"a cycle back to its root": cycleAt("a cycle back to its root"),
		"a cycle back to its last container": cycleAt("a cycle back to its last container"),
		"a cycle back to a container between": cycleAt("a cycle back to a container between")
	}
)
