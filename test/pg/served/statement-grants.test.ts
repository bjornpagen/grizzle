/**
 * A role may execute every function its served statements reach: each function a statement calls, and each a domain it
 * coerces a value into calls in its CHECK, a claim of its Db's decoded into its field's type among them, whatever the
 * role's relations hold (physical/ddl/roles.ts roleExecutes, program/workload/compile.ts servedReaches). metis's
 * sign_in login failed so: its role `identity`, holding no relation typed by the roster SessionRole, served a read whose
 * statement decodes the Session claim, `role` a closed id of SessionRole, casting it into SessionRole's domain, whose
 * CHECK calls the roster's live-codes constant, which the installation granted only the roles whose relations hold the
 * roster: "the read failed at stage execute: permission denied for function __session_role_live_...".
 *
 * - **Property:** a case draws `identity`'s one program, a read or a put of Account, which holds no roster's field, the
 *   read matching the claims context Session, whose `role` is a closed id of SessionRole, or not, or a read of Grant,
 *   which holds one; and whether a second role, `staff`, puts Grant's rows beside it. It installs the login as `grizzle generate`
 *   drafts and serves it, then plans every statement each role's served file says a call may send, as the role, on a
 *   fresh session of its own.
 * - **Oracle:** PostgreSQL 19's planner and executor start, which check EXECUTE against the role on every function a
 *   statement's plan evaluates, a domain CHECK's among them (EXPLAIN (GENERIC_PLAN)): every statement plans.
 * - **Features:** a claim of a roster decoded by a role whose relations hold none, a roster's field read, a write, and a
 *   second role writing the roster's field.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	cases,
	type StatementGrantsFeature,
	statementGrantsCase
} from "#test/pg/served/statement-grants.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A role plans every statement its served file may send, each function its statements reach executable by it. */
export const aRolePlansEveryStatementItsServedFileMaySendEachFunctionItReachesExecutableByIt =
	property.exhaust(finite(cases), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a claim of a roster decoded by a role whose relations hold none",
			"a roster's field read",
			"a write",
			"a second role writing the roster's field"
		] satisfies ReadonlyArray<Reached<StatementGrantsFeature>>,
		check:
			({ substrate }, c: Case<StatementGrantsFeature>) =>
			(drawn) =>
				statementGrantsCase(drawn, c).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's planner, which checks EXECUTE against the role on every function a statement's plan evaluates, a domain CHECK's among them"
		},
		box: "a read of Account matching Session or not, a put of Account or a read of Grant, staff beside it or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/transform.ts",
				original: "\t\t\t\t\tconst judged = this.#typeRef(c.judged)\n",
				replacement: "\t\t\t\t\tconst judged = c.judged\n",
				why: "A walk of a statement skips the type a context source judges each claim by, so a statement's reach names no domain its claims decoding coerces into: identity's read is granted nothing of SessionRole's domain, and PostgreSQL refuses it, permission denied for function __session_role_live_..."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t\treached,\n\t\tstatements: [...written",
				replacement:
					"\t\treached: { calls: new Set(), types: new Set() },\n\t\tstatements: [...written",
				why: "A role is granted EXECUTE on the constants its relations' domains, its writes and its views reach alone, as before: identity's read decodes the Session claim into SessionRole's domain, whose CHECK calls the roster's live-codes constant, which only staff is granted, so PostgreSQL refuses identity's read, permission denied for function __session_role_live_..., metis's sign_in failure."
			}
		]
	})
