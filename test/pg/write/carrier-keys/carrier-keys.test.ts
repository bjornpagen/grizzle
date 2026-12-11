/**
 * A write statement reaches every stored relation it joins to a carrier's rows by the key's index, on PostgreSQL 19:
 * each stored relation a write statement joins to rows it holds is restricted to those rows' keys,
 * `t.k = ANY (ARRAY(SELECT DISTINCT r.k FROM rows r))` per key field (write/probe.ts amongHeld), one condition its index
 * serves, so PostgreSQL reads it by that index however many rows it estimates the carrier at. A carrier's rows are the
 * arrays in its transaction's settings (write/carriers/carriers.ts), which a session plans its statement over once, at
 * the length its first call's arrays hold; against a later call's longer arrays a join of the carrier to a stored
 * relation by its key alone could scan the relation whole, which under SERIALIZABLE takes a relation-level SIRead lock
 * and fails every concurrent writer of it with 40001.
 *
 * The box, exhausted: each shape whose facts two or more statements of its program read, so the program carries them in
 * a carrier of its own (write/program/slot-carriers.ts) and every one of those statements joins it to a stored relation
 * (carrier-keys.fixtures.ts shapes: the displacing deletion of a candidate-keyed relation's put, an owner's UPDATE, a
 * family's removals and additions over its edited, refilled, moved and recounted members), at one key and at 4096, over
 * 8192 stored owners of two items each and 8192 facts of the candidate-keyed relation, on a fresh installation per
 * case. The write is applied once, its statements each under EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) in its
 * place, its carriers filled as the call fills them, its transaction ended by ROLLBACK
 * (bench/write/support/writes.ts explainedChange).
 *
 * Property, for each case: some statement reads a carrier, and no plan node reads a stored relation of the box but by a
 * key, an index scan's or a bitmap's index condition or a TID scan's tids (oracle: PostgreSQL's plan). Its kill drops
 * the restriction, every statement joining the carrier to the stored relation by its key alone.
 *
 * The restriction is a fact the join's own equality to a held row implies, so a read that equality drives reaches its
 * rows at the equality's value, once a held row, and states the restriction nowhere (sql/bind.ts impliedBy): a SELECT's
 * probe of a stored relation at a held row's key, and a write's target the inner of a nested loop over the held rows,
 * an UPDATE's FROM and a DELETE's USING alike, where the restriction beside the equality in its index condition read
 * the array's every element again at each held row (btree preprocessing the array at each rescan, nbtutils.c
 * _bt_preprocess_array_keys), the statement's work the square of the keys it holds: a family's moved items, 4096 of
 * them, ran past a minute in one probe. A read joined by hash, read once, keeps it, its access path by the key's index.
 *
 * Property, for each shape at 256 keys: some statement reads a carrier, and no plan node run more than once reads the
 * held keys' array in its own conditions, so each statement reads the keys it holds once at each node, its work linear
 * in them (oracle: PostgreSQL's plan, its nodes' loops). Its kills state the implied restriction again: at a SELECT's
 * probe (sql/bind.ts tableEntry) and at a driven write target (sql/bind.ts written).
 *
 * A write that reads a key held under a lock its call takes guards it: its borrow statement records the locks it took
 * in two settings, and its guard reads each such key again after every lock and refuses the call where one names a lock
 * not recorded (write/borrow/statement.ts buildGuard). A guard that tested each key it reads against the settings parsed
 * them again at each key, its work the product of its keys and the recorded locks: a family's moved items, 1024 of
 * them, took 14 seconds in one probe, nearly four times 512's.
 *
 * Property, for each shape at 256 keys whose write guards, those that delete items: some statement reads the recorded
 * locks, and no plan node reads them in its own conditions, so each setting is parsed once a statement, in its one
 * function scan, and each guarded site's keys less the recorded locks are one set difference, the guard's work linear in
 * its keys (oracle: PostgreSQL's plan, its nodes' conditions). Its kill tests each key against the recorded locks again,
 * parsing them at each.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type GuardSituation,
	guardGen,
	guardSituations,
	type OnceSituation,
	onceGen,
	onceKeys,
	onceSituations,
	plannedOf,
	type Situation,
	situations,
	sketchGen
} from "#test/pg/write/carrier-keys/carrier-keys.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A write statement reaches every stored relation it joins to a carrier by the key's index. */
export const aWriteStatementReachesEveryStoredRelationItJoinsToANeverAnalyzedCarrierByTheKeysIndex =
	property.exhaust(finite(sketchGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ substrate }, c: Case<Situation>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const planned = yield* plannedOf(sketch)
						c.note(`${sketch.shape} at ${sketch.keys}`)
						assert.ok(
							planned.carriers > 0,
							`${sketch.shape} at ${sketch.keys}: no statement reads a carrier`
						)
						assert.deepEqual(
							planned.unkeyed,
							[],
							`${sketch.shape} at ${sketch.keys}: a stored relation read by no key: ${Arr.join(planned.unkeyed, "; ")}`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE of each statement in its place: every scan of a stored relation of the box by an index condition or tids"
		},
		box: "each shape whose facts its program carries, at one key and at 4096, over 8192 stored owners of two items each and 8192 candidate-keyed facts, each case on a fresh installation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/probe.ts",
				original:
					'\treturn {\n\t\tkind: "among",\n\t\tamong: amongInside(writtenSublink, () => ({\n\t\t\tcolumns: [{ expr: stored, key: value(h), schema }] as const,\n\t\t\tfrom: [cteRefAs(held, h)],\n\t\t\twhere: []\n\t\t}))\n\t}\n',
				replacement: "\treturn lit.bool(true)\n",
				why: "A write statement joins a stored relation to the carrier's rows by its key alone (write/probe.ts amongHeld): PostgreSQL plans the never-analyzed carrier at ten pages of rows and scans the relation whole."
			}
		]
	})

