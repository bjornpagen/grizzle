/**
 * metis's one staff door (door.fixtures.ts): three logins' modules mounted as one MCP endpoint at one protected
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * resource (G1), each caller answered only what it is admitted to, on every surface (G2), a confirmed tool elicited only
 * for a caller admitted to it (G9), and no tool reachable by an HTTP request (G8).
 *
 * - The oracle is a table written by hand: which tools each caller's token role admits (`admits`), which resources an
 *   admitted tool renders, and each tool's login and role. It shares no code with the edge.
 * - G8 has no mutant to kill here: a tool holds its call and no path (generated.ts ToolCall), so no edge code could
 *   route it; door.types.ts holds that a tool naming a route does not type. This property holds the mounted answer.
 * - The box, exhausted: every caller (member, admin, publisher, reviewer) against every surface: tools/list,
 *   resources/list, resources/read of every resource, tools/call of every tool (a confirmed tool unasked and accepted);
 *   and a direct POST to every tool's would-be route.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * resource (G1), each caller answered only what its gates admit, on every surface (G2), a confirmed tool elicited only
 * for a caller its gates admit (G9), and no tool reachable by an HTTP request (G8).
 *
 * - The oracle is a table written by hand: which tools each caller's token role admits (`admits`, the gates
 *   holdsEditor and holdsPublisher), which resources an admitted tool renders, and each tool's login and role. It shares
 *   no code with the edge. The model's admission statements (door.fixtures.ts gatesOf) stand for R.admittedAll's;
 *   packages/edge/test/pg/door.test.ts runs a real one on PostgreSQL 19.
 * - G8 has no mutant to kill here: a tool holds its call and no path (generated.ts ToolCall), so no edge code could
 *   route it; door.types.ts holds that a tool naming a route does not type. This property holds the mounted answer.
 * - The box, exhausted: every caller (member, admin, publisher, reviewer, guest) against every surface: tools/list,
 *   resources/list, resources/read of every resource, tools/call of every tool (a confirmed tool unasked and accepted);
 *   each request reading every decoded part's admission once; and a direct POST to every tool's would-be route.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */

import { jsonNull, safeInteger, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { Array as Arr, Effect } from "effect"
=======
import { Array as Arr, Effect, Order } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Effect, Order } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Effect, Order } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	askDoor,
	at,
	type Caller,
	callTool,
	type DoorAnswer,
	type DoorRequest,
	doorModules,
	listResources,
	listTools,
	namesOf,
	postDirect,
	readResource,
	toolPaths
} from "#edge-test/door.fixtures.ts"

/** Each tool of the door: its login and role, whether a person confirms it, and the app it renders. */
const tools = {
	blueprints: { login: "blueprint_app", role: "builder", confirmed: false },
	stateBlueprint: { login: "blueprint_app", role: "builder", confirmed: false },
	publish: { login: "blueprint_publish", role: "publisher", confirmed: true },
	previewForm: { login: "blueprint_preview", role: "previewer", confirmed: false }
} as const

type Tool = keyof typeof tools

