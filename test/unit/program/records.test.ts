/**
 * A query's records (program/records.ts records and recordsQuery) over a box of flat queries: each column of a relation
 * holding a field of every type a column may be stored as, alone; every column; every column beside a head literal of
 * each JavaScript type; every column beside a union's literals, two distinct or one written by both arms; and a column
 * beside a computed numeric. The records' root `FoundRow` holds the owner's field, then one field per column the query
 * finds, each the column's own field, its declaration and its column the query's (the database's instant a stored
 * instant of one declaration, a variant the variant's one declaration, its arm's check with it), a computed numeric
 * stored as numeric within its bound, and no head literal, a union's one literal among them, keyed by the owner's key;
 * and recordsQuery over a level listing the records reads them through the query's own decoder, which binds the read's
 * compiled program in either artifact. The records of a query finding a generated search document are refused when
 * compiled: a records' row is its caller's to write, and a search document is PostgreSQL's alone (analysis/schema.ts).
 *
 * Oracle: the relation the query reads, each stored field's declaration its own field's (schema/relation.ts
 * describeDeclared), a computed numeric's the bound its operands' types prove (sumBound), and its column's form the
 * query's decoder's.
 *
 * Features: none; the box is exhausted.
 *
 * The records of drawn trees of attachments, each level one to three children at most four levels deep, their names
 * repeating across levels and parents, two siblings' one case apart, and two paths that spell one name: every relation
 * beside the root is named by its path, the stem then each name capitalized, and a level listing them compiles; records
 * two of whose names convert alike are refused where they are built.
 *
 * Oracle: the drawn tree's own paths, read off it in the order attached, and the namespace's conversion.
 *
 * The dynamic door's records (public/dynamic.ts records) over the same drawn trees, their stem typed `string`: a level
 * listing them compiles (lawsOf), and every relation and law is what records' builder declares of the same arguments,
 * one Description by semantic identity.
 *
 * Oracle: a second implementation, records' builder of the same arguments.
 */
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rcd, String as Str } from "effect"
import { catchCompileError, sameContent } from "#compiler/core/canonical.ts"
import {
	type Columned,
	columnForm,
	type ColumnForm,
	type DecoderForm
} from "#compiler/core/decoder.ts"
import { conversionOf } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { lawsOf } from "#compiler/program/laws.ts"
import { recordsBuilder, recordsFactsOver, recordsQueryOver } from "#compiler/program/records.ts"
import { records as dynamicRecords } from "#compiler/public/dynamic.ts"
import { natural } from "#compiler/public/fields.ts"
import { records, recordsQuery, schema, unit } from "#compiler/public/schema.ts"
import { recordsReader } from "#compiler/runtime/read/record.ts"
import { bindGroups } from "#compiler/schema/record.ts"
import { describeDeclared, relationDescOf } from "#compiler/schema/relation.ts"
import { statementTextsOf } from "#compiler/schema/statements.ts"
import type { GeneratedRecords } from "#compiler/types/schema/records.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import {
	attachmentsGen,
	type Attachments,
	cellQuery,
	depthOf,
	heldExactly,
	holdsExactly,
	Item,
	literalKey,
	oneLiteral,
	nameOfPath,
	pathsOfTree,
	programOf,
	Rec,
	type RecordsCell,
	recordsBox,
	sumBound,
	sumKey,
	treeQuery,
	type UnionDepth,
	unionAtDepth,
	unionDepths
} from "#test/support/unit/program/records.fixtures.ts"

/** The declaration a field holds (schema/relation.ts describeDeclared). */
const declaration = (field: unknown, what: string) =>
	describeDeclared(field, SourceLoc(what, [])).desc

/** The column forms a query's decoder reads its record's fields by, by key: a one-heading query's record's. */
const formColumns = (form: DecoderForm): ReadonlyMap<string, ColumnForm> => {
	if (form.kind !== "record") {
		throw new Error(`a flat query's decoder is a record's: ${Formatter.format(form)}`)
	}
	return new Map(
		Arr.flatMap(form.fields, ([key, field]) =>
			field.kind === "column" ? [[key, field.column] as const] : []
		)
	)
}

