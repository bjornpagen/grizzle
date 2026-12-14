/**
 * readCallError and applyCallError (packages/grizzle/src/adapter/live/call-error.ts): a statement's refusal, on a read
 * or a write, read as the call error a live answer ends with, through the shell's own classification of the server's
 * report (deadlockRefusal). Every SQLSTATE the runtime branches on is drawn, and PostgreSQL's refusal of a
 * parameter's value by its pattern (ParamRejected) at every place of a bounded box: a scalar parameter or a relation
 * parameter's field, its names holding `a` and `.`, so two places a text joining names spells alike are both in it
 * (the scalar `a.a` and the field `a` of `a`), each on a read and on a write.
 *
 * - The error is retry `safe` exactly where PostgreSQL rolled a write's whole transaction back as a deadlock's victim,
 *   40P01, so nothing committed and the same call may succeed; every other refusal of a statement, and every refusal of
 *   a read, which retries nothing, is retry `never`; its message is the failure's own. Oracle: PostgreSQL's
 *   documentation of deadlock_detected.
 * - A pattern's refusal is `paramRejected`, its `param` the refused place as data (docs/errors-and-concurrency.md "Errors and outcomes"), and
 *   the wire carries every error unchanged (decode after encode, live/codec.ts slotEncoders and slotDecoders).
 *
 * Features: a deadlock's refusal of a write, another refusal and a pattern's refusal, each on a read and on a write.
 *
 * A pattern's refusal at each place a declaration's pattern domains name (physical/ddl/domains.ts paramDomainsOf, what
 * a served file's refusals hold), over a read declaring a relation parameter of every name of one to three of `a` and
 * `.` and the scalar parameter named as its field `code` joined to its name by a dot, `<name>.code`:
 *
 * - Exact: the places its refusals read as, on a read and on a write and off the wire, are exactly the two declared,
 *   the scalar parameter by its name and the relation parameter's field by both names, though one text spells both.
 *   Oracle: the declaration.
 *
 * Features: a relation parameter's name holding a dot, and one holding none.
 *
 * Every source's reading (call-error.ts readings), over every source a call's failure is met at (live/events.ts
 * failures), exhausted:
 *
 * - Exact: the kinds its table reads its failures as are exactly the kinds the event model gives the source, so each
 *   kind the document lists for a source is one some failure there reads as, and its type holds every producer of the
 *   source to them. Oracle: the classification's own tables, beside the model's.
 *
 * Features: every source.
 *
 * A session never had (call-error.ts connectCallError), over drawn driver failures: the server's refusal of a startup
 * by a SQLSTATE (each condition errcodes.txt lists for the classes a connection meets, 08, 28, 53 and 57, every class's
 * own code, a drawn code within any of its 43 classes, and any five characters a SQLSTATE may be), the socket's failure
 * by a code (each errno name of this platform, os.constants.errno, the resolver's, Node's own and any drawn one), a TLS
 * handshake's failure by a code (a certificate's or a negotiation's), and every other way an attempt
 * ends, each met by a read, a write, a live source's open and a live leader's candidacy; a released layer's lease, met
 * by a read and a write; a live source's open session lost by the transport, ended by the server with a drawn
 * SQLSTATE, or refused a statement with one, met by the source and by its leader; and pg's refusal of a query on a
 * connection still standing (DriverFailure, wire/session.ts unexplained and batch.ts broken), met on every path:
 *
 * - Total and exact: the call error is the oracle table's, its kind and its reason, the table written from
 *   PostgreSQL 19's errcodes.txt (class 28, Invalid Authorization Specification, is the login's refusal and 28P01,
 *   invalid_password, the password's; 53300 too_many_connections; 57P01 admin_shutdown, 57P02 crash_shutdown, 57P03
 *   cannot_connect_now, 08006 connection_failure, a router's failover's (PlanetScale's "no primary available"), and 25006
 *   read_only_sql_transaction, a write on a node a failover left read-only; any
 *   other SQLSTATE its own code), a session ended by the server or a statement refused by its
 *   SQLSTATE alike, and from docs/errors-and-concurrency.md "Errors and outcomes" for the socket's codes, a session the transport lost
 *   (`sessionLost`) and every other end; its retry is `never` unless it is `unavailable`; its message is the
 *   failure's own; and
 *   the wire carries it unchanged (decode after encode, live/codec.ts slotEncoders and slotDecoders).
 *
 * Oracle: errcodes.txt's conditions and classes, and the README's reasons, as the table below.
 *
 * Features: every reason, `failed`, and every path.
 */
