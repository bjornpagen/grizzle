/**
 * The members of one union TypeScript represents: a union or template literal whose cross product reaches this many is
 * TS2590, "Expression produces a union type that is too complex to represent". A pattern's inferred host type is its
 * exact member union below it and string at it (types/fields/source.ts LanguageCount), decided before anything is
 * expanded.
 *
 * @limitKind measured
 * @owner TypeScript's checker (tsgo 7.1.0-beta), its cross-product union refusal
 * @unit union members
 * @scope one union or template literal type, a str.regex pattern's inferred host type among them
 * @evidence test/types/regex/agreement.ts: its program states a template literal of 9 × 41 × 271 = 99,999 members,
 *   which typechecks, and one of 10^5 members under a TS2590 directive, which the type-test batch requires on every
 *   run
 * @observed 2026-11-06, a standalone probe of the two templates, the same the program states
 * @environment tsgo 7.1.0-beta as package.json pins it, on macOS
 * @workload the two template literal types alone, checked once
 * @result the 99,999-member template typechecked; the 100,000-member one was TS2590
 * @decision the checker's own threshold, which grizzle's inference never reaches: a count at it widens the host type
 *   to string
 * @revalidate a TypeScript upgrade; the regex agreement program's TS2590 directive left unmet
 */
export const typeUnionLimit = 100_000

/**
 * The characters a backslash escapes outside a class, and the ones ArkRegex wants escaped inside one. `}` is among
 * them: under the u flag ArkRegex refuses a lone `}` as ECMAScript does, so a literal one an escape spells (`\x7D`,
 * `\u007D`) is written escaped. `/` is not: ArkRegex calls its escape unnecessary and reads it alone as the literal.
 */
type SyntaxChar = "^" | "$" | "\\" | "." | "*" | "+" | "?" | "(" | ")" | "[" | "]" | "{" | "}" | "|"
type ClassSyntaxChar = "]" | "\\" | "^" | "-"

/** `\t`, `\n`, `\v`, `\f` and `\r`. */
interface ControlEscape {
	t: "\t"
	n: "\n"
	v: "\v"
	f: "\f"
	r: "\r"
}

/** `\cA` to `\cZ`, and in lowercase the same code points. */
interface ControlLetter {
	A: "\u0001"
	B: "\u0002"
	C: "\u0003"
	D: "\u0004"
	E: "\u0005"
	F: "\u0006"
	G: "\u0007"
	H: "\u0008"
	I: "\u0009"
	J: "\u000A"
	K: "\u000B"
	L: "\u000C"
	M: "\u000D"
	N: "\u000E"
	O: "\u000F"
	P: "\u0010"
	Q: "\u0011"
	R: "\u0012"
	S: "\u0013"
	T: "\u0014"
	U: "\u0015"
	V: "\u0016"
	W: "\u0017"
	X: "\u0018"
	Y: "\u0019"
	Z: "\u001A"
}

/** `\xHH`, keyed by the uppercase hex digits. */
interface HexByte {
	"00": "\u0000"
	"01": "\u0001"
	"02": "\u0002"
	"03": "\u0003"
	"04": "\u0004"
	"05": "\u0005"
	"06": "\u0006"
	"07": "\u0007"
	"08": "\u0008"
	"09": "\u0009"
	"0A": "\u000A"
	"0B": "\u000B"
	"0C": "\u000C"
	"0D": "\u000D"
	"0E": "\u000E"
	"0F": "\u000F"
	"10": "\u0010"
	"11": "\u0011"
	"12": "\u0012"
	"13": "\u0013"
	"14": "\u0014"
	"15": "\u0015"
	"16": "\u0016"
	"17": "\u0017"
	"18": "\u0018"
	"19": "\u0019"
	"1A": "\u001A"
	"1B": "\u001B"
	"1C": "\u001C"
	"1D": "\u001D"
	"1E": "\u001E"
	"1F": "\u001F"
	"20": "\u0020"
	"21": "\u0021"
	"22": "\u0022"
	"23": "\u0023"
	"24": "\u0024"
	"25": "\u0025"
	"26": "\u0026"
	"27": "\u0027"
	"28": "\u0028"
	"29": "\u0029"
	"2A": "\u002A"
	"2B": "\u002B"
	"2C": "\u002C"
	"2D": "\u002D"
	"2E": "\u002E"
	"2F": "\u002F"
	"30": "\u0030"
	"31": "\u0031"
	"32": "\u0032"
	"33": "\u0033"
	"34": "\u0034"
	"35": "\u0035"
	"36": "\u0036"
	"37": "\u0037"
	"38": "\u0038"
	"39": "\u0039"
	"3A": "\u003A"
	"3B": "\u003B"
	"3C": "\u003C"
	"3D": "\u003D"
	"3E": "\u003E"
	"3F": "\u003F"
	"40": "\u0040"
	"41": "\u0041"
	"42": "\u0042"
	"43": "\u0043"
	"44": "\u0044"
	"45": "\u0045"
	"46": "\u0046"
	"47": "\u0047"
	"48": "\u0048"
	"49": "\u0049"
	"4A": "\u004A"
	"4B": "\u004B"
	"4C": "\u004C"
	"4D": "\u004D"
	"4E": "\u004E"
	"4F": "\u004F"
	"50": "\u0050"
	"51": "\u0051"
	"52": "\u0052"
	"53": "\u0053"
	"54": "\u0054"
	"55": "\u0055"
	"56": "\u0056"
	"57": "\u0057"
	"58": "\u0058"
	"59": "\u0059"
	"5A": "\u005A"
	"5B": "\u005B"
	"5C": "\u005C"
	"5D": "\u005D"
	"5E": "\u005E"
	"5F": "\u005F"
	"60": "\u0060"
	"61": "\u0061"
	"62": "\u0062"
	"63": "\u0063"
	"64": "\u0064"
	"65": "\u0065"
	"66": "\u0066"
	"67": "\u0067"
	"68": "\u0068"
	"69": "\u0069"
	"6A": "\u006A"
	"6B": "\u006B"
	"6C": "\u006C"
	"6D": "\u006D"
	"6E": "\u006E"
	"6F": "\u006F"
	"70": "\u0070"
	"71": "\u0071"
	"72": "\u0072"
	"73": "\u0073"
	"74": "\u0074"
	"75": "\u0075"
	"76": "\u0076"
	"77": "\u0077"
	"78": "\u0078"
	"79": "\u0079"
	"7A": "\u007A"
	"7B": "\u007B"
	"7C": "\u007C"
	"7D": "\u007D"
	"7E": "\u007E"
	"7F": "\u007F"
	"80": "\u0080"
	"81": "\u0081"
	"82": "\u0082"
	"83": "\u0083"
	"84": "\u0084"
	"85": "\u0085"
	"86": "\u0086"
	"87": "\u0087"
	"88": "\u0088"
	"89": "\u0089"
	"8A": "\u008A"
	"8B": "\u008B"
	"8C": "\u008C"
	"8D": "\u008D"
	"8E": "\u008E"
	"8F": "\u008F"
	"90": "\u0090"
	"91": "\u0091"
	"92": "\u0092"
	"93": "\u0093"
	"94": "\u0094"
	"95": "\u0095"
	"96": "\u0096"
	"97": "\u0097"
	"98": "\u0098"
	"99": "\u0099"
	"9A": "\u009A"
	"9B": "\u009B"
	"9C": "\u009C"
	"9D": "\u009D"
	"9E": "\u009E"
	"9F": "\u009F"
	A0: "\u00A0"
	A1: "\u00A1"
	A2: "\u00A2"
	A3: "\u00A3"
	A4: "\u00A4"
	A5: "\u00A5"
	A6: "\u00A6"
	A7: "\u00A7"
	A8: "\u00A8"
	A9: "\u00A9"
	AA: "\u00AA"
	AB: "\u00AB"
	AC: "\u00AC"
	AD: "\u00AD"
	AE: "\u00AE"
	AF: "\u00AF"
	B0: "\u00B0"
	B1: "\u00B1"
	B2: "\u00B2"
	B3: "\u00B3"
	B4: "\u00B4"
	B5: "\u00B5"
	B6: "\u00B6"
	B7: "\u00B7"
	B8: "\u00B8"
	B9: "\u00B9"
	BA: "\u00BA"
	BB: "\u00BB"
	BC: "\u00BC"
	BD: "\u00BD"
	BE: "\u00BE"
	BF: "\u00BF"
	C0: "\u00C0"
	C1: "\u00C1"
	C2: "\u00C2"
	C3: "\u00C3"
	C4: "\u00C4"
	C5: "\u00C5"
	C6: "\u00C6"
	C7: "\u00C7"
	C8: "\u00C8"
	C9: "\u00C9"
	CA: "\u00CA"
	CB: "\u00CB"
	CC: "\u00CC"
	CD: "\u00CD"
	CE: "\u00CE"
	CF: "\u00CF"
	D0: "\u00D0"
	D1: "\u00D1"
	D2: "\u00D2"
	D3: "\u00D3"
	D4: "\u00D4"
	D5: "\u00D5"
	D6: "\u00D6"
	D7: "\u00D7"
	D8: "\u00D8"
	D9: "\u00D9"
	DA: "\u00DA"
	DB: "\u00DB"
	DC: "\u00DC"
	DD: "\u00DD"
	DE: "\u00DE"
	DF: "\u00DF"
	E0: "\u00E0"
	E1: "\u00E1"
	E2: "\u00E2"
	E3: "\u00E3"
	E4: "\u00E4"
	E5: "\u00E5"
	E6: "\u00E6"
	E7: "\u00E7"
	E8: "\u00E8"
	E9: "\u00E9"
	EA: "\u00EA"
	EB: "\u00EB"
	EC: "\u00EC"
	ED: "\u00ED"
	EE: "\u00EE"
	EF: "\u00EF"
	F0: "\u00F0"
	F1: "\u00F1"
	F2: "\u00F2"
	F3: "\u00F3"
	F4: "\u00F4"
	F5: "\u00F5"
	F6: "\u00F6"
	F7: "\u00F7"
	F8: "\u00F8"
	F9: "\u00F9"
	FA: "\u00FA"
	FB: "\u00FB"
	FC: "\u00FC"
	FD: "\u00FD"
	FE: "\u00FE"
	FF: "\u00FF"
}

