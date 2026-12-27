/**
 * Compiler enforcement of PostgreSQL 19's numeric digit limits (`maxIntegerDigits = 131072`,
 * `maxFractionDigits = 16383`), held end-to-end through the public schema API (`@bjornpagen/grizzle-schema`,
 * `descOf`, `encodeInput`), `grizzle-compile` (case-scoped `openResidentEngine`), `grizzle-core-axioms`, and stock
 * PostgreSQL 19:
 *
 * - Property: literals at PostgreSQL 19's exact digit bounds (`131072` integer digits, `16383` fraction digits)
 *   compile cleanly and their emitted DDL installs cleanly on PostgreSQL 19; literals past either bound (hand-built
 *   description literals for `numeric`, `g.integral.of(10n ** 131072n)` through the public schema API, and an
 *   out-of-range numeric literal inside a `g.constant` row) are refused at compile time with `GZ0102` at the
 *   literal's node naming the bound, never reaching PostgreSQL to fail with SQLSTATE 22003.
 * - Property: `packages/text/src/decimal.ts`'s `maxIntegerDigits` and `maxFractionDigits` equal `Grizzle.PgAxiom`'s
 *   `pgNumericMaxIntegerDigits` and `pgNumericMaxFractionDigits` emitted by `grizzle-core-axioms`.
 *
 * Oracle: stock PostgreSQL 19 (`CREATE TABLE ... CHECK` DDL execution) and `packages/text/src/decimal.ts`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import {
	Decimal,
	maxExponent,
	maxFractionDigits,
	maxIntegerDigits
} from "@bjornpagen/grizzle-text/decimal"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { requestLine } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { openResidentEngine } from "#test/support/engine.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU a worker may spend building the empty template database.
 *
 * @limitKind provisional
 * @owner the CLI PostgreSQL tests (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "decimal-literal-bounds",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

const axiomsBin = new URL("../../../compiler/test/build/tools/grizzle-core-axioms", import.meta.url)
	.pathname

const mustDecimal = (text: string): Decimal => {
	const r = Decimal.fromText(text)
	return r.tag === "Read"
		? r.value
		: assert.fail(`expected valid decimal: ${Str.slice(0, 32)(text)}`)
}

const emptyAuthorization = {
	contract: false,
	renames: [],
	drops: [],
	fills: [],
	reshapes: []
} as const

const encodeSchema = (
	exports: ReadonlyArray<{ readonly export: string; readonly value: unknown }>
): string => {
	const described = descOf(
		repoRoot,
		Arr.map(exports, (e) => ({ module: "amounts.schema.ts", export: e.export, value: e.value }))
	)
	if (described.kind === "refused") {
		return assert.fail(
			`descOf refused: ${Arr.join(
				Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
				"; "
			)}`
		)
	}
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	const encoded = encodeInput(input)
	return encoded.kind === "refused" ? assert.fail(encoded.refusal.message) : encoded.text
}

/** Builds a schema with one relation carrying a numeric CHECK literal, replacing its sentinel text when `splice` is Some. */
const numericCheckInput = (placeholder: Decimal, splice: Option.Option<string>): string => {
	const Balance = g.relation("Balance", { id: g.int8, amount: g.numeric }, (r) => [r.id])
	const bound = g.tupleConstraint("amount_bound", g.hidden, Balance, (r) =>
		g.ge(r.amount, g.numeric.of(placeholder))
	)
	const Amounts = g.schema("Amounts", [Balance], [bound])
	const byId = g
		.query("byId", Amounts)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { b } = r.vars({ b: Balance })
			return r.atom(Balance, { id: p.id, amount: b.amount }).project({ amount: b.amount })
		})
	const reader = g.principal(
		"reader",
		Amounts,
		[],
		[byId],
		[],
		[],
		[],
		[g.policy(Balance, g.allTuples)],
		[],
		[]
	)
	const login = g.loginRole("amountsuser", Amounts, [reader], 4, 10_000)
	const text = encodeSchema([
		{ export: "Amounts", value: Amounts },
		{ export: "byId", value: byId },
		{ export: "reader", value: reader },
		{ export: "login", value: login }
	])
	return Option.match(splice, {
		onNone: () => text,
		onSome: (replacement) => Str.replace(`"text":"${placeholder}"`, `"text":"${replacement}"`)(text)
	})
}

