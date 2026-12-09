import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { by, type Equivalence, exact, ordered, type Side, set } from "@bjornpagen/testing/oracle"
import { Array as Arr, Formatter, Hash, Option, Predicate, Record, Result } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { VectorText } from "#compiler/ir/carriers.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { BytesDigest } from "#compiler/scalar/values/bytes.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { isVector } from "#compiler/scalar/values/vector.ts"
import { sameIdentity } from "#test/support/kernel/identity.ts"
import type {
	Column,
	MixedRoot,
	ParentColumn,
	ProgramQuery,
	StatedDelivery
} from "#test/support/oracle/public/program.ts"
import { Declined, type Value, valueIdentity } from "#test/support/oracle/reference/values.ts"

/**
 * The columns and attachments a delivered row carries, each attachment in its stated delivery, and delivered in order
 * when its child ends in `.orderBy(...).take(k)`: the take's order is its delivery's.
 */
export interface Shape {
	readonly columns: ReadonlyArray<Column>
	readonly attachments: ReadonlyArray<{
		readonly name: string
		readonly shape: Shape
		readonly delivery: StatedDelivery
		readonly inOrder: boolean
	}>
}

export const shapeOf = (q: ProgramQuery<ParentColumn>): Shape => ({
	columns: q.heading,
	attachments: Arr.map(q.attachments, (a) => ({
		name: a.name,
		shape: shapeOf(a.child),
		delivery: a.delivery,
		inOrder: a.child.bound.kind === "take"
	}))
})

/** The shape of each heading group of a mixed root: its columns, nothing attached. */
export const mixedShapes = (root: MixedRoot): ReadonlyArray<Shape> =>
	Arr.map(root.groups, (columns) => ({ columns, attachments: [] }))

/**
 * The shape a ChangeSet's read-back of a query of `shape` delivers: inside the write transaction an attachment stated
 * as the one child or an arm reads back as an Option, which immediate evidence alone proves and the handle does not
 * narrow (types/query ReadBack); an Option and an array read back as stated.
 */
export const readBackShape = (shape: Shape): Shape => ({
	columns: shape.columns,
	attachments: Arr.map(shape.attachments, (a) => ({
		name: a.name,
		shape: readBackShape(a.shape),
		delivery: a.delivery.kind === "array" ? a.delivery : { kind: "option" },
		inOrder: a.inOrder
	}))
})

export interface Nested {
	readonly values: ReadonlyArray<Value>
	readonly attachments: ReadonlyArray<ReadonlyArray<Nested>>
}

/**
 * What a read answers, in one representation for every side: the reference's per-parent delivery and grizzle's decoded
 * nested records alike.
 *
 * Rule: a delivered row is its head values in heading order and, for each attachment in order, the rows of its child.
 * Values are the reference's exact carriers (reference/values.ts), each in its one form: an integer a bigint, numeric a
 * Numeric with no display scale, a float a double with one zero, a handle its name. The specification fixes exactly this
 * much of an answer:
 *
 * - a set holds each row once and is compared as a set, a repeated row on either side a difference; a root delivered
 *   in an order, its final orderBy's or its take's (program.ts deliveredOrder), is compared in order;
 * - a column's values are compared exactly: equal values are identical (1.0 and 1.00 are one Numeric, NaN is NaN, a
 *   float's zero is 0), so a delivered value that is equal but not identical, a -0 among them, is a difference;
 * - an attachment's children are a set per parent, compared as a set: a child missing from one parent, repeated, or
 *   given to another parent is a difference; a child that ends in `.orderBy(...).take(k)` is delivered in that order,
 *   and compared in order;
 * - get's Option is the set of its one row or none.
 *
 * A public record is read into this form strictly: a missing or extra key, a value of another host type, or an
 * attachment delivered in any other shape than the one it states (an array; an Option; the one child; an arm's Some
 * exactly where the parent row's field holds its handle and None elsewhere) is a difference of its own, never a value
 * read leniently.
 *
 * A side's answer: the delivered rows, or what it failed with instead.
 */
