/**
 * Hex, the one spelling of every bit string grizzle writes (core/hex.ts), a roster's live codes and bits domain and a
 * set's literal; and a closed relation's constant, its cells' and its payloads' bigint[] literals (ir/cells.ts
 * cellsLiteralOf, payloadsLiteralOf and their readers, sql/print.ts writePack and readLiteralPack, physical/ddl/literal.ts
 * literalPackFault).
 *
 * - **Every bit string a drafted migration writes is one hex constant, and every array of a constant one literal:**
 *   over generated schemas (one to three rosters of 1 to 9 codes, so most widths pad; a closed relation keyed by one or
 *   two of them with no payload, a closed-id payload or an open one, at a drawn density; a stored relation holding two
 *   sets over a drawn roster, their union, intersection and difference generated, the singleton of a closed id
 *   generated, the empty set with its code's bit set, a row check against a drawn set literal, and a containment into
 *   the closed relation; an or fold over a counted family whose accumulator starts at the empty set), the first
 *   migration's every file lexes to statements in which every bit-string constant is X'…' of hex digits cast, with no
 *   binary B'' constant, no text cast to a bit type, no string_agg and no || beside a bit string; and its snapshot's
 *   every bit literal is the bits kind of hex digits, a set's at its bits domain's width, every bits domain is bit(n)
 *   with n its roster's codes rounded up to whole bytes, every live constant the hex of its roster's live codes, and
 *   every closed constant's array's literal one the oracle reads over its layout, its row count its elements.
 * - **decode ∘ encode = id:** over drawn constants (0 to 40 cells over 1 to 9 payload codes or the most a bigint payload
 *   holds, 2^63), each array's literal is the oracle's spelling of it, it decodes back to the array, and its printed
 *   statement reads back to its parts and holds.
 * - **Every edit is refused, naming the array:** each element one up and one down, dropped, written twice or with a
 *   leading 0, an element added past the last and a cells literal's sentinel dropped, is refused by `grizzle check`'s
 *   reader naming the array's function, as the layout fault the oracle reads where it breaks the spelling, the order or
 *   the range, and otherwise as content its digest does not state; and over installed closed relations, product and
 *   dependent keys alike, C alone or beside D of its declaration and rows (literal.fixtures.ts installedSchemaOf),
 *   every such edit of a relation's own arrays names each constant that reads the array, the relation whose own it is,
 *   none for an owner function's, with the first cell it changes there and that cell's key, in the order of their
 *   relations' names: an array relations share, whose contents name it, is each one's. An edited row count and a
 *   literal out of its printed form are refused too.
 *
 * Oracles: the test oracle's bit texts and hex (test/support/closed/bit-text.ts), and its spelling and reading of a
 * literal (test/support/closed/codes.ts, literal.fixtures.ts oracleRead), sharing no code with the engine's encoder;
 * the odometer and the dependent sum's enumeration for a changed cell's key.
 *
 * Features: each roster width, padded or whole; each closed relation's key and payload kind; each set expression; an
 * edit out of order or range and one of another constant; an array two relations read; an edited row count and a
 * literal out of its printed form.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { everyProperty, maxStringLength } from "#compiler/core/canonical.ts"
import { type ConstantDigest, constantDigest } from "#compiler/core/fingerprint.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { internalNameAt } from "#compiler/deploy/ledger/ledger.ts"
import { draftMigration } from "#compiler/deploy/render/generate.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import {
	cellsDigestOf,
	cellsLiteralOf,
	cellsOfLiteral,
	type Constant,
	payloadsDigestOf,
	payloadsLiteralOf,
	payloadsOfLiteral
} from "#compiler/ir/cells.ts"
import {
	type CellApart,
	literalPackFault,
	type OwnerRole,
	type PackReader,
	type Parting
} from "#compiler/physical/ddl/literal.ts"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import type { ObjectName, PackConstant, PackLayout } from "#compiler/sql/ast.ts"
import { type ConstantFunctions, pack } from "#compiler/sql/constants.ts"
import { printObjectName, printStatement, readLiteralPack } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { joined } from "#test/support/chunked.ts"
import { hexOfText, setText, setWidth } from "#test/support/closed/bit-text.ts"
import { oracleLiteral, oracleCells, oraclePayloads } from "#test/support/closed/codes.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { ownedInput, owning } from "#test/support/policy.ts"
import {
	codeConstantOf,
	type CodeString,
	canonicalReaders,
	type Draft,
	type DraftFeature,
	draws,
	editsOf,
	fileViolations,
	firstCellApart,
	firstPlaceApart,
	type InstalledDraw,
	type InstalledFeature,
	installedSchemaOf,
	keyedNamesOf,
	kindAt,
	type LiteralFeature,
	mostPoints,
	odometer,
	oracleRead,
	pointsOf,
	restated,
	rosterName,
	schemaOf,
	schemas,
	snapshotViolations,
	strings,
	versionAt
} from "#test/support/unit/physical/literal.fixtures.ts"

/** A drafted migration writes every bit string as one hex constant and every array of a closed constant as one literal, and its snapshot alike. Its budget is its suite's before it was a property (test/unit/physical/literal.test.ts at 4ca3036a): 80 runs and 160 steered cases. */
export const aDraftedMigrationWritesEveryBitStringAsOneHexConstantAndEveryArrayOfAClosedConstantAsOneLiteral =
	property.explore(schemas, {
		needs: {},
		budget: { floor: 20, steered: 160 },
		situations: [
			"no payload",
			"a closed-id payload",
			"an open payload",
			"a padded set",
			"a whole-digit set",
			"a constant of payload codes",
			"a constant of no row",
			"a containment's side",
			"an or fold",
			"a set literal of no handle"
		] satisfies ReadonlyArray<Reached<DraftFeature>>,
		check: (_2, c: Case<DraftFeature>) => (d: Draft) =>
			Effect.sync(() => {
				const owned = owning(schemaOf(d))
				const installation = succeeded(
					fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
				)
				const draft = succeeded(
					draftMigration(
						{
							previous: emptySnapshot(installation.names.key),
							installation,
							declared: { writes: [], renames: [], drops: [] }
						},
						silentPhases
					)
				)
				const widths = new Map(
					Arr.map(d.sizes, (size, i) => {
						const domain = identity.bitsDomain(parsedName(rosterName(i)), setWidth(size))
						return [identifierOf(domain), setWidth(size)] as const
					})
				)
				const setRosters = [d.setRoster, d.key[0], ...(d.fold ? [d.foldRoster] : [])]
				/** Each set roster's live constant by its function's name, with the live codes' bits it holds: every code of
				 * the roster at its set's width (physical/ddl/constants.ts rosterConstants, ir/codes.ts liveHex). */
				const lives = new Map(
					Arr.map(setRosters, (r) => {
						const size = defined(d.sizes[r])
						const hex = hexOfText(
							setText(
								size,
								Array.from({ length: size }, (_, code) => code)
							)
						)
						const live = identity.rosterLive(
							parsedName(rosterName(r)),
							constantDigest("roster-live", hex, everyProperty)
						)
						return [identifierOf(live), hex] as const
					})
				)
				const domains = new Set(widths.keys())
				for (const file of draft.folder.files) {
					assert.deepEqual(fileViolations(joined(file.text), domains), [], file.name)
				}
				assert.deepEqual(
					snapshotViolations(draft.snapshot, widths, lives),
					[],
					"the snapshot's bit strings"
				)
				c.note(d.payload)
				for (const r of setRosters) {
					c.note(defined(d.sizes[r]) % 4 === 0 ? "a whole-digit set" : "a padded set")
				}
				for (const s of installation.statements) {
					if (s.kind !== "packConstant") {
						continue
					}
					if (s.layout.kind === "payloads") {
						c.note("a constant of payload codes")
					}
					if (s.rows === 0) {
						c.note("a constant of no row")
					}
				}
				if (d.contained) {
					c.note("a containment's side")
				}
				if (d.fold) {
					c.note("an or fold")
				}
				if (d.literal.length === 0) {
					c.note("a set literal of no handle")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the one spelling: X'…' of whole hex digits, cast, at the bits domain's width, nothing else; a constant's literal as the oracle reads it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: '\treturn b.carrier === "code" || b.carrier === "bits" ? b.roster : undefined',
				replacement: '\treturn b.carrier === "code" ? b.roster : undefined',
				why: 'Operator mutant fa5a114568 at packages/engine/src/ir/scalar.ts:750 in rosterOf: `b.carrier === "code" || b.carrier === "bits"` becomes `b.carrier === "code"`; the property fails (the census, lane TESTPOLICY2).'
			}
		]
	})

/**
 * One array of a constant as the test states it: its layout, its literal, the oracle's spelling of it, its elements (its
 * indexes or its payload codes) and its digest.
 */
interface Stated {
	readonly layout: PackLayout
	readonly text: string
	readonly spelled: string
	readonly elements: ReadonlyArray<bigint>
	readonly digest: ConstantDigest<"closed-constant">
}

/** A constant's name as this grizzle's layout spells it, the one every pack this test drafts stands at (internalNameAt). */
const atInternals = (constant: string): string => internalNameAt("internals", constant)

/** The arrays a constant installs, each as its literal, the engine's, and its spelling and elements, the oracle's. */
const statedArrays = (constant: Constant): ReadonlyArray<Stated> => {
	const indexes = Arr.map(constant.entries, (e) => e.index)
	const codes = Arr.map(constant.entries, (e) => e.payload)
	const payloads = oraclePayloads(constant)
	return [
		{
			layout: { kind: "cells", cells: constant.cells },
			text: succeeded(cellsLiteralOf(constant, maxStringLength)),
			spelled: oracleLiteral(oracleCells(constant)),
			elements: indexes,
			digest: cellsDigestOf(constant.cells, indexes)
		},
		...(payloads === undefined
			? []
			: [
					{
						layout: { kind: "payloads", points: constant.points } as const,
						text: succeeded(payloadsLiteralOf(constant, maxStringLength)),
						spelled: oracleLiteral(payloads),
						elements: codes,
						digest: payloadsDigestOf(constant.points, codes)
					}
				])
	]
}

/** A closed constant's literals decode to its arrays, are the oracle's spelling of them, read back printed, and refuse every edit. Its budget is its suite's before it was a property (test/unit/physical/literal.test.ts at 4ca3036a): 300 runs and 300 steered cases. */
export const aClosedConstantsLiteralsDecodeToItsArraysAreTheOraclesSpellingOfThemReadBackPrintedAndRefuseEveryEdit =
	property.explore(strings, {
		needs: {},
		budget: { floor: 75, steered: 300 },
		situations: [
			"a set",
			"a function",
			"a payload space at the most codes",
			"a literal of no code",
			"no cell held",
			"every cell held",
			"an edit out of order or range",
			"an edit of another constant"
		] satisfies ReadonlyArray<Reached<LiteralFeature>>,
		check: (_, c: Case<LiteralFeature>) => (d: CodeString) =>
			Effect.sync(() => {
				const constant = codeConstantOf(d)
				const arrays = statedArrays(constant)
				assert.equal(arrays.length, constant.points > 1n ? 2 : 1, "payloads exactly past one code")
				for (const array of arrays) {
					assert.equal(
						array.text,
						array.spelled,
						`the ${array.layout.kind}' literal is the oracle's spelling`
					)
					assert.deepEqual(
						succeeded(
							array.layout.kind === "cells"
								? cellsOfLiteral(array.text, array.layout.cells)
								: payloadsOfLiteral(array.text, array.layout.points)
						),
						array.elements,
						"decode ∘ encode = id"
					)
					const fn: ObjectName = {
						schema: "codes",
						name: identifierOf(identity.closedConstant(array.digest))
					}
					const rows = array.elements.length
					const printed = printStatement(
						pack(fn, array.layout, {
							text: array.text,
							elements: array.elements,
							rows,
							digest: array.digest
						})
					)
					assert.deepEqual(readLiteralPack(printed), {
						function: printObjectName(fn),
						rows: BigInt(rows),
						layout: array.layout,
						digest: array.digest,
						text: array.text
					})
					assert.equal(
						literalPackFault({ kind: "stated" }, printed, atInternals),
						undefined,
						"an untampered literal holds"
					)
					for (const edit of editsOf(array.text, array.layout)) {
						const read = oracleRead(edit.text, array.layout)
						assert.deepEqual(
							literalPackFault(
								{ kind: "stated" },
								restated(printed, array.text, edit.text),
								atInternals
							),
							read.kind === "fault"
								? { kind: "layout", function: printObjectName(fn), fault: read.fault }
								: {
										kind: "content",
										function: printObjectName(fn),
										readers: [{ kind: "unchecked" }]
									},
							`${edit.what}: ${edit.text} for ${array.text}`
						)
						c.note(
							read.kind === "fault"
								? "an edit out of order or range"
								: "an edit of another constant"
						)
					}
					assert.deepEqual(
						literalPackFault(
							{ kind: "stated" },
							Str.replace(`: ${rows} rows `, `: ${rows + 1} rows `)(printed),
							atInternals
						),
						{
							kind: "rows",
							function: printObjectName(fn),
							stated: BigInt(rows + 1),
							held: BigInt(rows)
						}
					)
					assert.deepEqual(
						literalPackFault({ kind: "stated" }, Str.replace("'{", "'[")(printed), atInternals),
						{
							kind: "layout",
							function: printObjectName(fn),
							fault: { kind: "array" }
						}
					)
					assert.deepEqual(
						literalPackFault({ kind: "stated" }, `${printed} || '{1}'::bigint[]`, atInternals),
						{ kind: "form" },
						"a literal joined to another is out of the form"
					)
					if (array.layout.kind === "payloads") {
						assert.deepEqual(
							literalPackFault(
								{ kind: "stated" },
								Str.replace(
									` of ${array.layout.points} payload codes`,
									" of 0 payload codes"
								)(printed),
								atInternals
							),
							{ kind: "form" },
							"a comment stating no payload code is out of the form"
						)
					}
				}
				const rows = constant.entries.length
				c.note(constant.points === 1n ? "a set" : "a function")
				if (constant.points === mostPoints) {
					c.note("a payload space at the most codes")
				}
				if (rows === 0) {
					c.note("a literal of no code")
				}
				if (d.cells > 0 && rows === 0) {
					c.note("no cell held")
				}
				if (d.cells > 0 && rows === d.cells) {
					c.note("every cell held")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the test oracle's spelling of each array and its reading of every edited literal, element by element"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/cells.ts",
				original: "\t\tif (value <= before) {",
				replacement: "\t\tif (value < before) {",
				why: "cellsOfLiteral admits an index written twice: the edit is refused as content, not as the order fault the oracle reads."
			},
			{
				file: "packages/engine/src/ir/cells.ts",
				original: "\t\tif (value >= cells) {",
				replacement: "\t\tif (value > cells) {",
				why: "cellsOfLiteral admits the index one past the last cell; an index past every other is refused as content, not as the cell fault the oracle reads."
			},
			{
				file: "packages/engine/src/ir/cells.ts",
				original: "\t\tif (code >= points) {",
				replacement: "\t\tif (code > points) {",
				why: "payloadsOfLiteral admits a payload code at the payload codes; an edit one up of the greatest code is refused as content, not as the code fault the oracle reads."
			},
			{
				file: "packages/engine/src/ir/cells.ts",
				original:
					'\ttext !== "" && isAsciiDigits(text, 0, text.length) && (text === "0" || !text.startsWith("0"))',
				replacement: '\ttext !== "" && isAsciiDigits(text, 0, text.length)',
				why: "A literal reads an element with a leading 0 as its value, a second spelling of one array; the edit is refused as content, not as the element fault the oracle reads."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\treturn n === undefined || n === 0n ? undefined : n",
				replacement: "\treturn n",
				why: "readLiteralPack reads a comment stating no payload code; the property fails where it is out of the form."
			}
		]
	})

/** An edit of an installed relation's arrays names the relation, every relation that reads the array where relations share it, the first cell it changes in each and its key, or the layout fault it makes, for every edit. Its budget is its suite's before it was a property (test/unit/physical/literal.test.ts at 4ca3036a): 60 runs and 120 steered cases. */
export const anEditOfAnInstalledRelationsArraysNamesTheRelationTheFirstCellItChangesAndItsKeyOrItsLayoutFault =
	property.explore(draws, {
		needs: {},
		budget: { floor: 15, steered: 120 },
		situations: [
			"a set",
			"a function",
			"a dependent key",
			"an edit out of order or range",
			"an edit of another constant",
			"an owner function",
			"an array two relations read"
		] satisfies ReadonlyArray<Reached<InstalledFeature>>,
		check: (_, c: Case<InstalledFeature>) => (d: InstalledDraw) =>
			Effect.sync(() => {
				const owned = succeeded(ownedInput(installedSchemaOf(d)))
				const installation: Installation = succeeded(
					fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
				)
				const keysOf = (relation: string): ReadonlyArray<ReadonlyArray<string>> =>
					relation === "Model"
						? Arr.map(odometer([2, 2]), ([v, k]) => [versionAt(defined(v)), kindAt(defined(k))])
						: pointsOf(d)
				/** A constant the names read: the relation whose it is, and whether its own or an owner function. */
				interface Named {
					readonly functions: ConstantFunctions
					readonly relation: string
					readonly owns: { readonly kind: "own" } | OwnerRole
				}
				/** Each constant the names read. */
				const constants = Arr.flatMap(
					["Model", ...keyedNamesOf(d)],
					(name): ReadonlyArray<Named> => {
						const closed = installation.names.closed(name)
						const owners: ReadonlyArray<Named> =
							closed.key.kind === "product"
								? []
								: [
										{ functions: closed.key.bases, relation: name, owns: { kind: "bases" } },
										...Arr.map(closed.key.counts, (functions, count): Named => ({
											functions,
											relation: name,
											owns: { kind: "count", count }
										}))
									]
						return [
							{ functions: closed.constant, relation: name, owns: { kind: "own" } },
							...owners
						]
					}
				)
				const packs = Arr.filter(
					installation.statements,
					(s): s is PackConstant => s.kind === "packConstant"
				)
				const elementsOf = (fn: string): ReadonlyArray<bigint> => {
					const p = defined(
						Option.getOrUndefined(Arr.findFirst(packs, (x) => printObjectName(x.function) === fn)),
						`the pack of ${fn}`
					)
					const read = oracleRead(p.text, p.layout)
					return read.kind === "elements" ? read.elements : assert.fail(`the drafted ${fn} reads`)
				}
				for (const p of packs) {
					const printed = printStatement(p)
					assert.equal(
						literalPackFault({ kind: "installation", installation }, printed, atInternals),
						undefined,
						"the drafted literal holds"
					)
					const fn = printObjectName(p.function)
					/** Each constant the names read the pack's function as, its cells' or its payloads'. */
					const owners = Arr.filter(
						constants,
						(k) =>
							printObjectName(k.functions.cells) === fn ||
							(k.functions.payloads.kind === "codes" &&
								printObjectName(k.functions.payloads.function) === fn)
					)
					if (Arr.some(owners, (k) => k.owns.kind !== "own")) {
						c.note("an owner function")
					}
					if (
						Arr.dedupe(Arr.flatMap(owners, (k) => (k.owns.kind === "own" ? [k.relation] : [])))
							.length > 1
					) {
						c.note("an array two relations read")
					}
					const was = elementsOf(fn)
					for (const edit of editsOf(p.text, p.layout)) {
						const fault = literalPackFault(
							{ kind: "installation", installation },
							restated(printed, p.text, edit.text),
							atInternals
						)
						const read = oracleRead(edit.text, p.layout)
						if (read.kind === "fault") {
							assert.deepEqual(
								fault,
								{ kind: "layout", function: fn, fault: read.fault },
								`${edit.what} of ${fn}`
							)
							c.note("an edit out of order or range")
							continue
						}
						const place = firstPlaceApart(was, read.elements)
						/**
						 * What the edit changes of `owner`'s rows, none for the pack no constant the names read: the first
						 * cell apart of a cells literal, or a payloads literal's first place apart read in the owner's cells,
						 * a place past them past every cell, and the cell's point where the owner is a relation's own.
						 */
						const partsOf = (owner: Named | undefined): Parting<CellApart> => {
							if (p.layout.kind === "cells") {
								const cell = firstCellApart(was, read.elements)
								return cell === undefined ? { kind: "alike" } : { kind: "cell", cell }
							}
							if (owner === undefined) {
								return { kind: "unplanned" }
							}
							if (place === undefined) {
								return { kind: "alike" }
							}
							const cell = elementsOf(printObjectName(owner.functions.cells))[place]
							return cell === undefined ? { kind: "past" } : { kind: "cell", cell }
						}
						/** The point of a relation's cell, its handles in key order. */
						const pointAt = (relation: string, cell: bigint): NonEmptyReadonlyArray<string> => {
							const point = defined(keysOf(relation)[Number(cell)], "the cell's point")
							return Arr.isReadonlyArrayNonEmpty(point) ? point : assert.fail("a key holds a field")
						}
						const readerOf = (owner: Named): PackReader => {
							const parts = partsOf(owner)
							switch (owner.owns.kind) {
								case "own":
									return {
										kind: "relation",
										relation: owner.relation,
										parts:
											parts.kind === "cell"
												? {
														...parts,
														key: { kind: "handles", handles: pointAt(owner.relation, parts.cell) }
													}
												: parts
									}
								case "bases":
								case "count":
									return { kind: "owner", relation: owner.relation, owns: owner.owns, parts }
							}
						}
						assert.deepEqual(
							fault,
							{
								kind: "content",
								function: fn,
								readers: canonicalReaders(
									Arr.isReadonlyArrayNonEmpty(owners)
										? Arr.map(owners, readerOf)
										: [{ kind: "unread", parts: partsOf(undefined) }]
								)
							},
							`${edit.what} of ${fn}`
						)
						c.note("an edit of another constant")
					}
				}
				c.note(d.shape)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the odometer and the dependent sum's enumeration of the key, and the oracle's reading of each literal"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/literal.test.ts#anEditOfAnInstalledRelationsArraysNamesTheRelationTheFirstCellItChangesAndItsKeyOrItsLayoutFault:-:1.1.0.2.3.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"C a function holding (v1, k1, p0), (v1, k1, p1) and (v1, k1, p2) at m0, m1 and m2, beside Model's three owners of 1, 2 and 3 positions, whose payloads are one function both read, so an edit of it changes Model's cell 0, (v0, k0), and C's cell 9, (v1, k1, p0); the fault named C's alone, the first relation the installation listed, where the oracle read Model's (seed 0x72d88864, case 92)",
				since: "2026-12-03"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/literal.ts",
				original: "\t\t\treturn x < y ? x : y",
				replacement: "\t\t\treturn x < y ? y : x",
				why: "Where two cells literals hold different indexes first, the later is named."
			},
			{
				file: "packages/engine/src/physical/ddl/literal.ts",
				original:
					"\tconst named = namedConstants(installation).filter((c) => readsFunction(c.functions, fn))\n",
				replacement:
					"\tconst named = namedConstants(installation)\n\t\t.filter((c) => readsFunction(c.functions, fn))\n\t\t.slice(0, 1)\n",
				why: "An edit of an array two relations read names the first relation the installation lists, alone, where the oracle reads each one's (the kept case)."
			},
			{
				file: "packages/engine/src/physical/ddl/literal.ts",
				original:
					"\t\t(a: PackReader, b: PackReader) => compareStrings(relationOf(a), relationOf(b)),",
				replacement:
					"\t\t(a: PackReader, b: PackReader) => compareStrings(relationOf(b), relationOf(a)),",
				why: "The readers of an array two relations read are named in the reverse order of their relations' names, not the canonical one (the kept case)."
			}
		]
	})
