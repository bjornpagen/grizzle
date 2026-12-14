import { inspect } from "node:util"
import { assert, lacksText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { assertThat, eq } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Exit, Option } from "effect"
import { OpenError, type OpenReason } from "#adapter/errors/execution.ts"
import {
	ClaimRefused,
	PayloadRefused,
	ConnectionEnvironmentRefused,
	DbConfigRefused,
	TokenMalformed,
	TokenRefused,
	TokenUnmatched,
	VerifierUnavailable
} from "#adapter/errors/failures.ts"
import { openCallError } from "#adapter/live/call-error.ts"
import { Db } from "#adapter/public/db.ts"
import { DbLayer } from "#adapter/public/layer.ts"
import type { AttachedPool } from "#adapter/types/driver.ts"
import type { DbConfigShape, DbLayerOf } from "#adapter/types/layer.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { memoryEndpoint, memoryTransport } from "#test/support/memory-tls.ts"
import { pgStartupVariables, processEnvironment } from "#test/support/process-env.ts"
import { withLayer } from "#test/support/with-layer.ts"
import {
	built,
	Claiming,
	ClaimingServed,
	closingMaterial,
	configSpace,
	drawnGen,
	type EnvironmentFeature,
	environmentGen,
	injectedConfig,
	type LayerFeature,
	nameText,
	payloadValue,
	processValues,
	ruleOf,
	settingOf,
	thrownValue,
	type TokenFeature,
	tokenSituations,
	tokenSpace,
	tokenVerdict
} from "#test/unit/adapter/layer.fixtures.ts"

/**
 * DbLayer.make builds every valid config, and refuses every fault injected into one at stage config, naming it.
 *
 * Budget: its rotating stream runs its suite's 400 independent cases from before the conversion
 * (unit/adapter/layer-config, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (configSpace: a
 * config over a transport whose faults reach it, and a fault of an arm that does), so its steered phase is one case per
 * situation, derived.
 */