import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, fieldsAre, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { ExecutionFailure, ReadFailure } from "#adapter/errors/execution.ts"
import { CallInputRefused, InputTooLarge } from "#adapter/errors/failures.ts"
import {
	applyCallError,
	readCallError,
	readings,
	sourceCallError
} from "#adapter/live/call-error.ts"
import { LeaderFailed } from "#adapter/live/leader.ts"
import { EncodingFailure } from "#compiler/core/errors.ts"
import type { ParamPlace } from "#compiler/core/identity.ts"
import {
	type CallError,
	type FailureSource,
	failures,
	type InputReason
} from "#compiler/live/events.ts"
import { type SharedCause, sharedCauses, sources } from "#test/unit/live/call-error.dictionary.ts"
import {
	calledWith,
	type ConnectFeature,
	type DeclaredFeature,
	decodedOff,
	expectedOf,
	joinedPlaces,
	type Met,
	metGen,
	paramName,
	reachedOf,
	readsRetrySafeRefusal,
	refusalMet,
	passing,
	rolledBack,
	sharedCauseOf,
	statedOf,
	statementRefusal
} from "#test/unit/live/call-error.fixtures.ts"

/**
 * A statement's refusal read by readCallError and applyCallError is retry safe exactly where PostgreSQL rolled back for
 * a concurrent transaction or its SQLSTATE names a cause that may pass, read alike on a read and a write as at a
 * connection's startup, a pattern's refusal names its place, and the wire carries it.
 */
export const aStatementsRefusalIsRetrySafeExactlyWherePostgreSQLRolledBackAPatternsNamesItsPlaceAndTheWireCarriesIt =
	property.exhaust(
		finite((source) => ({
			refusal: source.draw(statementRefusal),
			program: source.draw(element(["read", "write"] as const))
		})),
		{
			needs: {},
			situations: [
				"a deadlock's refusal of a write",
				"a refusal that may pass",
				"another refusal of a read",
				"another refusal of a write",
				"a pattern's refusal of a read",
				"a pattern's refusal of a write"
			] satisfies ReadonlyArray<Reached<Met>>,
			check:
				(_, c: Case<Met>) =>
				({ refusal, program }) =>
					Effect.sync(() => {
						const { read, write } = refusalMet(refusal)
						const refused = program === "read" ? read : write
						const error = program === "read" ? readCallError(read) : applyCallError(write)
						const passes = refusal.kind === "server" && passing.has(refusal.sqlstate)
						const safe =
							passes ||
							(program === "write" && refusal.kind === "server" && rolledBack.has(refusal.sqlstate))
						assert.equal(error.retry, safe ? "safe" : "never")
						assertThat(
							error,
							fieldsAre<CallError>({ message: refused.message }),
							"the failure's own message"
						)
						assert.deepEqual(decodedOff(error), error, "the wire carries the error unchanged")
						if (refusal.kind === "pattern") {
							assertVariant(error, "_tag", "paramRejected", "a pattern's refusal of a parameter")
							assert.deepEqual(error.param, refusal.param, "the refused place, as data")
							c.note(
								program === "read"
									? "a pattern's refusal of a read"
									: "a pattern's refusal of a write"
							)
							return
						}
						c.note(
							passes
								? "a refusal that may pass"
								: safe
									? "a deadlock's refusal of a write"
									: program === "read"
										? "another refusal of a read"
										: "another refusal of a write"
						)
					}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's deadlock_detected rolls a write's transaction back; a SQLSTATE that may pass reads as it does at a startup; a pattern's refusal names its place"
			},
			box: "every SQLSTATE the runtime branches on, and a pattern's refusal at every scalar parameter named by one to three of a and ., and every field of one or two a of a relation parameter so named, on a read and on a write",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/live/codec.ts",
					original:
						"\tconst out: Record<string, WireJson> = { [wireTag]: error._tag, retry: error.retry }",
					replacement:
						"\tconst out: Record<string, WireJson> = { kind: error._tag, retry: error.retry }",
					why: "The wire writes a call error's tag under another member than the one the client reads, `_tag`, so a refusal sent over HTTP decodes as no error; the wire property fails."
				},
				{
					file: "packages/engine/src/live/events.ts",
					original:
						'\ttransient: { retry: "safe", payload: { message: "text", reason: "transientReason" } },',
					replacement:
						'\ttransient: { retry: "never", payload: { message: "text", reason: "transientReason" } },',
					why: "The classification table makes a transient failure retry never; the statement refusal's property fails."
				},
				{
					file: "packages/grizzle/src/adapter/live/call-error.ts",
					original: "\t\t\t\t\tparam: reason.param\n",
					replacement:
						'\t\t\t\t\tparam: { kind: "scalar", name: reason.param.kind === "scalar" ? reason.param.name : reason.param.name + "." + reason.param.field }\n',
					why: "A read's pattern refusal names its place by the text joining its names, so a field reads as the scalar parameter of that text; the refused place's assertion fails."
				},
				{
					file: "packages/grizzle/src/adapter/live/call-error.ts",
					original: "{ message: error.message, param: reason.param }",
					replacement:
						'{ message: error.message, param: { kind: "scalar", name: reason.param.name } }',
					why: "A write's pattern refusal names a field by its parameter alone; the refused place's assertion fails."
				},
				{
					file: "packages/engine/src/live/codec.ts",
					original: "\t\t\treturn { kind, name, field }",
					replacement: '\t\t\treturn { kind: "scalar", name: name + "." + field }',
					why: "The server writes a field's place as the scalar parameter of the text joining its names; the wire's round trip fails."
				},
				{
					file: "packages/engine/src/live/codec.ts",
					original:
						'\t\t? { kind: "field", name, field: trustedString(trustedMember(record, "field")) }',
					replacement: '\t\t? { kind: "scalar", name }',
					why: "The client reads a field's place as its parameter alone; the wire's round trip fails."
				}
			]
		}
	)

