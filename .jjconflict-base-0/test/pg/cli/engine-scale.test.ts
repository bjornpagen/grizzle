/**
 * The engine's cost per declaration, held to its bound: a generate request of `n` queries over `n` relations, each
 * query reading its own relation parameter (v1's shape, carried by the importer), answered by the engine the Idris gate
 * built in the checkout (compiler/compile/build/exec/grizzle-compile), its user CPU read from the kernel's account of
 * the waited child (/proc/self/stat cutime).
 *
 * The bound from first principles: checking and lowering a query is linear in its size, and resolving a name is one
 * map lookup, O(log N) over the schema's N declarations, so a request's cost is O(L log N) over its L lookups:
 * milliseconds a query. Each case is held to a time per query, and the larger request to near-linear growth over the
 * smaller one (100 to 200, 400 to 800), so a pass that rebuilds the env per call (Check.Catalogue's envOf before
 * 2026-12-15: 278 million relation signatures rebuilt at 800 queries), a pass that refolds the schema per lookup (Check.Resolve's NameTable before 2026-12-15: 238 million
 * map inserts on QTI's TimebackLists) or counts a byte budget in unary (Emit.Codecs maxBodyBytes' Nat division of a
 * 2^30-byte budget: 24 s for one query) fails.
 *
 * It runs a build output no checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, the bound above.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { exchange } from "#cli/engine.ts"

/**
 * The user CPU one query of the request may cost the engine.
 *
 * @limitKind measured
 * @owner the engine's scale law (test/pg/cli/engine-scale.test.ts)
 * @unit milliseconds of the engine's user CPU per query of the request
 * @scope one engine answer of a generate request of `n` queries over `n` relations
 * @evidence 150, 510 and 940 ms of user CPU for 1, 100 and 200 queries at next e9680236 with the NameTable and unary
 *   division fixed (24,090 ms for one query before them), read by /proc/self/stat cutime around the engine's run
 * @observed 2026-12-15
 * @environment metis-box, 64 arm64 CPUs, load ~50
 * @decision about ten times the measure per query, the cache contention a loaded machine adds to user CPU (the testing
 *   library's cpu.ts: 3.6 times), far below the unary division's seconds a query
 * @revalidate the engine gains a pass over every declaration per query, or the request's shape changes
 */
const perQueryMillis = 50

/**
 * How much more one request of twice the queries may cost than the smaller: near-linear growth.
 *
 * @limitKind measured
 * @owner the engine's scale law (test/pg/cli/engine-scale.test.ts)
 * @unit the ratio of user CPU, 200 queries over 100 and 800 over 400
 * @scope two pairs of engine answers of one shape, 100 and 200 queries, 400 and 800
 * @evidence 780 / 460 = 1.7 and 3,440 / 1,730 = 2.0 with the env stored in CheckedSchema (10,680 / 2,300 = 4.6 before
 *   it, envOf rebuilt per call); a quadratic pass gives 4
 * @observed 2026-12-15
 * @environment metis-box, 64 arm64 CPUs, load ~50
 * @decision between linear (2) and quadratic (4), with room for the request's fixed cost and the machine's noise
 * @revalidate the request's shape changes
 */
const doublingRatio = 3

/** v1's one-layer installation of `n` relations and `n` queries, each reading its relation parameter `rows`. */
const dumpOf = (n: number): string => {
	const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	const rows = `{"kind":"param","name":"rows","heading":{"a":{"kind":"pg","type":"int8"}}}`
	const relations = Arr.join(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		Array.from({ length: n }, (_, i) => `{"kind":"relation","name":"R${String(i)}","fields":{"a":${field}},"primaryKey":["a"]}`),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		Array.from(
			{ length: n },
			(_, i) =>
				`{"kind":"relation","name":"R${String(i)}","fields":{"a":${field}},"primaryKey":["a"]}`
		),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		","
	)
	const programs = Arr.join(
		Array.from(
			{ length: n },
			(_, i) =>
				`"q${String(i)}":{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${rows},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}]}}}`
		),
		","
	)
	return `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[${relations}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{${programs}}}}]}]}`
}

/** The generate request of the installation of `n` queries, as the command line writes it. */
const requestOf = (n: number): string => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	const [imported] = importRoots(defined(Option.getOrUndefined(parseJson(dumpOf(n))), "the dump is JSON"))
=======
	const [imported] = importRoots(
		defined(Option.getOrUndefined(parseJson(dumpOf(n))), "the dump is JSON")
	)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const [imported] = importRoots(
		defined(Option.getOrUndefined(parseJson(dumpOf(n))), "the dump is JSON")
	)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const [imported] = importRoots(
		defined(Option.getOrUndefined(parseJson(dumpOf(n))), "the dump is JSON")
	)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const only = defined(imported, "one root")
	assert.deepEqual(
		Arr.map(only.gaps, (g) => g.construct),
		[],
		"the installation imports whole"
	)
	const written = encodeInput(only.input)
	const input = written.kind === "text" ? written.text : assert.fail(written.refusal.message)
	return requestLine({
		kind: "generate",
		installations: [
			{ input, history: { kind: "fresh" }, planAdvice: "off", installer: "bootstrapSuperuser" }
		]
	})
}

/** This process's waited children's user CPU, in milliseconds (/proc/self/stat cutime, in ticks of 10 ms). */
const childrenUserMillis = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const stat = yield* fs.readFileString("/proc/self/stat")
	const fields = Str.split(" ")(Arr.lastNonEmpty(Str.split(") ")(stat)))
	return Number(fields[13] ?? "0") * 10
})

/** Whether the engine generated the request of `n` queries, and its user CPU. */
const answered = (checkoutRoot: string, n: number) =>
	Effect.gen(function* () {
		const request = requestOf(n)
		const before = yield* childrenUserMillis
		const answer = yield* exchange(
			{ executable: `${checkoutRoot}/compiler/compile/build/exec/grizzle-compile`, args: [] },
			request
		)
		const after = yield* childrenUserMillis
		return { generated: answer.kind === "generated", spent: after - before }
	})

/** The engine answers a request of `n` queries within its time per query, and twice the queries in near-linear time. */
export const theEngineCostsLinearTimeAQuery = property.exhaust(
	finite((source) => source.draw(element(["100 and 200 queries"] as const))),
	{
		needs: { checkout: Checkout.dir },
		situations: [],
		check:
			({ checkout }) =>
			() =>
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					for (const [smaller, larger] of [
						[100, 200],
						[400, 800]
					] as const) {
						const small = yield* answered(checkoutRoot, smaller)
						const large = yield* answered(checkoutRoot, larger)
						for (const [n, run] of [
							[smaller, small],
							[larger, large]
						] as const) {
							assert.ok(run.generated, `the request of ${String(n)} queries is generated`)
							assert.ok(
								run.spent <= n * perQueryMillis,
								`${String(n)} queries cost ${String(run.spent)} ms of user CPU, past ${String(perQueryMillis)} ms a query`
							)
						}
						assert.ok(
							large.spent <= doublingRatio * Math.max(small.spent, 10),
							`${String(larger)} queries cost ${String(large.spent)} ms against ${String(small.spent)} ms for ${String(smaller)}, past ${String(doublingRatio)} times`
						)
					}
				}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		oracle: { kind: "specification", name: "the engine's bound: O(L log N) lookups, milliseconds a query" },
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		oracle: {
			kind: "specification",
			name: "the engine's bound: O(L log N) lookups, milliseconds a query"
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		box: "one-layer installations of 100, 200, 400 and 800 queries, each over its relation parameter",
		kept: [],
		kills: []
	}
)