export const dbLayerMakeBuildsEveryValidConfigAndRefusesEveryFaultInjectedIntoOneAtStageConfigNamingIt =
	property.explore(configSpace, {
		needs: {},
		check:
			(_, k: Case<LayerFeature>) =>
			([d, f]) =>
				Effect.gen(function* () {
					const names = nameText(f.names)
					const attached: Array<AttachedPool> = []
					const pool = d.closing
						? {
								kind: "closing" as const,
								attach: (made: AttachedPool) => {
									attached.push(made)
								},
								idleSessionTimeout: 1
							}
						: d.config.pool
					const valid = yield* built(DbLayer.make({ ...d.config, pool }))
					assert.ok(
						Exit.isSuccess(valid),
						`a valid config is refused: ${Exit.isFailure(valid) ? Cause.pretty(valid.cause) : ""}`
					)
					assert.equal(
						attached.length,
						d.closing ? 1 : 0,
						"a closing pool is handed to its attach once as its layer is built, a kept pool never"
					)
					k.note("valid built")
					if (d.config.transport.kind === "unixSocket") {
						k.note("valid built over a Unix socket")
					}
					if (d.config.transport.kind === "webSocket") {
						k.note("valid built over a WebSocket")
					}
					const injected = injectedConfig(d, f)
					const exit = yield* built(DbLayer.make(injected))
					assert.ok(Exit.isFailure(exit), `the fault at ${names} builds a layer`)
					const error = Cause.squash(exit.cause)
					assert.ok(error instanceof OpenError, `the fault at ${names} fails with ${String(error)}`)
					assert.equal(error.stage, "config")
					assert.ok(
						error.reason instanceof DbConfigRefused,
						`the fault at ${names} has no DbConfigRefused reason`
					)
					const refused = error.reason
					assert.deepEqual<ReadonlyArray<string>>(
						refused.setting,
						settingOf(f),
						`the fault at ${names} names its setting`
					)
					Option.match(ruleOf(f), {
						onNone: () => undefined,
						onSome: (kind) => assert.equal(refused.rule.kind, kind, `the fault at ${names}`)
					})
					lacksText(
						`${error.message}\n${inspect(refused, { depth: 12 })}`,
						d.password,
						`the refusal of the fault at ${names} quotes the password`
					)
					k.note(f.reaches)
				}),
		oracle: {
			kind: "specification",
			name: "DbConfig's documented settings: a valid config builds, each injected fault is DbConfigRefused naming its setting"
		},
		budget: { floor: 100 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original:
					'\t\t\tverify.kind === "verifier" && Arr.every(roles, (r) => r.token.kind === "tokenless")',
				replacement: "\t\t\tfalse",
				why: "A verify beside a login none of whose roles reads a token's context builds the layer, a verifier no Db of it calls (neon-r3 pub-served-login#11)."
			},
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original: "\tconst built = servedLoginRead(login)\n",
				replacement:
					'\tconst built = login.kind === "servedLogin" ? { name: login.name, base: login.base, file: login.file } : undefined\n',
				why: "A served login is read off any value whose kind is a served login's, its file taken unread: a copy of a built one builds a layer, and one whose file is null fails the layer as a defect where it is loaded."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original:
					'\tconst transport = parseTransport(transportRead.value, [...where, "transport"])',
				replacement: "\tconst transport = parseTransport(transportRead.value, where)",
				why: "A transport setting's refusal names it as the block's own, its path missing \"transport\"."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: '\tunixSocket: ["kind", "directory", "port"],',
				replacement: '\tunixSocket: ["kind", "directory", "port", "credential"],',
				why: "A credential beside a Unix socket is admitted, so a JavaScript caller's password sits unused where the server authenticates the account."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original:
					"const isRoleSecret = (value: unknown): value is RoleSecret => Predicate.isFunction(value)",
				replacement:
					"const isRoleSecret = (value: unknown): value is RoleSecret => value !== undefined",
				why: "A credential's secret that is no function of the role, a constant Redacted or Effect among them, is admitted, so the credential stage calls what cannot be called, and a connection grizzle signs in as another role would sign in with one role's credential (R29)."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original:
					'\tif (typed.kind !== "directTls" || !own.includes("credential")) {\n\t\treturn { kind: "absent" }\n\t}\n\tconst at: SettingPath = [...where, "credential"]\n\tconst given: unknown = Object.getOwnPropertyDescriptor(typed, "credential")?.value',
				replacement:
					'\tif (typed.kind !== "directTls" || !("credential" in typed)) {\n\t\treturn { kind: "absent" }\n\t}\n\tconst at: SettingPath = [...where, "credential"]\n\tconst given: unknown = Reflect.get(typed, "credential")',
				why: "A credential the transport only inherits, from its prototype, is read as its own, so a transport with no credential of its own signs in with one it never stated."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: '\t\t\tconst key = kind === "password" ? "password" : "token"',
				replacement: '\t\t\tconst key = "password"',
				why: "A bearer token's secret is read as a password's, so a bearer credential whose token is no function is refused at a setting it never gave."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: "\t\t\t\t\t? Result.succeed({ kind, attach, idleSessionTimeout })\n",
				replacement: '\t\t\t\t\t? Result.succeed({ kind: "kept", instances: 1 })\n',
				why: "A closing pool's attach is dropped where its bounds are parsed, so the layer keeps every session for its life and the platform that freezes the process is never handed the pool."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: "\t\t\t\t\tintegerIn(idleSessionTimeout, 1, mostIdleSessionTimeout)\n",
				replacement: "\t\t\t\t\tintegerIn(idleSessionTimeout, 0, mostIdleSessionTimeout)\n",
				why: "A closing pool of idleSessionTimeout 0 is built: its sessions start with PostgreSQL's 'no timeout', so the server never ends a frozen instance's session."
			}
		]
	})

