/**
 * What old-colour-serves.test.ts reads: the deployed pin, the two colours, and one case's walk.
 *
 * The old colour is grizzle at the pin QTI-service's tasks run in production (deployedPin), its tree built once by the
 * crossing property's own mechanism (test/support/pg/migrate/previous.ts treeAt: the commit archived from the store,
 * its toolchain at its gitlink, installed at its own lockfile, offline), its workspace inside that tree, so the store's
 * work laid into it (old-colour-serves.child.ts) loads that tree's modules alone: its command line, its served file,
 * its Db. The new colour is the tree the test runs in, the next deploy's, its workspace inside this repository. Each
 * colour's work runs in a counting child (kernel/count-child.ts of that colour's tree) in the case's lent place on the
 * cluster.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import {
	type CallAnswer,
	type CliAnswer,
	type CliArgument,
	childFile,
	type ServeAnswer,
	type ServeArgument
} from "#test/pg/migrate/old-colour-serves.child.ts"
import { repoRoot } from "#test/support/files.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import { configName, workspace } from "#test/support/pg/cli/support.ts"
import { treeAt, treeWorkspace } from "#test/support/pg/migrate/previous.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import { testPoolMax } from "#test/support/substrate/connections.ts"
import { lend } from "#test/support/substrate/shared.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The pin QTI-service's old colour runs while a blue/green deploy of the next bakes: grizzle at lane FENCE-COMPAT's
 * landing, the first pin whose snapshot guard admits a Db across a compatible folder, until T1's cut, QTI-service's first
 * grizzle tasks, when it moves to T1's pin; each deploy after moves it to the pin then deployed. The one place the test
 * names it.
 */
const deployedPin = "88385f90fb053c98c4fcab18bade964b22967937"

/**
 * The migrations the new colour applies over the old colour's store: the folders it drafts; or those and a custom
 * folder after them holding a CREATE OR REPLACE, which may redefine what an old colour's statement calls, so the old
 * colour must be refused across it.
 */
const folders = ["as drafted", "with a CREATE OR REPLACE after it"] as const
type Folder = (typeof folders)[number]

interface OldColourCase {
	readonly folder: Folder
}

export const oldColourGen: Gen<OldColourCase> = (s) => ({ folder: s.draw(element(folders)) })

export type OldColourFeature = `the folder ${Folder}`

/** The calls each serving makes: Timeback's `query=` "alpha" over items, a page of 7, and the entry of item 3. */
const calls = { kind: "item", pattern: "alpha", ident: 3, size: 7 } as const

/** The entries the store holds, over the three kinds in turn, so item 3 is the entry of ident 3. */
const entries = 90

/**
 * The words a title is drawn from, Timeback's titles' own, every other title led by "alpha" besides, so the pattern
 * matches more items than a page holds, and not every item.
 */
const words = ["alpha", "math", "staar", "reading", "language", "quiz", "unit", "science"] as const

/**
 * The custom folder's file: a CREATE OR REPLACE of a view of a name nothing else holds, dropped after, so the catalog
 * the folder leaves is the snapshot's and migrate's drift check passes, and only the folder's step reads it.
 */
const replaced = (schema: string) =>
	`CREATE OR REPLACE VIEW ${quoteIdent(schema)}."old_colour_replaced" AS SELECT 1 AS "one";\nDROP VIEW ${quoteIdent(schema)}."old_colour_replaced";\n`

/** A colour: its tree's root, ending in `/`, the path from it of the store's work, and its workspace. */
interface Colour {
	readonly root: string
	readonly module: string
	readonly dir: string
}

/**
 * The store's work `name` of `colour` run on `argument` in a counting child of its tree in the case's lent place
 * `env`, its value. It runs in this checkout, whose family of the local cluster the place is a member of
 * (@bjornpagen/testing/pg checkoutHere), whichever tree's modules it loads.
 */
const inColour = <A>(
	colour: Colour,
	name: "storeCli" | "storeServe",
	argument: Json,
	env: Readonly<Record<string, string>>
) =>
	Effect.gen(function* () {
		const ran = yield* run(
			process.execPath,
			[
				...hardenedNode,
				`${colour.root}test/support/kernel/count-child.ts`,
				colour.module,
				name,
				jsonText(argument)
			],
			{ cwd: repoRoot, env }
		)
		assert.equal(ran.status, 0, `${name} in ${colour.root}: ${ran.stderr}`)
		return trustedJson<A>(ran.stdout)
	})

