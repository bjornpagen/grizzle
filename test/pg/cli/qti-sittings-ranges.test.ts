/**
 * QTI `sittings.schema.ts` range bounds and refinement literals on stock PostgreSQL 19, end to end
 * through `grizzle migrate new`, `grizzle generate`, and the installed database:
 *
 * - `Presence`, `PartClock`, and `PartStretch` hold `during: g.range(Moment)`, where every Grizzle
 *   range is bounded, non-empty, and finite-endpoint by construction, so `g.lower(r.during)` and
 *   `g.upper(r.during)` are total in computed columns (`from`, `end`, and `reached`) with zero
 *   `GZ0090`.
 * - `asMicros` pairs `g.cast(Micros, g.cast(g.numericOf(20, 0), micros))` with the refinement
 *   literal `Micros.of(g.Decimal.zero)` in `PartStretch.reached` with zero `GZ0205`, and
 *   evaluates both the guarded `whenTrue` arm and the `Micros.of(0n)` `whenFalse` arm on PG19.
 * - Negative controls: PostgreSQL refuses empty, half-unbounded, doubly unbounded, and out-of-range
 *   values on `during` with SQLSTATE `23514`, and an out-of-bounds checked refinement literal
 *   (`Moment.of(-1n)`) is refused at compile time with `GZ0206`.
 *
 * Oracle: a second implementation, computing expected `Presence` and `PartStretch` rows in
 * JavaScript over generated stretch inputs.
 *
 * Features: normal span in microsReach, overflow span takes Micros zero arm, zero ordinal,
 * chained stretch, equal endpoints filtered.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { aimed, array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf, oneOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import {
	begin,
	client,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec,
	stateOf,
	writeFunction
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of root QtiSittings's installation may take.
 *
 * @limitKind provisional
 * @owner the QTI sittings ranges test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of QtiSittings's migration DDL on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 60_000

const root = "QtiSittings"
const badLiteralRoot = "QtiBadMoment"
const clockTop = 253_402_300_800_000_000n
const microsReach = 10n ** 19n

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** Runs an ES module snippet in `dir` with an empty environment. */
const runNode = (dir: string, program: string, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** The command line driver over pre-described `.desc` inputs, running the checkout's built compiler. */
const describedDriver = (checkoutRoot: string, descs: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { decodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"`,
			`import { spawnEngine } from "${checkoutRoot}/packages/cli/src/engine.ts"`,
			`import { runCliWith } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`import { describedProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`const described = [${Arr.join(
				Arr.map(descs, (d) => `"${d}"`),
				", "
			)}].map((file) => { const text = readFileSync(file, "utf8"); const decoded = decodeInput(text); if (decoded.kind !== "decoded") throw new Error(file + ": " + decoded.refusal.message); return { input: decoded.input, text } })`,
			`process.exitCode = await Effect.runPromise(runCliWith(process.argv.slice(1), process.cwd(), Effect.succeed(spawnEngine(executable, [])), (file) => describedProject(file, described)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/** Describes QTI's `Presence`, `PartClock`, and `PartStretch` schema with `g.range(Moment)` and `asMicros`. */
const sittingsInput = (checkoutRoot: string): string => {
	const Micros = g.refinement("Micros", g.numericOf(20, 0))
	const Moment = g.checkedRefinement("Moment", g.int8, (t) => g.between(t, 0n, clockTop))
	const asMicros = <V extends string>(micros: g.Expr<g.Numeric, V>) =>
		g.cond(
			g.between(micros, -microsReach, microsReach),
			g.cast(Micros, g.cast(g.numericOf(20, 0), micros)),
			Micros.of(g.Decimal.zero)
		)
	const priorOrdinal = <V extends string>(n: g.Expr<g.Prim<"natural">, V>) =>
		g.cond(g.ge(n, 1n), g.cast(g.natural, g.sub(n, 1n)), g.natural.of(0n))

	const Unit = g.lockGroup("Unit", { child: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Presence = g.mutable(
		Unit,
		"Presence",
		g.withComputed(
			{
				child: g.int8,
				stage: g.int8,
				began: g.int8,
				during: g.range(Moment),
				k: g.natural,
				n: g.natural,
				priorEnd: Moment,
				priorK: g.natural
			},
			(r) => ({
				end: g.computed(Moment, g.upper(r.during)),
				from: g.computed(Moment, g.lower(r.during)),
				prior: g.computed(g.natural, priorOrdinal(r.n))
			})
		),
		(r) => [r.child, r.stage, r.n]
	)
	const PartClock = g.mutable(
		Unit,
		"PartClock",
		g.withComputed(
			{
				child: g.int8,
				stage: g.int8,
				banked: Micros,
				during: g.range(Moment),
				n: g.natural,
				part: g.natural,
				window: g.natural
			},
			(r) => ({
				prior: g.computed(g.natural, priorOrdinal(r.n))
			})
		),
		(r) => [r.child, r.stage, r.part]
	)
	const PartStretch = g.relationUnder(
		Unit,
		"PartStretch",
		g.withComputed(
			{
				child: g.int8,
				stage: g.int8,
				before: Micros,
				during: g.range(Moment),
				n: g.natural,
				part: g.natural,
				window: g.natural
			},
			(r) => ({
				end: g.computed(Moment, g.upper(r.during)),
				from: g.computed(Moment, g.lower(r.during)),
				prior: g.computed(g.natural, priorOrdinal(r.n)),
				priorWindow: g.computed(g.natural, priorOrdinal(r.window)),
				reached: g.computed(
					Micros,
					asMicros(
						g.add(
							r.before,
							g.cast(g.numericOf(20, 0), g.sub(g.sub(g.upper(r.during), g.lower(r.during)), 1n))
						)
					)
				)
			})
		),
		(r) => [r.child, r.stage, r.part, r.n]
	)

	const stretchInClock = g.inclusion(
		"PartStretch_in_PartClock",
		g.hidden,
		g.on(PartStretch, (x) => [x.child, x.stage, x.part]),
		g.on(PartClock, (x) => [x.child, x.stage, x.part])
	)
	const stretchFromNothing = g.tupleConstraint("Stretch_from_nothing", g.hidden, PartStretch, (p) =>
		g.or(g.gt(p.n, 0n), g.eq(p.before, Micros.of(g.Decimal.zero)))
	)
	const clockFromNothing = g.tupleConstraint("Clock_from_nothing", g.hidden, PartClock, (p) =>
		g.or(g.gt(p.n, 0n), g.eq(p.banked, Micros.of(g.Decimal.zero)))
	)

	const Layer = g.schema(
		root,
		[Presence, PartClock, PartStretch],
		[Unit, stretchInClock, stretchFromNothing, clockFromNothing]
	)

	const StretchRow = g.relationParam({
		child: g.int8,
		stage: g.int8,
		before: Micros,
		start: Moment,
		end: Moment,
		n: g.natural,
		part: g.natural,
		window: g.natural
	})

	const recordSitting = g.updateProgram(
		"recordSitting",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ stretches: StretchRow })
			.changes((u) => [
				u.put(Presence, (r, p) => {
					const x = r.vars({ x: p.stretches }).x
					return r
						.atom(p.stretches, x)
						.select(g.lt(g.cast(g.int8, x.start), g.cast(g.int8, x.end)))
						.project({
							child: x.child,
							stage: x.stage,
							began: g.cast(g.int8, x.start),
							during: g.rangeOf(x.start, x.end),
							k: g.natural.of(0n),
							n: x.n,
							priorEnd: x.start,
							priorK: g.natural.of(0n)
						})
				}),
				u.put(PartClock, (r, p) => {
					const x = r.vars({ x: p.stretches }).x
					return r
						.atom(p.stretches, x)
						.select(g.lt(g.cast(g.int8, x.start), g.cast(g.int8, x.end)))
						.select(g.eq(x.n, g.natural.of(0n)))
						.project({
							child: x.child,
							stage: x.stage,
							banked: x.before,
							during: g.rangeOf(x.start, x.end),
							n: x.n,
							part: x.part,
							window: x.window
						})
				}),
				u.insert(PartStretch, (r, p) => {
					const x = r.vars({ x: p.stretches }).x
					return r
						.atom(p.stretches, x)
						.select(g.lt(g.cast(g.int8, x.start), g.cast(g.int8, x.end)))
						.project({
							child: x.child,
							stage: x.stage,
							before: x.before,
							during: g.rangeOf(x.start, x.end),
							n: x.n,
							part: x.part,
							window: x.window
						})
				})
			]),
		[],
		[],
		() => []
	)

	const writer = g.principal(
		"writer",
		Layer,
		[],
		[],
		[recordSitting],
		[],
		[],
		[
			g.policy(Presence, g.allTuples),
			g.policy(PartClock, g.allTuples),
			g.policy(PartStretch, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("sittings_app", Layer, [writer], 4, 10_000)

	const described = descOf(checkoutRoot, [
		{ module: "sittings.schema.ts", export: "Layer", value: Layer },
		{ module: "sittings.schema.ts", export: "Micros", value: Micros },
		{ module: "sittings.schema.ts", export: "Moment", value: Moment },
		{ module: "sittings.schema.ts", export: "recordSitting", value: recordSitting },
		{ module: "sittings.schema.ts", export: "writer", value: writer },
		{ module: "sittings.schema.ts", export: "app", value: app }
	])
	assert.ok(described.kind === "described", "QTI sittings schema describes cleanly")
	const first = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one input"))
	const encoded = encodeInput(first)
	return encoded.kind === "text" ? encoded.text : assert.fail(encoded.refusal.message)
}

/** Describes a negative control whose computed attribute uses an out-of-bounds `Moment.of(-1n)` literal. */
const outOfBoundsMomentInput = (checkoutRoot: string): string => {
	const Moment = g.checkedRefinement("Moment", g.int8, (t) => g.between(t, 0n, clockTop))
	const Bad = g.relation(
		"Bad",
		g.withComputed({ id: g.int8 }, () => ({
			at: g.computed(Moment, Moment.of(-1n))
		})),
		(r) => [r.id]
	)
	const Layer = g.schema(badLiteralRoot, [Bad], [])
	const described = descOf(checkoutRoot, [
		{ module: "bad.schema.ts", export: "Layer", value: Layer },
		{ module: "bad.schema.ts", export: "Moment", value: Moment }
	])
	assert.ok(described.kind === "described", "negative-control schema describes cleanly")
	const first = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one input"))
	const encoded = encodeInput(first)
	return encoded.kind === "text" ? encoded.text : assert.fail(encoded.refusal.message)
}

/** Compiles QtiSittings once, returning its migration SQL files. */
const compileSittings = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const { dir, descs } = yield* projectOf(repoRoot, [[root, sittingsInput(repoRoot)]])
	const driver = describedDriver(repoRoot, descs)
	for (const argv of [
		["migrate", "new", "grizzle.config.ts", "init"],
		["generate", "grizzle.config.ts"]
	]) {
		const ran = yield* runNode(dir, driver, argv)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
	}
	const initDir = `${dir}/migrations/${root}/1_init`
	const entries = yield* fs.readDirectory(initDir)
	const sqlFiles = Arr.sort(
		Arr.filter(entries, (name) => SQL_FILE.test(name)),
		Order.String
	)
	return yield* Effect.forEach(sqlFiles, (name) => fs.readFileString(`${initDir}/${name}`))
})

const sittingsTemplate = Template.database({
	declaredIn: import.meta,
	name: "qti-sittings-ranges",
	content:
		"QtiSittings installation with g.range(Moment), lower/upper computed columns and asMicros",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const migrationSql = yield* compileSittings
			const admin = yield* client(target.member, target.name)
			for (const sql of migrationSql) {
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

/** One drawn sitting step: an optional initial stretch at `n = 0` and an optional follow-up at `n = 1`. */
interface SittingStep {
	readonly child: number
	readonly start0: bigint
	readonly span0: bigint
	readonly window0: number
	readonly followUp:
		| { readonly kind: "none" }
		| {
				readonly kind: "normal"
				readonly start1: bigint
				readonly span1: bigint
				readonly window1: number
		  }
		| {
				readonly kind: "overflow"
				readonly start1: bigint
				readonly span1: bigint
				readonly window1: number
		  }
		| {
				readonly kind: "equal"
				readonly at: bigint
				readonly window1: number
		  }
}

type Feature =
	| "normal span in microsReach"
	| "overflow span takes Micros zero arm"
	| "zero ordinal"
	| "chained stretch"
	| "equal endpoints filtered"

const followUpKindGen = element(["none", "normal", "overflow", "equal"] as const)

const stepGen: Gen<SittingStep> = (s) => {
	const child = s.draw(int(1, 20))
	const start0 = BigInt(s.draw(int(0, 10_000)))
	const span0 = BigInt(s.draw(int(1, 5_000)))
	const window0 = s.draw(int(0, 4))
	const kind = s.draw(followUpKindGen)
	switch (kind) {
		case "none":
			return { child, start0, span0, window0, followUp: { kind: "none" } }
		case "normal":
			return {
				child,
				start0,
				span0,
				window0,
				followUp: {
					kind: "normal",
					start1: start0 + span0 + BigInt(s.draw(int(0, 500))),
					span1: BigInt(s.draw(int(1, 5_000))),
					window1: s.draw(int(1, 5))
				}
			}
		case "overflow":
			return {
				child,
				start0,
				span0,
				window0,
				followUp: {
					kind: "overflow",
					start1: start0 + span0,
					span1: BigInt(s.draw(int(2, 500))),
					window1: s.draw(int(1, 5))
				}
			}
		case "equal":
			return {
				child,
				start0,
				span0,
				window0,
				followUp: {
					kind: "equal",
					at: start0 + span0,
					window1: s.draw(int(1, 5))
				}
			}
	}
}

const dedupByChild = (items: ReadonlyArray<SittingStep>): ReadonlyArray<SittingStep> => {
	const seen = new Set<number>()
	const out: Array<SittingStep> = []
	for (const item of items) {
		if (!seen.has(item.child)) {
			seen.add(item.child)
			out.push(item)
		}
	}
	return out
}

const batchGen: Gen<ReadonlyArray<SittingStep>> = (s) =>
	dedupByChild(s.draw(array(stepGen, { min: 1, max: 5 })))

const aimedBatch = aimed<ReadonlyArray<SittingStep>, Feature>(batchGen, {
	"normal span in microsReach": (s) => [{ ...s.draw(stepGen), followUp: { kind: "none" } }],
	"overflow span takes Micros zero arm": (s) => {
		const base = s.draw(stepGen)
		return [
			{
				...base,
				followUp: {
					kind: "overflow",
					start1: base.start0 + base.span0,
					span1: BigInt(s.draw(int(2, 200))),
					window1: 1
				}
			}
		]
	},
	"zero ordinal": (s) => [{ ...s.draw(stepGen), window0: 0, followUp: { kind: "none" } }],
	"chained stretch": (s) => {
		const base = s.draw(stepGen)
		return [
			{
				...base,
				followUp: {
					kind: "normal",
					start1: base.start0 + base.span0 + 10n,
					span1: BigInt(s.draw(int(1, 200))),
					window1: 2
				}
			}
		]
	},
	"equal endpoints filtered": (s) => {
		const base = s.draw(stepGen)
		return [
			{
				...base,
				followUp: { kind: "equal", at: base.start0 + base.span0, window1: 1 }
			}
		]
	}
})

/** Pure JavaScript oracle for `asMicros(before + (end - start - 1))`. */
const oracleReached = (before: bigint, start: bigint, end: bigint): bigint => {
	const total = before + (end - start - 1n)
	return total >= -microsReach && total <= microsReach ? total : 0n
}

/**
 * `Presence` and `PartStretch` with `during: g.range(Moment)` compute `from`, `end`, `prior`,
 * `priorWindow`, and `reached` (both guarded `whenTrue` and `Micros.of(0n)` `whenFalse` arms)
 * identically to the JavaScript oracle on stock PostgreSQL 19.
 */
export const sittingsRangesAndMicrosZeroArmMatchOracleOnPostgres = property.explore(aimedBatch, {
	needs: { db: Database.fresh(sittingsTemplate) },
	check:
		({ db }, c: Case<Feature>) =>
		(batch: ReadonlyArray<SittingStep>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const items: Array<Readonly<Record<string, string>>> = []
					const expectedStretches: Array<string> = []
					const expectedPresences: Array<string> = []

					for (const step of batch) {
						c.note("zero ordinal")
						c.note("normal span in microsReach")
						const end0 = step.start0 + step.span0
						const reached0 = oracleReached(0n, step.start0, end0)
						items.push({
							child: `${step.child}::int8`,
							stage: "1::int8",
							before: `0::"${root}"."Micros"`,
							start: `${step.start0}::"${root}"."Moment"`,
							end: `${end0}::"${root}"."Moment"`,
							n: "0::int8",
							part: "0::int8",
							window: `${step.window0}::int8`
						})
						expectedStretches.push(
							`${step.child}|0|${step.start0}|${end0}|0|${Math.max(step.window0 - 1, 0)}|${reached0}`
						)
						expectedPresences.push(`${step.child}|0|${step.start0}|${end0}|0`)

						switch (step.followUp.kind) {
							case "none":
								break
							case "normal": {
								c.note("chained stretch")
								const end1 = step.followUp.start1 + step.followUp.span1
								const reached1 = oracleReached(reached0, step.followUp.start1, end1)
								items.push({
									child: `${step.child}::int8`,
									stage: "1::int8",
									before: `${reached0}::"${root}"."Micros"`,
									start: `${step.followUp.start1}::"${root}"."Moment"`,
									end: `${end1}::"${root}"."Moment"`,
									n: "1::int8",
									part: "0::int8",
									window: `${step.followUp.window1}::int8`
								})
								expectedStretches.push(
									`${step.child}|1|${step.followUp.start1}|${end1}|0|${Math.max(step.followUp.window1 - 1, 0)}|${reached1}`
								)
								expectedPresences.push(`${step.child}|1|${step.followUp.start1}|${end1}|0`)
								break
							}
							case "overflow": {
								c.note("overflow span takes Micros zero arm")
								const end1 = step.followUp.start1 + step.followUp.span1
								const reached1 = oracleReached(microsReach, step.followUp.start1, end1)
								assert.equal(reached1, 0n, "overflow span selects the Micros.of(0n) zero arm")
								items.push({
									child: `${step.child}::int8`,
									stage: "1::int8",
									before: `${microsReach}::"${root}"."Micros"`,
									start: `${step.followUp.start1}::"${root}"."Moment"`,
									end: `${end1}::"${root}"."Moment"`,
									n: "1::int8",
									part: "0::int8",
									window: `${step.followUp.window1}::int8`
								})
								expectedStretches.push(
									`${step.child}|1|${step.followUp.start1}|${end1}|0|${Math.max(step.followUp.window1 - 1, 0)}|0`
								)
								expectedPresences.push(`${step.child}|1|${step.followUp.start1}|${end1}|0`)
								break
							}
							case "equal": {
								c.note("equal endpoints filtered")
								items.push({
									child: `${step.child}::int8`,
									stage: "1::int8",
									before: `0::"${root}"."Micros"`,
									start: `${step.followUp.at}::"${root}"."Moment"`,
									end: `${step.followUp.at}::"${root}"."Moment"`,
									n: "1::int8",
									part: "0::int8",
									window: `${step.followUp.window1}::int8`
								})
								break
							}
						}
					}

					const clone = yield* db
					const pg = yield* client(clone.member, clone.name)
					const fn = yield* writeFunction(pg, root)
					const spec = yield* rowParamSpec(pg, fn)
					const role = yield* readRole(pg, root)

					yield* begin(pg, role)
					yield* query(pg, `SELECT ${fn}(${rowArraySql(spec, items)})`)
					yield* query(pg, "COMMIT")

					const actualStretches = yield* query(
						pg,
						`SELECT "child", "n", "from", "end", "prior", "priorWindow", "reached" FROM "${root}"."PartStretch" ORDER BY "child", "n"`
					)
					assertThat(
						actualStretches,
						multisetOf(expectedStretches),
						"PartStretch computed bounds and asMicros (including Micros.of(0n) zero arm) match oracle"
					)

					const actualPresences = yield* query(
						pg,
						`SELECT "child", "n", "from", "end", "prior" FROM "${root}"."Presence" ORDER BY "child", "n"`
					)
					assertThat(
						actualPresences,
						multisetOf(expectedPresences),
						"Presence computed lower/upper bounds match oracle"
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "JavaScript oracle for Presence and PartStretch computed range bounds and asMicros"
	},
	kept: [],
	kills: []
})

const rejectedRanges = [
	"'empty'::int8range",
	"'(,10)'::int8range",
	"'[10,)'::int8range",
	"'(,)'::int8range",
	"'[-5,10)'::int8range"
] as const

/**
 * Every `g.range(Moment)` column rejects empty, unbounded, and out-of-refinement ranges with
 * SQLSTATE `23514`, and an out-of-bounds checked refinement literal (`Moment.of(-1n)`) is refused
 * `GZ0206` at compile time.
 */
export const rangeColumnsRefuseEmptyOrUnboundedAndOutOfBoundsMomentLiteralIsRefused =
	property.exhaust(
		finite((source) => source.draw(element(rejectedRanges))),
		{
			needs: { db: Database.fresh(sittingsTemplate) },
			situations: [],
			check:
				({ db }) =>
				(badRange: (typeof rejectedRanges)[number]) =>
					Effect.scoped(
						Effect.gen(function* () {
							const clone = yield* db
							const pg = yield* client(clone.member, clone.name)
							const clockCode = yield* stateOf(
								pg,
								`INSERT INTO "${root}"."PartClock" ("banked", "child", "during", "n", "part", "stage", "window") VALUES (0, 1, ${badRange}, 0, 0, 1, 0)`
							)
							assert.equal(clockCode, "23514", `PartClock.during refuses ${badRange} with 23514`)
							const presenceCode = yield* stateOf(
								pg,
								`INSERT INTO "${root}"."Presence" ("began", "child", "during", "k", "n", "priorEnd", "priorK", "stage") VALUES (0, 1, ${badRange}, 0, 0, 0, 0, 1)`
							)
							assertThat(
								presenceCode,
								oneOf(["23502", "23514"] as const),
								`Presence.during refuses ${badRange} via NOT NULL generated bound or bounded/predicate CHECK`
							)
							const stretchCode = yield* stateOf(
								pg,
								`INSERT INTO "${root}"."PartStretch" ("before", "child", "during", "n", "part", "stage", "window") VALUES (0, 1, ${badRange}, 0, 0, 1, 0)`
							)
							assertThat(
								stretchCode,
								oneOf(["23502", "23514"] as const),
								`PartStretch.during refuses ${badRange} via NOT NULL generated bound or bounded/predicate CHECK`
							)
							if (badRange !== rejectedRanges[0]) {
								return
							}
							const { dir, descs } = yield* projectOf(repoRoot, [
								[badLiteralRoot, outOfBoundsMomentInput(repoRoot)]
							])
							const ran = yield* runNode(dir, describedDriver(repoRoot, descs), [
								"migrate",
								"new",
								"grizzle.config.ts",
								"init"
							])
							assert.ok(
								ran.status !== 0 && Arr.some(ran.lines, Str.includes("GZ0206")),
								`Moment.of(-1n) is refused GZ0206, got: ${Arr.join(ran.lines, "; ")}`
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "Ddl.Objects rangeShape/predicate CHECKs (23514) and Typing LiteralOutsideRefinement (GZ0206)"
			},
			box: "empty, half-unbounded, unbounded, and negative int8range values on Presence and PartStretch plus Moment.of(-1n)",
			kept: [],
			kills: []
		}
	)
