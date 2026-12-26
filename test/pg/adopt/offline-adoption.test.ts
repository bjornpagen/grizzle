import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
/**
 * The crossing of QTI's v1 installation into Next (AGENTS.md, "Format crossings carry the data";
 * Grizzle.Migrate.Crossing, `grizzle migrate cross`), on a fresh PostgreSQL 19 database of its own, one case per declared
 * source: T1 (grizzle 2248ec04, QTI's folders 1_init and 2_f, where production stands) and C4 (grizzle 644629db, the
 * renamed layout 3_crossing + 4_v1, where QTI-service moves production before Next).
 *
 * The v1 side is frozen and read, never edited: the engine is the pin's own checkout, built from this repository's
 * history into the pin cache, run through its own deployment entry points; the installation is QTI's committed timeback
 * package (qti-pie 1e9f4c6a, archive/T1-1212), read from the archived copy GRIZZLE_QTI_V1_ARCHIVE names, every byte
 * held against test/pg/adopt/timeback.sha256 before anything runs; C4's generated folders come from the bundle
 * GRIZZLE_QTI_C4_BUNDLE names (v1r-c4.tar, extracted), held against test/pg/adopt/c4.sha256.
 *
 * The phases, each observed before the next runs; the first that does not hold is the case's failure:
 * 1. the archived inputs are exact; 2. v1 installs them (and, for C4, migrates them to the renamed layout); 3. v1's six
 * media tables hold synthetic rows, written as their owner, and v1's drift is clean (the before observation); 4. Next
 * installs its QTI media project (test/fixtures/next-gate) fresh in the same database through its public command line
 * (`grizzle migrate new`, `generate`, `migrate`); 5. `grizzle migrate cross` drafts the crossing as the next folder; 6.
 * `grizzle migrate` applies it, after refusing it while v1's replaced reader login can still write a moved table by any
 * role it can act as, naming the REVOKE that ends its reach; 7. every Next media relation holds exactly v1's rows, as
 * multisets, both ways, read by this test's own queries (never the crossing's); 8. a replay changes nothing; 9. a
 * crossing of a v1 relation Next holds no relation for, holding a row, is refused in its transaction and leaves no row;
 * 10. a source of an undeclared format is refused by the engine (GZ1201); 11. v1's drift is unchanged (the after
 * observation).
 */