/** A command line of `colour` in its workspace over the store under `schema`, which must pass; its output. */
const cli = (
	colour: Colour,
	schema: string,
	argv: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
) =>
	Effect.gen(function* () {
		const [command = "", ...rest] = argv
		const argument: CliArgument = { dir: colour.dir, schema, argv: [command, configName, ...rest] }
		const ran = yield* inColour<CliAnswer>(colour, "storeCli", argument, env)
		assert.equal(
			ran.code,
			0,
			`grizzle ${Arr.join(argv, " ")} of ${colour.root}:\n${ran.stdout}\n${ran.stderr}`
		)
		return ran.stdout
	})

/** The store's three calls through `colour`'s Db, opened by the served file of its workspace. */
const serve = (colour: Colour, schema: string, env: Readonly<Record<string, string>>) => {
	const argument: ServeArgument = { dir: colour.dir, schema, ...calls }
	return inColour<ServeAnswer>(colour, "storeServe", argument, env)
}

/** A statement without its comment lines, trimmed. */
const bare = (statement: string): string =>
	Str.trim(
		Arr.join(
			Arr.filter(Str.split(statement, "\n"), (line) => !Str.startsWith("--")(Str.trim(line))),
			"\n"
		)
	)

/**
 * One statement of a folder, of the shapes an index build's folder may hold: the drafted database lock, an
 * extension created (its name and the version it states), an index built concurrently or dropped before its build (by
 * name), or a comment on an index; any other, `other`, holds the statement.
 */
type Shape =
	| { readonly kind: "lock" }
	| { readonly kind: "extension"; readonly name: string; readonly version: string }
	| { readonly kind: "build"; readonly index: string }
	| { readonly kind: "drop"; readonly index: string }
	| { readonly kind: "comment" }
	| { readonly kind: "other"; readonly statement: string }

const lockShape = regex('^SELECT "pg_catalog"\\."pg_advisory_xact_lock"\\(-?[0-9]+::bigint\\)$')
const extensionShape = regex(
	'^CREATE EXTENSION IF NOT EXISTS "([a-z0-9_]+)" SCHEMA "[a-z0-9_]+" VERSION "([0-9.]+)"$'
)
const buildShape = regex(
	'^CREATE INDEX CONCURRENTLY "([^"]+)" ON "[a-z0-9_]+"\\."[a-z0-9_]+" USING '
)
const dropShape = regex('^DROP INDEX CONCURRENTLY IF EXISTS "[a-z0-9_]+"\\."([^"]+)"$')

const shapeOf = (statement: string): Shape => {
	const s = bare(statement)
	const extension = extensionShape.exec(s)
	const build = buildShape.exec(s)
	const drop = dropShape.exec(s)
	return lockShape.test(s)
		? { kind: "lock" }
		: extension !== null
			? { kind: "extension", name: extension[1], version: extension[2] }
			: build !== null
				? { kind: "build", index: build[1] }
				: drop !== null
					? { kind: "drop", index: drop[1] }
					: Str.startsWith("COMMENT ON INDEX ")(s)
						? { kind: "comment" }
						: { kind: "other", statement: s }
}

/** A migration folder's name: its ordinal, then its name. */
const folderName = regex("^[0-9]+_")

/** The name of a closed roster's names function, as an installation's folder creates it. */
const kindNames = regex('"(__kind_names_[a-z0-9]+)"')

/** The folders of the installation `schema` in `dir`'s migrations directory, in name order. */
const foldersIn = (dir: string, schema: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const names = yield* fs.readDirectory(`${dir}/migrations/${schema}`)
		return Arr.sort(
			Arr.filter(names, (n) => folderName.test(n)),
			Order.String
		)
	})

/** The text of each SQL file of `folder`, in file order. */
const folderTexts = (dir: string, schema: string, folder: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const at = `${dir}/migrations/${schema}/${folder}`
		const names = yield* fs.readDirectory(at)
		const files = Arr.sort(Arr.filter(names, Str.endsWith(".sql")), Order.String)
		return yield* Effect.forEach(files, (f) => fs.readFileString(`${at}/${f}`))
	})

/** The rows of `sql` over the case's database, each its first column as text. */
const column = (sql: string, params: ReadonlyArray<unknown>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(sql, params)
		return Arr.map(rows, ([v]) => String(v))
	})

/** The extensions the case's database holds, each `name version`, in order. */
const extensions = column(
	"SELECT extname || ' ' || extversion FROM pg_catalog.pg_extension ORDER BY 1",
	[]
)

