/**
 * Where `grizzle migrate` and `grizzle drift` connect, generated: the configuration's connection, and nothing else.
 *
 * - Agreement: a connection drawn with tricky parts (reserved and non-ASCII characters in the role, password, database,
 *   host, servername and socket directory, the host never a path, IPv6 hosts, ports across their range, a CA as one
 *   text or a list, the password a function of the role, or a Unix socket's directory, an absolute path, and no password)
 *   resolves to exactly the drawn role and connection, its CA the bundle TLS is handed: the parse of the connection
 *   (adapter/connection/config.ts, whose faults test/unit/adapter/layer.test.ts injects through DbLayer.make) plus the
 *   role and the password kept as given, and the driver as the three classes it reads off the given module once (its
 *   Client, Pool and DatabaseError), never the module itself, so no getter of another member runs.
 * - The role, the one setting a migration connection adds: one that is not a nonempty string, or none, is refused at
 *   stage config as a ConnectionRefused whose setting is `["connection", "role"]` and whose rule is a nonempty string
 *   (SettingFault), and no refusal holds the password.
 * - A connection Effect that dies, its code throwing (an Error, an application's tagged error holding the password Redacted, a
 *   value that is no Error, an Error whose message throws when read), each holding the password, is refused at stage
 *   config as ConnectionFailed, which holds exactly its failure or defect, Redacted, and states of it exactly an Error's name and
 *   message, nothing of a value that is no Error, and an unreadable message as unreadable: so it states no password.
 * - A connection Effect that reads its CA through the command line's FileSystem resolves to the CA it read.
 * - The process environment, the one node-postgres reads: drawn with `PGOPTIONS` and `PGREPLICATION` each absent, empty
 *   or at a text, a migration's is refused at stage environment exactly when one holds a text, with a
 *   ConnectionEnvironmentRefused naming the first of them and quoting no value, since an owner's session sets no
 *   options of its own and pg would send both at its startup.
 *
 * Oracles: the drawn connection itself, the role and password as given and the parse's fields (agreement); the
 * specification of each refusal, its stage, reason and named setting, over the role faults, the thrown values and the
 * environments drawn.
 *
 * Features: the connection's tricky shapes, each role fault, each thrown value, and each environment's verdict.
 */
import { assert, lacksText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Record as Rec, Redacted } from "effect"
import { ConnectionEnvironmentRefused } from "#adapter/errors/failures.ts"
import { ownerEnvironment, resolveConnection, runConnection } from "#cli/connection.ts"
import { refusedAt, succeeded } from "#test/support/assert.ts"
import {
	pgStartupVariables,
	processEnvironment,
	processValue,
	valueMark,
	variableGen
} from "#test/support/process-env.ts"
import {
	type ConnectionFeature,
	connectionFeatures,
	drawnGen,
	faulty,
	fields,
	givenFields,
	notes,
	type OwnerEnvironment,
	type OwnerEnvironmentFeature,
	reported,
	roleFaultGen,
	signInFaultGen,
	type SignInFaultKind,
	signInFaultKinds,
	signInRefusal,
	withoutSignIn,
	misrouted,
	networkDrawnGen,
	type RoleFaultKind,
	roleFaultKinds,
	roleRefusal,
	routingFaultGen,
	type RoutingFaultKind,
	routingFaultKinds,
	routingRefusal,
	textPart,
	thrownCase,
	type ThrownKind,
	thrownKinds,
	typedOf,
	typedReading
} from "#test/unit/cli/connection.fixtures.ts"

