/**
 * The installation's clock: the one reading of the database's clock every stamp (physical/ddl/stamps.ts) and every
 * clock's guard (physical/ddl/clocked.ts) reads, in microseconds since the Unix epoch, so no caller states the instant
 * a row of a clock takes:
 *
 *   CREATE OR REPLACE FUNCTION "<schema>"."__now"() RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER
 *     SET search_path = pg_catalog, pg_temp AS $$ BEGIN
 *       IF pg_catalog.has_function_privilege(pg_catalog.current_setting('session_authorization'),
 *           '"<schema>"."__now"()', 'EXECUTE') AND pg_catalog.current_setting('grizzle.clock', true) <> '' THEN
 *         IF NOT (pg_catalog.current_setting('grizzle.clock')::bigint BETWEEN <low> AND <high>) THEN
 *           RAISE EXCEPTION '…' USING ERRCODE = '22008';
 *         END IF;
 *         RETURN <the moved instant, microseconds since 2000, in microseconds since the Unix epoch>;
 *       END IF;
 *       RETURN <transaction_timestamp() in microseconds since the Unix epoch>;
 *     END $$
 *   REVOKE EXECUTE ON FUNCTION "<schema>"."__now"() FROM PUBLIC
 *
 * A clock moves for the session alone whose login holds EXECUTE on the function: its session user's, the login a
 * session signed in as (session_authorization, which no SET ROLE moves and only a superuser sets), never the definer a
 * stamp or a guard runs as. PUBLIC holds none, and no installation grants it to any role: only the owner, a test
 * harness's, grants it, to the login whose Db states a moved clock (Db.openMoved, which sets `grizzle.clock` to the
 * call's stated instant for its transaction), so every other session, a production login's above all, reads the
 * transaction's instant whatever it sets. A login holding it is drift: a login's privileges are exactly what its
 * manifest grants it (deploy/admission/roles.ts), and none grants this.
 */
import { clockReadingRange, movedClockSetting, postgresEpochMicros } from "#compiler/core/clock.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { int8Max } from "#compiler/core/integers.ts"
import { clocksOf } from "#compiler/ir/instant.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokeExecute } from "#compiler/physical/ddl/definer.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { ClockInstant, Expr, FunctionName, PlFunction, Revoke } from "#compiler/sql/ast.ts"
import {
	and,
	between,
	binary,
	call,
	cast,
	lit,
	not,
	qualifiedCall,
	types
} from "#compiler/sql/build.ts"
import { printObjectName } from "#compiler/sql/print.ts"

/** The installation's clock as its stamps and guards call it: none where it holds no clock, else its function's
 * object, which they are created after, and its name. */
export type InstalledClock =
	| { readonly kind: "none" }
	| { readonly kind: "clock"; readonly node: Node<"setup">; readonly name: FunctionName }

/** The clock's reading as a statement of a stamp or a guard reads it: `<schema>.__now()`. */
export const clockNow = (clock: Extract<InstalledClock, { readonly kind: "clock" }>): Expr =>
	qualifiedCall(
		{ kind: "qualified", schema: clock.name.schema, name: clock.name.name, volatility: "VOLATILE" },
		[]
	)

/**
 * The instants a moved clock may state, in PostgreSQL's microseconds: the ones timestamptz holds (core/clock.ts
 * clockReadingRange) whose reading since the Unix epoch, and the one after it, fit an int8, so no head a guard sets from
 * one overflows at its successor, `h + 1`. Any other the clock refuses, 22008, and the statement that read it stores
 * nothing.
 */
const movedRange = {
	low: clockReadingRange.micros.low - postgresEpochMicros,
	high:
		(clockReadingRange.micros.high < int8Max - 1n ? clockReadingRange.micros.high : int8Max - 1n) -
		postgresEpochMicros
} as const

/** The clock's function (see the module's header). */
const clockFunction = (name: FunctionName): PlFunction => {
	const setting = (missingOk: boolean): Expr =>
		call("current_setting", [
			lit.text(movedClockSetting, types.text),
			...(missingOk ? [lit.bool(true)] : [])
		])
	const mover = call("has_function_privilege", [
		call("current_setting", [lit.text("session_authorization", types.text)]),
		lit.text(`${printObjectName(name)}()`, types.text),
		lit.text("EXECUTE", types.text)
	])
	/** The moved instant, PostgreSQL's microseconds, as the setting states it. */
	const moved = cast(setting(false), types.bigint)
	/** A reading of the clock at `instant`, in microseconds since the Unix epoch. */
	const reading = (instant: ClockInstant): Expr => ({
		kind: "clock",
		of: { kind: "stamp" },
		instant,
		unit: "micros",
		type: types.bigint
	})
	return {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		name,
		params: [],
		returns: "bigint",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: [
				{
					kind: "if",
					branches: [
						{
							condition: and([mover, binary("<>", setting(true), lit.text("", types.text))]),
							body: [
								{
									kind: "if",
									branches: [
										{
											condition: not(
												between(
													moved,
													lit.int(movedRange.low, types.bigint),
													lit.int(movedRange.high, types.bigint),
													() => false
												)
											),
											body: [
												{
													kind: "raise",
													message: `the moved clock's instant ${movedClockSetting} is outside the instants a clock holds`,
													using: [
														{
															option: "ERRCODE",
															value: lit.text("22008", types.text)
														}
													]
												}
											]
										}
									],
									else: []
								},
								{ kind: "return", value: reading({ kind: "moved", at: moved }) }
							]
						}
					],
					else: []
				},
				{ kind: "return", value: reading({ kind: "transaction" }) }
			]
		}
	}
}

/**
 * The installation's clock (see the module's header): its function, an object of its own in Setup, where the
 * installation holds a clock, and none where it holds none.
 */
export const addClock = (b: InstallBuilder): InstalledClock => {
	if (clocksOf(b.model.theory.instants).length === 0) {
		return { kind: "none" }
	}
	const named = identity.clockNow()
	b.name(named)
	const name: FunctionName = { schema: b.schema, name: identifierOf(named), args: [] }
	const revoke: Revoke = revokeExecute(name, [])
	const node = b.add(
		{
			kind: "clockNow",
			ident: b.qualified("function", named),
			ddl: [clockFunction(name), revoke],
			reasons: [enforcement(`the clock of schema ${b.owned.name}`)],
			phase: "setup"
		},
		[b.schemaNode]
	)
	return { kind: "clock", node, name }
}
