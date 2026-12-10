/**
 * Descriptions (ir/desc.ts), the boundary every artifact a JavaScript author writes is decoded at, over the samples of
 * every kind, a corpus of them and generated expressions.
 *
 * - Locations: every node an author leaves unlocated is located by its path, and a stated location is kept.
 * - Combinators: a query keeps the order of its combinators; two chains are one description exactly when they are one
 *   chain, and each round-trips JSON.
 * - Ordered: an Ordered is admitted exactly where a whole query stands.
 * - Arms: a scale and an aggregate's argument decode exactly where their arm states them, refused at their own path
 *   anywhere else.
 * - Corruptions: a description broken at one part or one rule is refused, and every other decodes.
 * - Nesting: an in-memory description of any depth decodes without deepening the stack, a cyclic one is refused, and a
 *   shared value is no cycle.
 * - Literals: bigint, Numeric, Money and Vector travel as tagged strings and a leading tilde is escaped; generated
 *   expressions round-trip JSON to one canonical text; an empty and or or is its builder's constant.
 *
 * Oracles: each rule of the boundary as a checker, the round trip through JSON, and the builders' own constants.
 *
 * Features: as each search names them: every kind located and stated, chains told apart (by a take's count alone among
 * them) and alike, every position of an Ordered, each arm decoded and refused, live and every corruption, each nesting,
 * each tag, each empty connective in each place.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, containsText, lacksText, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import {
	aimed,
	boolean,
	constant,
	element,
	finite,
	int,
	map,
	oneOf,
	weighted,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { type CorruptedFeature, corruptedFeature } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, pipe, String as Str } from "effect"
import { type Canonicalizable, canonicalTag } from "#compiler/core/canonical.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import { decodeDesc, descText, descToJson } from "#compiler/ir/desc.ts"
import { Logic } from "#compiler/public/compute.ts"
import { predicateExpr } from "#compiler/scalar/compute/term.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { refusalLoc, succeeded } from "#test/support/assert.ts"
import { descFromJson } from "#test/support/describe.ts"
import type { AuthoredExprDesc as ExprDesc } from "#test/support/fixtures/ir/desc.ts"
import { pickFrom, pickGen } from "#test/support/pick.ts"
import { fail } from "#test/support/unit/ir/fixture.ts"
import {
	budgetRule,
	chain,
	type ChainCase,
	type ChainFeature,
	chainAims,
	chained,
	corpusGen,
	countSwapped,
	decodeHanded,
	descCaseGen,
	descCorruptionAims,
	descCorruptions,
	type DescRule,
	editedAt,
	emptied,
	emptiedAims,
	emptiedGen,
	type EmptyFeature,
	exprsGen,
	literalsOf,
	located,
	type LocatedCase,
	type LocatedFeature,
	locatedAims,
	type Nesting,
	notChain,
	type OrderedCase,
	orderedAims,
	ownedGen,
	queryPlaceOf,
	queried,
	queriesIn,
	type QueryPlace,
	reach,
	refuses,
	sampleCaseGen,
	roundTrips,
	rule,
	rules,
	sameChain,
	space,
	stated,
	statedAt,
	type TagFeature,
	tagAims,
	tagOf,
	throughJson,
	top,
	versioned,
	wholePlaces
} from "#test/unit/ir/desc.fixtures.ts"

/**
 * Descriptions locates every node a JavaScript author leaves unlocated by its path, and keeps a stated location.
 *
 * Its space is aimed (desc.fixtures.ts locatedAims): a steered case whose turn aims at a pending situation is a sample
 * of the kind aimed at, as it stands or with a location stated at one of its located nodes.
 *
 * @limitKind derived
 * @owner test/unit/ir/desc.test.ts's locations property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:781 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (locatedAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 2000 was the suite's measured coverage count
 */
