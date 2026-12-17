/**
 * Pure unit properties for `-- grizzle: no-transaction` SQL parsing (`parseConcurrentIndexCreate`) and
 * transactional/non-transactional file segmentation (`partitionOnlineFiles`) in `packages/cli/src/apply.ts`.
 *
 * Oracle: PostgreSQL's `CREATE [UNIQUE] INDEX CONCURRENTLY` identifier quoting/folding rules and exact order-preserving
 * run-length segmentation of migration folder files.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	noTransactionHeader,
	parseConcurrentIndexCreate,
	partitionOnlineFiles
} from "#cli/apply.ts"

const identAlphabet = ["a", "b", "c", "X", "Z", "0", "9", "_", "$", '"'] as const

const identGen: Gen<string> = (source) => {
	const len = source.draw(int(1, 16))
	const parts: Array<string> = []
	for (let i = 0; i < len; i += 1) {
		parts.push(source.draw(element(identAlphabet)))
	}
	return Arr.join(parts, "")
}

const unquotedIdentGen: Gen<string> = (source) => {
	const head = source.draw(element(["a", "b", "Z", "_"] as const))
	const len = source.draw(int(0, 10))
	const parts: Array<string> = [head]
	for (let i = 0; i < len; i += 1) {
		parts.push(source.draw(element(["a", "B", "0", "7", "_"] as const)))
	}
	return Arr.join(parts, "")
}

const quoteIdent = (name: string): string => `"${Str.replaceAll('"', '""')(name)}"`

interface CreateIndexCase {
	readonly unique: boolean
	readonly ifNotExists: boolean
	readonly only: boolean
	readonly quoted: boolean
	readonly header: boolean
	readonly indexName: string
	readonly schemaName: string
	readonly tableName: string
}

const createIndexCaseGen: Gen<CreateIndexCase> = (source) => {
	const quoted = source.draw(boolean)
	const idGen = quoted ? identGen : unquotedIdentGen
	return {
		unique: source.draw(boolean),
		ifNotExists: source.draw(boolean),
		only: source.draw(boolean),
		quoted,
		header: source.draw(boolean),
		indexName: source.draw(idGen),
		schemaName: source.draw(idGen),
		tableName: source.draw(idGen)
	}
}

type ParseSituation =
	| "quoted identifiers"
	| "unquoted lowercase-folded identifiers"
	| "unique index"

/** Every valid `CREATE [UNIQUE] INDEX CONCURRENTLY` statement round-trips its exact index and table identifiers. */
export const parseConcurrentIndexCreateRoundTripsIdentifiers = property.explore(
	createIndexCaseGen,
	{
		needs: {},
		situations: [
			"quoted identifiers",
			"unquoted lowercase-folded identifiers",
			"unique index"
		] satisfies ReadonlyArray<Reached<ParseSituation>>,
		check: (_, c: Case<ParseSituation>) => (input) =>
			Effect.sync(() => {
				if (input.quoted) {
					c.note("quoted identifiers")
				} else {
					c.note("unquoted lowercase-folded identifiers")
				}
				if (input.unique) {
					c.note("unique index")
				}
				const fmt = (s: string) => (input.quoted ? quoteIdent(s) : s)
				const expected = (s: string) => (input.quoted ? s : Str.toLowerCase(s))
				const sql = Arr.join(
					[
						input.header ? noTransactionHeader : "",
						"CREATE ",
						input.unique ? "UNIQUE " : "",
						"INDEX CONCURRENTLY ",
						input.ifNotExists ? "IF NOT EXISTS " : "",
						fmt(input.indexName),
						" ON ",
						input.only ? "ONLY " : "",
						fmt(input.schemaName),
						".",
						fmt(input.tableName),
						' USING gin ("titleFolded" __grizzle__shared__extensions.gin_trgm_ops) WITH (fastupdate = off);\n'
					],
					""
				)
				assert.deepEqual(parseConcurrentIndexCreate(sql), {
					kind: "createIndexConcurrently",
					indexName: expected(input.indexName),
					tableSchema: expected(input.schemaName),
					tableName: expected(input.tableName)
				})
				assert.equal(
					parseConcurrentIndexCreate(`${noTransactionHeader}CREATE INDEX "a" ON "s"."t" ("c");`)
						.kind,
					"other"
				)
				assert.equal(
					parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX CONCURRENTLY "s"."a";`).kind,
					"other"
				)
				assert.equal(
					parseConcurrentIndexCreate(`${noTransactionHeader}CREATE INDEX CONCURRENTLY "a" ON "t";`)
						.kind,
					"malformed"
				)
				assert.equal(
					parseConcurrentIndexCreate(
						`${noTransactionHeader}CREATE INDEX CONCURRENTLY "unterminated`
					).kind,
					"malformed"
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL CREATE [UNIQUE] INDEX CONCURRENTLY identifier quoting and lowercase folding"
		},
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: "name += '\"'",
				replacement: 'name += ""',
				why: "Escaped double quotes inside a quoted PostgreSQL identifier are dropped instead of unescaped."
			}
		]
	}
)

