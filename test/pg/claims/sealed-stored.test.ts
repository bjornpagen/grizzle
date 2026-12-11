/**
 * A role whose scope binds a sealed unit reads every stored table its definition reads that unit by reference into, a
 * table of another unit, over its world, as it reads a member (docs/access.md, The scope of a role): where the
 * definition carries the unit's key to the table's columns, the table read at the owner's keys there
 * (analysis/schema.ts worldTables, ir/derived.ts carriedRestrictions), and where it carries none, its definition read
 * over the world in its place (CheckedSchema serves). Where the world restricted only the unit's own members, each such
 * table was read whole: a credit over a package's items, stored at the learner, read every package's items' maxima
 * whatever the claims bound, through a program over the schema and through a query entry's view alike.
 *
 * Box: sealed-stored.fixtures.ts, packages sealed at founding, each learner's attempts at their items, the content's
 * stored relation in the package's unit and a live copy of its items, and seven stored relations over the attempts in
 * the learner's unit, a join of the content, a negation of it, a fold grouped by its key, a join of its stored
 * relation, a join that projects its key away, a join of its live copy and a filter of the first join a level above;
 * the role `author`, holding every table whole and query entries over the join and the negation, its scope binding the
 * Package unit at the packages Grant gives the session's user; three packages founded and nine attempts across them,
 * the user granted none, one, two or every package.
 *
 * Oracle: specification: each read's rows are its definition's over the world restated (`worldRows`), every attempt
 * and the granted packages' content alone; and each table holds its definition's rows over every row (`tableRows`), the
 * rows a read at the table whole would answer.
 *
 * Features: the claims bind no package; one package of three; two packages of three; every package.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order, Result } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { isRecord } from "#compiler/core/record.ts"
import {
	builtOf,
	factsOf,
	type SealedCase,
	sealedGen,
	sealedStoredTemplate,
	signedIn,
	tableRows,
	worldRows
} from "#test/pg/claims/sealed-stored.fixtures.ts"
import { readOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The columns of each read's rows, in the model's order. */
const columns = {
	credit: ["child", "package", "item", "n", "max"],
	open: ["child", "package", "item", "n"],
	tried: ["child", "package", "item", "max", "tries"],
	scored: ["child", "package", "item", "n", "max"],
	reached: ["child", "item", "max"],
	copied: ["child", "package", "item", "n", "adaptive"],
	passed: ["child", "package", "item", "n"],
	named: ["child", "package", "item", "n", "max"],
	opened: ["child", "package", "item", "n"]
} as const

const sorted = (rows: ReadonlyArray<string>): ReadonlyArray<string> => Arr.sort(rows, Order.String)

/** A decoded row's columns `names` as Postgres writes them as text, comma-separated, or a failure naming the row. */
const rowText = (row: unknown, names: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.map(names, (name) => {
			const value = isRecord(row) ? row[name] : undefined
			return typeof value === "number" || typeof value === "bigint"
				? String(value)
				: typeof value === "boolean"
					? value
						? "t"
						: "f"
					: assert.fail(`a row's ${name}: ${Formatter.format(row)}`)
		}),
		","
	)