export const descriptionsLocatesEveryNodeAJavaScriptAuthorLeavesUnlocatedByItsPathAndKeepsAStatedLocation =
	property.explore(
		steeredAtList((source): LocatedCase => {
			const [kind, value] = source.draw(corpusGen)
			const sites = Arr.map(located(succeeded(decodeHanded(kind, value)), []), (l) => l.path)
			const site = source.draw(pickGen)
			return {
				kind,
				value,
				site: pickFrom<"none" | ReadonlyArray<string | number>>(["none", ...sites], site)
			}
		}, locatedAims),
		{
			needs: {},
			budget: { floor: 75, steered: locatedAims.length },
			situations: Arr.map(locatedAims, ([s]) => s) satisfies ReadonlyArray<Reached<LocatedFeature>>,
			check:
				(_, c: Case<LocatedFeature>) =>
				({ kind, value, site }) =>
					Effect.sync(() => {
						const input = site === "none" ? value : statedAt(value, site, stated)
						assert.equal(succeeded(descText(input)), succeeded(descText(value)))
						if (site !== "none") {
							assert.notDeepEqual(succeeded(descToJson(input)), succeeded(descToJson(value)))
						}
						/** One label names the description every unstated location lies in; the path is the node's own. */
						const labels = new Set<unknown>()
						for (const l of located(succeeded(decodeHanded(kind, input)), [])) {
							const isStated =
								site !== "none" &&
								l.path.length === site.length &&
								Arr.every(l.path, (p, i) => p === site[i])
							c.note(isStated ? `stated ${kind}` : `located ${kind}`)
							if (isStated) {
								assert.deepEqual(l.loc, stated)
								continue
							}
							assert.ok(l.loc !== null && typeof l.loc === "object", "a location")
							assert.deepEqual(Reflect.get(l.loc, "path"), l.path)
							labels.add(Reflect.get(l.loc, "label"))
						}
						assert.ok(
							labels.size <= 1,
							`one description label: ${Arr.join(
								Arr.map([...labels], (label) => String(label)),
								", "
							)}`
						)
					}),
			oracle: { kind: "universal", name: "a node's location is its path, a stated one kept" },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/shape.ts",
					original:
						'\t\t\t("loc" in out ? parseSourceLoc(out.loc) : undefined) ?? SourceLoc(path.subject, path.keys)',
					replacement:
						'\t\t\t("loc" in out ? parseSourceLoc(out.loc) : undefined) ?? SourceLoc(path.subject, path.keys.slice(0, -1))',
					why: "A node its author leaves unlocated is located at its parent's path, not its own; the locations property fails."
				}
			]
		}
	)

/**
 * Descriptions keeps the order of a query's combinators: two chains are one description exactly when they are one
 * chain.
 *
 * Its space is aimed (desc.fixtures.ts chainAims): a steered case whose turn aims at a pending situation is a pair of
 * chains built to reach it.
 *
 * @limitKind derived
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:922 at 8cad5bce)
 */
export const descriptionsKeepsTheOrderOfAQuerysCombinatorsTwoChainsAreOneDescriptionExactlyWhenTheyAreOneChain =
	property.explore(
		aimed((source): ChainCase => {
			const overRecursion = source.draw(boolean)
			const a = source.draw(chain)
			/** Another chain, or the same one with its takes' counts swapped: told apart by its counts alone. */
			const b = source.draw(oneOf([chain, constant(Arr.map(a, countSwapped))]))
			return [overRecursion, a, b] as const
		}, chainAims),
		{
			needs: {},
			budget: { floor: 125 },
			check:
				(_, c: Case<ChainFeature>) =>
				([overRecursion, a, b]) =>
					Effect.sync(() => {
						const start = overRecursion ? reach : rules(budgetRule)
						if (overRecursion) {
							c.note("over a recursion")
						}
						const [qa, qb] = [versioned(chained(start, a)), versioned(chained(start, b))]
						const [da, db] = [decodeDesc("query", qa), decodeDesc("query", qb)]
						if (!da.ok || !db.ok) {
							c.note("a chain refused")
							return
						}
						const same = sameChain(a, b)
						c.note(same ? "one chain" : "two chains told apart")
						if (!same && sameChain(Arr.map(a, countSwapped), b)) {
							c.note("two chains told apart by a take's count alone")
						}
						assert.equal(roundTrips(qa) === roundTrips(qb), same)
					}),
			oracle: {
				kind: "specification",
				name: "two chains of combinators are one description exactly when they are one chain"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/desc.ts",
					original: "encode(desc, withoutSourceLocs)",
					replacement:
						'encode(desc, { omit: (key, value) => withoutSourceLocs.omit(key, value) || key === "k" })',
					why: "The identity text omits a take's count, so take(2) and take(5) are one description; the combinators property fails."
				}
			]
		}
	)

