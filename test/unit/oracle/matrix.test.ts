/**
 * The requirement-to-test matrix of grizzle next's four consumers (packages/oracle/src/matrix).
 *
 * - Property: the matrix as it stands has no fault: no id twice, each id its consumer's prefix, and every test it
 *   names a property of a file a run of the properties includes: an `export const` of the module as the native parser
 *   reads it, each of which the runner loads only as a Property or a Family. Oracle: the specification,
 *   test.config.ts's `include`, the checkout's files and the runner's rule for a test module's exports.
 * - Property: over drawn rows, each sound or broken in one drawn way, the check names exactly the broken ones, each by
 *   its fault. Oracle: the specification, matrix/check.ts's list of faults, the broken rows built to hold one each.
 *
 * - Property: every open or refused requirement and every consumer of no requirement blocks cutover, each once, even
 *   beside tested requirements. Oracle: a consumer is ready exactly when every requirement it states is tested.
 *
 * Features: none.
 */

import {
	consumers,
	coverageGaps,
	globDirectory,
	includedBy,
	matrixFaults,
	prefixOf,
	readableGlob,
	referencedFiles,
	requirements
} from "@bjornpagen/grizzle-oracle/matrix"
import type { Requirement } from "@bjornpagen/grizzle-oracle/matrix"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { array, boolean, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import * as ts from "typescript/ast"
import { withNativeSyntax } from "#scripts/dev/shared/native-syntax.ts"
import runner from "#test.config.ts"
import { directoryEntries, fileText, joinPath } from "#test/support/files.ts"

/** Whether a path from the repository's root is a file a run of the properties includes. */
const included = includedBy(runner.include)

/**
 * A test module's exports, read by the native parser: every name an `export const` declares. The runner loads a test
 * module only when each of its exports is a Property or a Family (its load.ts propertiesOf), and the run fails a module
 * it cannot load, so in a module a passing run loads each export is a property, or a family whose members are
 * `<export>/<member>`.
 */
const exportedNames = (sourceFile: ts.SourceFile): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(Arr.fromIterable(sourceFile.statements), (statement) =>
			ts.isVariableStatement(statement) &&
			Arr.some(statement.modifiers ?? [], (m) => m.kind === ts.SyntaxKind.ExportKeyword)
				? Arr.flatMap(Arr.fromIterable(statement.declarationList.declarations), (d) =>
						ts.isIdentifier(d.name) ? [d.name.text] : []
					)
				: []
		)
	)

/** The matrix as it stands names only tests a run of the properties runs. */
export const theMatrixNamesOnlyTestsARunRuns = property.exhaust(
	finite(() => "the matrix"),
	{
		box: "the matrix as the checkout holds it",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => () =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const unreadable = Arr.filter(runner.include, (glob) => !readableGlob(glob))
				assert.deepEqual(unreadable, [], "every include glob has the form the check reads")
				const present = new Set<string>()
				for (const glob of runner.include) {
					const directory = globDirectory(glob)
					const entries = yield* directoryEntries(joinPath(checkout, directory))
					for (const entry of entries) {
						present.add(`${directory}${entry}`)
					}
				}
				const texts: Array<{ readonly file: string; readonly text: string }> = []
				for (const file of referencedFiles(requirements)) {
					if (present.has(file) && included(file)) {
						const text = yield* fileText(joinPath(checkout, file))
						texts.push({ file, text })
					}
				}
				const properties: ReadonlyMap<string, ReadonlySet<string>> = Arr.isReadonlyArrayNonEmpty(
					texts
				)
					? withNativeSyntax(
							texts,
							(sources) =>
								new Map(
									Arr.map(sources, (source) => [source.file, exportedNames(source.sourceFile)])
								)
						)
					: new Map()
				const faults = matrixFaults(requirements, { included, properties })
				assert.deepEqual(faults, [], Arr.join(faults, "\n"))
			}),
		oracle: {
			kind: "specification",
			name: "test.config.ts's include, the checkout's files and the runner's rule for a module's properties"
		},
		kept: [],
		kills: []
	}
)

/** How a drawn row is broken: not at all, or in one of the check's ways. */
type Breakage =
	| "sound"
	| "twice"
	| "prefix"
	| "unnamed"
	| "excluded"
	| "helper"
	| "missing"
	| "undeclared"
	| "secondBroken"
	| "badCode"
	| "shortCode"
	| "otherPrefix"
	| "badNode"
	| "refusedSound"
	| "refusedMissing"

const breakages: ReadonlyArray<Breakage> = [
	"sound",
	"twice",
	"prefix",
	"unnamed",
	"excluded",
	"helper",
	"missing",
	"undeclared",
	"secondBroken",
	"badCode",
	"shortCode",
	"otherPrefix",
	"badNode",
	"refusedSound",
	"refusedMissing"
]