import {
	Array as Arr,
	Cause,
	Config,
	Effect,
	Exit,
	FileSystem,
	Option,
	Redacted,
	String as Str
} from "effect"
import * as Pg from "pg"
import {
	type Answered,
	bytea,
	c4,
	c4QtiLayout,
	c4QtiMigrations,
	c4QtiRun,
	dropOwnedRoles,
	failed,
	held,
	holdClusterRoles,
	inBracket,
	installerOf,
	linesText,
	makeInstaller,
	managedProjectAt,
	nextCli,
	type Observed,
	prefixOf,
	type QtiV1,
	type Ran,
	ranText,
	type Services,
	shaOfText,
	sqlText,
	t1Qti,
	t1WorkspaceOf,
	timebackDir,
	transact,
	unsummed
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles, rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/** A snapshot.json's format member, its value captured. */
const SNAPSHOT_FORMAT = regex('"format": "([^"]*)"', "u")

/** The installation's root, as test/fixtures/next-gate declares it. */
const root = "TimebackLists"

/** The logins next-gate's installation declares, each replacing v1's of the same name. */
const nextLogins = ["timeback_loader_app", "timeback_reader_app", "timeback_writer_app"] as const

/** The head v1's committed timeback migrations install at T1 (HEADS.md). */
const t1Head = "565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb"

/** Runs `sql` as the member's owner in one transaction: its error's text, or none. */
const asOwner = (member: PgMember, database: string, sql: string) =>
	transact(member, database, "owner", sql)

/** What every phase of a case reads: v1's QTI installation, and the checkout, Next's project, the source and v1's drift. */
interface Run extends QtiV1 {
	readonly checkout: string
	readonly project: string
	readonly source: Source
	readonly v1Drift: { value: string }
}

/** A declared source: its name, the schema v1 stores the media relations in, and the renames Next's layers need. */
interface Source {
	readonly name: "T1" | "C4"
	readonly media: string
	readonly renames: ReadonlyArray<string>
	/** Each Next login and the v1 login it replaces (`<v1 login>=<Next login>`). */
	readonly logins: (r: Run) => ReadonlyArray<string>
	/** The directory holding the v1 snapshot.json the crossing reads. */
	readonly snapshotDir: (r: Run) => string
	/** v1's own install of the layout, after T1's. */
	readonly layout: (r: Run) => Effect.Effect<Observed, never, Services>
	readonly drift: (r: Run) => Effect.Effect<Ran, never, Services>
}

const t1Source: Source = {
	name: "T1",
	media: "timeback_stored",
	renames: [],
	logins: (r) => Arr.map(nextLogins, (l) => `${r.prefix}__timeback_lists__${l}=l__${root}__${l}`),
	snapshotDir: (r) => `${r.timeback}/migrations/qti`,
	layout: () => Effect.succeed(held),
	drift: (r) => t1Qti(r, "drift")
}

const c4Source: Source = {
	name: "C4",
	media: "qti_history",
	renames: ["History=TimebackStored", "Lists=TimebackLists"],
	logins: () =>
		Arr.map(nextLogins, (l) => `qti__${Str.replace("timeback_", "")(l)}=l__${root}__${l}`),
	snapshotDir: (r) => `${c4QtiMigrations(r)}/qti`,
	layout: c4QtiLayout,
	drift: (r) => c4(c4QtiRun(r), "drift")
}

/** The synthetic rows: four addresses (two answered by a file, two absent), two files, two module paths. */
const urls: ReadonlyArray<string> = [
	"https://media.example/a.png",
	"https://media.example/b.json",
	"https://media.example/c",
	"https://media.example/d"
]
const fileA = shaOfText("file a")
const fileB = shaOfText("file b")
const urlDigest = (i: number): string => bytea(shaOfText(urls[i] ?? ""))

/** The seed, in the media schema `s` (v1's codes: MediaVerdict absent 0, file 1; MediaAbsentStatus dnsNotFound 0, http400 1). */
const seedSql = (s: string): string =>
	Arr.join(
		[
			...Arr.map(
				urls,
				(u, i) =>
					`INSERT INTO ${s}.media_address (url, verdict, url_digest) VALUES (convert_to('${u}', 'UTF8'), ${i < 2 ? "1" : "0"}, ${urlDigest(i)});`
			),
			`INSERT INTO ${s}.media_file (extension, media_digest) VALUES ('png', ${bytea(fileA)}), ('json', ${bytea(fileB)});`,
			`INSERT INTO ${s}.media_url (extension, media_digest, url_digest) VALUES ('png', ${bytea(fileA)}, ${urlDigest(0)}), ('json', ${bytea(fileB)}, ${urlDigest(1)});`,
			`INSERT INTO ${s}.media_absent (status, url_digest) VALUES (0, ${urlDigest(2)}), (1, ${urlDigest(3)});`,
			`INSERT INTO ${s}.media_content_name (content_name, url_digest) VALUES ('pkg/${Str.repeat(40)("a")}.png', ${urlDigest(0)}), ('pkg/${Str.repeat(40)("b")}.json', ${urlDigest(1)});`,
			`INSERT INTO ${s}.module_path (config_digest, module, path) VALUES (${bytea(fileB)}, 'alpha', 'modules/alpha.js'), (${bytea(fileB)}, 'beta', 'modules/beta.js');`
		],
		"\n"
	)

/**
 * Each media relation's rows as this test reads them on both sides, every cell as text (bytea as hex, a code as its
 * handle), sorted: v1's by its schema and codes, Next's by its own.
 */
const v1Images = (s: string): ReadonlyArray<readonly [string, string]> => [
	[
		"MediaAddress",
		`SELECT encode(url, 'hex') || '|' || encode(url_digest, 'hex') || '|' || (ARRAY['absent','file'])[verdict + 1] FROM ${s}.media_address`
	],
	["MediaFile", `SELECT extension || '|' || encode(media_digest, 'hex') FROM ${s}.media_file`],
	[
		"MediaUrl",
		`SELECT extension || '|' || encode(media_digest, 'hex') || '|' || encode(url_digest, 'hex') FROM ${s}.media_url`
	],
	[
		"MediaAbsent",
		`SELECT (ARRAY['dnsNotFound','http400','http404','http410','refusedOutside','s3NoSuchKey','unaddressable','unreachable'])[status + 1] || '|' || encode(url_digest, 'hex') FROM ${s}.media_absent`
	],
	[
		"MediaContentName",
		`SELECT content_name || '|' || encode(url_digest, 'hex') FROM ${s}.media_content_name`
	],
	[
		"ModulePath",
		`SELECT encode(config_digest, 'hex') || '|' || module || '|' || path FROM ${s}.module_path`
	]
]

const nextImages: ReadonlyArray<readonly [string, string]> = [
	[
		"MediaAddress",
		`SELECT encode("url", 'hex') || '|' || encode("urlDigest", 'hex') || '|' || (ARRAY['absent','file'])["verdict" + 1] FROM "TimebackStored"."MediaAddress"`
	],
	[
		"MediaFile",
		`SELECT "extension" || '|' || encode("mediaDigest", 'hex') FROM "TimebackStored"."MediaFile"`
	],
	[
		"MediaUrl",
		`SELECT "extension" || '|' || encode("mediaDigest", 'hex') || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaUrl"`
	],
	[
		"MediaAbsent",
		`SELECT (ARRAY['dnsNotFound','http400','http404','http410','refusedOutside','s3NoSuchKey','unaddressable','unreachable'])["status" + 1] || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaAbsent"`
	],
	[
		"MediaContentName",
		`SELECT "contentName" || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaContentName"`
	],
	[
		"ModulePath",
		`SELECT encode("configDigest", 'hex') || '|' || "module" || '|' || "path" FROM "TimebackStored"."ModulePath"`
	]
]

/** Each relation's image rows, sorted, as one comparable text per relation. */
const imagesOf = (r: Run, images: ReadonlyArray<readonly [string, string]>) =>
	Effect.forEach(images, ([name, sql]) =>
		Effect.map(
			rows(r.member, r.database, sql),
			(rs) => `${name}: ${Arr.join(Arr.sort(rs, Str.Order), ", ")}`
		)
	)

/**
 * The seeded v1 rows as this test reads them (v1Images), dumped once before any crossing and stored with the test: phases
 * 3, 7 and 12 hold the live rows to it, never to a re-read of v1.
 */
const frozenDump = `${repoRoot}test/pg/adopt/v1-media.frozen`

const frozen = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	return yield* fs.readFileString(frozenDump).pipe(Effect.orDie)
})

const imageText = (images: ReadonlyArray<string>): string => `${Arr.join(images, "\n")}\n`

/** Each relation's image rows as one text (imageText). */
const imagesTextOf = (r: Run, images: ReadonlyArray<readonly [string, string]>) =>
	Effect.map(imagesOf(r, images), imageText)

