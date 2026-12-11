/**
 * A rule over a query, and a stored relation's upkeep, ask the index of each read they make (physical/ddl/rules.ts
 * routineRequests, each read its judge's routine's plan binds): a probe's index requests are the seeks of the chain that
 * runs, each step a lookup of one relation by the columns the steps before it bound (analysis/theory/navigate.ts), which
 * a step binds as `column = channel`, the channel correlated with the row before it; and an upkeep's over the units a
 * transaction founds lead with its unit's key (ir/law.ts LawIndexRequest), so no index another column leads serves a
 * read that never leaves the unit, but a read whose path binds no field of its unit, a lookup by a declared key the
 * unit does not lead, which asks for no index: the key's own serves it.
 *
 * Each case is a containment of D in S, D the x of each T row and U row that agree on g, on h or on both, U's w held
 * to a literal or not, over T and U keyed by `package` and a column of their own and S by its pack: T and U in the
 * sealed unit of their package, D's rows of one package, so D is stored there and kept by its upkeep, which reads each
 * package its transaction founds; or mutable, each in a unit of its own, D's rows of any two packages, so D is live
 * (analysis/derived/storage.ts) and the rule, reading several units, is probed; and, beside it or not, a containment of
 * E, U's g of every row, in Q, keyed by g alone and mutable in the unit of its g, whose probe of Q's deletes reads U by
 * g across every unit; with U declaring a key over g alone or not, which a read of U that binds g looks it up by. The
 * schema compiles to its installation.
 *
 * Oracle: specification, read from the installation's planned indexes: each read of a probe's chain, U and T by the
 * join's columns, and of D's upkeep, by those and `package` (U also by w where D holds it, T also by x where its
 * removal reads a stored row, and U by its key over g alone where it declares one and the join binds g), and the
 * upkeep's first read of U at its unit and w, has an index of exactly those columns; and every index the upkeep creates
 * for its requests leads with `package`.
 *
 * Features: an upkeep's read by a join, a probe's, an upkeep's read beside a read of its relation across units, whose
 * index without the unit's block first would merge into one led by g, and an upkeep's read by a key its unit does not
 * lead.
 */

import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { judged, type Reached, shapeGen } from "#test/unit/physical/rule-requests.fixtures.ts"

/** A rule over a query and an upkeep ask an index of each read their judge makes, an upkeep's led by its unit's key. */
export const aRuleOverAQueryAndAnUpkeepAskAnIndexOfEachReadTheirJudgeMakesAnUpkeepsLedByItsUnitsKey =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: [
			"an upkeep's read by a join",
			"a probe's read by a join",
			"an upkeep's read beside a read across units",
			"an upkeep's read by a key its unit does not lead"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape) => Effect.sync(() => judged(shape, c.note)),
		oracle: {
			kind: "specification",
			name: "the planned indexes: an index of exactly the columns each join reads U and T by, and every index D's upkeep asks for led by package"
		},
		box: "every containment of D in S over T and U keyed by package, sealed or mutable, D joining them by g, h or both and holding U's w to a literal or not, beside a containment of U's g in Q or not, U keyed by g alone or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\treturn d !== undefined && d.depth < env.depth\n",
				replacement: "\t\treturn false\n",
				why: "A navigation step's `column = channel`, a column of the enclosing level, fixes nothing, so a probe's lookup of U by the join binds none of it and its judge's plan asks no index of it, and PostgreSQL reads every row of U's package at each row of T's delta; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\treturn isNonEmpty(bound) ? (isNonEmpty(rest) ? [bound, rest] : [bound]) : [keys]",
				replacement: "\treturn [keys]",
				why: "An upkeep's request is one block, so the engine merges it into the index Q's probes ask of U by g, led by g: the upkeep's read is served by an index whose scan by g reads every unit's rows of that value, which PostgreSQL may AND into another read, as qti.node's path-led indexes were for the manifest rules; the property fails."
			}
		]
	})