/**
 * A pattern's refusal at each place a declaration's pattern domains name reads as exactly that place, though a scalar
 * parameter's name is a relation parameter's and its field's joined by a dot.
 */
export const aPatternsRefusalAtEachDeclaredPlaceReadsAsThatPlaceThoughOneTextSpellsTwo =
	property.exhaust(finite(paramName), {
		needs: {},
		situations: [
			"a relation parameter's name holding a dot",
			"a relation parameter's name holding none"
		] satisfies ReadonlyArray<Reached<DeclaredFeature>>,
		check: (_, c: Case<DeclaredFeature>) => (name) =>
			Effect.sync(() => {
				const declared: ReadonlyArray<ParamPlace> = [
					{ kind: "scalar", name: `${name}.code` },
					{ kind: "field", name, field: "code" }
				]
				for (const program of ["read", "write"] as const) {
					const read = Arr.map(joinedPlaces(name), (param) => {
						const { read: onRead, write: onWrite } = refusalMet({ kind: "pattern", param })
						const error = decodedOff(
							program === "read" ? readCallError(onRead) : applyCallError(onWrite)
						)
						assertVariant(error, "_tag", "paramRejected", "a pattern's refusal of a parameter")
						return error.param
					})
					unorderedEqual(read, declared, `the places a refusal of a ${program} reads as`)
				}
				c.note(
					Str.includes(".")(name)
						? "a relation parameter's name holding a dot"
						: "a relation parameter's name holding none"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the declaration: the scalar parameter by its name, the relation parameter's field by both names"
		},
		box: "a relation parameter of every name of one to three of a and ., and the scalar parameter <name>.code",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/domains.ts",
				original: "\t\t\t{ param: place, patterns: regex.patterns }",
				replacement:
					'\t\t\t{ param: { kind: "scalar", name: paramPlaceText(place) }, patterns: regex.patterns }',
				why: "A served file's refusals name each domain's place by the text joining its names, so the field reads as the scalar parameter of that text; the declared places' assertion fails."
			}
		]
	})

