/**
 * A warmed session of a login holds no more memory than its bound (SLA H-4, <= 64 MB a warmed backend): the contexts
 * a backend keeps between its calls once each of its login's calls ran on it once, the plans of every statement it
 * prepared (CachedPlanSource, CachedPlanQuery, CachedPlan), each PL/pgSQL body it compiled and the plans of its
 * expressions (PL/pgSQL function, SPI Plan) and the catalog caches of the relations and types they read
 * (CacheMemoryContext and its children), as pg_backend_memory_contexts states them of the backend itself
 * (planned-queries.fixtures.ts warmedMemory).
 *
 * The bound from first principles: a session holds the generic plan of each statement it ran and the compiled body of
 * each function it ran, once each, for its life (plan_cache_mode force_generic_plan), and the catalog entries of what
 * they read: a few kilobytes a plan, of trees that grow with a statement's nesting and never with rows; so tens of
 * megabytes for the thousands of plans a login of qti-pie's size makes, a few for this case's. H-4's 64 MB is the share
 * of a 128 GiB primary's memory a connection takes at the 50k tier's connections (research/n-pm/slas.md H-4); qti-pie's
 * result login held 201 to 227 MiB (N-PM-LOAD section 9), 179 MiB of it plans.
 *
 * Each name of `planContexts` holds exactly the contexts the session's calls as they ran derive (`derived`): what the
 * planned graph's realized walk of each call, in order on one session, leaves it holding (engine program/planned.ts
 * realizedPlans: each PL/pgSQL body compiled, each expression of each planned, each SQL function's and foreign key's
 * statements), a refused call's to the refusal its ErrorResponse names, and each statement its session prepared. So a
 * landing that makes a session plan or compile more moves the derivation and the measure together, and one whose walk
 * misses a plan, or counts one PostgreSQL never makes, fails here. Counts, never bytes: a context's bytes move between
 * runs of one case by tens of bytes (the installation's generated name in each body's text and plan, a catalog cache an
 * autovacuum invalidates rebuilt at another size), so the bytes of every context count toward the target, read whole
 * each run, and the text each plan holds is test/types/examples/served-bytes.test.ts's to hold.
 *
 * Box: one case, warm-memory.fixtures.ts widestPlan, every call of its login's workload (callsOf) on one session.
 *
 * Oracle: PostgreSQL's pg_backend_memory_contexts, read by the backend that ran the calls.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Record as Rec } from "effect"
import type { RealizedPlans } from "#compiler/plan/migration.ts"
import { warmedMemory, widestPlan } from "#test/pg/plan-bounds/warm-memory.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * The most a warmed backend holds, SLA H-4's per-backend budget.
 *
 * @limitKind derived
 * @owner SLA H-4, private memory per warmed backend
 * @unit bytes
 * @scope the contexts one backend keeps between its calls
 * @derivation research/n-pm/slas.md H-4: 25% of a 128 GiB primary over the 50k tier's ~700 open connections, 46 MB,
 *   stated as 64 MB at every tier
 */
const target = 64 * 10 ** 6

/**
 * The contexts that hold a session's plans and compiled bodies (plancache.c CreateCachedPlan, CompleteCachedPlan,
 * BuildCachedPlan, CachedExpression; pl_comp.c's PL/pgSQL function; spi.c's SPI Plan): what the statements grizzle
 * compiles decide, at the size their parse trees, queries and plans take.
 */
const planContexts = [
	"CachedExpression",
	"CachedPlan",
	"CachedPlanQuery",
	"CachedPlanSource",
	"PL/pgSQL function",
	"SPI Plan"
] as const

