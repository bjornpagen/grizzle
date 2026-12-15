import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, characterOf, type Gen, int, string } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
/**
 * The crossing's fuzz property (AGENTS.md, "Format crossings carry the data": "an installation at the old format holding
 * data, crossed, has the catalog and rows a fresh install at the new format holding the same data has"). Each case
 * draws a set of QTI media facts and holds two databases equal:
 * - crossed: QTI's v1 installation at T1 (grizzle 2248ec04, the committed timeback package GRIZZLE_QTI_V1_ARCHIVE
 *   names) holding the facts as v1 stores them, then Next's QTI media project (test/fixtures/next-gate) installed fresh
 *   beside it and `grizzle migrate cross` + `grizzle migrate` applied;
 * - fresh: Next's project installed on an empty database and the same facts inserted as Next stores them.
 * Equal means the same catalogue of Next's schemas (every relation, column, type, constraint, index and function) and the
 * same rows in each media relation. Each side's codes are its own codebook's (v1's rosters, Next's snapshot codebook),
 * read by this test, never the crossing's mapping.
 */
import { Array as Arr, Config, Effect, FileSystem, Option, Redacted } from "effect"
import {
	archiveInput,
	buildPin,
	bytea,
	type Codes,
	codeOf,
	dropNext,
	dropRolesSince,
	exec,
	imageOf,
	installerIn,
	installerOf,
	jsonFile,
	linesText,
	makeInstaller,
	managedProjectAt,
	nextCli,
	nextCodes,
	pinDir,
	prefixOf,
	shaOfText as shaOf,
	snake,
	sqlText as text,
	t1Driver,
	t1Pin,
	transact,
	v1Codes
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles, rows } from "#test/pg/cli/cli.fixtures.ts"

const root = "TimebackLists"

/** QTI media facts: files by their content, addresses each answered by a file (named or not) or absent, module paths. */
interface Media {
	readonly files: ReadonlyArray<{ readonly content: string; readonly extension: string }>
	readonly addresses: ReadonlyArray<Address>
	readonly modules: ReadonlyArray<{
		readonly file: number
		readonly module: string
		readonly path: string
	}>
}

type Address =
	| { readonly kind: "file"; readonly url: string; readonly file: number; readonly name: Naming }
	| { readonly kind: "absent"; readonly url: string; readonly status: string }

type Naming = { readonly kind: "named"; readonly hex: string } | { readonly kind: "unnamed" }

const statuses = [
	"dnsNotFound",
	"http400",
	"http404",
	"http410",
	"refusedOutside",
	"s3NoSuchKey",
	"unaddressable",
	"unreachable"
] as const
const extensions = ["png", "json", "svg", "mp3"] as const
const letters = ["a", "b", "c", "x", "y", "z", "0", "9", "-", "_"] as const
const hexDigits = [
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f"
] as const

const pick =
	<A>(values: Arr.NonEmptyReadonlyArray<A>): Gen<A> =>
	(s) =>
		values[s.draw(int(0, values.length - 1))] ?? values[0]

const mediaGen: Gen<Media> = (s) => {
	const files = Arr.map(
		s.draw(array(string(characterOf(letters), { min: 0, max: 6 }), { min: 0, max: 3 })),
		(tail, i) => ({
			content: `file ${String(i)} ${tail}`,
			extension: s.draw(pick(extensions))
		})
	)
	const addresses = Arr.map(s.draw(array(boolean, { min: 0, max: 5 })), (byFile, i): Address => {
		const url = `https://media.example/${String(i)}/${s.draw(string(characterOf(letters), { min: 0, max: 5 }))}`
		return byFile && files.length > 0
			? {
					kind: "file",
					url,
					file: s.draw(int(0, files.length - 1)),
					name: s.draw(boolean)
						? { kind: "named", hex: s.draw(string(characterOf(hexDigits), { min: 40, max: 40 })) }
						: { kind: "unnamed" }
				}
			: { kind: "absent", url, status: s.draw(pick(statuses)) }
	})
	const modules =
		files.length === 0
			? []
			: Arr.map(s.draw(array(int(0, files.length - 1), { min: 0, max: 3 })), (file, j) => ({
					file,
					module: `m${String(j)}`,
					path: `modules/m${String(j)}.js`
				}))
	return { files, addresses, modules }
}

/** The media facts as rows of one side: its table names and its codes. */
interface Spelling {
	readonly table: (relation: string) => string
	readonly column: (attribute: string) => string
	readonly codes: Codes
	/** Whether the side states a digest its column generates (Next) or stores it (v1). */
	readonly storesUrlDigest: boolean
}

