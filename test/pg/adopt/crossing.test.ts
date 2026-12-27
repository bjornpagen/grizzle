import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, characterOf, type Gen, int, string } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
/**
 * The crossing's fuzz property (AGENTS.md, "Format crossings carry the data": "an installation at the old format holding
 * data, crossed, has the catalog and rows a fresh install at the new format holding the same data has"). Each case
 * draws a set of QTI media facts and holds two databases equal:
 * - crossed: QTI's v1 installation at T1 (grizzle 2248ec04, the committed timeback package GRIZZLE_QTI_V1_ARCHIVE
 *   names) holding the facts as v1 stores them, then Next's QTI media project (test/fixtures/next-gate) installed fresh
 *   beside it and crossed via in-process `runCliWith` (`migrate`, applying both pending folders `1_init` + `2_crossing`
 *   in a single `migrate` invocation through `apply.ts` and `parallel-cross.ts`, using explicit `AdminConnectionConfig`;
 *   `test/pg/cli/gate-one.test.ts` covers `bin.ts`, env connection resolution, and `spawnExchange`);
 * - fresh: Next's project installed on an empty database via in-process `runCliWith` (`migrate` of `1_init`) and the
 *   same facts inserted as Next stores them.
 * `crossedEqualsFresh` exercises the single-invocation fresh-checkout production deploy shape (both `1_init` and
 * `2_crossing` pending together); the two-run shape (`1_init` installed first, then `2_crossing` applied in a second
 * `migrate` invocation) is held for T1 by `test/pg/adopt/offline-adoption.test.ts#t1CrossesIntoNext` and for C4 by the
 * exhaust properties in `test/pg/adopt/crossing-checks.test.ts`.
 * Equal means the same catalogue of Next's schemas (every relation, column, type, constraint, index and function) and the
 * same rows in each media relation. Each side's codes are its own codebook's (v1's rosters, Next's snapshot codebook),
 * read by this test, never the crossing's mapping.
 */
import { Array as Arr, Config, Effect, FileSystem, Redacted } from "effect"
import {
	archiveInput,
	buildPin,
	bytea,
	type Codes,
	codeOf,
	dropNext,
	dropOwnedRoles,
	exec,
	holdClusterRoles,
	imageOf,
	installerIn,
	installerOf,
	inTransaction,
	makeInstaller,
	migrate,
	nextHeld,
	pinDir,
	prefixOf,
	preparedCrossingNeed,
	shaOfText as shaOf,
	snake,
	sqlText as text,
	t1Driver,
	t1Pin,
	templatePrefixOf,
	unsummed
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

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

/**
 * The CPU one template build of QTI's empty v1 T1 installation may take.
 *
 * @limitKind provisional
 * @owner the crossing's fuzz property (test/pg/adopt/crossing.test.ts)
 * @unit milliseconds of CPU (worker, child processes, and PostgreSQL backends)
 * @scope one cold template build of QTI's v1 T1 installation (`t1QtiTemplate`) on one cluster member, including a cold
 *   `buildPin` when `~/.cache/grizzle/pins/2248ec04...` is absent
 * @guards a hung or quadratic T1 pin/template build never holds a worker indefinitely
 * @measure one combined cold `buildPin` + `t1QtiTemplate` build inside a traced `toolchain-test` worker run
 * @origin tightened from main's 60,000 ms to 30,000 ms using two separate measurements on metis-box (2026-12-27):
 *   (1) measured warm-pin `t1QtiTemplate` builds — 3,828.4 to 3,839.3 ms direct user CPU (4,129 ms combined traced
 *   readying of `crossedEqualsFresh` under `strace`); plus (2) measured untraced cold `buildPin` of `2248ec04` —
 *   2,669.3 ms total CPU (895.7 ms user + 1,773.6 ms sys; wall 2,237.7 ms). The sum (~6,798 ms) is an estimate because
 *   cold `buildPin` was not run under `strace`; 30,000 ms (~4.4x that estimate, above the 3.6x contention factor) stays
 *   provisional until measured traced end-to-end
 * @recorded 2026-12-27
 */
const v1TemplateBudgetMillis = 30_000

/** QTI's empty v1 installation at T1, verified against timeback.sha256 and migrated once per cluster member with a template-unique role prefix. */
const t1QtiTemplate = Template.database({
	declaredIn: import.meta,
	name: "crossing-qti-t1-v1",
	content: "QTI v1 installation at T1 migrated from GRIZZLE_QTI_V1_ARCHIVE",
	from: Template.cluster,
	budget: v1TemplateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const archive = yield* Config.String(archiveInput).pipe(Effect.orDie)
				const timeback = `${archive}/packages/timeback`
				const list = yield* fs
					.readFileString(`${repoRoot}test/pg/adopt/timeback.sha256`)
					.pipe(Effect.orDie)
				const wrong = yield* unsummed(timeback, list)
				assert.equal(
					Arr.join(wrong, "\n"),
					"",
					"the archived QTI timeback package holds the committed bytes"
				)
				const home = yield* Config.String("HOME").pipe(Effect.orDie)
				const t1Dir = pinDir(home, t1Pin)
				const built = yield* buildPin(t1Pin, t1Dir)
				assert.equal(built.exit, 0, `building grizzle ${t1Pin}: ${built.stderr}`)
				const workspace = yield* Effect.orDie(
					fs.makeTempDirectoryScoped({ directory: `${t1Dir}/test`, prefix: ".tpl-" })
				)
				yield* Effect.orDie(fs.writeFileString(`${workspace}/v1.mjs`, t1Driver))
				const installed = yield* exec(
					workspace,
					process.execPath,
					[
						`${workspace}/v1.mjs`,
						"migrate",
						`${timeback}/migrations`,
						target.member.socket,
						String(target.member.port),
						target.name,
						target.member.owner,
						templatePrefixOf(target.name),
						Redacted.value(target.member.password)
					],
					{}
				)
				assert.equal(
					installed.exit,
					0,
					`v1 template migrate: ${installed.stdout}${installed.stderr}`
				)
			})
		)
})