export type Answer = Result.Result<ReadonlyArray<Nested>, string>

const showValue = (v: Value): string => {
	if (typeof v === "bigint") {
		return `${v}n`
	}
	if (typeof v === "string") {
		return Formatter.format(v)
	}
	if (typeof v === "number") {
		return Object.is(v, -0) ? "-0" : String(v)
	}
	if (typeof v === "boolean") {
		return String(v)
	}
	if (v instanceof Numeric) {
		return `${v.toString()}d`
	}
	if (v instanceof Money) {
		return `$${v.minorUnits}`
	}
	if ("start" in v && "end" in v) {
		return `[${v.start},${v.end})`
	}
	if (v instanceof Declined) {
		return "a declined value"
	}
	if ("vector" in v) {
		return `vector ${Formatter.format(v.vector)}`
	}
	if (v instanceof BytesDigest) {
		return `bytes of digest ${v.digest}`
	}
	return `{${Arr.join(
		Arr.map([...v], (h) => Formatter.format(h)),
		","
	)}}`
}

const printNested = (shape: Shape, n: Nested): string => {
	const values = Arr.map(shape.columns, (c, i) => {
		const v = n.values[i]
		return `${c.name}: ${v === undefined ? "missing" : showValue(v)}`
	})
	const attachments = Arr.map(shape.attachments, (a, i) => {
		const rows = n.attachments[i] ?? []
		return `${a.name}: [${Arr.join(
			Arr.map(rows, (r) => printNested(a.shape, r)),
			", "
		)}]`
	})
	return `{ ${Arr.join([...values, ...attachments], ", ")} }`
}

const printAnswer =
	(shape: Shape) =>
	(answer: Answer): string =>
		Result.isFailure(answer)
			? `failed: ${answer.failure}`
			: answer.success.length === 0
				? "no row"
				: Arr.join(
						Arr.map(answer.success, (n) => `\n  ${printNested(shape, n)}`),
						""
					)

/** A disagreement between answers of one shape: the difference, then each side's answer as printAnswer prints it. */
export const answersReport = (
	shape: Shape,
	difference: string,
	sides: ReadonlyArray<Side<Answer>>
): string =>
	Arr.join(
		[difference, ...Arr.map(sides, ([name, answer]) => `${name}: ${printAnswer(shape)(answer)}`)],
		"\n"
	)

/**
 * Whether two values are one exactly: a double by Object.is, so a delivered -0 is no 0, and every other value by its
 * identity (reference/values.ts valueIdentity): a Numeric by its one text, as `equals` compares it, Money by its minor
 * units, a range by its endpoints, a vector by its components, a declined value by its reading's identity.
 */
const sameValue = (a: Value, b: Value, type: ScalarType): boolean =>
	typeof a === "number" && typeof b === "number"
		? Object.is(a, b)
		: sameIdentity(valueIdentity(a, type), valueIdentity(b, type))

/**
 * A column's values compared exactly (sameValue), hashed as sameValue compares them: a double by its value and every
 * other value by its identity.
 */
const value = (column: Column): Equivalence<Value> => ({
	diff: (a, b) =>
		sameValue(a, b, column.type)
			? Option.none()
			: Option.some(`${column.name}: ${showValue(a)} is not ${showValue(b)}`),
	hash: (cell) =>
		typeof cell === "number" ? Hash.number(cell) : Hash.hash(valueIdentity(cell, column.type)),
	describe: showValue
})

/** The columns of a shape, at every depth, that an answer's rows declined at least once (a reference's Declined). */
interface Declines {
	readonly columns: ReadonlySet<number>
	readonly attachments: ReadonlyArray<Declines>
}

