/**
 * Pure unit properties for `-- grizzle: no-transaction` SQL parsing (`parseConcurrentIndexCreate`),
 * transactional/non-transactional file segmentation (`partitionOnlineFiles`) in `packages/cli/src/apply.ts`, and
 * `migrate new`'s `--contract` flag parsing in `packages/cli/src/command.ts`.
 *
 * Oracle: PostgreSQL's `CREATE [UNIQUE] INDEX CONCURRENTLY` and `DROP INDEX CONCURRENTLY [IF EXISTS]` identifier
 * quoting/folding rules, exact order-preserving run-length segmentation of migration folder files, and the engine
 * protocol's `Authorization.contract` wire spelling.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	emptyGuardTablesInSql,
	newTransactionHeader,
	noTransactionHeader,
	parseAddForeignKeyNotValid,
	parseConcurrentIndexCreate,
	parsePreFinalDdl,
	partitionOnlineFiles,
	verifyOnlineFolderResumable
} from "#cli/apply.ts"
import { parseCommand } from "#cli/command.ts"
import { OnlineFolderUnresumable } from "#cli/errors.ts"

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
				assert.deepEqual(
					parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX CONCURRENTLY "s"."a";`),
					{ kind: "dropIndexConcurrently", indexSchema: "s", indexName: "a" }
				)
				assert.equal(
					parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX "s"."a";`).kind,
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
			replacement: 'if (Option.isSome(tail) && tail.value.kind === "tx" && segments.length < 0) {',
			why: "Trailing transactional files would commit outside the final atomic history transaction."
		}
	]
})

interface DropIndexCase {
	readonly ifExists: boolean
	readonly quoted: boolean
	readonly header: boolean
	readonly schemaName: string
	readonly indexName: string
}

const dropIndexCaseGen: Gen<DropIndexCase> = (source) => {
	const quoted = source.draw(boolean)
	const idGen = quoted ? identGen : unquotedIdentGen
	return {
		ifExists: source.draw(boolean),
		quoted,
		header: source.draw(boolean),
		schemaName: source.draw(idGen),
		indexName: source.draw(idGen)
	}
}

type DropParseSituation =
	| "quoted identifiers"
	| "unquoted lowercase-folded identifiers"
	| "if exists"

/** Every valid `DROP INDEX CONCURRENTLY [IF EXISTS]` statement round-trips its exact schema and index identifiers. */
export const parseConcurrentIndexDropRoundTripsIdentifiers = property.explore(dropIndexCaseGen, {
	needs: {},
	situations: [
		"quoted identifiers",
		"unquoted lowercase-folded identifiers",
		"if exists"
	] satisfies ReadonlyArray<Reached<DropParseSituation>>,
	check: (_, c: Case<DropParseSituation>) => (input) =>
		Effect.sync(() => {
			if (input.quoted) {
				c.note("quoted identifiers")
			} else {
				c.note("unquoted lowercase-folded identifiers")
			}
			if (input.ifExists) {
				c.note("if exists")
			}
			const fmt = (s: string) => (input.quoted ? quoteIdent(s) : s)
			const expected = (s: string) => (input.quoted ? s : Str.toLowerCase(s))
			const sql = Arr.join(
				[
					input.header ? noTransactionHeader : "",
					"DROP INDEX CONCURRENTLY ",
					input.ifExists ? "IF EXISTS " : "",
					fmt(input.schemaName),
					".",
					fmt(input.indexName),
					";\n"
				],
				""
			)
			assert.deepEqual(parseConcurrentIndexCreate(sql), {
				kind: "dropIndexConcurrently",
				indexSchema: expected(input.schemaName),
				indexName: expected(input.indexName)
			})
			assert.equal(
				parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX "s"."a";`).kind,
				"other"
			)
			assert.equal(
				parseConcurrentIndexCreate(`${noTransactionHeader}DROP TABLE "s"."a";`).kind,
				"other"
			)
			assert.equal(
				parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX CONCURRENTLY "a";`).kind,
				"malformed"
			)
			assert.equal(
				parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX CONCURRENTLY IF "s"."a";`)
					.kind,
				"malformed"
			)
			assert.equal(
				parseConcurrentIndexCreate(`${noTransactionHeader}DROP INDEX CONCURRENTLY "unterminated`)
					.kind,
				"malformed"
			)
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL DROP INDEX CONCURRENTLY [IF EXISTS] identifier quoting and lowercase folding"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: 'const afterDrop = matchSqlKeyword(sql, 0, "DROP")',
			replacement: 'const afterDrop = matchSqlKeyword(sql, 0, "NEVER")',
			why: "DROP INDEX CONCURRENTLY files would fall through to other instead of validated idempotent online drop."
		}
	]
})

interface ContractFlagCase {
	readonly contract: boolean
	readonly withDrop: boolean
	readonly withStep: boolean
	readonly contractFirst: boolean
}

const contractFlagBox = finite<ContractFlagCase>((source) => ({
	contract: source.draw(boolean),
	withDrop: source.draw(boolean),
	withStep: source.draw(boolean),
	contractFirst: source.draw(boolean)
}))

type ContractFlagSituation = "expand-only default" | "explicit --contract"