/**
 * The configuration's connection, generated resolves to exactly the drawn role and connection.
 *
 * Budget: its suite's count before the conversion (unit/cli/connection-agreement: 200 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theConfigurationsConnectionGeneratedResolvesToExactlyTheDrawnRoleAndConnection =
	property.explore(drawnGen, {
		needs: {},
		situations: connectionFeatures satisfies ReadonlyArray<Reached<ConnectionFeature>>,
		check: (_, c: Case<ConnectionFeature>) => (d) =>
			Effect.sync(() => {
				c.noteAll(notes(d))
				const given = typedOf(d)
				const resolved = succeeded(resolveConnection(given), "the drawn connection")
				assert.deepEqual(fields(resolved, given), givenFields(given))
			}),
		oracle: {
			kind: "specification",
			name: "the drawn connection, its role and password as given and the parse's fields"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: "\t\t\tauthority,\n\t\t\tservername,\n\t\t\tcredential: credential.success,\n",
				replacement:
					"\t\t\tauthority,\n\t\t\tservername: host,\n\t\t\tcredential: credential.success,\n",
				why: "The parsed transport names its host as the servername TLS verifies, where the configuration names its own: the drawn connection's servername is not resolved; the agreement fails."
			},
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: '\t\t\t\t? Result.succeed({ kind: "branch", branch: branchId(branch) })\n',
				replacement: "\t\t\t\t? Result.succeed(direct)\n",
				why: "A branch's routing is parsed as direct: the drawn branch is not resolved, and its sessions would name the role alone, which PlanetScale's router refuses (28000 invalid user format)."
			}
		]
	})

/**
 * The configuration's connection, generated refuses a network transport's routing that is none, no object, of a kind
 * no routing has, a branch id outside its alphabet or empty, or a direct routing holding a setting, at stage config,
 * naming the setting and its rule and never quoting the password.
 */
export const theConfigurationsConnectionGeneratedRefusesARoutingThatIsNoneMalformedOrABranchIdOutsideItsAlphabetAtStageConfigNamingIt =
	property.explore(
		(source) => [source.draw(networkDrawnGen), source.draw(routingFaultGen)] as const,
		{
			needs: {},
			situations: routingFaultKinds satisfies ReadonlyArray<Reached<RoutingFaultKind>>,
			check:
				(_, c: Case<RoutingFaultKind>) =>
				([d, f]) =>
					Effect.sync(() => {
						c.note(f.kind)
						routingRefusal(resolveConnection(misrouted(d, f)), f, d.password)
					}),
			oracle: {
				kind: "specification",
				name: "a routing that is no Routing is refused at stage config, naming connection.transport.routing's setting and rule"
			},
			budget: { floor: 25, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/connection/config.ts",
					original:
						"\t\tArr.some(branchUnits, (range) => unit >= range.least && unit <= range.most)\n",
					replacement:
						'\t\tunit === "" || Arr.some(branchUnits, (range) => unit >= range.least && unit <= range.most)\n',
					why: "An empty branch id is admitted: its sessions would name `<role>.`, which routes to no branch."
				},
				{
					file: "packages/grizzle/src/adapter/connection/config.ts",
					original: '\t{ least: "a", most: "z" }\n',
					replacement: '\t{ least: "A", most: "z" }\n',
					why: "A branch id holding a capital or an ASCII punctuation between Z and a is admitted."
				},
				{
					file: "packages/grizzle/src/adapter/connection/config.ts",
					original:
						"\t\t\treturn Option.match(unknownKey(Rec.keys(setting), routingSettings.direct, at), {\n",
					replacement:
						"\t\t\treturn Option.match(unknownKey(Rec.keys(setting), routingSettings.branch, at), {\n",
					why: "A direct routing holding a branch is admitted, its branch silently dropped."
				}
			]
		}
	)

/**
 * The configuration's connection, generated refuses a role that is no nonempty string, or none, at stage config,
 * naming it and never quoting the password.
 *
 * Budget: its suite's count before the conversion (unit/cli/connection-role-faults: 100 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const theConfigurationsConnectionGeneratedRefusesARoleThatIsNoNonemptyStringOrNoneAtStageConfigNamingItAndNeverQuotingThePassword =
	property.explore((source) => [source.draw(drawnGen), source.draw(roleFaultGen)] as const, {
		needs: {},
		situations: roleFaultKinds satisfies ReadonlyArray<Reached<RoleFaultKind>>,
		check:
			(_, c: Case<RoleFaultKind>) =>
			([d, f]) =>
				Effect.sync(() => {
					c.note(f.kind)
					roleRefusal(resolveConnection(faulty(d, f)), d.password)
				}),
		oracle: {
			kind: "specification",
			name: "a role that is no nonempty string is refused at stage config, naming connection.role"
		},
		budget: { floor: 25, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original: '\t\treturn typeof role === "string" && role !== ""',
				replacement: '\t\treturn typeof role === "string"',
				why: "An empty role is admitted."
			}
		]
	})

/**
 * The configuration's connection, generated refuses a sign-in that is no function of the block's own (none, another
 * kind, an inherited one or a getter) at stage config, naming connection.signIn and never quoting the password.
 */
