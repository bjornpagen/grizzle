/**
 * A containment into a closed relation plans no index on its source: no write deletes or re-keys a closed row, so
 * PostgreSQL's RI trigger never probes the source, and an index there served no write while it stood beside the
 * source's key as a second index a key read could be planned by where no advice pins its plan (planAdvice absent,
 * PlanetScale's). qti-pie's row 73 (TIMEBACK-PERF): Child, its heading {n, place, k}, keyed (k, place), contained in
 * Parent(k, n), drafted __child_ix_n_k (n, k), the containment's reverse index, Parent closed; a one-k read of Child
 * took it by a skip scan of its leading n, 2 searches and 18 buffers against the primary key's 1 and 8, the plan
 * flipping on ANALYZE alone (laws/model/plan.ts ReverseProbe).
 *
 * The box is closed-reverse.fixtures.ts: Child's heading in each order of its three fields, Parent closed or open
 * inside the unit of its k; an open Parent, whose delete the rule judge's probes read Child at by (k, n), keeps an
 * index there.
 *
 * Oracle: the specification, over the installation's own planned indexes.
 *
 * Features: a closed parent; an open parent.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { keyTermText } from "#compiler/sql/requests.ts"
import {
	featuresOf,
	installationOf,
	type ReverseCase,
	type ReverseFeature,
	reverseGen
} from "#test/unit/physical/closed-reverse.fixtures.ts"

export const aContainmentIntoAClosedRelationPlansNoIndexOnItsSource = property.exhaust(
	finite(reverseGen),
	{
		needs: {},
		situations: ["a closed parent", "an open parent"],
		check: (_, k: Case<ReverseFeature>) => (c: ReverseCase) =>
			Effect.sync(() => {
				const installation = installationOf(c)
				const created = Arr.map(
					Arr.filter(
						installation.indexes,
						(x) => x.relation === "Child" && x.index.kind === "created"
					),
					(x) =>
						Arr.join(
							Arr.map(x.keys, (key) => keyTermText(key.column)),
							", "
						)
				)
				const label = `Child(${Arr.join(c.heading, ", ")}), Parent ${c.open ? "open" : "closed"}`
				if (c.open) {
					assert.ok(
						created.length > 0,
						`${label}: the judge's probe of Child at (k, n) reads an index`
					)
				} else {
					assert.deepEqual(
						created,
						[],
						`${label}: no index on Child beyond its key, which no write reads`
					)
				}
				k.noteAll(featuresOf(c))
			}),
		oracle: {
			kind: "specification",
			name: "no index on a containment's source into a closed relation, which no write reads"
		},
		box: "qti-pie's row-73 schema, Child's heading in each order of n, place and k, keyed (k, place), contained at (k, n) in Parent keyed by k, closed or open inside the unit of k",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\ttarget.mutable ? { target: "changing", index: plan() } : { target: "unchanging" }\n',
				replacement: '\t({ target: "changing", index: plan() })\n',
				why: "A foreign key into a target no write changes plans its reverse index all the same, as before: Child holds an index over (n, k) beside its key, which no write reads and a one-k read may be skip-scanned through (qti-pie row 73)."
			}
		]
	}
)
