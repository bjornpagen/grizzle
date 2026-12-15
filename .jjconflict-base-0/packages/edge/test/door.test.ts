/**
 * metis's one staff door (door.fixtures.ts): three logins' modules mounted as one MCP endpoint at one protected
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
 */

import { jsonNull, safeInteger, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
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

/** The tools each caller is admitted to; a reviewer is no principal of the door's. */
const admits: { readonly [C in Caller]: ReadonlyArray<Tool> } = {
	member: ["blueprints", "stateBlueprint", "previewForm"],
	admin: ["blueprints", "stateBlueprint", "publish", "previewForm"],
	publisher: ["publish"],
	reviewer: []
}

const testView = "ui://blueprint_preview/test-view"
const guide = "grizzle://blueprint_preview/guide"

/** The resources a caller is admitted to: the app an admitted tool renders, a text of a part it is admitted to. */
const resourcesOf = (caller: Caller): ReadonlyArray<string> =>
	Arr.contains(admits[caller], "previewForm") ? [testView, guide] : []

const callers: ReadonlyArray<Caller> = ["member", "admin", "publisher", "reviewer"]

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

/** A reviewer, no principal of the door, is refused before its body: 403 forbidden, nothing run. */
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
			caller === "reviewer"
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
			caller === "reviewer"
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
			caller === "reviewer"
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
			caller === "reviewer"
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

const doorCases: ReadonlyArray<DoorCase> = [...listCases, ...callCases]

/**
 * One mount of three logins' modules serves them as one MCP endpoint: every surface answers a caller exactly what its
 * claims admit, a tool's call runs as its own principal (its own login's), a confirmed tool elicits only an admitted
 * caller, and a caller no principal admits is refused before its body.
 */
export const oneDoorAnswersEachCallerWhatItsClaimsAdmitOnEverySurface = property.exhaust(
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
				original: "const parts = new Set(Arr.filter(door.parts, (part) => decodes(part, payload)))",
				replacement: "const parts = new Set(door.parts)",
				why: "Every part is admitted whatever the claims: a member lists publish, and a publisher reads test-view."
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