export const theConfigurationsConnectionGeneratedRefusesASignInThatIsNoOwnFunctionAtStageConfigNamingIt =
	property.explore((source) => [source.draw(drawnGen), source.draw(signInFaultGen)] as const, {
		needs: {},
		situations: signInFaultKinds satisfies ReadonlyArray<Reached<SignInFaultKind>>,
		check:
			(_, c: Case<SignInFaultKind>) =>
			([d, f]) =>
				Effect.sync(() => {
					c.note(f.kind)
					signInRefusal(resolveConnection(withoutSignIn(d, f)), d.password)
				}),
		oracle: {
			kind: "specification",
			name: "a sign-in that is no function of the block's own is refused at stage config, naming connection.signIn"
		},
		budget: { floor: 25, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/connection/config.ts",
				original:
					'			const given: unknown = Object.getOwnPropertyDescriptor(block, "signIn")?.value\n',
				replacement: "\t\t\tconst given: unknown = block.signIn\n",
				why: "An inherited sign-in or a getter's is read as the block's: the parse runs the getter, and admits a function the block does not hold."
			}
		]
	})

/** The command line's FileSystem as a test gives it: `files` read by path, every other operation unsupported. */
const withFiles =
	(files: Readonly<Record<string, string>>) =>
	<A, E, R>(effect: Effect.Effect<A, E, R>) =>
		Effect.provideService(
			effect,
			FileSystem.FileSystem,
			FileSystem.makeNoop({
				readFileString: (path) =>
					Rec.has(files, path)
						? Effect.succeed(files[path] ?? "")
						: Effect.die(new Error(`no file ${path}`))
			})
		)

/**
 * The configuration's connection, generated refuses a connection Effect that dies at stage config, holding
 * its failure or defect, stating an Error's message and never the password.
 *
 * Budget: its suite's count before the conversion (unit/cli/connection-threw: 100 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theConfigurationsConnectionGeneratedRefusesAConnectionThatFailsOrDiesAtStageConfigHoldingItsCauseStatingAnErrorsMessageAndNeverThePassword =
	property.explore(
		(source) =>
			[source.draw(element(thrownKinds)), source.draw(textPart), source.draw(drawnGen)] as const,
		{
			needs: {},
			situations: thrownKinds satisfies ReadonlyArray<Reached<ThrownKind>>,
			check:
				(_, c: Case<ThrownKind>) =>
				([kind, said, d]) =>
					Effect.gen(function* () {
						c.note(kind)
						const thrown = thrownCase(kind, said, d.password)
						const connect = Effect.sync(() => {
							throw thrown.value
						}).pipe(Effect.as(typedOf(d)))
						const result = yield* Effect.result(connect.pipe(runConnection, withFiles({})))
						const refused = refusedAt(result, "stage", "config")
						const reason = refused.reason
						if (reason._tag !== "ConnectionFailed") {
							return assert.fail(`a ConnectionFailed, not ${reason._tag}`)
						}
						assert.ok(
							Redacted.isRedacted(reason.thrown.cause),
							"the refusal holds its cause Redacted"
						)
						assert.ok(
							Redacted.value(reason.thrown.cause) === thrown.value,
							"the refusal holds exactly what the connection failed or died with"
						)
						assert.deepEqual(
							reason.thrown.said,
							thrown.said,
							"the refusal states exactly an Error's name and message"
						)
					}),
			oracle: {
				kind: "specification",
				name: "what a refusal states of a failure or defect (cli/errors.ts Said), and the value itself"
			},
			budget: { floor: 25, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/errors.ts",
					original: "\tvalue instanceof CompileError",
					replacement: "\tError.isError(value)",
					why: "Operator mutant (widening) in isCompileError: `value instanceof CompileError` becomes `Error.isError(value)`, any Error taken for a CompileError; the property fails."
				},
				{
					file: "packages/grizzle/src/cli/connection.ts",
					original: "\t\t\tCause.hasInterruptsOnly(cause)\n\t\t\t\t? Effect.interrupt",
					replacement: "\t\t\t!Cause.hasInterruptsOnly(cause)\n\t\t\t\t? Effect.failCause(cause)",
					why: "A connection Effect's failure or defect is not refused as ConnectionFailed but passes through as the command's own defect, holding what the application failed with unredacted (R60)."
				}
			]
		}
	)

/**
 * The configuration's connection, generated, read as an Effect that reads its CA through the command line's
 * FileSystem, resolves to exactly the CA it read: the connection runs under the services the command line gives it.
 */