/** Every place a query stands, each aimed at by a sample's query there. */
const orderedPlaceAims = orderedAims([
	"a page's query",
	"an attachment child",
	"a read-back",
	"a workload program",
	"an imported source",
	"a ChangeSet member",
	"a derived definition"
])

/**
 * Descriptions admits an Ordered exactly where a whole query stands.
 *
 * Its space is aimed (desc.fixtures.ts orderedAims): a steered case whose turn aims at a pending place is a sample's
 * query at that place.
 *
 * @limitKind derived
 * @owner test/unit/ir/desc.test.ts's Ordered property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:1127 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (orderedAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 2000 was the suite's measured coverage count
 */
export const descriptionsAdmitsAnOrderedExactlyWhereAWholeQueryStands = property.explore(
	steeredAtList(
		(source): OrderedCase =>
			[pickFrom(queried, source.draw(pickGen)), source.draw(pickGen)] as const,
		orderedPlaceAims
	),
	{
		needs: {},
		budget: { floor: 50, steered: orderedPlaceAims.length },
		situations: Arr.map(orderedPlaceAims, ([s]) => s) satisfies ReadonlyArray<Reached<QueryPlace>>,
		check:
			(_, c: Case<QueryPlace>) =>
			([[kind, value], pick]) =>
				Effect.sync(() => {
					const path = pickFrom(nonEmpty(queriesIn(value), "a query's place"), pick)
					const place = queryPlaceOf(kind, value, path)
					if (place === undefined) {
						return assert.fail(
							`a query description at a place of no name: ${Formatter.format(path)}`
						)
					}
					c.note(place)
					const placed = editedAt(value, path, () => top)
					if (wholePlaces.includes(place)) {
						succeeded(decodeHanded(kind, placed))
						return
					}
					refuses(kind, placed)
				}),
		oracle: {
			kind: "specification",
			name: "an Ordered stands where a whole query does: a page, a child, a read-back, a program"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\t\t\t(m) => m >= 1 && m <= allenMaskMax,",
				replacement: "\t\t\t(m) => m >= 1 && m > allenMaskMax,",
				why: "Operator mutant (comparison) at packages/engine/src/ir/desc.ts:1718 in <module>: `<=` becomes `>`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	}
)

/** Descriptions decodes a scale and an aggregate's argument exactly where their arm states them, and refuses each anywhere else. */
export const descriptionsDecodesAScaleAndAnAggregatesArgumentExactlyWhereTheirArmStatesThemAndRefusesEachAnywhereElse =
	property.exhaust(finite(space), {
		needs: {},
		situations: [
			"scale refused",
			"scale decoded",
			"aggregate refused",
			"aggregate decoded"
		] satisfies ReadonlyArray<
			Reached<"scale refused" | "scale decoded" | "aggregate refused" | "aggregate decoded">
		>,
		check:
			(_, n: Case<"scale refused" | "scale decoded" | "aggregate refused" | "aggregate decoded">) =>
			(c) =>
				Effect.sync(() => {
					switch (c.kind) {
						case "compute": {
							const args = Arr.map(indices(c.args), (i) => ({
								kind: "field",
								field: `f${i}`
							}))
							/** matchesWithin states its octets, which its arm holds whatever the case's scale. */
							const stated =
								c.fn === "matchesWithin"
									? { kind: "compute", fn: c.fn, args, octets: 0 }
									: { kind: "compute", fn: c.fn, args }
							const decoded = decodeDesc(
								"expr",
								Option.match(c.scale, {
									onNone: () => stated,
									onSome: (scale) => ({ ...stated, scale })
								})
							)
							const admitted =
								c.fn === "round" || c.fn === "trunc"
									? Option.isSome(c.scale)
									: Option.isNone(c.scale)
							assert.equal(decoded.ok, admitted, `${c.fn} with scale ${Formatter.format(c.scale)}`)
							if (decoded.ok) {
								n.note("scale decoded")
								return
							}
							n.note("scale refused")
							assert.equal(decoded.error.reason._tag, "MalformedDescription")
							assert.ok(
								refusalLoc(decoded.error).path.includes("scale"),
								`${c.fn}: refused at its scale`
							)
							return
						}
						case "aggregate": {
							const term = c.arg
								? { kind: "aggregate", fn: c.fn, arg: { kind: "var", var: "v1" } }
								: { kind: "aggregate", fn: c.fn }
							const decoded = decodeDesc("rule", { ...rule, head: { n: term } })
							assert.equal(decoded.ok, c.arg === (c.fn !== "count"), `${c.fn} with arg ${c.arg}`)
							n.note(decoded.ok ? "aggregate decoded" : "aggregate refused")
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "a scale exactly where round and trunc state one, every one of theirs, an argument where an aggregate reads one"
		},
		box: "every function of the catalogue on 1 to 4 arguments with no scale or a scale of -2 to 4, and every aggregate with an argument or none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\tadd: unscaledCompute,",
				replacement: "\tadd: scaledCompute,",
				why: "add decodes a scale; the arms property fails."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\ttrunc: scaledCompute,",
				replacement: "\ttrunc: unscaledCompute,",
				why: "trunc decodes with no scale and refuses one, trunc(x) and trunc(x, 0) two spellings again where trunc states its scale; the arms property fails."
			}
		]
	})

/**
 * Descriptions refuses every description broken at one part or one rule, and decodes every other.
 *
 * Its space is aimed (desc.fixtures.ts descCorruptionAims): a steered case whose turn aims at a pending situation is a
 * sample, live or broken at a site of the rule aimed at.
 *
 * @limitKind derived
 * @owner test/unit/ir/desc.test.ts's corruptions property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:1554 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (descCorruptionAims, an aim for every situation), and the runner's turns
 *   aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending
 *   after as many steered cases as there are situations, where 3000 was the suite's measured coverage count
 */
export const descriptionsRefusesEveryDescriptionBrokenAtOnePartOrOneRuleAndDecodesEveryOther =
	property.explore(steeredAtList(descCaseGen, descCorruptionAims), {
		needs: {},
		budget: { floor: 125, steered: descCorruptionAims.length },
		situations: Arr.map(descCorruptionAims, ([s]) => s) satisfies ReadonlyArray<
			Reached<CorruptedFeature<DescRule>>
		>,
		check: (_, n: Case<CorruptedFeature<DescRule>>) => (c) =>
			Effect.sync(() => {
				n.note(corruptedFeature(c))
				if (c.kind === "live") {
					succeeded(decodeHanded(c.value[0], c.value[1]))
					return
				}
				refuses(c.refusal, c.value)
			}),
		oracle: {
			kind: "specification",
			name: "each rule of the Description boundary, broken at its site"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: '\t\t\t\t\t\tS.uniqueArray(orderDescShape, (o) => o.column, "order columns"),',
				replacement: "\t\t\t\t\t\tS.array(orderDescShape),",
				why: "An order naming a column twice decodes; the corruptions property fails."
			}
		]
	})

/** Descriptions refuses every sample broken at any site of any rule, and decodes every sample. */
export const descriptionsRefusesEverySampleBrokenAtAnySiteOfAnyRuleAndDecodesEverySample =
	property.exhaust(finite(sampleCaseGen), {
		needs: {},
		situations: [
			"live",
			...Arr.map(descCorruptions, (c): CorruptedFeature<DescRule> => `${c.from} ${c.rule}`)
		] satisfies ReadonlyArray<Reached<CorruptedFeature<DescRule>>>,
		check: (_, n: Case<CorruptedFeature<DescRule>>) => (c) =>
			Effect.sync(() => {
				n.note(corruptedFeature(c))
				if (c.kind === "live") {
					succeeded(decodeHanded(c.value[0], c.value[1]))
					return
				}
				refuses(c.refusal, c.value)
			}),
		oracle: {
			kind: "specification",
			name: "each rule of the Description boundary, broken at its site"
		},
		box: "every sample description, live and broken at each site of each rule",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					'\tnamed: notOrdered(S.located(S.structWith({ input: stageInput, name }, loc)), "named"),',
				replacement: "\tnamed: S.located(S.structWith({ input: stageInput, name }, loc)),",
				why: 'named is admitted over an Ordered; the corruptions property fails at "on an Ordered, only take: no named".'
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					"\t\t\t(r) => r.primaryKey.every((f) => keyWriting(r.fields, f)) && placesOrderedByOther(r.fields),",
				replacement: "\t\t\t(r) => r.primaryKey.every((f) => keyWriting(r.fields, f)),",
				why: 'A decoded relation whose place is ordered by itself or by no field of it decodes; the corruptions property fails at "a place is ordered by another field of its relation".'
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\treturn desc.relations.every((r) => !below.has(r.name))\n",
				replacement: "\treturn true\n",
				why: 'A level that declares a relation a level below it declares decodes; the corruptions property fails at "a level declares only the relations it introduces".'
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					'\t\tcase "place":\n\t\t\treturn decl.type.kind === "domain" && decl.type.name === naturalName\n',
				replacement: '\t\tcase "place":\n\t\t\treturn true\n',
				why: 'A decoded place of a type other than natural decodes, and installs a column the insert stamps with a natural; the corruptions property fails at "a field is of a type its writing writes".'
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: 'const namedColumnType = (desc: FieldDesc): boolean => desc.kind !== "uuid"',
				replacement: "const namedColumnType = (desc: FieldDesc): boolean => true",
				why: 'A decoded relation or closed relation holding a bare uuid column decodes; the corruptions property fails at "a column says whose id it holds".'
			}
		]
	})

