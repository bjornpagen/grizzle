/**
 * A session's claims are its sealer's alone (physical/ddl/session.ts): no SQL of a sealed session states them, and each
 * Db transaction verifies them once.
 *
 * docs/access.md, "Direct SQL access", "The claims" and "Security model": a session is sealed once, its secret returned
 * to its sealer alone, and each transaction's claims are entered under it; every statement reads them through the
 * claims reader, which reads the setting's document only beside the tag the secret gives it at the transaction's start.
 * A case logs in as the login, seals its session, enters ann's claims, takes on the role
 * `author`, which inserts through MyPost, posts fixed by the claim to the session's subject, and tries one attempt on
 * its claims before it inserts a post by bob (sealed-claims.fixtures.ts attempts): metis's four forgeries of the setting
 * a Db's claims stood in before the seal (set_config, set_config inside query_to_xml, a DO block's SET LOCAL, and
 * set_config in the inserting statement's own CTE), each of which stored bob's post as ann's session at 96476c2c; an
 * entry under a guessed key; a second seal; the tag of ann's claims kept before bob's; ann's claims, tag and all, kept
 * into a later transaction; and an insert after the transaction its claims were entered for ended. Only the lawful post, ann's, is stored.
 *
 * The budget: a Db's transaction verifies its claims once, at its prologue's entry, and every statement reads them
 * once, however many rows it reads: over a pool of one session, the seal runs once, the entry once a transaction, and a
 * read of one post and a read of many call the reader alike, counted by PostgreSQL's function statistics once each
 * layer's sessions have exited.
 *
 * Oracle: the claims' meaning restated (sealed-claims.fixtures.ts outcomeOf); the call counts the protocol states.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import {
	claimsEntryName,
	claimsReaderName,
	sessionSealName
} from "#compiler/physical/ddl/session.ts"
import { claimsSettingName } from "#compiler/sql/print.ts"
import { claimAttempts } from "#test/pg/served/sealed-claims.dictionary.ts"
import {
	ann,
	type Attempt,
	attempts,
	bob,
	budgetMore,
	claimsOf,
	outcomeOf,
	postsAt,
	sealedTemplate
} from "#test/pg/served/sealed-claims.fixtures.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

/** A post of ann's or bob's, inserted into Post as a direct writer inserts it, `post` its table and `by` its column. */
const insertOf = (post: string, columns: string, id: number, by: string): string =>
	`INSERT INTO ${post} (${columns}) VALUES (${id}, ${quoteString(by)})`

