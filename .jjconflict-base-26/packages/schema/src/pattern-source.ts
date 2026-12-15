/**
 * grizzle's pattern grammar, as the description's reader reads a pattern's source (compiler Grizzle.Regex.Ir's lexer
 * and parser, Grizzle.Desc.Ast's PatternSource): ECMAScript's RegExp source under the flag `u`, cut to the regular
 * subset PostgreSQL 19's ARE states with the same meaning. A source outside it is refused here, at the call that wrote
 * it, so a description this package writes never holds one the reader refuses. The flags never change what parses
 * (only the set `.` stands for), so a source is read once.
 *
 * The port is exact: one pass of the code points into tokens (the first fault of the lexer wins), then one pass of the
 * tokens with a stack of opened groups, each fault at the code-point offset and length the engine states.
 */

/** Why a pattern's source is refused (Grizzle.Regex.Source's PatternReason). */
export type PatternReason =
	| "UnmatchedClose"
	| "UnterminatedGroup"
	| "UnterminatedClass"
	| "NothingToRepeat"
	| "IncompleteQuantifier"
	| "LoneBracket"
	| "QuantifierOutOfOrder"
	| "TrailingBackslash"
	| "InvalidEscape"
	| "InvalidUnicodeEscape"
	| "InvalidHexEscape"
	| "InvalidControlEscape"
	| "InvalidGroup"
	| "ClassRangeOutOfOrder"
	| "ClassRangeOfSet"
	| "Lookahead"
	| "Lookbehind"
	| "NamedGroup"
	| "InlineModifiers"
	| "LazyQuantifier"
	| "Backreference"
	| "NamedBackreference"
	| "PropertyEscape"
	| "WhitespaceClass"
	| "WordBoundary"
	| "NulCharacter"
	| "LoneSurrogate"

/** What each refusal says (Grizzle.Refusal.Format's patternReasonDoc, word for word). */
const reasonText: Readonly<Record<PatternReason, string>> = {
	UnmatchedClose: "unmatched ')'",
	UnterminatedGroup: "unterminated group",
	UnterminatedClass: "unterminated character class",
	NothingToRepeat: "nothing to repeat",
	IncompleteQuantifier: "incomplete quantifier; write a literal { as \\{",
	LoneBracket: "a lone ] or } is a syntax error under flag u; write \\] or \\}",
	QuantifierOutOfOrder: "numbers out of order in the quantifier",
	TrailingBackslash: "\\ at end of pattern",
	InvalidEscape:
		"invalid escape under flag u (only syntax characters and / are escaped as themselves, and - inside a class)",
	InvalidUnicodeEscape: "invalid Unicode escape",
	InvalidHexEscape: "invalid hexadecimal escape (\\x takes exactly two hex digits)",
	InvalidControlEscape: "invalid control escape (\\c takes an ASCII letter)",
	InvalidGroup: "invalid group",
	ClassRangeOutOfOrder: "range out of order in character class",
	ClassRangeOfSet: "a class escape cannot bound a range",
	Lookahead: "lookahead assertions are outside grizzle's pattern grammar",
	Lookbehind: "lookbehind assertions are outside grizzle's pattern grammar",
	NamedGroup: "named groups are outside grizzle's pattern grammar; write (...) or (?:...)",
	InlineModifiers: "inline modifiers are outside grizzle's pattern grammar",
	LazyQuantifier:
		"lazy quantifiers are outside grizzle's pattern grammar; a match test means the same with the greedy one",
	Backreference: "backreferences are outside grizzle's pattern grammar (no regular language)",
	NamedBackreference: "named backreferences are outside grizzle's pattern grammar",
	PropertyEscape:
		"Unicode property escapes are outside grizzle's pattern grammar; write the class's ranges",
	WhitespaceClass:
		"\\s and \\S are outside grizzle's pattern grammar; write the class, e.g. [ \\t\\n]",
	WordBoundary: "word-boundary assertions are outside grizzle's pattern grammar",
	NulCharacter: "NUL is no admitted text, so a pattern may not spell it",
	LoneSurrogate: "a lone surrogate is no admitted text, so a pattern may not spell it"
}

/** Where and why a source is refused: its construct's first code point's offset, its length in code points, why. */
export type PatternFault = Readonly<{ offset: number; span: number; reason: PatternReason }>

/** A source read: one of the grammar's, or the first construct outside it. */
export type SourceRead =
	| Readonly<{ kind: "source" }>
	| Readonly<{ kind: "refused"; fault: PatternFault }>

const maxCodePoint = 0x10ffff

