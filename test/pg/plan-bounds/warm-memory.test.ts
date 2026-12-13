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
 * The bound is a ratchet over what grizzle's statements and bodies decide, the contexts of the session's plans and
 * compiled bodies (`planContexts`): each name holds exactly the contexts `held` states, one a statement prepared, a
 * body compiled or an expression planned, so a landing that adds one fails here, and one that removes some states its
 * new count in the same commit; one whose new plan the session needs states its count too, its commit naming the plan
 * and why no form plans fewer. A bound derived from the members' first plans (program/planned.ts coldPlans) counts
 * every expression a body holds, so it would grow with a statement drawn and never read, which this count refuses
 * (test/unit/physical/judge-settings.test.ts holds that every setting the judge sets is read). Counts, never bytes: a
 * context's bytes move between runs of one case by tens of bytes (the installation's generated name in each body's text
 * and plan, a catalog cache an autovacuum invalidates rebuilt at another size), so the bytes of every context count
 * toward the target, read whole each run, and the text each plan holds is test/types/examples/served-bytes.test.ts's to
 * hold. The probe's own body and its statement are among the contexts, the same at every run.
 *
 * Box: one case, warm-memory.fixtures.ts widestPlan, every call of its login's workload (callsOf) on one session.
 *
 * Oracle: PostgreSQL's pg_backend_memory_contexts, read by the backend that ran the calls.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import { borrowFunctionDdl } from "#compiler/write/borrow/function.ts"
import { borrowStatementsName, warmedMemory, widestPlan } from "#test/pg/plan-bounds/warm-memory.fixtures.ts"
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

/** How many of each of `planContexts` the case's warmed session holds, at the commit that stated it. */
const held: { readonly [N in (typeof planContexts)[number]]: number } = {
	CachedExpression: 1,
	CachedPlan: 234,
	CachedPlanQuery: 234,
	CachedPlanSource: 234,
	"PL/pgSQL function": 27,
	"SPI Plan": 217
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
				const contexts = yield* warmedMemory(widestPlan)
				const total = Arr.reduce(contexts, 0, (n, c) => n + c.total)
				const measured = Rec.fromEntries(
					Arr.map(planContexts, (name) => {
						const named = Arr.filter(contexts, (c) => c.name === name)
						return [name, Arr.reduce(named, 0, (n, c) => n + c.contexts)] as const
					})
				)
				const shares = Arr.join(
					Arr.map(
						contexts,
						(c) => `${c.name} ${String(c.contexts)} ${String(c.total)}/${String(c.used)}`
					),
					"; "
				)
				assert.ok(
					total <= target,
					`a warmed session holds ${String(total)} bytes, past the target of ${String(target)}: ${shares}`
				)
				/** The statements the borrow function's body runs, each one plan a session holds of it, derived from its body. */
				const [borrowFunction] = borrowFunctionDdl("s")
				const borrowBody = borrowFunction.body
				const borrowStatements = "declare" in borrowBody ? borrowBody.body.length : 1
				const borrowHeld = Arr.reduce(
					Arr.filter(contexts, (c) => c.name === borrowStatementsName),
					0,
					(n, c) => n + c.contexts
				)
				assert.ok(
					borrowHeld <= borrowStatements,
					`a warmed session holds ${String(borrowHeld)} plans of the borrow function, past the ${String(borrowStatements)} statements of its body: a borrow plans its decision as one statement over its kinds, never a plan for each step of it`
				)
				assert.deepEqual(
					measured,
					held,
					`a warmed session holds ${Formatter.format(measured)} plan contexts where \`held\` states ${Formatter.format(held)}: a count moves only with a plan the session needs, named in its commit, and \`held\` with it: ${shares}`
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
			why: "A session plans each statement for its first values, a custom plan it frees, where it kept one generic plan: the session holds fewer CachedPlan contexts than `held` states."
		},
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\tconst tablesCleared = isNonEmpty(tables) ? capturesCleared(settings) : []\n",
			replacement:
				"\tconst tablesCleared = [...(isNonEmpty(tables) ? capturesCleared(settings) : []), ...tables.flatMap((t) => settingsSet([clearedSetting(settingName(settings, judgeSuffixes.count(tagNumber(t))))]))]\n",
			why: "The judge sets back each table's count by its own name besides its clearing, a plan for each table it walks: the session holds more plans than `held` states."
		}
	]
})
