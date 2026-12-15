/**
 * The lowering's QTI goldens on PostgreSQL 19, through compiler/lower/test/pg19-qti.sh: each case's generated DDL
 * installs whole on a fresh database of a cluster member, each read's statement, prepared exactly as the generated
 * module states it, answers its expected rows under a generic plan that reads by the planned index, and the media
 * write is accepted, replayed, and refused whole with exactly its keys in DETAIL (a key conflict's key; an orphan's
 * whole child key), and a write-once group's founded key refuses every transaction but its founder's. The script runs
 * as itself, from the checkout the property is given, with the member's socket, port and bootstrap superuser; it
 * creates and drops its own databases and roles.
 *
 * Oracle: the specification the script states, against PostgreSQL's own answers.
 *
 * Features: the script's run.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/**
 * The CPU a worker may spend building the template: an empty database, which gives the case a cluster member.
 *
 * @limitKind provisional
 * @owner the lowering's PostgreSQL test (test/pg/lower)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "pg19-qti",
	content: "an empty database, for its member",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

/** Every golden case the script reads, each its DDL and its statements. */
const goldenCases: ReadonlyArray<string> = [
	"pantry-packageof/pantry",
	"qti-modulepaths/timeback",
	"shop/shop",
	"lock-pair/shelves",
	"erase/learning",
	"qti-media/timeback",
	"qti-media-whole/timeback",
	"sums/sums",
	"founded/shelves",
	"scan/shop",
	"partial-key/shop",
	"gapless/docs",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	"dense-sequence/ledger",
	"hierarchy/standards",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"dense-sequence/ledger",
	"hierarchy/standards",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"dense-sequence/ledger",
	"hierarchy/standards",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"den-due/jobs",
	"counts/pulls",
	"greatest/shop",
	"mutable-cycle/shop",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	"load-sets/sets"
=======
	"load-sets/sets",
	"pull-tally/checks",
	"lamb-laws/lamb"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"load-sets/sets",
	"pull-tally/checks",
	"lamb-laws/lamb"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"load-sets/sets",
	"pull-tally/checks",
	"lamb-laws/lamb"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
]

