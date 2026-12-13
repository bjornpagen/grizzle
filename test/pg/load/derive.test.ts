/**
 * A load's refills make every stored relation its definition's rows at the keys the apply touched, each relation's rows
 * computed once (load/derive.ts setRefills, physical/ddl/refill.ts refillOf restricted): a unit form's units re-derived
 * whole, its Latest head moved at its key; a delta form's gained facts held and its lost ones removed; a count moved by
 * the rows the apply added, a group inserted at zero by its zero arm; a stored relation over a refilled one read from
 * that one's delta, its old rows among them.
 *
 * The box (derive.fixtures.ts): four closed relations in two units, learners and pulls, and above them SessionLast (a
 * unit form, each session's last answer), Answered and Unanswered (checked delta forms, the second's facts an answer
 * withdraws), Tally and TestTally (counted forms, the second with a zero arm), and LastSeen over SessionLast. A case
 * seeds the store by ordinary transactions the judge keeps, then applies up to three documents, no two writing one
 * unit, as the packer cuts applies: their rows inserted with no trigger firing, each inserted key credited to its
 * document in its relation's added twin, then the refills in the judge's upkeep order.
 *
 * Oracle: PostgreSQL's. After COMMIT, in one read-only snapshot, each stored relation's rows and its definition's,
 * evaluated by the conservative lowering (oracle/harness.ts); and each refill's delta, read before COMMIT, holds exactly
 * the rows its relation gained (added) and lost (removed) across the apply, each credited to the document that wrote its
 * unit; a derived row SessionLast's CHECK refuses is never written, its key's stored row stands, and the delta holds it
 * as refused, credited to its unit's document.
 */

import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { markerCases } from "#test/pg/load/derive.dictionary.ts"
import {
	type DeriveFeature,
	deriveGen,
	deriveRun,
	deriveTemplate,
	markerCaseOf,
	markerRun
} from "#test/pg/load/derive.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An apply's refills leave every stored relation its definition's rows, and each delta its relation's net change. */
export const aLoadsRefillsLeaveEveryStoredRelationItsDefinitionsRowsAndEachDeltaItsNetChange =
	property.explore(deriveGen, {
		needs: { box: Substrate.fresh(deriveTemplate) },
		situations: [
			"a session's last answer moved",
			"a stored row withdrawn",
			"a count moved",
			"a group inserted at zero",
			"a refill over a refilled relation removed a row",
			"two documents",
			"a derived row refused by its table's CHECK"
		] satisfies ReadonlyArray<Reached<DeriveFeature>>,
		check:
			({ box }, c) =>
			(drawn) =>
				Effect.flatMap(box, ({ substrate, value }) =>
					deriveRun(drawn, value, c).pipe(
						Effect.scoped,
						Effect.provideService(Substrate, substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's: each stored relation's rows and its definition's, evaluated by the conservative lowering, in one read-only snapshot after the apply's COMMIT, and each refill delta against the rows its relation gained and lost"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/refill.ts",
				original:
					"\t\t\t\t\t\t\tprobed(e, (c) => (r.units.columns.includes(c) ? col(g, at(region, c)) : undefined))\n\t\t\t\t\t\t],\n\t\t\t\t\t\t[unheld((c) => col(e, c))],\n",
				replacement:
					"\t\t\t\t\t\t\tprobed(e, (c) => (r.units.columns.includes(c) ? col(g, at(region, c)) : undefined))\n\t\t\t\t\t\t],\n\t\t\t\t\t\t[],\n",
				why: "A refill dropping every stored row of a touched unit, its derived rows' keys among them: each is deleted and inserted again, a net change of nothing recorded twice."
			},
			{
				file: "packages/engine/src/physical/ddl/refill.ts",
				original: '\t\t\t\t\t\tkind: "doUpdate",\n',
				replacement: '\t\t\t\t\t\tkind: "doNothing",\n',
				why: "A refill that inserts at a free key and leaves a held key's row as it stood: a session's last answer never moves."
			},
			{
				file: "packages/engine/src/physical/ddl/refill.ts",
				original: "\t\t\t\trestriction.admits((c) => col(s, c))\n",
				replacement: "\t\t\t\t[]\n",
				why: "A refill that writes a row its table's CHECK refuses: the native CHECK fires inside the apply (23514)."
			},
			{
				file: "packages/engine/src/load/derive.ts",
				original:
					'							target(binary("+", col("s", count), col("a", at(added, count))))\n',
				replacement: '							target(col("a", at(added, count)))\n',
				why: "A count overwritten by the rows the apply added: a learner seeded with answers counts only the new ones."
			}
		]
	})

/**
 * The owner-apply marker is the owner's alone: a closed relation's guard, its capture and the judge yield exactly where
 * the session is the installation's owner and the marker is stated (physical/ddl/definer.ts ownerApplies). An owner
 * login, which logs in as itself and takes on the owner, states the marker in vain, as any served login would: its
 * update or delete of a closed row is refused (42501), and its insert is captured and judged at COMMIT, the judge's
 * upkeep of SessionLast meeting its CHECK (23514); the owner's marked insert commits, judged by no one. Oracle: the
 * specification. Features: every case.
 */
/** A case of the marker property by its name. */
type MarkerWord = (typeof markerCases)[number]

export const theOwnerApplyMarkerLetsOnlyTheOwnersMarkedWritePastAClosedRelationsGuard =
	property.exhaust(finite(word(markerCases)), {
		needs: { box: Substrate.fresh(deriveTemplate) },
		situations: markerCases satisfies ReadonlyArray<Reached<MarkerWord>>,
		check:
			({ box }, c: Case<MarkerWord>) =>
			(drawn) =>
				Effect.flatMap(box, ({ substrate, value }) => {
					c.note(drawn)
					return markerRun(markerCaseOf(drawn), value).pipe(
						Effect.orDie,
						Effect.scoped,
						Effect.provideService(Substrate, substrate)
					)
				}),
		oracle: {
			kind: "specification",
			name: "the owner's marked write alone passes a closed relation's guard"
		},
		box: "each session, the installation's owner or an owner login, marked or not, updating or deleting a closed row or inserting one its judge refuses",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/definer.ts",
				original:
					'\teq({ kind: "user", name: "SESSION_USER" }, { kind: "user", name: "CURRENT_USER" }),\n',
				replacement: "",
				why: "A marker any session may state: another superuser's marked write passes the guard."
			}
		]
	})