/** Descriptions decodes an in-memory expression nested to any depth, and refuses a cyclic one. */
export const descriptionsDecodesAnInMemoryExpressionNestedToAnyDepthAndRefusesACyclicOne =
	property.exhaust(
		finite(
			oneOf<Nesting>([
				map(element([0, 1, 2, 100_000]), (depth): Nesting => ({
					kind: "a chain",
					depth
				})),
				(source) => {
					const length = source.draw(int(1, 4))
					return { kind: "a cycle", length, back: source.draw(int(0, length - 1)) }
				},
				constant<Nesting>({ kind: "an array cycle" }),
				map(int(0, 3), (depth): Nesting => ({ kind: "shared", depth }))
			])
		),
		{
			needs: {},
			situations: ["a chain", "a cycle", "an array cycle", "shared"] satisfies ReadonlyArray<
				Reached<Nesting["kind"]>
			>,
			check: (_, c: Case<Nesting["kind"]>) => (n) =>
				Effect.sync(() => {
					c.note(n.kind)
					switch (n.kind) {
						case "a chain": {
							/** The var at the bottom of `depth` r.not lies inside `depth` containers. */
							const chain = notChain(n.depth, { kind: "var", var: "v" })
							succeeded(decodeDesc("expr", chain))
							return
						}
						case "a cycle": {
							/** A chain of `length` r.not whose last argument is the one `back` levels below the root. */
							const nodes = Array.from({ length: n.length }, (): { kind: "not"; arg: unknown } => ({
								kind: "not",
								arg: undefined
							}))
							for (const [i, node] of nodes.entries()) {
								node.arg = i + 1 < nodes.length ? nodes[i + 1] : nodes[n.back]
							}
							assert.equal(fail(decodeDesc("expr", nodes[0])).reason._tag, "MalformedDescription")
							return
						}
						case "an array cycle": {
							const loop: Array<unknown> = []
							loop.push({ kind: "var", var: "v" }, { kind: "and", args: loop })
							assert.equal(
								fail(decodeDesc("expr", { kind: "and", args: loop })).reason._tag,
								"MalformedDescription"
							)
							return
						}
						case "shared": {
							const shared: ExprDesc = { kind: "var", var: "v" }
							succeeded(
								decodeDesc("expr", { kind: "and", args: [notChain(n.depth, shared), shared] })
							)
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "any depth decodes as its text does, a cycle is MalformedDescription, and a shared value is no cycle"
			},
			box: "chains of r.not 0, 1, 2 and 100,000 deep, every cycle of 1 to 4 parts back to any of them, an array cycle, and a value shared 0 to 3 levels",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/shape.ts",
					original: "\t\t\treturn yield* deferred(shape().parse(value, path))",
					replacement: "\t\t\treturn yield* shape().parse(value, path)",
					why: "ref reads its part on the call stack, not deferred to the driver; the nesting property fails past a small stack."
				}
			]
		}
	)

/** Every tag, each aimed at by a literal that carries it. */
const everyTagAims = tagAims(["~n", "~d", "~m", "~v", "an escaped tilde", "an owned value kept"])

/** The tags generated expressions carry, each aimed at by a literal that carries it. */
const exprTagAims = tagAims(["~n", "~d", "an escaped tilde"])

/**
 * Descriptions carries bigint, Numeric, Money and Vector as tagged strings and escapes a leading tilde.
 *
 * Its space is aimed (desc.fixtures.ts tagAims): a steered case whose turn aims at a pending tag is a literal that
 * carries it, or the owned values.
 *
 * @limitKind derived
 * @owner test/unit/ir/desc.test.ts's tags property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:1848 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (tagAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 500 was the suite's measured coverage count
 */
export const descriptionsCarriesBigintDecimalMoneyAndVectorAsTaggedStringsAndEscapesALeadingTilde =
	property.explore(
		steeredAtList(
			weighted([
				[4, exprsGen],
				[1, ownedGen]
			]),
			everyTagAims
		),
		{
			needs: {},
			budget: { floor: 125, steered: everyTagAims.length },
			situations: Arr.map(everyTagAims, ([s]) => s) satisfies ReadonlyArray<Reached<TagFeature>>,
			check: (_, c: Case<TagFeature>) => (e) =>
				Effect.sync(() => {
					const text = succeeded(descText(e))
					lacksText(text, "null")
					const owned = succeeded(decodeDesc("expr", e))
					if (e.kind === "in" && owned.kind === "in") {
						for (const [i, value] of e.values.entries()) {
							if (value instanceof Money) {
								c.note("an owned value kept")
								assert.equal(owned.values[i], value)
							}
						}
					}
					for (const literal of literalsOf(e)) {
						const tagged = tagOf(literal)
						if (tagged === "untagged") {
							continue
						}
						c.note(tagged[0])
						containsText(text, tagged[1])
					}
				}),
			oracle: {
				kind: "specification",
				name: "the canonical text's tags, ~n, ~d, ~m and ~v, and a leading tilde doubled"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/canonical.ts",
					original: `const escapeString = (value: string): string => (value.startsWith("~") ? \`~\${value}\` : value)`,
					replacement: "const escapeString = (value: string): string => value",
					why: "A string's leading tilde is written as is, not doubled; the literals property fails."
				}
			]
		}
	)