/** Builds a schema with one relation carrying a numeric(10, 2) CHECK literal, replacing its sentinel text when `splice` is Some. */
const fixedNumericCheckInput = (placeholder: Decimal, splice: Option.Option<string>): string => {
	const colType = g.numericOf(10, 2)
	const Balance = g.relation("Balance", { id: g.int8, amount: colType }, (r) => [r.id])
	const bound = g.tupleConstraint("amount_bound", g.hidden, Balance, (r) =>
		g.ge(r.amount, colType.of(placeholder))
	)
	const Amounts = g.schema("Amounts", [Balance], [bound])
	const byId = g
		.query("byId", Amounts)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { b } = r.vars({ b: Balance })
			return r.atom(Balance, { id: p.id, amount: b.amount }).project({ amount: b.amount })
		})
	const reader = g.principal(
		"reader",
		Amounts,
		[],
		[byId],
		[],
		[],
		[],
		[g.policy(Balance, g.allTuples)],
		[],
		[]
	)
	const login = g.loginRole("amountsuser", Amounts, [reader], 4, 10_000)
	const text = encodeSchema([
		{ export: "Amounts", value: Amounts },
		{ export: "byId", value: byId },
		{ export: "reader", value: reader },
		{ export: "login", value: login }
	])
	return Option.match(splice, {
		onNone: () => text,
		onSome: (replacement) => Str.replace(`"text":"${placeholder}"`, `"text":"${replacement}"`)(text)
	})
}

/** Builds a schema with an integral numeric CHECK literal via `g.integral.of(value)`. */
const integralCheckInput = (value: bigint): string => {
	const Balance = g.relation("Balance", { id: g.int8, amount: g.integral }, (r) => [r.id])
	const bound = g.tupleConstraint("integral_bound", g.hidden, Balance, (r) =>
		g.ge(r.amount, g.integral.of(value))
	)
	const Amounts = g.schema("Amounts", [Balance], [bound])
	const byId = g
		.query("byId", Amounts)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { b } = r.vars({ b: Balance })
			return r.atom(Balance, { id: p.id, amount: b.amount }).project({ amount: b.amount })
		})
	const reader = g.principal(
		"reader",
		Amounts,
		[],
		[byId],
		[],
		[],
		[],
		[g.policy(Balance, g.allTuples)],
		[],
		[]
	)
	const login = g.loginRole("amountsuser", Amounts, [reader], 4, 10_000)
	return encodeSchema([
		{ export: "Amounts", value: Amounts },
		{ export: "byId", value: byId },
		{ export: "reader", value: reader },
		{ export: "login", value: login }
	])
}

/** Builds a schema with a constant relation (`RelValues`) whose numeric cell is spliced to `spliceText`. */
const constantRowInput = (spliceText: string): string => {
	const sentinel = mustDecimal("12345")
	const Rates = g.constant("Rates", { id: g.int8, rate: g.numeric }, (r) => [r.id], [
		{ id: g.int8.of(1n), rate: g.numeric.of(sentinel) }
	])
	const Amounts = g.schema("Amounts", [Rates], [])
	const rateOf = g
		.query("rateOf", Amounts)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { x } = r.vars({ x: Rates })
			return r.atom(Rates, { id: p.id, rate: x.rate }).project({ rate: x.rate })
		})
	const reader = g.principal("reader", Amounts, [], [rateOf], [], [], [], [], [], [])
	const login = g.loginRole("amountsuser", Amounts, [reader], 4, 10_000)
	const text = encodeSchema([
		{ export: "Amounts", value: Amounts },
		{ export: "rateOf", value: rateOf },
		{ export: "reader", value: reader },
		{ export: "login", value: login }
	])
	return Str.replace(`"text":"${sentinel}"`, `"text":"${spliceText}"`)(text)
}

const migrateNewRequest = (input: string): string =>
	requestLine({
		kind: "migrateNew",
		installations: [
			{
				installed: {
					input,
					history: { kind: "fresh" },
					planAdvice: "off",
					installer: "bootstrapSuperuser"
				},
				folder: "1_init",
				retirePredecessor: { kind: "none" },
				steps: []
			}
		],
		authorization: emptyAuthorization
	})

const superuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const sqlErrorCode = (cause: unknown): string | undefined => {
	if (typeof cause !== "object" || cause === null) {
		return undefined
	}
	const code: unknown = Reflect.get(cause, "code")
	return typeof code === "string" ? code : undefined
}

const idempotentRoles = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split("\n")(sql), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)

const runDdlOnPg = (
	member: PgMember,
	database: string,
	files: ReadonlyArray<{ readonly path: string; readonly text: string }>
): Effect.Effect<string | undefined> =>
	Effect.scoped(
		Effect.gen(function* () {
			const client = yield* superuser(member, database)
			const sqlFiles = Arr.filter(files, (f) => Str.endsWith(".sql")(f.path))
			for (const file of sqlFiles) {
				const ran = yield* Effect.result(
					Effect.tryPromise({
						try: () => client.query(idempotentRoles(file.text)),
						catch: (cause): string => sqlErrorCode(cause) ?? String(cause)
					})
				)
				if (ran._tag === "Failure") {
					return ran.failure
				}
			}
			return undefined
		})
	)

type BoundCaseKind =
	| "numeric at 131072 integer digits installs on PG19"
	| "numeric at 16383 fraction digits installs on PG19"
	| "numeric(10,2) at 16383 trailing fraction zeros installs on PG19"
	| "numeric past 131072 integer digits refused GZ0102"
	| "numeric past 16383 fraction digits refused GZ0102"
	| "numeric(10,2) past 16383 trailing fraction zeros refused GZ0102 and fails PG19 22003"
	| "integral past 131072 digits via public API refused GZ0102"
	| "constant row past 131072 digits refused GZ0102"

const boundCases: ReadonlyArray<BoundCaseKind> & { readonly 0: BoundCaseKind } = [
	"numeric at 131072 integer digits installs on PG19",
	"numeric at 16383 fraction digits installs on PG19",
	"numeric(10,2) at 16383 trailing fraction zeros installs on PG19",
	"numeric past 131072 integer digits refused GZ0102",
	"numeric past 16383 fraction digits refused GZ0102",
	"numeric(10,2) past 16383 trailing fraction zeros refused GZ0102 and fails PG19 22003",
	"integral past 131072 digits via public API refused GZ0102",
	"constant row past 131072 digits refused GZ0102"
]

const inputFor = (
	kind: BoundCaseKind
): { readonly input: string; readonly expectBound: Option.Option<number> } => {
	switch (kind) {
		case "numeric at 131072 integer digits installs on PG19":
			return {
				input: numericCheckInput(
					mustDecimal(`1${Str.repeat(maxIntegerDigits - 1)("0")}`),
					Option.none()
				),
				expectBound: Option.none()
			}
		case "numeric at 16383 fraction digits installs on PG19":
			return {
				input: numericCheckInput(
					mustDecimal(`0.${Str.repeat(maxFractionDigits)("0")}`),
					Option.none()
				),
				expectBound: Option.none()
			}
		case "numeric(10,2) at 16383 trailing fraction zeros installs on PG19":
			return {
				input: fixedNumericCheckInput(
					mustDecimal(`0.${Str.repeat(maxFractionDigits)("0")}`),
					Option.none()
				),
				expectBound: Option.none()
			}
		case "numeric past 131072 integer digits refused GZ0102":
			return {
				input: numericCheckInput(
					mustDecimal("12345"),
					Option.some(`1${Str.repeat(maxIntegerDigits)("0")}`)
				),
				expectBound: Option.some(maxIntegerDigits)
			}
		case "numeric past 16383 fraction digits refused GZ0102":
			return {
				input: numericCheckInput(
					mustDecimal("12345"),
					Option.some(`0.${Str.repeat(maxFractionDigits + 1)("0")}`)
				),
				expectBound: Option.some(maxFractionDigits)
			}
		case "numeric(10,2) past 16383 trailing fraction zeros refused GZ0102 and fails PG19 22003":
			return {
				input: fixedNumericCheckInput(
					mustDecimal("0.00"),
					Option.some(`0.${Str.repeat(maxFractionDigits + 1)("0")}`)
				),
				expectBound: Option.some(maxFractionDigits)
			}
		case "integral past 131072 digits via public API refused GZ0102":
			return {
				input: integralCheckInput(10n ** BigInt(maxIntegerDigits)),
				expectBound: Option.some(maxIntegerDigits)
			}
		case "constant row past 131072 digits refused GZ0102":
			return {
				input: constantRowInput(`1${Str.repeat(maxIntegerDigits)("0")}`),
				expectBound: Option.some(maxIntegerDigits)
			}
	}
}