/** Every source's reading reads its failures as exactly the kinds the event model gives its source. */
export const everySourcesReadingReadsItsFailuresAsExactlyTheKindsTheEventModelGivesItsSource =
	property.exhaust(finite(word(sources)), {
		needs: {},
		situations: sources satisfies ReadonlyArray<Reached<FailureSource>>,
		check: (_, c: Case<FailureSource>) => (source) =>
			Effect.sync(() => {
				const reading: ReadonlyArray<string> = readings[source]
				assertThat(
					Arr.dedupe(reading),
					setOf<string>(Arr.dedupe(failures[source])),
					`the reading of ${source}`
				)
				c.note(source)
			}),
		oracle: {
			kind: "specification",
			name: "the classification's own tables (call-error.ts readings) beside the event model's failures"
		},
		box: "every source a call's failure is met at",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\tConnectionLost: "transport",\n\tCommitLost: "transport",',
				replacement: '\tConnectionLost: "unavailable",\n\tCommitLost: "unavailable",',
				why: "The read's table reads a broken connection as unavailable, so no read failure reads as transport; the exact property fails."
			},
			{
				file: "packages/engine/src/live/events.ts",
				original: '\t\t"stale",\n\t\t"failed"',
				replacement: '\t\t"stale",\n\t\t"failed",\n\t\t"outsideWorld"',
				why: "The event model gives a read outsideWorld, which no read failure reads as; the exact property fails."
			},
			{
				file: "packages/engine/src/live/events.ts",
				original: '\t\t"paramRejected",\n\t\t"credentialRefused",',
				replacement: '\t\t"paramRejected",\n\t\t"transient",\n\t\t"credentialRefused",',
				why: "The event model gives a read transient, which no read failure reads as: a read runs READ COMMITTED or REPEATABLE READ READ ONLY and retries nothing, so its document's error union names a kind its call never ends with; the exact property fails (census X20, main at 0a6e28ed)."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\tCommitLost: "transport",',
				replacement: '\tCommitLost: "commitUnknown",',
				why: "The read's table reads a lost COMMIT as commitUnknown, which the event model gives no read; the exact property fails."
			}
		]
	})

/**
 * A cause a live read's source meets at its listener and at its leader alike reads as one kind, by the same reading:
 * each, a secret that is no key, an answer no format reads, a statement past a bound and pg's refusal of a query on a
 * connection still standing, meets the next attempt again, so it is `failed`, retry `never`, met by the listener's open
 * or by the leader's candidacy (sourceCallError over the cause, and over LeaderFailed of it).
 */
export const aCauseALiveSourceMeetsAtItsListenerAndAtItsLeaderReadsAsOneKindFailed =
	property.exhaust(finite(word(sharedCauses)), {
		needs: {},
		situations: sharedCauses satisfies ReadonlyArray<Reached<SharedCause>>,
		check: (_, c: Case<SharedCause>) => (tag) =>
			Effect.sync(() => {
				const cause = sharedCauseOf(tag)
				const listener = sourceCallError(cause, cause.message)
				const leader = sourceCallError(new LeaderFailed({ reason: cause }), cause.message)
				assert.equal(listener._tag, "failed", `${tag} at the listener is failed`)
				assert.equal(leader._tag, listener._tag, `${tag} at the leader reads as at the listener`)
				assert.equal(leader.retry, "never", `${tag} at the leader is never retried`)
				c.note(tag)
			}),
		oracle: {
			kind: "specification",
			name: "live/events.ts Retry: a cause the next attempt meets again is never retried"
		},
		box: "every cause both a live source's listener and its leader meet",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: "\treturn readAs(leaderReading[reason._tag], message)\n",
				replacement: '\treturn unavailable("leaderFailed", message)\n',
				why: "The leader reads a cause every candidacy meets again as unavailable leaderFailed, retry safe, where the listener reads it failed, as call-error.ts did; the property fails."
			}
		]
	})

/**
 * A session never had reads as the oracle table's kind and reason, by its SQLSTATE or its code, alike on every path,
 * and the wire carries it.
 *
 * Budget: its rotating stream runs its suite's 400 independent cases from before the conversion
 * (unit/live/call-error-connect, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (metGen), so
 * its steered phase is one case per situation, derived.
 */