const insertsOf = (m: Media, sp: Spelling): string => {
	const c = sp.column
	const fileDigest = (i: number): string => shaOf(m.files[i]?.content ?? "")
	const statements: Array<string> = []
	for (const [i, f] of m.files.entries()) {
		statements.push(
			`INSERT INTO ${sp.table("MediaFile")} (${c("extension")}, ${c("mediaDigest")}) VALUES (${text(f.extension)}, ${bytea(fileDigest(i))});`
		)
	}
	for (const a of m.addresses) {
		const verdict = codeOf(sp.codes, "MediaVerdict", a.kind === "file" ? "file" : "absent")
		const digest = bytea(shaOf(a.url))
		statements.push(
			sp.storesUrlDigest
				? `INSERT INTO ${sp.table("MediaAddress")} (${c("url")}, ${c("verdict")}, ${c("urlDigest")}) VALUES (convert_to(${text(a.url)}, 'UTF8'), ${verdict}, ${digest});`
				: `INSERT INTO ${sp.table("MediaAddress")} (${c("url")}, ${c("verdict")}) VALUES (convert_to(${text(a.url)}, 'UTF8'), ${verdict});`
		)
		if (a.kind === "file") {
			const f = m.files[a.file]
			statements.push(
				`INSERT INTO ${sp.table("MediaUrl")} (${c("extension")}, ${c("mediaDigest")}, ${c("urlDigest")}) VALUES (${text(f?.extension ?? "")}, ${bytea(fileDigest(a.file))}, ${digest});`
			)
			if (a.name.kind === "named") {
				statements.push(
					`INSERT INTO ${sp.table("MediaContentName")} (${c("contentName")}, ${c("urlDigest")}) VALUES (${text(`pkg/${a.name.hex}.${f?.extension ?? ""}`)}, ${digest});`
				)
			}
		} else {
			statements.push(
				`INSERT INTO ${sp.table("MediaAbsent")} (${c("status")}, ${c("urlDigest")}) VALUES (${codeOf(sp.codes, "MediaAbsentStatus", a.status)}, ${digest});`
			)
		}
	}
	for (const mp of m.modules) {
		statements.push(
			`INSERT INTO ${sp.table("ModulePath")} (${c("configDigest")}, ${c("module")}, ${c("path")}) VALUES (${bytea(fileDigest(mp.file))}, ${text(mp.module)}, ${text(mp.path)});`
		)
	}
	return Arr.join(statements, "\n")
}

const nextSchemas = ["TimebackStored", "TimebackLists", `__grizzle__${root}`] as const

const mediaRelations = [
	"MediaAddress",
	"MediaFile",
	"MediaUrl",
	"MediaAbsent",
	"MediaContentName",
	"ModulePath"
] as const

/**
 * The CPU a worker may spend opening the empty template a case's databases clone.
 *
 * @limitKind provisional
 * @owner the crossing's fuzz property (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "crossing-fuzz",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

type Situation =
	| "an address answered by a named file"
	| "an absent address"
	| "a module path"
	| "no fact at all"

const situations: ReadonlyArray<Reached<Situation>> = [
	"an address answered by a named file",
	"an absent address",
	"a module path",
	"no fact at all"
]

<<<<<<< 60ed6a14937c74f7ef9257fd7651ee59ab7f0389
/**
 * Next's installation in `database` taken down whole, so the next one on the cluster can create its roles again: what
 * its roles and its installer own there dropped in one statement, then its roles in one (memberships among them hold
 * each other, so one at a time is refused).
 */
const dropNext = (member: PgMember, database: string, installer: string) =>
	Effect.gen(function* () {
		const roles = yield* rows(
			member,
			database,
			`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'`
		)
		const quoted = Arr.map(roles, (r) => `"${r}"`)
		yield* rows(
			member,
			database,
			`DROP OWNED BY ${Arr.join([...quoted, `"${installer}"`], ", ")} CASCADE`
		)
		if (Arr.isReadonlyArrayNonEmpty(quoted)) {
			yield* rows(member, database, `DROP ROLE ${Arr.join(quoted, ", ")}`)
		}
	})

/** The Next installer's password: a role of the case's own, owning only Next's installation (the owner fence refuses a superuser beside v1). */
const installerPassword = "next"

/** The command line's run of `argv`: the checkout's main.ts with the engine the Idris gate built. */
const nextDriver = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { runCli } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`process.exitCode = await Effect.runPromise(runCli(process.argv.slice(1), process.cwd(), Effect.succeed({ executable, args: [] })).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
=======
/** Runs `sql` in one transaction as `user`, failing the case with its error. */
const inTransaction = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<void> =>
	Effect.map(transact(member, database, user, sql), (error) =>
		assert.ok(Option.isNone(error), `${user}: ${Option.getOrElse(error, () => "")}`)
>>>>>>> 84e77e4b3cc80dba925ce0682cf74617ba14ca4f
	)

/** Next's command line on `project`, against `database`, as `installer`; the case fails unless it exits 0. */
const next = (
	checkout: string,
	project: string,
	member: PgMember,
	database: string,
	installer: string,
	argv: ReadonlyArray<string>
) =>
	Effect.map(nextCli(checkout, project, member, database, installer, argv), (ran) => {
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${linesText(ran)}`)
	})