/** A literal code point, re-escaped for where it lands. */
type Literal<C extends string, Classed extends boolean> = Classed extends true
	? C extends ClassSyntaxChar
		? `\\${C}`
		: C
	: C extends SyntaxChar
		? `\\${C}`
		: C

/**
 * What follows `\u`: a braced code point, a surrogate pair's four hex digits, `\u` and four more, read as one escape as
 * the compiler reads it (scalar/regex/parse.ts unicodeEscape), or four hex digits.
 */
type SkipUnicode<R extends string> = R extends `{${string}}${infer Rest}`
	? Rest
	: UnicodeEscapeText<R> extends "pair"
		? R extends `${string}${string}${string}${string}\\u${string}${string}${string}${string}${infer Rest}`
			? Rest
			: R
		: R extends `${string}${string}${string}${string}${infer Rest}`
			? Rest
			: R

type HexDigit = Digit | "a" | "b" | "c" | "d" | "e" | "f" | "A" | "B" | "C" | "D" | "E" | "F"

/**
 * Which surrogate four hex digits H spell: a lead's, D800 to DBFF, a trail's, DC00 to DFFF, or none, read a digit at
 * a time so no union of spellings is expanded.
 */
type SurrogateOf<H extends string> = H extends `${"d" | "D"}${infer N}${infer X}${infer Y}`
	? X extends HexDigit
		? Y extends HexDigit
			? N extends "8" | "9" | "a" | "b" | "A" | "B"
				? "lead"
				: N extends "c" | "d" | "e" | "f" | "C" | "D" | "E" | "F"
					? "trail"
					: "none"
			: "none"
		: "none"
	: "none"

/**
 * What a `\u` escape spells, R what follows its `u`, as the compiler reads it: NUL, a lone surrogate, a surrogate pair
 * of two escapes, or any other code point ("text"), a malformed one among them, which ArkRegex judges.
 */
type UnicodeEscapeText<R extends string> = R extends `{${infer Body}}${string}`
	? StripZeros<Body> extends "0"
		? "nul"
		: SurrogateOf<StripZeros<Body>> extends "none"
			? "text"
			: "lone"
	: R extends `${infer A}${infer B}${infer C}${infer D}${infer Rest}`
		? `${A}${B}${C}${D}` extends "0000"
			? "nul"
			: SurrogateOf<`${A}${B}${C}${D}`> extends infer S
				? S extends "lead"
					? Rest extends `\\u${infer E}${infer F}${infer G}${infer H}${string}`
						? SurrogateOf<`${E}${F}${G}${H}`> extends "trail"
							? "pair"
							: "lone"
						: "lone"
					: S extends "trail"
						? "lone"
						: "text"
				: never
		: "text"

/** NUL, which no admitted text holds, as the compiler refuses it spelled or escaped (scalar/regex/parse.ts literal). */
type NulRejected = Rejected<"NUL is not admitted text, so a pattern may not spell it">

/**
 * The refusal of the escape `\` E, R what follows E, of a construct outside PostgreSQL's regex fragment that ArkRegex
 * parses, as the compiler's grammar check states it (scalar/regex/parse.ts escape, classAtom); never for any other.
 * Outside a class: a word boundary, a backreference by number or name, the \s and \S shorthands and a Unicode
 * property; inside one: \s, \S and a property, and \k, \B or a digit, which Unicode mode refuses there; and in either,
 * NUL or a lone surrogate escaped.
 */
type EscapeRejected<E extends string, R extends string, Classed extends boolean> = E extends
	| "s"
	| "S"
	? Rejected<"the \\s and \\S shorthands are not admitted; spell an explicit class">
	: E extends "p" | "P"
		? Rejected<"Unicode property escapes are not admitted">
		: E extends "x"
			? R extends `00${string}`
				? NulRejected
				: never
			: E extends "u"
				? UnicodeEscapeText<R> extends infer T
					? T extends "nul"
						? NulRejected
						: T extends "lone"
							? Rejected<"a lone surrogate is not admitted text">
							: never
					: never
				: Classed extends true
					? E extends "k" | "B" | Exclude<Digit, "0">
						? Rejected<"invalid class escape in Unicode mode">
						: never
					: E extends "b" | "B"
						? Rejected<"word-boundary assertions are not admitted">
						: E extends "k"
							? Rejected<"named backreferences are not admitted">
							: E extends Exclude<Digit, "0">
								? Rejected<"backreferences are not admitted">
								: never

/**
 * The refusal of a group opened by `(?`, G what follows its `?`, as the compiler's grammar check states it
 * (scalar/regex/parse.ts group): a lookahead, a lookbehind, a named capture group or an inline modifiers group; never
 * for `(?:`, or for anything else, which ArkRegex judges.
 */
type GroupRejected<G extends string> = G extends `${"=" | "!"}${string}`
	? Rejected<"lookahead assertions are not admitted">
	: G extends `<${"=" | "!"}${string}`
		? Rejected<"lookbehind assertions are not admitted">
		: G extends `<${string}`
			? Rejected<"named capture groups are not admitted; use (?:...), captures are not outputs">
			: G extends `${"i" | "m" | "s" | "-"}${string}`
				? Rejected<"inline modifiers are not admitted; they are refused with the flags, which are only u and su">
				: never

/** A lazy quantifier, a quantifier followed by `?`, as the compiler refuses it (scalar/regex/parse.ts quantified). */
type LazyRejected =
	Rejected<"lazy quantifiers are not admitted; membership needs no match preference">

/**
 * The rewritten literal escape `\` E, with R what follows E: the replacement, what remains, and whether to widen; or
 * never when the escape is not a literal escape this scan rewrites, which then passes through unchanged.
 */
type LiteralEscape<
	E extends string,
	R extends string,
	Classed extends boolean
> = E extends keyof ControlEscape
	? [ControlEscape[E], R, false]
	: E extends "/"
		? ["/", R, false]
		: E extends "c"
			? R extends `${infer L}${infer Rest}`
				? Uppercase<L> extends keyof ControlLetter
					? [Literal<ControlLetter[Uppercase<L>], Classed>, Rest, false]
					: never
				: never
			: E extends "x"
				? R extends `${infer H1}${infer H2}${infer Rest}`
					? Uppercase<`${H1}${H2}`> extends keyof HexByte
						? [Literal<HexByte[Uppercase<`${H1}${H2}`>], Classed>, Rest, false]
						: never
					: never
				: E extends "u"
					? ["_", SkipUnicode<R>, true]
					: Classed extends true
						? E extends "b"
							? ["\b", R, false]
							: never
						: never

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
type QuantifierChar = "*" | "+" | "?" | "{"

/**
 * A source the scan refuses before ArkRegex reads it, with the refusal the compiler's grammar check states of it: a
 * construct ArkRegex misreads or cannot read in bounded time.
 */
export interface Rejected<out Message extends string> {
	readonly rejected: Message
}

/** Whether T is one or more decimal digits. */
export type AllDigits<T extends string> = T extends `${Digit}${infer Rest}`
	? Rest extends ""
		? true
		: AllDigits<Rest>
	: false

/** A decimal numeral without its leading zeros, "0" for zero. */
type StripZeros<T extends string> = T extends `0${infer Rest}`
	? Rest extends ""
		? "0"
		: StripZeros<Rest>
	: T

/** Whether digit A is greater than digit B: B comes before A in the digits' order. */
type DigitAbove<A extends string, B extends string> = A extends B
	? false
	: "0123456789" extends `${string}${B}${string}${A}${string}`
		? true
		: false

/**
 * How two numerals without leading zeros of one length compare, digit by digit from the first: "above" where the
 * first that differs is greater in A, "below" where less, "same" where none differs.
 */
type CompareDigits<A extends string, B extends string> = A extends `${infer HA}${infer RA}`
	? B extends `${infer HB}${infer RB}`
		? HA extends HB
			? CompareDigits<RA, RB>
			: DigitAbove<HA, HB> extends true
				? "above"
				: "below"
		: "above"
	: "same"

/** Whether numeral A is longer than numeral B, both read one digit at a time together: "longer", "shorter" or "same". */
type CompareLength<A extends string, B extends string> = A extends `${string}${infer RA}`
	? B extends `${string}${infer RB}`
		? CompareLength<RA, RB>
		: "longer"
	: B extends ""
		? "same"
		: "shorter"

/** Whether decimal numeral A denotes a greater number than B. */
export type NumeralAbove<A extends string, B extends string> =
	CompareLength<StripZeros<A>, StripZeros<B>> extends infer L
		? L extends "longer"
			? true
			: L extends "same"
				? CompareDigits<StripZeros<A>, StripZeros<B>> extends "above"
					? true
					: false
				: false
		: false

/**
 * A counted repetition read: its quantifier respelled without leading zeros, or `?` for one past what ArkRegex writes out,
 * which widens the inference, and what follows it.
 */
interface Counted<Text extends string, Rest extends string, Widens extends boolean> {
	readonly text: Text
	readonly rest: Rest
	readonly widens: Widens
}

