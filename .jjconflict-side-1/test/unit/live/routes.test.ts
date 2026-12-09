/**
 * Endpoints equal programs: a login's HTTP routes are exactly its served members. Over generated public schemas
 * (test/support/oracle/public), each extended by a drawn law level, and a login drawn over each (test/support/served-login.ts:
 * one or two roles, each writing some relations through ChangeSets and reading some of the case's queries, an ordered
 * one perhaps paged, perhaps reading at its call's instant, a role perhaps serving nothing), compiled as `grizzle generate` compiles it with no database and
 * served from its file as an application serves it (served(file, name)):
 *
 * - the route table the handler dispatches on (http httpRoutes) holds exactly one route for every member of every
 *   role's workload, at the request line `POST /<login>/<role>/<program>` by their declared names, naming that login,
 *   role and program, and no other route: none for a role that serves nothing, none for a program the login does not
 *   serve.
 *
 * The oracle is the drawn login itself: the programs each drawn role's workload was built with, by the names the
 * drawing gave them, never the served file the routes are read from.
 *
 * Features: a role that serves nothing, a role that serves programs, two roles, a read member, a paged member, a change
 * member. A witness whose turn aims at a paged member draws a case every read of which is ordered
 * (oracle/public/generate.ts orderedCaseSketchGen), and its login's first role reads each of them paged
 * (served-login.ts pagedLoginGen), rather than leave the situation to the tape: its fixed floor witnesses missed it
 * once the closed/open rules drew no op for a change.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { type Gen, steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { type Array as Arr, Effect } from "effect"
import {
	caseSketchGen,
	orderedCaseSketchGen,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import { type LawLevel, lawLevelGen } from "#test/support/oracle/public/laws.ts"
import {
	type DrawnSchema,
	drawnSchema,
	loginGen,
	pagedLoginGen,
	type RoleShape
} from "#test/support/served-login.ts"
import { type Feature, routesOf } from "#test/unit/live/routes.fixtures.ts"

/** How a case draws its schema and login: as drawn, or aimed at a paged member. */
type Aim = "drawn" | "paged"

/**
 * A case drawn as `aim` says, aimed at a paged member every read of its case ordered: its schema's sketch, its law
 * level, the schema the sketch resolves to under the level, and its login's roles, in that order.
 */
const caseGen =
	(aim: Aim): Gen<readonly [DrawnSchema, LawLevel, Arr.NonEmptyReadonlyArray<RoleShape>]> =>
	(source) => {
		const sketch = source.draw(aim === "paged" ? orderedCaseSketchGen : caseSketchGen)
		const level = source.draw(lawLevelGen)
		const drawnCase = drawnSchema(source.draw(resolveCase(sketch)), level)
		return [drawnCase, level, source.draw((aim === "paged" ? pagedLoginGen : loginGen)(drawnCase))]
	}

/**
 * The HTTP surface's routes are exactly the login's served members, one route each.
 *
 * Budget: its suite's count before the conversion (unit/live/routes: 60 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a).
 */
export const theHTTPSurfacesRoutesAreExactlyTheLoginsServedMembersOneRouteEach = property.explore(
	steeredAt(caseGen("drawn"), {
		"a paged member": caseGen("paged")
	}),
	{
		needs: {},
		situations: [
			"a role that serves nothing",
			"a role that serves programs",
			"two roles",
			"a read member",
			"a paged member",
			"a change member"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(_, notes: Case<Feature>) =>
			([drawnCase, level, login]) =>
				Effect.suspend(() => routesOf(drawnCase, level, login, notes.note)),
		oracle: {
			kind: "specification",
			name: "the programs each drawn role's workload was built with, by their drawn names"
		},
		budget: { floor: 15, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/live/routes.test.ts#theHTTPSurfacesRoutesAreExactlyTheLoginsServedMembersOneRouteEach:-:2.1.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.0.0.1.0.1.2.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.1.2.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.18y7.0.0.0.0.1.0.0.0.0.0.2.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.1.0.0"
				),
				reason:
					"a set operation every arm of which its own conditions prove empty died on the binder's refusal (bind.ts Body, 608be870's); it is an empty read, its first arm read `WHERE false` beside its placeholders (sql/bind.ts emptied, pruned)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/http/routes.ts",
				original: "\t\t\tfor (const member of role.members) {",
				replacement:
					'\t\t\tfor (const member of role.members.length > 0 ? role.members : [{ name: "" }]) {',
				why: "A route without a program: the table holds a route for every role of the file, a role that serves nothing included."
			}
		]
	}
)