/** The case's Next installer (installerOf). */
const installer = (r: Run): string => installerOf(r.database)

/** Next's command line on the case's project, as the Next installer: its exit status and every line it printed. */
const next = (r: Run, argv: ReadonlyArray<string>) =>
	nextCli(r.checkout, r.project, r.member, r.database, installer(r), argv)

/** The REVOKE statements a refusal names, one per line. */
const revokesOf = (ran: Answered): ReadonlyArray<string> =>
	Arr.filter(
		Arr.flatMap(ran.lines, (l) => Str.split(l, "\n")),
		Str.startsWith("REVOKE ")
	)

/** v1's reader login, which Next's timeback_reader_app replaces (the source's `--replaces` pair for it). */
const readerLogin = (r: Run): string =>
	Option.match(
		Arr.findFirst(r.source.logins(r), Str.endsWith(`=l__${root}__timeback_reader_app`)),
		{
			onNone: () => assert.fail(`${r.source.name} declares no replaced reader login`),
			onSome: (pair) => Arr.headNonEmpty(Str.split(pair, "="))
		}
	)

/** How the crossing's access proof names a v1 login whose reach it refuses. */
const namedLogin = (login: string): string => `the v1 login ${login}, which `

/**
 * What `login` can write a moved table by, one line each: a write privilege of a role it can act as (inherited or by SET
 * ROLE, transitively) on one of v1's media tables, or EXECUTE, as one, on a VOLATILE SECURITY DEFINER function, not a
 * trigger's, whose owner may write one; read where the access proof names a login no reach was granted to.
 */
const writesOf = (r: Run, login: string): string => {
	const writes = (who: string): string =>
		`(pg_catalog.has_any_column_privilege(${who}, t.tbl, 'INSERT, UPDATE') OR pg_catalog.has_table_privilege(${who}, t.tbl, 'DELETE, TRUNCATE'))`
	return `WITH a AS (SELECT r.oid, r.rolname FROM pg_catalog.pg_roles r WHERE pg_catalog.pg_has_role(${sqlText(login)}, r.oid, 'USAGE') OR pg_catalog.pg_has_role(${sqlText(login)}, r.oid, 'SET')),
     t AS (SELECT c.oid AS tbl FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${sqlText(r.source.media)} AND c.relkind = 'r')
SELECT a.rolname || ' writes ' || t.tbl::pg_catalog.regclass::text FROM a, t WHERE ${writes("a.oid")}
UNION
SELECT a.rolname || ' executes ' || p.oid::pg_catalog.regprocedure::text || ' of ' || pg_catalog.pg_get_userbyid(p.proowner)
  FROM a, t, pg_catalog.pg_proc p
 WHERE p.prosecdef AND p.provolatile = 'v' AND p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype
   AND pg_catalog.has_function_privilege(a.oid, p.oid, 'EXECUTE') AND ${writes("p.proowner")}`
}

/** One statement run as v1's owner (who owns its tables and schemas) or the cluster's superuser (who makes roles). */
interface Step {
	readonly as: "owner" | "superuser"
	readonly sql: string
}

/** Runs `steps` in order, each in its own transaction: the first one's error, or none. */
const inOrder = (r: Run, steps: ReadonlyArray<Step>): Effect.Effect<Option.Option<string>> =>
	Effect.gen(function* () {
		for (const step of steps) {
			const error = yield* transact(r.member, r.database, step.as, step.sql)
			if (Option.isSome(error)) {
				return error
			}
		}
		return Option.none()
	})

/** The exact REVOKE line expected in the crossing's refusal for one reach. */
type ExpectedRevoke =
	| { readonly kind: "membership"; readonly group: string }
	| {
			readonly kind: "function"
			readonly schema: string
			readonly fn: string
			readonly from: "reader" | "public"
	  }

/**
 * A write of a moved table the reader login gains through a role it can act as, or directly/via PUBLIC on a definer
 * function: the steps granting it, the steps taking it away again (back to the setup before), and the REVOKE the
 * refusal must name.
 */
interface Reach {
	readonly what: string
	readonly grant: ReadonlyArray<Step>
	readonly take: ReadonlyArray<Step>
	readonly revoke: ExpectedRevoke
}

/**
 * The reaches the access proof must refuse, each by a role the reader login can act as only by SET ROLE (v1's logins
 * are NOINHERIT and hold their group WITH INHERIT FALSE, SET TRUE): its group's INSERT on a moved table; its group's
 * EXECUTE on a VOLATILE SECURITY DEFINER function of v1's owner that inserts into one (no other role executes it);
 * direct EXECUTE on that definer function granted to the reader login; EXECUTE on that definer function left granted to
 * PUBLIC; either table or definer reach held two SET-only hops away (reader, then A, then B); and its group's INSERT or
 * UPDATE of one column.
 */