export const compilerEnforcesPostgresNumericDigitBoundsAtCompileTime = property.exhaust(
	finite((source) => source.draw(element(boundCases))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...boundCases] satisfies ReadonlyArray<Reached<BoundCaseKind>>,
		check:
			({ db, checkout }, c: Case<BoundCaseKind>) =>
			(kind) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const engine = yield* openResidentEngine(
							`${checkoutRoot}/compiler/build/exec/grizzle-compile`,
							[]
						)
						const { input, expectBound } = inputFor(kind)
						const answer = yield* engine.exchange(migrateNewRequest(input))
						if (Option.isNone(expectBound)) {
							const detail =
								answer.kind === "refused"
									? Arr.join(
											Arr.map(answer.refusals, (r) => `${r.code}@${r.at.kind}: ${r.message}`),
											"; "
										)
									: answer.kind
							assert.equal(answer.kind, "migrations", `${kind}: compiler accepts (${detail})`)
							if (answer.kind !== "migrations") {
								return
							}
							const change = answer.migrations[0].change
							assert.equal(change.kind, "folder", `${kind}: emits migration folder`)
							if (change.kind !== "folder") {
								return
							}
							const clone = yield* db
							const pgErr = yield* runDdlOnPg(clone.member, clone.name, change.files)
							assert.equal(pgErr, undefined, `${kind}: emitted DDL executes cleanly on PG19`)
						} else {
							const bound = expectBound.value
							if (answer.kind === "migrations" && answer.migrations[0].change.kind === "folder") {
								const clone = yield* db
								const pgErr = yield* runDdlOnPg(
									clone.member,
									clone.name,
									answer.migrations[0].change.files
								)
								assert.fail(
									`${kind}: compiler wrongly accepted out-of-range numeric literal (PG19 DDL failed with ${String(pgErr)})`
								)
							}
							assert.equal(answer.kind, "refused", `${kind}: compiler refuses at compile time`)
							if (answer.kind !== "refused") {
								return
							}
							const hit = Arr.findFirst(
								answer.refusals,
								(r) =>
									r.code === "GZ0102" &&
									r.at.kind === "node" &&
									Str.includes(String(bound))(r.message)
							)
							assert.ok(
								Option.isSome(hit),
								`${kind}: expected GZ0102 at node naming ${String(bound)}, got ${Arr.join(
									Arr.map(answer.refusals, (r) => `${r.code}@${r.at.kind}: ${r.message}`),
									"; "
								)}`
							)
							if (
								kind ===
								"numeric(10,2) past 16383 trailing fraction zeros refused GZ0102 and fails PG19 22003"
							) {
								const clone = yield* db
								const pgErr = yield* runDdlOnPg(clone.member, clone.name, [
									{
										path: "probe.sql",
										text: `CREATE TABLE fixed_zero_probe (amount numeric(10, 2) CHECK (amount >= '0.${Str.repeat(maxFractionDigits + 1)("0")}'::numeric(10, 2)))`
									}
								])
								assert.equal(
									pgErr,
									"22003",
									"PostgreSQL 19 itself refuses numeric(10,2) CHECK literal with 16384 trailing fraction zeros (SQLSTATE 22003)"
								)
							}
						}
						c.note(kind)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 numeric_in/DDL execution and packages/text/src/decimal.ts digit bounds"
		},
		box: "numeric and integral literals at and one past 131072 integer digits and 16383 fraction digits, plus constant rows",
		kept: [],
		kills: []
	}
)

const collectStrings = (node: Json): ReadonlyArray<string> => {
	if (typeof node === "string") {
		return [node]
	}
	if (isArray(node)) {
		return Arr.flatMap(node.items, collectStrings)
	}
	if (isObject(node)) {
		return Arr.flatMap(Arr.fromIterable(node.members.values()), collectStrings)
	}
	return []
}

