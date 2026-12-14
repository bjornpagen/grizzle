/**
 * The keys a family axis references fit a B-tree entry for every value their columns admit, in any order of their
 * columns, or the schema is refused when it compiles with UnrepresentableKey, where PostgreSQL would refuse the first
 * write that outgrew them (54000). A fold's running value rides the axes in the UNIQUE grizzle plans for them, which the
 * author never declared, so a fold refused for it is refused by its own name, the field it steps and the bound its
 * fields declare (FoldFault), never by that UNIQUE.
 *
 * - A concat fold's axis key: the UNIQUE its predecessor and last axes reference, Line's (doc, at, ‹s›, after) for a concat
 *   fold that carries its running text `after` along them (laws/model/plan.ts #axis). The box: the fold's text, its
 *   pieces and accumulators one type, of no bound, or bounded by a domain to at most n bytes, or to at most n code
 *   points of 4 bytes each, with n every bound whose entry lies within one MAXALIGN step of BTMaxItemSize on either
 *   side, exhausted. The oracle: the B-tree entry nbtree.h bounds, counted by hand from the columns' layouts in any
 *   order as schema/representability.ts documents the count (entryBytes), refused exactly past BTMaxItemSize at the
 *   fold, by the fold's name, the largest byte bound that fits, counted by hand the same way (fittingBytes), and the
 *   running texts its digests would carry, and an unbounded text refused whatever its entry. Features: unbounded, and
 *   each bound's kind with each verdict.
 * - A sum fold's numeric: Entry's (account, at, after) for a sum of `amount` into Account's `total`, the amounts and
 *   accumulators one numeric type. The box: PostgreSQL's numeric of no typmod, and numeric(p, 2) at the least and the
 *   greatest precisions a field declares, exhausted. The oracle: a numeric of no typmod reaches numeric's own limit,
 *   far past BTMaxItemSize, and numeric(1000, 2), the widest a field declares, takes numeric_maximum_size's 512 bytes
 *   beside a uuid and a bigint: refused for no precision by the fold's name, installed for any. Features: refused,
 *   installed.
 * - A carried set's key: a set an axis carries is its roster's bit(n), n every code the roster has minted, holes
 *   included, sized exactly by the installation's codes (physical/ddl/tables.ts setUniqueBound), so a roster pruned of
 *   many handles refuses the UNIQUE when it is compiled rather than at an insert. The box: Tag's codes its two live
 *   handles, then every count of holes whose codes lie within a MAXALIGN step's worth of bytes of the most that fit,
 *   exhausted. The oracle: the entry counted by hand, a bit(n)'s varlena header, its 4-byte bit count and a byte per
 *   eight codes after Line's (order, at, ‹s›), each datum after its worst padding. Features: an entry at the bound, an
 *   entry past it.
 */

import { assert, assertVariant, like, matchers } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { btreeMaxItemSize, indexMaxKeys, typlens } from "#compiler/schema/representability.ts"
import { refused, refusedKey, succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownedInput } from "#test/support/policy.ts"
import {
	bytesOf,
	codesWith,
	docSchema,
	entryBytes,
	entryOf,
	fittingBytes,
	type Feature,
	fittingCodes,
	live,
	type NumericFeature,
	numericGen,
	type NumericType,
	owned,
	setBytes,
	type SetFeature,
	sumSchema,
	sumsSchema,
	textGen,
	twoFoldsSchema,
	type Unbounded,
	unboundedFamilySchema,
	unboundeds,
	type TextType,
	verdictOf
} from "#test/unit/laws/model/axis-keys.fixtures.ts"

