import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, isSortedBy, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database } from "@bjornpagen/testing/resources"
/**
 * A clock stamp carried across the crossing (AGENTS.md, "Format crossings carry the data"; Migrate.Crossing's head
 * seeds): QTI's v1 installation at C4 holds DocumentChange rows, key (identifier, kind, at), `at` v1's instant in
 * microseconds, and next-history declares every v1 column of it with `at` a clock stamp on DocumentChange's own clock at
 * (identifier, kind). The crossing copies each `at` as it is and seeds the clock's head at each key with the key's
 * greatest carried stamp, which 02-verify holds both ways; Next's first write of a key after it must stamp strictly
 * after every carried stamp of the key: greatest(the call's time, head + 1) (Check.Schema.Stamp).
 *
 * The case seeds two kinds of documents, three changes each: four stamped an hour before the seed's transaction (so a
 * later write takes its own transaction's time) and four stamped thirty days after it (so it must take head + 1, its
 * own time being earlier). Then v1 is crossed by in-process `runCliWith` (`grizzle migrate cross`, `grizzle migrate`), and
 * each document is written once by next-history's update program as its principal's read role, as the runtime calls it
 * (ROW-ABI: one array parameter of the heading's composite row type).
 *
 * Oracle: the specification, Check.Schema.Stamp's header (a stamp is greatest(the call's time in microseconds, the
 * key's head + 1)) and Migrate.Crossing's HeadSeed (each key's head the greatest carried stamp), against v1's rows read
 * by this test's own queries.
 */
import { Array as Arr, Config, Effect, FileSystem, String as Str } from "effect"
import {
	codeOf,
	dropOwnedRoles,
	holdClusterRoles,
	jsonFile,
	migrate,
	nextCodes,
	nextHeld,
	prefixOf,
	type QtiV1,
	sqlText,
	t1WorkspaceOf,
	timebackDir
} from "#test/pg/adopt/adopt.fixtures.ts"
import { empty } from "#test/pg/adopt/checks.fixtures.ts"
import {
	crossHistory,
	draftHistoryCrossing,
	historyRoot,
	historyStored,
	identifierOf,
	installQtiC4,
	seedChanges,
	v1Changes
} from "#test/pg/adopt/history.fixtures.ts"
import { begin, client, query, readRole, rows, writeFunction } from "#test/pg/cli/cli.fixtures.ts"

/** The changes each seeded document holds (seq 0, 1 and 2); the write after the crossing appends seq 3. */
const changesPerDocument = 3

/** The documents stamped in the past (1 to 4) and in the future (5 to 8). */
const pastDocuments = 4
const futureDocuments = 4

/** The seed transaction's time in microseconds since the epoch, as Next's stamp reads the database clock. */
const seedNow = "(extract(epoch FROM pg_catalog.transaction_timestamp()) * 1000000)::int8"

/** An hour and thirty days, in microseconds: how far before and after the seed's time the documents are stamped. */
const hourMicros = 3_600_000_000
const thirtyDaysMicros = 30 * 24 * hourMicros

/** Each Next attribute the write program's caller states, and the value one appended change gives it (SQL literals). */
const appended = (seq: number, codes: (enumeration: string, handle: string) => string) =>
	new Map<string, string>([
		["kind", `${codes("DocumentRoot", "item")}::int2`],
		["createdAt", "1700000000000000"],
		["floor", "0"],
		["hasMetadata", "false"],
		["hasOwner", "false"],
		["hasTools", "false"],
		["metadataSeq", "0"],
		["ownerSeq", "0"],
		["seq", String(seq)],
		["source", `${codes("ChangeSource", "store")}::int2`],
		["standing", `${codes("Standing", "live")}::int2`],
		["toolsSeq", "0"],
		["updatedAt", "1700000000000000"],
		["version", "0"]
	])