/** A decimal written into a Description: its text, held by a Numeric or by a caller's object of the canonical protocol. */
interface WrittenDecimal {
	readonly text: string
	readonly by: "a Numeric" | "a caller's object"
}

/** A decimal's texts: one texts, and texts with a trailing fractional zero, which write a scale past the value's least. */
const writtenDecimalTexts = [
	"0",
	"0.00",
	"1.5",
	"1.50",
	"-2.250",
	"10",
	"0.05",
	"12.340",
	"NaN"
] as const

/** Every written decimal: each text by each holder. */
const writtenDecimals = Arr.flatMap(
	writtenDecimalTexts,
	(text): readonly [WrittenDecimal, WrittenDecimal] => [
		{ text, by: "a Numeric" },
		{ text, by: "a caller's object" }
	]
)

/** The value a written decimal is: a Numeric of its text, or a caller's object whose payload is the text as written. */
const heldDecimal = (w: WrittenDecimal): Canonicalizable =>
	w.by === "a Numeric"
		? Numeric.of(w.text)
		: { [canonicalTag]: () => ({ tag: "d", payload: w.text }) }

/** The fractional digits a decimal's payload writes: its scale as written. */
const writtenScale = (payload: string): number =>
	pipe(payload, Str.split("."), Arr.get(1), Option.match({ onNone: () => 0, onSome: Str.length }))