/** `grizzle migrate new` and `grizzle plan` both default `authorization.contract` to `false`, accept `--contract` and `--step`, and refuse malformed flags (`--contract=<value>`, unknown flags, or `--contract` on `generate`). */
export const migrateNewContractFlagDefaultsToExpandOnly = property.exhaust(contractFlagBox, {
	needs: {},
	situations: ["expand-only default", "explicit --contract"] satisfies ReadonlyArray<
		Reached<ContractFlagSituation>
	>,
	box: "(contract: false | true) x (withDrop: false | true) x (withStep: false | true) x (contractFirst: false | true)",
	check: (_, c: Case<ContractFlagSituation>) => (input) =>
		Effect.sync(() => {
			c.note(input.contract ? "explicit --contract" : "expand-only default")
			const otherFlags = [
				...(input.withDrop ? ["--drop", "Shop.Old"] : []),
				...(input.withStep ? ["--step", "Shop=step.ts"] : [])
			]
			const flags = input.contract
				? input.contractFirst
					? ["--contract", ...otherFlags]
					: [...otherFlags, "--contract"]
				: otherFlags
			const parsed = parseCommand(["migrate", "new", "grizzle.config.ts", "expand_step", ...flags])
			assert.ok(
				parsed.kind === "command" && parsed.command.kind === "migrateNew",
				"migrate new arguments parse cleanly"
			)
			assert.equal(
				parsed.command.declared.authorization.contract,
				input.contract,
				"migrate new authorization.contract matches --contract flag presence"
			)
			const parsedPlan = parseCommand(["plan", "grizzle.config.ts", ...flags])
			assert.ok(
				parsedPlan.kind === "command" && parsedPlan.command.kind === "plan",
				"plan accepts the same --contract and --step flags as migrate new"
			)
			assert.equal(
				parsedPlan.command.declared.authorization.contract,
				input.contract,
				"plan authorization.contract matches --contract flag presence"
			)
			assert.deepEqual(
				parsedPlan.command.steps,
				parsed.command.steps,
				"plan parses the same --step arguments as migrate new"
			)
			const wire = requestLine({
				kind: "migrateNew",
				installations: [
					{
						installed: {
							input: "{}",
							history: { kind: "fresh" },
							planAdvice: "off",
							installer: "managedAdministrator"
						},
						folder: "1_expand_step",
						retirePredecessor: { kind: "none" },
						steps: []
					}
				],
				authorization: parsed.command.declared.authorization
			})
			assert.ok(
				Str.includes(`"authorization":{"contract":${input.contract ? "true" : "false"},`)(wire),
				`protocol wire text carries canonical contract boolean: ${wire}`
			)
			const planWire = requestLine({
				kind: "plan",
				installations: [
					{
						installed: {
							input: "{}",
							history: { kind: "fresh" },
							planAdvice: "off",
							installer: "managedAdministrator"
						},
						retirePredecessor: { kind: "none" },
						steps: []
					}
				],
				authorization: parsedPlan.command.declared.authorization
			})
			assert.ok(
				Str.includes(`"authorization":{"contract":${input.contract ? "true" : "false"},`)(
					planWire
				) && Str.includes(`"steps":[]`)(planWire),
				`plan wire text carries canonical contract boolean and steps: ${planWire}`
			)
			assert.equal(
				parseCommand(["migrate", "new", "grizzle.config.ts", "x", "--contract=true"]).kind,
				"malformed"
			)
			assert.equal(parseCommand(["plan", "grizzle.config.ts", "--contract=true"]).kind, "malformed")
			assert.equal(
				parseCommand(["plan", "grizzle.config.ts", "--step", "missing_equals"]).kind,
				"malformed"
			)
			assert.equal(parseCommand(["plan", "grizzle.config.ts", "--bogus"]).kind, "malformed")
			assert.equal(parseCommand(["generate", "grizzle.config.ts", "--contract"]).kind, "malformed")
		}),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/command.ts --contract and --step flags on migrate new and plan, and packages/text/src/protocol.ts"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/command.ts",
			original: '\t\tif (arg === "--contract") {',
			replacement: "\t\tif (false) {",
			why: "Passing --contract to grizzle migrate new or grizzle plan would be rejected as an unknown flag."
		},
		{
			file: "packages/cli/src/command.ts",
			original:
				'\t\t\t\t\t\tcommand: { kind: "plan", config, declared: read.declared, steps: stepped.steps }',
			replacement:
				'\t\t\t\t\t\tcommand: { kind: "plan", config, declared: read.declared, steps: [] }',
			why: "Passing --step to grizzle plan would drop parsed steps instead of carrying them into command.steps."
		}
	]
})

interface AddFkNotValidCase {
	readonly header: boolean
	readonly quoted: boolean
	readonly columnCount: number
	readonly onDeleteCascade: boolean
	readonly period: boolean
	readonly tableSchema: string
	readonly tableName: string
	readonly constraintName: string
	readonly refSchema: string
	readonly refTable: string
	readonly localCols: Arr.NonEmptyReadonlyArray<string>
	readonly refCols: Arr.NonEmptyReadonlyArray<string>
}

const addFkNotValidCaseGen: Gen<AddFkNotValidCase> = (source) => {
	const quoted = source.draw(boolean)
	const idGen = quoted ? identGen : unquotedIdentGen
	const columnCount = source.draw(int(1, 3))
	const period = source.draw(boolean)
	const firstLocal = source.draw(idGen)
	const firstRef = source.draw(idGen)
	const restLocal: Array<string> = []
	const restRef: Array<string> = []
	for (let i = 1; i < columnCount; i += 1) {
		restLocal.push(source.draw(idGen))
		restRef.push(source.draw(idGen))
	}
	return {
		header: source.draw(boolean),
		quoted,
		columnCount,
		onDeleteCascade: period ? false : source.draw(boolean),
		period,
		tableSchema: source.draw(idGen),
		tableName: source.draw(idGen),
		constraintName: source.draw(idGen),
		refSchema: source.draw(idGen),
		refTable: source.draw(idGen),
		localCols: [firstLocal, ...restLocal],
		refCols: [firstRef, ...restRef]
	}
}

type AddFkSituation = "plain FK" | "cascade FK" | "period deferred FK"

/** Every valid `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` statement round-trips its exact catalog metadata. */
export const parseAddForeignKeyNotValidRoundTripsMetadata = property.explore(addFkNotValidCaseGen, {
	needs: {},
	situations: ["plain FK", "cascade FK", "period deferred FK"] satisfies ReadonlyArray<
		Reached<AddFkSituation>
	>,
	check: (_, c: Case<AddFkSituation>) => (input) =>
		Effect.sync(() => {
			if (input.period) {
				c.note("period deferred FK")
			} else if (input.onDeleteCascade) {
				c.note("cascade FK")
			} else {
				c.note("plain FK")
			}
			const fmt = (s: string) => (input.quoted ? quoteIdent(s) : s)
			const expected = (s: string) => (input.quoted ? s : Str.toLowerCase(s))
			const fmtCols = (cols: ReadonlyArray<string>) =>
				Arr.join(
					Arr.map(cols, (col, i) =>
						input.period && i === cols.length - 1 ? `PERIOD ${fmt(col)}` : fmt(col)
					),
					", "
				)
			const tail = input.period
				? " DEFERRABLE INITIALLY DEFERRED NOT VALID"
				: input.onDeleteCascade
					? " ON DELETE CASCADE NOT VALID"
					: " NOT VALID"
			const sql = `${input.header ? newTransactionHeader : ""}ALTER TABLE ${fmt(input.tableSchema)}.${fmt(input.tableName)} ADD CONSTRAINT ${fmt(input.constraintName)} FOREIGN KEY (${fmtCols(input.localCols)}) REFERENCES ${fmt(input.refSchema)}.${fmt(input.refTable)} (${fmtCols(input.refCols)})${tail};\n`
			assert.deepEqual(parseAddForeignKeyNotValid(sql), {
				kind: "addForeignKeyNotValid",
				tableSchema: expected(input.tableSchema),
				tableName: expected(input.tableName),
				constraintName: expected(input.constraintName),
				columns: Arr.map(input.localCols, expected),
				refSchema: expected(input.refSchema),
				refTable: expected(input.refTable),
				refColumns: Arr.map(input.refCols, expected),
				onDeleteCascade: input.onDeleteCascade,
				deferrable: input.period,
				initiallyDeferred: input.period,
				period: input.period
			})
			assert.equal(
				parseAddForeignKeyNotValid(
					'ALTER TABLE "S"."C" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "S"."P" ("id");'
				).kind,
				"other",
				"validated FK without NOT VALID is not matched"
			)
			assert.equal(
				parseAddForeignKeyNotValid(
					'ALTER TABLE "S"."C" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "S"."P" ("id") NOT VALID; SELECT 1;'
				).kind,
				"other",
				"multi-statement file is not matched"
			)
			assert.equal(
				parseAddForeignKeyNotValid('ALTER TABLE "S"."C" VALIDATE CONSTRAINT "fk";').kind,
				"other",
				"VALIDATE CONSTRAINT is not matched"
			)
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL ALTER TABLE ADD CONSTRAINT FOREIGN KEY NOT VALID structured parser"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: '\tconst afterNot = matchSqlKeyword(sql, cursor, "NOT")',
			replacement: '\tconst afterNot = matchSqlKeyword(sql, cursor, "NEVER")',
			why: "ADD CONSTRAINT FOREIGN KEY NOT VALID files would fall through to other and fail duplicate_object on retry."
		}
	]
})