/** A token's kind, all the parser reads of it: an atom (a set), an anchor, a group's open or close, `|`, a quantifier. */
type Token =
	| Readonly<{ kind: "atom" }>
	| Readonly<{ kind: "anchor" }>
	| Readonly<{ kind: "open"; at: number }>
	| Readonly<{ kind: "close"; at: number }>
	| Readonly<{ kind: "bar" }>
	| Readonly<{ kind: "quant"; at: number; span: number; lazy: boolean }>

/** A step of the lexer: its value and the index of the code point after it, or a fault. */
type Step<A> =
	| Readonly<{ kind: "ok"; value: A; next: number }>
	| Readonly<{ kind: "fault"; fault: PatternFault }>

/** What a class atom or an escape denotes: one code point, or a class escape's set. */
type Atom = Readonly<{ kind: "char"; cp: number }> | Readonly<{ kind: "set" }>

const ok = <A>(value: A, next: number): Step<A> => ({ kind: "ok", value, next })
const fault = <A>(offset: number, span: number, reason: PatternReason): Step<A> => ({
	kind: "fault",
	fault: { offset, span, reason }
})

const isDigitChar = (c: string): boolean => c >= "0" && c <= "9" && c.length === 1
const hexVal = (c: string): number =>
	c.length !== 1
		? -1
		: c >= "0" && c <= "9"
			? c.charCodeAt(0) - 48
			: c >= "a" && c <= "f"
				? c.charCodeAt(0) - 87
				: c >= "A" && c <= "F"
					? c.charCodeAt(0) - 55
					: -1
const isAsciiLetter = (c: string): boolean =>
	c.length === 1 && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z"))
const isSyntaxChar = (c: string): boolean => c.length === 1 && "^$\\.*+?()[]{}|/".includes(c)
const isSurrogate = (cp: number): boolean => cp >= 0xd800 && cp <= 0xdfff

