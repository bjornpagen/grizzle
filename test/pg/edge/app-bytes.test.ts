/**
 * An MCP App's built document crosses describe, the engine and the edge byte for byte, through the public command line:
 * app.schema.ts (a bundle whose regular expression classes spell U+F900 and the U+2000 quads, as metis's Rolldown
 * output does, so it is not NFC) drafted and generated with the checkout's engine, then its generated module mounted by
 * the edge and its view read over MCP (resources/read) as a host reads it.
 *
 * What it holds: the description holds the document as its bytes' one base64 spelling (the JSON reader's NFC rule for
 * strings never reads it, so describe no longer refuses it GZ0001); the generated module prints those bytes' base64
 * and their SHA-256; and the edge serves exactly the bundle's bytes: the UTF-8 of the text resources/read answers is
 * the bundle, byte-identical, whose SHA-256 is the one the module carries.
 *
 * It runs the engine built in the checkout (compiler/compile/build/exec/grizzle-compile).
 *
 * Oracle: the bundle's bytes (TextEncoder of its text) and their SHA-256 (packages/text sha256), compared byte for byte.
 * Its kills are packages/edge/test/document.test.ts's: the kill runner's trees hold no built engine.
 */

import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { isArray, isObject, type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"
import { bundle } from "#test/pg/edge/app.schema.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the generated-module app document test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-app-bytes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Shop"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(`${checkoutRoot}/test/pg/edge/app.schema.ts`, `${dir}/app.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as g from "@bjornpagen/grizzle"`,
				`export default { modules: ["app.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies g.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The host: the generated module's login `app` mounted by the edge's handler, its caller any verified payload (the
 * viewer states no claims), then resources/list and resources/read of its one view, MCP 2026-07-28; printed as one JSON
 * line: the module's document as printed, and the read's answer.
 */
const hostProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as M from "./app.schema.g.js"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const uri = "https://door.example/m/mcp"`,
			`const handler = handlerOf([M.appEndpoints], {}, { authorizationServer: "https://clerk.door.example", endpoints: { door: { uri, scopes: ["profile"] } } })`,
			`const payload = principalPayload(jsonObject([["sub", "user_2app"]]), [])`,
			`const serving = { sessions: { endpoint: () => Effect.succeed(payload), mcp: () => Effect.succeed(payload) }, authorizedParties: [], provide: (self) => self.pipe(Effect.orDie) }`,
			`const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} }`,
			`const ask = async (method, name, params) => { const r = await handler(new Request(uri, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(name === "" ? {} : { "mcp-name": name }) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }) }), serving); return new Uint8Array(await r.arrayBuffer()) }`,
			`const listed = JSON.parse(new TextDecoder().decode(await ask("resources/list", "", {})))`,
			`const view = listed.result.resources.find((r) => r.uri.endsWith("/view")).uri`,
			`const read = await ask("resources/read", view, { uri: view })`,
			`const printed = M.appEndpoints.mcp[0].resources.find((r) => r.kind === "app").html`,
			`console.log(JSON.stringify({ printed, read: read.toBase64() }))`
		],
		"\n"
	)

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, value, (v, key) =>
		typeof key === "number"
			? isArray(v)
				? (v.items[key] ?? false)
				: false
			: isObject(v)
				? (v.members.get(key) ?? false)
				: false
	)

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-app-bytes-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				generated.status,
				0,
				`generate describes and compiles a document that is not NFC: ${Arr.join(generated.lines, "; ")}`
			)
			const hosted = yield* node(dir, hostProgram(checkoutRoot), [], member, database, asSuperuser)
			assert.equal(hosted.status, 0, `the host: ${Arr.join(hosted.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(hosted.lines).pipe(Option.getOrElse(() => "")),
				"the host's answer"
			)
			const printed = at(answer, "printed")
			assert.equal(
				textOf(at(printed, "base64")),
				bundle.toBase64(),
				"the generated module prints the bundle's bytes"
			)
			assert.equal(textOf(at(printed, "sha256")), sha256(bundle).toHex(), "beside their SHA-256")
			const read = jsonOf(
				utf8Text(Uint8Array.fromBase64(textOf(at(answer, "read")))) ??
					assert.fail("resources/read must return UTF-8"),
				"resources/read's answer"
			)
			const served = new TextEncoder().encode(textOf(at(read, "result", "contents", 0, "text")))
			assert.equal(
				served.toBase64(),
				bundle.toBase64(),
				`the edge serves the bundle byte-identical: ${writeJson(at(read, "result", "contents", 0, "uri"))}`
			)
			assert.equal(
				sha256(served).toHex(),
				textOf(at(printed, "sha256")),
				"the served bytes are the digest's"
			)
		})
	)

/** A built document that is not NFC is described, compiled and served byte-identical. */
export const anAppsBuiltDocumentIsServedByteIdentical = property.exhaust(
	finite((source) => source.draw(element(["the Rolldown bundle of app.schema.ts"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the bundle's bytes and SHA-256, compared byte for byte"
		},
		box: "a bundle holding U+F900 and the U+2000 quads",
		kept: [],
		kills: []
	}
)
