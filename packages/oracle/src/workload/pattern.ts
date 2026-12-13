import { Array as Arr, Number as Num, Option, String as Str } from "effect"
import type { Choices } from "#oracle/choice.ts"

/**
 * How many repetitions past its minimum an unbounded quantifier (`*`, `+`, `{n,}`) draws at most, so a drawn text is
 * finite and short.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit repetitions
 * @scope one drawn text
 */
const openRepeats = 3

/** A code point range, inclusive. */
interface Range {
	readonly low: number
	readonly high: number
}

/** A regular expression's syntax, as far as a draw reads it. */
type Node =
	| { readonly kind: "set"; readonly ranges: ReadonlyArray<Range>; readonly negated: boolean }
	| { readonly kind: "seq"; readonly items: ReadonlyArray<Node> }
	| { readonly kind: "alt"; readonly arms: ReadonlyArray<Node> }
	| { readonly kind: "repeat"; readonly node: Node; readonly min: number; readonly max: number }

/** A text's first code point (0 for the empty text). */
const codeOf = (ch: string): number => Option.getOrElse(Str.codePointAt(0)(ch), () => 0)

const single = (code: number): Node => ({
	kind: "set",
	ranges: [{ low: code, high: code }],
	negated: false
})

/** The printable ASCII range a negated set or `.` draws from. */
const printable: Range = { low: 0x20, high: 0x7e }

const classes: { readonly [name: string]: ReadonlyArray<Range> } = {
	d: [{ low: 0x30, high: 0x39 }],
	w: [
		{ low: 0x30, high: 0x39 },
		{ low: 0x41, high: 0x5a },
		{ low: 0x5f, high: 0x5f },
		{ low: 0x61, high: 0x7a }
	],
	s: [{ low: 0x20, high: 0x20 }]
}

/**
 * A reader over a pattern's code points: the ECMAScript syntax a JSON Schema `pattern` uses, read far enough to draw a
 * text it matches (anchors, groups, alternation, classes, escapes, `\u{...}`, quantifiers); a construct it does not
 * read (a lookaround, a backreference) is read as the empty text, so a draw may miss and the sides are asked a text
 * they must refuse alike.
 */