type ScaleFeature =
	| "a Numeric kept as itself"
	| "a caller's one text parsed at its scale"
	| "a caller's trailing zero refused"

/**
 * Descriptions decodes a decimal into a value grizzle owns, at exactly the scale its payload writes: a Numeric as
 * itself, a caller's object parsed from its payload into a DecimalText spelling that payload, never the caller's object
 * itself, and a payload with a trailing fractional zero, a scale past the value's one text, refused, never read at
 * another scale.
 */
export const descriptionsDecodesADecimalIntoAnOwnedValueAtExactlyTheScaleItsPayloadWrites =
	property.exhaust(
		finite((source) => source.draw(element(writtenDecimals))),
		{
			needs: {},
			situations: [
				"a Numeric kept as itself",
				"a caller's one text parsed at its scale",
				"a caller's trailing zero refused"
			] satisfies ReadonlyArray<Reached<ScaleFeature>>,
			check: (_, c: Case<ScaleFeature>) => (w) =>
				Effect.sync(() => {
					const held = heldDecimal(w)
					const written = held[canonicalTag]().payload
					const decoded = decodeDesc("expr", {
						kind: "in",
						arg: { kind: "var", var: "v" },
						values: [held]
					})
					if (w.by === "a caller's object" && Numeric.of(w.text).text !== written) {
						c.note("a caller's trailing zero refused")
						assert.equal(decoded.ok, false, `${written} decoded`)
						return
					}
					const owned = succeeded(decoded)
					assert.equal(owned.kind, "in")
					const value = owned.kind === "in" ? owned.values[0] : undefined
					assert.ok(value instanceof Numeric || value instanceof DecimalText, "an owned decimal")
					assert.equal(value[canonicalTag]().payload, written)
					if (value.parts.kind === "finite") {
						assert.equal(value.parts.minScale, writtenScale(written))
					}
					if (w.by === "a Numeric") {
						c.note("a Numeric kept as itself")
						assert.equal<unknown>(value, held)
					} else {
						c.note("a caller's one text parsed at its scale")
						assert.notEqual<unknown>(value, held)
					}
				}),
			oracle: {
				kind: "specification",
				name: "a decimal's payload as written: its one text kept at its scale, any other refused"
			},
			box: "every written decimal of writtenDecimalTexts, by a Numeric and by a caller's object",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\t\tparse: (payload) => DecimalText.parse(payload)",
					replacement:
						'\t\tparse: (payload) => DecimalText.parse(payload.includes(".") ? payload.replace(/\\.?0+$/, "") : payload)',
					why: "A decimal payload's trailing fractional zeros are dropped before it is parsed, so a caller's 1.50 decodes as 1.5 at another scale; the scale property fails."
				},
				{
					file: "packages/engine/src/ir/shape.ts",
					original: "\t\tif (carrier.owns(value)) {",
					replacement:
						"\t\tif (carrier.owns(value) || taggedValueOf(value)?.tag === carrier.tag) {",
					why: "A caller's object carrying the tag is kept as itself, as canonicalTagged kept it, so the IR holds a value whose method is the caller's; the scale property fails."
				}
			]
		}
	)

