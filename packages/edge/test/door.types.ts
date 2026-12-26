/**
 * metis's door, held by the type checker: a tool has no HTTP address (G8: it is reached only through its MCP
 * endpoint, by name), and a login's module cannot hold a call that runs on another login's session (G1: a program of
 * login L requires R.QueryDb<L>, which a module of login L's calls alone provide). Each `@ts-expect-error` states a form
 * tsc must refuse (an unused directive is itself an error, so a form that loosens fails the typecheck).
 */

import type * as R from "@bjornpagen/grizzle-run"
import { authorize, type Query } from "#edge/authorize.ts"
import type { McpTool, ToolCall } from "#edge/generated.ts"

interface Claims {
	readonly sub: string
}

declare const callOfA: ToolCall<Query<"a">>
declare const callOfB: ToolCall<Query<"b">>
declare const roleOfA: R.Role<"a", "builder", Claims, false>
declare const readOfB: R.Read<Record<string, never>, string, "b", "builder">
declare const readOfBoth: R.Read<Record<string, never>, string, "a" | "b", "builder">

/** A tool of login `a`, its call login `a`'s. */
export const toolOfA: McpTool<Query<"a">> = {
	name: "t",
	title: "T.",
	call: callOfA,
	ui: { kind: "none" },
	confirm: { kind: "none" }
}

/** A tool naming an HTTP route instead of holding its call (Emit.Http's ToolRoute before G8). */
export const routedTool: McpTool<Query<"a">> = {
	name: "t",
	title: "T.",
	// @ts-expect-error a tool has no HTTP address: it holds its call
	endpoint: "/a/builder/t",
	ui: { kind: "none" },
	confirm: { kind: "none" }
}

/** A tool of login `a` holding a call of login `b`, which would run on `b`'s session. */
export const crossedTool: McpTool<Query<"a">> = {
	name: "t",
	title: "T.",
	// @ts-expect-error a call of login b needs R.QueryDb<"b">, which a module of login a does not provide
	call: callOfB,
	ui: { kind: "none" },
	confirm: { kind: "none" }
}

/** A call of login `b`'s program authorized as login `a`'s role: a role runs only its own login's programs. */
export const crossedAuthorize = authorize.read(
	readOfB,
	// @ts-expect-error role a is no role of the program's login b
	roleOfA,
	() => ({ tag: "Encoded", value: {} }),
	(output: string) => output
)

/** A program both logins serve, authorized as login `a`'s role: its call needs login `a`'s sessions alone. */
export const sharedAuthorize: ToolCall<Query<"a">> = {
	...callOfA,
	authorize: authorize.read(
		readOfBoth,
		roleOfA,
		() => ({ tag: "Encoded", value: {} }),
		(output: string) => output
	)
}