type FileHeaderKind = "plain" | "noTx" | "newTx"

const headerKindsGen: Gen<ReadonlyArray<FileHeaderKind>> = array(
	element(["plain", "noTx", "newTx"] as const),
	{ min: 1, max: 12 }
)

type MultiTxSituation = "consecutive newTx segments" | "mixed noTx and newTx"

/** `partitionOnlineFiles` splits consecutive transactional runs cleanly at every `-- grizzle: new-transaction` header. */
export const partitionOnlineFilesSplitsNewTransactionBoundaries = property.explore(headerKindsGen, {
	needs: {},
	situations: ["consecutive newTx segments", "mixed noTx and newTx"] satisfies ReadonlyArray<
		Reached<MultiTxSituation>
	>,
	check: (_, c: Case<MultiTxSituation>) => (kinds) =>
		Effect.sync(() => {
			const files = Arr.map(kinds, (kind, idx) => ({
				file: `${Str.padStart(3, "0")(String(idx + 1))}.sql`,
				text:
					kind === "noTx"
						? `${noTransactionHeader}CREATE INDEX CONCURRENTLY "i${String(idx)}" ON "s"."t" ("c");\n`
						: kind === "newTx"
							? `${newTransactionHeader}ALTER TABLE "s"."t" VALIDATE CONSTRAINT "fk_${String(idx)}";\n`
							: `SELECT ${String(idx)};\n`,
				digest: Str.padStart(64, "0")(String(idx))
			}))
			if (Arr.some(kinds, (k) => k === "newTx") && Arr.some(kinds, (k) => k === "plain")) {
				c.note("consecutive newTx segments")
			}
			if (Arr.some(kinds, (k) => k === "noTx") && Arr.some(kinds, (k) => k === "newTx")) {
				c.note("mixed noTx and newTx")
			}
			const { preSegments, finalTxFiles } = partitionOnlineFiles(files)
			const allSegments = [
				...preSegments,
				...(Arr.isReadonlyArrayNonEmpty(finalTxFiles)
					? [{ kind: "tx" as const, files: finalTxFiles }]
					: [])
			]
			const flattened = Arr.flatMap(allSegments, (seg) =>
				seg.kind === "tx" ? seg.files : [seg.file]
			)
			assert.deepEqual(flattened, files, "flattening preserves exact file list and order")
			for (const seg of allSegments) {
				if (seg.kind === "noTx") {
					assert.ok(Str.startsWith(noTransactionHeader)(seg.file.text))
				} else {
					for (const [pos, f] of seg.files.entries()) {
						assert.ok(!Str.startsWith(noTransactionHeader)(f.text))
						if (pos > 0) {
							assert.ok(
								!Str.startsWith(newTransactionHeader)(f.text),
								"new-transaction header only appears on the first file of a tx segment"
							)
						}
					}
				}
			}
		}),
	oracle: {
		kind: "specification",
		name: "order-preserving partitioning across plain, -- grizzle: no-transaction, and -- grizzle: new-transaction files"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: "\t\t} else if (isNewTransactionFile(file)) {",
			replacement: "\t\t} else if (false) {",
			why: "-- grizzle: new-transaction files would merge into the previous transaction instead of starting a new one."
		}
	]
})

const preFinalCases = [
	"addCheckNotValid",
	"addUniqueUsingIndex",
	"dropTableConstraint",
	"addColumn",
	"dropColumn",
	"renameColumn",
	"renameConstraint",
	"renameIndex",
	"dropDomainConstraint",
	"addDomainCheckNotValid",
	"addDomainCheckValidated",
	"other"
] as const

type PreFinalCase = (typeof preFinalCases)[number]

const preFinalBox = finite<PreFinalCase>((source) => source.draw(element(preFinalCases)))

/** `parsePreFinalDdl` recognizes single-statement online pre-final `ALTER TABLE`/`ALTER DOMAIN` DDL and refuses non-matching SQL. */
export const parsePreFinalDdlRecognizesOnlinePreFinalStatements = property.exhaust(preFinalBox, {
	needs: {},
	situations: [...preFinalCases] satisfies ReadonlyArray<Reached<PreFinalCase>>,
	check: (_, c: Case<PreFinalCase>) => (kind) =>
		Effect.sync(() => {
			c.note(kind)
			if (kind === "addCheckNotValid") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER TABLE "TblAlt"."Item" ADD CONSTRAINT "PricePositive" CHECK ("price" >= 1) NOT VALID;\n'
					),
					{
						kind: "addCheckNotValid",
						tableSchema: "TblAlt",
						tableName: "Item",
						constraintName: "PricePositive"
					}
				)
				return
			}
			if (kind === "addUniqueUsingIndex") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER TABLE "TblAlt"."Item" ADD CONSTRAINT "item_code_uk" UNIQUE USING INDEX "item_code_uk";\n'
					),
					{
						kind: "addUniqueUsingIndex",
						tableSchema: "TblAlt",
						tableName: "Item",
						constraintName: "item_code_uk"
					}
				)
				return
			}
			if (kind === "dropTableConstraint") {
				assert.deepEqual(
					parsePreFinalDdl('ALTER TABLE "TblAlt"."Item" DROP CONSTRAINT "PricePositive";'),
					{
						kind: "dropTableConstraint",
						tableSchema: "TblAlt",
						tableName: "Item",
						constraintName: "PricePositive"
					}
				)
				return
			}
			if (kind === "addColumn") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER TABLE "TblAlt"."Item" ADD COLUMN "tag" text CONSTRAINT "tag_nn" NOT NULL DEFAULT E\'x\';'
					),
					{
						kind: "addColumn",
						tableSchema: "TblAlt",
						tableName: "Item",
						columnName: "tag"
					}
				)
				return
			}
			if (kind === "dropColumn") {
				assert.deepEqual(parsePreFinalDdl('ALTER TABLE "TblAlt"."Item" DROP COLUMN "obsolete";'), {
					kind: "dropColumn",
					tableSchema: "TblAlt",
					tableName: "Item",
					columnName: "obsolete"
				})
				return
			}
			if (kind === "renameColumn") {
				assert.deepEqual(
					parsePreFinalDdl('ALTER TABLE "TblAlt"."Item" RENAME COLUMN "name" TO "title";'),
					{
						kind: "renameColumn",
						tableSchema: "TblAlt",
						tableName: "Item",
						fromColumn: "name",
						toColumn: "title"
					}
				)
				return
			}
			if (kind === "renameConstraint") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER TABLE "TblAlt"."Item" RENAME CONSTRAINT "name__not_null" TO "title__not_null";'
					),
					{
						kind: "renameConstraint",
						tableSchema: "TblAlt",
						tableName: "Item",
						fromConstraint: "name__not_null",
						toConstraint: "title__not_null"
					}
				)
				return
			}
			if (kind === "renameIndex") {
				assert.deepEqual(
					parsePreFinalDdl('ALTER INDEX "TblAlt"."Item__name__idx" RENAME TO "Item__title__idx";'),
					{
						kind: "renameIndex",
						indexSchema: "TblAlt",
						fromIndex: "Item__name__idx",
						toIndex: "Item__title__idx"
					}
				)
				return
			}
			if (kind === "dropDomainConstraint") {
				assert.deepEqual(
					parsePreFinalDdl('ALTER DOMAIN "TblAlt"."KindDom" DROP CONSTRAINT "range_chk";'),
					{
						kind: "dropDomainConstraint",
						domainSchema: "TblAlt",
						domainName: "KindDom",
						constraintName: "range_chk"
					}
				)
				return
			}
			if (kind === "addDomainCheckNotValid") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER DOMAIN "TblAlt"."KindDom" ADD CONSTRAINT "range_chk" CHECK (VALUE <= 10) NOT VALID;'
					),
					{
						kind: "addDomainCheckNotValid",
						domainSchema: "TblAlt",
						domainName: "KindDom",
						constraintName: "range_chk"
					}
				)
				return
			}
			if (kind === "addDomainCheckValidated") {
				assert.deepEqual(
					parsePreFinalDdl(
						'ALTER DOMAIN "TblAlt"."KindDom" ADD CONSTRAINT "enum_chk" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]));'
					),
					{
						kind: "addDomainCheckValidated",
						domainSchema: "TblAlt",
						domainName: "KindDom",
						constraintName: "enum_chk"
					}
				)
				return
			}
			assert.deepEqual(
				parsePreFinalDdl(
					'ALTER TABLE "TblAlt"."Item" ADD CONSTRAINT "PricePositive" CHECK ("price" >= 1);'
				),
				{ kind: "other" }
			)
			assert.deepEqual(parsePreFinalDdl('SELECT 1 FROM "TblAlt"."Item";'), { kind: "other" })
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL pre-final online DDL retry classifier"
	},
	box: "pre-final online DDL statement kind (9 cases)",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: '\t\tconst afterDrop = matchSqlKeyword(sql, domQual.next, "DROP")',
			replacement: '\t\tconst afterDrop = matchSqlKeyword(sql, domQual.next, "NEVER")',
			why: "ALTER DOMAIN DROP CONSTRAINT files would fall through to other instead of skipping cleanly on retry."
		},
		{
			file: "packages/cli/src/apply.ts",
			original: '\t\t\t\t\t\t\t: "addDomainCheckValidated",',
			replacement: '\t\t\t\t\t\t\t: "addDomainCheckNotValid",',
			why: "A domain CHECK added validated would read as one added NOT VALID: skipped on retry where its name stands, and exempt from the first-transaction rule."
		}
	]
})