/**
 * Descriptions round-trips generated expressions.
 *
 * Its space is aimed (desc.fixtures.ts tagAims): a steered case whose turn aims at a pending tag is a literal that
 * carries it.
 *
 * @limitKind derived
 * @owner test/unit/ir/desc.test.ts's round trip property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:1903 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (tagAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 300 was the suite's measured coverage count
 */
export const descriptionsRoundTripsGeneratedExpressions = property.explore(
	steeredAtList(exprsGen, exprTagAims),
	{
		needs: {},
		budget: { floor: 75, steered: exprTagAims.length },
		situations: Arr.map(exprTagAims, ([s]) => s) satisfies ReadonlyArray<Reached<TagFeature>>,
		check: (_, c: Case<TagFeature>) => (e) =>
			Effect.sync(() => {
				for (const literal of literalsOf(e)) {
					const tagged = tagOf(literal)
					if (tagged !== "untagged") {
						c.note(tagged[0])
					}
				}
				const back = succeeded(descFromJson("expr", throughJson(e)))
				assert.deepEqual(back, succeeded(decodeDesc("expr", e)))
				assert.equal(succeeded(descText(back)), succeeded(descText(e)))
			}),
		oracle: {
			kind: "universal",
			name: "descFromJson ∘ JSON = decodeDesc, one canonical text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/canonical.ts",
				original: "\t\t\treturn value.slice(1)",
				replacement: "\t\t\treturn value",
				why: "A doubled leading tilde is read back doubled; the literals property fails."
			}
		]
	}
)

