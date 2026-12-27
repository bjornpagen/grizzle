/**
 * End-to-end PG19 + served HTTP route proof for numeric HTTP query-parameter defaults
 * (`compiler/src/Grizzle/Check/Access.idr` `queryDefaultValid` and `packages/edge/src/serve.ts` `queryMembers`):
 *
 * - Property: lawful numeric query defaults — including exponents with leading zeros (`1e00000000001`), zero mantissas
 *   with huge exponents (`0e147456`, `0e1073741823`), cancelling mantissa/exponent (`0.<16384 zeros>1e147456`), and
 *   exponent-shifted `numeric(5, 2)` defaults (`15e-1`) — compile, migrate on PostgreSQL 19, and answer `200` with
 *   PostgreSQL's canonical value when the HTTP request omits the query parameter.
 * - Property: out-of-range numeric query defaults (`1e131072`, `1e-16384`, `0e1073741824`, `0.<16384 zeros>1e147457`,
 *   `1<131072 zeros>` on `g.integral`, and `1000` / `1.005` on `g.numericOf(5, 2)`) are refused at compile time with
 *   `GZ0102` at the default node, never compiling into a route that fails with HTTP 400 on every request omitting the
 *   parameter.
 *
 * Oracle: live HTTP serving through `packages/edge/src/host.ts` (`handlerOf`) backed by PostgreSQL 19.
 */