/**
 * A flat query's records hold the owner's field then each column it finds as its own field, and no head literal, keyed
 * by the owner's key; their read is delivered through the query's own decoder, which binds its compiled program.
 */
export const aQuerysRecordsHoldEachColumnAsItsOwnFieldAndReadBackThroughItsOwnDecoder =
	property.exhaust(
		finite((source) => source.draw(element(recordsBox))),
		{
			needs: {},
			situations: [],
			check: () => (cell: RecordsCell) =>
				Effect.sync(() => {
					const what = `the records of ${Formatter.format(cell)}`
					const q = cellQuery(cell)
					if (cell.kind === "union" && !heldExactly(cell.literals)) {
						const refused = catchCompileError(() => records("Found", q, { at: natural }, ["at"]))
						assert.ok(
							!refused.ok && refused.error.reason._tag === "UnsupportedOperation",
							`${what}: literals no field holds exactly are refused`
						)
						return
					}
					const found = records("Found", q, { at: natural }, ["at"])
					if (cell.kind === "find" && cell.columns.includes("search")) {
						const level = schema.extend([Rec], "Den", found.relations, found.rules)
						const refused = compileTemplate(recordsQuery(level, found), level, testCompile)
						assert.ok(
							!refused.ok &&
								refused.error.reason._tag === "UnsupportedOperation" &&
								Str.includes("is a search document")(refused.error.message),
							`${what}: a search document, PostgreSQL's alone, is stored by no records`
						)
						return
					}
					const row = found.row
					assert.equal(row.name, "FoundRow", what)
					const fields: Readonly<Record<string, Columned<unknown> | undefined>> = row.fields
					const stored =
						cell.kind === "union" && !oneLiteral(cell.literals)
							? [...cell.columns, literalKey]
							: cell.kind === "sum"
								? [...cell.columns, sumKey]
								: cell.columns
					unorderedEqual(Rcd.keys(fields), ["at", ...stored], `${what}: the root's fields`)
					assert.deepEqual<ReadonlyArray<string>>(row.primaryKey, ["at"], `${what}: the root's key`)
					const forms = formColumns(q.rows.form)
					for (const column of stored) {
						const field = defined(fields[column], `${what}: the stored ${column}`)
						assert.deepEqual(
							columnForm(field.column),
							defined(forms.get(column), `${what}: the query's ${column}`),
							`${what}: ${column}'s column is the query's`
						)
					}
					for (const column of cell.columns) {
						assert.deepEqual(
							declaration(fields[column], column),
							declaration(Item.fields[column], column),
							`${what}: ${column} is stored as its own field`
						)
					}
					if (cell.kind === "sum") {
						assert.deepEqual(
							declaration(fields[sumKey], sumKey),
							{ kind: "computedNumeric", bound: sumBound },
							`${what}: a computed numeric is stored as numeric within its bound`
						)
					}
					if (cell.kind === "union" && !oneLiteral(cell.literals)) {
						assert.ok(
							holdsExactly(declaration(fields[literalKey], literalKey), cell.literals),
							`${what}: the literals' column holds exactly its literals`
						)
					} else {
						assert.ok(!Rcd.has(fields, literalKey), `${what}: a head literal is stored nowhere`)
					}
					const level = schema.extend([Rec], "Den", found.relations, found.rules)
					const read = recordsQuery(level, found)
					assert.ok(read.rows.form === q.rows.form, `${what}: the read's decoder is the query's`)
					const program = programOf(read, level)
					for (const layouts of program.layouts) {
						const [first, ...rest] = layouts
						const bound = bindGroups(read.rows, (form) =>
							recordsReader(form, [first, ...rest], program.bind)
						)
						assert.ok(bound.ok, `${what}: the query's decoder binds its read's program`)
					}
				}),
			oracle: {
				kind: "second-implementation",
				name: "the relation the query reads: each stored field's declaration its own field's, its column the query's decoder's"
			},
			box: "each column of a relation of every stored type alone (the database's instant and a variant of an arm's check among them), a generated search document alone, refused, every column, every column beside a head literal of each JavaScript type and beside each pair of a union's literals, and a column beside a computed numeric",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/schema.ts",
					original: '\t\tif (searchedOnly(type) && w.kind !== "generated") {',
					replacement: "\t\tif (searchedOnly(type) && false) {",
					why: "A caller-written search document is admitted: the records of a query finding the generated search document store it as a field the host writes, and their level compiles."
				},
				{
					file: "packages/engine/src/program/records.ts",
					original: "\t\tconst values = distinctLiterals(carrier.column.values, conversion)\n",
					replacement: "\t\tconst values = carrier.column.values\n",
					why: "A union whose arms all write one literal is stored as a field of every value of its type: a records' row of a union of two true arms stores a boolean that admits false."
				},
				{
					file: "packages/engine/src/schema/literals.ts",
					original: "\t\t\t\tseq([start, new RegexBuilder().alt(texts.map(literal)), end]),",
					replacement:
						"\t\t\t\tseq([start, new RegexBuilder().alt(texts.slice(0, 1).map(literal)), end]),",
					why: "A union's text literals are stored as a text of the first literal's pattern alone, which refuses the second: the column does not hold exactly its literals."
				},
				{
					file: "packages/engine/src/schema/field-desc.ts",
					original:
						"\tisNumericValue(type) ? Result.ok(numericBoundDesc(type.bound)) : declaredDescOf(type, declared)",
					replacement:
						'\tisNumericValue(type) ? Result.ok({ kind: "pg", type: "numeric" }) : declaredDescOf(type, declared)',
					why: "A computed numeric is stored as numeric of no typmod at numeric's own limits, its bound lost: `total` is no numeric within the bound its operands prove."
				},
				{
					file: "packages/engine/src/schema/field-desc.ts",
					original:
						'\t\tcase "variant":\n\t\t\treturn declaration("variant", type.variant.name, declared.variant)',
					replacement:
						'\t\tcase "variant":\n\t\t\treturn declaration("variant", type.variant.name, (name) => {\n\t\t\t\tconst found = declared.variant(name)\n\t\t\t\treturn found && { ...found, arms: found.arms.map((arm) => ({ ...arm, check: undefined })) }\n\t\t\t})',
					why: "A variant column is stored as a variant of its own, rebuilt from the column's type with no arm's check: `cell` is no longer Item's field, and the level listing the records is refused DuplicateIdentity, as metis's essay flow's records of qti-pie's QtiValue were."
				},
				{
					file: "packages/engine/src/program/records.ts",
					original: "\t\treturn others.length === 0",
					replacement: "\t\treturn others.length >= 0",
					why: "Head literals of several values are taken as one literal, the first, stored nowhere: the union's `lit` is no column of the root, and its read writes the first literal for every row."
				},
				{
					file: "packages/engine/src/program/records.ts",
					original:
						"\t\tfield: defineField({}, typing.carrier.sql, desc.value, { column }, builderLoc(at, []), env)",
					replacement:
						'\t\tfield: defineField({}, typing.carrier.sql, desc.value.kind === "domain" ? desc.value.base : desc.value, { column }, builderLoc(at, []), env)',
					why: "A domain column is stored as its base type, losing its brand and check: account and cents are no longer their own fields."
				},
				{
					file: "packages/engine/src/program/records.ts",
					original: '\tif (carrier?.column.kind === "constant") {',
					replacement:
						'\tif (carrier?.column.kind === "constant" && carrier.column.values.length > 1) {',
					why: "A head literal of one value is read as a column, whose heading typing is untyped: records refuses every query beside a head literal."
				},
				{
					file: "packages/engine/src/program/records.ts",
					original: "[...found, ...root.literals]",
					replacement: "[...found]",
					why: "The read finds no head literal, so the query's decoder, which reads `lit`, does not bind the read's program."
				}
			]
		}
	)