const syncCases = ["decimal.ts and Grizzle.PgAxiom share both digit bounds"] as const

/**
 * `packages/text/src/decimal.ts` (`maxIntegerDigits`, `maxFractionDigits`) and `compiler/src/Grizzle/PgAxiom.idr`
 * (`pgNumericMaxIntegerDigits`, `pgNumericMaxFractionDigits`, emitted in `grizzle-core-axioms`) hold identical bounds.
 */
export const typescriptAndIdrisNumericDigitBoundsAgree = property.exhaust(
	finite((source) => source.draw(element(syncCases))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.gen(function* () {
				const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
				const text = yield* Effect.scoped(
					Effect.gen(function* () {
						const child = yield* spawner.spawn(ChildProcess.make(axiomsBin, []))
						const out = yield* child.stdout.pipe(Stream.decodeText, Stream.mkString)
						const status = yield* child.exitStatus
						assert.ok(
							status._tag === "Exited" && status.code === 0,
							`grizzle-core-axioms exited ${status._tag}`
						)
						return out
					})
				)
				const parsed = readJson(text)
				assert.equal(parsed.tag, "Read", "grizzle-core-axioms emits valid JSON")
				if (parsed.tag !== "Read") {
					return
				}
				const texts = collectStrings(parsed.value)
				const intAtProbe = `SELECT ('1' || repeat('0', ${String(maxIntegerDigits - 1)}))::numeric`
				const intPastProbe = `SELECT ('1' || repeat('0', ${String(maxIntegerDigits)}))::numeric`
				const fracAtProbe = `SELECT ('0.' || repeat('0', ${String(maxFractionDigits)}))::numeric`
				const fracPastProbe = `SELECT ('0.' || repeat('0', ${String(maxFractionDigits + 1)}))::numeric`
				const fixedFracAtProbe = `SELECT ('0.' || repeat('0', ${String(maxFractionDigits)}))::numeric(10, 2)`
				const fixedFracPastProbe = `SELECT ('0.' || repeat('0', ${String(maxFractionDigits + 1)}))::numeric(10, 2)`
				const expAtProbe = `SELECT '0e${String(maxExponent)}'::numeric`
				const expPastProbe = `SELECT '0e${String(maxExponent + 1)}'::numeric`
				assert.ok(
					Arr.contains(texts, intAtProbe) && Arr.contains(texts, intPastProbe),
					`PgAxiom emits integer-digit limit probes for ${String(maxIntegerDigits)}`
				)
				assert.ok(
					Arr.contains(texts, fracAtProbe) && Arr.contains(texts, fracPastProbe),
					`PgAxiom emits fraction-digit limit probes for ${String(maxFractionDigits)}`
				)
				assert.ok(
					Arr.contains(texts, fixedFracAtProbe) && Arr.contains(texts, fixedFracPastProbe),
					`PgAxiom emits numeric(10, 2) trailing-zero limit probes for ${String(maxFractionDigits)}`
				)
				assert.ok(
					Arr.contains(texts, expAtProbe) && Arr.contains(texts, expPastProbe),
					`PgAxiom emits exponent-magnitude limit probes for ${String(maxExponent)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/text/src/decimal.ts exported bounds compared against Grizzle.PgAxiom via grizzle-core-axioms"
		},
		box: "equality of TypeScript and Idris PostgreSQL 19 numeric integer, fraction, and exponent bounds",
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original: "export const maxIntegerDigits = 131072",
				replacement: "export const maxIntegerDigits = 131071",
				why: "TypeScript's maxIntegerDigits drifts from Grizzle.PgAxiom.pgNumericMaxIntegerDigits."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "export const maxFractionDigits = 16383",
				replacement: "export const maxFractionDigits = 16382",
				why: "TypeScript's maxFractionDigits drifts from Grizzle.PgAxiom.pgNumericMaxFractionDigits."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "export const maxExponent = 1_073_741_823",
				replacement: "export const maxExponent = 1_073_741_822",
				why: "TypeScript's maxExponent drifts from Grizzle.PgAxiom.pgNumericMaxExponent."
			}
		]
	}
)
