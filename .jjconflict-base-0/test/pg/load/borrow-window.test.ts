/**
 * A load's apply holds the store alone only from its borrow (engine load/apply.ts `opening`): its BEGIN, its admission
 * and every stage's COPY run before the borrow, reading no unit's rows, so an apply waiting on another's store lock has
 * its batch staged already, and the store-alone window is its writes' alone, never its COPYs'.
 *
 * The box: Shelf (shelf.fixtures.ts), one apply of 1 to 4 editions run while the owner's other session holds the load's
 * own borrow, the store-alone lock an apply before it would hold, so the apply waits on it.
 *
 * Oracle: the specification, PostgreSQL's own report of the waiting backend: pg_stat_activity names it waiting on an
 * advisory lock in its borrow statement, and the temporary relations of the database, its session's alone, hold the
 * stages' rows already (pg_relation_size > 0), where an apply that borrowed before its COPYs would wait with its stages
 * empty; once the holder ends, the apply stores its documents.
 */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Fiber, Option, String as Str } from "effect"
import { apply } from "#adapter/load/run.ts"
import type { ServedLoad } from "#compiler/plan/load.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { Document } from "#test/pg/load/shelf.documents.ts"
import { shelfFacts, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { shelfAt, shelfTemplate, shelvingOf } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { loginLoad } from "#test/support/load/open.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Situation = "a batch of one edition" | "a batch of several editions"

/** An edition of `book`, its `n`th, of its own text. */
const edition = (book: number, n: number): Document => ({
	book,
	n,
	text: book,
	pages: 2,
	states: [],
	sources: [],
	kind: "edition"
})

/** The first form of a load's variants: Shelf's load has one, its change. */
const firstForm = <C>(variants: Variants<C>): C =>
	variants.kind === "change" ? variants.change : firstForm(variants.holding)

/** The backend waiting on an advisory lock, once one waits: its pid and its query. */
const advisoryWaiter = (admin: PgConnection): Effect.Effect<readonly [string, string], SqlError> =>
	awaitFact(
		admin
			.queryValues(
				"SELECT pid::text, query FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock' AND wait_event = 'advisory'",
				[]
			)
			.pipe(
				Effect.map((waiting) =>
					Option.map(Arr.head(waiting), (row) => [String(row[0]), String(row[1])] as const)
				)
			)
	)

/** The bytes of every temporary table of the database: the load session's stages and session tables, no other's. */
const stagedBytes =
	"SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_relation_size(c.oid)), 0)::text FROM pg_catalog.pg_class AS c WHERE c.relpersistence = 't' AND c.relkind = 'r'"

/** An apply waiting on the store's lock has staged its batch: it waits in its borrow, after its COPYs. */
export const anApplyWaitingOnTheStoreHasItsBatchStagedAndWaitsInItsBorrow = property.exhaust(
	finite(int(1, 4)),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "one apply of 1 to 4 of Shelf's editions while the owner's other session holds the load's borrow",
		situations: ["a batch of one edition", "a batch of several editions"],
		check:
			({ shelf }, c: Case<Situation>) =>
			(editions: number) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note(editions === 1 ? "a batch of one edition" : "a batch of several editions")
							const s = yield* Substrate
							const installed = side.value
							const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
							yield* owner.query(shelvingOf(installed), [])
							const login = shelfAt(installed.declared).login
							const loads: ReadonlyArray<ServedLoad> = yield* servedLoadsOf(
								installed,
								login,
								login.workload
							)
							const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							const holder = yield* s.session({ ...ownerSession(), label: "the store's holder" })
							yield* holder.begin
							yield* holder.query(firstForm(load.variants).borrow.text.sql, [])
							const flight = yield* Effect.gen(function* () {
								const session = yield* loginLoad(installed, login)
								return yield* apply(
									session,
									load,
									{
										facts: shelfFacts,
										documents: Array.from({ length: editions }, (_, i) =>
											textOfDocument(edition(i + 1, 0))
										)
									},
									{}
								)
							}).pipe(
								Effect.scoped,
								withLayer(NodeFileSystem.layer),
								Effect.result,
								Effect.forkChild
							)
							const [, query] = yield* advisoryWaiter(s.admin)
							const [bytes] = yield* s.admin.queryValues(stagedBytes, [])
							const staged = Number(bytes?.[0])
							yield* holder.rollback
							const ended = yield* Fiber.join(flight)
							assert.ok(
								Str.includes("__borrow")(query),
								`the apply waits on the store in its borrow statement: ${query}`
							)
							assert.ok(
								staged > 0,
								`the apply waits with its batch staged: its session's tables hold ${staged} bytes`
							)
							assert.ok(
								ended._tag === "Success",
								"the apply stores its documents once the holder ends"
							)
						}).pipe(bounded),
						Substrate,
						side.substrate
					)
				).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's report of the waiting backend (pg_stat_activity) and its temporary tables' sizes (pg_relation_size)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/apply.ts",
				original:
					'\t{ kind: "begin" },\n\t...load.stages.map((stage): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "copy", stage })),\n\t{ kind: "mark" },\n\t{ kind: "borrow" },\n',
				replacement:
					'\t{ kind: "begin" },\n\t{ kind: "borrow" },\n\t...load.stages.map((stage): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "copy", stage })),\n\t{ kind: "mark" },\n',
				why: "The borrow taken before the stages' COPYs: an apply holds the store alone while its whole batch crosses the wire, and every apply waiting behind it waits with its stages empty; the waiter's temporary tables hold 0 bytes."
			}
		]
	}
)