/**
 * The most repetitions of one atom ArkRegex's inference writes out: its quantify loops write a repetition a step, each
 * a tail call of a conditional type in one chain, which TypeScript evaluates at most 1,000 times before it reports
 * TS2589 ("Type instantiation is excessively deep and possibly infinite"), and the scan's own writing out of a
 * repetition (Times, Optional) steps alike, a step a copy. A count past it is read as `?` and the inference widens
 * (Counted), so no count reaches either loop: the grammar takes any count (scalar/regex/parse.ts), and only the ARE
 * grizzle prints spells one in pieces (print.ts areMaxRepeat). Widening is sound: the host type it gives holds every
 * text the pattern's does, and the engine judges the pattern itself (text/refinement.ts), refusing it with its own
 * refusal wherever it refuses it, so a widened type never admits a pattern the engine reads otherwise.
 *
 * @limitKind derived
 * @owner TypeScript 7.1's checker (tsgo), its tail-recursion limit on conditional types, and ArkRegex 0.0.21's quantify
 * @unit repetitions of one atom
 * @scope one counted repetition of a str.regex or Text.pattern source read at the type level
 * @derivation 1,000 tail evaluations, "if (tailCount === 1000) { error(currentNode,
 *   Diagnostics.Type_instantiation_is_excessively_deep_and_possibly_infinite);"
 *   (https://github.com/microsoft/TypeScript/blob/main/src/compiler/checker.ts getConditionalType, verified
 *   2026-12-10), less the evaluations ArkRegex's quantify spends on an exact count {m} beside its m repetitions
 *   (quantify.d.ts): tryFastPath's one, loopUntilMin's last at `repetitions["length"] extends min`, and
 *   loopUntilMax's one at `repetitions["length"] extends max`, so m + 3 <= 1000; a range {m,n} spends n + 2 (tryFastPath
 *   and loopFromZero's n + 1, or loopUntilMin's and loopUntilMax's together), so n <= 998, which 997 bounds. tsgo
 *   confirms both edges for a character and a group alike: {997} and {0,998} infer, {998} is TS2589.
 */
interface ArkRepetitions {
	readonly most: "997"
}

/**
 * A counted repetition's bound read off ArkRegex's limit (ArkRepetitions): "past", read as `?` and widening the
 * inference, or the numeral without its leading zeros.
 */
type Bound<N extends string> =
	NumeralAbove<N, ArkRepetitions["most"]> extends true ? "past" : StripZeros<N>

/**
 * What R, what follows a `{` outside a class, opens, decided from its numerals before ArkRegex expands anything: a
 * counted repetition {m}, {m,} or {m,n} with bounds in order, respelled without leading zeros, which ArkRegex refuses
 * and the compiler admits, or, where a bound is past what ArkRegex writes out, `?`, which ArkRegex refuses in the same
 * places, the inference widened (Counted); one whose bounds are out of order, m > n, which ArkRegex would expand
 * counting from m up to n and never end ("reversed"); or no counted repetition ("none"), which ArkRegex reads.
 */
type CountedBounds<R extends string> = R extends `${infer Body}}${infer Rest}`
	? Body extends `${infer Lo},${infer Hi}`
		? AllDigits<Lo> extends true
			? Hi extends ""
				? CountedOf<[Bound<Lo>], `{${StripZeros<Lo>},}`, Rest>
				: AllDigits<Hi> extends true
					? NumeralAbove<Lo, Hi> extends true
						? "reversed"
						: CountedOf<[Bound<Lo>, Bound<Hi>], `{${StripZeros<Lo>},${StripZeros<Hi>}}`, Rest>
					: "none"
			: "none"
		: AllDigits<Body> extends true
			? CountedOf<[Bound<Body>], `{${StripZeros<Body>}}`, Rest>
			: "none"
	: "none"

/** A counted repetition of `bounds` written `text`: as written, or `?` widening where a bound is past (Bound). */
type CountedOf<
	Bounds extends ReadonlyArray<string>,
	Text extends string,
	Rest extends string
> = "past" extends Bounds[number] ? Counted<"?", Rest, true> : Counted<Text, Rest, false>

/** The refusal of a quantifier on an anchor, which the scan rewrites as an empty group a quantifier could follow. */
type QuantifiedAnchor = Rejected<"nothing to repeat: an anchor is no quantifier's operand">

/**
 * The scan's state is held in unions of flag names, which TypeScript evaluates eagerly, so a long source does not
 * build a chain of deferred object types.
 *
 * Facts (F), about the whole source and the current position:
 * - "atArm": the current top-level alternative has just begun; "lastEnd": the last thing read was a `$` closing it;
 * - "widen": a construct already forces the inference to widen;
 * - "digit": a digit construct; "stringy": a member ArkRegex infers as string (dot, `\D`, `\w`, `\W`, a negated or
 *   wide class); "openEdge": a top-level alternative not anchored at both ends. These decide at the end whether
 *   ArkRegex's `${number}` shortcut can lose members.
 */
type Fact = "atArm" | "lastEnd" | "widen" | "digit" | "stringy" | "openEdge"
/**
 * An open group (Depth holds one per group): "digit" if it holds a digit construct, "alt" if it has an alternation of
 * its own; "group" always, so that no group is the empty union.
 */
type GroupFlag = "group" | "digit" | "alt"
/**
 * The open class (K), or "none": "open" always; "negated"; "digit", a digit construct (`\d` or a range between
 * digits); "wide", a member ArkRegex infers as string (a range between other characters, `\D`, `\w`, `\W`); "other",
 * any member besides a digit construct; "started", a member has been read; "prevDigit", the last member read was a
 * digit, which `-` and a digit make a range.
 */
type ClassFlag = "open" | "negated" | "digit" | "wide" | "other" | "started" | "prevDigit"

type Has<Flags extends string, Flag extends string> = Flag extends Flags ? true : false

/** The innermost open group with a flag added; at top level, unchanged. */
type MarkGroup<
	Depth extends ReadonlyArray<GroupFlag>,
	Flag extends GroupFlag
> = Depth extends readonly [
	...infer Outer extends ReadonlyArray<GroupFlag>,
	infer Inner extends GroupFlag
]
	? [...Outer, Inner | Flag]
	: Depth

/**
 * A class member read: a digit, a `-` that makes a range (between digits or not), a literal `-`, or anything else. R
 * is what follows the member.
 */
type ReadMember<K extends ClassFlag, Lit extends string, R extends string> = Lit extends Digit
	? K | "started" | "prevDigit"
	: Lit extends "-"
		? "started" extends K
			? R extends "" | `]${string}`
				? Exclude<K, "prevDigit"> | "other"
				: "prevDigit" extends K
					? R extends `${Digit}${string}`
						? Exclude<K, "prevDigit"> | "digit"
						: Exclude<K, "prevDigit"> | "wide" | "other"
					: Exclude<K, "prevDigit"> | "wide" | "other"
			: Exclude<K, "prevDigit"> | "other" | "started"
		: Exclude<K, "prevDigit"> | "other" | "started"

/**
 * What the scan of a str.regex source reads: `codeUnits`, how many code units of it, since a source longer than
 * ArkRegex parses at a call site is too long to infer, and its host type widens to string. Type-level only: nothing
 * scans a source at run time, where the compiler's grammar check decides admission whatever its length.
 *
 * @limitKind provisional
 * @owner grizzle's typed authoring (types/fields/source.ts RewriteSource, types/fields/regex.ts RegexInfer)
 * @unit code units of one str.regex or Text.pattern source
 * @scope the type-level scan of one literal source, a step a code unit, at one call site
 * @guards a call site whose inferred host type ArkRegex's own parse, a conditional type a step a code unit, and this
 *   scan's would take past TypeScript's instantiation limits to compute, which fails the call with TS2589
 * @measure the longest source of each construct (a class, an escape, a group, a counted repetition) whose call site
 *   typechecks under tsgo against test/types/regex/agreement.ts's literal forms, the bound set to the least of them
 * @origin the scan's budget since typed authoring read a source: a source past it widens, which is always sound, and
 *   test/types/regex/agreement.ts holds the engine's admission of every source past it as typechecking
 * @recorded 2026-12-09
 */
export interface RegexScan {
	readonly codeUnits: 40
}

/** The scan: [rewritten source, widen], "too long", or Rejected. Out is the rewritten source so far. */
type Scan<
	S extends string,
	Out extends string,
	K extends ClassFlag | "none",
	Depth extends ReadonlyArray<GroupFlag>,
	F extends Fact,
	Spent extends ReadonlyArray<0>
> = Spent["length"] extends RegexScan["codeUnits"]
	? S extends ""
		? [Out, Widened<"lastEnd" extends F ? F : F | "openEdge">]
		: "too long"
	: S extends `${infer C}${infer R}`
		? [StepRejected<C, R, [K] extends [ClassFlag] ? true : false>] extends [never]
			? [K] extends [ClassFlag]
				? InClass<C, R, Out, K, Depth, F, [...Spent, 0]>
				: "atArm" extends F
					? C extends "^"
						? Outside<C, R, Out, Depth, F, [...Spent, 0]>
						: Outside<C, R, Out, Depth, Exclude<F, "atArm"> | "openEdge", [...Spent, 0]>
					: Outside<C, R, Out, Depth, F, [...Spent, 0]>
			: StepRejected<C, R, [K] extends [ClassFlag] ? true : false>
		: [Out, Widened<"lastEnd" extends F ? F : F | "openEdge">]

/**
 * The refusal of the step at C, R what follows it, inside a class or not, of a construct outside PostgreSQL's regex
 * fragment that ArkRegex parses, which the compiler's grammar check refuses as UnsupportedOperation (scalar/regex/parse.ts),
 * read before the step: NUL spelled; an escape EscapeRejected refuses; outside a class, a group GroupRejected refuses
 * and a lazy quantifier. Never for any other step, which the scan reads.
 */