/**
 * What a drawn tree of attachments reaches: a path three levels deep, a name repeated under another parent, and its
 * records admitted or refused for two paths whose relations' names convert alike.
 */
type PathsFeature =
	| "a path three levels deep"
	| "a name repeated under another parent"
	| "admitted"
	| "two paths' names convert alike"

/** The names records give a drawn tree's relations under the stem `stem`, the root's first, each with its path. */
const namesOfTree = (
	stem: string,
	tree: Attachments
): ReadonlyArray<readonly [string, ReadonlyArray<string>]> => [
	[`${stem}Row`, []],
	...Arr.map(pathsOfTree(tree, []), (path) => [nameOfPath(stem, path), path] as const)
]

/** Whether two of the names convert alike, which a schema's namespace holds as one (core/identity.ts conversionOf). */
const convertAlike = (names: ReadonlyArray<readonly [string, ReadonlyArray<string>]>): boolean => {
	const conversions = Arr.map(names, ([name]) => conversionOf(name))
	return Arr.dedupe(conversions).length < conversions.length
}

/** The depth and repetition features a drawn tree reaches. */
const treeFeatures = (tree: Attachments): ReadonlyArray<PathsFeature> => {
	const names = Arr.map(pathsOfTree(tree, []), (path) => Arr.lastNonEmpty(path))
	return [
		...(depthOf(tree) >= 3 ? ["a path three levels deep" as const] : []),
		...(Arr.dedupe(names).length < names.length
			? ["a name repeated under another parent" as const]
			: [])
	]
}

