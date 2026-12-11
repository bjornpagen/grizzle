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
 * (main d339dead, 2026-12-08), and is the second property's. Its child is a union of two such reads: a read of one,
 * derived whole, the binding reads per parent at its key by its own rule (below), so KeyHold's kill survived a fold of
 * Lane alone once the child was read apart, and only a union, which that rule reads per parent at no key, is KeyHold's
 * alone to read per key.
 *
 * A child derived whole is read apart, its query fenced by an OFFSET 0 where PostgreSQL would pull it up
 * (lower/conservative/context.ts LowerContext apart, sql/pull-up.ts fenced), so no printing pulls it up into the parent
 * keys' level, where the binding joined its stored reads to each key: a plain read of Task, pulled up, was probed at
 * each parent's `done` through Task's key and joined by no hash. The third property is the fence's witness on a small
 * board, as serving.test.ts's kept case of G-SERVE2's fuzz-c7b1-hang (13,333 parents, each probing OnPs on a column of
 * three values) is its witness by a hang. The child read apart is the binding's to join, by its one rule for a derived
 * table (sql/bind.ts derivedEntry): derived once and hashed, or read per parent where the rows before it bound the work
 * (EntryRows): after one row at once, after rows an index search reached where every stored read of its level reaches
 * its rows through its own indexes, after a whole read only where the conjuncts joining it bind a whole key of each
 * (#reaches). A level of its own around it, as the fence first read every whole child (main 17471421), hid its reads
 * from that rule, and changed no plan of the README's reads or qti-pie's: a child whose correlation binds every
 * relation it reads on a key prefix the policy reads per key itself (attachmentRead `perKey`), and the rule reads per
 * parent a child the policy derives whole only where the policy misses such a binding, as under the second property's
 * kill.
 *
 * On PostgreSQL 19, a board's tasks, lanes and shelves (attachment-whole.fixtures.ts): Task keyed by whether it is
 * done and its number, every task read with how many tasks share its state, an attachment correlated at `done`, a
 * bool, which a read holds as a constant that starts no key prefix (cte-policy KeyHold `none`); Lane and Shelf each
 * keyed by `done` alone, every task read with the caps its lane and its shelf hold, a union of a read of each at
 * `done`, an attachment correlated at `done` that holds both keys wholly (KeyHold `whole`); every task read with its
 * peers, the count's attachment with no fold, its child a plain read of Task; its tables in each pg_class state
 * (test/support/advice.ts PgClassState), each read run under its carried advice once the plan laws hold over it.
 *
 * Oracle: the specification, the plan laws over each read's plan in each pg_class state (test/support/advice.ts
 * lawsHold), the count's child and the peers' joined by a hash and the caps' by none.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property, ReplayToken } from "@bjornpagen/testing/property"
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
 * plan laws hold over it, in any pg_class state. The count is a total fold, one row at every task (ir/rel.ts FoldOver),
 * every state's group derived at once, each state no group holds given the count 0, and joined to the tasks by a hash
 * (lower/optimize/cte-policy WholeChild `total`, lower/shapes/attach filledGroups).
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
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/attachment-whole.test.ts#anAttachmentNoKeyPrefixBindsIsDerivedWholeAndHashedAndThePlanLawsHold:1f.0:0.0"
				),
				reason:
					"CUTOVER-REDS's importer run at 548a0131, red from aee57c48 (first bad by bisection, its parent 0c3d1730 green): 2 tasks never vacuumed, the count of the tasks sharing a task's state a total fold whose region read every parent slot, bound ones among them, so attachmentRead read it at each distinct done, a LATERAL probe of Task, joined by no hash. A total fold's region now reads no bound parent slot, and its groups are derived whole, each parent key with none given the identities, and joined by a hash",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\t? { kind: "whole", child: total }\n',
				replacement: '\t\t? { kind: "perKey" }\n',
				why: "A total fold is read at each parent key (attachmentRead): the count of the tasks sharing a task's state, a LATERAL probe of Task at each distinct done, joined by no hash, as every count was from aee57c48."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\t\t\ts.kind === "param" || (s.kind === "parent" && !this.#parentBindings.has(s.id))\n',
				replacement:
					'\t\t\t\ts.kind === "param" ||\n\t\t\t\t(s.kind === "parent" && (this.#headFold.kind === "total" || !this.#parentBindings.has(s.id)))\n',
				why: "A total fold's region correlates every parent slot, a bound one among them, as at aee57c48: the count's region reads each task's done, so its child reads a parent value beside its keys, is read at each parent key and joined by no hash."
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
				file: "test/support/advice.ts",
				original: "\tderived: derivedWhole(plan)\n",
				replacement: "\tderived: []\n",
				why: "The laws read no level the plan derives whole: the peers' Task, hashed on the Hash Join's inner side and paired with its task's done, reads as a keyed read bound as a set join, and Law 2 refuses the policy's own choice (lane S-ATTACH's probe at main 4995fc8f). The count's groups, a derived table the hash pairs by its own columns, pair no stored read."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original: "\t\t\t\t\t\tconst source = cx.apart(child, emptyEnv)\n",
				replacement: "\t\t\t\t\t\tconst source = cx.source(child, emptyEnv)\n",
				why: "A child derived whole is read unfenced: each task's peers, a plain read of Task, is pulled up into the tasks' level, and the binding probes Task at each task's `done` through its key, no Hash Join, every peer of a state read again for each task (G-SERVE2's fuzz-c7b1-hang, 13,333 parents probing OnPs)."
			}
		]
	})

/**
 * Every task with the caps its lane and its shelf hold, a union of reads of two relations whose keys are of codes
 * alone, held wholly at its task's, plans as its advice carries, its child probed for each task at their keys and
 * joined by no hash, and the plan laws hold over it, in any pg_class state: the plan's shape, which no cost law reads,
 * Lane and Shelf two rows each.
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
			name: "the plan laws over the read's plan in each pg_class state, its child, a union of two relations keyed by a code alone, probed for each parent at their keys and joined by no hash"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\treturn length === -1\n",
				replacement: "\treturn length === -1 && key.some((f) => held.bound.has(f))\n",
				why: "A key held wholly at its parent's codes is a prefix of constants again (KeyHold `none`): each task's caps, a union of Lane's and Shelf's at `done`, each keyed by `done` alone, is derived whole and joined to the tasks by a hash, which the binding reads per task at no key, a union no level of stored reads (sql/bind.ts #reaches), and Law 2 reads as no binding lost and no cost law refuses, where the policy probes each at its key."
			}
		]
	})