/** Worker-scoped pre-drafted `next-gate` projects (`initDir` and `crossDir`) over T1 QTI. */
const preparedQtiCrossing = preparedCrossingNeed({
	key: "grizzle.adopt.prepared-qti-crossing",
	root,
	fixture: "next-gate",
	v1Template: t1QtiTemplate,
	v1SnapshotDir: Effect.map(
		Config.String(archiveInput).pipe(Effect.orDie),
		(archive) => `${archive}/packages/timeback/migrations/qti`
	)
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

/** A v1 installation holding the facts, crossed, holds Next's catalogue and rows of a fresh install holding them. */
export const crossedEqualsFresh = property.explore(mediaGen, {
	needs: {
		crossed: Database.fresh(t1QtiTemplate),
		fresh: Database.fresh(empty),
		prepared: preparedQtiCrossing,
		checkout: Checkout.dir
	},
	situations,
	check:
		({ crossed, fresh, prepared, checkout }, c) =>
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
					const prep = yield* prepared
					const a = yield* crossed
					const b = yield* fresh
					yield* inTransaction(
						a.member,
						a.name,
						"owner",
						insertsOf(media, {
							table: (r) => `timeback_stored.${snake(r)}`,
							column: snake,
							codes: prep.v1Codes,
							storesUrlDigest: true
						})
					)
					yield* holdClusterRoles(a.member, [root])
					yield* Effect.addFinalizer(() =>
						dropOwnedRoles(a.member, [a.name, b.name], {
							prefixes: [prefixOf(a.name)],
							roots: [root]
						})
					)
					yield* dropRoles(a.member, a.name, root)
					const installer = installerOf(a.name)
					yield* makeInstaller(a.member, a.name, installer)
					yield* nextHeld(
						{
							checkout: checkoutRoot,
							project: prep.crossDir,
							member: a.member,
							database: a.name,
							installer
						},
						migrate
					)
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
					yield* nextHeld(
						{
							checkout: checkoutRoot,
							project: prep.initDir,
							member: b.member,
							database: b.name,
							installer
						},
						migrate
					)
					yield* inTransaction(
						b.member,
						b.name,
						"superuser",
						insertsOf(media, {
							table: (r) => `"TimebackStored"."${r}"`,
							column: (n) => `"${n}"`,
							codes: prep.nextCodes,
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
