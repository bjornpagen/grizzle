/**
 * A closed relation's constant through the command line, over drawn grids: `grizzle generate` drafts the constant as its
 * two arrays, its cells and its payloads, each one literal, the installation's own, and `grizzle check` holds every
 * literal to its content (physical/ddl/literal.ts literalPackFault).
 *
 * - **A drafted folder passes:** check finds nothing in what generate drafted.
 * - **An edit is one finding at its file, by its fault:** an edit of either literal (an element one up or down, dropped,
 *   written twice or with a leading 0, a payloads' NULL written as a code, an element added past the last, an index or a
 *   payload added past every cell, the cells' sentinel dropped) is check's one
 *   finding, a literal pack at the file that holds it, at the statement that states it, counted from 1, with its fault
 *   (cli/files-check.ts CheckFinding): the layout fault the oracle reads where the edit breaks the literal's spelling, order or
 *   range, and otherwise the content, the closed relation, the first cell where the literal parts from the declared
 *   rows and that cell's key, a payloads literal's the cell its cells hold at the place it changes.
 *
 * The grid: Row (3 codes) by Col (2), row-major, each cell holding no row or a row of a Mark (3 codes), so its cells are
 * its held indexes, 0 to 5, and its payloads their marks.
 *
 * Oracle: a second implementation of the fault, the grid's literal read element by element by the oracle
 * (unit/physical/literal.fixtures.ts oracleRead), sharing no code with the engine's decoder.
 *
 * Features: either array edited; an edit out of order or range, and one of another constant.
 */

import { headNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { check } from "#cli/check.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { metaFileName } from "#compiler/deploy/render/folder.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import { migrationFolders } from "#test/support/migrate/kit.ts"
import {
	cliOver,
	configName,
	offlineOwner,
	resolvedConfig,
	workspace
} from "#test/support/pg/cli/support.ts"
import { owning } from "#test/support/policy.ts"
import {
	type Drawn,
	type Feature,
	foundOf,
	grids,
	gridSchemaOf,
	situationOf
} from "#test/unit/cli/literal-pack.fixtures.ts"

/**
 * Grizzle check over a closed relation's literal passes a drafted literal, and refuses any edit at its file and
 * statement, naming what it changes.
 *
 * Each situation is aimed: every case edits both arrays, and an aimed case picks each array's edit by the kind of fault
 * the oracle reads in it (literal-pack.fixtures.ts editedGrids).
 */
export const grizzleCheckOverAClosedRelationsLiteralPassesADraftedLiteralAndRefusesAnyEditAtItsFileAndStatementNamingWhatItChanges =
	property.explore(grids, {
		needs: {},
		check: (_, c: Case<Feature>) => (d: Drawn) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const gridSchema = gridSchemaOf(d.marks)
					const config = defineConfig({
						installations: () => Promise.resolve({ schemas: [gridSchema], logins: [] }),
						migrations: "migrations",
						rolePrefixBytes: 0,
						connection: Effect.succeed(offlineOwner)
					})
					const owned = owning(gridSchema)
					const ws = yield* workspace("literal-pack")
					const drafted = yield* cliOver(ws, config, ["generate", configName, "--name", "init"])
					assert.equal(drafted.code, 0, drafted.stderr)
					const schemaDir = `migrations/${headNonEmpty(owned.levels).installation.identifier}`
					const entries = yield* fs.readDirectory(`${ws}/${schemaDir}`)
					const folder = `${schemaDir}/${defined(
						migrationFolders(entries)[0],
						"the drafted folder"
					)}`
					const named = yield* fs.readDirectory(`${ws}/${folder}`)
					const files = Arr.sort(
						Arr.filter(named, (n) => n !== metaFileName),
						Order.String
					)
					const texts = yield* Effect.forEach(files, (name) =>
						Effect.map(fs.readFileString(`${ws}/${folder}/${name}`), (text) => ({
							name,
							text
						}))
					)
					const read = yield* resolvedConfig(config, `${ws}/${configName}`)
					const resolved = succeeded(read)
					const findings = check(resolved, ws, silentPhases).pipe(
						Effect.orDie,
						Effect.map((checks) => Arr.flatMap(checks, (x) => Arr.map(x.findings, foundOf)))
					)
					const held = yield* cliOver(ws, config, ["check", configName])
					assert.equal(held.code, 0, held.stderr)
					const drafts = yield* findings
					assert.deepEqual(drafts, [], "the drafted folder holds every literal")
					for (const array of ["cells", "payloads"] as const) {
						const { pack: p, edit, fault } = d.arrays[array]
						const literalText = printStatement(p)
						const file = defined(
							Option.getOrUndefined(Arr.findFirst(texts, (t) => Str.includes(literalText)(t.text))),
							`the file generate drafted the ${array}' literal into`
						)
						/**
						 * The pack's own statement, found by its printed text, which its function's name and its digest make
						 * its own, and the edit made in it alone: the cells' literal and the payloads' can be one text, each
						 * `{-1}` where no cell holds a row, so the literal's text alone finds the first of the two statements.
						 */
						const statement =
							defined(
								Option.getOrUndefined(
									Arr.findFirstIndex(splitStatements(file.text), Str.includes(literalText))
								),
								"the pack is one of the file's statements"
							) + 1
						const at = defined(
							Option.getOrUndefined(Str.indexOf(literalText)(file.text)),
							"the pack's statement in its file"
						)
						const path = `${ws}/${folder}/${file.name}`
						const tamper = Str.replace(`'${p.text}'::`, `'${edit.text}'::`)
						yield* fs.writeFileString(
							path,
							`${Str.slice(0, at)(file.text)}${tamper(Str.slice(at)(file.text))}`
						)
						const tampered = yield* cliOver(ws, config, ["check", configName])
						const found = yield* findings
						yield* fs.writeFileString(path, file.text)
						assert.equal(tampered.code, 1, `${edit.what}, ${edit.text} for ${p.text}, is refused`)
						assert.deepEqual(found, [
							{ kind: "literalPack", where: `${folder}/${file.name}`, statement, fault }
						])
						c.note(array === "cells" ? "the cells' literal edited" : "the payloads' literal edited")
						c.note(situationOf(fault))
					}
				})
			),
		oracle: {
			kind: "second-implementation",
			name: "the grid's cells row-major, read off the oracle's reading of each literal"
		},
		budget: { floor: 1 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/cli/literal-pack.test.ts#grizzleCheckOverAClosedRelationsLiteralPassesADraftedLiteralAndRefusesAnyEditAtItsFileAndStatementNamingWhatItChanges:-:0.2.1.2.2.2.0.17"
				),
				reason:
					"rotating seed 0x5046cf55, case 0, shrunk: a payload past every cell, which pairs with none, the payloads' last entry written twice when a payloads literal was its codes alone; its edit is the one that adds a payload past every cell now that the literal states -1 before each code and after the last (F5DEDUPE's thresholds)",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/unit/cli/literal-pack.test.ts#grizzleCheckOverAClosedRelationsLiteralPassesADraftedLiteralAndRefusesAnyEditAtItsFileAndStatementNamingWhatItChanges:-:0.0.0.0.0.0.0.0"
				),
				reason:
					"rotating seed 0x83162e78, case 100: a grid whose cells hold no row, so the cells' literal and the payloads' are each `{-1}`, in two statements of one file, the cells' first; the property found the payloads' statement and made its edit `{0}` by the literal's text, which first stands in the cells' statement, so check rightly found the cells' literal's layout fault (`array`) where the property read the payloads' (`element` at 1), each at the cells' statement 2 (LITERAL-PACK-ORDER); it now finds and edits the pack's own statement by its printed text",
				since: "2026-12-05"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/literal.ts",
				original:
					"\treturn position === undefined || indexes === undefined ? undefined : indexes[position]\n",
				replacement:
					"\treturn position === undefined || indexes === undefined\n\t\t? undefined\n\t\t: indexes[Math.min(position, indexes.length - 1)]\n",
				why: "A payload past every cell read as the last cell's (physical/ddl/literal.ts cellApart): the finding names a cell the edit left alone."
			},
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original: "\t\t\t\t\tpacks.push({ where, statement, ordinal: i + 1 })",
				replacement: "\t\t\t\t\tpacks.push({ where, statement, ordinal: i })",
				why: "A finding counts its file's statements from 0."
			},
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original: "\t\treturn fault === undefined",
				replacement: '\t\treturn fault?.kind !== "form"',
				why: "check finds only a literal pack off its printed form."
			}
		]
	})