/**
 * Every relation of a query's records is named by its attachment path, the root `${stem}Row`, and records two of whose
 * relations' names convert alike, one name of a schema's namespace, are refused where they are built.
 */
export const everyRelationOfARecordsIsNamedByItsPathAndTwoThatConvertAlikeAreRefused =
	property.explore(attachmentsGen, {
		needs: {},
		situations: [
			"a path three levels deep",
			"a name repeated under another parent",
			"admitted",
			"two paths' names convert alike"
		] satisfies ReadonlyArray<Reached<PathsFeature>>,
		check: (_, k: Case<PathsFeature>) => (tree: Attachments) =>
			Effect.sync(() => {
				const what = `the records of ${Formatter.format(tree)}`
				Arr.forEach(treeFeatures(tree), (f) => k.note(f))
				const expected = namesOfTree("Paths", tree)
				const made = catchCompileError(() =>
					recordsBuilder("Paths", treeQuery(tree), { at: natural }, ["at"], [])
				)
				if (convertAlike(expected)) {
					k.note("two paths' names convert alike")
					assert.ok(
						!made.ok && made.error.reason._tag === "MalformedDescription",
						`${what}: refused, two of its names converting alike`
					)
					return
				}
				k.note("admitted")
				const records = succeeded(made, `${what}: the records are built`)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(records.relations, (r) => r.name),
					Arr.map(expected, ([name]) => name),
					`${what}: each relation named by its path`
				)
				lawsOf(schema.extend([Rec], "Paths", records.relations, records.rules))
			}),
		oracle: {
			kind: "specification",
			name: "the drawn tree's own paths, each relation the stem then its path's names capitalized, refused where two convert alike"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/records.ts",
				original: "\tdistinctNames(name, state.attached, label)\n",
				replacement: "",
				why: "Records two of whose names convert alike are built: a level listing them is refused only where the schema's namespace meets them, naming two relations and no path."
			},
			{
				file: "packages/engine/src/program/records.ts",
				original: `\t\`\${stem}\${path.map((name) => \`\${name.charAt(0).toUpperCase()}\${name.slice(1)}\`).join("")}\``,
				replacement: `\t\`\${stem}\${path.map((name) => \`\${name.charAt(0).toUpperCase()}\${name.slice(1)}\`).at(-1) ?? ""}\``,
				why: "An attachment's relation is named by its last name alone: two attachments of one name under two parents are one name, refused, and a nested one is named apart from its path."
			}
		]
	})

/**
 * The dynamic door's records, their stem typed `string`, list in a level that compiles and declare every relation and
 * law records' builder declares of the same arguments.
 */