const reaches = (r: Run, group: string): ReadonlyArray<Reach> => {
	const table = `${r.source.media}.media_url`
	const writer = `${r.source.media}.reach_write()`
	const hopA = `${r.prefix}_reach_a`
	const hopB = `${r.prefix}_reach_b`
	const reader = readerLogin(r)
	const definer = (grantee: string): Step => ({
		as: "owner",
		sql: `CREATE FUNCTION ${writer} RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER AS $f$ BEGIN INSERT INTO ${table} SELECT * FROM ${table} WHERE false; END $f$; REVOKE ALL ON FUNCTION ${writer} FROM PUBLIC; GRANT EXECUTE ON FUNCTION ${writer} TO "${grantee}"`
	})
	const definerPublic: Step = {
		as: "owner",
		sql: `CREATE FUNCTION ${writer} RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER AS $f$ BEGIN INSERT INTO ${table} SELECT * FROM ${table} WHERE false; END $f$; GRANT EXECUTE ON FUNCTION ${writer} TO PUBLIC`
	}
	const dropDefiner: Step = { as: "owner", sql: `DROP FUNCTION ${writer}` }
	const hops: Step = {
		as: "superuser",
		sql: `CREATE ROLE "${hopA}" NOLOGIN; CREATE ROLE "${hopB}" NOLOGIN; GRANT "${hopA}" TO "${reader}" WITH INHERIT FALSE, SET TRUE; GRANT "${hopB}" TO "${hopA}" WITH INHERIT FALSE, SET TRUE`
	}
	const dropHops: Step = {
		as: "superuser",
		sql: `DROP OWNED BY "${hopA}", "${hopB}"; DROP ROLE "${hopB}", "${hopA}"`
	}
	const su = (sql: string): Step => ({ as: "superuser", sql })
	return [
		{
			what: "the reader group's INSERT on a moved table",
			grant: [su(`GRANT INSERT ON ${table} TO "${group}"`)],
			take: [su(`REVOKE INSERT ON ${table} FROM "${group}"`)],
			revoke: { kind: "membership", group }
		},
		{
			what: "the reader group's EXECUTE on a definer function inserting into a moved table",
			grant: [definer(group)],
			take: [dropDefiner],
			revoke: { kind: "membership", group }
		},
		{
			what: "direct EXECUTE on a definer function inserting into a moved table",
			grant: [definer(reader)],
			take: [dropDefiner],
			revoke: { kind: "function", schema: r.source.media, fn: "reach_write", from: "reader" }
		},
		{
			what: "PUBLIC EXECUTE on a definer function inserting into a moved table",
			grant: [definerPublic],
			take: [dropDefiner],
			revoke: { kind: "function", schema: r.source.media, fn: "reach_write", from: "public" }
		},
		{
			what: "INSERT on a moved table two SET-only hops away",
			grant: [hops, su(`GRANT INSERT ON ${table} TO "${hopB}"`)],
			take: [dropHops],
			revoke: { kind: "membership", group: hopA }
		},
		{
			what: "EXECUTE on a definer function inserting into a moved table two SET-only hops away",
			grant: [hops, definer(hopB)],
			take: [dropDefiner, dropHops],
			revoke: { kind: "membership", group: hopA }
		},
		{
			what: "the reader group's INSERT of one column of a moved table",
			grant: [su(`GRANT INSERT (extension) ON ${table} TO "${group}"`)],
			take: [su(`REVOKE INSERT (extension) ON ${table} FROM "${group}"`)],
			revoke: { kind: "membership", group }
		},
		{
			what: "the reader group's UPDATE of one column of a moved table",
			grant: [su(`GRANT UPDATE (extension) ON ${table} TO "${group}"`)],
			take: [su(`REVOKE UPDATE (extension) ON ${table} FROM "${group}"`)],
			revoke: { kind: "membership", group }
		}
	]
}

interface Phase {
	readonly name: string
	readonly run: (r: Run) => Effect.Effect<Observed, never, Services>
}