type StepRejected<C extends string, R extends string, Classed extends boolean> = C extends "\u0000"
	? NulRejected
	: C extends "\\"
		? R extends `${infer E}${infer R2}`
			? EscapeRejected<E, R2, Classed>
			: never
		: Classed extends true
			? never
			: C extends "("
				? R extends `?${infer G}`
					? GroupRejected<G>
					: never
				: C extends "*" | "+" | "?"
					? R extends `?${string}`
						? LazyRejected
						: never
					: C extends "{"
						? CountedBounds<R> extends Counted<string, `?${string}`, boolean>
							? LazyRejected
							: never
						: never

/** Whether the inference widens, from the facts at the end of the source. */
type Widened<F extends Fact> = "widen" extends F
	? true
	: "digit" extends F
		? Has<F, "openEdge" | "stringy">
		: false

/**
 * U+200B, the zero-width space: ArkRegex's own marker, which it ends an error message with and brackets an anchor in
 * (@ark/util ErrorMessage, arkregex state.ts AnchorMarker), so it reads a source ending in one as an error, inferring
 * never, a class member that is one as the error that ends the class, dropping the others, and text holding one around
 * `^` or `$` as an anchor. The scan writes each literal one as a stand-in, the lead surrogate U+DBFF alone, and the host
 * type writes it back (types/fields/regex.ts Restored). The stand-in is a code unit past ASCII, as U+200B is, so
 * ArkRegex orders a class range with it as an end as it orders one with U+200B (arkregex charset.ts isRangeOutOfOrder
 * knows ASCII's order alone: a range from an ASCII code point to one past it is in order, one from past it to an ASCII
 * code point out of order); NUL, the stand-in once, is ASCII's first, so `[a-\u200B]` read as out of order. The
 * stand-in is no admitted text's: a lead in well-formed text is always followed by a trail (TrailUnits), the stand-in
 * never, since what follows it begins a code point, so Restored tells the two apart by the unit after it.
 */
export interface ZeroWidthSpace {
	readonly marker: "\u200B"
	readonly standIn: "\uDBFF"
}

/**
 * Every trail surrogate, U+DC00 to U+DFFF, as texts of sixteen each: a unit is a trail when one of them holds it
 * (types/fields/regex.ts IsTrail).
 */
export type TrailUnits =
	| "\uDC00\uDC01\uDC02\uDC03\uDC04\uDC05\uDC06\uDC07\uDC08\uDC09\uDC0A\uDC0B\uDC0C\uDC0D\uDC0E\uDC0F"
	| "\uDC10\uDC11\uDC12\uDC13\uDC14\uDC15\uDC16\uDC17\uDC18\uDC19\uDC1A\uDC1B\uDC1C\uDC1D\uDC1E\uDC1F"
	| "\uDC20\uDC21\uDC22\uDC23\uDC24\uDC25\uDC26\uDC27\uDC28\uDC29\uDC2A\uDC2B\uDC2C\uDC2D\uDC2E\uDC2F"
	| "\uDC30\uDC31\uDC32\uDC33\uDC34\uDC35\uDC36\uDC37\uDC38\uDC39\uDC3A\uDC3B\uDC3C\uDC3D\uDC3E\uDC3F"
	| "\uDC40\uDC41\uDC42\uDC43\uDC44\uDC45\uDC46\uDC47\uDC48\uDC49\uDC4A\uDC4B\uDC4C\uDC4D\uDC4E\uDC4F"
	| "\uDC50\uDC51\uDC52\uDC53\uDC54\uDC55\uDC56\uDC57\uDC58\uDC59\uDC5A\uDC5B\uDC5C\uDC5D\uDC5E\uDC5F"
	| "\uDC60\uDC61\uDC62\uDC63\uDC64\uDC65\uDC66\uDC67\uDC68\uDC69\uDC6A\uDC6B\uDC6C\uDC6D\uDC6E\uDC6F"
	| "\uDC70\uDC71\uDC72\uDC73\uDC74\uDC75\uDC76\uDC77\uDC78\uDC79\uDC7A\uDC7B\uDC7C\uDC7D\uDC7E\uDC7F"
	| "\uDC80\uDC81\uDC82\uDC83\uDC84\uDC85\uDC86\uDC87\uDC88\uDC89\uDC8A\uDC8B\uDC8C\uDC8D\uDC8E\uDC8F"
	| "\uDC90\uDC91\uDC92\uDC93\uDC94\uDC95\uDC96\uDC97\uDC98\uDC99\uDC9A\uDC9B\uDC9C\uDC9D\uDC9E\uDC9F"
	| "\uDCA0\uDCA1\uDCA2\uDCA3\uDCA4\uDCA5\uDCA6\uDCA7\uDCA8\uDCA9\uDCAA\uDCAB\uDCAC\uDCAD\uDCAE\uDCAF"
	| "\uDCB0\uDCB1\uDCB2\uDCB3\uDCB4\uDCB5\uDCB6\uDCB7\uDCB8\uDCB9\uDCBA\uDCBB\uDCBC\uDCBD\uDCBE\uDCBF"
	| "\uDCC0\uDCC1\uDCC2\uDCC3\uDCC4\uDCC5\uDCC6\uDCC7\uDCC8\uDCC9\uDCCA\uDCCB\uDCCC\uDCCD\uDCCE\uDCCF"
	| "\uDCD0\uDCD1\uDCD2\uDCD3\uDCD4\uDCD5\uDCD6\uDCD7\uDCD8\uDCD9\uDCDA\uDCDB\uDCDC\uDCDD\uDCDE\uDCDF"
	| "\uDCE0\uDCE1\uDCE2\uDCE3\uDCE4\uDCE5\uDCE6\uDCE7\uDCE8\uDCE9\uDCEA\uDCEB\uDCEC\uDCED\uDCEE\uDCEF"
	| "\uDCF0\uDCF1\uDCF2\uDCF3\uDCF4\uDCF5\uDCF6\uDCF7\uDCF8\uDCF9\uDCFA\uDCFB\uDCFC\uDCFD\uDCFE\uDCFF"
	| "\uDD00\uDD01\uDD02\uDD03\uDD04\uDD05\uDD06\uDD07\uDD08\uDD09\uDD0A\uDD0B\uDD0C\uDD0D\uDD0E\uDD0F"
	| "\uDD10\uDD11\uDD12\uDD13\uDD14\uDD15\uDD16\uDD17\uDD18\uDD19\uDD1A\uDD1B\uDD1C\uDD1D\uDD1E\uDD1F"
	| "\uDD20\uDD21\uDD22\uDD23\uDD24\uDD25\uDD26\uDD27\uDD28\uDD29\uDD2A\uDD2B\uDD2C\uDD2D\uDD2E\uDD2F"
	| "\uDD30\uDD31\uDD32\uDD33\uDD34\uDD35\uDD36\uDD37\uDD38\uDD39\uDD3A\uDD3B\uDD3C\uDD3D\uDD3E\uDD3F"
	| "\uDD40\uDD41\uDD42\uDD43\uDD44\uDD45\uDD46\uDD47\uDD48\uDD49\uDD4A\uDD4B\uDD4C\uDD4D\uDD4E\uDD4F"
	| "\uDD50\uDD51\uDD52\uDD53\uDD54\uDD55\uDD56\uDD57\uDD58\uDD59\uDD5A\uDD5B\uDD5C\uDD5D\uDD5E\uDD5F"
	| "\uDD60\uDD61\uDD62\uDD63\uDD64\uDD65\uDD66\uDD67\uDD68\uDD69\uDD6A\uDD6B\uDD6C\uDD6D\uDD6E\uDD6F"
	| "\uDD70\uDD71\uDD72\uDD73\uDD74\uDD75\uDD76\uDD77\uDD78\uDD79\uDD7A\uDD7B\uDD7C\uDD7D\uDD7E\uDD7F"
	| "\uDD80\uDD81\uDD82\uDD83\uDD84\uDD85\uDD86\uDD87\uDD88\uDD89\uDD8A\uDD8B\uDD8C\uDD8D\uDD8E\uDD8F"
	| "\uDD90\uDD91\uDD92\uDD93\uDD94\uDD95\uDD96\uDD97\uDD98\uDD99\uDD9A\uDD9B\uDD9C\uDD9D\uDD9E\uDD9F"
	| "\uDDA0\uDDA1\uDDA2\uDDA3\uDDA4\uDDA5\uDDA6\uDDA7\uDDA8\uDDA9\uDDAA\uDDAB\uDDAC\uDDAD\uDDAE\uDDAF"
	| "\uDDB0\uDDB1\uDDB2\uDDB3\uDDB4\uDDB5\uDDB6\uDDB7\uDDB8\uDDB9\uDDBA\uDDBB\uDDBC\uDDBD\uDDBE\uDDBF"
	| "\uDDC0\uDDC1\uDDC2\uDDC3\uDDC4\uDDC5\uDDC6\uDDC7\uDDC8\uDDC9\uDDCA\uDDCB\uDDCC\uDDCD\uDDCE\uDDCF"
	| "\uDDD0\uDDD1\uDDD2\uDDD3\uDDD4\uDDD5\uDDD6\uDDD7\uDDD8\uDDD9\uDDDA\uDDDB\uDDDC\uDDDD\uDDDE\uDDDF"
	| "\uDDE0\uDDE1\uDDE2\uDDE3\uDDE4\uDDE5\uDDE6\uDDE7\uDDE8\uDDE9\uDDEA\uDDEB\uDDEC\uDDED\uDDEE\uDDEF"
	| "\uDDF0\uDDF1\uDDF2\uDDF3\uDDF4\uDDF5\uDDF6\uDDF7\uDDF8\uDDF9\uDDFA\uDDFB\uDDFC\uDDFD\uDDFE\uDDFF"
	| "\uDE00\uDE01\uDE02\uDE03\uDE04\uDE05\uDE06\uDE07\uDE08\uDE09\uDE0A\uDE0B\uDE0C\uDE0D\uDE0E\uDE0F"
	| "\uDE10\uDE11\uDE12\uDE13\uDE14\uDE15\uDE16\uDE17\uDE18\uDE19\uDE1A\uDE1B\uDE1C\uDE1D\uDE1E\uDE1F"
	| "\uDE20\uDE21\uDE22\uDE23\uDE24\uDE25\uDE26\uDE27\uDE28\uDE29\uDE2A\uDE2B\uDE2C\uDE2D\uDE2E\uDE2F"
	| "\uDE30\uDE31\uDE32\uDE33\uDE34\uDE35\uDE36\uDE37\uDE38\uDE39\uDE3A\uDE3B\uDE3C\uDE3D\uDE3E\uDE3F"
	| "\uDE40\uDE41\uDE42\uDE43\uDE44\uDE45\uDE46\uDE47\uDE48\uDE49\uDE4A\uDE4B\uDE4C\uDE4D\uDE4E\uDE4F"
	| "\uDE50\uDE51\uDE52\uDE53\uDE54\uDE55\uDE56\uDE57\uDE58\uDE59\uDE5A\uDE5B\uDE5C\uDE5D\uDE5E\uDE5F"
	| "\uDE60\uDE61\uDE62\uDE63\uDE64\uDE65\uDE66\uDE67\uDE68\uDE69\uDE6A\uDE6B\uDE6C\uDE6D\uDE6E\uDE6F"
	| "\uDE70\uDE71\uDE72\uDE73\uDE74\uDE75\uDE76\uDE77\uDE78\uDE79\uDE7A\uDE7B\uDE7C\uDE7D\uDE7E\uDE7F"
	| "\uDE80\uDE81\uDE82\uDE83\uDE84\uDE85\uDE86\uDE87\uDE88\uDE89\uDE8A\uDE8B\uDE8C\uDE8D\uDE8E\uDE8F"
	| "\uDE90\uDE91\uDE92\uDE93\uDE94\uDE95\uDE96\uDE97\uDE98\uDE99\uDE9A\uDE9B\uDE9C\uDE9D\uDE9E\uDE9F"
	| "\uDEA0\uDEA1\uDEA2\uDEA3\uDEA4\uDEA5\uDEA6\uDEA7\uDEA8\uDEA9\uDEAA\uDEAB\uDEAC\uDEAD\uDEAE\uDEAF"
	| "\uDEB0\uDEB1\uDEB2\uDEB3\uDEB4\uDEB5\uDEB6\uDEB7\uDEB8\uDEB9\uDEBA\uDEBB\uDEBC\uDEBD\uDEBE\uDEBF"
	| "\uDEC0\uDEC1\uDEC2\uDEC3\uDEC4\uDEC5\uDEC6\uDEC7\uDEC8\uDEC9\uDECA\uDECB\uDECC\uDECD\uDECE\uDECF"
	| "\uDED0\uDED1\uDED2\uDED3\uDED4\uDED5\uDED6\uDED7\uDED8\uDED9\uDEDA\uDEDB\uDEDC\uDEDD\uDEDE\uDEDF"
	| "\uDEE0\uDEE1\uDEE2\uDEE3\uDEE4\uDEE5\uDEE6\uDEE7\uDEE8\uDEE9\uDEEA\uDEEB\uDEEC\uDEED\uDEEE\uDEEF"
	| "\uDEF0\uDEF1\uDEF2\uDEF3\uDEF4\uDEF5\uDEF6\uDEF7\uDEF8\uDEF9\uDEFA\uDEFB\uDEFC\uDEFD\uDEFE\uDEFF"
	| "\uDF00\uDF01\uDF02\uDF03\uDF04\uDF05\uDF06\uDF07\uDF08\uDF09\uDF0A\uDF0B\uDF0C\uDF0D\uDF0E\uDF0F"
	| "\uDF10\uDF11\uDF12\uDF13\uDF14\uDF15\uDF16\uDF17\uDF18\uDF19\uDF1A\uDF1B\uDF1C\uDF1D\uDF1E\uDF1F"
	| "\uDF20\uDF21\uDF22\uDF23\uDF24\uDF25\uDF26\uDF27\uDF28\uDF29\uDF2A\uDF2B\uDF2C\uDF2D\uDF2E\uDF2F"
	| "\uDF30\uDF31\uDF32\uDF33\uDF34\uDF35\uDF36\uDF37\uDF38\uDF39\uDF3A\uDF3B\uDF3C\uDF3D\uDF3E\uDF3F"
	| "\uDF40\uDF41\uDF42\uDF43\uDF44\uDF45\uDF46\uDF47\uDF48\uDF49\uDF4A\uDF4B\uDF4C\uDF4D\uDF4E\uDF4F"
	| "\uDF50\uDF51\uDF52\uDF53\uDF54\uDF55\uDF56\uDF57\uDF58\uDF59\uDF5A\uDF5B\uDF5C\uDF5D\uDF5E\uDF5F"
	| "\uDF60\uDF61\uDF62\uDF63\uDF64\uDF65\uDF66\uDF67\uDF68\uDF69\uDF6A\uDF6B\uDF6C\uDF6D\uDF6E\uDF6F"
	| "\uDF70\uDF71\uDF72\uDF73\uDF74\uDF75\uDF76\uDF77\uDF78\uDF79\uDF7A\uDF7B\uDF7C\uDF7D\uDF7E\uDF7F"
	| "\uDF80\uDF81\uDF82\uDF83\uDF84\uDF85\uDF86\uDF87\uDF88\uDF89\uDF8A\uDF8B\uDF8C\uDF8D\uDF8E\uDF8F"
	| "\uDF90\uDF91\uDF92\uDF93\uDF94\uDF95\uDF96\uDF97\uDF98\uDF99\uDF9A\uDF9B\uDF9C\uDF9D\uDF9E\uDF9F"
	| "\uDFA0\uDFA1\uDFA2\uDFA3\uDFA4\uDFA5\uDFA6\uDFA7\uDFA8\uDFA9\uDFAA\uDFAB\uDFAC\uDFAD\uDFAE\uDFAF"
	| "\uDFB0\uDFB1\uDFB2\uDFB3\uDFB4\uDFB5\uDFB6\uDFB7\uDFB8\uDFB9\uDFBA\uDFBB\uDFBC\uDFBD\uDFBE\uDFBF"
	| "\uDFC0\uDFC1\uDFC2\uDFC3\uDFC4\uDFC5\uDFC6\uDFC7\uDFC8\uDFC9\uDFCA\uDFCB\uDFCC\uDFCD\uDFCE\uDFCF"
	| "\uDFD0\uDFD1\uDFD2\uDFD3\uDFD4\uDFD5\uDFD6\uDFD7\uDFD8\uDFD9\uDFDA\uDFDB\uDFDC\uDFDD\uDFDE\uDFDF"
	| "\uDFE0\uDFE1\uDFE2\uDFE3\uDFE4\uDFE5\uDFE6\uDFE7\uDFE8\uDFE9\uDFEA\uDFEB\uDFEC\uDFED\uDFEE\uDFEF"
	| "\uDFF0\uDFF1\uDFF2\uDFF3\uDFF4\uDFF5\uDFF6\uDFF7\uDFF8\uDFF9\uDFFA\uDFFB\uDFFC\uDFFD\uDFFE\uDFFF"