/** A stamp carried by the crossing lands before each later write of its key: each write stamps past the key's head. */
export const aCarriedStampPrecedesEveryLaterWrite = property.exhaust(
	finite((s) =>
		s.draw(
			element(["QTI's DocumentChange at C4, stamped past and future, crossed and written"] as const)
		)
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* db
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						yield* holdClusterRoles(a.member, ["v1:qti", historyRoot])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "qti__"],
								roots: [historyRoot]
							})
						)
						const q: QtiV1 = {
							member: a.member,
							database: a.name,
							timeback: yield* timebackDir,
							t1Workspace: yield* t1WorkspaceOf(home),
							prefix: prefixOf(a.name),
							scratch: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-stamp-v1-" })
							),
							home
						}
						const v1 = yield* installQtiC4(q)
						yield* seedChanges(a.member, a.name, v1, {
							from: 0,
							to: pastDocuments,
							changes: changesPerDocument,
							at: `${seedNow} - ${String(hourMicros)} + seq`
						})
						yield* seedChanges(a.member, a.name, v1, {
							from: pastDocuments,
							to: pastDocuments + futureDocuments,
							changes: changesPerDocument,
							at: `${seedNow} + ${String(thirtyDaysMicros)} + seq`
						})
						const project = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-stamp-next-" })
						)
						const run = yield* crossHistory(checkoutRoot, project, a.member, a.name)
						yield* draftHistoryCrossing(run, q)
						yield* nextHeld(run, migrate)

						const carried = new Map(
							Arr.map(
								yield* rows(
									a.member,
									a.name,
									`SELECT identifier, max(at) FROM ${v1Changes} GROUP BY identifier`
								),
								(r) => {
									const [identifier, at = ""] = Str.split(r, "|")
									return [identifier, BigInt(at)] as const
								}
							)
						)
						assert.equal(
							carried.size,
							pastDocuments + futureDocuments,
							"v1 holds every seeded document"
						)
						const [head = assert.fail("next-history's clock has one head table")] = yield* rows(
							a.member,
							a.name,
							`SELECT format('%I.%I', n.nspname, c.relname) || '|' || (SELECT attname FROM pg_catalog.pg_attribute WHERE attrelid = c.oid AND attnum > 0 AND atttypid = 'int8'::regtype) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${historyRoot}' AND c.relkind = 'r' AND c.relname LIKE 'kh\\_%'`
						)
						const [headTable, headColumn = ""] = Str.split(head, "|")
						const heads = yield* rows(
							a.member,
							a.name,
							`SELECT identifier || '|' || "${headColumn}" FROM ${headTable} ORDER BY identifier`
						)
						assertThat(heads, isSortedBy(Str.Order))
						assertThat(
							heads,
							multisetOf(
								Arr.map(Array.from(carried), ([identifier, at]) => `${identifier}|${String(at)}`)
							),
							"the crossing seeds each key's head with its greatest carried stamp"
						)

						const codebook = nextCodes(
							yield* jsonFile(`${project}/migrations/${historyRoot}/1_init/snapshot.json`)
						)
						const values = appended(changesPerDocument, (e, h) => codeOf(codebook, e, h))
						const admin = yield* client(a.member, a.name)
						const write = yield* writeFunction(admin, historyRoot)
						const role = yield* readRole(admin, historyRoot)
						/**
						 * ROW-ABI: next-history's write function takes one parameter, an array of the heading's composite
						 * row type (`__grizzle__Changes.t__<digest>[]`), whose attributes match the Next input heading in order.
						 */
						const rowFields = yield* query(
							admin,
							`SELECT pg_catalog.format_type(et.oid, NULL) || '|' || a.attname || '|' || pg_catalog.format_type(a.atttypid, a.atttypmod)
							   FROM pg_catalog.pg_proc p
							   JOIN pg_catalog.pg_type at ON at.oid = p.proargtypes[0]
							   JOIN pg_catalog.pg_type et ON et.oid = at.typelem
							   JOIN pg_catalog.pg_attribute a ON a.attrelid = et.typrelid
							  WHERE p.oid = '${write}'::regproc
							    AND p.pronargs = 1
							    AND a.attnum > 0
							    AND NOT a.attisdropped
							  ORDER BY a.attnum`
						)
						assert.equal(
							rowFields.length,
							values.size + 1,
							`ROW-ABI write function ${write} exposes ${String(values.size + 1)} input row fields`
						)
						const parsedFields = Arr.map(rowFields, (row) => {
							const [rowType, name = "", fieldType = ""] = Str.split(row, "|")
							return { rowType, name, fieldType }
						})
						const rowType = defined(parsedFields[0]?.rowType, `${write} ROW-ABI composite row type`)
						for (let i = 1; i <= pastDocuments + futureDocuments; i++) {
							const identifier = identifierOf(i)
							const cells = Arr.map(parsedFields, ({ name, fieldType }) => {
								const value =
									name === "identifier" ? sqlText(identifier) : defined(values.get(name), name)
								return `CAST(${value} AS ${fieldType})`
							})
							const rowArray = `ARRAY[ROW(${Arr.join(cells, ", ")})::${rowType}]::${rowType}[]`
							const c = yield* client(a.member, a.name)
							yield* begin(c, role)
							const [now = ""] = yield* query(c, `SELECT ${seedNow}`)
							yield* query(c, `SELECT ${write}(${rowArray})`)
							yield* query(c, "COMMIT")
							const [stamped = assert.fail(`${identifier}'s write stored no change`)] =
								yield* query(
									admin,
									`SELECT at FROM "${historyStored}"."DocumentChange" WHERE identifier = ${sqlText(identifier)} AND seq = ${String(changesPerDocument)}`
								)
							const at = BigInt(stamped)
							const last = defined(carried.get(identifier), identifier)
							assert.ok(
								at > last,
								`${identifier}: the write's stamp ${String(at)} is past every carried one, ${String(last)}`
							)
							assert.equal(
								at,
								i > pastDocuments ? last + 1n : BigInt(now),
								i > pastDocuments
									? `${identifier}, stamped in the future: the write takes head + 1`
									: `${identifier}, stamped an hour ago: the write takes its own transaction's time`
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Schema.Stamp's header (greatest(the call's time, head + 1)) and Migrate.Crossing's HeadSeed (each key's head its greatest carried stamp)"
		},
		box: `QTI's v1 installation at C4 on a fresh PostgreSQL 19 database, its DocumentChange holding ${String(pastDocuments)} documents stamped an hour before the seed and ${String(futureDocuments)} thirty days after it, ${String(changesPerDocument)} changes each, crossed into next-history`,
		kept: [],
		kills: []
	}
)