/** A line each case reports once its checks held: a run that skipped a case never prints it. */
const finalLines: ReadonlyArray<string> = [
	"pg19-qti: author_app_author_packageOf (no such package) answers its rows",
	"pg19-qti: timeback's pattern CHECK refuses an extension outside it",
	"pg19-qti: shop's read role cannot insert directly",
	"pg19-qti: eraseLearners(bob) leaves no row of bob in any table, alice's and the course's whole, and erases again as nothing",
	"pg19-qti: learning's read role cannot delete directly",
	"pg19-qti: two same-shape writes are two functions, each writing its own rows",
	"pg19-qti: an orphan ModulePath is refused whole under TimebackStored_in_ModulePath_112",
	"within its budgets, scanning no table",
	"pg19-qti: a refusal's DETAIL keys read back exactly as PostgreSQL reads them",
	"pg19-qti: sums' addPeople writes every arm, people reads each cell back, longExtra and invalidPeople select by arm and tag",
	"pg19-qti: invalidNotes reads Validity's invalid arm as rows: one row a person in the arm, none outside it",
	"pg19-qti: addGrants writes an Allowance holding an ExtendedTime in its arm, grants reads it back, the inner tag read through the arm",
	"pg19-qti: every cell that is not exactly one arm is refused by its sum's domain",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	"pg19-qti: a founded shelf holds its founding transaction's rows alone; a racing writer waits, then is refused or founds",
=======
	"pg19-qti: a founded shelf holds its founding transaction's rows alone; an exact replay founds nothing and is accepted, a replay beside a new shelf founds it alone; a racing writer waits, then is refused or founds",
	"pg19-qti: a founding Product write probes no law over its fresh sku; the Review write keeps reviewerNotAnon's probe, refusing anon; an exact replay and a replay beside a new sku are accepted, another payload refused 23505",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"pg19-qti: a founded shelf holds its founding transaction's rows alone; an exact replay founds nothing and is accepted, a replay beside a new shelf founds it alone; a racing writer waits, then is refused or founds",
	"pg19-qti: a founding Product write probes no law over its fresh sku; the Review write keeps reviewerNotAnon's probe, refusing anon; an exact replay and a replay beside a new sku are accepted, another payload refused 23505",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"pg19-qti: a founded shelf holds its founding transaction's rows alone; an exact replay founds nothing and is accepted, a replay beside a new shelf founds it alone; a racing writer waits, then is refused or founds",
	"pg19-qti: a founding Product write probes no law over its fresh sku; the Review write keeps reviewerNotAnon's probe, refusing anon; an exact replay and a replay beside a new sku are accepted, another payload refused 23505",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"pg19-qti: products' declared scan reads Product's 40000 rows once, by its advised sequential scan, no node disabled",
	"pg19-qti: featuredName is a partial unique index: a second featured Tea is refused under its name, unfeatured Teas are stored",
	"pg19-qti: every owned statement parses with no parameter type, each $n one its text reads",
	"pg19-qti: gapless versions: a family in one call, an append onto its predecessor and 64 versions at once are accepted",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	"pg19-qti: den's Due seeks Requeue, Claim, Result, Root and Resumption by their keys, scanning no table and sorting nothing whole",
	"pg19-qti: stated-equals-stored counts: a close at its pull's count and a subject with its stated runs are accepted",
	"pg19-qti: nextVersion adds one version above the greatest, read through a bound ordered take",
	"pg19-qti: locking probes over a mutable parent: a review and its product's delete serialize on the product's row in either order",
	"pg19-qti: a close and a racing page serialize on the pull's row in either order, the later refused 23514 doneHeld",
	"pg19-qti: a cycle of inclusions between insert-only relations is judged at commit"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"pg19-qti: caller-written dense sequences: numbers in one call out of order, an append onto the greatest and 64 at once are accepted",
	"pg19-qti: a hierarchy: a tree in one call out of order, an append onto a stored leaf and 64 children at once are accepted with their counts",
	"pg19-qti: den's Due walks each stored Ready relation for its limit's rows, two key probes a row, scanning no table and sorting nothing whole",
	"pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek",
	"pg19-qti: stated-equals-stored counts: a close at its pull's count and a subject with its stated runs are accepted",
	"pg19-qti: nextVersion adds one version above the greatest, read through a bound ordered take",
	"pg19-qti: locking probes over a mutable parent: a review and its product's delete serialize on the product's row in either order",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
	"pg19-qti: the row lock's grant is UPDATE (sku) alone on each locked parent; no write function sets sku, the login cannot become the writer, and neither it nor its read role may UPDATE Product or Stock (42501)",
=======
	"pg19-qti: the writer holds no UPDATE for a row lock (none on Stock, Product's name alone for renameProducts); the judges lock",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"pg19-qti: the writer holds no UPDATE for a row lock (none on Stock, Product's name alone for renameProducts); the judges lock",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"pg19-qti: a close and a racing page serialize on the pull's row in either order, the later refused 23514 doneHeld",
	"pg19-qti: a cycle of inclusions between insert-only relations is judged at commit",
	"pg19-qti: closePull's probe of TestTally through its aggregate arm admits its count and refuses another, seeking Pull and PullTest by their keys, k PullTest searches for k closings whatever the table holds",
	"pg19-qti: Ended_part_never_saved admits a save before its part's end and refuses one after it, its judge seeking PartEnd by its key"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
]