/**
 * Descriptions decodes an empty and or or to the constant its builder builds of no predicate.
 *
 * Its space is aimed (desc.fixtures.ts emptiedAims): a steered case whose turn aims at a pending situation is an empty
 * connective of the kind or at the place aimed at.
 *
 * @limitKind derived
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/ir/desc.test.ts:1988 at 8cad5bce)
 */
export const descriptionsDecodesAnEmptyAndOrOrToTheConstantItsBuilderBuildsOfNoPredicate =
	property.explore(aimed(emptiedGen, emptiedAims), {
		needs: {},
		budget: { floor: 50 },
		check: (_, c: Case<EmptyFeature>) => (s) =>
			Effect.sync(() => {
				c.note(s.kind === "and" ? "an empty conjunction" : "an empty disjunction")
				c.note(s.place)
				const unit = succeeded(
					decodeDesc("expr", predicateExpr(s.kind === "and" ? Logic.and([]) : Logic.or([])))
				)
				assert.deepEqual<ExprDesc>(unit, {
					kind: "literal",
					value: s.kind === "and",
					type: { kind: "pg", type: "bool" }
				})
				const [written, meant] = emptied(s, unit, succeeded(decodeDesc("expr", s.beside)))
				assert.deepEqual<ExprDesc>(succeeded(decodeDesc("expr", written)), meant)
			}),
		oracle: {
			kind: "specification",
			name: "the constant the builder builds of no predicate: true for and, false for or"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: '\tvalue: kind === "and",',
				replacement: '\tvalue: kind === "or",',
				why: "An and of no operand decodes as false and an or as true; the literals property fails."
			}
		]
	})
