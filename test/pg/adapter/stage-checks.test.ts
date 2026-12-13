/**
 * A stage's COPY admits a variant's row by its variant's domain as a Bind admits each element of its array (sql/print.ts
 * stageWhere, the `row` StageCheck): the row's flattened attributes built back into the variant's composite and cast to
 * its domain, inside `pg_catalog.num_nulls(...) >= 0`, true of every row whose cast succeeds. So a row of an arm that
 * leaves another arm's domain field NULL is kept (a NULL passes a domain's CHECK, and num_nulls of the built row, no
 * NULL itself, is 0), where a test of the cast IS NOT NULL would drop it; a taken arm's field its domain refuses, and an
 * arm its variant's own check refuses, refuse the COPY with the domain's error (23514), the constraint the one a Bind
 * of the same value names.
 *
 * Each case, on an owner's session: a fresh schema holding a domain over float8 (score >= 0), a composite of a tag and
 * three fields, one of that domain, and the variant's domain over the composite whose CHECK holds arm 1's least at most
 * its greatest; the ledger table the stage's fence locks; the stage printed by the engine (sql/emit.ts stageTexts) of
 * pg_catalog columns int2, float8, int4, int4 with one `row` check over the four; and a COPY of one drawn row.
 *
 * Oracle: PostgreSQL itself, its domain checks over the built row, and the specification for which row each case keeps.
 *
 * Features: each row of the dictionary.
 */

import * as Written from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import pgDriver from "pg"
import { copyRows } from "#compiler/codec/binary.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { StagedColumn, WireOut } from "#compiler/core/wire.ts"
import { fenceQuery } from "#compiler/plan/migration.ts"
import type { StageCopy } from "#compiler/sql/ast.ts"
import { namedType, types } from "#compiler/sql/build.ts"
import { stageTexts } from "#compiler/sql/emit.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import {
	begin,
	commit,
	copied,
	flown,
	rowsOf,
	said,
	stageOwnerSession,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import { migrationTouches, variantRows } from "#test/pg/adapter/stage-checks.dictionary.ts"
import { succeeded } from "#test/support/assert.ts"
import { freshSchema, baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

type Row = (typeof variantRows)[number]

/** A row's tag and its three fields, each a value or NULL (none): score, least, greatest. */
interface Drawn {
	readonly tag: number
	readonly score: number | "null"
	readonly least: number | "null"
	readonly greatest: number | "null"
}

/** The row each case copies. */
const drawnOf = (row: Row): Drawn => {
	switch (row) {
		case "another arm's domain field NULL":
			return { tag: 1, score: "null", least: 2, greatest: 5 }
		case "a taken arm's field its domain refuses":
			return { tag: 0, score: -1, least: "null", greatest: "null" }
		case "an arm its variant's check refuses":
			return { tag: 1, score: "null", least: 9, greatest: 2 }
	}
}

/** A stage column of one row whose value `value` writes, or NULL (length -1, nothing written). */
const columnOf = (
	bytes: number,
	value: number | "null",
	write: (out: WireOut) => void
): StagedColumn => ({
	length: () => (value === "null" ? -1 : bytes),
	write: (_, out) => {
		write(out)
		return Written.ok(undefined)
	}
})

/** The drawn row's four stage columns: int2 tag, float8 score, int4 least, int4 greatest. */
const columnsOf = (d: Drawn): ReadonlyArray<StagedColumn> => [
	columnOf(2, d.tag, (out) => out.int16(d.tag)),
	columnOf(8, d.score, (out) => out.float64(d.score === "null" ? 0 : d.score)),
	columnOf(4, d.least, (out) => out.int32(d.least === "null" ? 0 : d.least)),
	columnOf(4, d.greatest, (out) => out.int32(d.greatest === "null" ? 0 : d.greatest))
]

/**
 * A fresh schema of the case's holding the reply variant's types, a domain over float8 (score >= 0), a composite of a
 * tag and three fields, one of that domain, and the variant's domain over the composite whose CHECK holds arm 1's least
 * at most its greatest, and the ledger table a stage's fence locks; and the stage the engine prints of pg_catalog
 * columns int2, float8, int4, int4 with one `row` check over the four (sql/emit.ts stageTexts).
 */
const replyStage = Effect.gen(function* () {
	const s = yield* Substrate
	const schema = yield* s.schema(freshSchema)
	const at = quoteIdent(schema)
	yield* s.admin.query(`CREATE DOMAIN ${at}."score" AS pg_catalog.float8 CHECK (VALUE >= 0)`, [])
	yield* s.admin.query(
		`CREATE TYPE ${at}."reply_c" AS ("tag" pg_catalog.int2, "score" ${at}."score", "least" pg_catalog.int4, "greatest" pg_catalog.int4)`,
		[]
	)
	yield* s.admin.query(
		`CREATE DOMAIN ${at}."reply" AS ${at}."reply_c" CHECK ((VALUE)."tag" <> 1 OR (VALUE)."least" <= (VALUE)."greatest")`,
		[]
	)
	const fence = fenceQuery(schema)
	const [ledger] = fence.tables
	yield* s.admin.query(`CREATE TABLE ${printObjectName(ledger)} (folder pg_catalog.text)`, [])
	const copy: StageCopy = {
		stage: "grizzle_s_reply",
		columns: [
			{
				type: { kind: "catalog", type: { ...types.smallint, array: false } },
				collation: "default"
			},
			{ type: { kind: "catalog", type: { ...types.double, array: false } }, collation: "default" },
			{ type: { kind: "catalog", type: { ...types.integer, array: false } }, collation: "default" },
			{ type: { kind: "catalog", type: { ...types.integer, array: false } }, collation: "default" }
		],
		checks: [
			{ kind: "row", columns: [0, 1, 2, 3], type: namedType(installedTypes(schema), "reply", []) }
		]
	}
	return { schema: at, stage: stageTexts(copy, fence) }
})

/**
 * A variant's row is kept by its stage's COPY where its variant's domain admits it, another arm's domain field NULL
 * among them, and refused with the domain's own error where it does not.
 */
export const aStagesCopyAdmitsAVariantRowExactlyWhereItsDomainDoes = property.exhaust(
	finite(word(variantRows)),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: variantRows satisfies ReadonlyArray<Reached<Row>>,
		check:
			({ substrate }, c: Case<Row>) =>
			(row) =>
				Effect.gen(function* () {
					c.note(row)
					const { stage } = yield* replyStage
					const session = yield* stageOwnerSession(pgDriver)
					const answers = yield* flown(session, [
						begin,
						copied(
							stage,
							succeeded(
								copyRows("Case", [{ document: 0, count: 1, columns: columnsOf(drawnOf(row)) }])
							)
						),
						said(`SELECT pg_catalog.count(*)::pg_catalog.text FROM pg_temp."grizzle_s_reply"`),
						commit
					])
					const statuses = Arr.map(answers, status)
					switch (row) {
						case "another arm's domain field NULL":
							assert.deepEqual(
								statuses,
								["BEGIN", "COPY", "SELECT", "COMMIT"],
								"the COPY admits the row"
							)
							assert.deepEqual(rowsOf(answers[2]), [["1"]], "and keeps it")
							break
						case "a taken arm's field its domain refuses":
						case "an arm its variant's check refuses": {
							assert.deepEqual(
								statuses,
								["BEGIN", "refused 23514", "refused 25P02", "ROLLBACK"],
								"the COPY is refused with the domain's error"
							)
							const refused = answers[1]
							assert.ok(
								refused?._tag === "refused" &&
									refused.error.constraint._tag === "Named" &&
									refused.error.constraint.name ===
										(row === "an arm its variant's check refuses" ? "reply_check" : "score_check"),
								`the refusal names the domain's constraint: ${Formatter.format(refused)}`
							)
							break
						}
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "its domain checks over the variant's row built back from the stage's columns"
		},
		box: "one row of a variant whose arms hold domain fields, copied into an engine-printed stage with its row check: another arm's domain field NULL, a taken arm's field its domain refuses, an arm its variant's check refuses",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `terms.push(\`\${inCatalog("num_nulls")}(\${casts.slice(at, at + funcMaxArgs).join(", ")}) >= 0\`)`,
				replacement: `terms.push(\`(\${casts.slice(at, at + funcMaxArgs).join(") IS NOT NULL AND (")}) IS NOT NULL\`)`,
				why: "A row check that tests each cast IS NOT NULL drops, silently, every row of an arm that leaves another arm's field NULL: a row IS NOT NULL only where every field is, so the COPY keeps fewer rows than the call holds."
			}
		]
	}
)