const declinesOf = (shape: Shape, rows: ReadonlyArray<Nested>): Declines => ({
	columns: new Set(
		Arr.filter(indices(shape.columns.length), (i) =>
			Arr.some(rows, (r) => r.values[i] instanceof Declined)
		)
	),
	attachments: Arr.map(shape.attachments, (a, i) =>
		declinesOf(
			a.shape,
			Arr.flatMap(rows, (r) => r.attachments[i] ?? [])
		)
	)
})

/**
 * The columns two answers compare by type alone: those exactly one of them declines, a reference's term PostgreSQL alone
 * computes against a delivery, which states every value. A column both decline is compared by the declined values'
 * identities, and every other column exactly.
 */
const unstated = (left: Declines, right: Declines): Declines => ({
	columns: new Set([
		...Arr.filter([...left.columns], (i) => !right.columns.has(i)),
		...Arr.filter([...right.columns], (i) => !left.columns.has(i))
	]),
	attachments: Arr.map(left.attachments, (a, i) =>
		unstated(a, defined(right.attachments[i], `the declines of attachment ${i}`))
	)
})

/**
 * Two rows of one shape, exactly: every column's value one value (sameValue), but for the columns `skip` holds, and
 * every attachment's children as a set, or in order for a child that ends in a take. Every side delivers each value in
 * its one form, so equal is identical, and anything a plan, a storage order or a stored spelling could change is a
 * difference.
 */
const nestedEquivalence = (shape: Shape, skip: Declines): Equivalence<Nested> => {
	const columns = Arr.map(shape.columns, value)
	const children = Arr.map(shape.attachments, (a, i) => {
		const child = nestedEquivalence(
			a.shape,
			defined(skip.attachments[i], `the declines of ${a.name}`)
		)
		return { name: a.name, rows: a.inOrder ? ordered(child) : set(child) }
	})
	return {
		diff: (a, b) => {
			for (const [i, equal] of columns.entries()) {
				const x = a.values[i]
				const y = b.values[i]
				if (x === undefined || y === undefined) {
					return Option.some(`column ${i} is missing`)
				}
				if (skip.columns.has(i)) {
					continue
				}
				const difference = equal.diff(x, y)
				if (Option.isSome(difference)) {
					return difference
				}
			}
			for (const [i, child] of children.entries()) {
				const difference = child.rows.diff(a.attachments[i] ?? [], b.attachments[i] ?? [])
				if (Option.isSome(difference)) {
					return Option.some(`${child.name}: ${difference.value}`)
				}
			}
			return Option.none()
		},
		hash: (row) =>
			Arr.reduce(
				children,
				Arr.reduce(columns, Hash.number(row.values.length), (hash, column, i) => {
					const cell = row.values[i]
					return skip.columns.has(i) || cell === undefined
						? hash
						: Hash.combine(hash, column.hash(cell))
				}),
				(hash, child, i) => Hash.combine(hash, child.rows.hash(row.attachments[i] ?? []))
			),
		describe: (row) => Formatter.format(row)
	}
}

/** A success or a failure: two successes by `success`, two failures by `failure`, and never a success and a failure. */
const result = <A, F>(
	success: Equivalence<A>,
	failure: Equivalence<F>
): Equivalence<Result.Result<A, F>> => ({
	diff: (left, right) => {
		if (Result.isSuccess(left) && Result.isSuccess(right)) {
			return success.diff(left.success, right.success)
		}
		if (Result.isFailure(left) && Result.isFailure(right)) {
			return failure.diff(left.failure, right.failure)
		}
		return Option.some(
			Result.isSuccess(left) ? "a success is not a failure" : "a failure is not a success"
		)
	},
	hash: Result.match({
		onSuccess: (value) => Hash.combine(Hash.number(1), success.hash(value)),
		onFailure: (value) => Hash.combine(Hash.number(2), failure.hash(value))
	}),
	describe: Result.match({
		onSuccess: (value) => `success ${success.describe(value)}`,
		onFailure: (value) => `failure ${failure.describe(value)}`
	})
})