/** A family axis's key fits a B-tree entry for every value of the accumulators it carries, in any order of its columns, or is refused as UnrepresentableKey. */
export const aFamilyAxissKeyFitsABTreeEntryForEveryValueOfTheAccumulatorsItCarriesOrIsRefusedAsUnrepresentableKey =
	property.exhaust(finite(textGen), {
		needs: {},
		situations: [
			"unbounded",
			["octets", "an entry within the bound"],
			["octets", "an entry at the bound"],
			["octets", "an entry past the bound"],
			["code points", "an entry within the bound"],
			["code points", "an entry at the bound"],
			["code points", "an entry past the bound"]
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (t: TextType) =>
			Effect.sync(() => {
				const desc = docSchema(t)
				const owned = succeeded(ownedInput(desc))
				const compiled = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
				const bytes = bytesOf(t)
				if (bytes === undefined) {
					c.note("unbounded")
				} else {
					c.pair(t.kind, verdictOf(bytes))
				}
				if (bytes !== undefined && entryBytes(bytes) <= btreeMaxItemSize) {
					succeeded(compiled, `an entry of ${entryBytes(bytes)} bytes fits`)
					return
				}
				const reason = refusedKey(refused(compiled, "UnrepresentableKey"))
				const foldAt = Arr.findFirstIndex(desc.statements, (s) => s.kind === "fold")
				assert.deepEqual(
					reason.at.path,
					["statements", ...Option.toArray(foldAt)],
					"the refusal is the fold's"
				)
				assertVariant(reason, "kind", "fold", "the fold's refusal")
				assert.deepEqual(
					reason.fold,
					{
						monoid: "concat",
						step: { kind: "value", relation: "Line", field: "piece" },
						owner: "Doc",
						end: "text"
					},
					"the fold the author declared, by the field it steps"
				)
				const text = {
					accumulator: "after",
					limit: btreeMaxItemSize,
					largest: fittingBytes,
					running: { before: "before", after: "after", end: "text" }
				}
				assert.deepEqual(
					reason.fault,
					bytes === undefined
						? { kind: "unboundedText", ...text }
						: { kind: "boundedText", bytes: entryBytes(bytes), ...text }
				)
			}),
		oracle: {
			kind: "specification",
			name: "nbtree.h's BTMaxItemSize over the entry counted from the columns' layouts"
		},
		box: "a concat fold's text of no bound, or of a byte or code point bound whose entry is within a MAXALIGN step of BTMaxItemSize",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/representability.ts",
				original: "\treturn bytes > btreeMaxItemSize",
				replacement: "\treturn bytes >= btreeMaxItemSize",
				why: "An entry of exactly BTMaxItemSize is refused (schema/representability.ts btreeEntry); the concat fold's axis key fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\t\tat: this.#recognizer.foldLaw(familyKey(this.#family.id), carried.at).law.loc,",
				replacement: "\t\t\tat: this.#loc,",
				why: "The fold's refusal points at the statement whose law planned its family first, its ordered family's, not at the fold the author fixes; the concat fold's axis key fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\trest.some((c) => c.nullable)\n\t\t\t)",
				replacement: "\t\t\t\ttrue\n\t\t\t)",
				why: "The largest byte bound a refused fold names counts a null bitmap its axis's key never holds, a MAXALIGN step short of the bound that fits; the concat fold's axis key fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t.map((c) => this.#unboundedFold(c, targetColumns))\n",
				replacement: "\t\t\t.map(() => undefined)\n",
				why: "A fold's running text past the entry refused by the UNIQUE grizzle plans for its axes, (doc, at, after), which the author never declared, where the fold and its byte bound are what the author fixes."
			},
			{
				file: "packages/engine/src/schema/representability.ts",
				original: "\t\t\t(offset, c) => afterAtWorst(offset, c.datum),",
				replacement: "\t\t\t(offset, c) => alignUp(offset, c.datum.align) + c.datum.bytes,",
				why: "An entry measured in its own order as if every offset were exact: the fold's text past the any-order bound is admitted, its UNIQUE and the axes referencing it deciding apart."
			}
		]
	})