/** A v1 installation holding the facts, crossed, holds Next's catalogue and rows of a fresh install holding them. */
export const crossedEqualsFresh = property.explore(mediaGen, {
	needs: { crossed: Database.fresh(empty), fresh: Database.fresh(empty), checkout: Checkout.dir },
	situations,
	check:
		({ crossed, fresh, checkout }, c) =>
		(media) =>
			Effect.scoped(
				Effect.gen(function* () {
					if (Arr.some(media.addresses, (a) => a.kind === "file" && a.name.kind === "named")) {
						c.note("an address answered by a named file")
					}
					if (Arr.some(media.addresses, (a) => a.kind === "absent")) {
						c.note("an absent address")
					}
					if (media.modules.length > 0) {
						c.note("a module path")
					}
					if (media.files.length === 0 && media.addresses.length === 0) {
						c.note("no fact at all")
					}
					const checkoutRoot = yield* checkout
					const a = yield* crossed
					const b = yield* fresh
					const fs = yield* FileSystem.FileSystem
					const archive = yield* Config.String(archiveInput).pipe(Effect.orDie)
					const timeback = `${archive}/packages/timeback`
					const home = yield* Config.String("HOME").pipe(Effect.orDie)
					const t1Dir = pinDir(home, t1Pin)
					const built = yield* buildPin(t1Pin, t1Dir)
					assert.equal(built.exit, 0, `building grizzle ${t1Pin}: ${built.stderr}`)
					const workspace = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ directory: `${t1Dir}/test`, prefix: ".fuzz-" })
					)
					yield* Effect.orDie(fs.writeFileString(`${workspace}/v1.mjs`, t1Driver))
					const roles = yield* rows(a.member, a.name, "SELECT rolname FROM pg_roles")
					yield* Effect.addFinalizer(() =>
						dropRolesSince(a.member, [a.name, b.name], new Set(roles))
					)
					const installed = yield* exec(
						workspace,
						process.execPath,
						[
							`${workspace}/v1.mjs`,
							"migrate",
							`${timeback}/migrations`,
							a.member.socket,
							String(a.member.port),
							a.name,
							a.member.owner,
							prefixOf(a.name),
							Redacted.value(a.member.password)
						],
						{}
					)
					assert.equal(installed.exit, 0, `v1 migrate: ${installed.stdout}${installed.stderr}`)
					const v1Snapshot = yield* jsonFile(`${timeback}/migrations/qti/snapshot.json`)
					yield* inTransaction(
						a.member,
						a.name,
						"owner",
						insertsOf(media, {
							table: (r) => `timeback_stored.${snake(r)}`,
							column: snake,
							codes: v1Codes(v1Snapshot),
							storesUrlDigest: true
						})
					)
					const crossedProject = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-crossed-" })
					)
					yield* managedProjectAt(checkoutRoot, "next-gate", crossedProject)
					yield* dropRoles(a.member, a.name, root)
					const installer = installerOf(a.name)
					yield* makeInstaller(a.member, a.name, installer)
					const run = (project: string, db: string, argv: ReadonlyArray<string>) =>
						next(checkoutRoot, project, a.member, db, installer, argv)
					yield* run(crossedProject, a.name, ["migrate", "new", "grizzle.config.ts", "init"])
					yield* run(crossedProject, a.name, ["generate", "grizzle.config.ts"])
					yield* run(crossedProject, a.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					yield* run(crossedProject, a.name, [
						"migrate",
						"cross",
						"grizzle.config.ts",
						root,
						"--from",
						`${timeback}/migrations/qti`
					])
					yield* run(crossedProject, a.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					const crossedImage = yield* imageOf(
						a.member,
						a.name,
						nextSchemas,
						"TimebackStored",
						mediaRelations
					)
					yield* dropNext(a.member, a.name, root, installer)
					yield* installerIn(a.member, a.name, installer)
					yield* installerIn(b.member, b.name, installer)
					const freshProject = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-fresh-" })
					)
					yield* managedProjectAt(checkoutRoot, "next-gate", freshProject)
					yield* run(freshProject, b.name, ["migrate", "new", "grizzle.config.ts", "init"])
					yield* run(freshProject, b.name, ["generate", "grizzle.config.ts"])
					yield* run(freshProject, b.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					const nextSnapshot = yield* jsonFile(
						`${freshProject}/migrations/${root}/1_init/snapshot.json`
					)
					yield* inTransaction(
						b.member,
						b.name,
						"superuser",
						insertsOf(media, {
							table: (r) => `"TimebackStored"."${r}"`,
							column: (n) => `"${n}"`,
							codes: nextCodes(nextSnapshot),
							storesUrlDigest: false
						})
					)
					const freshImage = yield* imageOf(
						b.member,
						b.name,
						nextSchemas,
						"TimebackStored",
						mediaRelations
					)
					yield* dropNext(b.member, b.name, root, installer)
					assert.equal(
						crossedImage,
						freshImage,
						"the crossed installation's catalogue and rows are a fresh install's"
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a fresh Next install of the same facts, inserted in Next's own form by this test"
	},
	kept: [],
	kills: []
})
