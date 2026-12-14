/** What the property of file-parts.test.ts reads: its cases, the layouts it writes and its oracles. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { parseRolePrefix } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { parseFolderName } from "#compiler/deploy/render/folder.ts"
import { findMarkers, placeholderMarker } from "#compiler/deploy/render/markers.ts"
import { generatedFileMaxBytes, laidOut, laidOutFiles } from "#compiler/deploy/render/parts.ts"
import { manifestFileName } from "#compiler/deploy/snapshot/types.ts"
import { ledgerFilesTableName, ledgerTableName } from "#compiler/physical/ddl/ledger.ts"
import { placeholderToken } from "#compiler/sql/print.ts"
import { defineConfig } from "#index.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import { freshDatabase } from "#test/support/pg.ts"
import { shopV1, shopV2 } from "#test/support/pg/cli/fixture.ts"
import {
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	workspace
} from "#test/support/pg/cli/support.ts"
import {
	placedIn,
	prefixBytesOf,
	type WalkSpace,
	walkSpaceOf
} from "#test/support/pg/migrate-env/role-space.ts"
import { connect, ownerCredentials } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A case: the bound, in bytes, its parted directory's files are laid out under. */
interface PartsCase {
	readonly bound: number
}

export type PartsFeature =
	| "a SQL file in parts"
	| "manifest.json in parts"
	| "meta.json in parts"
	| "a file whole beside one in parts"

/**
 * The bounds a case lays its files out under: a code point's longest UTF-8, the least partsOf takes, so every file is
 * in parts cut between code points; a bound cutting most lines short, at an odd byte; one past meta.json's size and
 * short of the larger files', so a file is whole beside one in parts; and one past every file of the shop but its
 * manifest.
 */
const bounds = [4, 97, 2048, 65_536] as const

export const partsSpace = finite<PartsCase>((source) => ({ bound: source.draw(element(bounds)) }))

/** The files of `directory` a reader reads laid out (deploy/render/parts.ts): what `pick` keeps of its entries' files. */
const laidOutIn = (directory: string, pick: (name: string) => boolean) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(directory)
		const files = laidOutFiles(entries)
		assert.ok(files.ok, `the entries of ${directory} lay out files`)
		return Arr.filter(files.value, (f) => pick(f.name))
	})

/** The migration folders among a schema directory's entries, in name order: each entry named as a folder is. */
const migrationFolders = (entries: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.sort(
		Arr.filter(entries, (entry) => parseFolderName(entry) !== undefined),
		Order.String
	)

/** The laid-out files of a schema's directory: its manifest.json, and every file of every migration folder. */
const schemaFiles = (schemaDir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const top = yield* laidOutIn(schemaDir, (name) => name === manifestFileName)
		const entries = yield* fs.readDirectory(schemaDir)
		const folders = migrationFolders(entries)
		const inner = yield* Effect.forEach(folders, (folder) =>
			Effect.map(
				laidOutIn(`${schemaDir}/${folder}`, () => true),
				Arr.map((f) => ({ directory: `${schemaDir}/${folder}`, file: f }))
			)
		)
		return [...Arr.map(top, (f) => ({ directory: schemaDir, file: f })), ...Arr.flatten(inner)]
	})

/**
 * Every laid-out file of the schema's directory written again as generate writes it under `bound`: its text, its
 * entries joined in order, laid out by laidOut under the bound, the old entries removed first. The parts each part
 * count, by file name.
 */
const layOut = (schemaDir: string, bound: number) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const files = yield* schemaFiles(schemaDir)
		return yield* Effect.forEach(files, ({ directory, file }) =>
			Effect.gen(function* () {
				const texts = yield* Effect.forEach(file.entries, (entry) =>
					fs.readFileString(`${directory}/${entry}`)
				)
				for (const entry of file.entries) {
					yield* fs.remove(`${directory}/${entry}`)
				}
				const parts = laidOut(file.name, chunked(Arr.join(texts, "")), bound)
				for (const part of parts) {
					yield* fs.writeFileString(`${directory}/${part.entry}`, joined(part.text))
				}
				return { name: file.name, parts: parts.length }
			})
		)
	})

/** Every entry of the schema's directory's laid-out files, each with its bytes. */
const entrySizes = (schemaDir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const files = yield* schemaFiles(schemaDir)
		return yield* Effect.forEach(
			Arr.flatMap(files, ({ directory, file }) =>
				Arr.map(file.entries, (entry) => `${directory}/${entry}`)
			),
			(path) => Effect.map(fs.readFileString(path), (text) => ({ path, bytes: utf8Length(text) }))
		)
	})