/** A carried set's key is sized by its roster's codes, holes included, and refused past the bound. */
export const aCarriedSetsKeyIsSizedByItsRostersCodesHolesIncludedAndRefusedPastTheBound =
	property.exhaust(finite(int(fittingCodes - live - 8, fittingCodes - live + 8)), {
		needs: {},
		situations: ["an entry at the bound", "an entry past it"] satisfies ReadonlyArray<
			Reached<SetFeature>
		>,
		check: (_, c: Case<SetFeature>) => (holes: number) =>
			Effect.sync(() => {
				const codes = live + holes
				const compiled = fixtureInstallation(
					owned,
					completeInstallOptions(owned, testKey, [], [], codesWith(holes), "pinned")
				)
				const bytes = entryOf(codes)
				if (bytes <= btreeMaxItemSize) {
					succeeded(compiled, `${holes} holes: an entry of ${bytes} bytes fits`)
					c.note(bytes === btreeMaxItemSize ? "an entry at the bound" : "an entry within the bound")
					return
				}
				const reason = refusedKey(refused(compiled, "UnrepresentableKey"))
				assertVariant(reason.fault, "kind", "btreeEntry", "refused for its B-tree entry")
				like(reason.fault, {
					kind: "btreeEntry",
					bytes,
					limit: btreeMaxItemSize,
					datums: [
						{ field: "order", bytes: typlens.uuid },
						{ field: "at", bytes: typlens.int8 },
						{ field: matchers.any(String), bytes: typlens.int8 },
						{ field: "after", bytes: setBytes(codes) }
					]
				})
				c.note("an entry past it")
			}),
		oracle: {
			kind: "specification",
			name: "VARBITTOTALLEN and nbtree.h's BTMaxItemSize, counted by hand"
		},
		box: "Tag's two live handles and every count of holes within eight codes of the most that fit",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/tables.ts",
				original: "\t\t\t\t? setDatumBound(codecOf(b.names.codes, base.roster).size)",
				replacement: "\t\t\t\t? setDatumBound(codecOf(b.names.codes, base.roster).size - 8)",
				why: "A set's datum counted a byte short (physical/ddl/tables.ts setUniqueBound); the carried set's key fails."
			}
		]
	})

/** A sum fold over a numeric of no precision is refused by its own name, its summed field and its precision; a sum of a declared precision installs. */
export const aSumFoldOverANumericOfNoPrecisionIsRefusedByItsOwnNameItsSummedFieldAndItsPrecisionAndOneOfADeclaredPrecisionInstalls =
	property.exhaust(finite(numericGen), {
		needs: {},
		situations: ["refused", "installed"] satisfies ReadonlyArray<Reached<NumericFeature>>,
		check: (_, c: Case<NumericFeature>) => (t: NumericType) =>
			Effect.sync(() => {
				const desc = sumSchema(t)
				const owned = succeeded(ownedInput(desc))
				const compiled = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
				if (t.kind === "precise") {
					succeeded(compiled, `a sum of numeric(${t.precision}, ${t.scale}) installs`)
					c.note("installed")
					return
				}
				const reason = refusedKey(refused(compiled, "UnrepresentableKey"))
				const foldAt = Arr.findFirstIndex(desc.statements, (s) => s.kind === "fold")
				assert.deepEqual(
					reason.at.path,
					["statements", ...Option.toArray(foldAt)],
					"the refusal is the fold's"
				)
				assertVariant(reason, "kind", "fold", "the fold's refusal")
				assert.deepEqual(
					reason.fold,
					{
						monoid: "sum",
						step: { kind: "value", relation: "Entry", field: "amount" },
						owner: "Account",
						end: "total"
					},
					"the fold the author declared, by the field it sums"
				)
				assert.ok(
					reason.fault.kind === "precision" &&
						reason.fault.accumulator === "after" &&
						reason.fault.bytes > btreeMaxItemSize,
					"refused for the precision its running sum lacks, past the item limit"
				)
				c.note("refused")
			}),
		oracle: {
			kind: "specification",
			name: "numeric.c's limit on a numeric of no typmod and numeric_maximum_size of a declared precision, against nbtree.h's BTMaxItemSize"
		},
		box: "PostgreSQL's numeric of no typmod, and numeric(p, 2) at the least and the greatest precisions a field declares",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tif (datum !== undefined && bytes <= btreeMaxItemSize) {",
				replacement: "\t\tif (datum !== undefined) {",
				why: "The bound check on a fold's running value dropped where the value has a bound at all: a sum of a numeric of no typmod passes the fold, so the UNIQUE grizzle plans for its axes refuses it, a key the author never declared, where the fold and the precision its fields lack are what the author fixes."
			}
		]
	})

