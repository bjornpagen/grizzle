/**
 * An exact repeat of a sealed unit's committed founding takes no lock (analysis/isolation/borrows.ts unfounded, KeySite
 * `unfounded`, write/borrow/plan.ts absenceIn): qti-pie's TimebackTitle, a title's bytes keyed by their SHA-256, which
 * every publish of a version inserts, an exact repeat inserting nothing. A sealed unit's founding writes every row of it
 * at its key at once, none of which changes after, so where the borrow statement finds a row of the written relation at
 * the key, committed, a lock there holds nothing: the call borrows none and its insert finds only the row it repeats.
 * Where it finds none, the call borrows the key exclusively, as it always did, so two founders of one key are serial.
 *
 * The shape (repeat.fixtures.ts repeatShape): Title(bytes) keyed by d, the SHA-256 PostgreSQL computes of its bytes,
 * in the sealed unit T(d); Version(k, d) in the unit K(k), contained in Title at d. The loader's `publish` inserts a
 * Title and a Version. Each witness (repeat.fixtures.ts witnesses) runs loader sessions, each a direct transaction begun
 * READ COMMITTED as its served write is, sending its served write's one flight:
 *
 * - `repeat`: a title committed; two publishes of it open at once: the second waits on nothing, and each holds its own
 *   version's advisory lock alone, none of T;
 * - `miss`: two publishes of one title not yet stored: the second waits on the first's advisory lock of T, and once the
 *   first commits inserts nothing;
 * - `stale`: Neon round 18's convoy: a founder open, a second publish of its title waiting on its lock (it found the title
 *   absent), the founder committed, so the second holds T exclusively, open; a third publish, which finds the title
 *   committed, waits on nothing, never queued behind the stale prober's exclusive lock, which advisory locks never
 *   downgrade.
 *
 * Every witness ends with one title row however many publishes committed. Two keys of one call whose lock ids collide
 * are one lock at the stronger mode, the borrow statement's GROUP BY id with bool_or (borrows.test.ts, its kill of it).
 *
 * A call names no relation of the sealed unit it states no row of: the borrow statement probes the unit's founding table
 * (physical/ddl/seal.ts foundedProbe), never a relation of the unit, so at a committed title and at a new one alike a
 * publish of some of T's relations, Title, Caption and Tag, locks no table or index of the others, which PostgreSQL
 * would lock had any statement of the call named them (`aCallLocksNoRelationOfASealedUnitItStatesNoRowOf`, oracle:
 * pg_locks of the call's backend before its COMMIT).
 *
 * Oracle: specification, the borrow rule's claim: a key whose founding committed is borrowed by no call, and a key not
 * founded is borrowed exclusively by each insert of it, which inserts it once.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	foundings,
	type RepeatFeature,
	repeatTemplate,
	runRepeat,
	runUnstated,
	sealedRelations,
	type UnstatedFeature,
	witnesses
} from "#test/pg/isolation/repeat.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A publish of a sealed title whose founding committed takes no lock and waits on none, a stale prober's exclusive lock among them; a publish of a title not founded waits on its founder and inserts nothing; one title row stands. */
export const anExactRepeatOfACommittedSealedKeyTakesNoLockAndWaitsOnNoneWhileAMissIsBorrowedExclusivelyAndInsertedOnce =
	property.exhaust(
		finite((s) => s.draw(element(witnesses))),
		{
			box: "two or three loader publishes of one title, from no row stored: a repeat of a committed title, two founders of a new one, and a repeat behind a stale prober holding the title exclusively",
			needs: { repeat: Substrate.fresh(repeatTemplate) },
			situations: [
				"witness repeat",
				"witness miss",
				"witness stale",
				"a publish that waited on an advisory lock of T",
				"a repeat of a committed title that waited on nothing",
				"one title row however many publishes"
			] satisfies ReadonlyArray<Reached<RepeatFeature>>,
			check:
				({ repeat }, c: Case<RepeatFeature>) =>
				(w) =>
					Effect.gen(function* () {
						c.note(`witness ${w}`)
						const seat = yield* repeat
						yield* Effect.provideService(
							runRepeat(seat.value, w, (f) => c.note(f)),
							Substrate,
							seat.substrate
						)
					}),
			oracle: {
				kind: "specification",
				name: "the borrow rule's claim: a sealed key whose founding committed is borrowed by no call, and one not founded is borrowed exclusively by each insert of it, which inserts it once"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: '\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
					replacement: '\t\t\t\ttake(lock, "exclusive", site)\n',
					why: "The insert's borrow of T taken at every key, as before: a repeat of a committed title holds T exclusively there, so a second repeat waits on it, and the third publish behind a stale prober queues behind its exclusive lock."
				},
				{
					file: "packages/engine/src/write/borrow/plan.ts",
					original: "\t\t\t\twhere: [...reader.where, ...absenceOf(site, values)],\n",
					replacement: "\t\t\t\twhere: reader.where,\n",
					why: "The founding probe dropped from the arm: every key is borrowed, a committed title's among them, so a repeat waits on another repeat's lock."
				}
			]
		}
	)

/** A publish of some of a sealed unit's relations, at a committed title or a new one, holds no lock of a table or an index of a relation of the unit it states no row of. */
export const aCallLocksNoRelationOfASealedUnitItStatesNoRowOf = property.exhaust(
	finite((s) => ({
		stated: s.draw(subset(sealedRelations, { min: 1, max: sealedRelations.length })),
		founding: s.draw(element(foundings))
	})),
	{
		box: "every nonempty set of the sealed unit T's three relations a publish states rows of, at a title founded and committed with all three, and at a new one",
		needs: { repeat: Substrate.fresh(repeatTemplate) },
		situations: [
			"title committed",
			"title new",
			"a relation of T left unstated",
			"every relation of T stated"
		] satisfies ReadonlyArray<Reached<UnstatedFeature>>,
		check:
			({ repeat }, c: Case<UnstatedFeature>) =>
			({ stated, founding }) =>
				Effect.gen(function* () {
					const seat = yield* repeat
					yield* Effect.provideService(
						runUnstated(seat.value, stated, founding, (f) => c.note(f)),
						Substrate,
						seat.substrate
					)
				}),
		oracle: {
			kind: "postgresql",
			name: "pg_locks of the publish's backend before its COMMIT, each index lock read as its table's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t? { kind: "unfounded", keys: site.keys, unit: lock.unit }\n',
				replacement:
					'\t\t? { kind: "learned", keys: site.keys, relation, columns: at.units.get(relation)?.fields.map((f) => f.field) ?? [] }\n',
				why: "Each site probes its own relation of the unit again, a lookup of it at the key in the site's arm: the borrow statement names every relation of T the publish could insert, so a publish of Title alone locks Caption's and Tag's tables and keys' indexes."
			}
		]
	}
)