/**
 * DbLayer.make refuses at stage config exactly the process environments that set PGREPLICATION, and builds under
 * PGOPTIONS.
 *
 * Budget: its suite's count before the conversion (unit/adapter/layer-environment: 200 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const dbLayerMakeRefusesAtStageConfigExactlyTheProcessEnvironmentsThatSetPGREPLICATIONAndBuildsUnderPGOPTIONS =
	property.explore((source) => [source.draw(drawnGen), source.draw(environmentGen)] as const, {
		needs: {},
		situations: [
			"refused PGREPLICATION set",
			"refused PGREPLICATION beside PGOPTIONS set",
			"built with PGOPTIONS set",
			"built with a variable empty",
			"built beside a variable grizzle sets"
		] satisfies ReadonlyArray<Reached<EnvironmentFeature>>,
		check:
			(_, k: Case<EnvironmentFeature>) =>
			([d, e]) =>
				Effect.gen(function* () {
					const exit = yield* processEnvironment(processValues(e)).pipe(
						Effect.andThen(built(DbLayer.make(d.config))),
						Effect.scoped
					)
					const options = e.variables.PGOPTIONS
					if (e.variables.PGREPLICATION.kind !== "text") {
						assert.ok(
							Exit.isSuccess(exit),
							`an environment that sets no PGREPLICATION is refused: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""}`
						)
						if (options.kind === "text") {
							k.note("built with PGOPTIONS set")
						}
						if (Arr.some(pgStartupVariables, (v) => e.variables[v].kind === "empty")) {
							k.note("built with a variable empty")
						}
						if (Arr.isReadonlyArrayNonEmpty(e.stated)) {
							k.note("built beside a variable grizzle sets")
						}
						return
					}
					assert.ok(Exit.isFailure(exit), "PGREPLICATION builds a layer")
					const error = Cause.squash(exit.cause)
					assert.ok(error instanceof OpenError, `the environment fails with ${String(error)}`)
					assert.equal(error.stage, "config")
					assertThat(
						error.reason,
						eq<OpenReason>(new ConnectionEnvironmentRefused({ variable: "PGREPLICATION" })),
						"the environment's refusal names PGREPLICATION and carries no value"
					)
					k.note("refused PGREPLICATION set")
					if (options.kind === "text") {
						k.note("refused PGREPLICATION beside PGOPTIONS set")
					}
				}),
		oracle: {
			kind: "specification",
			name: "a login's layer is refused exactly when PGREPLICATION holds a text"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/connection/environment.ts",
				original: "\t\tconst value = env[variable]\n",
				replacement: '\t\tconst value = env[variable] ?? env["PGOPTIONS"]\n',
				why: "A login's layer is refused under PGOPTIONS too."
			}
		]
	})

/**
 * DbLayer.make judges a token at stage token before any connection: no token68 a TokenMalformed, a token the role does
 * not take (one where it reads no context, none where it reads one) a TokenUnmatched before verify runs, verify's
 * refusal or throw a TokenRefused, a payload that does not decode a ClaimRefused.
 *
 * Budget: its rotating stream runs its suite's 150 independent cases from before the conversion
 * (unit/adapter/layer-token, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (tokenSpace), so
 * its steered phase is one case per situation, derived, where the runner's cap of 200 stood since two throws went
 * unreached at TEST_SEED=1 under 96 (2026-11-16 08:21Z).
 */