/** Of two folds whose running texts ride one axis UNIQUE, the one whose text alone overfills it is refused by its own name; where both do, the UNIQUE is. */
export const ofTwoFoldsWhoseRunningTextsRideOneAxisKeyTheOneWhoseTextAloneOverfillsItIsRefusedByItsOwnName =
	property.exhaust(
		finite((s) => s.draw(element(unboundeds))),
		{
			needs: {},
			situations: [...unboundeds] satisfies ReadonlyArray<Reached<Unbounded>>,
			check: (_, c: Case<Unbounded>) => (u) =>
				Effect.sync(() => {
					c.note(u)
					const desc = twoFoldsSchema(u)
					const compiled = fixtureInstallation(
						succeeded(ownedInput(desc)),
						installOptions(succeeded(ownedInput(desc)), testKey, "pinned")
					)
					switch (u) {
						case "none":
							succeeded(compiled, "two folds of bounded texts install")
							return
						case "fold 0":
						case "fold 1": {
							const k = u === "fold 0" ? 0 : 1
							const reason = refusedKey(refused(compiled, "UnrepresentableKey"))
							assertVariant(reason, "kind", "fold", "the fold's refusal")
							assert.deepEqual(
								reason.fold,
								{
									monoid: "concat",
									step: { kind: "value", relation: "Line", field: `p${k}` },
									owner: "Doc",
									end: `t${k}`
								},
								"the fold whose text alone overfills the axes' UNIQUE"
							)
							assert.deepEqual(
								reason.at.path,
								["statements", 1 + k],
								"at that fold's own statement"
							)
							assert.ok(reason.fault.accumulator === `a${k}`, "its running text")
							return
						}
						case "both": {
							const keys = refused(compiled, "UnrepresentableKey").reason.keys
							assert.ok(
								Arr.every(keys, (k) => k.kind === "lawIndex" && k.fault.kind === "unboundedText"),
								"neither fold alone overfills the UNIQUE, so the UNIQUE is refused"
							)
							return
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "laws/model/plan.ts #unboundedFold: a fold is refused by its own name exactly where its accumulator alone overfills the axes' UNIQUE"
			},
			box: "two concat folds over one family, each of a bounded text or of none",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: "\t\t\t.map((c) => this.#unboundedFold(c, targetColumns))\n",
					replacement:
						"\t\t\t.slice(0, 1)\n\t\t\t.map((c) => this.#unboundedFold(c, targetColumns))\n",
					why: "Only the first fold an axis carries is weighed: an unbounded second fold beside a bounded first is refused as the UNIQUE's, never by the fold the author declared."
				}
			]
		}
	)

/** A family axis's UNIQUE past INDEX_MAX_KEYS columns is refused as UnrepresentableKey with every other unrepresentable key; one at the limit installs. */
export const aFamilyAxissUniquePastIndexMaxKeysColumnsIsRefusedAsUnrepresentableKey =
	property.exhaust(
		finite((s) => s.draw(element([indexMaxKeys - 3, indexMaxKeys - 2] as const))),
		{
			needs: {},
			situations: ["at the limit", "past the limit"] satisfies ReadonlyArray<
				Reached<"at the limit" | "past the limit">
			>,
			check: (_, c: Case<"at the limit" | "past the limit">) => (folds) =>
				Effect.sync(() => {
					const desc = sumsSchema(folds)
					const owned = succeeded(ownedInput(desc))
					const compiled = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
					if (folds + 3 <= indexMaxKeys) {
						c.note("at the limit")
						succeeded(compiled, `an axis UNIQUE of ${folds + 3} columns installs`)
						return
					}
					c.note("past the limit")
					const keys = refused(compiled, "UnrepresentableKey").reason.keys
					assert.ok(
						Arr.every(keys, (k) => k.fault.kind === "columns" && k.fault.limit === indexMaxKeys),
						"refused for its columns past INDEX_MAX_KEYS"
					)
				}),
			oracle: {
				kind: "specification",
				name: "pg_config_manual.h INDEX_MAX_KEYS, 32 columns an index holds"
			},
			box: "an ordered family with sum folds riding its axes, their UNIQUE at INDEX_MAX_KEYS columns or one past",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original:
						"\tconst count = indexColumns(columns.length)\n\tif (!count.ok) {\n\t\treturn count\n\t}\n\tconst bytes = btreeEntryBytes(columns)",
					replacement: "\tconst bytes = btreeEntryBytes(columns)",
					why: "A planned UNIQUE past INDEX_MAX_KEYS columns is admitted: PostgreSQL refuses the installation's CREATE (54011)."
				}
			]
		}
	)