/**
 * The equivalence of a read's answers: its rows as a set, or in order where the root delivers them in one, every column
 * exactly but those one answer declines and the other states (unstated), which no reference judges: there the sides
 * judge each other (pg/oracle/public/run.ts, against itself).
 */
export const answerEquivalence = (shape: Shape, inOrder: boolean): Equivalence<Answer> => {
	const judged = (skip: Declines) => {
		const rows = nestedEquivalence(shape, skip)
		return result(inOrder ? ordered(rows) : set(rows), exact)
	}
	/**
	 * The columns two answers skip depend on both, so an answer alone hashes by what every skip keeps: its rows' count
	 * under a success, its failure exactly under a failure.
	 */
	const alone = result(
		by((rows: ReadonlyArray<Nested>) => rows.length, exact),
		exact
	)
	return {
		diff: (left, right) =>
			judged(
				Result.isSuccess(left) && Result.isSuccess(right)
					? unstated(declinesOf(shape, left.success), declinesOf(shape, right.success))
					: declinesOf(shape, [])
			).diff(left, right),
		hash: alone.hash,
		describe: judged(declinesOf(shape, [])).describe
	}
}

const endpoint = (x: unknown): bigint | undefined =>
	typeof x === "bigint"
		? x
		: typeof x === "number" && Number.isSafeInteger(x)
			? BigInt(x)
			: undefined

/** A decoded host value as the reference's carrier of `type`, or the difference that it is none. */
const carrierValue = (type: ScalarType, host: unknown): Result.Result<Value, string> => {
	const wrong = (): Result.Result<Value, string> =>
		Result.fail(`a ${type.carrier} column delivered ${typeof host} ${String(host)}`)
	switch (type.carrier) {
		case "int2":
		case "int4":
			return typeof host === "number" && Number.isSafeInteger(host)
				? Result.succeed(BigInt(host))
				: wrong()
		case "int8":
		case "exactInteger":
			return typeof host === "bigint" ? Result.succeed(host) : wrong()
		case "numeric":
			return host instanceof Numeric ? Result.succeed(host) : wrong()
		case "float4":
		case "float8":
			return typeof host === "number" ? Result.succeed(host) : wrong()
		case "money":
		case "exactMoney":
			return host instanceof Money ? Result.succeed(host) : wrong()
		case "bool":
			return typeof host === "boolean" ? Result.succeed(host) : wrong()
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "code":
			return typeof host === "string" ? Result.succeed(host) : wrong()
		case "variant":
		case "sha256":
		case "bytes":
		case "tsvector":
			return wrong()
		case "bits":
			return host instanceof Set && Arr.every([...host], Predicate.isString)
				? Result.succeed(new Set<string>(host))
				: wrong()
		case "range4":
		case "range8":
		case "rangeDate": {
			if (!isRecord(host)) {
				return wrong()
			}
			const { start, end } = host
			const s = endpoint(start)
			const e = endpoint(end)
			return s === undefined || e === undefined ? wrong() : Result.succeed({ start: s, end: e })
		}
		case "vector": {
			if (!isVector(host) || Arr.some(Array.from(host), (x) => Object.is(x, -0))) {
				return wrong()
			}
			const read = VectorText.of(host)
			return read !== undefined ? Result.succeed({ vector: read }) : wrong()
		}
	}
}

/**
 * The children an attachment delivered in its stated delivery, read strictly, or the difference that it is delivered
 * otherwise: an array as is, an Option as its value or none, the one child as itself.
 */