/** The ledger's head target of `schema`, hex. */
const headTarget = (schema: string) =>
	column(
		`SELECT pg_catalog.encode("target", 'hex') FROM ${quoteIdent(schema)}.${quoteIdent(identifierOf(identity.ledgerHead()))}`,
		[]
	)

/** The ledger's run of `schema`, its targets' hex, in order. */
const runTargets = (schema: string) =>
	column(
		`SELECT pg_catalog.encode(${quoteIdent(identifierOf(identity.ledgerRunTarget()))}, 'hex') FROM ${quoteIdent(schema)}.${quoteIdent(identifierOf(identity.ledgerRun()))} ORDER BY 1`,
		[]
	)

/** The indexes of `schema`, each `name valid`, in order. */
const indexes = (schema: string) =>
	column(
		`SELECT c.relname || ' ' || i.indisvalid::text FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 ORDER BY 1`,
		[schema]
	)

/**
 * The store's entries, written by the owner as rows of live_entry: a kind by its name, coded by the roster's names
 * function the installation's folder `installed` creates; titles over Timeback's words, identifiers Timeback's.
 */
const seed = (schema: string, installed: string) =>
	Effect.gen(function* () {
		const names = Option.getOrThrow(Option.fromNullishOr(kindNames.exec(installed)?.[1]))
		const vocabulary = `ARRAY[${Arr.join(
			Arr.map(words, (w) => `'${w}'`),
			", "
		)}]::text[]`
		const word = (stride: number): string =>
			`(${vocabulary})[1 + (n * ${String(stride)}) % ${String(words.length)}]`
		yield* column(
			`INSERT INTO ${quoteIdent(schema)}."live_entry" SELECT n, (pg_catalog.array_position(${quoteIdent(schema)}.${quoteIdent(names)}(), (ARRAY['item', 'test', 'stimulus']::name[])[1 + n % 3]) - 1)::smallint, 1, CASE WHEN n % 2 = 0 THEN 'alpha ' ELSE '' END || ${word(7)} || ' ' || ${word(3)}, CASE WHEN n % 5 = 0 THEN '_test-' ELSE 'qti-' END || n FROM pg_catalog.generate_series(1, ${String(entries)}) AS g(n) RETURNING 1`,
			[]
		)
	})

/** Every call of `a` by what ended it: `answered`, or the tag of its CallError. */
const ends = (a: ServeAnswer): ReadonlyArray<string> =>
	Arr.map([a.count, a.page, a.entry], (call: CallAnswer) =>
		call.kind === "rows" ? "answered" : call.tag
	)

/** A call's rows, none where it failed. */
const rowsOf = (call: CallAnswer): ReadonlyArray<string> => (call.kind === "rows" ? call.rows : [])

/** The line migrate reports `folder` by. */
const reportOf = (stdout: string, folder: string): string =>
	Option.getOrElse(
		Arr.findFirst(Str.split(stdout, "\n"), (l) => Str.startsWith(`  ${folder}:`)(l)),
		() => `no line of ${folder} in:\n${stdout}`
	)