/**
 * How many of each of `planContexts` a warmed session holds, derived from what its calls ran (`realized`, engine
 * program/planned.ts realizedPlans) and the statements its session prepared (`prepared`): a PL/pgSQL function context
 * for each body it compiled (pl_comp.c plpgsql_compile); an SPI Plan for each expression of each it planned
 * (pl_exec.c exec_prepare_plan, SPI_keepplan) and each query of a foreign key's check it ran (ri_triggers.c
 * ri_PlanCheck, SPI_keepplan); a CachedPlanSource, its CachedPlanQuery and its CachedPlan, generic under
 * plan_cache_mode force_generic_plan, for each of those, each statement of an SQL function it ran (functions.c
 * init_sql_fcache, SaveCachedPlan) and each statement it prepared (postgres.c exec_parse_message); and the one cast
 * expression its writes' PL/pgSQL casts make.
 */
const derived = (
	realized: Extract<RealizedPlans, { readonly kind: "counted" }>,
	prepared: number
): { readonly [N in (typeof planContexts)[number]]: number } => {
	const sum = (values: Iterable<number>): number => Num.sumAll(values)
	const sites = sum(Arr.map([...realized.sites.values()], (s) => s.size))
	const keys = sum(realized.keyPlans.values())
	const cached = sites + keys + sum(realized.functionPlans.values()) + prepared
	return {
		CachedExpression: 1,
		CachedPlan: cached,
		CachedPlanQuery: cached,
		CachedPlanSource: cached,
		"PL/pgSQL function": realized.compiled.size,
		"SPI Plan": sites + keys
	}
}

const widest: Gen<"widest"> = (source) => source.draw(element(["widest"] as const))

export const aWarmedSessionHoldsNoMoreThanItsBound = property.exhaust(finite(widest), {
	box: "warm-memory.fixtures.ts widestPlan, every call of its login on one session",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [],
	check:
		({ substrate }) =>
		() =>
			Effect.gen(function* () {
				const warmed = yield* warmedMemory(widestPlan)
				const contexts = warmed.held
				const total = Arr.reduce(contexts, 0, (n, c) => n + c.total)
				const measured = Rec.fromEntries(
					Arr.map(planContexts, (name) => [name, Arr.filter(warmed.plans, (c) => c.name === name).length] as const)
				)
				const shares = Arr.join(
					Arr.map(
						contexts,
						(c) => `${c.name} ${String(c.contexts)} ${String(c.total)}/${String(c.used)}`
					),
					"; "
				)
				const realized = warmed.realized
				if (realized.kind !== "counted") {
					return assert.fail(`the session's calls are no count's: ${Formatter.format(realized)}`)
				}
				const expected = derived(realized, warmed.prepared.size)
				assert.ok(
					total <= target,
					`a warmed session holds ${String(total)} bytes, past the target of ${String(target)}: ${shares}`
				)
				assert.deepEqual(
					measured,
					expected,
					`a warmed session holds ${Formatter.format(measured)} plan contexts where its calls as they ran derive ${Formatter.format(expected)}: ${shares}`
				)
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_backend_memory_contexts, read by the backend that ran every call of the case's login"
	},
	show: Formatter.format,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/startup.ts",
			original: '\tvalue: "force_generic_plan"\n',
			replacement: '\tvalue: "auto"\n',
			why: "A session plans each statement for its first values, a custom plan it frees, where it kept one generic plan: the session holds fewer CachedPlan contexts than its calls derive."
		},
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: '\t\tif (run.end.kind === "raises") {\n\t\t\tsteps.push({\n',
			replacement: '\t\tif (run.end.kind === "continues") {\n\t\t\tsteps.push({\n',
			why: "A RAISE's options plan nothing: the refused delete's probe of olds plans its four options as it raises, an SPI Plan each that outlives the call's ROLLBACK, which the derivation leaves out."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\t\t\tif (trigger.fires === "deferred") {\n',
			replacement: '\t\t\tif (trigger.fires === "immediate") {\n',
			why: "Deferred triggers fire at their write and immediate ones wait for COMMIT: the refused delete's row probe of olds refuses before its statement's capture runs, so the derivation leaves out the capture's body, which PostgreSQL compiled and planned."
		}
	]
})