export const theDynamicDoorsRecordsDeclareWhatRecordsBuilderDeclares = property.explore(
	attachmentsGen,
	{
		needs: {},
		situations: [
			"a path three levels deep",
			"a name repeated under another parent"
		] satisfies ReadonlyArray<Reached<PathsFeature>>,
		check: (_, k: Case<PathsFeature>) => (tree: Attachments) =>
			Effect.sync(() => {
				const what = `the dynamic records of ${Formatter.format(tree)}`
				if (convertAlike(namesOfTree("Generated", tree))) {
					return
				}
				Arr.forEach(treeFeatures(tree), (f) => k.note(f))
				const q = treeQuery(tree)
				const stem = `Generated${pathsOfTree(tree, []).length}`
				const generated = dynamicRecords(stem, q, { at: natural }, ["at"])
				const level = schema.extend([Rec], "Den", generated.relations, generated.rules)
				lawsOf(level)
				const built: GeneratedRecords = recordsBuilder(stem, q, { at: natural }, ["at"], [])
				assert.equal(
					generated.relations.length,
					built.relations.length,
					`${what}: as many relations as records' builder makes`
				)
				for (const [door, builder] of Arr.zip(generated.relations, built.relations)) {
					assert.ok(
						sameContent(relationDescOf(door, "door"), relationDescOf(builder, "builder")),
						`${what}: ${door.name} declares what records' builder declares`
					)
				}
				assert.deepEqual(
					Arr.map(level.statements, statementTextsOf),
					Arr.map(
						schema.extend([Rec], "Den", built.relations, built.rules).statements,
						statementTextsOf
					),
					`${what}: every law is records' builder's`
				)
				assert.deepEqual(
					Arr.map(generated.apart, (r) => r.name),
					Arr.map(built.apart, (r) => r.name),
					`${what}: the relations an insert states apart are records' builder's`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "records' builder of the same arguments, one Description by semantic identity"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/public/dynamic.ts",
				original: "\t\t\tstem,\n\t\t\tquery,\n",
				replacement: `\t\t\t\`\${stem}Door\`,\n\t\t\tquery,\n`,
				why: "The door builds its records under another stem: every relation it declares is named apart from records' builder's, no one Description."
			}
		]
	}
)

/**
 * Records of a query are refused where any level of it, the root or an attachment's child at any depth, is a union of
 * several headings, whose rows no one relation holds, each lacking the others' fields; a query of one heading at every
 * level is admitted. The box, exhausted: a root with a child and a grandchild, each an array, and the union of Item's id
 * and of its id beside its int at no level, at the root, at the child or at the grandchild.
 */
export const recordsRefuseAUnionOfSeveralHeadingsAtAnyDepth = property.exhaust(
	finite((source) => source.draw(element(unionDepths))),
	{
		needs: {},
		situations: ["none", "root", "child", "grandchild"] satisfies ReadonlyArray<UnionDepth>,
		check: (_, k: Case<UnionDepth>) => (depth) =>
			Effect.sync(() => {
				k.note(depth)
				const built = catchCompileError(() =>
					records("Found", unionAtDepth(depth), { at: natural }, ["at"])
				)
				if (depth === "none") {
					assert.ok(built.ok, "records of a query of one heading at every level")
					return
				}
				assert.ok(
					!built.ok && built.error.reason._tag === "UnsupportedOperation",
					`records of a query of two headings at its ${depth} are refused`
				)
			}),
		oracle: {
			kind: "specification",
			name: "records are refused exactly where some level of the query is a union of several headings"
		},
		box: "a root with a child and a grandchild, each an array, the union of two headings at no level or at one of them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/records.ts",
				original: `\t\tif (field.kind === "attachment") {\n\t\t\trequireOneHeading(field.child, \`\${label} attachment \${name}\`)\n\t\t}\n`,
				replacement: "",
				why: "Only the root's headings are checked: a child that is a union of two headings is held by one relation of both arms' fields, each NOT NULL, whose rows each lack the other arm's field."
			}
		]
	}
)

/** Where a records' read and insert are over: the level that lists them, the base below it, or a level of other records. */
const listings = ["listing", "base", "other"] as const

type Listing = (typeof listings)[number]

/**
 * A records' read and insert are over a level that lists the records, a fragment its level holds whole: over the level
 * listing them they build, and over the base below it or a level listing other records they are refused, naming the
 * records, where an insert over a level not listing them was built and named relations the level does not declare.
 */