export const dbLayerMakeJudgesATokenAtStageTokenBeforeAnyConnectionNoToken68ATokenMalformedVerifysRefusalOrThrowATokenRefusedAPayloadThatDoesNotDecodeAClaimRefused =
	property.explore(tokenSpace, {
		needs: {},
		situations: tokenSituations satisfies ReadonlyArray<Reached<TokenFeature>>,
		check:
			(_, k: Case<TokenFeature>) =>
			([d, c]) =>
				Effect.gen(function* () {
					let verified = 0
					let opened = 0
					const thrown: Array<Error> = []
					const refusal = new TokenRefused({ cause: "the verifier refused the token" })
					const outage = new VerifierUnavailable({ cause: { status: 503 } })
					const verify = (): Effect.Effect<unknown, TokenRefused | VerifierUnavailable> => {
						verified++
						const behaviour = c.verify
						switch (behaviour.kind) {
							case "refuses":
								return Effect.fail(refusal)
							case "unavailable":
								return Effect.fail(outage)
							case "throws": {
								const error = thrownValue(behaviour.thrown)
								thrown.push(error)
								throw error
							}
							case "returns":
								return Effect.succeed(payloadValue(behaviour.payload))
						}
					}
					const open = memoryEndpoint(closingMaterial, (secure) => {
						secure.destroy()
					})
					const config: DbConfigShape<typeof Claiming> & { readonly login: typeof ClaimingServed } =
						{
							...d.config,
							login: ClaimingServed,
							verify,
							transport: {
								...memoryTransport(closingMaterial, () => {
									opened++
									return open()
								}),
								credential: d.config.transport.credential
							}
						}
					/** The options as a JavaScript caller hands them, whatever the role takes. */
					const options = c.opening.handed === "token" ? { token: c.token } : {}
					const opening: Effect.Effect<
						unknown,
						OpenError,
						DbLayerOf<typeof Claiming, "transaction">
					> = c.opening.role === "owner"
						? Db.open(ClaimingServed.roles.owner, trusted(options))
						: Db.open(ClaimingServed.roles.browser, trusted(options))
					const exit = yield* Effect.exit(
						opening.pipe(withLayer(DbLayer.make(config)), Effect.scoped)
					)
					const verdict = tokenVerdict(c)
					const reachesVerify =
						verdict.kind !== "TokenMalformed" &&
						verdict.kind !== "TokenUnmatched" &&
						c.opening.role === "owner"
					assert.equal(
						verified,
						reachesVerify ? 1 : 0,
						"verify runs once on the token68 of a role reading a context, and never on any other token"
					)
					assert.equal(opened, 0, "Db.open opens no socket, whatever the token")
					if (verdict.kind === "opened") {
						assert.ok(
							Exit.isSuccess(exit),
							`decoded claims open a Db, though the endpoint ends every connection: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""}`
						)
						k.note(
							c.opening.role === "owner" ? "claims decoded" : "no token for a role reading none"
						)
						return
					}
					assert.ok(Exit.isFailure(exit), "a refused token opens no Db")
					const error = Cause.squash(exit.cause)
					assert.ok(error instanceof OpenError, String(error))
					const served = openCallError(error)
					if (verdict.kind === "VerifierUnavailable") {
						assert.equal(error.stage, "token")
						assert.ok(error.reason === outage, "verify's own VerifierUnavailable")
						assert.equal(error.retry, "safe", "an unavailable verifier's open may be retried")
						assert.equal(
							served._tag,
							"unavailable",
							"over HTTP, an unavailable verifier is no refused token"
						)
						assert.equal(served.retry, "safe")
						k.note("verify's verifier unavailable")
						return
					}
					assert.equal(error.retry, "never", "every other open meets the same answer again")
					assert.notEqual(
						served.retry,
						"safe",
						"over HTTP, no other refusal of the open is retried"
					)
					switch (verdict.kind) {
						case "TokenMalformed":
							assert.equal(error.stage, "token")
							assert.ok(error.reason instanceof TokenMalformed, String(error.reason))
							k.note("a token that is no token68")
							break
						case "TokenRefused":
							assert.equal(error.stage, "token")
							assert.ok(error.reason instanceof TokenRefused, String(error.reason))
							if (c.verify.kind === "throws") {
								assert.deepEqual([error.reason.cause], thrown, "the throw is its cause")
								k.note(`verify throws ${c.verify.thrown}`)
							} else {
								assert.ok(error.reason === refusal, "verify's own TokenRefused")
								k.note("verify refuses")
							}
							break
						case "PayloadRefused":
							assert.equal(error.stage, "token")
							assert.ok(error.reason instanceof PayloadRefused, String(error.reason))
							k.note("refused a payload that is no object")
							break
						case "ClaimRefused":
							assert.equal(error.stage, "token")
							assert.deepEqual(
								error.reason,
								new ClaimRefused({ context: "Session", fault: verdict.fault })
							)
							k.note(`refused ${verdict.fault.kind}`)
							break
						case "TokenUnmatched":
							assert.equal(error.stage, "token")
							assert.deepEqual(
								error.reason,
								new TokenUnmatched({ role: c.opening.role, fault: verdict.fault })
							)
							assert.equal(served._tag, "tokenRefused", "over HTTP, a refused token")
							k.note(
								verdict.fault === "absent"
									? "no token for a role reading a context"
									: "a token for a role reading none"
							)
							break
					}
				}),
		oracle: {
			kind: "specification",
			name: "the README's order of Db.open's stages and their reasons, over the drawn verify and payload"
		},
		budget: { floor: 38, steered: tokenSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/served.ts",
				original: '\t\t\t\t: Result.fail("absent")',
				replacement: '\t\t\t\t: Result.succeed({ kind: "tokenless" })',
				why: "A role reading a token's context opens with no token, its Db holding no fact of the context: the in-process door drops the requirement the HTTP door keeps (neon-r3 pub-client-http#6b)."
			},
			{
				file: "packages/grizzle/src/adapter/db/served.ts",
				original:
					'\t\t\treturn given.kind === "anonymous" ? Result.succeed(tokenless) : Result.fail("unread")',
				replacement: "\t\t\treturn Result.succeed(tokenless)",
				why: "A token handed a role reading no context is dropped unseen, the open passing as if none were given (neon-r3 pub-db#8)."
			},
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original: 'fault: { kind: "refused", field: field.name, fault: text.error }',
				replacement: 'fault: { kind: "refused", field: field.name, fault: "textType" }',
				why: "A claim its field's encoder refuses names no fault of the encoder's own, so a uuid claim given null or a number reads as one of the wrong type: the refusal drops what the encoder said (neon-r2 repr-errors#9)."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\tVerifierUnavailable: { kind: "unavailable", cause: "verifierUnavailable" },',
				replacement: '\tVerifierUnavailable: "tokenRefused",',
				why: "An unavailable verifier reads over HTTP as a refused token, never retried: a call met while the verifier is down fails for good."
			},
			{
				file: "packages/grizzle/src/adapter/errors/execution.ts",
				original: '\treason._tag === "VerifierUnavailable" ? "safe" : "never"',
				replacement: '\t"never"',
				why: "Db.open's OpenError of an unavailable verifier says never to retry, as a refused token's does."
			},
			{
				file: "packages/grizzle/src/adapter/connection/environment.ts",
				original: '\t\treturn value !== undefined && value !== ""',
				replacement: '\t\treturn value !== ""',
				why: 'Operator mutant (conjunct) at packages/grizzle/src/adapter/connection/environment.ts:44 in startupVariableSet: `value !== undefined && value !== ""` becomes `value !== ""`; the property fails (lane CATCH, grizzle 0baff5d6).'
			}
		]
	})