/** A literal code point as the rewritten source writes it: the zero-width space as its stand-in. */
type Stood<C extends string> = C extends ZeroWidthSpace["marker"] ? ZeroWidthSpace["standIn"] : C

/**
 * One step of the scan outside a class. ArkRegex reads `\}` as the literal it escapes and, under the u flag, refuses a
 * lone `}` as ECMAScript does, so `\}` is written as it stands. `[]` matches nothing and ArkRegex refuses it, so it
 * reads any code point and the inference widens.
 */
type Outside<
	C extends string,
	R extends string,
	Out extends string,
	Depth extends ReadonlyArray<GroupFlag>,
	F extends Fact,
	Spent extends ReadonlyArray<0>
> = C extends "\\"
	? R extends `${infer E}${infer R2}`
		? E extends "d"
			? Scan<
					R2,
					`${Out}\\d`,
					"none",
					MarkGroup<Depth, "digit">,
					Exclude<F, "lastEnd"> | "digit",
					Spent
				>
			: E extends "D" | "w" | "W"
				? Scan<R2, `${Out}\\${E}`, "none", Depth, Exclude<F, "lastEnd"> | "stringy", Spent>
				: LiteralEscape<E, R2, false> extends infer Rewritten
					? [Rewritten] extends [never]
						? Scan<R2, `${Out}\\${E}`, "none", Depth, Exclude<F, "lastEnd">, Spent>
						: Rewritten extends [
									infer Lit extends string,
									infer Rest extends string,
									infer W extends boolean
							  ]
							? Scan<
									Rest,
									`${Out}${Lit}`,
									"none",
									Depth,
									Exclude<F, "lastEnd"> | (W extends true ? "widen" : never),
									Spent
								>
							: never
					: never
		: [`${Out}\\`, Has<F, "widen">]
	: C extends "["
		? R extends `]${infer R2}`
			? Scan<R2, `${Out}[^]`, "none", Depth, Exclude<F, "lastEnd"> | "widen", Spent>
			: R extends `^${infer R2}`
				? Scan<R2, `${Out}[^`, "open" | "negated", Depth, Exclude<F, "lastEnd"> | "stringy", Spent>
				: Scan<R, `${Out}[`, "open", Depth, Exclude<F, "lastEnd">, Spent>
		: C extends "{"
			? CountedBounds<R> extends infer Bounds
				? Bounds extends "reversed"
					? Rejected<"numbers out of order in the quantifier">
					: Bounds extends Counted<infer Text, infer Rest, infer Widens>
						? Scan<
								Rest,
								`${Out}${Text}`,
								"none",
								Depth,
								Exclude<F, "lastEnd"> | (Widens extends true ? "widen" : never),
								Spent
							>
						: Scan<R, `${Out}{`, "none", Depth, Exclude<F, "lastEnd">, Spent>
				: never
			: C extends "("
				? Scan<R, `${Out}(`, "none", [...Depth, "group"], Exclude<F, "lastEnd">, Spent>
				: C extends ")"
					? Depth extends readonly [
							...infer Outer extends ReadonlyArray<GroupFlag>,
							infer Inner extends GroupFlag
						]
						? Scan<
								R,
								`${Out})`,
								"none",
								MarkGroup<Outer, Extract<Inner, "digit">>,
								/**
								 * A group holding a digit construct is a union that may hold `${number}` with other members
								 * when it has an alternation or a quantifier applies to it.
								 */
								| Exclude<F, "lastEnd">
								| ("digit" extends Inner
										? "alt" extends Inner
											? "widen"
											: R extends `${QuantifierChar}${string}`
												? "widen"
												: never
										: never),
								Spent
							>
						: Scan<R, `${Out})`, "none", Depth, Exclude<F, "lastEnd">, Spent>
					: C extends "|"
						? Depth extends readonly []
							? Scan<
									R,
									`${Out}|`,
									"none",
									Depth,
									Exclude<F, "lastEnd"> | "atArm" | ("lastEnd" extends F ? never : "openEdge"),
									Spent
								>
							: Scan<R, `${Out}|`, "none", MarkGroup<Depth, "alt">, Exclude<F, "lastEnd">, Spent>
						: C extends "^" | "$"
							? R extends `${QuantifierChar}${string}`
								? QuantifiedAnchor
								: C extends "^"
									? Depth extends readonly []
										? "atArm" extends F
											? Scan<R, `${Out}^`, "none", Depth, Exclude<F, "atArm" | "lastEnd">, Spent>
											: Scan<R, `${Out}(?:)`, "none", Depth, Exclude<F, "lastEnd"> | "widen", Spent>
										: Scan<R, `${Out}(?:)`, "none", Depth, Exclude<F, "lastEnd"> | "widen", Spent>
									: Depth extends readonly []
										? R extends "" | `|${string}`
											? Scan<R, `${Out}$`, "none", Depth, F | "lastEnd", Spent>
											: Scan<R, `${Out}(?:)`, "none", Depth, Exclude<F, "lastEnd"> | "widen", Spent>
										: Scan<R, `${Out}(?:)`, "none", Depth, Exclude<F, "lastEnd"> | "widen", Spent>
							: C extends "."
								? Scan<R, `${Out}.`, "none", Depth, Exclude<F, "lastEnd"> | "stringy", Spent>
								: Scan<R, `${Out}${Stood<C>}`, "none", Depth, Exclude<F, "lastEnd">, Spent>