/** A write statement reads the array of the keys it holds once at each plan node, never again at each row it joins. */
export const aWriteStatementReadsTheArrayOfTheKeysItHoldsAtMostOnceAtEachPlanNode =
	property.exhaust(finite(onceGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: onceSituations satisfies ReadonlyArray<Reached<OnceSituation>>,
		check:
			({ substrate }, c: Case<OnceSituation>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const planned = yield* plannedOf(sketch)
						c.note(`${sketch.shape} at ${onceKeys}`)
						assert.ok(
							planned.carriers > 0,
							`${sketch.shape} at ${sketch.keys}: no statement reads a carrier`
						)
						assert.deepEqual(
							planned.rescanned,
							[],
							`${sketch.shape} at ${sketch.keys}: a node reads the held keys' array at each of its loops: ${Arr.join(planned.rescanned, "; ")}`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE of each statement in its place: no node run more than once reads the held keys' array"
		},
		box: "each shape whose facts its program carries, at 256 keys, over 8192 stored owners of two items each and 8192 candidate-keyed facts, each case on a fresh installation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "const implied = impliedBy(stating, stating, written, here)",
				replacement: "const implied = stating.filter(() => false)",
				why: "A SELECT's probe of a stored relation at a held row's key states the restriction to the held keys its equality implies: its index condition reads the held keys' array again at each held row (sql/bind.ts tableEntry)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "const implied = impliedBy(bindings, driven, written, here)",
				replacement: "const implied = bindings.filter(() => false)",
				why: "A write's target the held rows drive, an UPDATE's FROM or a DELETE's USING, states the restriction to the held keys its equality implies: the nested loop's inner index scan reads the held keys' array again at each held row (sql/bind.ts written)."
			}
		]
	})

/** A guard parses the locks its borrow statement recorded once, never again at each key it reads. */
export const aGuardParsesTheLocksItsBorrowStatementRecordedOnceNeverAtEachKeyItReads =
	property.exhaust(finite(guardGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: guardSituations satisfies ReadonlyArray<Reached<GuardSituation>>,
		check:
			({ substrate }, c: Case<GuardSituation>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const planned = yield* plannedOf(sketch)
						c.note(`${sketch.shape} at ${onceKeys}`)
						assert.ok(
							planned.guards > 0,
							`${sketch.shape} at ${sketch.keys}: no statement reads the recorded locks`
						)
						assert.deepEqual(
							planned.parsed,
							[],
							`${sketch.shape} at ${sketch.keys}: a node parses the recorded locks at each row it tests: ${Arr.join(planned.parsed, "; ")}`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE of each statement in its place: no node's own condition reads the recorded locks"
		},
		box: "each shape whose write guards, those that delete items, at 256 keys, over 8192 stored owners of two items each and 8192 candidate-keyed facts, each case on a fresh installation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/statement.ts",
				original:
					'\t\t\t\tfrom: derived(operandSelect(setOp("EXCEPT", [site, held])), at, false),\n\t\t\t\twhen: [],\n',
				replacement:
					'\t\t\t\tfrom: derived(operandSelect(site), at, false),\n\t\t\t\twhen: [{ kind: "not", expr: { kind: "equalsAny", expr: col(at, id), array: cast(call("current_setting", [lit.text(borrowedSettings.ids, types.text)]), arrayType(types.bigint)), schema: undefined } }],\n',
				why: "A guard tests each key it reads again against the recorded locks, `NOT (id = ANY (current_setting('grizzle.__borrowed')::bigint[]))` (write/borrow/statement.ts buildGuard): its filter parses the setting again at each key."
			}
		]
	})