const reshapeFlagCases = ["none", "single", "multiple", "missing-value", "wrong-command"] as const
type ReshapeFlagCase = (typeof reshapeFlagCases)[number]
const reshapeFlagBox = finite<ReshapeFlagCase>((source) => source.draw(element(reshapeFlagCases)))

/** `grizzle migrate new` parses repeatable `--reshape <schema>.<table>`, serializes `authorization.reshapes`, and refuses invalid invocations. */
export const migrateNewReshapeFlagParsesAndValidates = property.exhaust(reshapeFlagBox, {
	needs: {},
	situations: [...reshapeFlagCases] satisfies ReadonlyArray<Reached<ReshapeFlagCase>>,
	check: (_, c: Case<ReshapeFlagCase>) => (mode) =>
		Effect.sync(() => {
			c.note(mode)
			if (mode === "none") {
				const parsed = parseCommand(["migrate", "new", "grizzle.config.ts", "v2"])
				assert.ok(parsed.kind === "command" && parsed.command.kind === "migrateNew")
				assert.deepEqual(parsed.command.declared.authorization.reshapes, [])
				return
			}
			if (mode === "single") {
				const parsed = parseCommand([
					"migrate",
					"new",
					"grizzle.config.ts",
					"v2",
					"--reshape",
					"TblAlt.Config"
				])
				assert.ok(parsed.kind === "command" && parsed.command.kind === "migrateNew")
				assert.deepEqual(parsed.command.declared.authorization.reshapes, ["TblAlt.Config"])
				const wire = requestLine({
					kind: "migrateNew",
					installations: [
						{
							installed: {
								input: "{}",
								history: { kind: "fresh" },
								planAdvice: "off",
								installer: "managedAdministrator"
							},
							folder: "2_v2",
							retirePredecessor: { kind: "none" },
							steps: []
						}
					],
					authorization: parsed.command.declared.authorization
				})
				assert.ok(Str.includes('"reshapes":["TblAlt.Config"]')(wire))
				return
			}
			if (mode === "multiple") {
				const parsed = parseCommand([
					"migrate",
					"new",
					"grizzle.config.ts",
					"v2",
					"--contract",
					"--reshape",
					"S.A",
					"--reshape=S.B"
				])
				assert.ok(parsed.kind === "command" && parsed.command.kind === "migrateNew")
				assert.equal(parsed.command.declared.authorization.contract, true)
				assert.deepEqual(parsed.command.declared.authorization.reshapes, ["S.A", "S.B"])
				return
			}
			if (mode === "missing-value") {
				const parsed = parseCommand(["migrate", "new", "grizzle.config.ts", "v2", "--reshape"])
				assert.equal(parsed.kind, "malformed")
				return
			}
			const onPlan = parseCommand(["plan", "grizzle.config.ts", "--reshape", "S.A"])
			assert.ok(onPlan.kind === "command" && onPlan.command.kind === "plan")
			const wrong = parseCommand(["generate", "grizzle.config.ts", "--reshape", "S.A"])
			assert.equal(wrong.kind, "malformed")
		}),
	oracle: {
		kind: "specification",
		name: "grizzle migrate new --reshape CLI parser and wire serializer"
	},
	box: "--reshape CLI invocation shape (5 cases)",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/command.ts",
			original: '\t\tif (flag === "--reshape") {',
			replacement: "\t\tif (false) {",
			why: "--reshape would be rejected as an unknown flag instead of populating authorization.reshapes."
		}
	]
})

const resumabilityCases = [
	"resumable-domain-and-type",
	"resumable-invoker-replace-function",
	"resumable-invoker-create-function",
	"unresumable-invoker-function-mismatched-grant",
	"resumable-filled-table",
	"unresumable-filled-table-mismatched-insert",
	"resumable-alter-policy-and-refill-and-create-view",
	"unresumable-insert-without-on-conflict-do-nothing",
	"unresumable-pre-final-sql",
	"post-commit-empty-guard-refused",
	"cleared-table-empty-guard-allowed",
	"first-transaction-validated-domain-check-allowed",
	"post-commit-validated-domain-check-refused",
	"final-transaction-validated-domain-check-refused",
	"final-transaction-multi-stmt-validated-domain-check-refused",
	"invalid-no-tx-file-refused",
	"single-tx-folder-exempt"
] as const

type ResumabilityCase = (typeof resumabilityCases)[number]
const resumabilityBox = finite<ResumabilityCase>((source) =>
	source.draw(element(resumabilityCases))
)

/**
 * Proves `parsePreFinalDdl` recognizes `CREATE DOMAIN` and `CREATE TYPE` and `verifyOnlineFolderResumable` enforces
 * the closed resumable pre-final DDL invariant (`GZ0934` `OnlineFolderUnresumable`) plus post-commit `GZ010` refusal.
 */