type InClass<
	C extends string,
	R extends string,
	Out extends string,
	K extends ClassFlag,
	Depth extends ReadonlyArray<GroupFlag>,
	F extends Fact,
	Spent extends ReadonlyArray<0>
> = C extends "]"
	? "negated" extends K
		? Scan<R, `${Out}]`, "none", Depth, Exclude<F, "lastEnd">, Spent>
		: Scan<
				R,
				`${Out}]`,
				"none",
				MarkGroup<Depth, "digit" extends K ? "digit" : never>,
				/**
				 * A class holding a digit construct and another member is a union holding `${number}`; a wide class is
				 * inferred as string.
				 */
				| Exclude<F, "lastEnd">
				| ("digit" extends K ? "digit" | ("other" extends K ? "widen" : never) : never)
				| ("wide" extends K ? "stringy" : never),
				Spent
			>
	: C extends "\\"
		? R extends `${infer E}${infer R2}`
			? E extends "d"
				? Scan<R2, `${Out}\\d`, Exclude<K, "prevDigit"> | "digit" | "started", Depth, F, Spent>
				: E extends "D" | "w" | "W"
					? Scan<
							R2,
							`${Out}\\${E}`,
							Exclude<K, "prevDigit"> | "wide" | "other" | "started",
							Depth,
							F,
							Spent
						>
					: LiteralEscape<E, R2, true> extends infer Rewritten
						? [Rewritten] extends [never]
							? Scan<R2, `${Out}\\${E}`, ReadMember<K, "\\", R2>, Depth, F, Spent>
							: Rewritten extends [
										infer Lit extends string,
										infer Rest extends string,
										infer W extends boolean
								  ]
								? Scan<
										Rest,
										`${Out}${Lit}`,
										ReadMember<K, Lit, Rest>,
										Depth,
										F | (W extends true ? "widen" : never),
										Spent
									>
								: never
						: never
			: [`${Out}\\`, Has<F, "widen">]
		: Scan<R, `${Out}${Stood<C>}`, ReadMember<K, C, R>, Depth, F, Spent>

/**
 * The typed source of a str.regex pattern, rewritten for ArkRegex.
 *
 * ArkRegex 0.0.13 expects a JavaScript string's own escapes for control characters: its validate refuses the pattern
 * spellings `\t`, `\n`, `\v`, `\f`, `\r`, `\cX`, `\xHH`, `\uHHHH`, `\u{H...}` and `\/`, all of which the admitted
 * grammar accepts, and typed authoring must accept the admitted grammar from a literal source.
 * Its inference is also unsound on shapes the compiler admits, where every accepted value must lie in the inferred
 * type:
 *
 * - `[\b]` infers "" rather than U+0008;
 * - an anchor away from the edges of a top-level alternative infers never: `$^` admits "" and `^(?:a$)?b` admits "b";
 * - its quantifier and concatenation shortcuts collapse any union that holds `${number}` to `${number}` alone
 *   (quantify.d.ts tryFastPath tests `${number} extends pattern`): `^[\d_]{1,3}$` admits "_1", `^(?:\d?){2}$` admits
 *   "", yet both infer `${number}`;
 * - it writes adjacent placeholders, the first of which TypeScript makes match exactly one code point: `^a+` infers
 *   `a${string}${string}` yet admits "a". RegexInfer (types/fields/regex.ts) writes every run of them as one, so the scan
 *   leaves them be.
 *
 * `RewriteSource` scans the source once, tail-recursively, and rewrites it into a pattern ArkRegex reads as the same
 * language: every admitted literal escape whose code point is known becomes that literal, re-escaped where it would
 * otherwise be syntax. Where the rewritten source cannot carry the language soundly into the inference, the scan sets
 * the widen flag and the inferred host type is `string`, which is always sound:
 *
 * - a `\u` escape, whose code point the type system cannot compute; a placeholder literal keeps the source well formed
 *   for validation;
 * - a `^` that does not open a top-level alternative, or a `$` that does not close one; ArkRegex refuses some of these
 *   as mid-pattern, so the rewrite reads each as an empty group;
 * - a union that can hold `${number}` with other members: a class holding a digit construct (`\d` or a range between
 *   digits) with any other member, and a group holding a digit construct that is quantified or has an alternation;
 * - a digit construct in a source that also has a member ArkRegex infers as string (dot, `\D`, `\w`, `\W`, a negated
 *   class, a range between non-digits) or a top-level alternative not anchored at both ends: ArkRegex then
 *   concatenates `${number}` with a supertype, which collapses to `${number}` (`\d` alone infers `${number}` yet
 *   admits "a1");
 * - `[]`, which ArkRegex refuses; it reads `[^]` instead;
 * - a source longer than ArkRegex can parse at a call site, which is too long to infer;
 *   ArkRegex does not validate it either, and the compiler's grammar check decides its admission.
 *
 * Validation is ArkRegex's own check on the rewritten source, and what it refuses there is a type error at the call
 * site. The rewrite changes only literal spellings and placeholders, so it never makes a malformed pattern well formed
 * except where a placeholder hides a bad code point (a NUL, a reversed range); the compiler's grammar check, not the
 * type, decides admission.
 *
 * The rewritten source: [rewritten source, widen], or "too long".
 */
export type RewriteSource<S extends string> = Scan<S, "", "none", [], "atArm", []>

/**
 * TypeScript's representable union: a union or template literal of typeUnionLimit's members or more
 * is TS2590, the checker's cross-product refusal, the limit read off its own value. A count of that many is "over", and
 * every count is saturated there.
 */
type OverUnion<N extends string> =
	NumeralAbove<N, `${typeof typeUnionLimit}`> extends true
		? "over"
		: StripZeros<N> extends `${typeof typeUnionLimit}`
			? "over"
			: N

/** A digit's value as a tuple of that many elements. */
interface DigitTuple {
	"0": []
	"1": [0]
	"2": [0, 0]
	"3": [0, 0, 0]
	"4": [0, 0, 0, 0]
	"5": [0, 0, 0, 0, 0]
	"6": [0, 0, 0, 0, 0, 0]
	"7": [0, 0, 0, 0, 0, 0, 0]
	"8": [0, 0, 0, 0, 0, 0, 0, 0]
	"9": [0, 0, 0, 0, 0, 0, 0, 0, 0]
}

type Ten = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]

/** Two digits and a carry added: the digit written and the carry out. */
type AddDigits<A extends Digit, B extends Digit, C extends 0 | 1> = [
	...DigitTuple[A],
	...DigitTuple[B],
	...(C extends 1 ? [0] : [])
] extends infer T extends ReadonlyArray<0>
	? T extends [...Ten, ...infer R extends ReadonlyArray<0>]
		? [`${R["length"]}`, 1]
		: [`${T["length"]}`, 0]
	: never

/** A numeral's digits from the last. */
type Reversed<S extends string, Out extends string = ""> = S extends `${infer H}${infer R}`
	? Reversed<R, `${H}${Out}`>
	: Out

/** Two numerals written from their last digits added with a carry, the sum written in order as it grows. */
type AddReversed<
	A extends string,
	B extends string,
	C extends 0 | 1,
	Out extends string