export const walk = (c: OldColourCase, note: (feature: OldColourFeature) => void) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const substrate = yield* Substrate
		const tree = yield* treeAt(deployedPin, [])
		const oldDir = yield* treeWorkspace(tree, "old-colour")
		yield* fs.copyFile(`${import.meta.dirname}/${childFile}`, `${oldDir}/${childFile}`)
		const old: Colour = {
			root: tree.root,
			module: `${Str.slice(tree.root.length)(oldDir)}/${childFile}`,
			dir: oldDir
		}
		const fresh: Colour = {
			root: repoRoot,
			module: `test/pg/migrate/${childFile}`,
			dir: yield* workspace("new-colour")
		}
		const name = yield* substrate.schema({ create: false, label: "old_colour" })
		const env = yield* lend(substrate, testPoolMax)

		yield* cli(old, name, ["generate"], env)
		yield* cli(old, name, ["migrate"], env)
		const installed = yield* foldersIn(old.dir, name)
		const oldTarget = yield* headTarget(name)
		const installedText = yield* Effect.forEach(installed, (f) => folderTexts(old.dir, name, f))
		yield* seed(name, Arr.join(Arr.flatten(installedText), "\n"))
		const before = yield* serve(old, name, env)
		assert.deepEqual(
			ends(before),
			["answered", "answered", "answered"],
			`the old colour answers before: ${jsonText(before)}`
		)
		assert.ok(
			rowsOf(before.count).length === 1 &&
				Number(rowsOf(before.count)[0]) >= calls.size &&
				rowsOf(before.page).length === calls.size &&
				rowsOf(before.entry).length === 1,
			`the store's answers hold entries: a count of a page or more, a full page, item ${String(calls.ident)}: ${jsonText(before)}`
		)

		yield* fs.copy(`${old.dir}/migrations`, `${fresh.dir}/migrations`)
		yield* cli(fresh, name, ["generate"], env)
		const generated = yield* foldersIn(fresh.dir, name)
		const drafted = Arr.filter(generated, (f) => !Arr.contains(installed, f))
		if (c.folder === "with a CREATE OR REPLACE after it") {
			yield* cli(fresh, name, ["generate", "--custom", "--name", "replace"], env)
		}
		const all = yield* foldersIn(fresh.dir, name)
		const custom = Arr.filter(all, (f) => !Arr.contains([...installed, ...drafted], f))
		yield* Effect.forEach(custom, (f) =>
			fs.writeFileString(`${fresh.dir}/migrations/${name}/${f}/01-replace.sql`, replaced(name))
		)
		const draftedTexts = yield* Effect.forEach(drafted, (f) => folderTexts(fresh.dir, name, f))
		const shapes = Arr.map(Arr.flatMap(Arr.flatten(draftedTexts), splitStatements), shapeOf)
		const extensionsBefore = yield* extensions
		const migrated = yield* cli(fresh, name, ["migrate", ...noLockWaitArgs("migrate")], env)
		const extensionsAfter = yield* extensions
		const run = yield* runTargets(name)
		const ix = yield* indexes(name)
		const after = yield* serve(old, name, env)
		const afterNew = yield* serve(fresh, name, env)

		assert.deepEqual(
			Arr.filter(shapes, (s) => s.kind === "other"),
			[],
			`the folders the new colour drafts, ${jsonText(drafted)}, hold only an index build's statements`
		)
		const built = Arr.flatMap(shapes, (s) => (s.kind === "build" ? [s.index] : []))
		const dropped = Arr.flatMap(shapes, (s) => (s.kind === "drop" ? [s.index] : []))
		assert.ok(
			Arr.every(dropped, (d) => Arr.contains(built, d)),
			`the folders drop only indexes they build: ${jsonText(dropped)}`
		)
		const created = Arr.flatMap(shapes, (s) => (s.kind === "extension" ? [s] : []))
		const lastExtension = Arr.findLastIndex(shapes, (s) => s.kind === "extension")
		const firstBuild = Arr.findFirstIndex(shapes, (s) => s.kind === "build")
		assert.ok(
			Option.isNone(lastExtension) ||
				Option.isNone(firstBuild) ||
				lastExtension.value < firstBuild.value,
			"the folders create every extension before their first build"
		)
		assert.ok(
			Arr.every(created, (e) => !Arr.some(extensionsBefore, Str.startsWith(`${e.name} `))),
			`the folders create only extensions the store did not hold: ${jsonText(created)} over ${jsonText(extensionsBefore)}`
		)
		assertThat(
			extensionsAfter,
			setOf([...extensionsBefore, ...Arr.map(created, (e) => `${e.name} ${e.version}`)]),
			"migrate installs each extension at the version its folder states and changes no installed extension"
		)
		assert.ok(
			Arr.every(built, (b) => Arr.contains(ix, `${b} true`)),
			`every index the folders build is valid: ${jsonText(ix)}`
		)
		for (const folder of drafted) {
			const line = reportOf(migrated, folder)
			assert.ok(Str.endsWith("; COMPATIBLE")(line), line)
		}
		assert.deepEqual(afterNew, before, "the new colour's answers are the old colour's")
		switch (c.folder) {
			case "as drafted": {
				note("the folder as drafted")
				assert.ok(
					drafted.length === 0 || Arr.every(oldTarget, (t) => Arr.contains(run, t)),
					`the run holds the old colour's target ${jsonText(oldTarget)}: ${jsonText(run)}`
				)
				assert.deepEqual(
					after,
					before,
					"the old colour is admitted and answers as before across the compatible folders"
				)
				return
			}
			case "with a CREATE OR REPLACE after it": {
				note("the folder with a CREATE OR REPLACE after it")
				const line = reportOf(migrated, Arr.join(custom, ""))
				assert.ok(Str.includes("; BREAKING at 01-replace.sql statement 1 (replace:")(line), line)
				assert.deepEqual(run, [], "a breaking folder empties the run")
				assert.deepEqual(
					ends(after),
					["stale", "stale", "stale"],
					"the old colour is refused across the breaking folder"
				)
				return
			}
		}
	})