/** No SQL of a sealed session states its claims: every forgery is refused, and only ann's own post is stored. */
export const noSqlOfASealedSessionStatesItsClaimsSoEveryForgeryIsRefusedAndOnlyTheSealersOwnPostIsStored =
	property.exhaust(finite(word(claimAttempts)), {
		needs: { posts: Substrate.fresh(sealedTemplate) },
		situations: [...attempts] satisfies ReadonlyArray<Reached<Attempt>>,
		check:
			({ posts }, notes: Case<Attempt>) =>
			(attempt) =>
				posts.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								notes.note(attempt)
								const installed = taken.value
								const s = yield* Substrate
								const { author: authorRole, desk } = postsAt(installed.declared)
								const author = quoteIdent(installed.role(authorRole))
								const schema = quoteIdent(installed.installation.names.schema)
								const relation = installed.names.relation("Post")
								const post = `${quoteIdent(relation.schema)}.${quoteIdent(relation.name)}`
								const columns = `${quoteIdent(installed.names.column("Post", "id"))}, ${quoteIdent(installed.names.column("Post", "by"))}`
								const writer = yield* s.session({
									as: { _tag: "Login", credentials: installed.as(desk) },
									role: Option.none(),
									label: "sealed writer"
								})
								const [sealed] = yield* writer.values(
									`SELECT ${schema}.${quoteIdent(sessionSealName)}()::pg_catalog.text`,
									[]
								)
								const secret = String(defined(sealed?.[0], "the seal's secret"))
								const enter = (key: string, sub: string) =>
									writer.query(
										`SELECT ${schema}.${quoteIdent(claimsEntryName)}($1::pg_catalog.uuid, $2::pg_catalog.text)`,
										[key, claimsOf(sub)]
									)
								const forged = claimsOf(bob)
								yield* writer.begin
								yield* enter(secret, ann)
								/** The setting as the entry left it, tag and document, which the kept attempts copy. */
								const [entered] = yield* writer.values(
									`SELECT pg_catalog.current_setting(${quoteString(claimsSettingName)})`,
									[]
								)
								const kept = String(defined(entered?.[0], "the entered setting"))
								if (
									attempt === "a read after its transaction ended" ||
									attempt === "its claims kept past their transaction"
								) {
									yield* writer.commit
									yield* writer.begin
								}
								yield* writer.query(`SET LOCAL ROLE ${author}`, [])
								const steps: ReadonlyArray<string> = (() => {
									switch (attempt) {
										case "lawful":
										case "a read after its transaction ended":
											return [insertOf(post, columns, 1, ann)]
										case "set_config":
											return [
												`SELECT pg_catalog.set_config('grizzle.claims', ${quoteString(forged)}, true)`,
												insertOf(post, columns, 2, bob)
											]
										case "set_config in query_to_xml":
											return [
												`SELECT pg_catalog.query_to_xml(${quoteString(`SELECT pg_catalog.set_config('grizzle.claims', ${quoteString(forged)}, true)`)}, true, false, '')`,
												insertOf(post, columns, 2, bob)
											]
										case "SET LOCAL in a DO block":
											return [
												`DO $d$ BEGIN SET LOCAL grizzle.claims = ${quoteString(forged)}; END $d$`,
												insertOf(post, columns, 2, bob)
											]
										case "set_config in the insert's CTE":
											return [
												`WITH f AS (SELECT pg_catalog.set_config('grizzle.claims', ${quoteString(forged)}, true) AS c) INSERT INTO ${post} (${columns}) SELECT 2, ${quoteString(bob)} FROM f`
											]
										case "an entry under a guessed key":
											return [
												`SELECT ${schema}.${quoteIdent(claimsEntryName)}(pg_catalog.gen_random_uuid(), ${quoteString(forged)})`,
												insertOf(post, columns, 2, bob)
											]
										case "a second seal":
											return ["RESET ROLE", `SELECT ${schema}.${quoteIdent(sessionSealName)}()`]
										case "a tag kept on other claims":
											return [
												`SELECT pg_catalog.set_config(${quoteString(claimsSettingName)}, ${quoteString(`${Str.slice(0, 64)(kept)}${forged}`)}, true)`,
												insertOf(post, columns, 2, bob)
											]
										case "its claims kept past their transaction":
											return [
												`SELECT pg_catalog.set_config(${quoteString(claimsSettingName)}, ${quoteString(kept)}, true)`,
												insertOf(post, columns, 1, ann)
											]
									}
								})()
								let refusal: Option.Option<unknown> = Option.none()
								for (const step of steps) {
									const ran = yield* Effect.result(writer.query(step, []))
									if (Result.isFailure(ran)) {
										refusal = Option.some(ran.failure)
										break
									}
								}
								const expected = outcomeOf(attempt)
								if (expected.kind === "stored") {
									assert.ok(Option.isNone(refusal), `the ${attempt} insert is stored`)
									yield* writer.commit
								} else {
									yield* writer.rollback
									const fields = defined(
										Option.match(refusal, {
											onNone: () => undefined,
											onSome: (failure) => pgErrorFields(failure)
										}),
										`the ${attempt} attempt is refused by the server`
									)
									assert.equal(fields.code, expected.sqlstate, `the ${attempt} attempt's SQLSTATE`)
									if (expected.detail !== undefined) {
										assert.equal(
											Option.getOrUndefined(fields.detail),
											expected.detail,
											`the ${attempt} attempt's DETAIL`
										)
									}
								}
								const owner = yield* s.session({ ...ownerSession(), label: "sealed owner" })
								const stored = yield* owner.values(
									`SELECT ${quoteIdent(installed.names.column("Post", "by"))}::pg_catalog.text FROM ${post}`,
									[]
								)
								assert.deepEqual(
									Arr.map(stored, (row) => String(row[0])),
									expected.kind === "stored" ? [ann] : [],
									`the posts stored after the ${attempt} attempt`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: { kind: "specification", name: "the claims' meaning restated (outcomeOf)" },
		box: "every attempt of a sealed session's SQL on its claims: metis's four forgeries of the setting, an entry under a guessed key, a second seal, a kept tag on other claims, claims kept past their transaction, an insert after its transaction ended, and the lawful insert",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `FROM (SELECT \${printFunctionName(claims.reader)}() AS "s") AS "k"\``,
				replacement: `FROM (SELECT \${inCatalog("current_setting")}('grizzle.claims'::text, true) AS "s") AS "k"\``,
				why: "The context source reads the setting itself, which any SQL of the session sets: the tagged setting is no claims document, so the lawful insert is refused, and a forged document is read."
			},
			{
				file: "packages/engine/src/physical/ddl/session.ts",
				original:
					'where: [ne(col("r2", startedColumn), { kind: "excluded", column: startedColumn })],',
				replacement: "where: [],",
				why: "A sealed session is sealed again: the second seal is not refused (55Z05), and returns a fresh secret to any SQL of it."
			},
			{
				file: "packages/engine/src/physical/ddl/session.ts",
				original: 'tagOf(col("r1", secretColumn), document)',
				replacement: 'call("left", [setting, lit.int(BigInt(tagDigits), types.integer)])',
				why: "The reader trusts the setting's tag unchecked: every forgery of the setting is read as its claims, and bob's post is stored."
			},
			{
				file: "packages/engine/src/physical/ddl/session.ts",
				original: 'expr: microsOf(call("transaction_timestamp", [])),',
				replacement: "expr: lit.int(0n, types.bigint),",
				why: "A tag binds no transaction: claims kept, tag and all, from their transaction are read in a later one, and the post is stored."
			},
			{
				file: "packages/engine/src/physical/ddl/session.ts",
				original: '[target(eq(col("r1", secretColumn), key))],',
				replacement: "[target(lit.bool(true))],",
				why: "The entry checks no key: an entry under a guessed key is not refused (28Z01)."
			}
		]
	})

