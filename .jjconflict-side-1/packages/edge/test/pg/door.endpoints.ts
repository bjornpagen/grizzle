/**
 * Two logins' generated endpoints modules over one installation (door.install.sql), written by hand in the shape the
 * engine emits (generated.ts, Grizzle.Emit.Http/Mcp): login `l_door_a`, role `a`, and login `l_door_b`, role `b`, each
 * one read, `whoA` and `whoB`, answering the session's PostgreSQL login (`session_user`) and the role its prologue set
 * (`current_user`), each a tool of MCP endpoint `staff`. Mounted together they are metis's one door over several logins
 * (G1): a call of `whoA` must answer `l_door_a`, `r_door_a`, whatever else the mount serves.
 */

import * as R from "@bjornpagen/grizzle-run"
import { isObject, type Json, jsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { authorize, type Query } from "#edge/authorize.ts"
import type { Endpoints, McpEndpoint, ToolCall } from "#edge/generated.ts"

const statement = (
	name: string,
	text: string,
	params: ReadonlyArray<string>,
	columns: ReadonlyArray<R.Column>
): R.Statement => ({
	name,
	text,
	advice: "",
	params,
	columns
})

/** A login of the door's installation, its internals `__grizzle_door`, its contract `d00d`. */
const loginOf = <L extends string, Roles>(name: L, roles: Roles): R.Login<L, Roles> => ({
	name,
	bindingFormatVersion: 1,
	fingerprint: "f_door",
	contractId: "d00d",
	connections: 2,
	loadConnections: 0,
	slaMillis: 5000,
	fence: {
		sqlstate: "GZ001",
		constraint: "grizzle__fence",
		diagnose: statement(
			"s_door_diagnose",
			'SELECT "__grizzle_door".diagnose($1)',
			["bytea"],
			[{ name: "diagnose", type: "text" }]
		)
	},
	domains: [],
	callGate: { utility: 'LOCK TABLE "__grizzle_door".call_gate IN ACCESS SHARE MODE' },
	prologue: statement(
		"s_door_prologue",
		"SELECT set_config(E'role', $1, true), set_config(E'statement_timeout', $2, true), set_config(E'lock_timeout', $2, true), set_config(E'grizzle_r.claims', $3, true), set_config(E'pg_plan_advice.advice', $4, true), \"__grizzle_door\".fence($5)",
		["text", "text", "text", "text", "bytea"],
		[
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "set_config", type: "text" },
			{ name: "fence", type: "bool" }
		]
	),
	handshake: statement(
		"s_door_handshake",
		'SELECT * FROM "__grizzle_door".handshake() AS g_0',
		[],
		[
			{ name: "mode", type: "text" },
			{ name: "recorded", type: "text" },
			{ name: "server_version_num", type: "int4" },
			{ name: "plan_cache_mode", type: "text" },
			{ name: "jit", type: "bool" },
			{ name: "geqo", type: "bool" },
			{ name: "geqo_threshold", type: "int4" },
			{ name: "join_collapse_limit", type: "int4" },
			{ name: "from_collapse_limit", type: "int4" },
			{ name: "stash", type: "text" },
			{ name: "max_locks_per_transaction", type: "int4" }
		]
	),
	cacheProbe: {
		read: statement(
			"s_door_probe_read",
			'SELECT g_0.n FROM "__grizzle_door".cache_probe AS g_0',
			[],
			[{ name: "n", type: "int8" }]
		),
		bump: statement(
			"s_door_probe_bump",
			'SELECT "__grizzle_door".cache_probe_bump()',
			[],
			[{ name: "cache_probe_bump", type: "int8" }]
		)
	},
	lease: statement(
		"s_door_lease",
		'SELECT "__grizzle_door".lease_binding($1, $2)',
		["text", "bytea"],
		[{ name: "lease_binding", type: "bool" }]
	),
	verifier: {
		lockKey: "7369",
		record: statement(
			"s_door_record",
			'SELECT "__grizzle_door".record_plan_verdict($1, $2, $3, $4::text[])',
			["text", "text", "text", "text[]"],
			[{ name: "record_plan_verdict", type: "bool" }]
		),
		cases: []
	},
	roles
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A caller's claims: the token's `sub`. */
interface Claims {
	readonly sub: string
}

/** A role of `login` whose claims are the token's `sub`, admitting a token whose `logins` names the login. */
const roleOf = <L extends string, N extends string>(
	login: L,
	name: N,
	dbRole: string
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A caller's claims: the token's `sub` and `since`, when its staff membership began (an RFC 3339 instant, metis's
 * StaffMembership.since).
 */
interface Claims {
	readonly sub: string
	readonly since: string
}

/** A role of `login` whose claims are the token's `sub` and `since`, with its admission of its programs. */
const roleOf = <L extends string, N extends string>(
	login: L,
	name: N,
	dbRole: string,
	admission: R.RoleAdmission
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
): R.Role<L, N, Claims> => ({
	login,
	name,
	dbRole,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	json: (claims) => writeJson(jsonObject([["sub", claims.sub]])),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		return typeof sub === "string"
			? { tag: "Encoded", value: { sub } }
			: { tag: "InputRefused", fault: { path: ["token", "sub"], fault: "is no text" } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	admission,
	json: (claims) =>
		writeJson(
			jsonObject([
				["since", claims.since],
				["sub", claims.sub]
			])
		),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		const since = token !== undefined && isObject(token) ? token.members.get("since") : undefined
		return typeof sub === "string" && typeof since === "string"
			? { tag: "Encoded", value: { sub, since } }
			: { tag: "InputRefused", fault: { path: ["token"], fault: "states no sub and since" } }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
})

/** Which session served a call: its PostgreSQL login and the role its prologue set. */
export interface Who {
	readonly login: string
	readonly role: string
}

/** Login `login`'s read `name`: the session's login and current role. */
const whoRead = <L extends string, N extends string>(
	login: L,
	role: N,
	name: string
): R.Read<Record<string, never>, Who, L, N> => ({
	tag: "Read",
	name,
	logins: [login],
	roles: [role],
	patterns: [],
	prepared: {
		statement: statement(
			`s_door_${name}`,
			"SELECT session_user::text AS login, current_user::text AS role",
			[],
			[
				{ name: "login", type: "text" },
				{ name: "role", type: "text" }
			]
		),
		encode: () => ({ tag: "Encoded", value: [] })
	},
	gate: { tag: "Ungated" },
	cardinality: "One",
	children: [],
	decode: (level) => {
		const [row] = level.rows
		return { login: row?.[0] ?? "", role: row?.[1] ?? "" }
	}
})

const anyObject = jsonObject([["type", "object"]])

const whoJson = (who: Who): Json =>
	jsonObject([
		["login", who.login],
		["role", who.role]
	])

/** The one tool of a login's part of MCP endpoint `staff`: its read, as its role. */
const toolPart = <L extends string, N extends string>(
	role: R.Role<L, N, Claims>,
	name: string
): McpEndpoint<Query<L>> => {
	const call: ToolCall<Query<L>> = {
		role: role.name,
		program: { tag: "Read", name, roles: [role.name] },
		inputSchema: anyObject,
		outputSchema: anyObject,
		maxBodyBytes: 256,
		authorize: authorize.read(
			whoRead(role.login, role.name, name),
			role,
			() => ({ tag: "Encoded", value: {} }),
			whoJson
		)
	}
	return {
		name: "staff",
		description: "Two logins, one door.",
		appAccess: "reads",
		maxRequestBytes: 4096,
		tools: [
			{ name, title: `Who runs ${name}.`, call, ui: { kind: "none" }, confirm: { kind: "none" } }
		],
		sqlTools: [],
		resources: []
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const roleA = roleOf("l_door_a", "a", "r_door_a")
const roleB = roleOf("l_door_b", "b", "r_door_b")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Login A's role: its one program open. */
const roleA = roleOf("l_door_a", "a", "r_door_a", { tag: "AllOpen", open: ["whoA"] })

/**
 * Login B's role: its one program gated as metis's reviewer is (holdsReviewer's 90-day bound): the caller's membership
 * began less than 90 days before the transaction's clock. The admission statement is the gate's term, evaluated on the
 * database under its own clock, as the engine prints it (R.admittedAll); the edge reads only its verdict.
 */
const roleB = roleOf("l_door_b", "b", "r_door_b", {
	tag: "Batched",
	open: [],
	statement: statement(
		"s_door_admit_b",
		"SELECT now() < (current_setting('grizzle_r.claims')::jsonb ->> 'since')::timestamptz + interval '90 days' AS \"whoB\"",
		[],
		[{ name: "whoB", type: "bool" }]
	),
	gated: ["whoB"]
})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const doorA: Endpoints<"l_door_a", Query<"l_door_a">> = {
	login: loginOf("l_door_a", { a: roleA }),
	http: [],
	mcp: [toolPart(roleA, "whoA")]
}

export const doorB: Endpoints<"l_door_b", Query<"l_door_b">> = {
	login: loginOf("l_door_b", { b: roleB }),
	http: [],
	mcp: [toolPart(roleB, "whoB")]
}