import { maxExponent, maxFractionDigits, maxIntegerDigits } from "@bjornpagen/grizzle-text/decimal"
import { isArray, isObject, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the generated-module numeric-query-defaults test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-numeric-query-defaults",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "NumericRoutes"

type DefaultCaseKind =
	| "numeric default 1e00000000001 serves 200 as 10"
	| "numeric default 0e147456 serves 200 as 0"
	| "numeric default 0e1073741823 serves 200 as 0"
	| "numeric(5,2) default 15e-1 serves 200 as 1.50"
	| "numeric(5,-2) default 12345e2 serves 200 as 1234500"
	| "numeric default 1e131072 refused GZ0102"
	| "numeric default 1e-16384 refused GZ0102"
	| "numeric default 0e1073741824 refused GZ0102"
	| "integral default 10^131072 refused GZ0102"
	| "numeric(5,2) default 1000 refused GZ0102"
	| "numeric(5,2) default 1.005 refused GZ0102"
	| "numeric(5,2) default 0.000 refused GZ0102"

const defaultCases: ReadonlyArray<DefaultCaseKind> & { readonly 0: DefaultCaseKind } = [
	"numeric default 1e00000000001 serves 200 as 10",
	"numeric default 0e147456 serves 200 as 0",
	"numeric default 0e1073741823 serves 200 as 0",
	"numeric(5,2) default 15e-1 serves 200 as 1.50",
	"numeric(5,-2) default 12345e2 serves 200 as 1234500",
	"numeric default 1e131072 refused GZ0102",
	"numeric default 1e-16384 refused GZ0102",
	"numeric default 0e1073741824 refused GZ0102",
	"integral default 10^131072 refused GZ0102",
	"numeric(5,2) default 1000 refused GZ0102",
	"numeric(5,2) default 1.005 refused GZ0102",
	"numeric(5,2) default 0.000 refused GZ0102"
]

interface RouteSpec {
	readonly paramExpr: string
	readonly defaultText: string
	readonly expect:
		| { readonly tag: "served"; readonly expectedJsonText: string }
		| { readonly tag: "refused"; readonly boundText: string }
}

const specFor = (kind: DefaultCaseKind): RouteSpec => {
	switch (kind) {
		case "numeric default 1e00000000001 serves 200 as 10":
			return {
				paramExpr: "g.numeric",
				defaultText: "1e00000000001",
				expect: { tag: "served", expectedJsonText: "10" }
			}
		case "numeric default 0e147456 serves 200 as 0":
			return {
				paramExpr: "g.numeric",
				defaultText: "0e147456",
				expect: { tag: "served", expectedJsonText: "0" }
			}
		case "numeric default 0e1073741823 serves 200 as 0":
			return {
				paramExpr: "g.numeric",
				defaultText: "0e1073741823",
				expect: { tag: "served", expectedJsonText: "0" }
			}
		case "numeric(5,2) default 15e-1 serves 200 as 1.50":
			return {
				paramExpr: "g.numericOf(5, 2)",
				defaultText: "15e-1",
				expect: { tag: "served", expectedJsonText: "1.50" }
			}
		case "numeric(5,-2) default 12345e2 serves 200 as 1234500":
			return {
				paramExpr: "g.numericOf(5, -2)",
				defaultText: "12345e2",
				expect: { tag: "served", expectedJsonText: "1234500" }
			}
		case "numeric default 1e131072 refused GZ0102":
			return {
				paramExpr: "g.numeric",
				defaultText: `1e${String(maxIntegerDigits)}`,
				expect: { tag: "refused", boundText: String(maxIntegerDigits) }
			}
		case "numeric default 1e-16384 refused GZ0102":
			return {
				paramExpr: "g.numeric",
				defaultText: `1e-${String(maxFractionDigits + 1)}`,
				expect: { tag: "refused", boundText: String(maxFractionDigits) }
			}
		case "numeric default 0e1073741824 refused GZ0102":
			return {
				paramExpr: "g.numeric",
				defaultText: `0e${String(maxExponent + 1)}`,
				expect: { tag: "refused", boundText: String(maxExponent) }
			}
		case "integral default 10^131072 refused GZ0102":
			return {
				paramExpr: "g.integral",
				defaultText: `1${Str.repeat(maxIntegerDigits)("0")}`,
				expect: { tag: "refused", boundText: String(maxIntegerDigits) }
			}
		case "numeric(5,2) default 1000 refused GZ0102":
			return {
				paramExpr: "g.numericOf(5, 2)",
				defaultText: "1000",
				expect: { tag: "refused", boundText: "1000" }
			}
		case "numeric(5,2) default 1.005 refused GZ0102":
			return {
				paramExpr: "g.numericOf(5, 2)",
				defaultText: "1.005",
				expect: { tag: "refused", boundText: "1.005" }
			}
		case "numeric(5,2) default 0.000 refused GZ0102":
			return {
				paramExpr: "g.numericOf(5, 2)",
				defaultText: "0.000",
				expect: { tag: "refused", boundText: "0.000" }
			}
	}
}

const schemaSource = (spec: RouteSpec): string =>
	Arr.join(
		[
			`import * as g from "@bjornpagen/grizzle/schema"`,
			`const Item = g.relation("Item", { id: g.int8 }, (r) => [r.id])`,
			`const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)`,
			`export const ${root} = g.schema("${root}", [Item], [Session])`,
			`export const echoAmount = g`,
			`  .query("echoAmount", ${root})`,
			`  .params({ amount: ${spec.paramExpr} })`,
			`  .rule((r, p) => {`,
			`    return r.atom(Item, { id: g.int8.of(1n) }).project({ id: g.int8.of(1n), amount: p.amount })`,
			`  })`,
			`export const reader = g.principal("reader", ${root}, [Session], [echoAmount], [], [], [], [g.policy(Item, g.allTuples)], [], [])`,
			`export const app = g.loginRole("app", ${root}, [reader], 4, 2_000)`,
			`export const api = g.http("api", ${root}, app, reader, [`,
			`  g.route(g.GET, echoAmount, () => ["api", "amount"]).query((p) => [g.queryDefault(p.amount, "${spec.defaultText}")])`,
			`])`
		],
		"\n"
	)

const agentProgram = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./numeric.schema.g.js"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const pools = kept(Layer.merge(NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "numeric-defaults" }), noSqlTools))`,
			`const handler = handlerOf([M.appEndpoints], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })`,
			`const payload = principalPayload(jsonObject([["sub", "user_reader"]]), [])`,
			`const serving = {`,
			`  sessions: {`,
			`    endpoint: (_req, decode) => Effect.succeed(decode(payload)),`,
			`    mcp: () => Effect.succeed(payload)`,
			`  },`,
			`  authorizedParties: [],`,
			`  provide: (self, slaMillis) => pools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`  onCommit: { tag: "None" }`,
			`}`,
			`const res = await handler(new Request("https://edge.invalid/api/amount", { method: "GET" }), serving)`,
			`const text = await res.text()`,
			`console.log(JSON.stringify({ status: res.status, text }))`,
			`await pools.dispose()`
		],
		"\n"
	)

const parseAgentOutput = (raw: string): { readonly status: number; readonly text: string } => {
	const parsed = readJson(raw)
	assert.equal(parsed.tag, "Read", `agent printed JSON: ${raw}`)
	if (parsed.tag !== "Read" || !isObject(parsed.value)) {
		return assert.fail(`unexpected agent output: ${raw}`)
	}
	const statusNode = parsed.value.members.get("status")
	const textNode = parsed.value.members.get("text")
	const status =
		statusNode !== undefined && typeof statusNode === "object" && statusNode.tag === "JsonNumber"
			? Number(statusNode.text)
			: assert.fail(`missing numeric status: ${raw}`)
	const text = typeof textNode === "string" ? textNode : assert.fail(`missing text: ${raw}`)
	return { status, text }
}

const firstRowAmountText = (bodyText: string): string => {
	const parsed = readJson(bodyText)
	assert.equal(parsed.tag, "Read", `response body is JSON: ${bodyText}`)
	if (parsed.tag !== "Read" || !isArray(parsed.value)) {
		return assert.fail(`expected JSON array body: ${bodyText}`)
	}
	const first = parsed.value.items[0]
	if (first === undefined || !isObject(first)) {
		return assert.fail(`expected one row in body: ${bodyText}`)
	}
	const amount = first.members.get("amount")
	if (amount !== undefined && typeof amount === "object" && amount.tag === "JsonNumber") {
		return amount.text
	}
	return assert.fail(`expected JsonNumber amount in body: ${bodyText}`)
}

const serveCase = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	kind: DefaultCaseKind
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-numdef-" })
			const spec = specFor(kind)
			yield* fs.writeFileString(`${dir}/numeric.schema.ts`, schemaSource(spec))
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				Arr.join(
					[
						`import type * as gConfig from "@bjornpagen/grizzle"`,
						`export default { modules: ["numeric.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
					],
					"\n"
				)
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])

			if (spec.expect.tag === "refused") {
				if (drafted.status === 0) {
					const generated = yield* run(["generate", "grizzle.config.ts"])
					assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
					const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
					assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
					const out = yield* node(
						dir,
						agentProgram(checkoutRoot),
						[],
						member,
						database,
						asSuperuser
					)
					assert.equal(out.status, 0, `agent: ${Arr.join(out.lines, "; ")}`)
					const lastLine = Option.getOrElse(Arr.last(out.lines), () =>
						assert.fail("agent printed no line")
					)
					const served = parseAgentOutput(lastLine)
					assert.fail(
						`${kind}: compiler wrongly accepted out-of-range query default; served GET /api/amount failed with HTTP ${String(served.status)} body=${served.text}`
					)
				}
				const { boundText } = spec.expect
				const hit = Arr.findFirst(
					drafted.lines,
					(line) => Str.includes("GZ0102")(line) && Str.includes(boundText)(line)
				)
				assert.ok(
					Option.isSome(hit),
					`${kind}: expected GZ0102 naming ${boundText}, got ${Arr.join(drafted.lines, "; ")}`
				)
				return
			}

			assert.equal(drafted.status, 0, `${kind}: migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `${kind}: generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `${kind}: migrate: ${Arr.join(applied.lines, "; ")}`)
			const seeded = yield* node(
				dir,
				`import pg from "pg"; const c = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: process.env.PGUSER, database: process.env.PGDATABASE }); await c.connect(); await c.query('INSERT INTO "${root}"."Item" ("id") VALUES (1)'); await c.end();`,
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(seeded.status, 0, `seed row: ${Arr.join(seeded.lines, "; ")}`)
			const out = yield* node(dir, agentProgram(checkoutRoot), [], member, database, asSuperuser)
			assert.equal(out.status, 0, `${kind}: agent: ${Arr.join(out.lines, "; ")}`)
			const lastLine = Option.getOrElse(Arr.last(out.lines), () =>
				assert.fail("agent printed no line")
			)
			const served = parseAgentOutput(lastLine)
			assert.equal(served.status, 200, `${kind}: HTTP status (body=${served.text})`)
			assert.equal(
				firstRowAmountText(served.text),
				spec.expect.expectedJsonText,
				`${kind}: served amount matches PostgreSQL canonical value`
			)
		})
	)

export const numericHttpQueryDefaultsMatchPostgresAndAreCheckedAtCompileTime = property.exhaust(
	finite((source) => source.draw(element(defaultCases))),
	{
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: [...defaultCases] satisfies ReadonlyArray<Reached<DefaultCaseKind>>,
		check:
			({ checkout, db }, c: Case<DefaultCaseKind>) =>
			(kind) =>
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const clone = yield* db
					yield* Effect.ensuring(
						serveCase(checkoutRoot, clone.member, clone.name, kind),
						dropRoles(clone.member, clone.name, root)
					)
					c.note(kind)
				}),
		oracle: {
			kind: "specification",
			name: "packages/edge/src/serve.ts queryMembers + packages/run/src/kit.ts Decimal.fromText/fitsNumeric + live PostgreSQL 19"
		},
		box: "lawful and out-of-range numeric, integral, and numeric(5,2) HTTP query defaults served end-to-end on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
