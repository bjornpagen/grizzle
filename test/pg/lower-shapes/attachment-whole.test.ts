/**
 * An attachment's child is derived whole exactly where no declared-key prefix binds it: derived once for every parent
 * and joined to them by a hash (lower/optimize/cte-policy attachmentRead `whole`, O(N + P)), and the plan laws read it
 * so: its Hash Join pairs the child's column with its parent's, a stored read on its inner side that its outer side
 * binds, which the plan derives whole (test/support/advice.ts LawScope `derived`), so Law 2 reads no binding lost to
 * it. A pairing the plan states as a probe and PostgreSQL hashes stays lost. Before, Law 2 read every stored read on a
 * set join's inner side in a keyed scope as a binding lost, so this read, the policy's own choice, was refused in every
 * pg_class state (lane S-ATTACH's probe at main 4995fc8f, 2026-12-08): "its Hash Join pairs ... as a set join, a stored
 * read on its inner side that its outer side binds, which no index condition holds".
 *
 * A key held wholly is one row whatever its columns' types (cte-policy KeyHold `whole`), so a child that reads a
 * relation whose key is of codes alone, held wholly at its parent's codes, is bound by its correlation on that key and
 * probed for each parent at it (attachmentRead `perKey`), never derived whole. No cost law tells the two apart: a key
 * of codes holds at most as many rows as its codes have values (C, the product of their rosters' sizes, a bool's two),
 * so the child derived whole and hashed reads O(C + P) for P parents and its probes O(P log C), both O(P). The second
 * property pins the plan's shape, not its cost. Once Law 2 read a child the plan derives whole as no binding lost (main
 * 744775b6), serving.test.ts's kept case of an attachment counted at a boolean key, which Law 2 had refused as Rel0x0
 * hashed by `bool`, passed with KeyHold reading a key of codes as a prefix of constants again: that kill survived it
 * (main d339dead, 2026-12-08), and is the second property's.
 *
 * A child derived whole is read apart, fenced by an OFFSET 0 (lower/shapes/attach/index.ts, step/index.ts
 * headingRead), so PostgreSQL never pulls it up into the parent keys' level, where the binding joined its stored reads
 * to each key: a plain read of Task, pulled up, was probed at each parent's `done` through Task's key and joined by no
 * hash. The third property is the fence's witness on a small board, as serving.test.ts's kept case of G-SERVE2's
 * fuzz-c7b1-hang (13,333 parents, each probing OnPs on a column of three values) is its witness by a hang.
 *
 * On PostgreSQL 19, a board's tasks and lanes (attachment-whole.fixtures.ts): Task keyed by whether it is done and its
 * number, every task read with how many tasks share its state, an attachment correlated at `done`, a bool, which a read
 * holds as a constant that starts no key prefix (cte-policy KeyHold `none`); Lane keyed by `done` alone, every task
 * read with its lane's cap, a fold of Lane grouped at `done`, an attachment correlated at `done` that holds Lane's key
 * wholly (KeyHold `whole`); every task read with its peers, the same attachment with no fold, its child a plain read
 * of Task; its tables in each pg_class state (test/support/advice.ts PgClassState), each read run under its carried
 * advice once the plan laws hold over it.
 *
 * Oracle: the specification, the plan laws over each read's plan in each pg_class state (test/support/advice.ts
 * lawsHold), the count's child and the peers' joined by a hash and the lane's by none.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runLane,
	runPeers,
	runWhole,
	type WholeFeature,
	wholeGen,
	wholeTemplate
} from "#test/pg/lower-shapes/attachment-whole.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each pg_class state its tables stand in, the situations of every property. */
const states = [
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large"
] as const satisfies ReadonlyArray<Reached<WholeFeature>>

/**
 * Every task with how many share its state plans as its advice carries, its child derived whole and hashed, and the
 * plan laws hold over it, in any pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentNoKeyPrefixBindsIsDerivedWholeAndHashedAndThePlanLawsHold =
	property.explore(wholeGen, {
		needs: { stored: Substrate.rolledBack(wholeTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runWhole(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over the read's plan in each pg_class state, its child derived whole and joined by a hash, no binding lost to it (Law 2)"
		},
		kept: [],
		kills: [
			{
				file: "test/support/advice.ts",
				original: "\tderived: derivedWhole(plan)\n",
				replacement: "\tderived: []\n",
				why: "The laws read no level the plan derives whole: the child's Task, hashed on the Hash Join's inner side and paired with its task's done, reads as a keyed read bound as a set join, and Law 2 refuses the policy's own choice (lane S-ATTACH's probe at main 4995fc8f)."
			}
		]
	})

/**
 * Every task with its peers, a child that is a plain read of Task, which PostgreSQL pulls up into the level it is
 * joined at unless a fence keeps it apart, plans as its advice carries, its child derived whole apart and hashed, never
 * probed at each task's `done`, and the plan laws hold over it, in any pg_class state: the fence's witness on a board of
 * at most 400 tasks, where serving.test.ts's kept case of G-SERVE2's fuzz-c7b1-hang is its witness by a hang.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aChildAPullUpWouldMergeIsDerivedWholeApartAndHashedNeverProbedAtEachParent =
	property.explore(wholeGen, {
		needs: { stored: Substrate.rolledBack(wholeTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runPeers(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over the read's plan in each pg_class state, its child, a query PostgreSQL would pull up, derived whole apart and joined by a hash"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\tconst source = cx.wrap(\n\t\t\t\t\theadingRead(child.heading, unfenced.map, unfenced.item, undefined, []),\n\t\t\t\t\tchild.heading,\n\t\t\t\t\torigin\n\t\t\t\t)\n",
				replacement: "\t\t\t\tconst source = unfenced\n",
				why: "A child derived whole is read unfenced: each task's peers, a plain read of Task, is pulled up into the tasks' level, and the binding probes Task at each task's `done` through its key, no Hash Join, every peer of a state read again for each task (G-SERVE2's fuzz-c7b1-hang, 13,333 parents probing OnPs)."
			}
		]
	})

/**
 * Every task with its lane's cap, a child that reads a relation whose key is of codes alone, held wholly at its task's,
 * plans as its advice carries, its child probed for each task at its key and joined by no hash, and the plan laws hold
 * over it, in any pg_class state: the plan's shape, which no cost law reads, Lane two rows.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentHoldingAKeyOfCodesWhollyIsProbedAtItsKeyAndJoinedByNoHash =
	property.explore(wholeGen, {
		needs: { stored: Substrate.rolledBack(wholeTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runLane(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over the read's plan in each pg_class state, its child, keyed by a code alone, probed for each parent at its key and joined by no hash"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\treturn length === -1\n",
				replacement: "\treturn length === -1 && key.some((f) => held.bound.has(f))\n",
				why: "A key held wholly at its parent's codes is a prefix of constants again (KeyHold `none`): each task's lane's cap, a fold of Lane keyed by `done` alone, is derived whole, grouped by `done`, and joined to the tasks by a hash, which Law 2 reads as no binding lost and no cost law refuses, where the policy probes Lane at its key."
			}
		]
	})
