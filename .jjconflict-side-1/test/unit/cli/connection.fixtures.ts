/** What the properties of connection.test.ts read: its spaces, models and helpers. */

import net from "node:net"
import { inspect } from "node:util"
import { assert, lacksText, nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import { passed, type Wild, wild, type WildKind } from "@bjornpagen/testing/lsw"
import { Array as Arr, Data, Effect, Redacted, type Result, String as Str } from "effect"
import pgDriver from "pg"
import type { SettingFault } from "#adapter/errors/failures.ts"
import type { MigrationConnection } from "#adapter/migrate/session.ts"
import type { LoginSignIn, MigrationConnectionConfig } from "#adapter/types/config.ts"
import type { Routing } from "#adapter/types/layer.ts"
import type { CliError, Said } from "#cli/errors.ts"
import { refusedAt } from "#test/support/assert.ts"
import { type PgStartupVariable, type VariableValue } from "#test/support/process-env.ts"

const caText = "-----BEGIN CERTIFICATE-----\nMIIBconnection\n-----END CERTIFICATE-----\n"

/** Characters a connection string would escape or read specially, and characters outside ASCII. */
const tricky: Arr.NonEmptyReadonlyArray<string> = [
	"@",
	":",
	"/",
	"?",
	"#",
	"%",
	" ",
	"&",
	"=",
	"+",
	"'",
	'"',
	"\\",
	"[",
	"]",
	"é",
	"ß",
	"語",
	"😀"
]

const plain = nonEmpty(Str.split("abcxyz019_-.", ""), "plain characters")

const textChar: Gen<string> = weighted([
	[3, element(plain)],
	[1, element(tricky)]
])

export const textPart: Gen<string> = map(array(textChar, { min: 1, max: 6 }), (cs) =>
	Arr.join(cs, "")
)

/** The tricky characters a network host may start with: all but /, with which a host is a path. */
const hostHeads = nonEmpty(
	Arr.filter(tricky, (c) => c !== "/"),
	"tricky characters a host may start with"
)

/** Tricky text a network host may be: any characters after its first, which is never the / a path starts with. */
const hostText: Gen<string> = (source) =>
	Arr.join(
		[
			source.draw(
				weighted([
					[3, element(plain)],
					[1, element(hostHeads)]
				])
			),
			...source.draw(array(textChar, { min: 0, max: 5 }))
		],
		""
	)

const label = map(
	array(element(nonEmpty(Str.split("abz09-", ""), "label characters")), { min: 1, max: 5 }),
	(cs) => Arr.join(cs, "")
)

/** IPv6 literals, which a host may be. */
const ipv6Hosts = ["::1", "::", "fe80::1", "2001:db8::42", "::ffff:a00:1"] as const

/** A network host: DNS names, IPv4 and IPv6 literals, and text of tricky characters that is no path. */
const hostGen: Gen<string> = oneOf<string>([
	map(array(label, { min: 1, max: 3 }), (ls) => Arr.join(ls, ".")),
	map(array(int(0, 255), { min: 4, max: 4 }), (ns) =>
		Arr.join(
			Arr.map(ns, (n) => String(n)),
			"."
		)
	),
	element(ipv6Hosts),
	hostText
])

/**
 * A drawn connection's transport: over the network, with its host, servername, CA and routing, signing in with the drawn
 * password, a function of the role; over a Unix socket, its directory an absolute path of tricky text, with no
 * password; or over a WebSocket, its URL `wss:` with a path of plain text, with no password.
 */
type DrawnTransport =
	| {
			readonly kind: "directTls"
			readonly host: string
			readonly port: number
			readonly servername: string
			readonly ca: "one" | "list"
			readonly routing: Routing
	  }
	| { readonly kind: "unixSocket"; readonly directory: string; readonly port: number }
	| { readonly kind: "webSocket"; readonly url: string }

/** A drawn network transport (DrawnTransport). */
type DrawnNetwork = Extract<DrawnTransport, { readonly kind: "directTls" }>

/** A drawn connection: its settings, and the password a network transport signs in with. */
interface Drawn {
	readonly role: string
	readonly password: string
	readonly database: string
	readonly transport: DrawnTransport
}

const portGen: Gen<number> = oneOf([element([1, 5432, 65535]), int(1, 65535)])

/** A socket directory: an absolute path of one to three segments of tricky text, a / ending it or not. */
const directoryGen: Gen<string> = (source) =>
	`/${Arr.join(source.draw(array(textPart, { min: 1, max: 3 })), "/")}${source.draw(element(["", "/"]))}`

/** The code units of a branch id: the ASCII digits and small letters (types/layer.ts Routing). */
const branchUnits = nonEmpty(
	Str.split("abcdefghijklmnopqrstuvwxyz0123456789", ""),
	"branch id characters"
)

/** A branch id: one to twelve of its code units, PlanetScale's `nk35mx55qq` among its shapes. */
const branchGen: Gen<string> = map(array(element(branchUnits), { min: 1, max: 12 }), (cs) =>
	Arr.join(cs, "")
)

/** A network transport's routing: direct, or to a drawn branch. */
const routingGen: Gen<Routing> = oneOf<Routing>([
	constant({ kind: "direct" }),
	map(branchGen, (branch): Routing => ({ kind: "branch", branch }))
])

const networkGen: Gen<DrawnNetwork> = (source) => ({
	kind: "directTls",
	host: source.draw(hostGen),
	port: source.draw(portGen),
	servername: source.draw(oneOf([hostGen, textPart])),
	ca: source.draw(element(["one", "list"])),
	routing: source.draw(routingGen)
})

const transportGen: Gen<DrawnTransport> = oneOf<DrawnTransport>([
	networkGen,
	(source) => ({
		kind: "unixSocket",
		directory: source.draw(directoryGen),
		port: source.draw(portGen)
	}),
	(source) => ({
		kind: "webSocket",
		url: `wss://db.example:${source.draw(portGen)}/${Arr.join(source.draw(array(element(plain), { min: 0, max: 6 })), "")}`
	})
])

/** A drawn connection over `transport`'s transports. */
const drawnOver =
	(transport: Gen<DrawnTransport>): Gen<Drawn> =>
	(source) => ({
		role: source.draw(textPart),
		/** Distinctive, so a reason quoting it is caught. */
		password: source.draw(map(textPart, (p) => `pw-${p}`)),
		database: source.draw(textPart),
		transport: source.draw(transport)
	})

export const drawnGen: Gen<Drawn> = drawnOver(transportGen)

/** A drawn connection over the network, the one transport that states a routing. */
export const networkDrawnGen: Gen<Drawn> = drawnOver(networkGen)

const open = (): net.Socket => new net.Socket()

const openWebSocket = (url: string): WebSocket => new WebSocket(url)

/**
 * The configuration's connection of a drawn one: over the network its password one object a resolved connection keeps;
 * over a Unix socket none.
 */
export const typedOf = (d: Drawn): MigrationConnectionConfig =>
	typedReading(
		d,
		d.transport.kind === "directTls" && d.transport.ca === "list" ? [caText, caText] : caText
	)

/** The sign-in of a drawn connection's logins, which the parse keeps as given and never calls. */
const drawnSignIn: LoginSignIn = () => Effect.succeed({ kind: "peer" })

/** The configuration's connection of a drawn one, over the network verifying against `ca`. */
export const typedReading = (
	d: Drawn,
	ca: string | ReadonlyArray<string>
): MigrationConnectionConfig => {
	const target = {
		driver: pgDriver,
		database: d.database,
		roleSpace: { kind: "stems" } as const,
		role: d.role,
		signIn: drawnSignIn
	}
	const t = d.transport
	switch (t.kind) {
		case "directTls":
			return {
				...target,
				transport: {
					kind: "directTls",
					host: t.host,
					port: t.port,
					open,
					ca,
					servername: t.servername,
					credential: {
						kind: "password",
						password: () => Effect.sync(() => Redacted.make(d.password))
					},
					routing: t.routing
				}
			}
		case "unixSocket":
			return {
				...target,
				transport: { kind: "unixSocket", directory: t.directory, port: t.port }
			}
		case "webSocket":
			return {
				...target,
				transport: { kind: "webSocket", url: t.url, open: openWebSocket }
			}
	}
}

/**
 * A transport's settings the agreement compares: over the network, whether its password and `open` are the given ones;
 * over a Unix socket, its directory and port, and nothing more, since it holds no credential; over a WebSocket, its URL
 * as the WHATWG parser serializes it, and whether its `open` is the given one, since it holds no credential either.
 */
type TransportFields =
	| {
			readonly kind: "directTls"
			readonly host: string
			readonly port: number
			readonly ca: ReadonlyArray<string>
			readonly servername: string
			readonly open: boolean
			readonly password: boolean
			readonly routing: Routing
	  }
	| { readonly kind: "unixSocket"; readonly directory: string; readonly port: number }
	| { readonly kind: "webSocket"; readonly url: string; readonly open: boolean }

/** The settings the agreement compares, and whether the driver's three classes are the given ones. */
interface Fields {
	readonly role: string
	readonly signIn: boolean
	readonly database: string
	readonly driver: boolean
	readonly transport: TransportFields
}

/** What a resolved connection must state of the configuration's: every setting, the password and functions as given. */
export const fields = (c: MigrationConnection, given: MigrationConnectionConfig): Fields => ({
	role: c.role,
	signIn: c.signIn === given.signIn,
	database: c.database,
	driver:
		c.driver.Client === given.driver.Client &&
		c.driver.Pool === given.driver.Pool &&
		c.driver.DatabaseError === given.driver.DatabaseError,
	transport: resolvedTransport(c, given)
})

/** A resolved connection's transport fields, `open` and the password compared with the given ones by identity. */
const resolvedTransport = (
	c: MigrationConnection,
	given: MigrationConnectionConfig
): TransportFields => {
	const t = c.transport
	switch (t.kind) {
		case "directTls":
			return {
				kind: "directTls",
				host: t.host,
				port: t.port,
				ca: t.ca,
				servername: t.servername,
				open: given.transport.kind === "directTls" && t.open === given.transport.open,
				password:
					t.credential.kind === "password" &&
					given.transport.kind === "directTls" &&
					given.transport.credential.kind === "password" &&
					t.credential.password === given.transport.credential.password,
				routing: t.routing
			}
		case "unixSocket":
			return { kind: "unixSocket", directory: t.directory, port: t.port }
		case "webSocket":
			return {
				kind: "webSocket",
				url: t.url,
				open: given.transport.kind === "webSocket" && t.open === given.transport.open
			}
	}
}

/** What the configuration states, its CA as the bundle TLS is handed: one PEM text the bundle of it alone. */
export const givenFields = (given: MigrationConnectionConfig): Fields => ({
	role: given.role,
	signIn: true,
	database: given.database,
	driver: true,
	transport: givenTransport(given.transport)
})

const givenTransport = (t: MigrationConnectionConfig["transport"]): TransportFields => {
	switch (t.kind) {
		case "directTls":
			return {
				kind: "directTls",
				host: t.host,
				port: t.port,
				ca: typeof t.ca === "string" ? [t.ca] : t.ca,
				servername: t.servername,
				open: true,
				password: true,
				routing: t.routing
			}
		case "unixSocket":
			return { kind: "unixSocket", directory: t.directory, port: t.port }
		case "webSocket":
			return { kind: "webSocket", url: new URL(t.url).href, open: true }
	}
}

/** The shapes the agreement must reach in every run, each by some case. */
export const connectionFeatures = [
	"an IPv6 host",
	"a role outside ASCII",
	"a CA list",
	"the highest port",
	"a Unix socket",
	"a WebSocket",
	"a branch's routing"
] as const

export type ConnectionFeature = (typeof connectionFeatures)[number]

/** The shapes a drawn connection holds: a code unit past U+007F is a letter outside ASCII, or half a surrogate pair. */
export const notes = (d: Drawn): ReadonlyArray<ConnectionFeature> => {
	const t = d.transport
	return Arr.flatMap(
		[
			["an IPv6 host", t.kind === "directTls" && Arr.some(ipv6Hosts, (h) => h === t.host)],
			["a role outside ASCII", Arr.some(Str.split(d.role, ""), (unit) => unit > "\u007f")],
			["a CA list", t.kind === "directTls" && t.ca === "list"],
			["the highest port", t.kind !== "webSocket" && t.port === 65535],
			["a Unix socket", t.kind === "unixSocket"],
			["a WebSocket", t.kind === "webSocket"],
			["a branch's routing", t.kind === "directTls" && t.routing.kind === "branch"]
		] satisfies ReadonlyArray<readonly [ConnectionFeature, boolean]>,
		([feature, holds]) => (holds ? [feature] : [])
	)
}

/** Everything a refusal reports: its message and the whole error, where no value it refuses may appear. */
export const reported = (refused: CliError): string =>
	`${refused.message}\n${inspect(refused, { depth: 12 })}`

/** A role fault: the empty role, a value of another kind (the library's wild values that are no text), or none. */
type RoleFault =
	| { readonly kind: "the empty role" }
	| { readonly kind: "a role of another kind"; readonly wild: Wild }
	| { readonly kind: "no role" }

export type RoleFaultKind = RoleFault["kind"]

export const roleFaultKinds: Arr.NonEmptyReadonlyArray<RoleFaultKind> = [
	"the empty role",
	"a role of another kind",
	"no role"
]

/** The wild kinds that are no text and are read as data: a role of another kind than a string. */
const otherKinds: Arr.NonEmptyReadonlyArray<WildKind> = [
	"null",
	"undefined",
	"negative-zero",
	"nan",
	"infinity",
	"bigint-for-number",
	"number-for-bigint",
	"symbol",
	"function"
]

export const roleFaultGen: Gen<RoleFault> = oneOf<RoleFault>([
	constant({ kind: "the empty role" }),
	map(wild(otherKinds), (drawnWild) => ({ kind: "a role of another kind", wild: drawnWild })),
	constant({ kind: "no role" })
])

/** The role a fault hands the parse, as JavaScript would. */
const roleOf = (f: Exclude<RoleFault, { readonly kind: "no role" }>): unknown =>
	f.kind === "the empty role" ? "" : passed({ kind: "wild", wild: f.wild })

/** The configuration's connection of `d` with the role fault `f`, as JavaScript would hand it over. */
export const faulty = (d: Drawn, f: RoleFault): MigrationConnectionConfig => {
	const typed = { ...typedOf(d) }
	if (f.kind === "no role") {
		Reflect.deleteProperty(typed, "role")
		return typed
	}
	return Object.assign(typed, { role: roleOf(f) })
}

/** The refusal of a role fault: at stage config, naming the configuration's connection.role, the password unquoted. */
export const roleRefusal = (
	r: Result.Result<MigrationConnection, CliError>,
	password: string
): void => {
	const refused = refusedAt(r, "stage", "config")
	const reason = refused.reason
	if (reason._tag !== "ConnectionRefused") {
		return assert.fail(`the role's refusal is a ConnectionRefused, not ${reason._tag}`)
	}
	assert.deepEqual(
		{ setting: reason.setting, rule: reason.rule },
		{ setting: ["connection", "role"], rule: { kind: "nonemptyText" } },
		"the role's refusal names connection.role as no nonempty string"
	)
	lacksText(reported(refused), password, "the refusal holds the password")
}

/**
 * How a configuration's connection gets its logins' sign-in wrong, as JavaScript would hand it over: none at all, a value
 * of another kind than a function, an inherited function, which is none of the block's own, or a getter, which the
 * parse never runs.
 */
type SignInFault =
	| { readonly kind: "no signIn" }
	| { readonly kind: "a signIn of another kind"; readonly wild: Wild }
	| { readonly kind: "an inherited signIn" }
	| { readonly kind: "a signIn getter" }

export type SignInFaultKind = SignInFault["kind"]

export const signInFaultKinds: Arr.NonEmptyReadonlyArray<SignInFaultKind> = [
	"no signIn",
	"a signIn of another kind",
	"an inherited signIn",
	"a signIn getter"
]

/** The wild kinds that are no function: a sign-in of another kind than a function. */
const unfunctional: Arr.NonEmptyReadonlyArray<WildKind> = [
	"null",
	"undefined",
	"negative-zero",
	"nan",
	"infinity",
	"bigint-for-number",
	"number-for-bigint",
	"symbol"
]

export const signInFaultGen: Gen<SignInFault> = oneOf<SignInFault>([
	constant({ kind: "no signIn" }),
	map(wild(unfunctional), (drawnWild) => ({ kind: "a signIn of another kind", wild: drawnWild })),
	constant({ kind: "an inherited signIn" }),
	constant({ kind: "a signIn getter" })
])

/** The configuration's connection of `d` with the sign-in fault `f`, as JavaScript would hand it over. */
export const withoutSignIn = (d: Drawn, f: SignInFault): MigrationConnectionConfig => {
	const typed = { ...typedOf(d) }
	Reflect.deleteProperty(typed, "signIn")
	switch (f.kind) {
		case "no signIn":
			return typed
		case "a signIn of another kind":
			return Object.assign(typed, { signIn: passed({ kind: "wild", wild: f.wild }) })
		case "an inherited signIn":
			Reflect.setPrototypeOf(typed, { signIn: drawnSignIn })
			return typed
		case "a signIn getter":
			return Object.defineProperty(typed, "signIn", { enumerable: true, get: () => drawnSignIn })
	}
}

/** The refusal of a sign-in fault: at stage config, naming connection.signIn as no function, the password unquoted. */
export const signInRefusal = (
	r: Result.Result<MigrationConnection, CliError>,
	password: string
): void => {
	const refused = refusedAt(r, "stage", "config")
	const reason = refused.reason
	if (reason._tag !== "ConnectionRefused") {
		return assert.fail(`the sign-in's refusal is a ConnectionRefused, not ${reason._tag}`)
	}
	assert.deepEqual(
		{ setting: reason.setting, rule: reason.rule },
		{ setting: ["connection", "signIn"], rule: { kind: "function" } },
		"the sign-in's refusal names connection.signIn as no function"
	)
	lacksText(reported(refused), password, "the refusal holds the password")
}

/**
 * How a network transport's routing is wrong, as JavaScript would hand it over: none at all, a value of another kind
 * than an object, a kind no routing has, a branch id outside its alphabet (a capital, a period, a character a
 * connection string escapes, a letter outside ASCII) or empty, or a setting beside a direct routing.
 */
type RoutingFault =
	| { readonly kind: "no routing" }
	| { readonly kind: "a routing of another kind"; readonly wild: Wild }
	| { readonly kind: "a routing kind no routing has"; readonly given: string }
	| { readonly kind: "a branch id outside its alphabet"; readonly branch: string }
	| { readonly kind: "a setting beside a direct routing"; readonly branch: string }

export type RoutingFaultKind = RoutingFault["kind"]

export const routingFaultKinds: Arr.NonEmptyReadonlyArray<RoutingFaultKind> = [
	"no routing",
	"a routing of another kind",
	"a routing kind no routing has",
	"a branch id outside its alphabet",
	"a setting beside a direct routing"
]

/** Text no branch id is: empty, or a branch id with one character outside its alphabet put in. */
const outsideBranchGen: Gen<string> = oneOf<string>([
	constant(""),
	(source) => {
		const branch = source.draw(branchGen)
		const at = source.draw(int(0, branch.length))
		const stray = source.draw(element(nonEmpty(["A", "Z", ".", "_", "-", ...tricky], "strays")))
		return `${Str.slice(0, at)(branch)}${stray}${Str.slice(at)(branch)}`
	}
])

export const routingFaultGen: Gen<RoutingFault> = oneOf<RoutingFault>([
	constant({ kind: "no routing" }),
	map(wild(unfunctional), (drawnWild) => ({ kind: "a routing of another kind", wild: drawnWild })),
	map(element(["Direct", "branched", "planetscale", ""]), (given) => ({
		kind: "a routing kind no routing has",
		given
	})),
	map(outsideBranchGen, (branch) => ({ kind: "a branch id outside its alphabet", branch })),
	map(branchGen, (branch) => ({ kind: "a setting beside a direct routing", branch }))
])

/** The network connection `d` with the routing fault `f`, as JavaScript would hand it over. */
export const misrouted = (d: Drawn, f: RoutingFault): MigrationConnectionConfig => {
	const typed = typedOf(d)
	if (typed.transport.kind !== "directTls") {
		return assert.fail("a routing fault is drawn over a network transport")
	}
	const transport = { ...typed.transport }
	Reflect.deleteProperty(transport, "routing")
	const routed = (routing: unknown) => ({
		...typed,
		transport: Object.assign(transport, { routing })
	})
	switch (f.kind) {
		case "no routing":
			return { ...typed, transport }
		case "a routing of another kind":
			return routed(passed({ kind: "wild", wild: f.wild }))
		case "a routing kind no routing has":
			return routed({ kind: f.given })
		case "a branch id outside its alphabet":
			return routed({ kind: "branch", branch: f.branch })
		case "a setting beside a direct routing":
			return routed({ kind: "direct", branch: f.branch })
	}
}

/**
 * The refusal of a routing fault `f`: at stage config, naming the setting of connection.transport.routing it breaks and
 * the rule, the password unquoted.
 */
export const routingRefusal = (
	r: Result.Result<MigrationConnection, CliError>,
	f: RoutingFault,
	password: string
): void => {
	const refused = refusedAt(r, "stage", "config")
	const reason = refused.reason
	if (reason._tag !== "ConnectionRefused") {
		return assert.fail(`the routing's refusal is a ConnectionRefused, not ${reason._tag}`)
	}
	const routing = ["connection", "transport", "routing"] as const
	const expected = ((): SettingFault => {
		switch (f.kind) {
			case "no routing":
			case "a routing of another kind":
				return { setting: routing, rule: { kind: "object", settings: ["kind"] } }
			case "a routing kind no routing has":
				return { setting: [...routing, "kind"], rule: { kind: "routingKind" } }
			case "a branch id outside its alphabet":
				return { setting: [...routing, "branch"], rule: { kind: "branchId" } }
			case "a setting beside a direct routing":
				return { setting: [...routing, "branch"], rule: { kind: "known", settings: ["kind"] } }
		}
	})()
	assert.deepEqual(
		{ setting: reason.setting, rule: reason.rule },
		expected,
		"the routing's refusal names the setting it breaks and its rule"
	)
	lacksText(reported(refused), password, "the refusal holds the password")
}

/** What a connection Effect fails or dies with, each holding the password, as an application's code may. */
export const thrownKinds = [
	"an Error",
	"a tagged error",
	"a value that is no Error",
	"an Error whose message throws"
] as const

export type ThrownKind = (typeof thrownKinds)[number]

/** An application's own refusal, a failed Effect's error: its message, the password Redacted. */
class SettingMissing extends Data.TaggedError("SettingMissing")<{
	readonly said: string
	readonly password: Redacted.Redacted
}> {
	override get message(): string {
		return this.said
	}
}

/** What a connection Effect of `kind` fails or dies with, saying `said` and holding `password`, and what a refusal states of it. */
interface ThrownCase {
	readonly value: unknown
	readonly said: Said
}

export const thrownCase = (kind: ThrownKind, said: string, password: string): ThrownCase => {
	switch (kind) {
		case "an Error": {
			const error = Object.assign(new Error(said), { password })
			return { value: error, said: { kind: "error", name: error.name, message: said } }
		}
		case "a tagged error": {
			const error = new SettingMissing({ said, password: Redacted.make(password) })
			return { value: error, said: { kind: "error", name: error.name, message: said } }
		}
		case "a value that is no Error":
			return { value: { message: said, password }, said: { kind: "noError" } }
		case "an Error whose message throws":
			return {
				value: Object.defineProperty(new Error(said), "message", {
					get: () => {
						throw new Error(password)
					}
				}),
				said: { kind: "unreadable" }
			}
	}
}

/** A drawn process environment: each startup variable's value. */
export type OwnerEnvironment = { readonly [V in PgStartupVariable]: VariableValue }

/** What a run of the owner environment property reaches. */
export type OwnerEnvironmentFeature =
	| "refused PGREPLICATION"
	| "refused PGREPLICATION beside PGOPTIONS set"
	| "admitted with PGOPTIONS set"
	| "admitted with a variable empty"
	| "admitted with neither set"
