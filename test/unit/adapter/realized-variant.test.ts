/**
 * A change member's count of one call as it ran is of the variant the call's Db runs (adapter/served/planned.ts
 * realizedLogin): a ChangeSet writing into a query entry over a claimed context compiles a variant for a Db whose claims
 * hold a fact of it and one for a Db whose claims hold none (program/workload/change.ts Variants), and a call runs the
 * one its Db's claims select (adapter/db/handles.ts variantOf), so its count walks that variant's statements alone.
 * Two Dbs whose claims select variants that send other statements (statementsOf, engine program/statements.ts, the
 * served file's ways, each statement by its prepared name) count one call apart under one realization, a session's
 * first call and a later one.
 *
 * The box: the desk notes (test/support/programs/desk-notes.ts) under the snapshot generate writes for them, compiled
 * with no database, and each pair of Dbs, one holding the desk and one holding none, under one realization: a call that
 * succeeded writing no row and sending one text, so what tells their counts apart is what their variants' statements
 * reach.
 *
 * Oracle: second implementation, the served file's ways (statementsOf), each variant's statements read off the file.
 * Kill: every Db's count read of the variant a Db holding every context runs, as the greatest over every variant read
 * it.
 *
 * Features: none, its box exhausted.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { realizedQueriesOf, statementsOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"
import { notesAt } from "#test/support/programs/desk-notes.ts"

/** The claims of the two Dbs: one holding the desk, one holding none. */
const claimsOf = (holding: boolean): ReadonlySet<string> => new Set(holding ? ["Desk"] : [])

export const aChangeMembersCountAsItRanWalksTheVariantItsDbsClaimsSelect = property.exhaust(
	finite(boolean),
	{
		box: "the desk notes, a Db holding the desk and one holding none, a session's first call and a later one",
		needs: {},
		situations: [],
		check: () => (firstCall: boolean) =>
			Effect.gen(function* () {
				const of = firstCall ? "first" : "warm"
				const notes = notesAt("desk_notes")
				const built = defined(builtLogin(notes.login), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const snapshot = yield* compiledSnapshot(built, owned, firstCodebook(rostersOf(owned)))
				const realized = defined(
					(yield* realizedQueriesOf(notes.login, snapshot, notes.login.workload))
						.get("app")
						?.get("file"),
					"the realized count of file"
				)
				const ways = defined(
					(yield* statementsOf(notes.login, snapshot, notes.login.workload))
						.get("app")
						?.get("file"),
					"the ways of file"
				)
				/** The names of the statements statementsOf gives the variant a Db of `holding` runs. */
				const sent = (holding: boolean): ReadonlyArray<string> =>
					Arr.map(
						defined(
							Arr.findFirst(
								ways,
								(w) =>
									w.call.kind === "change" &&
									Arr.every(w.call.contexts, (c) => c.holding === holding)
							).pipe(Option.getOrUndefined),
							`the way of a Db ${holding ? "holding" : "lacking"} the desk`
						).statements,
						(st) => st.name
					)
				const count = (holding: boolean) =>
					realized(claimsOf(holding))(of, {
						outcome: "succeeds",
						writes: [],
						texts: 1
					})
				assert.notDeepEqual(sent(true), sent(false), "the two Dbs' variants send other statements")
				assert.notDeepEqual(
					count(true),
					count(false),
					`${of}: the two Dbs' counts are apart, as their variants' statements are: ${Formatter.format([count(true), count(false)])}`
				)
			}).pipe(Effect.orDie),
		oracle: {
			kind: "second-implementation",
			name: "the served file's ways (statementsOf), each variant's statements by their prepared names"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/planned.ts",
				original:
					"\t\t\treturn variantOn(claims.has(variants.context) ? variants.holding : variants.lacking, claims)\n",
				replacement: "\t\t\treturn variantOn(variants.holding, claims)\n",
				why: "Every Db's count is of the variant a Db holding the desk runs, as the greatest over every variant read it: a Db holding none, whose variant sends other statements, is counted as one holding the desk."
			}
		]
	}
)