const children = (
	delivery: StatedDelivery,
	delivered: unknown
): Result.Result<ReadonlyArray<unknown>, string> => {
	const option = (): Result.Result<ReadonlyArray<unknown>, string> =>
		Option.isOption(delivered)
			? Result.succeed(Option.isSome(delivered) ? [delivered.value] : [])
			: Result.fail(`a ${delivery.kind} delivered as no Option`)
	switch (delivery.kind) {
		case "array":
			return Arr.isArray(delivered)
				? Result.succeed(delivered)
				: Result.fail("an array delivered as no array")
		case "option":
			return option()
		case "one":
			return isRecord(delivered) && !Option.isOption(delivered) && !Arr.isArray(delivered)
				? Result.succeed([delivered])
				: Result.fail("the one child delivered as no record")
	}
}

/** A public record of `shape`, read strictly. */
const fromPublic = (shape: Shape, row: unknown): Result.Result<Nested, string> => {
	if (!isRecord(row)) {
		return Result.fail(`a row that is no record: ${String(row)}`)
	}
	const expected = [
		...Arr.map(shape.columns, (c) => c.name),
		...Arr.map(shape.attachments, (a) => a.name)
	]
	const keys = Record.keys(row)
	const extra = Arr.filter(keys, (k) => !expected.includes(k))
	const missing = Arr.filter(expected, (k) => !Record.has(row, k))
	if (extra.length > 0 || missing.length > 0) {
		return Result.fail(
			`a row with keys ${Formatter.format(keys)}, not ${Formatter.format(expected)}`
		)
	}
	const values: Array<Value> = []
	for (const c of shape.columns) {
		const v = carrierValue(c.type, row[c.name])
		if (Result.isFailure(v)) {
			return Result.fail(`${c.name}: ${v.failure}`)
		}
		values.push(v.success)
	}
	const attachments: Array<ReadonlyArray<Nested>> = []
	for (const a of shape.attachments) {
		const delivered = children(a.delivery, row[a.name])
		if (Result.isFailure(delivered)) {
			return Result.fail(`${a.name}: ${delivered.failure}`)
		}
		const rows = Result.all(
			Arr.map(delivered.success, (child) =>
				Result.mapError(fromPublic(a.shape, child), (refusal) => `${a.name}: ${refusal}`)
			)
		)
		if (Result.isFailure(rows)) {
			return Result.fail(rows.failure)
		}
		attachments.push(rows.success)
	}
	return Result.succeed({ values, attachments })
}

/**
 * A mixed root's public rows, each read strictly as a row of the heading group whose columns are exactly its keys, per
 * group: a row whose keys are no group's is a difference.
 */
export const mixedRows = (
	root: MixedRoot,
	rows: ReadonlyArray<unknown>
): Result.Result<ReadonlyArray<ReadonlyArray<Nested>>, string> => {
	const shapes = mixedShapes(root)
	const out: Array<Array<Nested>> = Arr.map(shapes, () => [])
	/** Each heading group's shape with the rows read as its, in out's order. */
	const groups = Arr.zip(shapes, out)
	for (const row of rows) {
		if (!isRecord(row)) {
			return Result.fail(`a row that is no record: ${String(row)}`)
		}
		const keys = Record.keys(row)
		const found = Arr.findFirst(
			groups,
			([s]) =>
				s.columns.length === keys.length && Arr.every(s.columns, (c) => Record.has(row, c.name))
		)
		if (Option.isNone(found)) {
			return Result.fail(`a row with keys ${Arr.join(keys, ", ")}, of no heading group`)
		}
		const [shape, group] = found.value
		const n = fromPublic(shape, row)
		if (Result.isFailure(n)) {
			return Result.fail(n.failure)
		}
		group.push(n.success)
	}
	return Result.succeed(out)
}

/** Public rows of `shape`, read strictly. */
export const publicRows = (shape: Shape, rows: ReadonlyArray<unknown>): Answer => {
	const out: Array<Nested> = []
	for (const row of rows) {
		const n = fromPublic(shape, row)
		if (Result.isFailure(n)) {
			return Result.fail(n.failure)
		}
		out.push(n.success)
	}
	return Result.succeed(out)
}