export const aRecordsReadAndInsertAreOverALevelThatListsThem = property.exhaust(
	finite((source) => source.draw(element(listings))),
	{
		needs: {},
		situations: ["listing", "base", "other"] satisfies ReadonlyArray<Listing>,
		check: (_, k: Case<Listing>) => (listing) =>
			Effect.sync(() => {
				k.note(listing)
				const found = records("Listed", treeQuery({ children: [] }), { at: natural }, ["at"])
				const other = records("Other", treeQuery({ children: [] }), { at: natural }, ["at"])
				const level =
					listing === "listing"
						? schema.extend([Rec], "Listing", found.relations, found.rules)
						: listing === "base"
							? Rec
							: schema.extend([Rec], "Elsewhere", other.relations, other.rules)
				const read = catchCompileError(() => recordsQueryOver(level, found, []))
				const insert = catchCompileError(() => recordsFactsOver(level, found, [])([]))
				if (listing === "listing") {
					assert.ok(read.ok && insert.ok, "the read and the insert over the level that lists them")
					return
				}
				assert.ok(
					!read.ok && read.error.reason._tag === "MalformedDescription",
					`the read over the ${listing} is refused`
				)
				assert.ok(
					!insert.ok && insert.error.reason._tag === "MalformedDescription",
					`the insert over the ${listing} is refused`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a records' read and insert build exactly over a level that lists the records"
		},
		box: "the level listing the records, the base below it, and a level listing other records",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/records.ts",
				original: "\tif (at === undefined || !listsRecords(contentOfLevel(at), records)) {\n",
				replacement: "\tif (at === undefined) {\n",
				why: "A records' read and insert are built over any level: an insert over the base names the records' relations, which the base does not declare."
			}
		]
	}
)

/** How a level lists a query's records: whole, whole beside a unit over their owner's key, or in part. */
const listedAs = [
	"whole",
	"beside a unit",
	"a relation missing",
	"a law missing",
	"laws alone"
] as const

type ListedAs = (typeof listedAs)[number]

/**
 * A level lists a query's records whole or not at all: every relation of them (`...R.relations`) and every law
 * (`...R.rules`), beside a unit over the records' owner key as beside any statement of its own, and its output is the
 * spread's; a level missing one of their relations or one of their laws, or stating their laws without their
 * relations, is refused, naming the records and what it lacks, where it installed relations with no law over them.
 */
export const aLevelListsARecordsWholeOrIsRefused = property.exhaust(
	finite((source) => source.draw(element(listedAs))),
	{
		needs: {},
		situations: [
			"whole",
			"beside a unit",
			"a relation missing",
			"a law missing",
			"laws alone"
		] satisfies ReadonlyArray<ListedAs>,
		check: (_, k: Case<ListedAs>) => (listed) =>
			Effect.sync(() => {
				k.note(listed)
				const found = records(
					"Whole",
					treeQuery({ children: [{ name: "subs", under: { children: [] } }] }),
					{ at: natural },
					["at"]
				)
				const built = catchCompileError(() => {
					switch (listed) {
						case "whole":
							return schema.extend([Rec], "Whole", found.relations, found.rules)
						case "beside a unit":
							return schema.extend([Rec], "Whole", found.relations, [
								unit("Org", { at: natural }),
								...found.rules
							])
						case "a relation missing":
							return schema.extend([Rec], "Whole", [found.row], found.rules)
						case "a law missing":
							return schema.extend([Rec], "Whole", found.relations, [])
						case "laws alone":
							return schema.extend([Rec], "Whole", [], found.rules)
					}
				})
				if (listed !== "whole" && listed !== "beside a unit") {
					assert.ok(
						!built.ok &&
							built.error.reason._tag === "MalformedDescription" &&
							Str.includes("the records Whole whole")(built.error.message),
						`the level with ${listed} is refused, naming the records`
					)
					return
				}
				const level = succeeded(built, `the level listing the records ${listed} is built`)
				lawsOf(level)
				assert.ok(
					catchCompileError(() => recordsQueryOver(level, found, [])).ok,
					`the records' read is over the level listing them ${listed}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a level lists records whole, every relation and every law, or is refused"
		},
		box: "records listed whole, whole beside a unit over their owner key, missing a relation, missing a law, and laws alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\tif (missing.length > 0) {\n",
				replacement: "\t\tif (missing.length > 0 && missing.length < 0) {\n",
				why: "A level listing records in part is admitted: relations install with no law over them, or laws over relations it does not list."
			}
		]
	}
)
