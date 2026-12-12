/**
 * A containment into a target no write changes reads no reverse index and never refuses its referencing columns: no
 * write deletes or re-keys a row of its target (a closed relation's facts are inserted, never changed or deleted), so
 * PostgreSQL's RI trigger never probes its source at a write, and checks the key only at a source row's insert or
 * update, by its direct probe of the referenced key's index (laws/model/plan.ts ReverseProbe). An index planned there
 * served no write, and was one more index a read of the source could be planned by where no advice pins its plan
 * (qti-pie's xml_slot: (slots, extractor, xml), a reverse index, skip-scanned for a read of its key's (xml, extractor)
 * range).
 *
 * Each case is a containment drawn as test/support/laws/reverse.ts draws them, compiled alone, its target closed: the
 * box's relations are declared in no unit. The oracle is the specification: the schema compiles, whatever its
 * referencing columns, a text of no bound, a set or a run wider than an entry among them, the law model plans no
 * reverse index, and every index the installation creates is a B-tree, a hash or a GiST index.
 *
 * Features: free text first, between or last, or only free text; a run cut short by width; a B-tree; a hash index;
 * covered by a declared key; a selected source; into a superkey; a set, and a run it cuts short; a key led by a prefix
 * of the referencing columns.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { installationsOf } from "#compiler/schema/own.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { featuresOf, type ReverseFeature, reverseSchema } from "#test/support/laws/reverse.ts"
import { ownedInput } from "#test/support/policy.ts"
import { reverseSpace } from "#test/unit/laws/model/reverse-index.fixtures.ts"

/**
 * A containment into a target no write changes reads no reverse index and never refuses its referencing columns.
 *
 * @limitKind derived
 * @derivation floor 75, a quarter of 300, its suite's before it was a property
 *   (test/unit/laws/model/reverse-index.test.ts at 4ca3036a)
 */
export const aContainmentIntoATargetNoWriteChangesPlansNoReverseIndexAndNeverRefusesItsReferencingColumns =
	property.explore(reverseSpace, {
		needs: {},
		budget: { floor: 75 },
		check: (_, k: Case<ReverseFeature>) => (c) =>
			Effect.sync(() => {
				const owned = succeeded(ownedInput(reverseSchema([c])))
				const installation = succeeded(
					fixtureInstallation(
						owned,
						completeInstallOptions(
							owned,
							installationsOf(owned),
							[],
							[],
							firstCodebook(rostersOf(owned)),
							"pinned"
						)
					),
					"the containment compiles whatever its referencing columns"
				)
				assert.deepEqual(
					Arr.filter(
						Arr.map(installation.laws.natives, (n) => n.object.kind),
						(kind) => kind === "ReverseIndex"
					),
					[],
					"no reverse index into a target no write changes"
				)
				k.noteAll(featuresOf(c))
				for (const index of installation.indexes) {
					assert.ok(
						index.method === "btree" || index.method === "hash" || index.method === "gist",
						`an index the installation creates is a B-tree, a hash or a GiST index, not ${index.method}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "into a target no write changes, a containment's foreign key reads no reverse index (laws/model/plan.ts ReverseProbe)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/reverse-index.test.ts#aContainmentIntoATargetNoWriteChangesPlansNoReverseIndexAndNeverRefusesItsReferencingColumns:-:0.1.0.2.0.0.0.0.0.1"
				),
				reason:
					"Attr(id, value) contained in Ref(id, value), Ref keyed by its id alone and Attr's value text of no bound: the containment compiles, a value of no bound beside the id never refusing it",
				since: "2026-11-06"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\ttarget.mutable ? { target: "changing", index: plan() } : { target: "unchanging" }\n',
				replacement: '\t({ target: "changing", index: plan() })\n',
				why: "A foreign key into a target no write changes plans its reverse index all the same, as before: every case's containment plans one on its source, which no write's RI probe reads."
			}
		]
	})