> = A extends `${infer HA extends Digit}${infer RA}`
	? B extends `${infer HB extends Digit}${infer RB}`
		? AddDigits<HA, HB, C> extends [infer D extends string, infer C2 extends 0 | 1]
			? AddReversed<RA, RB, C2, `${D}${Out}`>
			: never
		: AddDigits<HA, "0", C> extends [infer D extends string, infer C2 extends 0 | 1]
			? AddReversed<RA, "", C2, `${D}${Out}`>
			: never
	: B extends `${infer HB extends Digit}${infer RB}`
		? AddDigits<"0", HB, C> extends [infer D extends string, infer C2 extends 0 | 1]
			? AddReversed<"", RB, C2, `${D}${Out}`>
			: never
		: C extends 1
			? `1${Out}`
			: Out

/** Two counts added, saturated. */
type AddCount<A extends string, B extends string> = "over" extends A | B
	? "over"
	: OverUnion<AddReversed<Reversed<A>, Reversed<B>, 0, "">>

/** A count times one digit, by that many additions, saturated. */
type TimesDigit<
	A extends string,
	T extends ReadonlyArray<0>,
	Acc extends string = "0"
> = T extends [0, ...infer R extends ReadonlyArray<0>] ? TimesDigit<A, R, AddCount<Acc, A>> : Acc

/** A count times ten, saturated. */
type TimesTen<A extends string> = A extends "over"
	? "over"
	: A extends "0"
		? "0"
		: OverUnion<`${A}0`>

/** Two counts multiplied, digit by digit of B from its first, saturated. */
type MultiplyCount<A extends string, B extends string, Acc extends string = "0"> = "over" extends
	| A
	| B
	? "over"
	: B extends `${infer H extends Digit}${infer R}`
		? MultiplyCount<A, R, AddCount<TimesTen<Acc>, TimesDigit<A, DigitTuple[H]>>>
		: Acc

/** One digit less another and a borrow: the digit written and the borrow out. */
type SubtractDigits<A extends Digit, B extends Digit, C extends 0 | 1> = [
	...DigitTuple[B],
	...(C extends 1 ? [0] : [])
] extends infer T extends ReadonlyArray<0>
	? DigitTuple[A] extends [...T, ...infer R extends ReadonlyArray<0>]
		? [`${R["length"]}`, 0]
		: [...DigitTuple[A], ...Ten] extends [...T, ...infer R extends ReadonlyArray<0>]
			? [`${R["length"]}`, 1]
			: never
	: never

/** A numeral less a smaller one, both written from their last digits, the difference written in order. */
type SubtractReversed<
	A extends string,
	B extends string,
	C extends 0 | 1,
	Out extends string
> = A extends `${infer HA extends Digit}${infer RA}`
	? (B extends `${infer HB extends Digit}${string}` ? HB : "0") extends infer HB extends Digit
		? SubtractDigits<HA, HB, C> extends [infer D extends string, infer C2 extends 0 | 1]
			? SubtractReversed<RA, B extends `${string}${infer RB}` ? RB : "", C2, `${D}${Out}`>
			: never
		: never
	: StripZeros<Out>

/** n − m + 1, the bounds of a counted repetition in order. */
type RepeatRange<M extends string, N extends string> = AddCount<
	SubtractReversed<Reversed<StripZeros<N>>, Reversed<StripZeros<M>>, 0, "">,
	"1"
>

/** c^m, saturated: at most seventeen multiplications before a count of two or more saturates. */
type Power<
	C extends string,
	M extends string,
	K extends ReadonlyArray<0> = [],
	P extends string = "1"
> = P extends "over"
	? "over"
	: `${K["length"]}` extends StripZeros<M>
		? P
		: Power<C, M, [...K, 0], MultiplyCount<P, C>>

/**
 * The sum of c^k for k from m to n, saturated, c of two or more: once a power saturates, so does every later one, and
 * a term from m on, so the sum.
 */
type PowerSum<
	C extends string,
	M extends string,
	N extends string,
	K extends ReadonlyArray<0> = [],
	P extends string = "1",
	Sum extends string = "0"
> = P extends "over"
	? "over"
	: NumeralAbove<M, `${K["length"]}`> extends true
		? PowerSum<C, M, N, [...K, 0], MultiplyCount<P, C>, Sum>
		: AddCount<Sum, P> extends infer Next extends string
			? `${K["length"]}` extends StripZeros<N>
				? Next
				: PowerSum<C, M, N, [...K, 0], MultiplyCount<P, C>, Next>
			: never

/**
 * The members ArkRegex's quantify writes for an atom of C members repeated from M to N times (quantify.d.ts): one for
 * a maximum of zero; C + 1 for at most once or unbounded from zero, "" beside the atom or its open run; C^M from M on,
 * unbounded; the sum of C^k for k from M to N, counted.
 */
type Quantified<C extends string, M extends string, N extends string> = N extends "0"
	? "1"
	: N extends "unbounded"
		? StripZeros<M> extends "0"
			? AddCount<C, "1">
			: C extends "0" | "1"
				? "1"
				: Power<C, M>
		: C extends "0" | "1"
			? RepeatRange<M, N>
			: PowerSum<C, M, N>

/**
 * A counted repetition's body, as quantify reads it: [m, n] for {m,n}, [m, "unbounded"] for {m,}, [m, m] for {m}; or
 * never where the body is no numerals, which ArkRegex reads as literal text.
 */
type RepeatBounds<Body extends string> = Body extends `${infer M},${infer X}`
	? AllDigits<M> extends true
		? X extends ""
			? [M, "unbounded"]
			: AllDigits<X> extends true
				? [M, X]
				: never
		: never
	: AllDigits<Body> extends true
		? [Body, Body]
		: never

/** One alternative's members so far, its last atom's still open to a quantifier, and its alternatives' before it. */
type Frame = readonly [alternatives: string, product: string, last: string]

/** A frame with its last atom committed and a new one of C members open. */
type Atom<F extends Frame, C extends string> = [F[0], MultiplyCount<F[1], F[2]>, C]

/** A frame's members: its alternatives before its last, and its last alternative's product. */
type Members<F extends Frame> = AddCount<F[0], MultiplyCount<F[1], F[2]>>

/** What follows `(` in a rewritten source: a group's prefix skipped. */
type GroupBody<R extends string> = R extends
	| `?:${infer B}`
	| `?=${infer B}`
	| `?!${infer B}`
	| `?<=${infer B}`
	| `?<!${infer B}`
	? B
	: R extends `?<${string}>${infer B}`
		? B
		: R

/**
 * The members a class writes, as ArkRegex infers it (arkregex charset.ts inferRange): one per character or literal
 * escape read, a range between digits one, `${number}`; and the class one, `string`, where it holds a wide member, a
 * range between other characters, `\D`, `\w` or `\W`, which ArkRegex infers as string, the union's every other member
 * then of it (WideClass); a negated class one. R is the class's text after its `[`.
 */
type ClassMembers<R extends string, C extends string> = R extends `\\${infer E}${infer Rest}`
	? E extends "D" | "w" | "W"
		? WideClass<Rest>
		: ClassMembers<Rest, AddCount<C, "1">>
	: R extends `]${infer Rest}`
		? [C, Rest]
		: R extends `${infer A}${infer Rest}`
			? Rest extends `-${infer B}${infer Past}`
				? B extends "]"
					? ClassMembers<Rest, AddCount<C, "1">>
					: [A, B] extends [Digit, Digit]
						? ClassMembers<Past, AddCount<C, "1">>
						: WideClass<Past>
				: ClassMembers<Rest, AddCount<C, "1">>
			: [C, ""]

/** A class of one member, `string`, read to its `]`: one, and what follows the class. */
type WideClass<R extends string> = R extends `\\${string}${infer Rest}`
	? WideClass<Rest>
	: R extends `]${infer Rest}`
		? ["1", Rest]
		: R extends `${string}${infer Rest}`
			? WideClass<Rest>
			: ["1", ""]

/**
 * The count of the members ArkRegex's inference writes for a rewritten source, saturated at the representable union,
 * read once, left to right: an atom is one member (a code unit, an escape, a dot, a digit class), a class one per
 * member, a group its alternatives' sum, a sequence its atoms' product, a quantifier ArkRegex's own repetition of its
 * atom (Quantified); a backreference "over", since ArkRegex writes its group's members again. It is an upper bound on
 * the union ArkRegex builds, which dedupes, so a count within the limit never draws TS2590.
 */
type CountScan<N extends string, Top extends Frame, Outer extends ReadonlyArray<Frame>> =
	Members<Top> extends "over"
		? "over"
		: N extends `\\${infer E}${infer R}`
			? E extends Digit
				? "over"
				: CountScan<R, Atom<Top, "1">, Outer>
			: N extends `[^${string}`
				? ClassMembers<N extends `[^${infer B}` ? B : "", "0"> extends [
						string,
						infer R extends string
					]
					? CountScan<R, Atom<Top, "1">, Outer>
					: never
				: N extends `[${infer B}`
					? ClassMembers<B, "0"> extends [infer C extends string, infer R extends string]
						? CountScan<R, Atom<Top, C>, Outer>
						: never
					: N extends `(${infer R}`
						? CountScan<
								GroupBody<R>,
								["0", "1", "1"],
								[...Outer, [Top[0], MultiplyCount<Top[1], Top[2]>, "1"]]
							>
						: N extends `)${infer R}`
							? Outer extends readonly [
									...infer Rest extends ReadonlyArray<Frame>,
									infer Parent extends Frame
								]
								? CountScan<R, [Parent[0], Parent[1], Members<Top>], Rest>
								: CountScan<R, Top, Outer>
							: N extends `|${infer R}`
								? CountScan<R, [Members<Top>, "1", "1"], Outer>
								: N extends `{${infer Body}}${infer R}`
									? RepeatBounds<Body> extends readonly [
											infer M extends string,
											infer X extends string
										]
										? CountScan<
												R extends `?${infer L}` ? L : R,
												[Top[0], Top[1], Quantified<Top[2], M, X>],
												Outer
											>
										: CountScan<`${Body}}${R}`, Atom<Top, "1">, Outer>
									: N extends `${infer Q extends "?" | "*" | "+"}${infer R}`
										? CountScan<
												R extends `?${infer L}` ? L : R,
												[
													Top[0],
													Top[1],
													Quantified<
														Top[2],
														Q extends "+" ? "1" : "0",
														Q extends "?" ? "1" : "unbounded"
													>
												],
												Outer
											>
										: N extends `${string}${infer R}`
											? CountScan<R, Atom<Top, "1">, Outer>
											: Members<Top>