/** The reviewer resolves every placeholder of the folder and deletes its marker lines, as workflow.fixtures.ts does. */
const reviewed = (folderDir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(folderDir)
		const files = Arr.sort(Arr.filter(entries, Str.endsWith(".sql")), Order.String)
		for (const file of files) {
			const path = `${folderDir}/${file}`
			const text = yield* fs.readFileString(path)
			const done = Str.replaceAll(
				placeholderToken,
				"3"
			)(
				Arr.join(
					Arr.filter(Str.split(text, "\n"), (l) => !Str.startsWith(placeholderMarker)(l)),
					"\n"
				)
			)
			yield* fs.writeFileString(path, done)
			assert.deepEqual(findMarkers(done), [], `${file} reviewed`)
		}
	})

/** A copy of the directory `from` at `to`, every file and directory under it. */
const copied = (from: string, to: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		if (yield* fs.exists(to)) {
			yield* fs.remove(to, { recursive: true })
		}
		yield* fs.copy(from, to)
	})

/**
 * A ledger table's rows as JSON texts, sorted, each without its instant columns, which two installations applying the
 * same folders at different moments differ by.
 */
const ledgerRowsSql = (schema: string, table: string): string => {
	const at = `${quoteIdent(schema)}.${quoteIdent(table)}`
	return `SELECT (pg_catalog.to_jsonb(t) - ARRAY(SELECT a.attname::text FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = '${at}'::pg_catalog.regclass AND a.attnum > 0 AND a.atttypid IN ('pg_catalog.timestamptz'::pg_catalog.regtype, 'pg_catalog.timestamp'::pg_catalog.regtype)))::text FROM ${at} AS t ORDER BY 1`
}

/** The installation's ledger, in its internals schema, and its customers, as its database's owner reads them. */
const installed = (w: WalkSpace) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const owner = yield* connect(substrate.cluster, {
			database: w.database,
			credentials: ownerCredentials(substrate.cluster),
			label: "file parts"
		})
		const rows = (sql: string) =>
			Effect.map(
				owner.queryValues(sql, []),
				Arr.map((row) => Arr.map(row, String))
			)
		return {
			folders: yield* rows(ledgerRowsSql(internalsSchema(parsedKey(w.schema)), ledgerTableName)),
			files: yield* rows(ledgerRowsSql(internalsSchema(parsedKey(w.schema)), ledgerFilesTableName)),
			head: yield* rows(
				ledgerRowsSql(internalsSchema(parsedKey(w.schema)), identifierOf(identity.ledgerHead()))
			),
			customers: yield* rows(
				`SELECT pg_catalog.to_jsonb(c)::text FROM ${quoteIdent(w.schema)}.customer AS c ORDER BY 1`
			)
		}
	})

/** Two customers, written by the database's owner into the installation's Customer at version 1. */
const customersSql = (schema: string): string =>
	`INSERT INTO ${quoteIdent(schema)}.customer (id, name) VALUES ('00000000-0000-4000-8000-000000000001', 'ada'), ('00000000-0000-4000-8000-000000000002', 'grace')`