const fileFlagsGen: Gen<ReadonlyArray<boolean>> = array(boolean, { min: 1, max: 12 })

type PartitionSituation = "ends with tx" | "ends with noTx" | "mixed alternating"

/** `partitionOnlineFiles` preserves exact file order and yields maximal transactional runs separated by noTx files. */
export const partitionOnlineFilesPreservesOrderAndBoundaries = property.explore(fileFlagsGen, {
	needs: {},
	situations: ["ends with tx", "ends with noTx", "mixed alternating"] satisfies ReadonlyArray<
		Reached<PartitionSituation>
	>,
	check: (_, c: Case<PartitionSituation>) => (flags) =>
		Effect.sync(() => {
			const files = Arr.map(flags, (isNoTx, idx) => ({
				file: `${Str.padStart(3, "0")(String(idx + 1))}.sql`,
				text: isNoTx
					? `${noTransactionHeader}CREATE INDEX CONCURRENTLY "i${String(idx)}" ON "s"."t" ("c");\n`
					: `SELECT ${String(idx)};\n`,
				digest: Str.padStart(64, "0")(String(idx))
			}))
			const lastFlag = flags[flags.length - 1]
			if (lastFlag === true) {
				c.note("ends with noTx")
			} else if (lastFlag === false) {
				c.note("ends with tx")
			}
			if (Arr.some(flags, (b) => b) && Arr.some(flags, (b) => !b)) {
				c.note("mixed alternating")
			}
			const { preSegments, finalTxFiles } = partitionOnlineFiles(files)
			const flattened = [
				...Arr.flatMap(preSegments, (seg) => (seg.kind === "tx" ? seg.files : [seg.file])),
				...finalTxFiles
			]
			assert.deepEqual(flattened, files, "flattening segments must equal original files in order")
			for (const f of finalTxFiles) {
				assert.ok(!Str.startsWith(noTransactionHeader)(f.text), "finalTxFiles holds only tx files")
			}
			for (const [idx, seg] of preSegments.entries()) {
				if (seg.kind === "noTx") {
					assert.ok(
						Str.startsWith(noTransactionHeader)(seg.file.text),
						"noTx segment holds a no-transaction file"
					)
				} else {
					for (const f of seg.files) {
						assert.ok(
							!Str.startsWith(noTransactionHeader)(f.text),
							"tx segment holds only tx files"
						)
					}
					const next = preSegments[idx + 1]
					assert.ok(next?.kind === "noTx", "every pre-final tx segment is followed by a noTx file")
				}
			}
		}),
	oracle: {
		kind: "specification",
		name: "order-preserving run-length partitioning of transactional and -- grizzle: no-transaction files"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: 'if (Option.isSome(tail) && tail.value.kind === "tx") {',
			replacement: "if (false) {",
			why: "Trailing transactional files would commit outside the final atomic history transaction."
		}
	]
})