/** In listing order: each part's tools in its module's order, the parts in the mount's order. */
const toolOrder: ReadonlyArray<Tool> = ["blueprints", "stateBlueprint", "publish", "previewForm"]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** The tools each caller is admitted to; a reviewer is no principal of the door's. */
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * The tools each caller is admitted to: every staff caller is each role's principal, and the gates decide (holdsEditor:
 * member or admin; holdsPublisher: admin or publisher); a reviewer passes none, and a guest's claims are no role's.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const admits: { readonly [C in Caller]: ReadonlyArray<Tool> } = {
	member: ["blueprints", "stateBlueprint", "previewForm"],
	admin: ["blueprints", "stateBlueprint", "publish", "previewForm"],
	publisher: ["publish"],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	reviewer: []
=======
	reviewer: [],
	guest: []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	reviewer: [],
	guest: []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	reviewer: [],
	guest: []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

const testView = "ui://blueprint_preview/test-view"
const guide = "grizzle://blueprint_preview/guide"

/** The resources a caller is admitted to: the app an admitted tool renders, a text of a part it is admitted to. */
const resourcesOf = (caller: Caller): ReadonlyArray<string> =>
	Arr.contains(admits[caller], "previewForm") ? [testView, guide] : []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const callers: ReadonlyArray<Caller> = ["member", "admin", "publisher", "reviewer"]
=======
const callers: ReadonlyArray<Caller> = ["member", "admin", "publisher", "reviewer", "guest"]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const callers: ReadonlyArray<Caller> = ["member", "admin", "publisher", "reviewer", "guest"]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const callers: ReadonlyArray<Caller> = ["member", "admin", "publisher", "reviewer", "guest"]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** One request of the box and what its answer must hold. */
interface DoorCase {
	readonly name: string
	readonly caller: Caller
	readonly request: DoorRequest
	readonly holds: (answer: DoorAnswer) => string
}

/** The first fault of several, each the empty text where it holds. */
const firstFault = (...faults: ReadonlyArray<string>): string =>
	Arr.findFirst(faults, (f) => f !== "").pipe((found) => (found._tag === "Some" ? found.value : ""))

const noCall = (answer: DoorAnswer): string =>
	answer.served.length === 0 ? "" : `it ran ${answer.served.length} call(s)`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A reviewer, no principal of the door, is refused before its body: 403 forbidden, nothing run. */
=======
/** A caller the door admits to nothing (a reviewer, whom no gate admits; a guest, whose claims no role decodes) is refused before its body: 403 forbidden, nothing run. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** A caller the door admits to nothing (a reviewer, whom no gate admits; a guest, whose claims no role decodes) is refused before its body: 403 forbidden, nothing run. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** A caller the door admits to nothing (a reviewer, whom no gate admits; a guest, whose claims no role decodes) is refused before its body: 403 forbidden, nothing run. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const forbidden = (answer: DoorAnswer): string =>
	answer.status !== 403
		? `status ${answer.status}, not 403`
		: at(answer.json, "_tag") !== "RequestRefused" && at(answer.json, "kind") !== "forbidden"
			? "no forbidden refusal"
			: noCall(answer)

/** A JSON-RPC invalid-params error (-32602), no result (so never an elicitation), nothing run. */
const invalidParams = (answer: DoorAnswer): string =>
	safeInteger(at(answer.json, "error", "code")) !== -32602
		? "no -32602 error"
		: at(answer.json, "result") !== jsonNull
			? "a result"
			: noCall(answer)

const sameList = (got: ReadonlyArray<string>, want: ReadonlyArray<string>, what: string): string =>
	got.length === want.length && Arr.every(got, (g, i) => g === want[i])
		? ""
		: `${what} ${Arr.join(got, ", ")}, not ${Arr.join(want, ", ")}`

/** A tool's call ran once, as its own principal: its own login and role. */
const ranAs = (tool: Tool) => (answer: DoorAnswer) => {
	const { login, role } = tools[tool]
	const [served, ...more] = answer.served
	return served === undefined || more.length > 0
		? `it ran ${answer.served.length} calls, not one`
		: served.login !== login || served.role !== role || served.program !== tool
			? `it ran ${served.program} as ${served.login}/${served.role}, not as ${login}/${role}`
			: at(answer.json, "result", "structuredContent", "login") !== login
				? `its answer names login ${writeJson(at(answer.json, "result", "structuredContent", "login"))}`
				: ""
}

/** A confirmed tool's first round: an elicitation form, nothing run. */
const elicited = (answer: DoorAnswer): string =>
	at(answer.json, "result", "resultType") !== "input_required"
		? `no input_required: ${writeJson(at(answer.json, "result", "resultType"))}`
		: noCall(answer)

const listCases: ReadonlyArray<DoorCase> = Arr.flatMap(callers, (caller) => [
	{
		name: `${caller}: tools/list`,
		caller,
		request: listTools,
		holds: (answer) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			caller === "reviewer"
=======
			admits[caller].length === 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			admits[caller].length === 0
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			admits[caller].length === 0
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				? forbidden(answer)
				: firstFault(
						sameList(
							namesOf(at(answer.json, "result", "tools"), "name"),
							Arr.filter(toolOrder, (t) => Arr.contains(admits[caller], t)),
							"it lists"
						),
						noCall(answer)
					)
	},
	{
		name: `${caller}: resources/list`,
		caller,
		request: listResources,
		holds: (answer) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			caller === "reviewer"
=======
			admits[caller].length === 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			admits[caller].length === 0
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			admits[caller].length === 0
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				? forbidden(answer)
				: firstFault(
						sameList(
							namesOf(at(answer.json, "result", "resources"), "uri"),
							resourcesOf(caller),
							"it lists"
						),
						noCall(answer)
					)
	},
	...Arr.map([testView, guide], (uri): DoorCase => ({
		name: `${caller}: resources/read ${uri}`,
		caller,
		request: readResource(uri),
		holds: (answer) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			caller === "reviewer"
=======
			admits[caller].length === 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			admits[caller].length === 0
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			admits[caller].length === 0
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				? forbidden(answer)
				: Arr.contains(resourcesOf(caller), uri)
					? at(answer.json, "result", "contents", 0, "uri") === uri
						? noCall(answer)
						: `no contents of ${uri}`
					: invalidParams(answer)
	}))
])

const callCases: ReadonlyArray<DoorCase> = Arr.flatMap(callers, (caller) =>
	Arr.flatMap(toolOrder, (tool): ReadonlyArray<DoorCase> => {
		const admitted = Arr.contains(admits[caller], tool)
		const verdict = (answer: DoorAnswer, round: "unasked" | "accepted"): string =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			caller === "reviewer"
=======
			admits[caller].length === 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			admits[caller].length === 0
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			admits[caller].length === 0
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				? forbidden(answer)
				: !admitted
					? invalidParams(answer)
					: tools[tool].confirmed && round === "unasked"
						? elicited(answer)
						: ranAs(tool)(answer)
		return [
			{
				name: `${caller}: tools/call ${tool}`,
				caller,
				request: callTool(tool, "unasked"),
				holds: (answer) => verdict(answer, "unasked")
			},
			...(tools[tool].confirmed
				? [
						{
							name: `${caller}: tools/call ${tool}, the form accepted`,
							caller,
							request: callTool(tool, "accepted"),
							holds: (answer: DoorAnswer) => verdict(answer, "accepted")
						}
					]
				: [])
		]
	})
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const doorCases: ReadonlyArray<DoorCase> = [...listCases, ...callCases]

/**
 * One mount of three logins' modules serves them as one MCP endpoint: every surface answers a caller exactly what its
 * claims admit, a tool's call runs as its own principal (its own login's), a confirmed tool elicits only an admitted
 * caller, and a caller no principal admits is refused before its body.
 */
export const oneDoorAnswersEachCallerWhatItsClaimsAdmitOnEverySurface = property.exhaust(
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Each request reads the admission of every part whose claims the caller's decode, once, and no other: a staff caller
 * every login's, a guest none.
 */
const admissionsRead = (caller: Caller, answer: DoorAnswer): string => {
	const want = caller === "guest" ? [] : ["blueprint_app", "blueprint_preview", "blueprint_publish"]
	return sameList(Arr.sort(answer.admissions, Order.String), want, "it read the admissions of")
}

const doorCases: ReadonlyArray<DoorCase> = Arr.map([...listCases, ...callCases], (c) => ({
	...c,
	holds: (answer: DoorAnswer) => firstFault(c.holds(answer), admissionsRead(c.caller, answer))
}))

/**
 * One mount of three logins' modules serves them as one MCP endpoint: every surface answers a caller exactly what its
 * gates admit, a tool's call runs as its own principal (its own login's), a confirmed tool elicits only an admitted
 * caller, and a caller no principal admits is refused before its body.
 */
export const oneDoorAnswersEachCallerWhatItsGatesAdmitOnEverySurface = property.exhaust(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	finite((source) => Arr.getUnsafe(doorCases, source.draw(int(0, doorCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(askDoor(doorModules, value.caller, value.request), (answer) => {
				const fault = value.holds(answer)
				assert.equal(fault, "", `${value.name}: ${fault} (${writeJson(answer.json)})`)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "DESIGN §1.1's table: each surface derived from the caller's admitted tools, written by hand per caller"
		},
		box: "every caller of the door against every surface, every resource and every tool",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mcp.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "const parts = new Set(Arr.filter(door.parts, (part) => decodes(part, payload)))",
				replacement: "const parts = new Set(door.parts)",
				why: "Every part is admitted whatever the claims: a member lists publish, and a publisher reads test-view."
=======
				original: ': Effect.succeed(verdict.tag === "Admitted")',
				replacement: ": Effect.succeed(true)",
				why: "Every tool of a decoded part is admitted whatever its gates: a reviewer lists and calls publish, and a member is elicited for publish (G9's confirm before the gates)."
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: ': Effect.succeed(verdict.tag === "Admitted")',
				replacement: ": Effect.succeed(true)",
				why: "Every tool of a decoded part is admitted whatever its gates: a reviewer lists and calls publish, and a member is elicited for publish (G9's confirm before the gates)."
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: ': Effect.succeed(verdict.tag === "Admitted")',
				replacement: ": Effect.succeed(true)",
				why: "Every tool of a decoded part is admitted whatever its gates: a reviewer lists and calls publish, and a member is elicited for publish (G9's confirm before the gates)."
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: 'const tool = typeof name === "string" ? admitted.tools.get(name) : undefined',
				replacement: 'const tool = typeof name === "string" ? route.tools.get(name) : undefined',
				why: "A call resolves a tool the caller is not admitted to: a member's publish is elicited (G9's confirm before the gates) instead of answering no tool."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original:
					'const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined',
				replacement:
					'const resource = typeof uri === "string" ? route.resources.get(uri) : undefined',
				why: "A publisher reads ui://blueprint_preview/test-view, which no tool it is admitted to renders."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: 'resource.kind === "app" ? rendered.has(uri) : serving.has(part)',
				replacement: "true",
				why: "resources/list lists the app and the guide to a publisher admitted to no tool rendering them."
			},
			{
				file: "packages/edge/src/serve.ts",
				original: "tools.set(tool.name, { part, tool })",
				replacement: "tools.set(tool.name, { part: parts[0] ?? part, tool })",
				why: "A tool runs as the door's first part, so publish and previewForm run as blueprint_app's builder (another login's principal and session)."
			}
		]
	}
)

/** No tool of the door is an HTTP endpoint: a POST to a tool's would-be route answers 404 `route` and runs nothing. */
export const noToolOfTheDoorIsReachedByHttp = property.exhaust(
	finite((source) => Arr.getUnsafe(toolPaths, source.draw(int(0, toolPaths.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (path) =>
			Effect.map(postDirect(path), (answer) => {
				assert.equal(answer.status, 404, `POST ${path}: the status`)
				assert.equal(at(answer.json, "kind"), "route", `POST ${path}: a route refusal`)
				assert.equal(answer.served.length, 0, `POST ${path}: nothing ran`)
			}),
		show: (path) => path,
		oracle: { kind: "specification", name: "G8: a tool has no HTTP address" },
		box: "every tool of the door's three modules",
		kept: [],
		kills: []
	}
)
