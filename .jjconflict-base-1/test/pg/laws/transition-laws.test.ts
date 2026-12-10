/**
 * Laws over the transitions of open relations, entered(R), step(R) and exited(R), are judged at COMMIT over each call's
 * net change (analysis/theory/query.ts TransitionRule, physical/ddl/rules.ts transitionBlock): each transition the
 * primary key partition of its relation's netted deltas, read whole, so a call's rows are judged by where it leaves
 * them against where it found them, whatever statements moved them in between.
 *
 * The box (transition-laws.fixtures.ts Transitions): Sign(child, at | n, to) and Mark(child, at | v), open in the unit
 * Learner and kept (empty over their exits), and Open(child, n), closed. Laws: an entered sign is at window 0 (Starts,
 * check over entered); a sign's `to` never falls (Grows, check over step); a step that moves a sign's window moves it to
 * an opened one (Rolls, a selected step's side contained in a relation's); a call enters at most one sign of a learner
 * (OneEntered, key over entered); a mark enters only beside a sign entered at its place (Marked, a transition contained
 * in a transition); a mark never changes (Still, empty over step). Each case is one to five calls on one transaction,
 * each one to four writes by direct SQL (a put of a sign or a mark, an insert where its key holds no row, else an update;
 * a removal; a window opened), then the judge run (SET CONSTRAINTS ALL IMMEDIATE).
 *
 * Oracle: the laws restated over the two states each call goes between (fixtures brokenBy), kept apart from PostgreSQL:
 * the call is refused exactly when it breaks one, under that law's SQLSTATE.
 *
 * Features: each law refused; a step accepted; a sign removed and put again in one call, judged as its step; a change
 * undone within its call, which makes no transition.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	caseGen,
	runTransitions,
	type TransitionFeature,
	transitionFeatures,
	transitionsTemplate
} from "#test/pg/laws/transition-laws.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A call over the transitions of open relations is refused at its COMMIT exactly when its net change breaks a law over
 * them, under that law's SQLSTATE.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aCallIsRefusedAtCommitExactlyWhenItsNetChangeBreaksALawOverATransition =
	property.explore(caseGen, {
		needs: { transitions: Substrate.rolledBack(transitionsTemplate) },
		situations: transitionFeatures satisfies ReadonlyArray<Reached<TransitionFeature>>,
		check:
			({ transitions }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* transitions
					yield* runTransitions(value, connection, drawn, c)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the laws restated over the two states each call goes between (transition-laws.fixtures.ts brokenBy)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\t[{ kind: "absent", source: delta(other), bindings: bound("new", r.key) }],\n',
				replacement: "\t\t\t[],\n",
				why: "entered(R) reads every row a call adds, the new row of a changed key among them: a sign's update to a window past 0 is refused under Starts; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\t\t\t\t\t\t[stepField("old", f), varRef(transitionVar("old", f))] as const,\n',
				replacement:
					'\t\t\t\t\t\t\t\t[stepField("old", f), varRef(transitionVar("new", f))] as const,\n',
				why: "step(R) reads each field's new value as its old one too: a sign's `to` lowered passes Grows; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/laws.ts",
				original:
					"\t\t\t\tconst columns: NonEmptyReadonlyArray<string> = [...r.key, ...r.others]\n",
				replacement: "\t\t\t\tconst columns: NonEmptyReadonlyArray<string> = r.key\n",
				why: "The judge captures a transition's relation's key alone, so an UPDATE that keeps the key captures nothing: no step is judged, a mark changed passes Still; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\treturn transitionBlock(rule, r)\n",
				replacement: "\t\t\t\treturn []\n",
				why: "The judge holds no block of a transition rule: every call that breaks a law over a transition commits; the property fails."
			}
		]
	})