const phases: ReadonlyArray<Phase> = [
	{
		name: "1. the archived QTI timeback package is exactly the committed bytes (timeback.sha256)",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const list = yield* fs.readFileString(`${repoRoot}test/pg/adopt/timeback.sha256`)
				const wrong = yield* unsummed(r.timeback, list)
				return wrong.length === 0
					? held
					: failed(`files differ from the committed bytes:\n${Arr.join(wrong, "\n")}`)
			}).pipe(Effect.orDie)
	},
	{
		name: "2. v1 installs QTI's committed migrations at T1, then its layout",
		run: (r) =>
			Effect.gen(function* () {
				const installed = yield* t1Qti(r, "migrate")
				if (installed.exit !== 0) {
					return failed(ranText(installed))
				}
				return yield* r.source.layout(r)
			})
	},
	{
		name: "3. v1's six media tables hold the synthetic rows, written as their owner; v1's drift is clean",
		run: (r) =>
			Effect.gen(function* () {
				const seeded = yield* asOwner(r.member, r.database, seedSql(r.source.media))
				if (Option.isSome(seeded)) {
					return failed(seeded.value)
				}
				const seededImage = yield* imagesTextOf(r, v1Images(r.source.media))
				const dump = yield* frozen
				if (seededImage !== dump) {
					return failed(
						`the seeded v1 rows are not the frozen dump (${frozenDump}):\n${seededImage}`
					)
				}
				const drift = yield* r.source.drift(r)
				r.v1Drift.value = drift.stdout
				if (r.source.name === "C4") {
					const nonGenerated = yield* rows(
						r.member,
						r.database,
						`SELECT n.nspname || '.' || c.relname || '.' || a.attname || '=' || a.attgenerated::text
						   FROM pg_catalog.pg_class c
						   JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
						   JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
						  WHERE c.relkind IN ('r', 'p')
						    AND n.nspname IN ('qti_content', 'qti_traits', 'qti_rubrics', 'qti_history', 'qti_current', 'qti_lists')
						    AND a.attname LIKE '\\_\\_%' ESCAPE '\\'
						    AND a.attgenerated <> 's'
						  ORDER BY 1`
					)
					if (nonGenerated.length > 0) {
						return failed(
							`C4 internal columns without attgenerated='s': ${Arr.join(nonGenerated, ", ")}`
						)
					}
				}
				return drift.exit === 0 && (r.source.name !== "T1" || Str.includes(t1Head)(drift.stdout))
					? held
					: failed(ranText(drift))
			})
	},
	{
		name: "4. Next installs its QTI media project fresh in the same database (migrate new, generate, migrate)",
		run: (r) =>
			Effect.gen(function* () {
				yield* makeInstaller(r.member, r.database, installer(r))
				const drafted = yield* next(r, ["migrate", "new", "grizzle.config.ts", "init"])
				if (drafted.status !== 0) {
					return failed(`migrate new: ${linesText(drafted)}`)
				}
				const generated = yield* next(r, ["generate", "grizzle.config.ts"])
				if (generated.status !== 0) {
					return failed(`generate: ${linesText(generated)}`)
				}
				const applied = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				return applied.status === 0 ? held : failed(`migrate: ${linesText(applied)}`)
			})
	},
	{
		name: "5. grizzle migrate cross drafts the crossing as the installation's next folder",
		run: (r) =>
			Effect.map(
				next(r, [
					"migrate",
					"cross",
					"grizzle.config.ts",
					root,
					"--from",
					r.source.snapshotDir(r),
					...Arr.flatMap(r.source.renames, (n) => ["--rename", n]),
					...Arr.flatMap(r.source.logins(r), (n) => ["--replaces", n])
				]),
				(ran) =>
					ran.status === 0 && Arr.join(ran.lines, "\n") === `migrations/${root}/2_crossing`
						? held
						: failed(`migrate cross: ${linesText(ran)}`)
			)
	},
	{
		name: "5b. a populated v1 relation the crossing has no mapping for (RawXmlBytes) refuses the crossing in its transaction, naming it, and leaves no row",
		run: (r) =>
			Effect.gen(function* () {
				const bytes = `convert_to('<a/>', 'UTF8')`
				const seeded = yield* asOwner(
					r.member,
					r.database,
					`INSERT INTO ${r.source.media}.raw_xml_bytes (bytes, raw_xml_digest) VALUES (${bytes}, pg_catalog.sha256(${bytes}))`
				)
				if (Option.isSome(seeded)) {
					return failed(`seeding raw_xml_bytes: ${seeded.value}`)
				}
				const refused = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const left = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaAddress"`
				)
				yield* rows(
					r.member,
					r.database,
					inBracket(
						`${r.source.media}.raw_xml_bytes`,
						`DELETE FROM ${r.source.media}.raw_xml_bytes`
					)
				)
				const text = Arr.join(refused.lines, "\n")
				return refused.status !== 0 &&
					Str.includes("raw_xml_bytes")(text) &&
					Str.includes("holds rows")(text) &&
					Arr.join(left, "") === "0"
					? held
					: failed(`migrate: ${linesText(refused)}; MediaAddress rows: ${Arr.join(left, "")}`)
			})
	},
	{
		name: "5b2. a non-empty Next destination table (MediaFile) refuses the crossing in its transaction, naming it, and rolls back",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const folder = `${r.project}/migrations/${root}/2_crossing`
				const cross = yield* fs.readFileString(`${folder}/01-cross.sql`).pipe(Effect.orDie)
				const seedDest = `INSERT INTO "TimebackStored"."MediaFile" ("extension", "mediaDigest") VALUES ('png', pg_catalog.sha256(convert_to('preexisting', 'UTF8')));`
				const ran = yield* Effect.exit(
					rows(
						r.member,
						r.database,
						`${seedDest}\n${cross}\nDO $$ BEGIN RAISE EXCEPTION 'the non-empty destination was not refused'; END $$`
					)
				)
				const text = Exit.isFailure(ran) ? Cause.pretty(ran.cause) : "(no error)"
				const left = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaFile"`
				)
				return Str.includes("MediaFile")(text) &&
					Str.includes("already holds rows")(text) &&
					Arr.join(left, "") === "0"
					? held
					: failed(
							`empty-destination refusal: ${text}; MediaFile rows after: ${Arr.join(left, "")}`
						)
			})
	},
	{
		name: "5c. the verification refuses a carried relation that lost a row, gained one, had a field changed, or gained an undeclared plain v1 column after the copy, naming the relation (the folder's two files run by hand as the superuser in one rolled-back transaction, each tamper between them)",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const folder = `${r.project}/migrations/${root}/2_crossing`
				const cross = yield* fs.readFileString(`${folder}/01-cross.sql`).pipe(Effect.orDie)
				const verify = yield* fs.readFileString(`${folder}/02-verify.sql`).pipe(Effect.orDie)
				/**
				 * 01-cross.sql fails fast via loginsEnded before copying rows; verify that early refusal first, then
				 * run the revokes inside the same rolled-back transaction so 01-cross.sql reaches 02-verify.sql while
				 * leaving v1's grants intact for phases 5d and 6.
				 */
				const early = yield* Effect.exit(rows(r.member, r.database, cross))
				const earlyText = Exit.isFailure(early) ? Cause.pretty(early.cause) : "(no error)"
				if (!Str.includes("can still write the moved v1 tables")(earlyText)) {
					return failed(`01-cross.sql alone did not fail fast on unrevoked v1 logins: ${earlyText}`)
				}
				const refused = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const revokes = Arr.join(revokesOf(refused), "\n")
				if (refused.status === 0 || Str.isEmpty(revokes)) {
					return failed(`expected revokes before 5c tamper checks: ${linesText(refused)}`)
				}
				const url = `"TimebackStored"."MediaUrl"`
				const one = `(SELECT ctid FROM ${url} ORDER BY "urlDigest" LIMIT 1)`
				/**
				 * The revokes (run as v1's owner, who granted v1's role memberships, per PostgreSQL's GRANTED BY rules and
				 * Crossing.idr's instruction), crossing, `sql` and verification as one simple query: one implicit transaction,
				 * which its first error rolls back whole (including the revokes), and an error of its own where the
				 * verification refused nothing.
				 */
				const tampered = (sql: string): string =>
					`SET LOCAL ROLE "${r.member.owner}";\n${revokes}\nRESET ROLE;\n${cross}\n${sql};\n${verify}\nDO $$ BEGIN RAISE EXCEPTION 'the tamper was not refused'; END $$`
				const tampers: ReadonlyArray<readonly [string, string, string, string]> = [
					[
						"a lost row",
						`DELETE FROM ${url} WHERE ctid = ${one}`,
						"MediaUrl",
						"does not hold exactly the rows"
					],
					[
						"an invented row",
						`INSERT INTO ${url} ("extension", "mediaDigest", "urlDigest") SELECT "extension", "mediaDigest", pg_catalog.sha256("urlDigest") FROM ${url} WHERE ctid = ${one}`,
						"MediaUrl",
						"does not hold exactly the rows"
					],
					[
						"a changed field",
						`UPDATE ${url} SET "mediaDigest" = pg_catalog.sha256("mediaDigest") WHERE ctid = ${one}`,
						"MediaUrl",
						"does not hold exactly the rows"
					],
					[
						"an undeclared plain v1 column",
						`ALTER TABLE ${r.source.media}.media_url ADD COLUMN stray_plain int4 NOT NULL DEFAULT 0`,
						"media_url",
						"undeclared non-generated columns"
					]
				]
				const missed: Array<string> = []
				for (const [what, sql, expectTable, expectPhrase] of tampers) {
					const ran = yield* Effect.exit(rows(r.member, r.database, tampered(sql)))
					const text = Exit.isFailure(ran) ? Cause.pretty(ran.cause) : "(no error)"
					if (!(Str.includes(expectTable)(text) && Str.includes(expectPhrase)(text))) {
						missed.push(`${what}: ${text}`)
					}
				}
				const left = yield* rows(r.member, r.database, `SELECT count(*) FROM ${url}`)
				return missed.length === 0 && Arr.join(left, "") === "0"
					? held
					: failed(`${Arr.join(missed, "; ")}; MediaUrl rows after: ${Arr.join(left, "")}`)
			})
	},
	{
		name: "5d. grizzle migrate refuses the crossing while v1's replaced reader login can write a moved table by any role it can act as (table/column grant, definer function directly, via group or PUBLIC, or two SET-only hops away), naming the reader and the REVOKE that ends its reach; each reach taken away again after",
		run: (r) =>
			Effect.gen(function* () {
				const reader = readerLogin(r)
				const groups = yield* rows(
					r.member,
					r.database,
					`SELECT g.rolname FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.roleid WHERE m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = ${sqlText(reader)}) ORDER BY 1`
				)
				if (!Arr.isReadonlyArrayNonEmpty(groups) || groups.length !== 1) {
					return failed(
						`the reader login ${reader} is a member of ${Arr.join(groups, ", ")}, not of one group`
					)
				}
				const group = Arr.headNonEmpty(groups)
				const plain = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				if (plain.status === 0 || Arr.some(plain.lines, Str.includes(namedLogin(reader)))) {
					const why = yield* rows(r.member, r.database, writesOf(r, reader))
					return failed(
						`before any reach is granted, the reader is not named: ${linesText(plain)}\nwhat the reader can act as and write by: ${Arr.join(why, "; ")}`
					)
				}
				const missed: Array<string> = []
				for (const reach of reaches(r, group)) {
					const set = yield* inOrder(r, reach.grant)
					if (Option.isSome(set)) {
						return failed(`${reach.what}: granting the reach: ${set.value}`)
					}
					const ran = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					const expectedSql =
						reach.revoke.kind === "membership"
							? `SELECT pg_catalog.format('REVOKE %I FROM %I;', ${sqlText(reach.revoke.group)}, ${sqlText(reader)})`
							: reach.revoke.from === "reader"
								? `SELECT pg_catalog.format('REVOKE EXECUTE ON FUNCTION %I.%I() FROM %I;', ${sqlText(reach.revoke.schema)}, ${sqlText(reach.revoke.fn)}, ${sqlText(reader)})`
								: `SELECT pg_catalog.format('REVOKE EXECUTE ON FUNCTION %I.%I() FROM PUBLIC;', ${sqlText(reach.revoke.schema)}, ${sqlText(reach.revoke.fn)})`
					const ended = yield* rows(r.member, r.database, expectedSql)
					const taken = yield* inOrder(r, reach.take)
					if (Option.isSome(taken)) {
						return failed(`${reach.what}: taking the reach away: ${taken.value}`)
					}
					if (!(
						ran.status !== 0 &&
						Arr.some(ran.lines, Str.includes(namedLogin(reader))) &&
						Arr.some(revokesOf(ran), (l) => Arr.contains(ended, l))
					)) {
						missed.push(`${reach.what} (wanted ${Arr.join(ended, "")}): ${linesText(ran)}`)
					}
				}
				const none = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaAddress"`
				)
				return missed.length === 0 && Arr.join(none, "") === "0"
					? held
					: failed(`${Arr.join(missed, "\n")}\nMediaAddress rows: ${Arr.join(none, "")}`)
			})
	},
	{
		name: "6. grizzle migrate refuses the crossing while v1's replaced logins reach the moved tables or a live writer session remains connected; once revoked and disconnected, the crossing applies",
		run: (r) =>
			Effect.gen(function* () {
				const refused = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const revokes = revokesOf(refused)
				if (refused.status === 0 || revokes.length === 0) {
					return failed(`the first migrate: ${linesText(refused)}`)
				}
				const none = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaAddress"`
				)
				if (Arr.join(none, "") !== "0") {
					return failed(`a refused crossing left rows: ${Arr.join(none, "")}`)
				}
				const revoked = yield* asOwner(r.member, r.database, Arr.join(revokes, "\n"))
				if (Option.isSome(revoked)) {
					return failed(`v1's owner running ${Arr.join(revokes, " ")}: ${revoked.value}`)
				}
				/**
				 * Even after privileges are revoked, a live session of a role able to write moved v1 tables (here v1's
				 * owner) must refuse the crossing before copying rows.
				 */
				const liveRefused = yield* Effect.scoped(
					Effect.gen(function* () {
						yield* Effect.acquireRelease(
							Effect.promise(() => {
								const c = new Pg.Client({
									host: r.member.socket,
									port: r.member.port,
									user: r.member.owner,
									password: Redacted.value(r.member.password),
									database: r.database
								})
								return c.connect().then(() => c)
							}),
							(c) => Effect.promise(() => c.end())
						)
						return yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					})
				)
				if (
					liveRefused.status === 0 ||
					!Arr.some(
						liveRefused.lines,
						Str.includes("live session(s) able to write moved v1 tables")
					)
				) {
					return failed(`migrate with a live v1 writer session open: ${linesText(liveRefused)}`)
				}
				const ran = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				return ran.status === 0 &&
					Arr.join(ran.lines, "\n") ===
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing applied`
					? held
					: failed(`migrate after the revokes (${Arr.join(revokes, " ")}): ${linesText(ran)}`)
			})
	},
	{
		name: "7. every Next media relation holds exactly the frozen dump of v1's seeded rows, both ways",
		run: (r) =>
			Effect.gen(function* () {
				const dump = yield* frozen
				const now = yield* imagesTextOf(r, nextImages)
				return now === dump ? held : failed(`frozen v1 dump:\n${dump}Next:\n${now}`)
			})
	},
	{
		name: "8. a replay changes nothing",
		run: (r) =>
			Effect.gen(function* () {
				const before = yield* imagesOf(r, nextImages)
				const ran = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const after = yield* imagesOf(r, nextImages)
				return ran.status === 0 &&
					Arr.join(ran.lines, "\n") ===
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing already applied` &&
					Arr.join(before, "\n") === Arr.join(after, "\n")
					? held
					: failed(`migrate: ${linesText(ran)}`)
			})
	},
	{
		name: "9. the two installations are isolated: no Next login reaches a v1 schema, no v1 role a Next schema, and Next's installer owns nothing of v1's",
		run: (r) =>
			Effect.gen(function* () {
				const crossings = yield* rows(
					r.member,
					r.database,
					`WITH next AS (SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('TimebackStored', 'TimebackLists', '__grizzle__${root}')),
					      v1 AS (SELECT nspname FROM pg_catalog.pg_namespace WHERE pg_catalog.pg_has_role('${r.member.owner}', nspowner, 'MEMBER') AND nspname NOT IN ('information_schema', 'public') AND nspname NOT IN (SELECT nspname FROM next)),
					      nextRoles AS (SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'),
					      v1Roles AS (SELECT rolname FROM pg_catalog.pg_roles WHERE rolname NOT LIKE '%${root}%' AND rolname <> '${installer(r)}' AND NOT rolsuper AND rolname !~ '^pg_' AND rolname <> '${r.member.owner}')
					 SELECT 'next role ' || n.rolname || ' reaches v1 schema ' || s.nspname FROM nextRoles n, v1 s WHERE pg_catalog.has_schema_privilege(n.rolname, s.nspname, 'USAGE')
					 UNION ALL
					 SELECT 'v1 role ' || v.rolname || ' reaches Next schema ' || s.nspname FROM v1Roles v, next s WHERE pg_catalog.has_schema_privilege(v.rolname, s.nspname, 'USAGE')
					 UNION ALL
					 SELECT 'the installer owns v1 schema ' || s.nspname FROM v1 s JOIN pg_catalog.pg_namespace n ON n.nspname = s.nspname WHERE pg_catalog.pg_has_role('${installer(r)}', n.nspowner, 'MEMBER')
					 ORDER BY 1`
				)
				return crossings.length === 0 ? held : failed(Arr.join(crossings, "\n"))
			})
	},
	{
		name: "10. the engine refuses a v1 source of a format no declared source reads (GZ1201), and a replaced login the contract does not hold (GZ1208)",
		run: (r) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-undeclared-" })
					const text = yield* fs.readFileString(`${r.source.snapshotDir(r)}/snapshot.json`)
					const format = SNAPSHOT_FORMAT.exec(text)?.[1] ?? ""
					yield* fs.writeFileString(
						`${dir}/snapshot.json`,
						Str.replace(format, "14:undeclared")(text)
					)
					const ran = yield* next(r, ["migrate", "cross", "grizzle.config.ts", root, "--from", dir])
					if (ran.status !== 1 || !Arr.some(ran.lines, Str.includes("GZ1201"))) {
						return failed(`migrate cross of an undeclared format: ${linesText(ran)}`)
					}
					const unheld = yield* next(r, [
						"migrate",
						"cross",
						"grizzle.config.ts",
						root,
						"--from",
						r.source.snapshotDir(r),
						...Arr.flatMap(r.source.renames, (n) => ["--rename", n]),
						"--replaces",
						"v1_nobody=l__nobody"
					])
					return unheld.status === 1 && Arr.some(unheld.lines, Str.includes("GZ1208"))
						? held
						: failed(`migrate cross naming no login of the contract: ${linesText(unheld)}`)
				})
			).pipe(Effect.orDie)
	},
	{
		name: "11. the next revision (a new relation, MediaNote) drafts and applies on the crossed installation, its rows kept",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const before = yield* imagesOf(r, nextImages)
				const module = `${r.project}/qti/TimebackStored.schema.ts`
				const text = yield* fs.readFileString(module).pipe(Effect.orDie)
				const revised = Str.replace(
					"[MediaAddress, MediaUrl, MediaAbsent, MediaContentName, MediaFile, ModulePath],",
					"[MediaAddress, MediaUrl, MediaAbsent, MediaContentName, MediaFile, ModulePath, MediaNote],"
				)(text)
				const note = `\n/** The next revision's relation: a note on an address. */\nexport const MediaNote = g.relation(\n\t"MediaNote",\n\t{ note: anyWithin(256), urlDigest: g.sha256 },\n\t(n) => [n.urlDigest]\n)\n`
				yield* fs
					.writeFileString(
						module,
						Str.replace("\nconst files = ", `${note}\nconst files = `)(revised)
					)
					.pipe(Effect.orDie)
				const drafted = yield* next(r, ["migrate", "new", "grizzle.config.ts", "note"])
				if (drafted.status !== 0 || Arr.join(drafted.lines, "\n") !== `migrations/${root}/3_note`) {
					return failed(`migrate new: ${linesText(drafted)}`)
				}
				const generated = yield* next(r, ["generate", "grizzle.config.ts"])
				if (generated.status !== 0) {
					return failed(`generate: ${linesText(generated)}`)
				}
				const applied = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				if (
					applied.status !== 0 ||
					Arr.join(applied.lines, "\n") !==
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing already applied\nmigrations/${root}/3_note applied`
				) {
					return failed(`migrate: ${linesText(applied)}`)
				}
				const after = yield* imagesOf(r, nextImages)
				const notes = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaNote"`
				)
				return Arr.join(before, "\n") === Arr.join(after, "\n") && Arr.join(notes, "") === "0"
					? held
					: failed(
							`rows before:\n${Arr.join(before, "\n")}\nafter:\n${Arr.join(after, "\n")}\nMediaNote: ${Arr.join(notes, "")}`
						)
			})
	},
	{
		name: "12. v1's rows and Next's still equal the frozen dump after the crossing and the next revision (its catalogue differs only by the REVOKEs its owner ran, which v1's drift reports)",
		run: (r) =>
			Effect.gen(function* () {
				const dump = yield* frozen
				const v1 = yield* imagesTextOf(r, v1Images(r.source.media))
				const now = yield* imagesTextOf(r, nextImages)
				return v1 === dump && now === dump
					? held
					: failed(`frozen v1 dump:\n${dump}v1 now:\n${v1}Next now:\n${now}`)
			})
	}
]