export const aSessionNeverHadReadsAsTheOracleTablesKindAndReasonByItsSQLSTATEOrItsCodeAlikeOnEveryPathAndTheWireCarriesIt =
	property.explore(metGen, {
		needs: {},
		check:
			(_, notes: Case<ConnectFeature>) =>
			({ failure, path }) =>
				Effect.sync(() => {
					const expected = expectedOf(failure)
					const { error, own } = calledWith(failure, path)
					assert.deepEqual(statedOf(error), expected, `${Formatter.format(failure)} on ${path}`)
					assert.equal(
						error.retry,
						expected.kind === "unavailable" ? "safe" : "never",
						"retry safe only where the cause may pass"
					)
					assertThat(error, fieldsAre<CallError>({ message: own }), "the failure's own message")
					assert.deepEqual(decodedOff(error), error, "the wire carries the error unchanged")
					notes.note(reachedOf(expected))
					notes.note(path)
					if (failure.kind === "driver refused") {
						notes.note("a driver's refusal")
					}
					if (readsRetrySafeRefusal(failure, path)) {
						notes.note("a read's server refusal that may pass")
					}
				}),
		oracle: {
			kind: "specification",
			name: 'PostgreSQL 19\'s errcodes.txt and docs/errors-and-concurrency.md "Errors and outcomes", as a table of kinds and reasons'
		},
		budget: { floor: 100 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					'\t\t\tif (reason._tag === "ConnectionLost" && reason.ended.by === "server") {\n\t\t\t\treturn serverCallError(reason.ended.error, error.message)\n\t\t\t}\n',
				replacement: "",
				why: "A read whose session a crossing's termination ended (57P01) reads as `transport`, not `unavailable` `serverDown`; the session-never-had property fails at a read."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					'\t\t\t\t\t: reason._tag === "ConnectionLost" && reason.ended.by === "server"\n\t\t\t\t\t\t? serverCallError(reason.ended.error, error.message)\n\t\t\t\t\t\t: readAs(applyReading[reason._tag], error.message)',
				replacement: "\t\t\t\t\t: readAs(applyReading[reason._tag], error.message)",
				why: "A write whose session a crossing's termination ended before its COMMIT was sent reads as `transport`, not `unavailable` `serverDown`; the session-never-had property fails at a write."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					"const serverCallError = (report: ServerError, message: string): CallErrorIn<ConnectKind> => {",
				replacement:
					'const serverCallError = (report: ServerError, message: string): CallErrorIn<ConnectKind> => {\n\tif (report.sqlstate === sqlstates.invalidPassword) {\n\t\treturn unavailable("connectionRefused", message)\n\t}',
				why: "28P01 reads as `unavailable`, `connectionRefused`; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\t{ sqlstate: sqlstates.connectionFailure, cause: "serverDown" },\n',
				replacement: "",
				why: "08006, PlanetScale's proxy's answer during a failover, reads as `failed`, never retried, where the failover passes; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					'\tCommitLost: "transport",\n\tFlightTimedOut: { kind: "unavailable", cause: "timedOut" },\n\tDriverFailure: "failed",',
				replacement:
					'\tCommitLost: "transport",\n\tFlightTimedOut: { kind: "unavailable", cause: "timedOut" },\n\tDriverFailure: "transport",',
				why: "A read's DriverFailure reads as `transport`; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\t\t\treturn unavailable("providerUnavailable", message)\n',
				replacement: '\t\t\treturn credentialRefused("providerRefused", message)\n',
				why: "A credential provider's outage reads as a refused credential, never retried, as the one CredentialError did; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: "\t\t\tonNone: () => messageErrors.failed(message),",
				replacement: '\t\t\tonNone: () => unavailable("serverDown", message),',
				why: "A SQLSTATE no cause names reads as unavailable, retry safe, as it did before, so a source's 42501 or a startup's 3D000 is retried forever; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					"\treturn cause === undefined ? messageErrors.failed(message) : unavailable(cause, message)\n}\n\n/**\n * A session never had",
				replacement:
					'\treturn cause === undefined ? unavailable("connectionClosed", message) : unavailable(cause, message)\n}\n\n/**\n * A session never had',
				why: "A socket code no cause names reads as unavailable, retry safe, as it did before; the session-never-had property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original:
					"\t\t\tif (isServerReport(reason)) {\n\t\t\t\treturn serverCallError(reportedError(reason), error.message)\n",
				replacement:
					"\t\t\tif (isServerReport(reason)) {\n\t\t\t\treturn messageErrors.failed(error.message)\n",
				why: "A read reads every refusal the server reported as failed, as readReading did, so its 57P01 is never retried where a startup's is; the session-never-had property fails."
			}
		]
	})

/** Each refusal of a call's input on the host, with the reason its `input` error states as data. */
const inputRefusals = [
	{
		refusal: new EncodingFailure({
			reason: { _tag: "nullValue" },
			place: { _tag: "Slot", name: "a" }
		}),
		reason: { _tag: "encoding", place: { _tag: "Slot", name: "a" }, fault: "nullValue" }
	},
	{
		refusal: new EncodingFailure({ reason: { _tag: "nullValue" }, place: { _tag: "Fact" } }),
		reason: { _tag: "encoding", place: { _tag: "Fact" }, fault: "nullValue" }
	},
	{
		refusal: new InputTooLarge({ bound: { kind: "message", statement: 2, bytes: 9, limit: 8 } }),
		reason: { _tag: "tooLarge", bound: { kind: "message", statement: 2, bytes: 9, limit: 8 } }
	},
	{
		refusal: new InputTooLarge({
			bound: { kind: "literal", input: "R", column: "c", limit: 8 }
		}),
		reason: {
			_tag: "tooLarge",
			bound: { kind: "literal", input: "R", column: "c", limit: 8 }
		}
	},
	{
		refusal: new InputTooLarge({ bound: { kind: "flight", bytes: 9, limit: 8 } }),
		reason: { _tag: "tooLarge", bound: { kind: "flight", bytes: 9, limit: 8 } }
	},
	{
		refusal: new InputTooLarge({ bound: { kind: "stage", input: "R", count: 9, limit: 8 } }),
		reason: { _tag: "tooLarge", bound: { kind: "stage", input: "R", count: 9, limit: 8 } }
	},
	{
		refusal: new CallInputRefused({ fault: { kind: "envelope" } }),
		reason: { _tag: "refused", fault: { kind: "envelope" } }
	},
	{
		refusal: new CallInputRefused({ fault: { kind: "undeclared", program: "p", parameter: "q" } }),
		reason: { _tag: "refused", fault: { kind: "undeclared", program: "p", parameter: "q" } }
	}
] as const satisfies ReadonlyArray<{
	readonly refusal: EncodingFailure | InputTooLarge | CallInputRefused
	readonly reason: InputReason
}>

/**
 * A refusal of a call's input on the host reads as `input` whose reason states it as data, a codec's place and word, a
 * transport's bound, a part's fault, on a read and a write alike, and the wire carries it, so a caller splits an input
 * past its bound, or names the refused place, by data, never by the message.
 */
export const anInputsRefusalReadsAsInputWhoseReasonStatesItAsDataOnAReadAndAWriteAndTheWireCarriesIt =
	property.exhaust(
		finite((source) => ({
			at: source.draw(element(Arr.map(inputRefusals, (_, at) => at))),
			program: source.draw(element(["read", "write"] as const))
		})),
		{
			box: "every kind of refusal of a call's input, each bound and each fault kind, on a read and on a write",
			needs: {},
			situations: [
				"a codec's refusal",
				"a transport's bound",
				"a part of the input refused"
			] satisfies ReadonlyArray<
				Reached<"a codec's refusal" | "a transport's bound" | "a part of the input refused">
			>,
			check:
				(_, c: Case<"a codec's refusal" | "a transport's bound" | "a part of the input refused">) =>
				({ at, program }) =>
					Effect.sync(() => {
						const met = inputRefusals[at]
						assert.ok(met !== undefined, "a drawn refusal")
						const error =
							program === "read"
								? readCallError(new ReadFailure({ reason: met.refusal }))
								: applyCallError(new ExecutionFailure({ reason: met.refusal }))
						assertVariant(error, "_tag", "input", "a refusal of the input is `input`")
						assert.deepEqual(error.reason, met.reason, "the refusal stated as data")
						assert.deepEqual(decodedOff(error), error, "the wire carries the error unchanged")
						c.note(
							met.reason._tag === "encoding"
								? "a codec's refusal"
								: met.reason._tag === "tooLarge"
									? "a transport's bound"
									: "a part of the input refused"
						)
					}),
			oracle: {
				kind: "specification",
				name: 'docs/errors-and-concurrency.md "Errors and outcomes", `input`\'s reason'
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/live/call-error.ts",
					original:
						'\t\t\treturn callError("input", { message, reason: { _tag: "tooLarge", bound: refusal.bound } })\n',
					replacement:
						'\t\t\treturn callError("input", { message, reason: { _tag: "refused", fault: { kind: "envelope" } } })\n',
					why: "An input past its transport's bound reads as a refused part of it, so a caller cannot tell it to split the input; the input property fails."
				}
			]
		}
	)