/** A scoped role reads a stored table that reads a sealed unit by reference over its world, never whole. */
export const aScopedRoleReadsAStoredTableOverASealedUnitsMembersByReferenceOverItsWorld =
	property.exhaust(finite(sealedGen), {
		needs: Substrate.oneOf({ sealed: sealedStoredTemplate }, Substrate.fresh),
		situations: [
			"the claims bind no package",
			"the claims bind one package of three",
			"the claims bind two packages of three",
			"the claims bind every package"
		] satisfies ReadonlyArray<Reached<SealedCase["kind"]>>,
		check: (templates, k: Case<SealedCase["kind"]>) => (c: SealedCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.sealed
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							const built = builtOf(installed.declared)
							const at = Formatter.format(c)
							yield* loadMigrated(installed, factsOf(c))
							const s = yield* Substrate
							const owner = yield* s.session({ ...ownerSession(), label: "sealed stored owner" })
							const names = namesOf(installed)
							/** A stored relation's table's rows, as the owner reads them, each its columns as text. */
							const table = (
								relation: Parameters<typeof names.table>[0],
								of: ReadonlyArray<string>
							) =>
								Effect.map(
									owner.values(
										`SELECT concat_ws(',', ${Arr.join(of, ", ")}) FROM ${names.table(relation)}`,
										[]
									),
									(rows) => sorted(Arr.map(rows, (row) => String(row[0])))
								)
							assert.deepEqual(
								{
									credit: yield* table(built.Credit, columns.credit),
									open: yield* table(built.Open, columns.open),
									tried: yield* table(built.Tried, columns.tried),
									scored: yield* table(built.Scored, columns.scored),
									reached: yield* table(built.Reached, columns.reached),
									copied: yield* table(built.Copied, columns.copied),
									passed: yield* table(built.Passed, columns.passed)
								},
								{
									credit: tableRows.credit,
									open: tableRows.open,
									tried: tableRows.tried,
									scored: tableRows.scored,
									reached: tableRows.reached,
									copied: tableRows.copied,
									passed: tableRows.passed
								},
								`${at}: each stored relation's table holds its definition's rows over every row`
							)
							yield* withServedDb(
								installed,
								built.login.roles.author,
								{ sub: signedIn },
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(built.programs)
										/** The rows the read `name` answers, each its columns as text, sorted. */
										const read = (name: keyof typeof columns) =>
											readOnce(memberCalls(db, member(loaded.members, name)))({
												params: {},
												facts: {}
											}).pipe(
												Effect.result,
												Effect.flatMap((answered) =>
													Result.isFailure(answered)
														? Effect.sync(() =>
																assert.fail(`${at}: ${name}: ${Formatter.format(answered.failure)}`)
															)
														: Effect.succeed(
																sorted(
																	Arr.map(answered.success, (row) => rowText(row, columns[name]))
																)
															)
												)
											)
										assert.deepEqual(
											{
												credit: yield* read("credit"),
												open: yield* read("open"),
												tried: yield* read("tried"),
												scored: yield* read("scored"),
												reached: yield* read("reached"),
												copied: yield* read("copied"),
												passed: yield* read("passed"),
												named: yield* read("named"),
												opened: yield* read("opened")
											},
											worldRows(c),
											`${at}: each read answers its definition's rows over the world, the granted packages' content alone`
										)
									})
							)
							k.note(c.kind)
						}),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each read's rows its definition's over the world restated, every attempt and the granted packages' content alone; each table its definition's over every row"
		},
		box: "packages sealed at founding and learners' attempts at their items, the content's stored relation, a live copy of its items and seven stored relations over the attempts that read the content by reference, read by a role whose scope binds the Package unit at the packages granted to the session's user, granted none, one, two or every package of three",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/derived.ts",
				original:
					'\tconst beyond = table.kind === "restricted" ? table.restrictions : noRestrictions\n',
				replacement: "\tconst beyond = noRestrictions\n",
				why: "The world reads a stored table under its own unit's restriction alone: Credit, each attempt with its item's maximum, stored at the learner, read by the scoped role whole, every package's maxima whatever its claims bind, and Tried, Scored, Copied, Passed and the query entry over Credit alike."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original: '\trows.serves(relation) && rows.world.tables(relation).kind === "restricted"\n',
				replacement: "\trows.serves(relation)\n",
				why: "A table serves a read its world holds no restriction of: Open, each attempt at an item that is not adaptive, read by the scoped role from its table whole, an ungranted package's adaptive item's attempts dropped as though the role read its content, through a program and through the query entry's view alike."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original: "\t\t\t\treturn holdsEveryRow(right) ? left : opaqueRows\n",
				replacement: "\t\t\t\treturn left\n",
				why: "A negation's restriction carried from its left alone: Open's table, whose negation of the content reads restricted items, read at the restrictions of the attempts it keeps, none, so whole, an ungranted package's adaptive item's attempts dropped."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original: "\t\tif (lefts.includes(undefined)) {\n\t\t\treturn opaqueRows\n\t\t}\n",
				replacement: "\t\tif (lefts.includes(undefined)) {\n\t\t\tcontinue\n\t\t}\n",
				why: "A restriction whose field no column above holds dropped: Reached, each learner's item numbers and their maxima with the package projected away, read from its table whole, every package's maxima whatever the claims bind."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\t\t\t\t\t\tconst beyond = b.relationKind === "derived" ? tables(b.relation) : unrestrictedRows\n',
				replacement: "\t\t\t\t\t\t\tconst beyond = unrestrictedRows\n",
				why: "A stored table read under the restrictions of the relations its definition reads alone, never those of a stored table it reads: Passed, a filter of Credit, read whole, every package's attempts at an item of a maximum of 11 or more whatever the claims bind."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\t\t\t\t\t? base.definition(b.relation).dag.root\n",
				replacement: "\t\t\t\t\t\t\t\t? undefined\n",
				why: "A live relation a definition reads taken as its own rows, never its definition's: Copied, a join of ItemFlag, a live copy of the content's items, read whole, every package's items' adaptivity whatever the claims bind."
			}
		]
	})
