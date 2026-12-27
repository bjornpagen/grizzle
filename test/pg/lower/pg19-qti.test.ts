/**
 * The lowering's QTI goldens on PostgreSQL 19, through compiler/test/lower/pg19-qti.sh: each case's generated DDL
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
	"dense-sequence/ledger",
	"hierarchy/standards",
	"den-due/jobs",
	"counts/pulls",
	"greatest/shop",
	"mutable-cycle/shop",
	"load-sets/sets",
	"pull-tally/checks",
	"lamb-laws/lamb",
	"empty-enum/shop",
	"range-of/shop",
	"claim-in/roles",
	"owned-setwise/owned"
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
	"pg19-qti: an uninhabited enumeration's relation is proved empty: its writes are refused, its reads answer nothing, its write probes no check",
	"pg19-qti: rangeOf writes [lo, hi) where lo is proved below hi, never an empty range: windows of the signs whose end passes their start, a span of every sign",
	"pg19-qti: a range column refuses an empty or unbounded range (every range is bounded), and its lower and upper bounds are computed columns of it",
	"pg19-qti: addGrants writes an Allowance holding an ExtendedTime in its arm, grants reads it back, the inner tag read through the arm",
	"pg19-qti: every cell that is not exactly one arm is refused by its sum's domain",
	"pg19-qti: a founded shelf holds its founding transaction's rows alone; an exact replay founds nothing and is accepted, a replay beside a new shelf founds it alone; a racing writer waits, then is refused or founds",
	"pg19-qti: a founding Product write probes no law over its fresh sku; the Review write keeps reviewerNotAnon's probe, refusing anon; an exact replay and a replay beside a new sku are accepted, another payload refused 23505",
	"pg19-qti: products' declared scan reads Product's 40000 rows once, by its advised sequential scan, no node disabled",
	"pg19-qti: featuredName is a partial unique index: a second featured Tea is refused under its name, unfeatured Teas are stored",
	"pg19-qti: every owned statement parses with no parameter type, each $n one its text reads",
	"pg19-qti: noteThenFirstVisible runs its inclusion-eliminated read-back over LiveOwner as its principal's writer role",
	"pg19-qti: gapless versions: a family in one call, an append onto its predecessor and 64 versions at once are accepted",
	"pg19-qti: caller-written dense sequences: numbers in one call out of order, an append onto the greatest and 64 at once are accepted",
	"pg19-qti: a hierarchy: a tree in one call out of order, an append onto a stored leaf and 64 children at once are accepted with their counts",
	"pg19-qti: den's Due walks each stored Ready relation for its limit's rows, two key probes a row, scanning no table and sorting nothing whole",
	"pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek",
	"pg19-qti: den's pause deletes every ready row of the paused root kind by Ready's (kind, due) index and its resume refills exactly the definition, Due walking within its bound while paused",
	"pg19-qti: stated-equals-stored counts: a close at its pull's count and a subject with its stated runs are accepted",
	"pg19-qti: nextVersion adds one version above the greatest, read through a bound ordered take",
	"pg19-qti: locking probes over a mutable parent: a review and its product's delete serialize on the product's row in either order",
	"pg19-qti: the writer holds no UPDATE for a row lock (none on Stock, Product's name alone for renameProducts); the judges lock",
	"pg19-qti: a close and a racing page serialize on the pull's row in either order, the later refused 23514 doneHeld",
	"pg19-qti: a cycle of inclusions between insert-only relations is judged at commit",
	"pg19-qti: closePull's probe of TestTally through its aggregate arm admits its count and refuses another, seeking Pull and PullTest by their keys, k PullTest searches for k closings whatever the table holds",
	"pg19-qti: Ended_part_never_saved admits a save before its part's end and refuses one after it, its judge seeking PartEnd by its key",
	"pg19-qti: claim-in: a caller holding editor or admin reads myRole's row and staffNotes' rows",
	"pg19-qti: claim-in: a caller holding viewer reads no row of either",
	"pg19-qti: claim-in: StaffRole's live code constraint refuses a code no live handle holds"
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
									`${dir}/compiler/test/lower/pg19-qti.sh`,
									`${dir}/compiler/test/lower/detail-keys.ts`
								],
								Arr.flatMap(goldenCases, (c) => [
									`${dir}/compiler/test/lower/golden/${c}.ddl.sql`,
									`${dir}/compiler/test/lower/golden/${c}.statements.sql`
								])
							),
							(f) => Effect.orDie(fs.readFileString(f)),
							{ discard: true }
						)
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const handle = yield* Effect.orDie(
							spawner.spawn(
								ChildProcess.make("bash", [`${dir}/compiler/test/lower/pg19-qti.sh`], {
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
		oracle: { kind: "specification", name: "compiler/test/lower/pg19-qti.sh's expectations" },
		box: "the lowering's QTI goldens (pantry, qti-modulepaths, shop, lock-pair, qti-media, founded) installed and called on one member",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/den-due/jobs.statements.sql",
				original: 'INDEX_SCAN(g__0@q__1 "Jobs"."SweepsReadyAgain__kind__due__idx")',
				replacement: 'INDEX_SCAN(g__0@q__1 "Jobs"."SweepsReadyAgain__pkey")',
				why: "Due's ReadyAgain arm is walked by an index that does not serve its (kind, due) order: it reads every ready row and sorts them whole, past its limit plus one due's ties."
			},
			{
				file: "compiler/test/lower/golden/qti-media/timeback.ddl.sql",
				original:
					"RAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112''",
				replacement:
					"RAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''TimebackStored_in_ModulePath_112''",
				why: "An orphan is refused under another SQLSTATE than a foreign key's, so a caller reads it as a key conflict."
			},
			{
				file: "compiler/test/lower/golden/founded/shelves.ddl.sql",
				original: "g__1.__xact <> pg_catalog.pg_current_xact_id()",
				replacement: "g__1.__xact = pg_catalog.pg_current_xact_id()",
				why: "A founding check that refuses its own founder refuses every write to a write-once group."
			},
			{
				file: "compiler/test/lower/golden/founded/shelves.ddl.sql",
				original:
					'(SELECT DISTINCT g__0."shelf" AS "shelf" FROM unnest(p__2) AS g__0("shelf")) AS g__2',
				replacement:
					'(SELECT DISTINCT g__0."shelf" AS "shelf" FROM unnest(p__1) AS g__0("shelf", "sku")) AS g__2',
				why: "A founding check over the keys a call was sent, not the rows it added, refuses an exact replay that adds nothing (23503), so a commit-unknown retry of a committed call fails."
			},
			{
				file: "compiler/test/lower/golden/mutable-cycle/shop.ddl.sql",
				original: '"Shop"."Review" AS g__8 WHERE g__8."sku" = g__5."sku"',
				replacement: '"Shop"."Review" AS g__8 WHERE g__8."sku" <> g__5."sku"',
				why: "A product's delete whose leavers' probe misses the reviews at the values it removes commits under a review that waited on it, leaving the review an orphan."
			},
			{
				file: "compiler/test/lower/golden/mutable-cycle/shop.ddl.sql",
				original: `FOR KEY SHARE OF g__1) SELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__5."author" AS "author",`,
				replacement: `) SELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__5."author" AS "author",`,
				why: "The review's probe is the one lock holding reviewOfProduct (no advisory lock beside it): without its row lock a review of a product being deleted neither waits nor is refused, and commits an orphan."
			},
			{
				file: "compiler/test/lower/golden/den-due/jobs.ddl.sql",
				original:
					'g__5."next" = g__3."attempt" AND g__5."root" = g__3."root" AND g__5."task" = g__3."task" AND g__6."root" = g__3."root"',
				replacement:
					'g__5."root" = g__3."attempt" AND g__5."task" = g__3."root" AND g__5."next" = g__3."task" AND g__6."root" = g__3."attempt"',
				why: "Zipping declared primary-key order (root, task, attempt) against sorted heading order (attempt, root, task) in SweepsReadyAgain's DeleteRemoved kernel compares mismatched columns, so an idempotent SweepsAddRequeues replay deletes live rows from SweepsReadyAgain."
			}
		]
	}
)
