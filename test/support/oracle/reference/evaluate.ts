import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { regex } from "arkregex"
import { Array as Arr, Number as Num, Option, Record as Rec, Result, String as Str } from "effect"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, ParamId } from "#compiler/core/ids.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import {
	type ColumnRef,
	describeOp,
	exprClosure,
	type OpId,
	type RangeOpCode,
	type ScalarExpr,
	type VariantOp
} from "#compiler/ir/expr.ts"
import { climbsOf, decodedPathOf, resolvedReference } from "#test/support/oracle/evaluate/uri.ts"
import { ecmaMatches } from "#test/support/regex.ts"

import { assert, defined } from "@bjornpagen/testing/assert"
import { matchFlags } from "#compiler/ir/pattern.ts"
import {
	decodedPathHeading,
	exprsOf,
	type FrameBound,
	type Heading,
	inputsOf,
	type ExistenceTest,
	type NodeOf,
	type Occurrence,
	type OrderKey,
	type RelDag,
	type RelNode,
	piecesHeading,
	resolvedWithinHeading,
	restHeading,
	seriesArguments,
	splitArguments,
	splitLastHeading,
	srcsetHeading,
	srcsetTrailHeading,
	type TakeBound,
	type TextSplit,
	tokensHeading,
	type VarDecl,
	soleOrder
} from "#compiler/ir/rel.ts"
import { type RegexRef, type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import type { PatternAutomata } from "#compiler/scalar/regex/patterns.ts"
import { AnalyzedPatterns } from "#compiler/text/refinement.ts"
import {
	type Atom,
	Identities,
	type ValueIdentity,
	type Interned
} from "#test/support/kernel/identity.ts"
import type { ModelValue } from "#test/support/oracle/evaluate/catalog.ts"
import { evaluate } from "#test/support/oracle/evaluate/catalog.ts"
import { type GenFacts, rowValues } from "#test/support/oracle/gen/facts.ts"
import type { GenParam } from "#test/support/oracle/gen/query.ts"
import type { GenSchema } from "#test/support/oracle/gen/schema.ts"
import { aggregate } from "#test/support/oracle/reference/aggregate.ts"
import {
	CallRefused,
	type DeclaredModels,
	isNullResult,
	type ModelArg,
	modelledCall,
	type ModelResult,
	type ModelRow
} from "#test/support/oracle/reference/functions.ts"
import {
	asBigint,
	asBoolean,
	asDecimal,
	asRange,
	asString,
	coerce,
	coerceStated,
	compare,
	decidedKeys,
	Declined,
	type DeclineReason,
	distinctRows,
	equal,
	indexIdentity,
	literalOf,
	outcomeOf,
	type ReadingOutcome,
	type RangeEnds,
	ReferenceUnsupported,
	referenceUnsupported,
	type Row,
	sameMember,
	type Value,
	valueAt,
	valueIdentity
} from "#test/support/oracle/reference/values.ts"
import { onlyPairsOf } from "#test/support/reference-props/join-condition.ts"

/** A run of XML whitespace (XML 1.0, S: tab, LF, CR and space), at which a whitespace-separated list splits. */
const xmlSpaceRuns = regex("[\\t\\n\\r ]+", "u")

/** One image candidate of a `srcset` (srcsetOf): the stretches of the text before its url, of its url, and after it. */
interface SrcsetCandidate {
	readonly lead: string
	readonly url: string
	readonly descriptor: string
}

/** A `srcset` read (srcsetOf): its image candidates in order, and what follows the last. */
export interface SrcsetRead {
	readonly candidates: ReadonlyArray<SrcsetCandidate>
	readonly trail: string
}

/** HTML's ASCII whitespace (Infra): TAB, LF, FF, CR and SPACE. */
const isAsciiWhitespace = (c: string | undefined): boolean =>
	c === "\t" || c === "\n" || c === "\f" || c === "\r" || c === " "

/**
 * Where the descriptor tokenizer of "parse a srcset attribute" (§4.8.4.3.10) stops, run from `start`, past the ASCII
 * whitespace after a url: at a comma "in descriptor", which it consumes, or at the text's end, which ends each state.
 * Its states are the algorithm's: "in descriptor", where whitespace moves to "after descriptor" and "(" to "in parens";
 * "in parens", where ")" moves back to "in descriptor"; and "after descriptor", where a character of no whitespace is
 * reconsumed "in descriptor".
 */
const descriptorEndOf = (input: string, start: number): number => {
	let state: "in descriptor" | "in parens" | "after descriptor" = "in descriptor"
	let position = start
	while (position < input.length) {
		const c = input[position]
		switch (state) {
			case "in descriptor":
				if (c === ",") {
					return position
				}
				if (isAsciiWhitespace(c)) {
					state = "after descriptor"
				} else if (c === "(") {
					state = "in parens"
				}
				break
			case "in parens":
				if (c === ")") {
					state = "in descriptor"
				}
				break
			case "after descriptor":
				if (!isAsciiWhitespace(c)) {
					state = "in descriptor"
					continue
				}
				break
		}
		position += 1
	}
	return position
}

/**
 * A `srcset` read as the HTML Standard's "parse a srcset attribute" algorithm reads it (§4.8.4.3.10), transcribed step
 * by step, its position a code unit's, which is a code point's at every character the algorithm names, each ASCII:
 * the splitting loop collects ASCII whitespace and commas, where the text is done returns the candidates, collects a
 * run of no ASCII whitespace as the url and, where it ends with a comma, removes its trailing commas and adds the
 * candidate with no descriptors; otherwise the descriptor tokenizer skips whitespace and runs its states, "in
 * descriptor", "in parens" and "after descriptor", until a comma in descriptor, which it consumes, or the text's end
 * (descriptorEndOf).
 * Each candidate is kept as the stretches of the text the algorithm reads it from: its lead, what the splitting loop
 * collected before it, the trailing commas removed from the url before it among them; its url; and its descriptor,
 * every character the tokenizer read, but the comma that ended it, which the next splitting loop collects again as it
 * would have. What the last splitting loop collected is the trail.
 */
export const srcsetOf = (input: string): SrcsetRead => {
	const candidates: Array<SrcsetCandidate> = []
	let position = 0
	for (;;) {
		const leadStart = position
		while (isAsciiWhitespace(input[position]) || input[position] === ",") {
			position += 1
		}
		if (position >= input.length) {
			return { candidates, trail: Str.slice(leadStart)(input) }
		}
		const urlStart = position
		while (position < input.length && !isAsciiWhitespace(input[position])) {
			position += 1
		}
		const lead = Str.slice(leadStart, urlStart)(input)
		const run = Str.slice(urlStart, position)(input)
		if (Str.endsWith(",")(run)) {
			let urlEnd = position
			while (input[urlEnd - 1] === ",") {
				urlEnd -= 1
			}
			candidates.push({ lead, url: Str.slice(urlStart, urlEnd)(input), descriptor: "" })
			position = urlEnd
			continue
		}
		const descriptorStart = position
		while (isAsciiWhitespace(input[position])) {
			position += 1
		}
		const descriptorEnd = descriptorEndOf(input, position)
		candidates.push({
			lead,
			url: run,
			descriptor: Str.slice(descriptorStart, descriptorEnd)(input)
		})
		position = descriptorEnd
	}
}

/** A split's argument, by name: one its kind names (ir/rel.ts splitArguments). */
type SplitArgument = (typeof splitArguments)[TextSplit["kind"]][number]

/**
 * The maker of a split's rows, each of its kind's columns, the names `kind` holds (ir/rel.ts tokensHeading and the
 * rest), in `heading`'s order. A split's heading is its kind's, each of its columns once and no other (ir/rel.ts
 * TextSplit), so another heading is a defect of the DAG, thrown where the split makes no row as where it makes one.
 */
const splitShape = <K extends string>(
	heading: Heading,
	kind: Readonly<Record<K, K>>,
	id: NodeId
): ((values: { readonly [N in K]: Value }) => Row) => {
	const names = Rec.values(kind)
	const order = Arr.getSomes(
		Arr.map(heading, (c) => Arr.findFirst(names, (n: string) => n === c.name))
	)
	if (
		order.length !== heading.length ||
		heading.length !== names.length ||
		new Set(order).size !== names.length
	) {
		assert.fail(
			`${id}: a split of the heading ${Arr.join(
				Arr.map(heading, (c) => c.name),
				", "
			)}, not its kind's ${Arr.join(names, ", ")}`
		)
	}
	return (values) => Arr.map(order, (n) => values[n])
}

/**
 * A split's rows over its arguments `args`, its texts by the names its kind reads them by (ir/rel.ts splitArguments),
 * under its kind's heading in `heading`'s order (splitShape), by its own reading of each kind: a token split's by
 * XML's reading of a whitespace-separated list (XML Schema Part 2 §4.3.6 whiteSpace collapse, §3.3.10's lists), each
 * maximal run of no XML whitespace (S: tab, LF, CR, space) a token, at its place among them from 0, none of a text of
 * whitespace alone; a separator split's by JavaScript's own split at its separator, n occurrences n + 1 pieces, the
 * empty text one empty piece; a rest's, the text's code points past the prefix's where the text starts with it, none
 * where it does not; a decoded path's (decodedPathOf); a target within a base's, the oracle's own resolution where its
 * walk climbs nowhere (oracle/evaluate/uri.ts); and a split at the last separator's, the text before JavaScript's
 * lastIndexOf of the separator and the text after it, none where the text holds no separator; a srcset's candidates,
 * each at its place from 0, and its trail, by HTML's own algorithm (srcsetOf).
 */
const splitRows = (
	split: TextSplit,
	args: (name: SplitArgument) => string,
	heading: Heading,
	id: NodeId
): ReadonlyArray<Row> => {
	switch (split.kind) {
		case "tokens": {
			const row = splitShape(heading, tokensHeading, id)
			return Arr.map(
				Arr.filter(Str.split(args("text"), xmlSpaceRuns), (token) => token !== ""),
				(token, place) => row({ at: BigInt(place), token })
			)
		}
		case "pieces": {
			const row = splitShape(heading, piecesHeading, id)
			return Arr.map(Str.split(args("text"), split.separator), (piece, place) =>
				row({ at: BigInt(place), piece })
			)
		}
		case "rest": {
			const row = splitShape(heading, restHeading, id)
			const text = args("text")
			const prefix = args("prefix")
			return Str.startsWith(prefix)(text) ? [row({ rest: Str.slice(prefix.length)(text) })] : []
		}
		case "decodedPath": {
			const row = splitShape(heading, decodedPathHeading, id)
			return Option.match(decodedPathOf(args("text")), {
				onNone: () => [],
				onSome: (path) => [row({ path })]
			})
		}
		case "resolvedWithin": {
			const row = splitShape(heading, resolvedWithinHeading, id)
			const base = args("base")
			const reference = args("reference")
			return climbsOf(base, reference) === 0
				? [row({ target: resolvedReference(base, reference) })]
				: []
		}
		case "splitLast": {
			const row = splitShape(heading, splitLastHeading, id)
			const text = args("text")
			return Option.match(Str.lastIndexOf(split.separator)(text), {
				onNone: () => [],
				onSome: (last) => [
					row({
						before: Str.slice(0, last)(text),
						after: Str.slice(last + split.separator.length)(text)
					})
				]
			})
		}
		case "srcset": {
			const row = splitShape(heading, srcsetHeading, id)
			return Arr.map(srcsetOf(args("text")).candidates, (candidate, place) =>
				row({
					at: BigInt(place),
					lead: candidate.lead,
					url: candidate.url,
					descriptor: candidate.descriptor
				})
			)
		}
		case "srcsetTrail": {
			const row = splitShape(heading, srcsetTrailHeading, id)
			return [row({ trail: srcsetOf(args("text")).trail })]
		}
	}
}

/**
 * A value as the double precision an ordered-set aggregate interpolates it as: an integer or a numeric cast to float8.
 * PostgreSQL casts a numeric through its text (numeric_float8, float8in), which raises 22003 where the text's double
 * is out of float8's range, infinite or zero for a value that is not, so the reference refuses each.
 */
const doubleOf = (v: Value): number => {
	if (typeof v === "number") {
		return v
	}
	if (typeof v === "bigint") {
		return Number(v)
	}
	const n = asDecimal(v)
	const d = Number(n.text)
	if (n.parts.kind === "finite") {
		if (!Number.isFinite(d)) {
			referenceUnsupported("a numeric beyond float8's range, where PostgreSQL raises 22003")
		}
		if (d === 0 && n.parts.coefficient !== 0n) {
			referenceUnsupported(
				"a nonzero numeric nearer zero than float8's least, where PostgreSQL raises 22003"
			)
		}
	}
	return d
}

/**
 * How the reference reads a range operator (ir/expr.ts rangeOpCodes): an Allen atom's operator over two ranges, by what
 * it holds of their endpoints (Reference allen); the point membership `range @> point` r.pointIn lowers to, its
 * operands the range, then the point (checker.ts); or by the scalar evaluator.
 */
type RangeReading =
	| { readonly kind: "pair"; readonly holds: (a: RangeEnds, b: RangeEnds) => boolean }
	| { readonly kind: "point" }
	| { readonly kind: "scalar" }

/** An Allen atom's operator, holding of two ranges as `holds` does. */
const pairOf = (holds: (a: RangeEnds, b: RangeEnds) => boolean): RangeReading => ({
	kind: "pair",
	holds
})

/** A range operator the scalar evaluator evaluates, never an Allen atom's. */
const byScalar: RangeReading = { kind: "scalar" }

/**
 * Each range operator's reading, by PostgreSQL's operators over two non-empty half-open ranges: && overlaps, @>
 * contains, <@ is contained by, << strictly left, >> strictly right, &< does not extend right of, &> does not extend
 * left of, -|- adjacent, = equal, the one comparison an Allen atom lowers to; the other comparisons and the endpoint
 * functions are the scalar evaluator's.
 */
const rangeReadings: { readonly [C in RangeOpCode]: RangeReading } = {
	range_eq: pairOf((a, b) => a.start === b.start && a.end === b.end),
	range_ne: byScalar,
	range_lt: byScalar,
	range_le: byScalar,
	range_gt: byScalar,
	range_ge: byScalar,
	range_overlaps: pairOf((a, b) => a.start < b.end && b.start < a.end),
	range_contains: pairOf((a, b) => a.start <= b.start && b.end <= a.end),
	range_contained_by: pairOf((a, b) => b.start <= a.start && a.end <= b.end),
	range_before: pairOf((a, b) => a.end <= b.start),
	range_after: pairOf((a, b) => a.start >= b.end),
	range_overleft: pairOf((a, b) => a.end <= b.end),
	range_overright: pairOf((a, b) => a.start >= b.start),
	range_adjacent: pairOf((a, b) => a.end === b.start || b.end === a.start),
	range_contains_elem: { kind: "point" },
	"lower(anyrange)": byScalar,
	"upper(anyrange)": byScalar
}

/**
 * The two operands of a range operator the reference reads itself, left then right: each such operator takes two
 * (ir/expr.ts), so another count is a defect of the DAG.
 */
const twoOperands = (
	e: Extract<ScalarExpr, { readonly kind: "op" }>
): readonly [ScalarExpr, ScalarExpr] => {
	const [l, r, ...more] = e.args
	if (l === undefined || r === undefined || more.length > 0) {
		assert.fail(`${describeOp(e.op)} of ${e.args.length} operand(s), not two`)
	}
	return [l, r]
}

/**
 * An overload or cast in a declined term's identity: a catalog identity by its text, a range overload by code and
 * carrier.
 */
const opAtoms = (op: OpId): ReadonlyArray<Atom> =>
	typeof op === "string" ? [op] : [op.code, op.carrier]

/** An operation of a scalar expression: every kind but a leaf, whose identity in a declined term is its value. */
type OperationExpr = Exclude<
	ScalarExpr,
	{ readonly kind: "column" | "value" | "param" | "literal" }
>

/**
 * A variant's operation in a declined term's identity: its kind, then the arm it reads a field of or makes, and the
 * field it reads; two operations over one operand that a variant's type alone does not tell apart are two terms.
 */
const variantAtoms = (op: VariantOp): ReadonlyArray<Atom> => {
	switch (op.kind) {
		case "tag":
		case "digest":
			return [op.kind]
		case "field":
			return [op.kind, op.handle, op.field]
		case "make":
			return [op.kind, op.handle]
	}
}

/**
 * What an operation of a declined term applies, in its identity (Reference termOf): its overload or cast, the closed
 * relation and field it reads, the declared function it calls, or the variant operation it is (variantAtoms); a
 * conditional and a domain's cast apply nothing their kind and type do not name.
 */
const appliedAtoms = (expr: OperationExpr): ReadonlyArray<Atom> => {
	switch (expr.kind) {
		case "op":
			return opAtoms(expr.op)
		case "cast":
			return opAtoms(expr.cast)
		case "closedAt":
			return [expr.relation, expr.field]
		case "closedRow":
		case "closedHas":
			return [expr.relation]
		case "call":
			return [expr.function.name]
		case "variant":
			return variantAtoms(expr.op)
		case "domainCast":
		case "cond":
			return []
		case "cases":
			return expr.handles
	}
}

/**
 * A stated operand of a declined term, in its identity (Reference termOf): its type, which PostgreSQL's operations read
 * besides the value, then its value's identity (values.ts valueIdentity).
 */
const statedTerm = (v: ModelValue, type: ScalarType): ValueIdentity => [
	"stated",
	typeLabel(type),
	...valueIdentity(v, type)
]

/**
 * Membership of a text value in a regex refinement, or in a descriptor's pattern, by ECMAScript's own test of each of
 * its patterns (test/support/regex.ts ecmaMatches), which shares no code with the engine's automata: what a domain cast
 * into a refined text type checks, `VALUE ~ p` for each pattern p.
 */
export const patternMember = (regex: Pick<RegexRef, "patterns">, text: string): boolean =>
	Arr.every(regex.patterns, (p) => ecmaMatches(p.source, p.flags, text))

/**
 * The admitted patterns a lowering under test reads, its membership and its matches the reference's (patternMember)
 * and each pattern's parse and minimization, which inclusion and translation read, and the text analysis of each
 * language it computes, the engine's own (text/refinement.ts AnalyzedPatterns): one table per call, as one compile
 * holds one.
 */
export const referencePatterns = (): PatternAutomata => {
	const compiled = new AnalyzedPatterns()
	return {
		parse: compiled.parse,
		minimal: compiled.minimal,
		language: compiled.language,
		judgments: compiled.judgments,
		member: patternMember,
		matches: (source, text) => patternMember({ patterns: [{ source, flags: matchFlags }] }, text)
	}
}

/** A heading with its column positions by name, built with the rows a tuple reads through it (tupleOf). */
export interface Layout {
	readonly heading: Heading
	/** Each column's position by name: a heading names each column once (layoutOf). */
	readonly positions: ReadonlyMap<string, number>
}

/**
 * A heading's layout. A heading names each column once (oracle/dag-validate.ts states it of every node), so a heading
 * that names one twice is a defect of the DAG or of the evaluator, thrown here, where a read by name would pick one of
 * its positions.
 */
export const layoutOf = (heading: Heading): Layout => {
	const positions = new Map<string, number>()
	for (const [i, c] of heading.entries()) {
		if (positions.has(c.name)) {
			assert.fail(`a heading naming its column ${c.name} twice`)
		}
		positions.set(c.name, i)
	}
	return { heading, positions }
}

/** A relation: its heading's layout and its set of tuples, each a row of values in heading order (relationUnder). */
export interface RelationValue extends Layout {
	readonly rows: ReadonlyArray<Row>
}

/**
 * The relation of `rows` under `layout`, the one place a relation is made: each row as wide as the heading, a row of
 * another width a defect of the evaluator, thrown here once, so no reader of a relation's rows checks a width again.
 */
export const relationUnder = (layout: Layout, rows: ReadonlyArray<Row>): RelationValue => {
	for (const row of rows) {
		if (row.length !== layout.heading.length) {
			assert.fail(
				`a row of ${row.length} values under a heading of ${layout.heading.length} columns`
			)
		}
	}
	return { ...layout, rows }
}

/** A node's tuple, read by column name: a row of its heading, or a map from names to values. */
interface Tuple {
	get(name: string): Value | undefined
	has(name: string): boolean
}

/**
 * Where the reference evaluates an ApproximateNearest node: the node and its source's set under the outer tuples then in
 * scope, at every evaluation, a correlated source once per outer tuple. A source read on its own has no value where it
 * reads an outer tuple, so a test judging the candidates a search chose among (a tie at its cutoff) observes its
 * reference's and evaluates the root; every other caller ignores them.
 */
type NearestObserver = (node: NodeOf<"ApproximateNearest">, source: RelationValue) => void

/**
 * What a test observes of its reference's evaluation: every decline, by its reason (values.ts DeclineReason), so a
 * suite notes how often and why its reference gave up instead of judging, and every evaluation of an
 * ApproximateNearest node.
 */
export interface ReferenceObserver {
	readonly decline: (reason: DeclineReason) => void
	readonly nearest: NearestObserver
}

/** The observer of a reference no test observes. */
export const unobserved: ReferenceObserver = {
	decline: () => {},
	nearest: () => {}
}

/**
 * The bindings an expression or a correlated source sees: one tuple per node in scope. A map from node to tuple is
 * one.
 */
export interface Bindings {
	get(id: NodeId): Tuple | undefined
}

/** The outer tuples of a closed node's evaluation: none. */
export const noBindings: Bindings = new Map<NodeId, Tuple>()

/** How many fixed-point iterations a recursion may take before the reference gives up. */
export const maxIterations = 10_000

/**
 * How many region rows a scaled reference completes, in all, before it gives up (ScaledReference): copies of the facts
 * raise a region of k occurrences by the k-th power of their count, past what the host holds in memory.
 */
const scaledRegionRows = 500_000

class RowTuple implements Tuple {
	readonly #positions: ReadonlyMap<string, number>
	readonly #row: Row

	constructor(byName: ReadonlyMap<string, number>, row: Row) {
		this.#positions = byName
		this.#row = row
	}

	get(name: string): Value | undefined {
		const i = this.#positions.get(name)
		return i === undefined ? undefined : this.#row[i]
	}

	has(name: string): boolean {
		return this.#positions.has(name)
	}
}

/** The tuple of a row of a relation (relationUnder), or of a row built under the layout's heading, read by name. */
export const tupleOf = (layout: Layout, row: Row): Tuple => new RowTuple(layout.positions, row)

/** A scope extended by tuples, a later one shadowing an earlier one and every one shadowing the outer scope. */
class Extended implements Bindings {
	readonly #outer: Bindings
	readonly #entries: ReadonlyArray<readonly [NodeId, Tuple]>

	constructor(outer: Bindings, entries: ReadonlyArray<readonly [NodeId, Tuple]>) {
		this.#outer = outer
		this.#entries = entries
	}

	get(id: NodeId): Tuple | undefined {
		for (let i = this.#entries.length - 1; i >= 0; i--) {
			const entry = this.#entries[i]
			if (entry?.[0] === id) {
				return entry[1]
			}
		}
		return this.#outer.get(id)
	}
}

const bind = (scope: Bindings, entries: ReadonlyArray<readonly [NodeId, Tuple]>): Bindings =>
	new Extended(scope, entries)

/**
 * The position of the column `name` of a layout's heading, read `at` a node: one its DAG names, so a heading that lacks
 * it is a defect of the DAG or of the evaluator, thrown, never a refusal of the case.
 */
export const columnIndex = (layout: Layout, name: string, at: string): number =>
	defined(layout.positions.get(name), `${at}: a column ${name} of its heading`)

/** The column `name` of a layout's heading, read `at` a node (columnIndex). */
export const columnNamed = (layout: Layout, name: string, at: string): Heading[number] =>
	defined(layout.heading[columnIndex(layout, name, at)], `${at}: the column ${name}`)

/** Rows of `from` rearranged into the column order of `to`, by name, each column found once, rows or none. */
const projectAll = (
	from: Layout,
	to: Heading,
	rows: ReadonlyArray<Row>,
	at: string
): ReadonlyArray<Row> => {
	const index = Arr.map(to, (c) => columnIndex(from, c.name, at))
	return Arr.map(rows, (row) => Arr.map(index, (i) => valueAt(row, i)))
}

/** An item, its row and the row's key where the reference decides it (keyedRows). */
interface Keyed<A> {
	readonly key: Interned
	readonly row: Row
	readonly item: A
}

/**
 * Each of `items` with its row, `rowOf` it, and the row's key on `heading` where the reference decides it, read `at` a
 * node (values.ts decidedKeys): every row keyed at once, since whether declined terms alone tell two rows apart is a
 * question of them all.
 */
const keyedRows = <A>(
	items: ReadonlyArray<A>,
	rowOf: (item: A) => Row,
	heading: Heading,
	at: string,
	identities: Identities
): ReadonlyArray<Keyed<A>> => {
	const rows = Arr.map(items, rowOf)
	return Arr.map(
		Arr.zip(decidedKeys(rows, heading, at, identities), Arr.zip(rows, items)),
		([key, [row, item]]) => ({ key, row, item })
	)
}

/** The items of one key (groupedRows): the key's row, its first item's, and every item of it, in their order. */
interface Grouped<A> {
	readonly key: Row
	readonly members: Arr.NonEmptyReadonlyArray<A>
}

/** `items` by their rows' keys (keyedRows), each key once in the order it first stands. */
const groupedRows = <A>(
	items: ReadonlyArray<A>,
	rowOf: (item: A) => Row,
	heading: Heading,
	at: string,
	identities: Identities
): ReadonlyArray<Grouped<A>> => {
	const groups = new Map<Interned, { readonly key: Row; readonly members: Arr.NonEmptyArray<A> }>()
	for (const { key, row, item } of keyedRows(items, rowOf, heading, at, identities)) {
		const group = groups.get(key)
		if (group === undefined) {
			groups.set(key, { key: row, members: [item] })
		} else {
			group.members.push(item)
		}
	}
	return [...groups.values()]
}

/**
 * A candidate index over a set of rows: the rows by the identity of one value, in their order; none when some value
 * has no identity that agrees with native equality, so only the nested loop decides.
 */
type RowIndex = Option.Option<ReadonlyMap<Interned, ReadonlyArray<Row>>>

/**
 * The identity of the values `value` reads at `columns`, each at its column's type, in column order: none at the first
 * that has no identity agreeing with native equality (values.ts indexIdentity), so only comparison decides, and the
 * values after it are never read. The one key an index, its probe and an existence test's keys are built by.
 */
const keyOf = <C extends { readonly type: ScalarType }>(
	columns: ReadonlyArray<C>,
	value: (column: C) => Value
): Option.Option<ValueIdentity> => {
	const key: Array<Atom> = []
	for (const c of columns) {
		const identity = indexIdentity(value(c), c.type)
		if (identity === undefined) {
			return Option.none()
		}
		appendAll(key, identity)
	}
	return Option.some(key)
}

/** An occurrence's probe: the binding whose value an index of its source's rows looks up. */
interface Probe {
	readonly var: VarDecl
	readonly index: number
	readonly type: ScalarType
}

const indexRows = (rows: ReadonlyArray<Row>, probe: Probe, identities: Identities): RowIndex => {
	const index = new Map<Interned, Array<Row>>()
	for (const row of rows) {
		const key = keyOf([probe], (p) => valueAt(row, p.index))
		if (Option.isNone(key)) {
			return Option.none()
		}
		const token = identities.of(key.value)
		const bucket = index.get(token)
		if (bucket === undefined) {
			index.set(token, [row])
		} else {
			bucket.push(row)
		}
	}
	return Option.some(index)
}

/** The rows of `rows` an index admits for `value`: the bucket of its identity, or every row when it has none. */
const candidates = (
	rows: ReadonlyArray<Row>,
	index: RowIndex,
	probe: Probe,
	value: Value,
	identities: Identities
): ReadonlyArray<Row> =>
	Option.match(index, {
		onNone: () => rows,
		onSome: (byKey) =>
			Option.match(
				keyOf([probe], () => value),
				{
					onNone: () => rows,
					onSome: (key) => {
						const token = identities.find(key)
						return token === undefined ? [] : (byKey.get(token) ?? [])
					}
				}
			)
	})

/**
 * What a region occurrence binds and checks, by column position in its source's heading, which holds every column the
 * occurrence reads (oracle/dag-validate.ts states it of every occurrence): an occurrence reading a column its source
 * lacks is a defect of the DAG or of the evaluator, thrown where the plan is made (occurrencePlan).
 */
export interface OccurrencePlan {
	readonly source: RelNode
	readonly bindings: ReadonlyArray<{
		readonly var: VarDecl
		readonly column: string
		readonly index: number
		readonly type: ScalarType
	}>
	readonly constants: ReadonlyArray<{
		readonly index: number
		readonly type: ScalarType
		readonly expr: ScalarExpr
	}>
	/**
	 * The binding whose value an index looks up: the first that compares with a variable the region holds before the
	 * occurrence is read, a correlated one or one an earlier occurrence bound, when every binding before it binds a
	 * variable first; a row it rejects is rejected before anything else.
	 */
	readonly probe: Option.Option<Probe>
}

/** An equality between two of a match region's variables. */
type Equality = NodeOf<"MatchRegion">["equalities"][number]

/**
 * One pass over the pending equalities in order, each giving an unbound variable its partner's value or comparing two
 * bound ones: those still pending, or none when two bound values differ.
 */
const equatePass = (
	values: Map<VarDecl, Value>,
	pending: ReadonlyArray<Equality>
): Option.Option<ReadonlyArray<Equality>> => {
	const left: Array<Equality> = []
	for (const e of pending) {
		const a = values.get(e.a)
		const b = values.get(e.b)
		if (a !== undefined && b !== undefined && !equal(a, b, e.a.type)) {
			return Option.none()
		}
		if (a !== undefined && b !== undefined) {
			continue
		}
		if (a !== undefined) {
			values.set(e.b, a)
		} else if (b !== undefined) {
			values.set(e.a, b)
		} else {
			left.push(e)
		}
	}
	return Option.some(left)
}

/**
 * The region's variable values extended by what an occurrence's `bindings` bind, each read by `read`: a variable bound
 * again keeps its earlier value, which is the new one in its one form; none when one disagrees with it.
 */
const extended = <B extends { readonly var: VarDecl; readonly column: string }>(
	values: ReadonlyMap<VarDecl, Value>,
	bindings: ReadonlyArray<B>,
	read: (b: B) => { readonly value: Value; readonly type: ScalarType }
): Option.Option<ReadonlyMap<VarDecl, Value>> => {
	const next = new Map(values)
	for (const b of bindings) {
		const { value, type } = read(b)
		const prior = next.get(b.var)
		if (prior === undefined) {
			next.set(b.var, value)
			continue
		}
		if (!equal(prior, value, type)) {
			return Option.none()
		}
	}
	return Option.some(next)
}

/**
 * An occurrence's plan over `bound`, the variables the region holds before it is read: each column it reads by its
 * position in its source's heading, a column the heading lacks a defect (columnIndex).
 */
const occurrencePlan = (o: Occurrence, bound: ReadonlySet<VarDecl>): OccurrencePlan => {
	const layout = layoutOf(o.source.heading)
	const bindings = Arr.map(o.bindings, (b) => ({
		var: b.var,
		column: b.column,
		index: columnIndex(layout, b.column, o.source.id),
		type: b.var.type
	}))
	const constants = Arr.map(o.constants, (c) => ({
		index: columnIndex(layout, c.column, o.source.id),
		type: columnNamed(layout, c.column, o.source.id).type,
		expr: c.expr
	}))
	return { source: o.source, bindings, constants, probe: probeOf(bindings, bound) }
}

/**
 * The binding an index looks up: the first that compares with a variable of `bound`, which the region holds before the
 * occurrence is read, when every binding before it binds a variable first.
 */
const probeOf = (
	bindings: OccurrencePlan["bindings"],
	bound: ReadonlySet<VarDecl>
): OccurrencePlan["probe"] => {
	const fresh = new Set<VarDecl>()
	for (const b of bindings) {
		if (bound.has(b.var)) {
			return Option.some({ var: b.var, index: b.index, type: b.type })
		}
		if (fresh.has(b.var)) {
			return Option.none()
		}
		fresh.add(b.var)
	}
	return Option.none()
}

/**
 * The inputs a reference needs: the schema the Base nodes name, the stored facts and the parameter values, the models
 * of the declared functions its calls call (functions.ts), and what its test observes of the evaluation.
 */
export interface ReferenceInput {
	readonly schema: GenSchema
	readonly facts: GenFacts
	readonly params: Readonly<Record<string, GenParam>>
	readonly functions: DeclaredModels
	readonly observer: ReferenceObserver
}

/**
 * Every row of `rows`, under `layout`, in the order of `keys`, then of each remaining heading column ascending, which
 * breaks ties between rows the keys rank alike: a completed order (ir/rel.ts CompletedOrder) leaves none for them, an
 * order of keys alone, as an ApproximateNearest's score, may. A caller takes a prefix of what it returns.
 */
export const sortRows = (
	layout: Layout,
	rows: ReadonlyArray<Row>,
	keys: ReadonlyArray<OrderKey>
): ReadonlyArray<Row> => {
	const named = new Set(Arr.map(keys, (k) => k.column))
	const ranked = [
		...Arr.map(keys, (k) => {
			const index = columnIndex(layout, k.column, "an order")
			return {
				index,
				desc: k.dir === "desc",
				type: defined(layout.heading[index], `the order column ${k.column}`).type
			}
		}),
		...Arr.flatMap(layout.heading, (c, index) =>
			named.has(c.name) ? [] : [{ index, desc: false, type: c.type }]
		)
	]
	return Arr.sort(rows, (a: Row, b: Row) => {
		for (const k of ranked) {
			const c = compare(valueAt(a, k.index), valueAt(b, k.index), k.type)
			if (c !== 0) {
				return k.desc ? (c < 0 ? 1 : -1) : c
			}
		}
		return 0
	})
}

/**
 * An existence test's column pairs by position, where its condition is column pairs alone (the reference's own reading,
 * reference-props/join-condition.ts onlyPairsOf, never the logical analysis a lowering reads); the type is the left
 * column's, which the test compares at. Each side's heading holds its columns of the pairs (oracle/dag-validate.ts
 * states it of every node), so a pair naming a column its side lacks is a defect, thrown where the plan is made.
 */
export interface ExistencePlan {
	readonly pairs: ReadonlyArray<{
		readonly left: number
		readonly right: number
		readonly type: ScalarType
	}>
}

const planExistence = (
	node: ExistenceTest,
	left: Layout,
	right: Layout
): Option.Option<ExistencePlan> =>
	Option.map(
		Option.fromUndefinedOr(onlyPairsOf(node.on, node.left.id, node.right.id)),
		(columns): ExistencePlan => ({
			pairs: Arr.map(columns, (p) => ({
				left: columnIndex(left, p.left, node.id),
				right: columnIndex(right, p.right, node.id),
				type: columnNamed(left, p.left, node.id).type
			}))
		})
	)

/** The identities of a right side's rows on an existence test's columns, interned, or none when one has none. */
const existenceKeys = (
	rows: ReadonlyArray<Row>,
	plan: ExistencePlan,
	identities: Identities
): Option.Option<ReadonlySet<Interned>> => {
	const keys = new Set<Interned>()
	for (const row of rows) {
		const key = keyOf(plan.pairs, (p) => valueAt(row, p.right))
		if (Option.isNone(key)) {
			return Option.none()
		}
		keys.add(identities.of(key.value))
	}
	return Option.some(keys)
}

/** The nodes of a subtree through data inputs, `root` included, each once however many of its readers read it. */
const reachOf = (root: RelNode): ReadonlySet<RelNode> => {
	const seen = new Set<RelNode>([root])
	const queue = [root]
	for (const queued of queue) {
		for (const input of inputsOf(queued)) {
			if (!seen.has(input)) {
				seen.add(input)
				queue.push(input)
			}
		}
	}
	return seen
}

/** A column of an outer tuple a node reads, at the type its expression reads it. */
export interface OuterRead {
	readonly column: ColumnRef
	readonly type: ScalarType
}

/**
 * The columns of nodes outside a subtree, `reach` (reachOf), that its expressions read, each once in the order first
 * read: what it reads of the outer tuples.
 */
const outerReadsIn = (reach: ReadonlySet<RelNode>): ReadonlyArray<OuterRead> => {
	const labels = new Set(Arr.map([...reach], (n) => n.id))
	const free = new Map<string, OuterRead>()
	for (const expr of exprClosure(Arr.flatMap([...reach], (n) => exprsOf(n)))) {
		if (expr.kind === "column" && !labels.has(expr.column.node)) {
			const at = `${expr.column.node}\u0000${expr.column.name}`
			if (!free.has(at)) {
				free.set(at, { column: expr.column, type: expr.type })
			}
		}
	}
	return [...free.values()]
}

/** The columns of nodes outside `root`'s subtree that its expressions read, each once: what it reads of outer tuples. */
export const outerReadsOf = (root: RelNode): ReadonlyArray<OuterRead> => outerReadsIn(reachOf(root))

/**
 * The columns of nodes outside a subtree, `reach` (reachOf), that its expressions read: what it reads of the outer
 * tuples.
 */
const freeColumnsOf = (reach: ReadonlySet<RelNode>): ReadonlyArray<ColumnRef> =>
	Arr.map(outerReadsIn(reach), (r) => r.column)

/**
 * The labels of the nodes outside a subtree, `reach` (reachOf), that its expressions read: the outer tuples it is
 * correlated with.
 */
const freeRefsOf = (reach: ReadonlySet<RelNode>): ReadonlySet<NodeId> =>
	new Set(Arr.map(freeColumnsOf(reach), (c) => c.node))

/**
 * The order the reference reads a region's occurrences in. The region is order-free: a navigated read
 * (analysis/theory/navigate.ts navigateQuery) may hold an inlined import correlated with a variable of the region before
 * the step that binds it. So each occurrence is read after the occurrences that give what it reads, worked out from the
 * region alone, never from a lowering's placement: each variable of the region its source or its constants read, but
 * those the region holds from its start (correlatedStart) and, for its constants, those its own bindings give, and each
 * other occurrence's source either reads (regionLocals), which names one occurrence: a region reads no column of a
 * source two of its occurrences scan (oracle/dag-validate.ts), so bySource loses only sources no read names. The first
 * occurrence in the region's own order whose reads are given comes next, so a region its own order already reads keeps
 * it; occurrences that read one another round keep their own order, and their reads fail as they did.
 */
const readingOrder = (node: NodeOf<"MatchRegion">): ReadonlyArray<Occurrence> => {
	const bySource = new Map(Arr.map(node.occurrences, (o) => [o.source.id, o] as const))
	const given = new Set(Arr.map(node.correlated, (c) => c.var.name))
	const reads = Arr.map(node.occurrences, (o) => {
		const own = new Set(Arr.map(o.bindings, (b) => b.var.name))
		const vars = new Set<FieldName>()
		const after = new Set<Occurrence>()
		const read = (ref: ColumnRef, ownGiven: boolean): void => {
			const other = bySource.get(ref.node)
			if (ref.node === node.id && !given.has(ref.name) && !(ownGiven && own.has(ref.name))) {
				vars.add(ref.name)
			} else if (other !== undefined && other !== o) {
				after.add(other)
			}
		}
		for (const ref of freeColumnsOf(reachOf(o.source))) {
			read(ref, false)
		}
		for (const e of exprClosure(Arr.map(o.constants, (c) => c.expr))) {
			if (e.kind === "column") {
				read(e.column, true)
			}
		}
		return { o, vars, after }
	})
	const bound = new Set(given)
	const placed = new Set<Occurrence>()
	const order: Array<Occurrence> = []
	const ready = (r: (typeof reads)[number]): boolean =>
		Arr.every([...r.vars], (v) => bound.has(v)) && Arr.every([...r.after], (a) => placed.has(a))
	for (let pending = reads; Arr.isReadonlyArrayNonEmpty(pending);) {
		const [first] = pending
		const next = Option.getOrElse(Arr.findFirst(pending, ready), () => first)
		order.push(next.o)
		placed.add(next.o)
		for (const b of next.o.bindings) {
			bound.add(b.var.name)
		}
		pending = Arr.filter(pending, (r) => r !== next)
	}
	return order
}

/**
 * Whether a node's set depends on nothing but the case: no outer tuple and no recursion state it does not iterate
 * itself.
 */
const isClosed = (root: RelNode): boolean => {
	const reach = reachOf(root)
	const labels = new Set(Arr.map([...reach], (n) => n.id))
	return (
		freeRefsOf(reach).size === 0 &&
		Arr.every([...reach], (node) => node.kind !== "SelfRef" || labels.has(node.recursive))
	)
}

/**
 * The brute-force reference evaluator: the meaning of a checked query DAG over a case's facts, computed by
 * definition on the host with set semantics.
 *
 * It shares nothing with any lowering: no SQL, no names, no plan. Every node denotes the set of its heading's tuples,
 * each once by its values (values.ts distinctRows: a float's -0 and +0 two values), compared under native equality,
 * computed by nested loops over the facts, so it is slow and obviously right:
 *
 * - Base is the stored facts, Closed the declared ground facts, InputSet the parameter's facts, each once, two that
 *   differ in a zero's sign alone two rows (scalar/values/identity.ts);
 * - MatchRegion enumerates every combination of its occurrences' tuples, keeps those whose bindings agree, whose
 *   constants hold and whose equated variables are equal, and returns the set of complete variable bindings: unbound
 *   columns are existential witnesses and never contribute;
 * - Filter keeps the tuples whose predicate is true, ProjectSet evaluates the output tuple of each and collapses
 *   equal outputs, SemiJoin and AntiJoin keep the left tuples that have, or lack, a matching right tuple;
 * - Union, Intersect and Difference are the set operations on equal headings;
 * - Group folds each group's distinct complete bound tuples, not its rows, so equal bindings contribute once and
 *   distinct ones each contribute; an empty input creates no group, so an aggregate-only query over nothing is the
 *   empty relation, never a row of NULL or 0;
 * - Take is the first k tuples of the set under its completed total order;
 * - Recursive is the least fixed point of its step over its base, iterated until no new state appears;
 * - Window is each input tuple with its function's value over its partition in the window's order: an ordinal, the
 *   neighbouring tuple's value with the default past the edge, or a count, sum, mean or extreme over the tuple's frame
 *   (its ROWS frame, or the tuples up to its last peer, or the whole partition) and over the frame's tuples its filter
 *   holds of;
 * - OrderedSetAggregate is each group's percentile or mode over the group's values sorted as WITHIN GROUP orders;
 * - Context, Delta, Forbid and Produce are declined: a context's claims are no input of a query case, a delta lives
 *   only in a write's read-back, a law's violation query is judged by the law host model, and a range producer by the
 *   producers suite's range model; so are an aggregate over an empty frame and an ordered-set aggregate over no row,
 *   which are NULLs the reference has no value for;
 * - ApproximateNearest is what an exact search finds: the `take` source tuples of least score, ties broken by the
 *   other columns ascending, one of the candidate sets an approximate index may return. The tie-break is this
 *   evaluator's, not the domain's: an oracle that compares a lowering's candidates with these must declare an
 *   equivalence equal on the tuples strictly inside the cutoff and on the count drawn from the tuples tied at it, never
 *   compare them as one exact multiset; and at PostgreSQL, where an HNSW index scan is approximate, it must assert the
 *   plan holds no such scan or declare a recall equivalence. A claim about every candidate set (a key, a bound) may be
 *   checked on this one, which is one of them;
 * - Attach is its parent's set unchanged; its children are delivered per parent tuple (deliver.ts).
 *
 * Scalar expressions are oracle/evaluate/catalog.ts, the exact evaluator of the scalar catalogue, over the bindings
 * in scope: a node's input tuple, the outer tuples a correlated source reads, and the case's parameter values.
 *
 * Every closed node's set, one that reads no outer tuple and no recursion state it does not iterate itself, is settled
 * once as the reference is made (Reference.of, settle): in topological order, each from its inputs' settled sets, into
 * the table every evaluation of the node reads. What a closed node's evaluation throws, a refusal or a defect, is kept
 * in its place and thrown wherever the node is read, so a case meets exactly the refusals of the nodes its answer
 * reads; the observer sees every closed node's evaluation once, as the reference is made. A SelfRef denotes its
 * recursion's current state, which the Recursive makes a relation once per step: the state is already a set.
 *
 * The definitions above are what it computes; how is kept from being quadratic where that changes nothing: a tuple
 * reads its row through its heading's column positions instead of being copied into a map, a scope extends its outer
 * scope instead of copying it, and a region occurrence or an existence test over a stable set (a closed node's, or the
 * recursion state a SelfRef reads) looks its candidate rows up in a hash index on the native-equality identity of one
 * join value (values.ts indexIdentity), built from that set as the region or the test is evaluated. An index only skips the
 * rows the nested loop would reject at that value before anything else could happen to them: the rows it does visit it
 * visits in the same order through the same checks, so results, their order, every decline observed and every refusal
 * are the nested loop's. Wherever the identity is not known to agree with native equality for the values at hand, or a
 * node is shaped outside what the faster path checks, the nested loop runs as written.
 */
export class Reference {
	readonly dag: RelDag
	readonly input: ReferenceInput
	/** Whether each node of the DAG is closed, by node. */
	readonly #closed: ReadonlyMap<RelNode, boolean>
	/** Each region of the DAG's reading order (readingOrder), worked out once as the reference is made. */
	readonly #readingOrders: ReadonlyMap<NodeOf<"MatchRegion">, ReadonlyArray<Occurrence>>
	/** Each closed node's settled set, or what its evaluation threw, filled in topological order by settle. */
	readonly #settled = new Map<RelNode, Result.Result<RelationValue, unknown>>()
	/** The current state of each Recursive node being iterated, as the relation its SelfRef denotes. */
	readonly #state = new Map<NodeId, RelationValue>()
	/** The identities this evaluation keys rows and values by, interned once each (identity.ts). */
	readonly identities = new Identities()

	protected constructor(dag: RelDag, input: ReferenceInput) {
		this.dag = dag
		this.input = input
		const nodes = topoOrder(dag)
		this.#closed = new Map(Arr.map(nodes, (node) => [node, isClosed(node)] as const))
		this.#readingOrders = new Map(
			Arr.flatMap(nodes, (node) =>
				node.kind === "MatchRegion" ? [[node, readingOrder(node)] as const] : []
			)
		)
	}

	/** A region's reading order, worked out as the reference was made. */
	readingOrder(node: NodeOf<"MatchRegion">): ReadonlyArray<Occurrence> {
		return defined(this.#readingOrders.get(node), `${node.id}, a region of the reference's DAG`)
	}

	/** The reference of a case: its DAG's closed sets settled. */
	static of(dag: RelDag, input: ReferenceInput): Reference {
		return new Reference(dag, input).settle()
	}

	/** Settles every closed node's set, inputs first, so each reads its inputs' from the table. */
	protected settle(): this {
		for (const node of topoOrder(this.dag)) {
			if (this.closed(node)) {
				this.#settled.set(
					node,
					Result.try(() => this.relation(node, noBindings))
				)
			}
		}
		return this
	}

	/** The nodes of a subtree through data inputs, `root` included. */
	reach(root: RelNode): ReadonlySet<RelNode> {
		return reachOf(root)
	}

	/**
	 * Whether a node of the DAG has a set that depends on nothing but the case: no outer tuple and no recursion state it
	 * does not iterate itself. Such a set is settled once.
	 */
	closed(node: RelNode): boolean {
		return defined(this.#closed.get(node), `${node.id}, a node of the reference's DAG`)
	}

	/** A closed node's settled set, or none when its evaluation threw. */
	#settledSet(node: RelNode): Option.Option<RelationValue> {
		return Result.getSuccess(this.#settledOf(node))
	}

	#settledOf(node: RelNode): Result.Result<RelationValue, unknown> {
		return defined(this.#settled.get(node), `${node.id}, settled before the nodes that read it`)
	}

	/** The set a node denotes, with `scope` the outer tuples in scope. */
	eval(node: RelNode, scope: Bindings): RelationValue {
		if (node.kind === "SelfRef") {
			return this.state(node)
		}
		return this.closed(node) ? Result.getOrThrow(this.#settledOf(node)) : this.relation(node, scope)
	}

	/** The relation of a node computed from its rows under `scope`, the set of them where the node deduplicates. */
	relation(node: RelNode, scope: Bindings): RelationValue {
		const rows = this.rows(node, scope)
		return relationUnder(
			layoutOf(node.heading),
			this.deduplicates(node)
				? distinctRows(rows, node.heading, `${node.kind} ${node.id}`, this.identities)
				: rows
		)
	}

	/** Whether a node's relation is the set of its rows: for the reference, every node's is. */
	deduplicates(_node: RelNode): boolean {
		return true
	}

	/**
	 * The current state of a SelfRef's recursion, which its Recursive sets for its step: a SelfRef read outside it is
	 * a defect of the DAG (oracle/dag-validate.ts) or of the evaluator.
	 */
	state(node: NodeOf<"SelfRef">): RelationValue {
		return defined(this.#state.get(node.recursive), `${node.id} read outside its recursion`)
	}

	/** The rows of a stable source, whose set is one at every visit of its region: a closed node's, or a recursion state. */
	#stableRows(source: RelNode): Option.Option<ReadonlyArray<Row>> {
		if (source.kind === "SelfRef") {
			return Option.map(Option.fromUndefinedOr(this.#state.get(source.recursive)), (s) => s.rows)
		}
		return this.closed(source) ? Option.map(this.#settledSet(source), (s) => s.rows) : Option.none()
	}

	param(id: ParamId): GenParam {
		const p = Rec.has(this.input.params, id) ? this.input.params[id] : undefined
		if (p === undefined) {
			referenceUnsupported(`a value for the parameter ${id}`)
		}
		return p
	}

	/**
	 * The value of a scalar expression, read where `scope` is in scope. An Allen atom, a range operator over two
	 * ranges, and a boolean connective over one are evaluated here from the endpoints; everything else by the scalar
	 * evaluator.
	 */
	expr(e: ScalarExpr, scope: Bindings): Value {
		return Option.match(this.allen(e, scope), {
			onNone: () => this.computed(e, scope),
			onSome: (truth) => truth
		})
	}

	/**
	 * The truth of an Allen atom over two non-empty half-open ranges, or of a connective whose operands reach one, by
	 * PostgreSQL's range operators (rangeReadings); and of the point membership `range @> point` over the half-open
	 * range. None for anything else, a range operator the scalar evaluator reads among them.
	 *
	 * Left to right, stopping at the deciding operand, as the scalar evaluator folds AND and OR.
	 */
	allen(e: ScalarExpr, scope: Bindings): Option.Option<boolean> {
		if (e.kind !== "op") {
			return Option.none()
		}
		if (typeof e.op !== "string") {
			const reading = rangeReadings[e.op.code]
			switch (reading.kind) {
				case "point": {
					const [s, p] = twoOperands(e)
					const range = asRange(this.expr(s, scope))
					const point = asBigint(this.expr(p, scope))
					return Option.some(range.start <= point && point < range.end)
				}
				case "pair": {
					const [l, r] = twoOperands(e)
					const a = asRange(this.expr(l, scope))
					const b = asRange(this.expr(r, scope))
					return Option.some(reading.holds(a, b))
				}
				case "scalar":
					return Option.none()
			}
		}
		if (e.op === "not" && Arr.some(e.args, (a) => this.reachesAllen(a))) {
			const [only] = e.args
			return Option.some(!asBoolean(this.expr(only, scope)))
		}
		if ((e.op === "and" || e.op === "or") && Arr.some(e.args, (a) => this.reachesAllen(a))) {
			const decisive = e.op === "or"
			return Option.some(
				Arr.some(e.args, (a) => asBoolean(this.expr(a, scope)) === decisive) ? decisive : !decisive
			)
		}
		return Option.none()
	}

	/** Whether an expression is an Allen atom or a connective over one. */
	reachesAllen(e: ScalarExpr): boolean {
		if (e.kind !== "op") {
			return false
		}
		if (typeof e.op !== "string") {
			return rangeReadings[e.op.code].kind !== "scalar"
		}
		return (
			(e.op === "and" || e.op === "or" || e.op === "not") &&
			Arr.some(e.args, (a) => this.reachesAllen(a))
		)
	}

	/**
	 * The value of a term by the scalar evaluator, run once (reading): every value is in its one form, so the one run
	 * is the term's value. A term the oracle declines (oracle/evaluate/catalog.ts declinedOps), or one reading a
	 * declined term's value, is declined, its value PostgreSQL's for the term (termOf); the decline is observed by its
	 * reason. A term that meets an operation where its precondition fails is a defect, since every partial operation
	 * stands with its proof, and one the scalar evaluator does not evaluate is refused.
	 *
	 * A column read is the column's value as it is: a declined term's the same value.
	 */
	computed(expr: ScalarExpr, scope: Bindings): Value {
		if (expr.kind === "column") {
			const v = scope.get(expr.column.node)?.get(expr.column.name)
			if (v instanceof Declined) {
				return v
			}
		}
		const outcome = this.reading(expr, scope)
		switch (outcome.kind) {
			case "value":
				return coerceStated(outcome.value, expr.type)
			case "declined":
				this.input.observer.decline(outcome.reason)
				return new Declined(this.termOf(expr, scope), outcome.reason)
			case "undefined":
				throw new Error(
					`the reference met an operation where its precondition fails (${outcome.what}): a partial operation stands without its proof`
				)
			case "unsupported":
				referenceUnsupported(outcome.what)
		}
	}

	/**
	 * The outcome of a term by the scalar evaluator, run once over `scope` (values.ts outcomeOf), each parameter read as
	 * the case's scalar value.
	 */
	reading(expr: ScalarExpr, scope: Bindings): ReadingOutcome {
		const param = (pid: ParamId): Value | undefined => {
			const p = this.param(pid)
			return p.kind === "scalar" ? literalOf(p.value, p.type) : undefined
		}
		const column = (ref: ColumnRef) => scope.get(ref.node)?.get(ref.name)
		return outcomeOf((read) =>
			evaluate(expr, {
				kind: "row",
				column: (ref) => {
					const v = column(ref)
					return v === undefined ? undefined : read(v)
				},
				param: (pid) => {
					const v = param(pid)
					return v === undefined ? undefined : read(v)
				},
				regexMember: patternMember
			})
		)
	}

	/**
	 * A declined term's identity (values.ts Declined), the term as PostgreSQL computes it in `scope`: each operand the
	 * reference states a value for is that value, after its type (statedTerm); a column holding a declined term's value
	 * is that term; a conditional whose condition the reference states is the branch it takes; and every other operand,
	 * which declines, or which read alone meets an operation where its precondition fails or one the scalar evaluator
	 * does not evaluate (values.ts ReadingOutcome), is its kind, its type and what it applies (appliedAtoms), then its
	 * operands' count and each operand's identity.
	 * What remains is the declined operations over stated values, which PostgreSQL's value of the term is a function of.
	 * It names no label of the DAG, neither an expression's id nor a column's node, so one term over equal values is one
	 * identity wherever it stands: in one node or fused across two, read through a column, a parameter or a literal, and
	 * in a rewrite's original and its result alike.
	 */
	termOf(expr: ScalarExpr, scope: Bindings): ValueIdentity {
		if (expr.kind === "column") {
			const v = defined(
				scope.get(expr.column.node)?.get(expr.column.name),
				`the column ${expr.column.name} of ${expr.column.node}, which the DAG reads in scope`
			)
			return v instanceof Declined ? v.identity : statedTerm(v, expr.type)
		}
		const outcome = this.reading(expr, scope)
		if (outcome.kind === "value") {
			return statedTerm(coerceStated(outcome.value, expr.type), expr.type)
		}
		if (expr.kind === "value" || expr.kind === "param" || expr.kind === "literal") {
			referenceUnsupported(`a ${expr.kind} with no value, read by a declined term`)
		}
		if (expr.kind === "cond") {
			const [condition, whenTrue, whenFalse] = expr.args
			const taken = this.reading(condition, scope)
			if (taken.kind === "value") {
				return this.termOf(taken.value === true ? whenTrue : whenFalse, scope)
			}
		}
		const operands: ReadonlyArray<ScalarExpr> = expr.args
		return [
			expr.kind,
			typeLabel(expr.type),
			...appliedAtoms(expr),
			operands.length,
			...Arr.flatMap(operands, (operand) => this.termOf(operand, scope))
		]
	}

	/**
	 * The truth of a predicate, a boolean (values.ts asBoolean): a predicate over an unstated value has none the
	 * reference states, and one of another carrier is a defect.
	 */
	truth(e: ScalarExpr, scope: Bindings): boolean {
		return asBoolean(this.expr(e, scope))
	}

	/**
	 * A call's rows: a split's (`split`); a series' (`series`), each integer from its low end to its high end, none where
	 * the low end lies above the high end, as generate_series yields them; a declared function's by its model (ReferenceInput functions), its rows
	 * (`declared`) or the rows of a field of its one row (`field`), each a set of rows in the call's heading order, the
	 * call refused (CallRefused) where the result holds NULL where the call reads it, as the lowering refuses it: a
	 * row holding NULL; for a field, a row holding NULL at any of its fields, or a NULL row, before the field is read.
	 */
	call(node: NodeOf<"Call">, scope: Bindings): ReadonlyArray<Row> {
		const called = node.function
		switch (called.kind) {
			case "declared": {
				const result = this.#modelled(node, called.name, scope)
				if (result.kind !== "rows" || result.rows === null) {
					throw new Error(`the model of ${called.name} returns rows, a set, never NULL`)
				}
				return this.#calledRows(node, called.name, result.rows, "a row holding NULL")
			}
			case "field": {
				const result = this.#modelled(node, called.name, scope)
				if (result.kind !== "row") {
					throw new Error(`the model of ${called.name} returns one row`)
				}
				const row = result.row
				if (row === null || Arr.some([...row.values()], isNullResult)) {
					throw new CallRefused({ function: called.name, held: "a row holding NULL" })
				}
				const field = row.get(called.field)
				if (field?.kind !== "rows" || field.rows === null) {
					throw new Error(`the model of ${called.name} returns rows at field ${called.field}`)
				}
				return this.#calledRows(
					node,
					called.name,
					field.rows,
					`a row holding NULL in field ${called.field}`
				)
			}
			case "split": {
				/**
				 * Each argument the split's kind names, evaluated in the order a call passes them: a text a call passes
				 * by value (ir/rel.ts splitArguments), so a missing one, or one of rows, is a defect of the DAG.
				 */
				const names: ReadonlyArray<SplitArgument> = splitArguments[called.split.kind]
				const texts = new Map(
					Arr.map(names, (name): readonly [SplitArgument, string] => {
						const a = defined(
							Option.getOrUndefined(Arr.findFirst(node.args, (x) => x.name === name)),
							`${node.id}: a split's argument ${name}`
						)
						if (a.kind !== "value") {
							assert.fail(`${node.id}: a split's argument ${name} of rows, not a text`)
						}
						return [name, asString(this.expr(a.expr, scope))]
					})
				)
				return splitRows(
					called.split,
					(name) =>
						defined(texts.get(name), `${node.id}: an argument ${name} its split's kind names`),
					node.heading,
					node.id
				)
			}
			case "series": {
				/** A series end, an integer a call passes by value (ir/rel.ts seriesArguments); a missing one is a defect. */
				const end = (name: string): bigint => {
					const a = defined(
						Option.getOrUndefined(Arr.findFirst(node.args, (x) => x.name === name)),
						`${node.id}: a series' argument ${name}`
					)
					if (a.kind !== "value") {
						return assert.fail(`${node.id}: a series' argument ${name} of rows, not an integer`)
					}
					return asBigint(this.expr(a.expr, scope))
				}
				const low = end(seriesArguments.low)
				const high = end(seriesArguments.high)
				return Array.from({ length: low > high ? 0 : Number(high - low + 1n) }, (_, i): Row => [
					low + BigInt(i)
				])
			}
			case "arm":
				referenceUnsupported("a variant's arm, which the reference draws none of")
		}
	}

	/** A declared function's result at a call's arguments, by its model: each value's, and each rows argument's set. */
	#modelled(node: NodeOf<"Call">, name: string, scope: Bindings): ModelResult {
		const model = this.input.functions.get(name)
		if (model === undefined) {
			referenceUnsupported(
				`the call of declared function ${name}, of no model, which PostgreSQL alone evaluates`
			)
		}
		const args = new Map<string, ModelArg>()
		for (const a of node.args) {
			if (a.kind === "value") {
				args.set(a.name, { kind: "value", value: this.expr(a.expr, scope) })
			} else {
				const rows = this.eval(a.rows, scope)
				const columns = Arr.map(a.columns, (c) => ({
					name: c.name,
					at: columnIndex(rows, c.name, "a call's rows argument")
				}))
				args.set(a.name, {
					kind: "rows",
					rows: Arr.map(
						rows.rows,
						(row) => new Map(Arr.map(columns, (c) => [c.name, valueAt(row, c.at)]))
					)
				})
			}
		}
		return modelledCall(model, node.function.kind === "declared" ? "rows" : "row", args)
	}

	/**
	 * A call's rows in its heading's order, each value its column's (coerce), refused where a row is NULL or holds NULL
	 * at a column of the heading, as the lowering's `num_nonnulls` refuses it.
	 */
	#calledRows(
		node: NodeOf<"Call">,
		name: string,
		rows: ReadonlyArray<ModelRow | null>,
		held: string
	): ReadonlyArray<Row> {
		return Arr.map(rows, (row) =>
			Arr.map(node.heading, (c) => {
				if (row === null) {
					throw new CallRefused({ function: name, held })
				}
				const cell = defined(row.get(c.name), `the model of ${name}'s row at ${c.name}`)
				if (cell.kind !== "value") {
					return assert.fail(`the model of ${name} returns rows at ${c.name}, not a value`)
				}
				if (cell.value === null) {
					throw new CallRefused({ function: name, held })
				}
				return coerce(cell.value, c.type)
			})
		)
	}

	/** An intersection's row is one of a left and a right row; a difference keeps only left rows. */
	rows(node: RelNode, scope: Bindings): ReadonlyArray<Row> {
		switch (node.kind) {
			case "Base":
				return this.base(node)
			case "Closed":
				return Arr.map(node.rows, (row) =>
					Arr.map(row, (v, i) =>
						literalOf(v, defined(node.heading[i], `${node.id}: a heading column ${i}`).type)
					)
				)
			case "InputSet": {
				const input = node.input
				if (input.kind === "member") {
					referenceUnsupported(`${input.slot}, a write's member slot`)
				}
				if (input.kind === "row") {
					referenceUnsupported("a write filter's membership row")
				}
				const p = this.param(input.param)
				if (p.kind !== "relation") {
					referenceUnsupported(`${input.param} as a relation`)
				}
				const from = layoutOf(p.heading)
				const index = Arr.map(node.heading, (c) => ({
					at: columnIndex(from, c.name, node.id),
					column: c
				}))
				return Arr.map(p.rows, (row) =>
					Arr.map(index, ({ at, column }) =>
						literalOf(
							defined(row[at], `${node.id}: ${input.param}'s value of ${column.name}`),
							column.type
						)
					)
				)
			}
			case "MatchRegion":
				return this.match(node, scope)
			case "Filter": {
				const input = this.eval(node.input, scope)
				return Arr.filter(input.rows, (row) =>
					this.truth(node.pred, bind(scope, [[node.input.id, tupleOf(input, row)]]))
				)
			}
			case "ProjectSet": {
				const input = this.eval(node.input, scope)
				const outs = Arr.map(node.heading, (c) => ({
					expr: defined(
						Option.getOrUndefined(Arr.findFirst(node.out, (o) => o.name === c.name)),
						`${node.id}: a projection named ${c.name}`
					).expr,
					type: c.type
				}))
				return Arr.map(input.rows, (row) => {
					const inner = bind(scope, [[node.input.id, tupleOf(input, row)]])
					return Arr.map(outs, ({ expr, type }) => coerce(this.expr(expr, inner), type))
				})
			}
			case "SemiJoin":
			case "AntiJoin":
			case "MarkJoin":
				return this.existence(node, scope)
			case "Union":
				return Arr.flatMap(node.groups, (g) =>
					Arr.flatMap(g.arms, (arm) => {
						const r = this.eval(arm, scope)
						return projectAll(r, node.heading, r.rows, node.id)
					})
				)
			case "Intersect":
			case "Difference": {
				const left = this.eval(node.left, scope)
				const right = this.eval(node.right, scope)
				const sides = keyedRows(
					[
						...Arr.map(left.rows, (row) => ({ row, left: true })),
						...Arr.map(projectAll(right, left.heading, right.rows, node.id), (row) => ({
							row,
							left: false
						}))
					],
					(side) => side.row,
					left.heading,
					`${node.kind} ${node.id}`,
					this.identities
				)
				const rights = new Set(Arr.flatMap(sides, ({ key, item }) => (item.left ? [] : [key])))
				const keep = node.kind === "Intersect"
				return Arr.flatMap(sides, ({ key, row, item }) =>
					item.left && rights.has(key) === keep ? [row] : []
				)
			}
			case "Take":
				return this.take(node, scope)
			case "Group":
				return this.group(node, scope)
			case "Recursive":
				return this.recursive(node, scope)
			case "SelfRef":
				return this.state(node).rows
			case "Attach": {
				const parent = this.eval(node.parent, scope)
				return projectAll(parent, node.heading, parent.rows, node.id)
			}
			case "Step":
			case "OrderedResult":
				return this.eval(node.input, scope).rows
			case "Call":
				return this.call(node, scope)
			case "ApproximateNearest": {
				const source = this.eval(node.source, scope)
				this.input.observer.nearest(node, source)
				return sortRows(source, source.rows, [{ column: node.score, dir: "asc" }]).slice(
					0,
					Number(this.bound(node.take))
				)
			}
			case "Window":
				return this.window(node, scope)
			case "OrderedSetAggregate":
				return this.orderedSetAggregate(node, scope)
			case "Context":
			case "Delta":
			case "Forbid":
			case "Produce":
				referenceUnsupported(`a ${node.kind} node`)
		}
	}

	/**
	 * Each input tuple and its window function's value over its partition in the window's order, as PostgreSQL computes
	 * it, at its out column's type: an ordinal or a neighbour over the whole partition; an aggregate over the row's frame,
	 * the ROWS frame the node states, or by default the rows up to the row's last peer where the window orders, the whole
	 * partition where it does not, and over the frame's rows the filter holds of. An aggregate other than count over a
	 * frame with no row is NULL, which the reference states no value for, so it declines.
	 */
	window(node: NodeOf<"Window">, scope: Bindings): ReadonlyArray<Row> {
		const input = this.eval(node.input, scope)
		const partition = Arr.map(node.partition, (c) => columnIndex(input, c, node.id))
		const keys = Arr.map(node.order.keys, (k) => ({
			index: columnIndex(input, k.column, node.id),
			desc: k.dir === "desc",
			type: columnNamed(input, k.column, node.id).type
		}))
		/** The window's order alone: tuples it does not tell apart are peers. */
		const ordered = (a: Row, b: Row): -1 | 0 | 1 => {
			for (const k of keys) {
				const c = compare(valueAt(a, k.index), valueAt(b, k.index), k.type)
				if (c !== 0) {
					return k.desc ? (c < 0 ? 1 : -1) : c
				}
			}
			return 0
		}
		const partitions = groupedRows(
			input.rows,
			(row) => Arr.map(partition, (i) => valueAt(row, i)),
			Arr.map(node.partition, (c) => columnNamed(input, c, node.id)),
			`a partition of ${node.id}`,
			this.identities
		)
		/** The type the window's value stands at: its out column's, as a group's aggregate stands at its column's. */
		const outType = columnNamed(layoutOf(node.heading), node.out, node.id).type
		const at = (e: ScalarExpr, row: Row): Value =>
			this.expr(e, bind(scope, [[node.input.id, tupleOf(input, row)]]))
		/** The value a function reads, its first argument: every function that reads one has it (dag-validate.ts). */
		const [first] = node.args
		const read = (): ScalarExpr => defined(first, `${node.id}: the value ${node.fn} reads`)
		const out: Array<Row> = []
		for (const { members } of partitions) {
			const rows = Arr.sort(members, ordered)
			/** The dense rank of each tuple: one more than the peer groups before it. */
			const dense: Array<bigint> = []
			for (const [i, row] of rows.entries()) {
				const prior = rows[i - 1]
				dense.push(
					prior === undefined ? 1n : (dense[i - 1] ?? 1n) + (ordered(prior, row) === 0 ? 0n : 1n)
				)
			}
			/** The index of the last peer of the row at `i`: the default frame's end where the window orders. */
			const lastPeer = (i: number): number => {
				let last = i
				for (
					let j = i + 1;
					j < rows.length &&
					ordered(defined(rows[j], `row ${j}`), defined(rows[i], `row ${i}`)) === 0;
					j++
				) {
					last = j
				}
				return last
			}
			/** A frame bound's row index for the row at `i`, before clamping to the partition. */
			const boundAt = (bound: FrameBound, i: number): number => {
				if (bound === "unboundedPreceding") {
					return 0
				}
				if (bound === "currentRow") {
					return i
				}
				return "preceding" in bound ? i - Number(bound.preceding) : i + Number(bound.following)
			}
			/** The rows of the frame of the row at `i` that the filter holds of. */
			const framed = (i: number): ReadonlyArray<Row> => {
				const [from, to] =
					node.frame !== undefined
						? [boundAt(node.frame.start, i), boundAt(node.frame.end, i)]
						: keys.length > 0
							? [0, lastPeer(i)]
							: [0, rows.length - 1]
				const frame = rows.slice(Math.max(0, from), Math.max(0, Math.min(rows.length - 1, to) + 1))
				const filter = node.filter
				return filter === undefined
					? frame
					: Arr.filter(frame, (r) =>
							this.truth(filter, bind(scope, [[node.input.id, tupleOf(input, r)]]))
						)
			}
			for (const [i, row] of rows.entries()) {
				const value = ((): Value => {
					switch (node.fn) {
						case "rowNumber":
							return BigInt(i + 1)
						case "rank":
							return BigInt(Arr.filter(rows, (peer) => ordered(peer, row) < 0).length + 1)
						case "denseRank":
							return dense[i] ?? 1n
						case "count":
							return BigInt(framed(i).length)
						case "min":
						case "max":
						case "sum":
						case "avg": {
							const arg = read()
							const values = Arr.map(framed(i), (r) => at(arg, r))
							if (!Arr.isReadonlyArrayNonEmpty(values)) {
								return referenceUnsupported(`a ${node.fn} over an empty frame of ${node.id}`)
							}
							return aggregate({ fn: node.fn, values, argType: arg.type })
						}
						case "lag":
						case "lead": {
							const [, offset, fallback] = node.args
							if (offset === undefined) {
								referenceUnsupported(`the offset ${node.fn} defaults to at ${node.id}`)
							}
							const k = at(offset, row)
							if (typeof k !== "bigint") {
								referenceUnsupported(`an integer offset of ${node.id}`)
							}
							const neighbour = rows[node.fn === "lag" ? i - Number(k) : i + Number(k)]
							if (neighbour !== undefined) {
								return at(read(), neighbour)
							}
							if (fallback === undefined) {
								referenceUnsupported(
									`the NULL ${node.fn} defaults to past its partition at ${node.id}`
								)
							}
							return at(fallback, row)
						}
					}
				})()
				out.push([...row, coerce(value, outType)])
			}
		}
		return out
	}

	/**
	 * An ordered-set aggregate per group of its keys, over the group's rows sorted by the one value WITHIN GROUP orders:
	 * percentile_disc(f) the value at the ceiling of f times the rows, the first for f = 0; percentile_cont(f) the double
	 * interpolated between the values at the floor and the ceiling of f times one less than the rows, as float8's lerp
	 * computes it; mode the most frequent value, the first of the first run of it in the order among equally frequent
	 * ones, as mode_final keeps a run's first value. A fraction outside 0 to 1 is PostgreSQL's error, and a group of no
	 * row is a NULL, which the reference states no value for: each declines. PostgreSQL's sort leaves values that compare
	 * equal in no stated order, so a value read alone at a position among equal values of two members, a float's -0 and
	 * +0, is either, which the reference refuses to judge (picked).
	 */
	orderedSetAggregate(node: NodeOf<"OrderedSetAggregate">, scope: Bindings): ReadonlyArray<Row> {
		const input = this.eval(node.input, scope)
		const [by, ...more] = node.order.keys
		if (by === undefined || more.length > 0) {
			referenceUnsupported(`an ordered-set aggregate ordered by other than one value ${node.id}`)
		}
		const at = columnIndex(input, by.column, node.id)
		const type = columnNamed(input, by.column, node.id).type
		const keyIndexes = Arr.map(node.keys, (k) => columnIndex(input, k, node.id))
		const groups = groupedRows(
			input.rows,
			(row) => Arr.map(keyIndexes, (i) => valueAt(row, i)),
			Arr.map(node.keys, (k) => columnNamed(input, k, node.id)),
			`a group of ${node.id}`,
			this.identities
		)
		if (groups.length === 0 && node.keys.length === 0) {
			referenceUnsupported(`an ordered-set aggregate over no row ${node.id}`)
		}
		const fraction = (e: ScalarExpr): number => {
			const f = this.expr(e, scope)
			if (typeof f !== "number" || !Num.between(f, { minimum: 0, maximum: 1 })) {
				referenceUnsupported(`a fraction outside 0 to 1 of ${node.id}`)
			}
			return f
		}
		const out: Array<Row> = []
		for (const { key, members } of groups) {
			const values = Arr.map(
				Arr.sort(members, (a: Row, b: Row): -1 | 0 | 1 => {
					const c = compare(valueAt(a, at), valueAt(b, at), type)
					return by.dir === "desc" ? (c < 0 ? 1 : c > 0 ? -1 : 0) : c
				}),
				(row) => valueAt(row, at)
			)
			/**
			 * The value at `i` of the sorted values, read alone: refused where an equal value of another member stands among
			 * them, since PostgreSQL's sort may place either at `i`.
			 */
			const picked = (i: number): Value => {
				const v = valueAt(values, i)
				if (Arr.some(values, (w) => equal(w, v, type) && !sameMember(w, v, type))) {
					referenceUnsupported(
						`a value of ${node.id} PostgreSQL's sort picks among equal values of two members`
					)
				}
				return v
			}
			const results = ((): ReadonlyArray<Value> => {
				switch (node.fn) {
					case "percentileDisc":
						return Arr.map(node.fractions, (e) => {
							const rownum = Math.ceil(fraction(e) * values.length)
							return picked(Math.max(rownum, 1) - 1)
						})
					case "percentileCont":
						return Arr.map(node.fractions, (e) => {
							const position = fraction(e) * (values.length - 1)
							const first = Math.floor(position)
							const second = Math.ceil(position)
							if (first === second) {
								return doubleOf(picked(first))
							}
							const lo = doubleOf(valueAt(values, first))
							const hi = doubleOf(valueAt(values, second))
							return lo + (position - first) * (hi - lo)
						})
					case "mode": {
						/** The start of the longest run so far, its length, and the start of the run at hand. */
						let mode = 0
						let modeRun = 0
						let start = 0
						for (const [i, v] of values.entries()) {
							if (i > 0 && !equal(valueAt(values, i - 1), v, type)) {
								start = i
							}
							if (i - start + 1 > modeRun) {
								mode = start
								modeRun = i - start + 1
							}
						}
						return [picked(mode)]
					}
				}
			})()
			out.push(
				Arr.map(node.heading, (c) => {
					const keyAt = node.keys.indexOf(c.name)
					if (keyAt >= 0) {
						return valueAt(key, keyAt)
					}
					const outAt = node.outs.indexOf(c.name)
					if (outAt < 0) {
						assert.fail(`${node.id}: a key or output named ${c.name}`)
					}
					return coerce(defined(results[outAt], `output ${outAt} of ${node.id}`), c.type)
				})
			)
		}
		return out
	}

	base(node: NodeOf<"Base">): ReadonlyArray<Row> {
		const relation = Arr.findFirst(this.input.schema.relations, (r) => r.name === node.relation)
		if (Option.isNone(relation)) {
			referenceUnsupported(`the relation ${node.relation}`)
		}
		const stored = layoutOf(relation.value.columns)
		const index = Arr.map(node.heading, (c) => ({
			at: columnIndex(stored, c.name, node.relation),
			column: c
		}))
		return Arr.map(this.input.facts[node.relation] ?? [], (fact) => {
			const values = rowValues(fact)
			return Arr.map(index, ({ at, column }) =>
				literalOf(
					defined(values[at], `${node.relation}: a fact's value of ${column.name}`),
					column.type
				)
			)
		})
	}

	/** Every agreeing combination of the occurrences' tuples, as the set of complete variable bindings. */
	match(node: NodeOf<"MatchRegion">, scope: Bindings): ReadonlyArray<Row> {
		return Option.match(this.regionPlans(node), {
			onNone: () => this.matchByDefinition(node, scope),
			onSome: (plans) => this.matchByPlan(node, scope, plans)
		})
	}

	/**
	 * The occurrence plans of a region in its reading order (readingOrder), each over the variables the region holds
	 * before it is read: those it holds from its start (correlatedStart) and those the occurrences before it bind. The
	 * reference plans every region; one that holds the plans to the nested loops of matchByDefinition plans none
	 * (test/unit/oracle-runner/reference-plans.fixtures.ts NestedLoops).
	 */
	regionPlans(node: NodeOf<"MatchRegion">): Option.Option<ReadonlyArray<OccurrencePlan>> {
		const bound = new Set(Arr.map(node.correlated, (c) => c.var))
		const plans: Array<OccurrencePlan> = []
		for (const o of this.readingOrder(node)) {
			plans.push(occurrencePlan(o, bound))
			for (const b of o.bindings) {
				bound.add(b.var)
			}
		}
		return Option.some(plans)
	}

	/**
	 * match by its occurrence plans: the nested loop of matchByDefinition, reading columns by position, building a scope
	 * only where something reads it, and visiting only the candidate rows of a stable source's index, built from the
	 * source's set before the loop.
	 */
	matchByPlan(
		node: NodeOf<"MatchRegion">,
		scope: Bindings,
		plans: ReadonlyArray<OccurrencePlan>
	): ReadonlyArray<Row> {
		const staged = Arr.map(plans, (plan) => ({
			plan,
			index: Option.flatMap(plan.probe, (probe) =>
				Option.flatMap(this.#stableRows(plan.source), (rows) =>
					indexRows(rows, probe, this.identities)
				)
			)
		}))
		const out: Array<Row> = []
		const regionTuple = (values: ReadonlyMap<VarDecl, Value>): Tuple => {
			const tuple = new Map<string, Value>()
			for (const [v, value] of values) {
				tuple.set(v.name, value)
			}
			return tuple
		}
		/** Whether `row` holds each constant the occurrence compares a column with, evaluated `at` the row. */
		const constantsHold = (plan: OccurrencePlan, row: Row, at: Bindings): boolean =>
			Arr.every(plan.constants, (c) => equal(valueAt(row, c.index), this.expr(c.expr, at), c.type))
		const step = (
			i: number,
			values: ReadonlyMap<VarDecl, Value>,
			sources: ReadonlyArray<readonly [NodeId, Tuple]>
		): void => {
			const inner = bind(scope, [...sources, [node.id, regionTuple(values)]])
			const stage = staged[i]
			if (stage === undefined) {
				appendAll(out, Option.toArray(this.finishMatch(node, values)))
				return
			}
			const { plan, index } = stage
			const source = this.eval(plan.source, inner)
			const rows = Option.match(plan.probe, {
				onNone: () => source.rows,
				onSome: (probe) =>
					candidates(
						source.rows,
						index,
						probe,
						defined(
							values.get(probe.var),
							`${node.id}: the value of ${probe.var.name} it probes by`
						),
						this.identities
					)
			})
			for (const row of rows) {
				const next = extended(values, plan.bindings, (b) => ({
					value: valueAt(row, b.index),
					type: b.type
				}))
				if (Option.isNone(next)) {
					continue
				}
				const placed = [...sources, [plan.source.id, tupleOf(source, row)] as const]
				const holds =
					plan.constants.length === 0 ||
					constantsHold(plan, row, bind(scope, [...placed, [node.id, regionTuple(next.value)]]))
				if (holds) {
					step(i + 1, next.value, placed)
				}
			}
		}
		step(0, this.correlatedStart(node, scope), [])
		return out
	}

	/** match as its definition reads: every combination of the occurrences' tuples, by nested loops in reading order. */
	matchByDefinition(node: NodeOf<"MatchRegion">, scope: Bindings): ReadonlyArray<Row> {
		const occurrences = this.readingOrder(node)
		const out: Array<Row> = []
		const regionTuple = (values: ReadonlyMap<VarDecl, Value>): Tuple => {
			const tuple = new Map<string, Value>()
			for (const [v, value] of values) {
				tuple.set(v.name, value)
			}
			return tuple
		}
		const step = (
			i: number,
			values: ReadonlyMap<VarDecl, Value>,
			sources: ReadonlyArray<readonly [NodeId, Tuple]>
		): void => {
			const inner = bind(scope, [...sources, [node.id, regionTuple(values)]])
			const o = occurrences[i]
			if (o === undefined) {
				appendAll(out, Option.toArray(this.finishMatch(node, values)))
				return
			}
			const source = this.eval(o.source, inner)
			for (const row of source.rows) {
				const tuple = tupleOf(source, row)
				const next = extended(values, o.bindings, (b) => ({
					value: defined(tuple.get(b.column), `${o.source.id}: a bound column ${b.column}`),
					type: b.var.type
				}))
				if (Option.isNone(next)) {
					continue
				}
				const placed = [...sources, [o.source.id, tuple] as const]
				const at = bind(scope, [...placed, [node.id, regionTuple(next.value)]])
				const holds = Arr.every(o.constants, (c) =>
					equal(
						defined(tuple.get(c.column), `${o.source.id}: a constant column ${c.column}`),
						this.expr(c.expr, at),
						columnNamed(source, c.column, o.source.id).type
					)
				)
				if (holds) {
					step(i + 1, next.value, placed)
				}
			}
		}
		step(0, this.correlatedStart(node, scope), [])
		return out
	}

	/**
	 * The values a region holds from its start: each correlated variable, fixed before any occurrence is read, as SQL
	 * holds an outer value through the whole of a correlated subquery, so an occurrence's source correlated with the
	 * region reads it and an occurrence that binds it is held to it (`extended`). Every producer of a region correlates
	 * its variables with outer values alone, never the region or its occurrences: the checker with an attachment's parent
	 * column or an importer's (check/checker.ts #defineRegion), the oracle's generator with an enclosing region's source
	 * (gen/query.ts boundRegion), so each is read in the scope around the region.
	 */
	correlatedStart(node: NodeOf<"MatchRegion">, scope: Bindings): ReadonlyMap<VarDecl, Value> {
		const start = new Map<VarDecl, Value>()
		for (const c of node.correlated) {
			start.set(c.var, this.expr(c.expr, scope))
		}
		return start
	}

	finishMatch(node: NodeOf<"MatchRegion">, bound: ReadonlyMap<VarDecl, Value>): Option.Option<Row> {
		const values = new Map(bound)
		/** An equality gives an unbound variable its partner's value and compares two bound ones. */
		let pending: ReadonlyArray<Equality> = node.equalities
		for (;;) {
			const left = equatePass(values, pending)
			if (Option.isNone(left)) {
				return Option.none()
			}
			if (left.value.length === pending.length) {
				break
			}
			pending = left.value
		}
		if (pending.length > 0) {
			assert.fail(`${node.id}: an equality of two variables no occurrence binds`)
		}
		return Option.some(
			Arr.map(node.heading, (c) =>
				Arr.findFirst(node.vars, (d) => d.name === c.name).pipe(
					Option.flatMap((v) => Option.fromUndefinedOr(values.get(v))),
					Option.getOrThrowWith(() =>
						assert.fail(`${node.id}: a value for the variable ${c.name}, which an occurrence binds`)
					)
				)
			)
		)
	}

	/**
	 * An existence test's rows: a semi-join's left rows some right row meets, an anti-join's those none meets, and a mark
	 * join's every left row, each under its heading, its mark whether one meets it.
	 */
	existence(node: ExistenceTest, scope: Bindings): ReadonlyArray<Row> {
		const left = this.eval(node.left, scope)
		const found = this.#found(node, left, scope)
		if (node.kind !== "MarkJoin") {
			const keep = node.kind === "SemiJoin"
			return Arr.filter(left.rows, (row) => found(row) === keep)
		}
		const columns = Arr.map(node.heading, (c) =>
			c.name === node.mark ? Option.none() : Option.some(columnIndex(left, c.name, node.id))
		)
		return Arr.map(left.rows, (row) => {
			const mark = found(row)
			return Arr.map(columns, (at) =>
				Option.match(at, {
					onNone: () => mark,
					onSome: (i) => defined(row[i], `${node.id}: a left row's value at ${i}`)
				})
			)
		})
	}

	/** Whether some right row of an existence test meets each left row of `left` under its condition. */
	#found(node: ExistenceTest, left: RelationValue, scope: Bindings): (row: Row) => boolean {
		const planned = this.existencePlan(node, left)
		if (Option.isSome(planned)) {
			const plan = planned.value
			const matches = this.closed(node.right)
				? Option.flatMap(this.#settledSet(node.right), (right) =>
						existenceKeys(right.rows, plan, this.identities)
					)
				: Option.none()
			return (row) => {
				const tuple = tupleOf(left, row)
				const rel = this.eval(node.right, bind(scope, [[node.left.id, tuple]]))
				const found = matches.pipe(
					Option.flatMap((keys) =>
						Option.map(
							keyOf(plan.pairs, (p) => valueAt(row, p.left)),
							(probe) => {
								const token = this.identities.find(probe)
								return token !== undefined && keys.has(token)
							}
						)
					),
					Option.match({
						onSome: (has) => has,
						onNone: () =>
							Arr.some(rel.rows, (r) =>
								Arr.every(plan.pairs, (p) =>
									equal(valueAt(row, p.left), valueAt(r, p.right), p.type)
								)
							)
					})
				)
				return found
			}
		}
		return (row) => {
			const tuple = tupleOf(left, row)
			const right = this.eval(node.right, bind(scope, [[node.left.id, tuple]]))
			return Arr.some(right.rows, (r) => {
				const both = bind(scope, [
					[node.left.id, tuple],
					[node.right.id, tupleOf(right, r)]
				])
				return Arr.every(node.on, (conjunct) => this.truth(conjunct, both))
			})
		}
	}

	/** The column positions of an existence test (planExistence), or none when its condition is more than pairs. */
	existencePlan(node: ExistenceTest, left: Layout): Option.Option<ExistencePlan> {
		return planExistence(node, left, layoutOf(node.right.heading))
	}

	/**
	 * A take's bound: its literal, or its parameter's integer value. PostgreSQL's LIMIT of a negative count raises 2201W
	 * (invalid_row_count_in_limit_clause), where a prefix of a negative length would drop rows off the end, so the
	 * reference refuses one.
	 */
	bound(bound: TakeBound): bigint {
		const k = this.#boundValue(bound)
		if (k < 0n) {
			referenceUnsupported("a negative take bound, where PostgreSQL raises 2201W")
		}
		return k
	}

	/** A take bound's value: its literal, or its parameter's integer. */
	#boundValue(bound: TakeBound): bigint {
		switch (bound.kind) {
			case "literal":
				return bound.k
			case "param": {
				const p = this.param(bound.param)
				if (p.kind !== "scalar" || p.value.kind !== "int") {
					referenceUnsupported("a take bound value")
				}
				return p.value.value
			}
		}
	}

	take(node: NodeOf<"Take">, scope: Bindings): ReadonlyArray<Row> {
		const input = this.eval(node.input, scope)
		/** A correlated take fixes columns to outer values. */
		const correlation = Arr.map(node.correlation, (c) => ({
			at: columnIndex(input, c.column, node.id),
			type: columnNamed(input, c.column, node.id).type,
			expr: c.expr
		}))
		const rows = Arr.filter(input.rows, (row) =>
			Arr.every(correlation, (c) => equal(valueAt(row, c.at), this.expr(c.expr, scope), c.type))
		)
		const sorted = sortRows(input, rows, soleOrder(node.orders).keys)
		return sorted.slice(0, Number(this.bound(node.bound)))
	}

	/**
	 * A fold's contributions, from its input's rows each projected on its complete bound tuple: for the reference, whose
	 * every node is a set, the distinct bound tuples, one per input row, since the bound holds a key of every fact the
	 * input matched. A tuple contributes its argument's value as many times as the product of its repeats (ir/rel.ts
	 * FoldInput), each the count of a factor R02.factorizedFold folded away (group).
	 */
	contributions(
		node: NodeOf<"Group">,
		tuples: ReadonlyArray<Row>,
		heading: Heading
	): ReadonlyArray<Row> {
		return distinctRows(tuples, heading, `the bound tuples of ${node.id}`, this.identities)
	}

	group(node: NodeOf<"Group">, scope: Bindings): ReadonlyArray<Row> {
		const input = this.eval(node.input, scope)
		const heading: Heading = Arr.map(node.bound.columns, (name) =>
			columnNamed(input, name, node.id)
		)
		const tuples = this.contributions(
			node,
			projectAll(input, heading, input.rows, node.id),
			heading
		)
		const boundLayout = layoutOf(heading)
		const keyHeading: Heading = Arr.map(node.keys, (k) => columnNamed(boundLayout, k, node.id))
		const keyIndexes = Arr.map(node.keys, (k) => columnIndex(boundLayout, k, node.id))
		/** A total fold (ir/rel.ts FoldOver) is one group of every tuple at its keys' outer values, none or many. */
		const groups =
			node.over.kind === "total"
				? [{ key: Arr.map(node.over.keys, (k) => this.expr(k.expr, scope)), members: tuples }]
				: groupedRows(
						tuples,
						(t) => Arr.map(keyIndexes, (i) => valueAt(t, i)),
						keyHeading,
						`a group key of ${node.id}`,
						this.identities
					)
		const identities = node.over.kind === "total" ? node.over.identities : []
		const keyLayout = layoutOf(keyHeading)
		const out: Array<Row> = []
		for (const { key, members } of groups) {
			const keyTuple = tupleOf(keyLayout, key)
			out.push(
				Arr.map(node.heading, (c) => {
					if (keyTuple.has(c.name) && node.keys.includes(c.name)) {
						return defined(keyTuple.get(c.name), `${node.id}: a key column ${c.name}`)
					}
					const agg = Arr.findFirst(node.aggs, (a) => a.name === c.name)
					if (Option.isNone(agg)) {
						assert.fail(`${node.id}: a key or aggregate named ${c.name}`)
					}
					const identity = Arr.findFirst(identities, (i) => i.name === c.name)
					if (members.length === 0 && Option.isSome(identity)) {
						return literalOf(identity.value.value, c.type)
					}
					const spec = agg.value
					const arg = spec.fn === "count" ? undefined : spec.args[0]
					const values = Arr.flatMap(members, (m) => {
						const tuple = tupleOf(boundLayout, m)
						const repeats = Arr.reduce(
							node.bound.repeats,
							1n,
							(times, r) =>
								times * asBigint(defined(tuple.get(r), `${node.id}: a repeat column ${r}`))
						)
						const value =
							arg === undefined ? true : this.expr(arg, bind(scope, [[node.input.id, tuple]]))
						return Array.from({ length: Number(repeats) }, () => value)
					})
					if (spec.fn === "count") {
						return coerce(aggregate({ fn: spec.fn, count: values.length }), c.type)
					}
					if (!Arr.isReadonlyArrayNonEmpty(values)) {
						return assert.fail(`${node.id}: an empty group, which no input row makes`)
					}
					return coerce(aggregate({ fn: spec.fn, values, argType: spec.args[0].type }), c.type)
				})
			)
		}
		return out
	}

	recursive(node: NodeOf<"Recursive">, scope: Bindings): ReadonlyArray<Row> {
		const cast = (r: RelationValue): ReadonlyArray<Row> => {
			const index = Arr.map(node.heading, (c) => ({
				at: columnIndex(r, c.name, node.id),
				type: c.type
			}))
			return Arr.map(r.rows, (row) =>
				Arr.map(index, ({ at, type }) => coerce(valueAt(row, at), type))
			)
		}
		const self = layoutOf(node.self.heading)
		let state = distinctRows(
			cast(this.eval(node.base, scope)),
			node.heading,
			`the base of ${node.id}`,
			this.identities
		)
		/** The key of every row of the state, so a step row of one is never fresh. */
		const seen = new Set<Interned>()
		for (let i = 0; ; i++) {
			if (i >= maxIterations) {
				referenceUnsupported(`a recursion of more than ${maxIterations} steps`)
			}
			const step = cast(this.#stepOf(node, relationUnder(self, state), scope))
			/**
			 * The state and the step keyed together, so a step row told apart from a state row by declined terms alone
			 * is refused rather than kept as fresh.
			 */
			const keyed = keyedRows(
				[
					...Arr.map(state, (row) => ({ row, fresh: false })),
					...Arr.map(step, (row) => ({ row, fresh: true }))
				],
				(item) => item.row,
				node.heading,
				`the state of ${node.id}`,
				this.identities
			)
			const rows: Array<Row> = [...state]
			for (const { key, row, item } of keyed) {
				if (!seen.has(key) && item.fresh) {
					rows.push(row)
				}
				seen.add(key)
			}
			if (rows.length === state.length) {
				return rows
			}
			state = rows
		}
	}

	/**
	 * A recursion's step under `state`, its SelfRef's set while the step is evaluated: the state an enclosing evaluation
	 * of the recursion held before, or none, is the SelfRef's again after the step, also where the step throws.
	 */
	#stepOf(node: NodeOf<"Recursive">, state: RelationValue, scope: Bindings): RelationValue {
		const prior = this.#state.get(node.id)
		this.#state.set(node.id, state)
		try {
			return this.eval(node.step, scope)
		} finally {
			if (prior === undefined) {
				this.#state.delete(node.id)
			} else {
				this.#state.set(node.id, prior)
			}
		}
	}
}