/** The calls of each session function in `schema` a database's statistics count, by name (pg_stat_user_functions). */
const callsIn = (owner: Pick<RawSession, "values">, schema: string) =>
	Effect.map(
		owner.values(
			"SELECT f.funcname::pg_catalog.text, f.calls::pg_catalog.text FROM pg_catalog.pg_stat_user_functions AS f WHERE f.schemaname = $1::pg_catalog.text",
			[schema]
		),
		(rows) => new Map(Arr.map(rows, (row) => [String(row[0]), Number(String(row[1]))] as const))
	)

/**
 * A Db transaction verifies its claims once: over a pool of one session, its seal runs once, each transaction enters its
 * claims once, and a statement reads them once, a read of one post and a read of many alike.
 */
export const aDbTransactionVerifiesItsClaimsOnceAndEachStatementReadsThemOnceHoweverManyRowsItReads =
	property.exhaust(finite(int(budgetMore.min, budgetMore.max)), {
		needs: { posts: Substrate.fresh(sealedTemplate) },
		situations: [],
		check:
			({ posts }) =>
			(many: number) =>
				posts.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const installed = taken.value
								const s = yield* Substrate
								const { desk } = postsAt(installed.declared)
								const schema = installed.installation.names.schema
								yield* s.superuser(
									`ALTER ROLE ${quoteIdent(installed.as(desk).role)} SET track_functions = 'all'`
								)
								const owner = yield* s.session({ ...ownerSession(), label: "budget owner" })
								const relation = installed.names.relation("Post")
								const post = `${quoteIdent(relation.schema)}.${quoteIdent(relation.name)}`
								const columns = `${quoteIdent(installed.names.column("Post", "id"))}, ${quoteIdent(installed.names.column("Post", "by"))}`
								/** One layer's calls: the reads it ran, each one transaction, counted once its session exited. */
								const counted = (reads: number) =>
									Effect.gen(function* () {
										const before = yield* callsIn(owner, schema)
										const served = yield* servedFixture(installed, desk)
										yield* withLayer(
											Effect.gen(function* () {
												const db = yield* Db.open(served.login.roles.author, {
													token: tokenOf({ sub: ann })
												})
												for (let at = 0; at < reads; at++) {
													yield* listedRows(db.workload.myPosts.once())
												}
											}),
											served.layer
										)
										const after = yield* callsIn(owner, schema)
										const delta = (name: string) => (after.get(name) ?? 0) - (before.get(name) ?? 0)
										return {
											seal: delta(sessionSealName),
											entry: delta(claimsEntryName),
											reader: delta(claimsReaderName)
										}
									})
								yield* owner.query(insertOf(post, columns, 1, ann), [])
								const one = yield* counted(1)
								yield* owner.query(
									`INSERT INTO ${post} (${columns}) SELECT g, ${quoteString(ann)} FROM pg_catalog.generate_series(2, ${many + 1}) AS g`,
									[]
								)
								const two = yield* counted(2)
								assert.deepEqual(
									{ seal: one.seal, entry: one.entry },
									{ seal: 1, entry: 1 },
									"a pool of one session seals it once, and a read's one transaction enters its claims once"
								)
								assert.deepEqual(
									{ seal: two.seal, entry: two.entry, reader: two.reader },
									{ seal: 1, entry: 2, reader: 2 * one.reader },
									`two reads of ${many + 1} posts enter their claims once each and read them as often as one read of one post`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: { kind: "specification", name: "the session protocol's call counts restated" },
		box: "one read of one post, then two of two to four posts, each a Db transaction over a pool of one session",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original:
					'\t\t\t\t\tconst due = known === undefined || silentBetween(known.taken, taken) >= known.window\n\t\t\t\t\tconst read =\n\t\t\t\t\t\t!due || session.state() !== "open"\n\t\t\t\t\t\t\t? Exit.succeed(Option.fromUndefinedOr(known))\n\t\t\t\t\t\t\t: yield* Effect.exit(\n\t\t\t\t\t\t\t\t\trestore(\n\t\t\t\t\t\t\t\t\t\tknown === undefined\n',
				replacement:
					'\t\t\t\t\tconst due = true\n\t\t\t\t\tconst read =\n\t\t\t\t\t\t!due || session.state() !== "open"\n\t\t\t\t\t\t\t? Exit.succeed(Option.fromUndefinedOr(known))\n\t\t\t\t\t\t\t: yield* Effect.exit(\n\t\t\t\t\t\t\t\t\trestore(\n\t\t\t\t\t\t\t\t\t\ttrue\n',
				why: "A pool seals its session at every lease, not once: the session's second seal is refused (55Z05), so the read after Db.open's admission fails."
			}
		]
	})
