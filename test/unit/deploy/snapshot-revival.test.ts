/**
 * snapshot.json reads back as it was written (deploy/snapshot/served.ts servedSnapshot over read.ts's canonical form):
 * every member the layer reads is revived by the one codec generate writes it in, so no value the layer serves keeps a
 * tag or an escape the canonical form gave it.
 *
 * Property: over the slotted closed relations of fin.fixtures.ts (each count relation of four owners under each of
 * three slotted shapes), whose installation holds closed constants under a dependent-sum key and under product keys,
 * each a bigint count of cells, the installation's derived runtime facts written as snapshot.json (writeRuntimeSnapshot)
 * and read back as an application's DbLayer reads it (servedSnapshot) are the facts written, member for member: a
 * closed relation's cells a bigint, never the canonical `~n:` text that carries it. Oracle: the facts written.
 *
 * Features: each closed key's kind, a dependent sum's and a product's.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	derivedOf,
	finishSnapshot,
	noWorkload,
	targetState,
	writeRuntimeSnapshot
} from "#compiler/deploy/snapshot/build.ts"
import { servedSnapshot } from "#compiler/deploy/snapshot/served.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { succeeded } from "#test/support/assert.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { compiled, declarations, schemaOf } from "#test/support/unit/physical/fin.fixtures.ts"

type KeyKind = "a dependent-sum key" | "a product key"

/** A snapshot's derived runtime facts read back are the facts written, a closed relation's bigint cells among them. */
export const aSnapshotsDerivedFactsReadBackAreTheFactsWrittenEveryClosedRelationsCellsABigint =
	property.explore(declarations, {
		needs: {},
		situations: ["a dependent-sum key", "a product key"] satisfies ReadonlyArray<Reached<KeyKind>>,
		check: (_, c: Case<KeyKind>) => (declaration) =>
			Effect.sync(() => {
				const installation = succeeded(
					compiled(schemaOf(declaration)),
					"the slotted schema installs"
				)
				const derived = derivedOf(installation)
				for (const closed of derived.closed.values()) {
					c.note(closed.key.kind === "dependent" ? "a dependent-sum key" : "a product key")
				}
				const text = succeeded(
					writeRuntimeSnapshot({
						snapshot: succeeded(
							finishSnapshot(
								succeeded(
									targetState({
										installation,
										workload: noWorkload,
										checks: lawChecks(installation)
									})
								)
							)
						),
						derived
					}),
					"the runtime snapshot writes"
				)
				const served = succeeded(servedSnapshot(jsonOf(text), 0), "the runtime snapshot reads")
				assert.deepEqual(
					served.derived,
					derived,
					"the derived runtime facts read back are the facts written"
				)
			}),
		oracle: { kind: "specification", name: "the derived runtime facts written" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/served.ts",
				original: '\tconst revivedDerived = revived(recorded, ["derived"])\n',
				replacement: "\tconst revivedDerived = Result.ok(recorded)\n",
				why: "The derived facts are read as their JSON form, not revived: a closed relation's cells, a bigint, stays the canonical text `~n:<integer>`, which a closed read's lowering throws on (Q-SCHEMA, pantry Node.state)."
			}
		]
	})