/**
 * The reference of a case whose facts a perturbation repeated (perturb.ts multiplyFacts): the reference, giving up past
 * scaledRegionRows region rows completed in all, a refusal of its own kind (values.ts ReferenceUnsupported `scaledPast`).
 * A runner states such a case through it first, and runs the case with its facts as generated when it gives up.
 */
class ScaledReference extends Reference {
	#completed = 0

	/** The scaled reference of a case: its DAG's closed sets settled, within the region rows it completes. */
	static scaled(dag: RelDag, input: ReferenceInput): ScaledReference {
		return new ScaledReference(dag, input).settle()
	}

	override finishMatch(
		node: NodeOf<"MatchRegion">,
		bound: ReadonlyMap<VarDecl, Value>
	): Option.Option<Row> {
		const row = super.finishMatch(node, bound)
		if (Option.isSome(row)) {
			this.#completed++
			if (this.#completed > scaledRegionRows) {
				throw new ReferenceUnsupported({ refusal: { kind: "scaledPast", rows: scaledRegionRows } })
			}
		}
		return row
	}
}

/**
 * The reference a runner states a case through: over facts a perturbation repeated `multiplier` times, a
 * ScaledReference; over the facts as generated, the reference.
 */
export const statingReference = (
	dag: RelDag,
	input: ReferenceInput,
	multiplier: number
): Reference => (multiplier > 1 ? ScaledReference.scaled(dag, input) : Reference.of(dag, input))