/** The one test file the drawn rows may name, and the property ids it holds. */
const knownFile = "test/oracle/known.test.ts"
const known = `${knownFile}#heldProperty`
const knownProperties: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	[knownFile, new Set(["heldProperty", "family/member"])]
])

/** A drawn row's test references, broken as drawn. */
const testsOf = (breakage: Breakage): readonly [string, ...Array<string>] => {
	switch (breakage) {
		case "unnamed":
			return [knownFile]
		case "excluded":
			return ["scripts/known.test.ts#heldProperty"]
		case "helper":
			return ["test/oracle/helper.ts#heldProperty"]
		case "missing":
			return ["test/oracle/absent.test.ts#heldProperty"]
		case "undeclared":
			return [`${knownFile}#neverDeclared`]
		case "secondBroken":
			return [`${knownFile}#family/member`, `${knownFile}#family`]
		case "sound":
		case "twice":
		case "prefix":
		case "badCode":
		case "shortCode":
		case "otherPrefix":
		case "badNode":
		case "refusedSound":
			return [known]
		case "refusedMissing":
			return ["test/oracle/absent.test.ts#heldProperty"]
	}
}

/** A drawn row's coverage: a refused one for the refused breakages, its code and node as drawn. */
const coverageOf = (breakage: Breakage): Requirement["coverage"] => {
	const refused = (code: string, at: string): Requirement["coverage"] => ({
		kind: "refused",
		code,
		at,
		tests: testsOf(breakage)
	})
	switch (breakage) {
		case "badCode":
			return refused("GZ09x0", "$.schemas[0]")
		case "shortCode":
			return refused("GZ009", "$.schemas[0]")
		case "otherPrefix":
			return refused("XX0090", "$.schemas[0]")
		case "badNode":
			return refused("GZ0090", "schemas[0]")
		case "refusedSound":
		case "refusedMissing":
			return refused("GZ0090", "$.schemas[0].relations[3]")
		case "sound":
		case "twice":
		case "prefix":
		case "unnamed":
		case "excluded":
		case "helper":
		case "missing":
		case "undeclared":
		case "secondBroken":
			return { kind: "tested", proof: "pg19", tests: testsOf(breakage) }
	}
}

/** A drawn row at index i, broken as drawn. */
const rowOf = (breakage: Breakage, i: number): Requirement => ({
	id:
		breakage === "twice"
			? "METIS-0"
			: breakage === "prefix"
				? `QTI-${String(i)}`
				: `METIS-${String(i)}`,
	consumer: "metis",
	need: "a drawn requirement",
	caller: "metis@0:src/x.ts:1 x",
	owner: "NEXT-ORACLE",
	coverage: coverageOf(breakage)
})

/** The faults a broken row at index i holds, by the check's list. */
const faultsOf = (breakage: Breakage, i: number): ReadonlyArray<string> => {
	const id = `METIS-${String(i)}`
	switch (breakage) {
		case "sound":
			return []
		case "twice":
			return ["METIS-0: the id is given twice"]
		case "prefix":
			return [`QTI-${String(i)}: a metis requirement's id starts METIS-`]
		case "unnamed":
			return [`${id}: ${knownFile} names no property (<test file>#<export>)`]
		case "excluded":
			return [
				`${id}: scripts/known.test.ts#heldProperty is outside what a run of the properties includes`
			]
		case "helper":
			return [
				`${id}: test/oracle/helper.ts#heldProperty is outside what a run of the properties includes`
			]
		case "missing":
			return [`${id}: test/oracle/absent.test.ts#heldProperty names a file that does not exist`]
		case "undeclared":
			return [`${id}: ${knownFile}#neverDeclared names no property its file exports`]
		case "secondBroken":
			return [`${id}: ${knownFile}#family names no property its file exports`]
		case "badCode":
			return [`${id}: GZ09x0 is no refusal code (GZ and four digits)`]
		case "shortCode":
			return [`${id}: GZ009 is no refusal code (GZ and four digits)`]
		case "otherPrefix":
			return [`${id}: XX0090 is no refusal code (GZ and four digits)`]
		case "badNode":
			return [`${id}: schemas[0] is no description node's path ($.…)`]
		case "refusedSound":
			return []
		case "refusedMissing":
			return [`${id}: test/oracle/absent.test.ts#heldProperty names a file that does not exist`]
	}
}

const rowsGen: Gen<ReadonlyArray<Breakage>> = array(
	(source) => breakages[source.draw(int(0, breakages.length - 1))] ?? "sound",
	{ min: 1, max: 6 }
)