/**
 * The CPU a worker may spend opening the empty template a case's database clones.
 *
 * @limitKind provisional
 * @owner the crossing's acceptance (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "offline-adoption",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** A declared v1 source of QTI's installation, carried into Next in the database v1 holds it in. */
const crossesIntoNext = (source: Source) =>
	property.exhaust(
		finite((s) => s.draw(element([`QTI's v1 installation at ${source.name}, carried into Next`]))),
		{
			needs: { db: Database.fresh(empty), checkout: Checkout.dir },
			situations: [],
			check:
				({ db, checkout }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const checkoutRoot = yield* checkout
							const clone = yield* db
							const fs = yield* FileSystem.FileSystem
							const timeback = yield* timebackDir
							const home = yield* Config.String("HOME")
							const t1Workspace = yield* t1WorkspaceOf(home)
							const project = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-" })
							const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-v1-" })
							yield* managedProjectAt(checkoutRoot, "next-gate", project)
							const prefix = prefixOf(clone.name)
							const run: Run = {
								member: clone.member,
								database: clone.name,
								checkout: checkoutRoot,
								timeback,
								t1Workspace,
								project,
								prefix,
								source,
								v1Drift: { value: "" },
								scratch,
								home
							}
							yield* holdClusterRoles(
								clone.member,
								source.name === "C4" ? ["v1:qti", root] : [root]
							)
							yield* Effect.addFinalizer(() =>
								dropOwnedRoles(clone.member, [clone.name], {
									prefixes: source.name === "C4" ? [prefix, "qti__"] : [prefix],
									roots: [root]
								})
							)
							yield* dropRoles(clone.member, clone.name, root)
							for (const phase of phases) {
								const observed = yield* phase.run(run)
								if (observed.kind === "failed") {
									assert.fail(
										`${source.name}: first failing phase: ${phase.name}\n${observed.detail}`
									)
								}
							}
						})
					),
			oracle: {
				kind: "specification",
				name: "AGENTS.md, Format crossings carry the data: v1's rows, read by this test's own queries, equal Next's after the crossing"
			},
			box: `QTI's committed v1 timeback installation at ${source.name} on a fresh PostgreSQL 19 database, synthetic media rows`,
			kept: [],
			kills: []
		}
	)

/** T1: QTI's folders 1_init and 2_f under grizzle 2248ec04, where production stands. */
export const t1CrossesIntoNext = crossesIntoNext(t1Source)

/** C4: the renamed layout (3_crossing, 4_v1) under grizzle 644629db, where QTI-service moves production first. */
export const c4CrossesIntoNext = crossesIntoNext(c4Source)
