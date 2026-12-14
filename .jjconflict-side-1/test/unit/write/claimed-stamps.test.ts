/**
 * A stratum realized one statement after another stamps each clock in one statement (write/frontend/instants.ts
 * refuseStampedStatements), counting only the statements that stamp, its insert statements: a claims precheck reads an
 * insert's rows before it and stamps nothing. A role whose claims bind a relation's unit inserts into it as a role held
 * to nothing does; until neon-cutover w-frontend-rest#own-1, the check counted every statement of the insert, its
 * precheck too, so every claims-scoped insert of a clocked relation was refused as stamped apart in two statements.
 *
 * The box, exhausted: SignIn(user, at, method) keyed (user, at), its at a clock of child user, in unit User; Session
 * (token, user, at) keyed token in unit Token, its at a reference SignIn's clock stamps at its user; a role writing both,
 * its claims binding User to the session's user or its scope none; its change inserting SignIn from host rows or from a
 * query, or SignIn and Session beside it. Two axes: 6 cases.
 *
 * Oracle: the specification. A change compiles but where two insert statements of a stratum realized one after another
 * stamp one clock: SignIn and Session beside it under claims, whose precheck makes the stratum sequential, refused as
 * InstantRefused stampedApart in statements at SignIn's clock, the later of the two; unclaimed, one statement writes both, stamping it once.
 *
 * Features: each scope and each change.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Compiled,
	compiledOf,
	type Drawn,
	drawnGen,
	type Feature
} from "#test/unit/write/claimed-stamps.fixtures.ts"

/** What the rule says of a case: two insert statements of a sequential stratum stamping SignIn's clock are refused. */
const expected = (drawn: Drawn): Compiled =>
	drawn.scope === "claimed" && drawn.inserted === "SignIn and Session beside it"
		? {
				kind: "refused",
				reason: {
					_tag: "InstantRefused",
					at: { label: "ChangeSet", path: ["writes", "SignIn"] },
					relation: "SignIn",
					field: "at",
					rule: { kind: "stampedApart", clock: "SignIn.at", apart: "statements" }
				}
			}
		: { kind: "compiled" }

/** A clock is stamped apart only by two statements that stamp it, never by an insert's claims precheck. */
export const anInsertStampsItsClockInItsOwnStatementWhateverPrechecksItsClaims = property.exhaust(
	finite(drawnGen),
	{
		box: "SignIn's clock and Session's reference it stamps, both inserted by a role whose claims bind User or whose scope is none, SignIn from host rows or a query, or SignIn and Session beside it",
		needs: {},
		situations: [
			"claimed, SignIn's host rows",
			"claimed, SignIn from a query",
			"claimed, SignIn and Session beside it",
			"unclaimed, SignIn's host rows",
			"unclaimed, SignIn from a query",
			"unclaimed, SignIn and Session beside it"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(`${drawn.scope}, ${drawn.inserted}`)
				assert.deepEqual(
					compiledOf(drawn),
					expected(drawn),
					`${drawn.scope}, ${drawn.inserted}: stamped apart only by two stamping statements`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a sequential stratum's insert statements stamp each clock once; a precheck stamps nothing"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: '\t\t\t\t\t\tstep.op === "insert"\n',
				replacement: '\t\t\t\t\t\tstep.op === "insert" || step.op === "precheck"\n',
				why: "A claims precheck counts as a statement that stamps, as before neon-cutover w-frontend-rest#own-1: every claimed insert of SignIn is refused as stamped apart in two statements."
			},
			{
				file: "packages/engine/src/write/frontend/instants.ts",
				original: "\t\t\tif (stamped.has(clock)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "No clock is stamped apart in statements, so SignIn and Session beside it under claims compile, each statement reading SignIn's head anew."
			}
		]
	}
)