export const partsCase = (p: PartsCase, c: Case<PartsFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const parted = yield* walkSpaceOf({ kind: "prefixed", bytes: "short" }, "fpp")
			/** The whole layout's installation: the same schema under a prefix of its own, in a database of its own. */
			const wholeAllocation = yield* substrate.schema({ create: false, label: "fpw" })
			const wholePrefix = parseRolePrefix(wholeAllocation)
			assert.ok(wholePrefix.ok, "the allocation is a role prefix")
			const wholeDatabase = yield* freshDatabase(substrate.cluster)
			const whole: WalkSpace = {
				kind: "prefixed",
				prefix: wholePrefix.value,
				database: wholeDatabase,
				schema: parted.schema
			}
			/** The longer of the two prefixes, each an allocation of its own. */
			const rolePrefixBytes = Arr.reduce([parted, whole], 0, (most, w) =>
				Math.max(most, prefixBytesOf(w))
			)

			const partedDir = yield* workspace("parted")
			const wholeDir = yield* workspace("whole")
			const schemaDir = (dir: string) => `${dir}/migrations/${parted.schema}`
			const configOf = (w: WalkSpace, version: 1 | 2) => {
				const shop = version === 1 ? shopV1(w.schema, "full") : shopV2(w.schema, "full")
				return defineConfig({
					installations: {
						[parsedKey(w.schema)]: () =>
							Promise.resolve({ schema: shop.schema, logins: [shop.server] })
					},
					migrations: "migrations",
					rolePrefixBytes,
					planAdvice: "pinned",
					connection: Effect.succeed({
						...connectionOf(substrate.cluster, ownerOn(substrate.cluster, w.database)),
						...placedIn(w)
					})
				})
			}
			const run = (dir: string, w: WalkSpace, version: 1 | 2, command: string) =>
				Effect.map(
					cliOver(dir, configOf(w, version), [command, configName, ...noLockWaitArgs(command)]),
					(ran) => {
						assert.equal(
							ran.code,
							0,
							`${dir}: grizzle ${command} at version ${String(version)}: ${ran.stderr}`
						)
						return ran
					}
				)
			const noteParts = (
				laid: ReadonlyArray<{ readonly name: string; readonly parts: number }>
			) => {
				const inParts = Arr.filter(laid, (f) => f.parts > 1)
				if (Arr.some(inParts, (f) => Str.endsWith(".sql")(f.name))) {
					c.note("a SQL file in parts")
				}
				if (Arr.some(inParts, (f) => f.name === manifestFileName)) {
					c.note("manifest.json in parts")
				}
				if (Arr.some(inParts, (f) => f.name === "meta.json")) {
					c.note("meta.json in parts")
				}
				if (inParts.length > 0 && inParts.length < laid.length) {
					c.note("a file whole beside one in parts")
				}
			}
			/** The parted directory laid out under the case's bound, the whole one a copy of it laid out whole. */
			const split = Effect.gen(function* () {
				yield* copied(`${partedDir}/migrations`, `${wholeDir}/migrations`)
				yield* layOut(schemaDir(wholeDir), generatedFileMaxBytes)
				const laid = yield* layOut(schemaDir(partedDir), p.bound)
				noteParts(laid)
				for (const entry of yield* entrySizes(schemaDir(partedDir))) {
					assert.ok(
						entry.bytes <= p.bound,
						`${entry.path} is within the bound, ${String(p.bound)} bytes`
					)
				}
			})
			yield* run(partedDir, parted, 1, "generate")
			yield* split
			yield* run(partedDir, parted, 1, "check")
			for (const [dir, w] of [
				[partedDir, parted],
				[wholeDir, whole]
			] as const) {
				yield* run(dir, w, 1, "migrate")
				const owner = yield* connect(substrate.cluster, {
					database: w.database,
					credentials: ownerCredentials(substrate.cluster),
					label: "customers"
				})
				yield* owner.query(customersSql(w.schema), [])
			}
			yield* run(partedDir, parted, 2, "generate")
			const fs = yield* FileSystem.FileSystem
			const entries = yield* fs.readDirectory(schemaDir(partedDir))
			const folders = migrationFolders(entries)
			assert.equal(
				folders.length,
				2,
				"generate over the parted directory drafts version 2's folder"
			)
			yield* reviewed(`${schemaDir(partedDir)}/${Arr.getUnsafe(folders, 1)}`)
			yield* split
			yield* run(partedDir, parted, 2, "check")
			for (const [dir, w] of [
				[partedDir, parted],
				[wholeDir, whole]
			] as const) {
				yield* run(dir, w, 2, "migrate")
				yield* run(dir, w, 2, "drift")
			}
			const fromParts = yield* installed(parted)
			const fromWhole = yield* installed(whole)
			assert.deepEqual(
				fromParts,
				fromWhole,
				"the parted directory installs exactly what the whole one does"
			)
			assertThat(
				fromParts.customers,
				setOf([
					['{"id": "00000000-0000-4000-8000-000000000001", "name": "ada", "tier": 3}'],
					['{"id": "00000000-0000-4000-8000-000000000002", "name": "grace", "tier": 3}']
				]),
				"the customers written at version 1 are carried, each its tier the reviewed value"
			)
			const again = yield* run(partedDir, parted, 2, "migrate")
			assert.equal(again.code, 0, "migrate again")
			const afterAgain = yield* installed(parted)
			assert.deepEqual(afterAgain, fromParts, "migrate again over the parts applies nothing")
			for (const [dir, w] of [
				[partedDir, parted],
				[wholeDir, whole]
			] as const) {
				yield* run(dir, w, 2, "uninstall")
			}
		})
	)