/** The check names exactly the broken rows, each by its fault. */
export const theCheckNamesEachBrokenRow = property.explore(rowsGen, {
	needs: {},
	situations: [],
	check: () => (drawn) =>
		Effect.sync(() => {
			const sound: Breakage = "sound"
			const all: ReadonlyArray<Breakage> = Arr.prepend(drawn, sound)
			const faults = matrixFaults(
				Arr.map(all, (b, i) => rowOf(b, i)),
				{ included: includedBy(["test/**/*.test.ts"]), properties: knownProperties }
			)
			assert.deepEqual(
				faults,
				Arr.flatMap(all, (b, i) => faultsOf(b, i))
			)
		}),
	oracle: {
		kind: "specification",
		name: "matrix/check.ts's faults, each broken row built to hold one"
	},
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: "\t\tseen.add(row.id)",
			replacement: "\t\tseen.clear()",
			why: "An id given twice passes, so two rows of one id stand as two requirements."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: "\t\t\t} else if (!properties.has(name) && !properties.has(familyOf(name))) {",
			replacement: "\t\t\t} else if (properties.size === 0) {",
			why: "Any name in an existing file passes, so a row may name a property its file never declared."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: "\t\t\t\tStr.startsWith(directory)(path) &&",
			replacement: "\t\t\t\ttrue &&",
			why: "A file under no included directory passes, so a row may name a test file no run loads."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: "\t\t\t\tStr.endsWith(suffix)(name) &&",
			replacement: "\t\t\t\ttrue &&",
			why: "A helper module in an included directory passes, though the run loads only its test modules."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: "\tcode.length === 6 &&",
			replacement: "\ttrue &&",
			why: "A refused row may name a code of another length, which no refusal of the engine has."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: '\tStr.startsWith("GZ")(code) &&',
			replacement: "\ttrue &&",
			why: "A refused row may name a code of another prefix, which no refusal of the engine has."
		},
		{
			file: "packages/oracle/src/matrix/check.ts",
			original: '\t\tconst tests = row.coverage.kind === "open" ? [] : row.coverage.tests',
			replacement: '\t\tconst tests = row.coverage.kind === "tested" ? row.coverage.tests : []',
			why: "A refused row's tests go unchecked, so it may claim a refusal no run asserts."
		}
	]
})

/** Each consumer independently contributes a tested requirement, an open one, both or neither. */
export const cutoverReportsEveryOpenRequirementAndMissingConsumer = property.exhaust(
	finite((source) =>
		Arr.map(consumers, (consumer) => ({
			consumer,
			tested: source.draw(boolean),
			open: source.draw(boolean),
			refused: source.draw(boolean)
		}))
	),
	{
		box: "the presence of a tested, an open and a refused requirement for each declared consumer",
		needs: {},
		situations: [],
		check: () => (entries) =>
			Effect.sync(() => {
				const rows: Array<Requirement> = []
				for (const { consumer, tested, open, refused } of entries) {
					const row = { ...rowOf("sound", 0), consumer }
					if (tested) {
						rows.push({ ...row, id: `${prefixOf(consumer)}001` })
					}
					if (open) {
						rows.push({
							...row,
							id: `${prefixOf(consumer)}002`,
							coverage: { kind: "open", status: "awaiting a test" }
						})
					}
					if (refused) {
						rows.push({
							...row,
							id: `${prefixOf(consumer)}003`,
							coverage: {
								kind: "refused",
								code: "GZ0090",
								at: "$.schemas[0]",
								tests: [known]
							}
						})
					}
				}
				const expected = Arr.reduce(
					entries,
					0,
					(n, e) =>
						n +
						(e.open ? 1 : 0) +
						(e.refused ? 1 : 0) +
						(!e.tested && !e.open && !e.refused ? 1 : 0)
				)
				assert.equal(coverageGaps(rows).length, expected)
			}),
		oracle: {
			kind: "specification",
			name: "a consumer is ready exactly when every requirement it states is tested, and it states one"
		},
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/matrix/check.ts",
				original: "\t\tif (!seen.has(consumer)) {",
				replacement: "\t\tif (seen.size > 0 && !seen.has(consumer)) {",
				why: "An entirely empty matrix would pass."
			},
			{
				file: "packages/oracle/src/matrix/check.ts",
				original: '\t\tif (row.coverage.kind === "open") {',
				replacement:
					'\t\tif (row.coverage.kind === "open" && !Arr.some(rows, (r) => r.consumer === row.consumer && r.coverage.kind === "tested")) {',
				why: "A tested row would hide an open requirement for the same consumer."
			},
			{
				file: "packages/oracle/src/matrix/check.ts",
				original: '\t\tif (row.coverage.kind === "refused") {',
				replacement: '\t\tif (row.coverage.kind === "refused" && row.coverage.code === "GZ9999") {',
				why: "A requirement the engine still refuses would pass the cutover."
			}
		]
	}
)