/**
 * A session holding a stage, filled and committed, is no dependent of the installation's types: its columns are
 * pg_catalog's and its checks are its COPY's own text, so a migration's ALTER DOMAIN ... ADD CONSTRAINT over a domain its
 * COPY casts to, and DROP DOMAIN and DROP TYPE (no CASCADE) of the variant's types, each run while the session stands
 * idle, as migrate runs them under a live pool. Before, with a stage column of an installation's domain, the first
 * failed 0A000 (cannot access temporary tables of other sessions) and the drops 2BP01 (COPY-HARD, 2026-12-12).
 */
export const aSessionsStageHoldsNoInstallationTypeAMigrationAltersOrDrops = property.exhaust(
	finite(word(migrationTouches)),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the stage filled and committed"] satisfies ReadonlyArray<
			Reached<"the stage filled and committed">
		>,
		check:
			({ substrate }, c: Case<"the stage filled and committed">) =>
			(note) =>
				Effect.gen(function* () {
					c.note(note)
					const s = yield* Substrate
					const { schema, stage } = yield* replyStage
					const session = yield* stageOwnerSession(pgDriver)
					const answers = yield* flown(session, [
						begin,
						copied(
							stage,
							succeeded(
								copyRows("Case", [
									{
										document: 0,
										count: 1,
										columns: columnsOf(drawnOf("another arm's domain field NULL"))
									}
								])
							)
						),
						commit
					])
					assert.deepEqual(
						Arr.map(answers, status),
						["BEGIN", "COPY", "COMMIT"],
						"the session holds its stage"
					)
					yield* s.admin.query(
						`ALTER DOMAIN ${schema}."score" ADD CONSTRAINT "score_small" CHECK (VALUE < 1e9)`,
						[]
					)
					yield* s.admin.query(`DROP DOMAIN ${schema}."reply"`, [])
					yield* s.admin.query(`DROP TYPE ${schema}."reply_c"`, [])
					yield* s.admin.query(`DROP DOMAIN ${schema}."score"`, [])
					const held = yield* flown(session, [
						said(
							`SELECT (pg_catalog.to_regclass('pg_temp."grizzle_s_reply"') IS NOT NULL)::pg_catalog.text`
						)
					])
					assert.deepEqual(
						rowsOf(held[0]),
						[["true"]],
						"and keeps it whole through the migration's DDL"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "its dependency tracking: DDL over a type another session's table depends on refuses"
		},
		box: "a session's engine-printed stage, filled and committed, then ALTER DOMAIN ADD CONSTRAINT, DROP DOMAIN and DROP TYPE of the types its COPY casts to, from another session",
		kept: [],
		kills: []
	}
)