export const onlineFolderResumabilityVerifierEnforcesClosedPreFinalSet = property.exhaust(
	resumabilityBox,
	{
		needs: {},
		situations: [...resumabilityCases] satisfies ReadonlyArray<Reached<ResumabilityCase>>,
		check: (_, c: Case<ResumabilityCase>) => (mode) =>
			Effect.gen(function* () {
				c.note(mode)
				if (mode === "resumable-domain-and-type") {
					const domSql =
						'CREATE DOMAIN "Facts"."NoticeReadState" AS int2 NOT NULL CONSTRAINT "enum_chk" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]));'
					const typSql = 'CREATE TYPE "Internal"."PairRow" AS (c0 int8, c1 timestamptz);'
					assert.deepEqual(parsePreFinalDdl(domSql), {
						kind: "createDomain",
						domainSchema: "Facts",
						domainName: "NoticeReadState",
						asClause:
							'int2 NOT NULL CONSTRAINT "enum_chk" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))'
					})
					assert.deepEqual(parsePreFinalDdl(typSql), {
						kind: "createCompositeType",
						typeSchema: "Internal",
						typeName: "PairRow",
						asClause: "(c0 int8, c1 timestamptz)"
					})
					yield* verifyOnlineFolderResumable("migrations/App/10_test", [
						{
							file: "001.sql",
							text: "CREATE SCHEMA IF NOT EXISTS ext_schema;\nGRANT USAGE ON SCHEMA ext_schema TO PUBLIC;\nCREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA ext_schema;"
						},
						{ file: "002.sql", text: domSql },
						{ file: "003.sql", text: typSql },
						{
							file: "004.sql",
							text: 'ALTER DOMAIN "Flows"."Kind" DROP CONSTRAINT "enum_chk";'
						},
						{
							file: "005.sql",
							text: 'ALTER DOMAIN "Flows"."Kind" ADD CONSTRAINT "enum_chk" CHECK (VALUE = ANY (ARRAY[0, 1, 2]::int2[])) NOT VALID;'
						},
						{
							file: "006.sql",
							text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "t_idx" ON "Facts"."T" USING btree ("a");`
						},
						{
							file: "007.sql",
							text: 'ALTER DOMAIN "Flows"."Kind" VALIDATE CONSTRAINT "enum_chk";'
						}
					])
					return
				}
				if (mode === "resumable-invoker-replace-function") {
					const replaceFnSql = Arr.join(
						[
							"CREATE OR REPLACE FUNCTION \"__grizzle__App\".\"plus_millis\"(p0 timestamptz, p1 int8) RETURNS timestamptz LANGUAGE sql IMMUTABLE SECURITY INVOKER AS E'SELECT p0 + (p1 * interval \\'1 millisecond\\')';",
							'REVOKE ALL ON FUNCTION "__grizzle__App"."plus_millis"(timestamptz, int8) FROM PUBLIC;',
							'GRANT EXECUTE ON FUNCTION "__grizzle__App"."plus_millis"(timestamptz, int8) TO "r__App__member";',
							'GRANT EXECUTE ON FUNCTION "__grizzle__App"."plus_millis"(timestamptz, int8) TO "r__App__worker";'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(replaceFnSql), { kind: "createOrReplace" })
					yield* verifyOnlineFolderResumable("migrations/App/12_invoker_replace", [
						{ file: "001.sql", text: replaceFnSql },
						{
							file: "002.sql",
							text: `${newTransactionHeader}SELECT 1;`
						}
					])
					return
				}
				if (mode === "resumable-invoker-create-function") {
					const createFnSql = Arr.join(
						[
							'CREATE FUNCTION "__grizzle__App"."utf8_bytes"(p0 text) RETURNS int4 LANGUAGE sql IMMUTABLE SECURITY INVOKER AS E\'SELECT pg_catalog.octet_length(p0)\';',
							'REVOKE ALL ON FUNCTION "__grizzle__App"."utf8_bytes"(text) FROM PUBLIC;',
							'GRANT EXECUTE ON FUNCTION "__grizzle__App"."utf8_bytes"(text) TO "r__App__member";'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(createFnSql), {
						kind: "createFunction",
						fnSchema: "__grizzle__App",
						fnName: "utf8_bytes"
					})
					yield* verifyOnlineFolderResumable("migrations/App/12_invoker_create", [
						{ file: "001.sql", text: createFnSql },
						{
							file: "002.sql",
							text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "t_idx" ON "Facts"."T" USING btree ("a");`
						}
					])
					return
				}
				if (mode === "unresumable-invoker-function-mismatched-grant") {
					const mismatchedTargetSql = Arr.join(
						[
							'CREATE OR REPLACE FUNCTION "__grizzle__App"."plus_millis"(p0 timestamptz, p1 int8) RETURNS timestamptz LANGUAGE sql IMMUTABLE SECURITY INVOKER AS E\'SELECT p0\';',
							'REVOKE ALL ON FUNCTION "__grizzle__App"."other_fn"(timestamptz, int8) FROM PUBLIC;'
						],
						"\n"
					)
					const extraSelectSql = Arr.join(
						[
							'CREATE OR REPLACE FUNCTION "__grizzle__App"."plus_millis"(p0 timestamptz, p1 int8) RETURNS timestamptz LANGUAGE sql IMMUTABLE SECURITY INVOKER AS E\'SELECT p0\';',
							'SELECT 1 FROM "Facts"."Spec";'
						],
						"\n"
					)
					const grantTableSql = Arr.join(
						[
							'CREATE OR REPLACE FUNCTION "__grizzle__App"."plus_millis"(p0 timestamptz, p1 int8) RETURNS timestamptz LANGUAGE sql IMMUTABLE SECURITY INVOKER AS E\'SELECT p0\';',
							'GRANT SELECT ON TABLE "Facts"."Spec" TO "r__App__member";'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(mismatchedTargetSql), { kind: "other" })
					assert.deepEqual(parsePreFinalDdl(extraSelectSql), { kind: "other" })
					assert.deepEqual(parsePreFinalDdl(grantTableSql), { kind: "other" })
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/12_invoker_bad", [
							{ file: "001.sql", text: mismatchedTargetSql },
							{
								file: "002.sql",
								text: `${newTransactionHeader}SELECT 1;`
							}
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected mismatched function grant block to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(res.failure.reason.at, "migrations/App/12_invoker_bad/001.sql")
					return
				}
				if (mode === "resumable-filled-table") {
					const filledSql = Arr.join(
						[
							'CREATE TABLE "Rules"."CurrentTip" ("id" int8 CONSTRAINT "id_nn" NOT NULL, CONSTRAINT "current_tip_pk" PRIMARY KEY ("id")) USING heap;',
							'INSERT INTO "Rules"."CurrentTip" ("id") SELECT g__0."id" AS "id" FROM "Facts"."Tip" AS g__0;'
						],
						"\n"
					)
					const unloggedFilledSql = Arr.join(
						[
							'CREATE UNLOGGED TABLE "Rules"."ScratchTip" ("id" int8 CONSTRAINT "id_nn" NOT NULL, CONSTRAINT "scratch_tip_pk" PRIMARY KEY ("id")) USING heap;',
							'INSERT INTO "Rules"."ScratchTip" ("id") SELECT g__0."id" AS "id" FROM "Facts"."Tip" AS g__0;'
						],
						"\n"
					)
					const unloggedStandaloneSql =
						'CREATE UNLOGGED TABLE "Rules"."ScratchOnly" ("id" int8 CONSTRAINT "id_nn" NOT NULL, CONSTRAINT "scratch_only_pk" PRIMARY KEY ("id")) USING heap;'
					assert.deepEqual(parsePreFinalDdl(filledSql), {
						kind: "createTable",
						tableSchema: "Rules",
						tableName: "CurrentTip"
					})
					assert.deepEqual(parsePreFinalDdl(unloggedFilledSql), {
						kind: "createTable",
						tableSchema: "Rules",
						tableName: "ScratchTip"
					})
					assert.deepEqual(parsePreFinalDdl(unloggedStandaloneSql), {
						kind: "createTable",
						tableSchema: "Rules",
						tableName: "ScratchOnly"
					})
					yield* verifyOnlineFolderResumable("migrations/App/12_filled_table", [
						{ file: "001.sql", text: filledSql },
						{ file: "002.sql", text: unloggedFilledSql },
						{
							file: "003.sql",
							text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "t_idx" ON "Facts"."T" USING btree ("a");`
						}
					])
					return
				}
				if (mode === "unresumable-filled-table-mismatched-insert") {
					const mismatchedTargetSql = Arr.join(
						[
							'CREATE TABLE "Rules"."CurrentTip" ("id" int8 NOT NULL) USING heap;',
							'INSERT INTO "Rules"."OtherTip" ("id") SELECT g__0."id" FROM "Facts"."Tip" AS g__0;'
						],
						"\n"
					)
					const valuesInsertSql = Arr.join(
						[
							'CREATE TABLE "Rules"."CurrentTip" ("id" int8 NOT NULL) USING heap;',
							'INSERT INTO "Rules"."CurrentTip" ("id") VALUES (1);'
						],
						"\n"
					)
					const extraThirdStmtSql = Arr.join(
						[
							'CREATE TABLE "Rules"."CurrentTip" ("id" int8 NOT NULL) USING heap;',
							'INSERT INTO "Rules"."CurrentTip" ("id") SELECT g__0."id" FROM "Facts"."Tip" AS g__0;',
							'DELETE FROM "Facts"."Tip";'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(mismatchedTargetSql), { kind: "other" })
					assert.deepEqual(parsePreFinalDdl(valuesInsertSql), { kind: "other" })
					assert.deepEqual(parsePreFinalDdl(extraThirdStmtSql), { kind: "other" })
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/12_filled_bad", [
							{ file: "001.sql", text: mismatchedTargetSql },
							{ file: "002.sql", text: `${newTransactionHeader}SELECT 1;` }
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected mismatched CREATE TABLE + INSERT target to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(res.failure.reason.at, "migrations/App/12_filled_bad/001.sql")
					return
				}
				if (mode === "resumable-alter-policy-and-refill-and-create-view") {
					const alterPolSql =
						'ALTER POLICY "member_select" ON "Facts"."Spec" TO "r__App__member" USING (true);'
					const refillSql =
						'INSERT INTO "Rules"."CurrentTip" ("id") SELECT g__0."id" FROM "Facts"."Tip" AS g__0 ON CONFLICT DO NOTHING;'
					const createViewSql =
						'CREATE VIEW "Read"."SpecView" WITH (security_invoker = true, security_barrier = true) AS SELECT 1;'
					const notNullNotValidSql =
						'ALTER TABLE "Facts"."Spec" ADD CONSTRAINT "col__not_null" NOT NULL "col" NOT VALID;'
					const alterRoleSql =
						'ALTER ROLE "l__App__runtime" CONNECTION LIMIT 16;\nALTER ROLE "l__App__runtime" SET statement_timeout = 10000;'
					const actingCreateViewSql = Arr.join(
						[
							'GRANT "r__App__reader_owner" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;',
							'GRANT CREATE ON SCHEMA "__grizzle__App__read" TO "r__App__reader_owner";',
							'SET LOCAL ROLE "r__App__reader_owner";',
							'CREATE VIEW "__grizzle__App__read"."SpecView" WITH (security_barrier = true) AS SELECT 1;',
							"RESET ROLE;",
							'REVOKE CREATE ON SCHEMA "__grizzle__App__read" FROM "r__App__reader_owner";',
							'REVOKE "r__App__reader_owner" FROM CURRENT_USER;'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(alterPolSql), { kind: "createOrReplace" })
					assert.deepEqual(parsePreFinalDdl(refillSql), { kind: "createOrReplace" })
					assert.deepEqual(parsePreFinalDdl(createViewSql), {
						kind: "createView",
						viewSchema: "Read",
						viewName: "SpecView"
					})
					assert.deepEqual(parsePreFinalDdl(actingCreateViewSql), {
						kind: "actingForBlock",
						check: {
							kind: "createView",
							viewSchema: "__grizzle__App__read",
							viewName: "SpecView"
						}
					})
					assert.deepEqual(parsePreFinalDdl(notNullNotValidSql), {
						kind: "addNotNullNotValid",
						tableSchema: "Facts",
						tableName: "Spec",
						constraintName: "col__not_null"
					})
					assert.deepEqual(parsePreFinalDdl(alterRoleSql), { kind: "createOrReplace" })
					assert.deepEqual(
						parsePreFinalDdl(
							'ALTER ROLE "l__App__a" CONNECTION LIMIT 1;\nALTER ROLE "l__App__b" CONNECTION LIMIT 2;'
						),
						{ kind: "other" }
					)
					assert.deepEqual(parsePreFinalDdl('ALTER ROLE "l__App__a" RENAME TO "l__App__b";'), {
						kind: "other"
					})
					const revokeOnTblSql =
						'REVOKE SELECT ("id") ON TABLE "Facts"."LegacyNote" FROM "r__App__oldReader";'
					const actingRevokeViewSql = Arr.join(
						[
							'GRANT "r__App__reader_owner" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;',
							'REVOKE SELECT ("id") ON TABLE "__grizzle__App__read"."SpecView" FROM "r__App__oldReader";',
							'REVOKE "r__App__reader_owner" FROM CURRENT_USER;'
						],
						"\n"
					)
					assert.deepEqual(parsePreFinalDdl(revokeOnTblSql), {
						kind: "revokeOnTable",
						tableSchema: "Facts",
						tableName: "LegacyNote"
					})
					assert.deepEqual(parsePreFinalDdl(actingRevokeViewSql), {
						kind: "actingForBlock",
						check: {
							kind: "revokeOnTable",
							tableSchema: "__grizzle__App__read",
							tableName: "SpecView"
						}
					})
					yield* verifyOnlineFolderResumable("migrations/App/12_resumable_ddl", [
						{ file: "001.sql", text: alterPolSql },
						{ file: "002.sql", text: refillSql },
						{ file: "003.sql", text: createViewSql },
						{ file: "004.sql", text: actingCreateViewSql },
						{ file: "005.sql", text: notNullNotValidSql },
						{ file: "006.sql", text: alterRoleSql },
						{ file: "007.sql", text: revokeOnTblSql },
						{ file: "008.sql", text: actingRevokeViewSql },
						{ file: "009.sql", text: `${newTransactionHeader}SELECT 1;` }
					])
					return
				}
				if (mode === "unresumable-insert-without-on-conflict-do-nothing") {
					const bareInsertSql =
						'INSERT INTO "Rules"."CurrentTip" ("id") SELECT g__0."id" FROM "Facts"."Tip" AS g__0;'
					assert.deepEqual(parsePreFinalDdl(bareInsertSql), { kind: "other" })
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/12_bare_insert", [
							{ file: "001.sql", text: bareInsertSql },
							{ file: "002.sql", text: `${newTransactionHeader}SELECT 1;` }
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected bare INSERT without ON CONFLICT DO NOTHING to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(res.failure.reason.at, "migrations/App/12_bare_insert/001.sql")
					return
				}
				if (mode === "unresumable-pre-final-sql") {
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/10_bad", [
							{ file: "001.sql", text: 'SELECT 1 FROM "Facts"."Spec";' },
							{
								file: "002.sql",
								text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "t_idx" ON "Facts"."T" USING btree ("a");`
							}
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected unresumable pre-final SQL to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(res.failure.reason.at, "migrations/App/10_bad/001.sql")
					return
				}
				if (mode === "post-commit-empty-guard-refused") {
					const guardSql =
						'DO LANGUAGE plpgsql E\'BEGIN LOCK TABLE "Flows"."NotifyGroup" IN ACCESS EXCLUSIVE MODE; IF EXISTS (SELECT 1 FROM "Flows"."NotifyGroup" LIMIT 1) THEN RAISE EXCEPTION USING ERRCODE = \'\'GZ010\'\', MESSAGE = E\'\'table "Flows"."NotifyGroup" is not empty: empty-table reshape refused\'\'; END IF; END;\';\nALTER DOMAIN "Flows"."NotifyGroupKind" VALIDATE CONSTRAINT "enum_chk";'
					assert.deepEqual(emptyGuardTablesInSql(guardSql), [
						{ schema: "Flows", name: "NotifyGroup" }
					])
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/10_guard", [
							{
								file: "001.sql",
								text: 'ALTER DOMAIN "Flows"."NotifyGroupKind" DROP CONSTRAINT "enum_chk";'
							},
							{
								file: "002.sql",
								text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "t_idx" ON "Facts"."T" USING btree ("a");`
							},
							{ file: "003.sql", text: guardSql }
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected post-commit GZ010 guard to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(res.failure.reason.at, "migrations/App/10_guard/003.sql")
					return
				}
				if (mode === "cleared-table-empty-guard-allowed") {
					const guardSql =
						'DO LANGUAGE plpgsql E\'BEGIN LOCK TABLE "TblAlt"."Seed" IN ACCESS EXCLUSIVE MODE; IF EXISTS (SELECT 1 FROM "TblAlt"."Seed" LIMIT 1) THEN RAISE EXCEPTION USING ERRCODE = \'\'GZ010\'\', MESSAGE = E\'\'table "TblAlt"."Seed" is not empty: empty-table reshape refused\'\'; END IF; END;\';\nALTER DOMAIN "TblAlt"."KindDom" VALIDATE CONSTRAINT "enum_chk";'
					yield* verifyOnlineFolderResumable("migrations/TblAlt/2_ok", [
						{ file: "001.sql", text: 'DELETE FROM "TblAlt"."Seed";' },
						{
							file: "002.sql",
							text: `${newTransactionHeader}ALTER DOMAIN "TblAlt"."KindDom" DROP CONSTRAINT "enum_chk";`
						},
						{
							file: "003.sql",
							text: `${newTransactionHeader}${guardSql}`
						}
					])
					return
				}
				if (
					mode === "first-transaction-validated-domain-check-allowed" ||
					mode === "post-commit-validated-domain-check-refused" ||
					mode === "final-transaction-validated-domain-check-refused" ||
					mode === "final-transaction-multi-stmt-validated-domain-check-refused"
				) {
					const dropSql = 'ALTER DOMAIN "Narrow"."ItemKind" DROP CONSTRAINT "enum_chk";'
					const addSql =
						'ALTER DOMAIN "Narrow"."ItemKind" ADD CONSTRAINT "enum_chk" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]));'
					const laterSql = `${newTransactionHeader}SELECT 1 FROM "Narrow"."Embed";`
					if (mode === "first-transaction-validated-domain-check-allowed") {
						yield* verifyOnlineFolderResumable("migrations/Narrow/2_first", [
							{ file: "001.sql", text: dropSql },
							{ file: "002.sql", text: addSql },
							{ file: "003.sql", text: laterSql }
						])
						return
					}
					const clearSql = 'DELETE FROM "Narrow"."Seed";'
					const files =
						mode === "post-commit-validated-domain-check-refused"
							? [
									{ file: "001.sql", text: clearSql },
									{ file: "002.sql", text: `${newTransactionHeader}${dropSql}` },
									{ file: "003.sql", text: addSql },
									{ file: "004.sql", text: laterSql }
								]
							: mode === "final-transaction-multi-stmt-validated-domain-check-refused"
								? [
										{ file: "001.sql", text: clearSql },
										{ file: "002.sql", text: `${newTransactionHeader}${dropSql}\n${addSql}` }
									]
								: [
										{ file: "001.sql", text: clearSql },
										{ file: "002.sql", text: `${newTransactionHeader}${dropSql}` },
										{ file: "003.sql", text: addSql }
									]
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/Narrow/2_late", files)
					)
					if (res._tag !== "Failure") {
						assert.fail("expected a validated domain CHECK after a pre-final commit to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					assert.equal(
						res.failure.reason.at,
						mode === "final-transaction-multi-stmt-validated-domain-check-refused"
							? "migrations/Narrow/2_late/002.sql"
							: "migrations/Narrow/2_late/003.sql"
					)
					return
				}
				if (mode === "invalid-no-tx-file-refused") {
					const res = yield* Effect.result(
						verifyOnlineFolderResumable("migrations/App/10_bad_notx", [
							{ file: "001.sql", text: `${noTransactionHeader}VACUUM "Facts"."Spec";` }
						])
					)
					if (res._tag !== "Failure") {
						assert.fail("expected invalid no-transaction file to fail")
					}
					assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
					return
				}
				yield* verifyOnlineFolderResumable("migrations/App/1_atomic", [
					{ file: "001.sql", text: 'SELECT 1 FROM "Facts"."Spec";' }
				])
			}),
		oracle: {
			kind: "specification",
			name: "Closed resumable pre-final DDL invariant (GZ0934) across CREATE DOMAIN, CREATE TYPE, -- grizzle: no-transaction, and post-commit GZ010 guards"
		},
		box: "online folder resumability verification case (17 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: '\t\tconst afterDomain = matchSqlKeyword(stmt, afterCreate.value, "DOMAIN")',
				replacement:
					'\t\tconst afterDomain = matchSqlKeyword(stmt, afterCreate.value, "NEVER_DOMAIN")',
				why: "CREATE DOMAIN in pre-final online segments would fall through to other and fail resumability."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\tconst fnBlock = parseFunctionBlock(stmts)",
				replacement: '\t\tconst fnBlock = { kind: "other" } as const',
				why: "Multi-statement SECURITY INVOKER CREATE [OR REPLACE] FUNCTION + REVOKE/GRANT blocks in pre-final online segments would fail with GZ0934."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\tconst filledTable = parseFilledTableBlock(stmts)",
				replacement: '\t\tconst filledTable = { kind: "other" } as const',
				why: "Multi-statement FilledBy CREATE [UNLOGGED] TABLE + INSERT INTO ... SELECT blocks in pre-final online segments would fail with GZ0934."
			}
		]
	}
)

const pageFillCases = [
	"set-fillfactor-80",
	"set-only-fillfactor-100",
	"set-new-tx-fillfactor-10",
	"reset-fillfactor",
	"refuse-set-other-reloption",
	"refuse-set-fillfactor-below-min",
	"refuse-set-fillfactor-above-max",
	"refuse-set-multi-reloption",
	"refuse-reset-other-reloption",
	"refuse-reset-multi-reloption"
] as const

type PageFillCase = (typeof pageFillCases)[number]
const pageFillBox = finite<PageFillCase>((source) => source.draw(element(pageFillCases)))

/**
 * Proves `parsePreFinalDdl` and `verifyOnlineFolderResumable` accept online `ALTER TABLE [ONLY] ... SET (fillfactor = <10..100>)`
 * and `RESET (fillfactor)` statements (op 78 `SetPageFill`, idempotent `ShareUpdateExclusiveLock`) while refusing other
 * reloptions, out-of-range fillfactors, and multi-option clauses with `GZ0934` (`OnlineFolderUnresumable`).
 */
export const parsePreFinalDdlRecognizesSetPageFill = property.exhaust(pageFillBox, {
	needs: {},
	situations: [...pageFillCases] satisfies ReadonlyArray<Reached<PageFillCase>>,
	check: (_, c: Case<PageFillCase>) => (mode) =>
		Effect.gen(function* () {
			c.note(mode)
			if (mode === "set-fillfactor-80") {
				const sql = 'ALTER TABLE "Canon"."ApprovedVersion" SET (fillfactor = 80);'
				assert.deepEqual(parsePreFinalDdl(sql), { kind: "createOrReplace" })
				yield* verifyOnlineFolderResumable("migrations/Canon/10_fill_80", [
					{ file: "001.sql", text: sql },
					{
						file: "002.sql",
						text: `${noTransactionHeader}CREATE INDEX CONCURRENTLY "av_idx" ON "Canon"."ApprovedVersion" USING btree ("id");`
					}
				])
				return
			}
			if (mode === "set-only-fillfactor-100") {
				const sql = 'ALTER TABLE ONLY "Canon"."ApprovedVersion" SET (fillfactor = 100);'
				assert.deepEqual(parsePreFinalDdl(sql), { kind: "createOrReplace" })
				yield* verifyOnlineFolderResumable("migrations/Canon/10_fill_100", [
					{ file: "001.sql", text: sql },
					{ file: "002.sql", text: `${newTransactionHeader}SELECT 1;` }
				])
				return
			}
			if (mode === "set-new-tx-fillfactor-10") {
				const sql = `${newTransactionHeader}ALTER TABLE "Canon"."ApprovedVersion" SET (fillfactor = 10);`
				assert.deepEqual(parsePreFinalDdl(sql), { kind: "createOrReplace" })
				yield* verifyOnlineFolderResumable("migrations/Canon/10_fill_10", [
					{ file: "001.sql", text: sql },
					{ file: "002.sql", text: `${newTransactionHeader}SELECT 1;` }
				])
				return
			}
			if (mode === "reset-fillfactor") {
				const sql = 'ALTER TABLE "Canon"."ApprovedVersion" RESET (fillfactor);'
				const onlySql = 'ALTER TABLE ONLY "Canon"."ApprovedVersion" RESET (fillfactor);'
				const newTxSql = `${newTransactionHeader}${sql}`
				assert.deepEqual(parsePreFinalDdl(sql), { kind: "createOrReplace" })
				assert.deepEqual(parsePreFinalDdl(onlySql), { kind: "createOrReplace" })
				assert.deepEqual(parsePreFinalDdl(newTxSql), { kind: "createOrReplace" })
				yield* verifyOnlineFolderResumable("migrations/Canon/10_fill_reset", [
					{ file: "001.sql", text: sql },
					{ file: "002.sql", text: newTxSql },
					{ file: "003.sql", text: `${newTransactionHeader}SELECT 1;` }
				])
				return
			}
			const refusedSql =
				mode === "refuse-set-other-reloption"
					? 'ALTER TABLE "Canon"."ApprovedVersion" SET (autovacuum_enabled = false);'
					: mode === "refuse-set-fillfactor-below-min"
						? 'ALTER TABLE "Canon"."ApprovedVersion" SET (fillfactor = 9);'
						: mode === "refuse-set-fillfactor-above-max"
							? 'ALTER TABLE "Canon"."ApprovedVersion" SET (fillfactor = 101);'
							: mode === "refuse-set-multi-reloption"
								? 'ALTER TABLE "Canon"."ApprovedVersion" SET (fillfactor = 80, parallel_workers = 2);'
								: mode === "refuse-reset-other-reloption"
									? 'ALTER TABLE "Canon"."ApprovedVersion" RESET (autovacuum_enabled);'
									: 'ALTER TABLE "Canon"."ApprovedVersion" RESET (fillfactor, parallel_workers);'
			assert.deepEqual(parsePreFinalDdl(refusedSql), { kind: "other" })
			const res = yield* Effect.result(
				verifyOnlineFolderResumable(`migrations/Canon/10_${mode}`, [
					{ file: "001.sql", text: refusedSql },
					{ file: "002.sql", text: `${newTransactionHeader}SELECT 1;` }
				])
			)
			if (res._tag !== "Failure") {
				assert.fail(`expected ${mode} to fail resumability with GZ0934`)
			}
			assert.ok(res.failure.reason instanceof OnlineFolderUnresumable)
			assert.equal(res.failure.reason.at, `migrations/Canon/10_${mode}/001.sql`)
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL ALTER TABLE SET (fillfactor = 10..100) and RESET (fillfactor) online resumability classifier"
	},
	box: "SetPageFill online pre-final DDL positive and negative controls (10 cases)",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: "\t\tif (isSetFillfactorOption(sql, afterSet.value)) {",
			replacement: "\t\tif (false) {",
			why: "ALTER TABLE ... SET (fillfactor = <n>) in a pre-final online migration segment would fall through to other and fail with GZ0934."
		},
		{
			file: "packages/cli/src/apply.ts",
			original:
				"\tif (Option.isSome(afterReset) && isResetFillfactorOption(sql, afterReset.value)) {",
			replacement: "\tif (false) {",
			why: "ALTER TABLE ... RESET (fillfactor) in a pre-final online migration segment would fall through to other and fail with GZ0934."
		},
		{
			file: "packages/cli/src/apply.ts",
			original: "\tif (!Num.between({ minimum: 10, maximum: 100 })(fillfactor)) {",
			replacement: "\tif (false) {",
			why: "Out-of-range fillfactor values (< 10 or > 100) would bypass PostgreSQL's 10..100 storage parameter bounds."
		}
	]
})