export const theConfigurationsConnectionReadsItsCaThroughTheCommandLinesFileSystem =
	property.explore((source) => [source.draw(drawnGen), source.draw(textPart)] as const, {
		needs: {},
		situations: [],
		check:
			() =>
			([d, name]) =>
				Effect.gen(function* () {
					const path = `/certs/${name}.pem`
					const ca = `-----BEGIN CERTIFICATE-----\nMIIB${name.length}\n-----END CERTIFICATE-----\n`
					const connect = Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const read = yield* Effect.orDie(fs.readFileString(path))
						return typedReading(d, read)
					})
					const resolved = yield* connect.pipe(runConnection, withFiles({ [path]: ca }))
					assert.deepEqual(
						resolved.transport.kind === "directTls" ? resolved.transport.ca : [ca],
						[ca],
						"the CA the connection read through the FileSystem"
					)
				}),
		oracle: {
			kind: "specification",
			name: "the CA text the test's FileSystem holds at the read path"
		},
		budget: { floor: 10, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/connection.ts",
				original: "\tconnect.pipe(",
				replacement: '\tEffect.die(new Error("the connection is called as a function")).pipe(',
				why: "The connection is not run as the Effect the configuration gives, under the command line's services, so the CA it reads never reaches the parse (R60); the property fails."
			}
		]
	})

/**
 * The migration's process environment, generated refuses at stage environment exactly the environments that set
 * PGREPLICATION, naming it, and admits one that sets PGOPTIONS, which reaches no owner's session: each sets its own
 * options, generic plans (physical/ddl/startup.ts ownerStartupOptions).
 */
export const theMigrationsProcessEnvironmentGeneratedRefusesAtStageEnvironmentExactlyTheEnvironmentsThatSetPGREPLICATION =
	property.exhaust(
		finite((source): OwnerEnvironment => ({
			PGOPTIONS: source.draw(variableGen),
			PGREPLICATION: source.draw(variableGen)
		})),
		{
			box: "each value of PGOPTIONS beside each of PGREPLICATION",
			needs: {},
			situations: [
				"refused PGREPLICATION",
				"refused PGREPLICATION beside PGOPTIONS set",
				"admitted with PGOPTIONS set",
				"admitted with a variable empty",
				"admitted with neither set"
			] satisfies ReadonlyArray<Reached<OwnerEnvironmentFeature>>,
			check: (_, c: Case<OwnerEnvironmentFeature>) => (e) =>
				Effect.gen(function* () {
					const result = yield* processEnvironment(
						Rec.fromEntries(
							Arr.map(pgStartupVariables, (name) => [name, processValue(e[name])] as const)
						)
					).pipe(Effect.andThen(Effect.result(ownerEnvironment)), Effect.scoped)
					if (e.PGREPLICATION.kind !== "text") {
						succeeded(result, "an environment that sets no PGREPLICATION")
						c.note(
							e.PGOPTIONS.kind === "text"
								? "admitted with PGOPTIONS set"
								: Arr.some(pgStartupVariables, (name) => e[name].kind === "empty")
									? "admitted with a variable empty"
									: "admitted with neither set"
						)
						return
					}
					const refused = refusedAt(result, "stage", "environment")
					assert.ok(
						refused.reason instanceof ConnectionEnvironmentRefused,
						`the environment's refusal is ${refused.reason._tag}`
					)
					assert.equal(refused.reason.variable, "PGREPLICATION")
					lacksText(reported(refused), valueMark, "the refusal holds a value")
					c.note("refused PGREPLICATION")
					if (e.PGOPTIONS.kind === "text") {
						c.note("refused PGREPLICATION beside PGOPTIONS set")
					}
				}),
			oracle: {
				kind: "specification",
				name: "an environment that sets PGREPLICATION to a text is refused, its value never quoted, and PGOPTIONS admitted"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/connection/environment.ts",
					original: "\t\tconst value = env[variable]\n",
					replacement: '\t\tconst value = env[variable] ?? env["PGOPTIONS"]\n',
					why: "An owner's environment refused for PGOPTIONS, which reaches none of its sessions now that each sets its own options."
				}
			]
		}
	)