/** pg19-qti.sh passes on a member of the test cluster: every golden it reads holds on PostgreSQL 19. */
export const theLoweringsQtiGoldensHoldOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["run"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const dir = yield* checkout
						const fs = yield* FileSystem.FileSystem
						yield* Effect.forEach(
							Arr.appendAll(
								[
									`${dir}/compiler/lower/test/pg19-qti.sh`,
									`${dir}/compiler/lower/test/detail-keys.ts`
								],
								Arr.flatMap(goldenCases, (c) => [
									`${dir}/compiler/lower/test/golden/${c}.ddl.sql`,
									`${dir}/compiler/lower/test/golden/${c}.statements.sql`
								])
							),
							(f) => Effect.orDie(fs.readFileString(f)),
							{ discard: true }
						)
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const handle = yield* Effect.orDie(
							spawner.spawn(
								ChildProcess.make("bash", [`${dir}/compiler/lower/test/pg19-qti.sh`], {
									cwd: dir,
									env: {
										PGHOST: clone.member.socket,
										PGPORT: String(clone.member.port),
										PGUSER: bootstrapSuperuser(),
										PGDATABASE: "postgres",
										BASH_ENV: "/dev/null"
									},
									extendEnv: true
								})
							)
						)
						const [stdout, stderr, status] = yield* Effect.orDie(
							Effect.all(
								[
									handle.stdout.pipe(Stream.decodeText, Stream.mkString),
									handle.stderr.pipe(Stream.decodeText, Stream.mkString),
									handle.exitCode
								],
								{ concurrency: "unbounded" }
							)
						)
						assert.equal(
							Number(status),
							0,
							`pg19-qti.sh ended ${String(status)}:\n${stderr}\n${stdout}`
						)
						for (const done of finalLines) {
							assert.ok(
								Str.includes(done)(stdout),
								`pg19-qti.sh never reported: ${done}\n${stdout}`
							)
						}
					})
				),
		oracle: { kind: "specification", name: "compiler/lower/test/pg19-qti.sh's expectations" },
		box: "the lowering's QTI goldens (pantry, qti-modulepaths, shop, lock-pair, qti-media, founded) installed and called on one member",
		kept: [],
		kills: [
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				file: "compiler/lower/test/golden/den-due/jobs.statements.sql",
				original: 'INDEX_SCAN(g__0@q__3 "Jobs"."SweepsReadyAgain__kind__due__idx")',
				replacement: 'INDEX_SCAN(g__0@q__3 "Jobs"."SweepsReadyAgain__pkey")',
				why: "Due's ReadyAgain arm is walked by an index that does not serve its (kind, due) order: it reads every ready row and sorts them whole, past its limit plus one due's ties."
			},
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				file: "compiler/lower/test/golden/qti-media/timeback.ddl.sql",
				original:
					"RAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112''",
				replacement:
					"RAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''TimebackStored_in_ModulePath_112''",
				why: "An orphan is refused under another SQLSTATE than a foreign key's, so a caller reads it as a key conflict."
			},
			{
				file: "compiler/lower/test/golden/founded/shelves.ddl.sql",
				original: "g__1.__xact <> pg_catalog.pg_current_xact_id()",
				replacement: "g__1.__xact = pg_catalog.pg_current_xact_id()",
				why: "A founding check that refuses its own founder refuses every write to a write-once group."
			},
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				file: "compiler/lower/test/golden/founded/shelves.ddl.sql",
				original: '(SELECT DISTINCT g__0."shelf" AS "shelf" FROM unnest(p__3) AS g__0("shelf")) AS g__2',
				replacement: '(SELECT DISTINCT g__0."shelf" AS "shelf" FROM unnest(p__1) AS g__0("shelf")) AS g__2',
				why: "A founding check over the keys a call was sent, not the rows it added, refuses an exact replay that adds nothing (23503), so a commit-unknown retry of a committed call fails."
			},
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				file: "compiler/lower/test/golden/mutable-cycle/shop.ddl.sql",
				original: '"Shop"."Review" AS g__8 WHERE g__8."sku" = g__5."sku"',
				replacement: '"Shop"."Review" AS g__8 WHERE g__8."sku" <> g__5."sku"',
				why: "A product's delete whose leavers' probe misses the reviews at the values it removes commits under a review that waited on it, leaving the review an orphan."
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			},
			{
				file: "compiler/lower/test/golden/mutable-cycle/shop.ddl.sql",
				original: 'FOR KEY SHARE OF g__1) SELECT g__5."author" AS "author",',
				replacement: ') SELECT g__5."author" AS "author",',
				why: "The review's probe is the one lock holding reviewOfProduct (no advisory lock beside it): without its row lock a review of a product being deleted neither waits nor is refused, and commits an orphan."
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		]
	}
)