/**
 * A family's law column is named by what it is wherever a refusal names it: an ordered family whose owner and members
 * are keyed by a text of no byte bound has its axes' UNIQUEs refused, each key naming the member's drawn successor of
 * the family's count as itself, `next Doc.n`. Its budget is its one case.
 */
export const aRefusedAxisUniqueNamesItsDrawnSuccessorAsItself = property.exhaust(
	finite((source) => source.draw(element(["a text of no byte bound" as const]))),
	{
		box: "an ordered family over Doc and Line, each keyed by a text of no byte bound",
		needs: {},
		situations: ["a text of no byte bound"] satisfies ReadonlyArray<
			Reached<"a text of no byte bound">
		>,
		check: (_, c: Case<"a text of no byte bound">) => (cell) =>
			Effect.sync(() => {
				c.note(cell)
				const desc = unboundedFamilySchema
				const owned = succeeded(ownedInput(desc))
				const keys = refused(
					fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
					"UnrepresentableKey"
				).reason.keys
				const axes = Arr.flatMap(keys, (k) =>
					k.kind === "lawIndex" && k.index.kind === "axisUnique" ? [k.key] : []
				)
				assert.ok(Arr.isReadonlyArrayNonEmpty(axes), "an axis's UNIQUE refused")
				for (const key of axes) {
					assert.deepEqual(key, ["doc", "at", "next Doc.n"], "the drawn successor named as itself")
				}
			}),
		oracle: {
			kind: "specification",
			name: "laws/model/plan.ts lawColumnText, each law column by what it holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: `return \`\${c.draws.kind} \${c.draws.family.owner}.\${c.draws.family.count}\${\n\t\t\t\tc.draws.kind === "before" || c.draws.kind === "after"\n\t\t\t\t\t? \` \${c.draws.fold} \${c.draws.plane}\`\n\t\t\t\t\t: ""\n\t\t\t}\`\n\t\tcase "indexPred":\n\t\t\treturn \`indexPred \${c.named.owner}.\${c.named.count}\``,
				replacement: `return \`indexPred \${c.draws.family.owner}.\${c.draws.family.count}\`\n\t\tcase "indexPred":\n\t\t\treturn \`\${c.named.kind} \${c.named.owner}.\${c.named.count}\``,
				why: "lawColumnText's drawn and counted-predecessor arms swap their words (the census's operator mutant 8ff921a20b, restated to a mutant that types): a drawn column is named by its family's predecessor's words and the refusal of an axis's UNIQUE names its drawn successor as a predecessor."
			}
		]
	}
)