/**
 * The members ArkRegex's inference would write for a rewritten source (RewriteSource), as a numeral, or "over" where
 * TypeScript could not represent them as one union; decided from the parse, at a cost linear in the source, before
 * anything is expanded.
 */
export type LanguageCount<N extends string> = CountScan<N, ["0", "1", "1"], []>

/**
 * ArkRegex's quantify (quantify.d.ts loopFromZero, loopUntilMin, loopUntilMax) repeats an atom's members exactly twice
 * and no more where they are a union: at its second repetition, `repetitions["length"] extends 2`, it tests the atom
 * with isUnionString and, a union, writes the rest as `${string}`. So `[ab]{3}` infers `aa${string}` and its kin where
 * the language is the eight strings of three. Its own limit is that repetition, two; the size of the union it writes is
 * left to TypeScript's, which LanguageCount decides before this is read. A counted repetition of an atom of two members
 * or more that ArkRegex would carry past its second repetition, a maximum of three or more or an unbounded one from a
 * minimum of three or more, is written out for ArkRegex's inference as the atom m times and then, bounded, n − m
 * nested optional copies of it (`(?:A(?:A)?)?`), unbounded, the atom starred: each a repetition of at most one, which
 * ArkRegex writes exactly. Every other repetition, and every atom of one member, is written as it stands.
 */
type TextFrame = readonly [done: string, last: string]

/** A text frame with its last atom committed and a new one, `atom`, open. */
type TextAtom<T extends TextFrame, Opened extends string> = [`${T[0]}${T[1]}`, Opened]

/** The atom A written n times. */
type Times<
	A extends string,
	N extends string,
	K extends ReadonlyArray<0> = [],
	Out extends string = ""
> = `${K["length"]}` extends StripZeros<N> ? Out : Times<A, N, [...K, 0], `${Out}${A}`>

/** The atom A optional k times over, each copy inside the one before it: `(?:A(?:A)?)?` for two. */
type Optional<
	A extends string,
	N extends string,
	K extends ReadonlyArray<0> = [],
	Out extends string = ""
> = `${K["length"]}` extends StripZeros<N> ? Out : Optional<A, N, [...K, 0], `(?:${A}${Out})?`>

/** Whether ArkRegex's quantify carries an atom of C members past its second repetition, from M to X times. */
type CarriedPastTwo<C extends string, M extends string, X extends string> = C extends "0" | "1"
	? false
	: X extends "unbounded"
		? NumeralAbove<M, "2">
		: NumeralAbove<X, "2">

/** A counted repetition of the atom A of C members, from M to X times, as ArkRegex's inference reads it exactly. */
type WrittenOut<
	A extends string,
	C extends string,
	M extends string,
	X extends string,
	Body extends string
> =
	CarriedPastTwo<C, M, X> extends true
		? X extends "unbounded"
			? `${Times<A, M>}${A}*`
			: `${Times<A, M>}${Optional<A, SubtractReversed<Reversed<StripZeros<X>>, Reversed<StripZeros<M>>, 0, "">>}`
		: `${A}{${Body}}`

/**
 * What follows `(` in a rewritten source: its opening, `(?:` or `(`, and the group's body. A rewritten source holds no
 * other group: the scan refuses a lookaround and a named group (GroupRejected), so `?` after `(` opens a non-capturing
 * group, whose `?:` is no atom of the body: read as atoms, its `?` would quantify the group's first atom and count a
 * one-member group as two, which writes its counted repetition out as a run of groups (WrittenOut), past ArkRegex's
 * depth from about thirty.
 */
type GroupOpening<R extends string> = R extends `?:${infer B}` ? ["(?:", B] : ["(", R]

/** A class's text after its `[`, to its closing `]`, and what follows it. */
type ClassText<R extends string, Out extends string> = R extends `\\${infer E}${infer Rest}`
	? ClassText<Rest, `${Out}\\${E}`>
	: R extends `]${infer Rest}`
		? [`${Out}]`, Rest]
		: R extends `${infer C}${infer Rest}`
			? ClassText<Rest, `${Out}${C}`>
			: [Out, ""]

/**
 * The rewritten source as ArkRegex's inference reads it, every counted repetition it would widen written out
 * (WrittenOut): read once, left to right, as CountScan reads it, its counts beside the text (Top, Outer) deciding which
 * atom is a union. Outer holds each open group's frames and its opening.
 */
type UnrollScan<
	N extends string,
	Top extends Frame,
	Text extends TextFrame,
	Outer extends ReadonlyArray<readonly [Frame, TextFrame, string]>
> = N extends `\\${infer E}${infer R}`
	? UnrollScan<R, Atom<Top, "1">, TextAtom<Text, `\\${E}`>, Outer>
	: N extends `[${infer B}`
		? ClassText<B, "["> extends [infer T extends string, infer R extends string]
			? UnrollScan<
					R,
					Atom<
						Top,
						B extends `^${string}`
							? "1"
							: ClassMembers<B, "0"> extends [infer C extends string, string]
								? C
								: "1"
					>,
					TextAtom<Text, T>,
					Outer
				>
			: never
		: N extends `(${infer R}`
			? GroupOpening<R> extends [infer P extends string, infer B extends string]
				? UnrollScan<
						B,
						["0", "1", "1"],
						["", ""],
						[...Outer, [[Top[0], MultiplyCount<Top[1], Top[2]>, "1"], TextAtom<Text, "">, P]]
					>
				: never
			: N extends `)${infer R}`
				? Outer extends readonly [
						...infer Rest extends ReadonlyArray<readonly [Frame, TextFrame, string]>,
						readonly [
							infer Parent extends Frame,
							infer ParentText extends TextFrame,
							infer P extends string
						]
					]
					? UnrollScan<
							R,
							[Parent[0], Parent[1], Members<Top>],
							[ParentText[0], `${P}${Text[0]}${Text[1]})`],
							Rest
						>
					: UnrollScan<R, Top, TextAtom<Text, ")">, Outer>
				: N extends `|${infer R}`
					? UnrollScan<R, [Members<Top>, "1", "1"], [`${Text[0]}${Text[1]}|`, ""], Outer>
					: N extends `{${infer Body}}${infer R}`
						? RepeatBounds<Body> extends readonly [infer M extends string, infer X extends string]
							? UnrollScan<
									R,
									[Top[0], Top[1], Quantified<Top[2], M, X>],
									[Text[0], WrittenOut<Text[1], Top[2], M, X, Body>],
									Outer
								>
							: UnrollScan<`${Body}}${R}`, Atom<Top, "1">, TextAtom<Text, "{">, Outer>
						: N extends `${infer Q extends "?" | "*" | "+"}${infer R}`
							? UnrollScan<
									R,
									[
										Top[0],
										Top[1],
										Quantified<Top[2], Q extends "+" ? "1" : "0", Q extends "?" ? "1" : "unbounded">
									],
									[Text[0], `${Text[1]}${Q}`],
									Outer
								>
							: N extends `${infer C}${infer R}`
								? UnrollScan<R, Atom<Top, "1">, TextAtom<Text, C>, Outer>
								: `${Text[0]}${Text[1]}`

/** A rewritten source as ArkRegex's inference reads it exactly, its counted repetitions written out (UnrollScan). */
export type InferredSource<N extends string> = UnrollScan<N, ["0", "1", "1"], ["", ""], []>

/**
 * A rewritten source with every counted repetition outside a class read as `?`, for ArkRegex to validate a source
 * whose members TypeScript could not represent: its parse finalizes the members it would infer, so it cannot read the
 * source itself. A counted repetition and `?` are refused by it in the same places, after nothing to repeat, and the
 * scan has already refused a reversed or oversized one, so the reading refuses what the source's would. Within the
 * scan's budget, only a counted repetition writes more members than TypeScript represents.
 */
type ReduceCounts<
	N extends string,
	Out extends string,
	Classed extends boolean
> = N extends `\\${infer E}${infer R}`
	? ReduceCounts<R, `${Out}\\${E}`, Classed>
	: Classed extends true
		? N extends `]${infer R}`
			? ReduceCounts<R, `${Out}]`, false>
			: N extends `${infer C}${infer R}`
				? ReduceCounts<R, `${Out}${C}`, true>
				: Out
		: N extends `[${infer R}`
			? ReduceCounts<R, `${Out}[`, true>
			: N extends `{${infer Body}}${infer R}`
				? RepeatBounds<Body> extends readonly [string, string]
					? ReduceCounts<R, `${Out}?`, false>
					: ReduceCounts<`${Body}}${R}`, `${Out}{`, false>
				: N extends `${infer C}${infer R}`
					? ReduceCounts<R, `${Out}${C}`, false>
					: Out

/**
 * The source ArkRegex validates: the rewritten one where its members are representable, else the reading of it with
 * every counted repetition as `?` (ReduceCounts).
 */
export type ValidatedSource<N extends string> =
	LanguageCount<N> extends "over" ? ReduceCounts<N, "", false> : N
