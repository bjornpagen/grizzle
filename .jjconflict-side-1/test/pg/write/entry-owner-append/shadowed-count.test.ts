/**
 * A mutable owner inserted through a query entry whose field is named as the owner's count stores the field's value at
 * the field it binds on the cluster, its count its members': the entry's slot holds its fields by the entry's names
 * (insert/input.ts entryInput), never read off the owner's fields by theirs. Before, the field `members`, binding the
 * key `o`, was read as the owner's count and set to its start, and the call died writing the start as an int4 host value
 * (a defect).
 *
 * The box: the mutable Owner(o, by) owning a counted family of Member at `members` (shadowed-count.fixtures.ts), the
 * writer inserting it through Shadow, which names `o` `members`, alone or beside a Member of its family, in one stratum.
 *
 * Oracle: specification, docs/access.md ("Writing through a role": a query entry's columns come straight from one table;
 * "An entry over a family's owner writes the owner as a write of the table does"): the stored owner holds the stated key
 * and its count its members'. Kill: the entry's slot read off the owner's fields by their names.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type Beside,
	shadowAt,
	shadowGen,
	shadowTemplate,
	stated
} from "#test/pg/write/entry-owner-append/shadowed-count.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Feature = `the owner inserted ${Beside}`

/** A mutable owner inserted through a query entry whose field is named as its count stores the field at the key it binds. */
export const aMutableOwnerInsertedThroughAnEntryFieldNamedAsItsCountStoresTheFieldAtTheKeyItBinds =
	property.exhaust(finite(shadowGen), {
		needs: { shadow: Substrate.fresh(shadowTemplate) },
		situations: [
			"the owner inserted alone",
			"the owner inserted with a member"
		] satisfies ReadonlyArray<Feature>,
		check:
			({ shadow }, k: Case<Feature>) =>
			(c) =>
				shadow.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = shadowAt(m.declared)
								const s = yield* Substrate
								const reader = yield* s.session({ ...ownerSession(), label: "shadow owner" })
								const names = namesOf(m)
								const served = yield* servedFixture(m, at.login)
								const members = c === "alone" ? [] : [{ id: 1, o: stated.members }]
								const applied = yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.writer, {})
									return yield* (
										c === "alone"
											? db.workload.alone.once({
													params: {},
													facts: { insert: { Shadow: [stated] } }
												})
											: db.workload.withMember.once({
													params: {},
													facts: { insert: { Shadow: [stated], Member: members } }
												})
									).pipe(writeAnswerOf, Effect.result)
								}).pipe(withLayer(served.layer))
								k.note(`the owner inserted ${c}`)
								if (Result.isFailure(applied)) {
									return assert.fail(
										`${Formatter.format(c)}: the call failed with ${applied.failure._tag}: ${applied.failure.message}`
									)
								}
								assert.equal(
									applied.success._tag,
									"accepted",
									`${Formatter.format(c)}: its outcome, ${Formatter.format(applied.success)}`
								)
								const owners = yield* reader.values(
									`SELECT ${Arr.join(
										Arr.map(["o", "by", "members"] as const, (f) => names.column(at.Owner, f)),
										", "
									)} FROM ${names.table(at.Owner)}`,
									[]
								)
								assert.deepEqual(
									Arr.map(owners, (r) => Arr.map(r, String)),
									[Arr.map([stated.members, stated.by, members.length], String)],
									`${Formatter.format(c)}: the stored owner holds the stated key, its count its members'`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "a query entry's columns come straight from one table, and an entry over a family's owner writes the owner as a write of the table does (docs/access.md \"Writing through a role\")"
		},
		box: "the mutable Owner owning a counted family of Member at `members`, inserted through Shadow naming its key `o` `members`, alone or beside a Member, in one stratum",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\t\t\t\ttarget.kind === "entry"\n\t\t\t\t\t\t\t\t? entryInput(id, relation.name, stated, beside)\n\t\t\t\t\t\t\t\t: relationInput(id, heading, relation, walked, call)\n',
				replacement: "\t\t\t\t\t\t\trelationInput(id, heading, relation, walked, call)\n",
				why: "The entry's slot is read off Owner's fields by their names: its field `members`, binding the key, is read as Owner's count and set to its start, and the call dies writing the start as the key."
			}
		]
	})