const parse = (pattern: string): Node => {
	const points = Arr.map(Array.from(pattern), codeOf)
	let at = 0
	const peek = (): number => points[at] ?? -1
	const take = (): number => points[at++] ?? -1
	const is = (ch: string): boolean => peek() === codeOf(ch)
	const hex = (digits: number): number => {
		let text = ""
		for (let i = 0; i < digits; i++) {
			text += String.fromCodePoint(take())
		}
		return Number.parseInt(text, 16)
	}
	const escape = (): ReadonlyArray<Range> => {
		const ch = String.fromCodePoint(take())
		if (ch === "u" && is("{")) {
			take()
			let text = ""
			while (!is("}") && peek() >= 0) {
				text += String.fromCodePoint(take())
			}
			take()
			const code = Number.parseInt(text, 16)
			return [{ low: code, high: code }]
		}
		if (ch === "u") {
			const code = hex(4)
			return [{ low: code, high: code }]
		}
		if (ch === "x") {
			const code = hex(2)
			return [{ low: code, high: code }]
		}
		const lower = Str.toLowerCase(ch)
		const named = classes[lower]
		if (named !== undefined) {
			return ch === lower ? named : [printable]
		}
		const plain = { n: 0x0a, t: 0x09, r: 0x0d }[ch] ?? codeOf(ch)
		return [{ low: plain, high: plain }]
	}
	const set = (): Node => {
		const negated = is("^")
		if (negated) {
			take()
		}
		const ranges: Array<Range> = []
		const one = (): ReadonlyArray<Range> => {
			if (is("\\")) {
				take()
				return escape()
			}
			const code = take()
			return [{ low: code, high: code }]
		}
		while (!is("]") && peek() >= 0) {
			const low = one()
			const first = low[0]
			if (low.length === 1 && first !== undefined && is("-") && points[at + 1] !== codeOf("]")) {
				take()
				const high = one()
				ranges.push({ low: first.low, high: high[0]?.high ?? first.low })
			} else {
				for (const range of low) {
					ranges.push(range)
				}
			}
		}
		take()
		return { kind: "set", ranges, negated }
	}
	const atom = (): Node => {
		if (is("(")) {
			take()
			if (is("?")) {
				take()
				const kind = take()
				if (kind !== codeOf(":")) {
					alternation()
					take()
					return { kind: "seq", items: [] }
				}
			}
			const inner = alternation()
			take()
			return inner
		}
		if (is("[")) {
			take()
			return set()
		}
		if (is("\\")) {
			take()
			return { kind: "set", ranges: escape(), negated: false }
		}
		if (is(".")) {
			take()
			return { kind: "set", ranges: [printable], negated: false }
		}
		if (is("^") || is("$")) {
			take()
			return { kind: "seq", items: [] }
		}
		return single(take())
	}
	const quantified = (): Node => {
		const node = atom()
		const bounds = (): Option.Option<readonly [number, number]> => {
			if (is("*")) {
				take()
				return Option.some([0, openRepeats])
			}
			if (is("+")) {
				take()
				return Option.some([1, 1 + openRepeats])
			}
			if (is("?")) {
				take()
				return Option.some([0, 1])
			}
			if (is("{")) {
				take()
				let text = ""
				while (!is("}") && peek() >= 0) {
					text += String.fromCodePoint(take())
				}
				take()
				const [low, high] = Str.split(text, ",")
				const min = Number.parseInt(low, 10)
				const max =
					high === undefined ? min : high === "" ? min + openRepeats : Number.parseInt(high, 10)
				return Option.some([min, max])
			}
			return Option.none()
		}
		const found = bounds()
		if (Option.isNone(found)) {
			return node
		}
		if (is("?")) {
			take()
		}
		return { kind: "repeat", node, min: found.value[0], max: found.value[1] }
	}
	const sequence = (): Node => {
		const items: Array<Node> = []
		while (peek() >= 0 && !is("|") && !is(")")) {
			items.push(quantified())
		}
		return { kind: "seq", items }
	}
	const alternation = (): Node => {
		const arms: Array<Node> = [sequence()]
		while (is("|")) {
			take()
			arms.push(sequence())
		}
		return arms.length === 1 ? (arms[0] ?? { kind: "seq", items: [] }) : { kind: "alt", arms }
	}
	return alternation()
}

/** A code point drawn from a set's ranges (or, negated, from printable ASCII outside them). */
const drawSet = (ranges: ReadonlyArray<Range>, negated: boolean, choices: Choices): number => {
	if (negated) {
		for (let tries = 0; tries < 95; tries++) {
			const code = printable.low + choices.below(printable.high - printable.low + 1)
			if (!Arr.some(ranges, (r) => Num.between({ minimum: r.low, maximum: r.high })(code))) {
				return code
			}
		}
		return 0x20
	}
	const range = Arr.isReadonlyArrayNonEmpty(ranges) ? choices.pick(ranges) : printable
	const high = Math.min(range.high, range.low + 0xffff)
	const code = range.low + choices.below(high - range.low + 1)
	return Num.between({ minimum: 0xd800, maximum: 0xdfff })(code) ? 0x61 : code
}

const drawNode = (node: Node, choices: Choices): string => {
	switch (node.kind) {
		case "set":
			return String.fromCodePoint(drawSet(node.ranges, node.negated, choices))
		case "seq":
			return Arr.join(
				Arr.map(node.items, (item) => drawNode(item, choices)),
				""
			)
		case "alt":
			return Arr.isReadonlyArrayNonEmpty(node.arms)
				? drawNode(choices.pick(node.arms), choices)
				: ""
		case "repeat": {
			const count = node.min + choices.below(Math.max(0, node.max - node.min) + 1)
			return Arr.join(
				Array.from({ length: count }, () => drawNode(node.node, choices)),
				""
			)
		}
	}
}

/** A text drawn to match `pattern`, an ECMAScript regular expression a JSON Schema states. */
export const drawPattern = (pattern: string, choices: Choices): string =>
	drawNode(parse(pattern), choices)