/** Reads a source of grizzle's grammar, or the first construct outside it (Grizzle.Regex.Ir's parseRegex). */
export const readSource = (source: string): SourceRead => {
	const cs = Array.from(source)
	const at = (i: number): string => cs[i] ?? ""
	const cpOf = (c: string): number => c.codePointAt(0) ?? 0

	const literal = (offset: number, span: number, cp: number, next: number): Step<Atom> =>
		cp === 0
			? fault(offset, span, "NulCharacter")
			: isSurrogate(cp)
				? fault(offset, span, "LoneSurrogate")
				: ok({ kind: "char", cp }, next)

	const hex4 = (i: number): number => {
		const ds = [hexVal(at(i)), hexVal(at(i + 1)), hexVal(at(i + 2)), hexVal(at(i + 3))]
		return ds.some((d) => d < 0) ? -1 : ds.reduce((v, d) => v * 16 + d, 0)
	}

	const unicodeEscape = (offset: number, i: number): Step<Atom> => {
		if (at(i) === "{") {
			let v = 0
			let n = 0
			let j = i + 1
			for (; hexVal(at(j)) >= 0; j += 1) {
				v = v > maxCodePoint ? v : v * 16 + hexVal(at(j))
				n += 1
			}
			return at(j) === "}"
				? n > 0 && v <= maxCodePoint
					? literal(offset, 3, v, j + 1)
					: fault(offset, 3, "InvalidUnicodeEscape")
				: fault(offset, 3, "InvalidUnicodeEscape")
		}
		if (i + 4 > cs.length) {
			return fault(offset, 2, "InvalidUnicodeEscape")
		}
		const v = hex4(i)
		if (v < 0) {
			return fault(offset, 2, "InvalidUnicodeEscape")
		}
		if (v >= 0xd800 && v <= 0xdbff) {
			const p = i + 4
			if (p + 6 > cs.length || at(p) !== "\\" || at(p + 1) !== "u") {
				return fault(offset, 2, "LoneSurrogate")
			}
			const t = hex4(p + 2)
			return t >= 0xdc00 && t <= 0xdfff
				? literal(offset, 2, 0x10000 + (v - 0xd800) * 0x400 + (t - 0xdc00), p + 6)
				: fault(offset, 2, "LoneSurrogate")
		}
		return literal(offset, 2, v, i + 4)
	}

	const characterEscape = (offset: number, e: string, i: number): Step<Atom> | "missing" => {
		switch (e) {
			case "d":
			case "D":
			case "w":
			case "W":
				return ok({ kind: "set" }, i)
			case "s":
			case "S":
				return fault(offset, 2, "WhitespaceClass")
			case "p":
			case "P":
				return fault(offset, 2, "PropertyEscape")
			case "t":
				return ok({ kind: "char", cp: 0x09 }, i)
			case "n":
				return ok({ kind: "char", cp: 0x0a }, i)
			case "v":
				return ok({ kind: "char", cp: 0x0b }, i)
			case "f":
				return ok({ kind: "char", cp: 0x0c }, i)
			case "r":
				return ok({ kind: "char", cp: 0x0d }, i)
			case "c":
				return isAsciiLetter(at(i))
					? ok({ kind: "char", cp: cpOf(at(i)) % 32 }, i + 1)
					: fault(offset, 2, "InvalidControlEscape")
			case "x": {
				const h = hexVal(at(i))
				const l = hexVal(at(i + 1))
				return h >= 0 && l >= 0
					? literal(offset, 2, h * 16 + l, i + 2)
					: fault(offset, 2, "InvalidHexEscape")
			}
			case "u":
				return unicodeEscape(offset, i)
			case "0":
				return isDigitChar(at(i))
					? fault(offset, 2, "InvalidEscape")
					: fault(offset, 2, "NulCharacter")
			default:
				return isSyntaxChar(e) ? ok({ kind: "char", cp: cpOf(e) }, i) : "missing"
		}
	}

	const escapeOutside = (offset: number, i: number): Step<Atom> => {
		if (i >= cs.length) {
			return fault(offset, 1, "TrailingBackslash")
		}
		const e = at(i)
		const r = characterEscape(offset, e, i + 1)
		if (r !== "missing") {
			return r
		}
		if (e === "b" || e === "B") {
			return fault(offset, 2, "WordBoundary")
		}
		if (e >= "1" && e <= "9" && e.length === 1) {
			return fault(offset, 2, "Backreference")
		}
		if (e === "k") {
			return at(i + 1) === "<"
				? fault(offset, 2, "NamedBackreference")
				: fault(offset, 2, "InvalidEscape")
		}
		return fault(offset, 2, "InvalidEscape")
	}

	const escapeInClass = (offset: number, i: number): Step<Atom> => {
		if (i >= cs.length) {
			return fault(offset, 1, "TrailingBackslash")
		}
		const e = at(i)
		const r = characterEscape(offset, e, i + 1)
		if (r !== "missing") {
			return r
		}
		if (e === "b") {
			return ok({ kind: "char", cp: 0x08 }, i + 1)
		}
		if (e === "-") {
			return ok({ kind: "char", cp: 0x2d }, i + 1)
		}
		return fault(offset, 2, "InvalidEscape")
	}

	const classAtom = (i: number): Step<Atom> =>
		at(i) === "\\" ? escapeInClass(i, i + 1) : literal(i, 1, cpOf(at(i)), i + 1)

	const classBody = (opened: number, start: number): Step<null> => {
		let i = start
		while (i < cs.length) {
			if (at(i) === "]") {
				return ok(null, i + 1)
			}
			const item = i
			const a = classAtom(item)
			if (a.kind === "fault") {
				return a
			}
			i = a.next
			if (at(i) === "-" && i + 1 < cs.length && at(i + 1) !== "]") {
				const b = classAtom(i + 1)
				if (b.kind === "fault") {
					return b
				}
				if (a.value.kind === "char" && b.value.kind === "char") {
					if (a.value.cp > b.value.cp) {
						return fault(item, b.next - item, "ClassRangeOutOfOrder")
					}
				} else {
					return fault(item, b.next - item, "ClassRangeOfSet")
				}
				i = b.next
			}
		}
		return fault(opened, 1, "UnterminatedClass")
	}

	const digits = (i: number): Readonly<{ value: bigint; count: number; next: number }> => {
		let value = 0n
		let j = i
		while (isDigitChar(at(j))) {
			value = value * 10n + BigInt(cpOf(at(j)) - 48)
			j += 1
		}
		return { value, count: j - i, next: j }
	}

	const braceQuantifier = (offset: number, i: number): Step<null> => {
		const m = digits(i)
		if (m.count === 0) {
			return fault(offset, 1, "IncompleteQuantifier")
		}
		const j = m.next
		if (at(j) === "}") {
			return ok(null, j + 1)
		}
		if (at(j) === "," && at(j + 1) === "}") {
			return ok(null, j + 2)
		}
		if (at(j) !== ",") {
			return fault(offset, 1, "IncompleteQuantifier")
		}
		const x = digits(j + 1)
		if (at(x.next) !== "}" || x.count === 0) {
			return fault(offset, 1, "IncompleteQuantifier")
		}
		return m.value <= x.value
			? ok(null, x.next + 1)
			: fault(offset, x.next + 1 - offset, "QuantifierOutOfOrder")
	}

	const quantifier = (offset: number, next: number): Step<Token> =>
		at(next) === "?"
			? ok({ kind: "quant", at: offset, span: next - offset, lazy: true }, next + 1)
			: ok({ kind: "quant", at: offset, span: next - offset, lazy: false }, next)

	const groupOpen = (offset: number, i: number): Step<Token> => {
		if (at(i) !== "?") {
			return ok({ kind: "open", at: offset }, i)
		}
		const m = at(i + 1)
		if (m === ":") {
			return ok({ kind: "open", at: offset }, i + 2)
		}
		if (m === "=" || m === "!") {
			return fault(offset, 3, "Lookahead")
		}
		if (m === "<") {
			return at(i + 2) === "=" || at(i + 2) === "!"
				? fault(offset, 4, "Lookbehind")
				: fault(offset, 3, "NamedGroup")
		}
		if (m === "") {
			return fault(offset, 2, "InvalidGroup")
		}
		return "ims-".includes(m) && m.length === 1
			? fault(offset, 3, "InlineModifiers")
			: fault(offset, 2, "InvalidGroup")
	}

	const asToken = (s: Step<Atom>): Step<Token> =>
		s.kind === "ok" ? ok({ kind: "atom" }, s.next) : s

	const token = (i: number): Step<Token> => {
		const c = at(i)
		switch (c) {
			case "^":
			case "$":
				return ok({ kind: "anchor" }, i + 1)
			case "|":
				return ok({ kind: "bar" }, i + 1)
			case ")":
				return ok({ kind: "close", at: i }, i + 1)
			case "(":
				return groupOpen(i, i + 1)
			case ".":
				return ok({ kind: "atom" }, i + 1)
			case "*":
			case "+":
			case "?":
				return quantifier(i, i + 1)
			case "{": {
				const q = braceQuantifier(i, i + 1)
				return q.kind === "ok" ? quantifier(i, q.next) : q
			}
			case "}":
			case "]":
				return fault(i, 1, "LoneBracket")
			case "[": {
				const b = classBody(i, at(i + 1) === "^" ? i + 2 : i + 1)
				return b.kind === "ok" ? ok({ kind: "atom" }, b.next) : b
			}
			case "\\":
				return asToken(escapeOutside(i, i + 1))
			default:
				return asToken(literal(i, 1, cpOf(c), i + 1))
		}
	}

	const tokens: Array<Token> = []
	for (let i = 0; i < cs.length;) {
		const t = token(i)
		if (t.kind === "fault") {
			return { kind: "refused", fault: t.fault }
		}
		tokens.push(t.value)
		i = t.next
	}

	type Frame = { openAt: number; items: Array<"atom" | "anchor" | "quantified"> }
	let cur: Frame = { openAt: 0, items: [] }
	const stack: Array<Frame> = []
	for (const t of tokens) {
		switch (t.kind) {
			case "atom":
				cur.items.push("atom")
				break
			case "anchor":
				cur.items.push("anchor")
				break
			case "bar":
				cur.items = []
				break
			case "open":
				stack.push(cur)
				cur = { openAt: t.at, items: [] }
				break
			case "close": {
				const outer = stack.pop()
				if (outer === undefined) {
					return { kind: "refused", fault: { offset: t.at, span: 1, reason: "UnmatchedClose" } }
				}
				outer.items.push("atom")
				cur = outer
				break
			}
			case "quant":
				if (cur.items[cur.items.length - 1] !== "atom") {
					return {
						kind: "refused",
						fault: { offset: t.at, span: t.span, reason: "NothingToRepeat" }
					}
				}
				if (t.lazy) {
					return {
						kind: "refused",
						fault: { offset: t.at, span: t.span + 1, reason: "LazyQuantifier" }
					}
				}
				cur.items[cur.items.length - 1] = "quantified"
				break
		}
	}
	return stack.length > 0
		? { kind: "refused", fault: { offset: cur.openAt, span: 1, reason: "UnterminatedGroup" } }
		: { kind: "source" }
}

/** A text as the engine's messages show it: in double quotes, escaped as Grizzle.Doc's Shown escapes it. */
const shown = (t: string): string => {
	let out = '"'
	for (const c of t) {
		const n = c.codePointAt(0) ?? 0
		out +=
			c === '"'
				? '\\"'
				: c === "\\"
					? "\\\\"
					: n < 0x20 || (n >= 0x7f && n <= 0xffff)
						? `\\u${n.toString(16).padStart(4, "0")}`
						: n < 0x7f
							? c
							: `\\u{${n.toString(16).padStart(6, "0")}}`
	}
	return `${out}"`
}

/** A refused source's message, as the engine words it (Grizzle.Refusal.Format's PatternRefused, GZ0208). */
export const patternFaultMessage = (source: string, f: PatternFault): string =>
	`${shown(
		Array.from(source)
			.slice(f.offset, f.offset + f.span)
			.join("")
	)} at code point ${f.offset} of the pattern ${shown(source)}: ${reasonText[f.reason]}`
