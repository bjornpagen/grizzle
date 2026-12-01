/**
 * The structural decoders (ir/shape.ts) over a small shape of points, lists and marks, every one a decoder the
 * Description boundary and the IR are built from.
 *
 * - Broken: a live value decodes into an equal fresh copy, and one broken at one site is refused there, by its place's
 *   label and path, or passed over where the break is no break.
 * - Idempotent: decoding a decoded value again gives an equal fresh copy, key order included.
 * - Record keys: `__proto__` is an ordinary key of a record, in this process and in a child Node started as a library
 *   consumer's is, with no flag, where Object.prototype.__proto__ exists (every test process runs with
 *   --disable-proto=delete, which hides an assignment that would set the prototype).
 * - Unreadable: a proxy or a throwing getter is refused at its path.
 * - Defects: a decoder's own defect escapes decodeWith as itself, at every site.
 * - Refinements: exactly the distinct nonempty names, the nonempty lists and the safe and positive integers pass.
 * - Depth and cycles: a value nested at any depth decodes without deepening the call stack, and one that holds itself is
 *   refused where it meets itself, having read each container's link once and the one it meets again once more; a read
 *   past those throws, so a decode that goes round the cycle ends one read past it.
 *
 * Oracles: each break's site, the decode's own idempotence, the refinements' definitions, and the value's construction.
 *
 * Features: each break, each decoded form, an own __proto__ key in each process, each unreadable site, each defect
 * site, each refinement admitted and refused, depths within and past a small stack, each cycle length and form.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { passed } from "@bjornpagen/testing/lsw"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"
import * as S from "#compiler/ir/shape.ts"
import { placeOf, refusalLoc, refused, succeeded } from "#test/support/assert.ts"
import { pickFrom } from "#test/support/pick.ts"
import type { ConsumerRecord } from "#test/unit/ir/shape-record.child.ts"
import {
	type Break,
	breakNames,
	breakSketches,
	breaksOf,
	built,
	consumerRun,
	CycleReads,
	cycleSituations,
	cycleSketches,
	cyclic,
	type Decoded,
	type DecodedIn,
	decodedLives,
	decodedSituations,
	Defect,
	defective,
	type DefectKind,
	type DefectSite,
	depthFeature,
	depthOf,
	edited,
	formShape,
	keysOf,
	nestedSituations,
	nestedSketches,
	type NestingFeature,
	placeAt,
	placed,
	recordSituations,
	recordSketches,
	type RefinementFeature,
	refinementSituations,
	refinementSketches,
	shape,
	sitesOf,
	stepOf,
	type UnreadableFeature,
	unreadableSituations,
	unreadableSketches
} from "#test/unit/ir/shape.fixtures.ts"

/**
 * Shapes decode a live value into an equal fresh copy, and refuse one broken at one site, naming that site.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:341 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts breakSketches), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite =
	property.explore(breakSketches, {
		needs: {},
		budget: { floor: 75, steered: breakNames.length },
		situations: breakNames satisfies ReadonlyArray<Reached<Break>>,
		check:
			(_, c: Case<Break>) =>
			({ live, kind, site }) =>
				Effect.sync(() => {
					const decoded = succeeded(S.decodeWith(shape, live, "v"))
					assert.deepEqual<unknown>(decoded, structuredClone(live))
					const broken = pickFrom(
						pickFrom(nonEmpty(breaksOf(live), "a live value's breaks"), kind),
						site
					)
					c.note(broken.break)
					const result = S.decodeWith(shape, broken.value, "v")
					if (broken.outcome.kind === "passed over") {
						assert.deepEqual(succeeded(result), decoded)
					} else {
						assert.deepEqual(
							placeOf(refusalLoc(refused(result, "MalformedDescription"))),
							placeAt(broken.outcome.at)
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "each break's own site, compared by its label and path"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.0.0"
				),
				reason: "null",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.783.0"
				),
				reason: "unknown key",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.eg5.pa8"
				),
				reason: "symbol key refused",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.eg5.0"
				),
				reason: "symbol key passed over",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.lo7.0"
				),
				reason: "hole",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.swa.0"
				),
				reason: "unknown tag",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.104c.0"
				),
				reason: "missing member",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/shape.test.ts#shapesDecodeALiveValueIntoAnEqualFreshCopyAndRefuseOneBrokenAtOneSiteNamingThatSite:-:1.1.1.1.1.0.17ce.0"
				),
				reason: "class instance",
				since: "2026-10-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original:
					"\t\t}\n\t\tsetOwn(out, key, yield* path.at(key, shapes[key].parse(child, path)))",
				replacement: "\t\t}\n\t\tsetOwn(out, key, yield* shapes[key].parse(child, path))",
				why: "A struct's required field is decoded at its container's place, so its refusal is placed at the container; the broken property fails."
			}
		]
	})

/**
 * Shapes decode a decoded value again into an equal fresh copy, key order included.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:394 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts decodedLives), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const shapesDecodeADecodedValueAgainIntoAnEqualFreshCopyKeyOrderIncluded = property.explore(
	decodedLives,
	{
		needs: {},
		budget: { floor: 25, steered: decodedSituations.length },
		situations: decodedSituations,
		check: (_, c: Case<Decoded>) => (live) =>
			Effect.sync(() => {
				const out = succeeded(S.decodeWith(shape, live, "v"))
				c.note(
					out.kind === "point" ? "a point" : out.kind === "list" ? "a list of points" : "a mark"
				)
				const again = succeeded(S.decodeWith(shape, out, "v"))
				assert.notEqual(again, out)
				assert.deepEqual(again, out)
				assert.deepEqual(keysOf({ ...again }), keysOf({ ...out }))
			}),
		oracle: {
			kind: "universal",
			name: "decode ∘ decode = decode, a fresh copy, key order included"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: "function* within<A>(value: object, path: DecodePath, step: Step<A>): Step<A> {",
				replacement:
					"function* within<A>(value: object, path: DecodePath, step: Step<A>): Step<A> {\n\tif (Object.isFrozen(value)) {\n\t\treturn value\n\t}",
				why: "A frozen container is returned as decoded, unread; the idempotent property fails."
			}
		]
	}
)

/**
 * Shapes refuse a value whose reading throws, at its path.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:431 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts unreadableSketches), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const shapesRefuseAValueWhoseReadingThrowsAtItsPath = property.explore(unreadableSketches, {
	needs: {},
	budget: { floor: 50, steered: unreadableSituations.length },
	situations: unreadableSituations,
	check:
		(_, c: Case<UnreadableFeature>) =>
		({ live, site, wild: drawnWild }) =>
			Effect.sync(() => {
				const path = pickFrom(sitesOf(live), site)
				const kind =
					drawnWild.kind === "wild" && drawnWild.wild.kind === "proxy" ? "proxy" : "throwing getter"
				c.note(`${kind} ${path.length === 0 ? "at the root" : "nested"}`)
				const refusal = refused(
					S.decodeWith(
						shape,
						edited(live, path, () => passed(drawnWild)),
						"v"
					),
					"MalformedDescription"
				)
				assert.deepEqual(placeOf(refusalLoc(refusal)), placeAt(path))
			}),
	oracle: {
		kind: "specification",
		name: "a read that throws is refused at its path"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/ir/shape.ts",
			original: "\tconst r = hostRead(unreadable, () => Result.ok(read()))",
			replacement: "\tconst r = Result.ok(read())",
			why: "A read of the caller's value runs unguarded, so a throwing proxy or getter escapes; the unreadable property fails."
		}
	]
})

/** Shapes let a decoder's own defect escape. */
export const shapesLetADecodersOwnDefectEscape = property.exhaust(
	finite(
		(source) =>
			[
				source.draw(element<DefectKind>(["normalize", "refine", "brand"])),
				source.draw(
					element<DefectSite>([
						"the root",
						"an array item",
						"a struct field",
						"a union's first alternative",
						"a tagged case"
					])
				)
			] as const
	),
	{
		needs: {},
		situations: [
			"the root",
			"an array item",
			"a struct field",
			"a union's first alternative",
			"a tagged case"
		] satisfies ReadonlyArray<Reached<DefectSite>>,
		check:
			(_, c: Case<DefectSite>) =>
			([kind, site]) =>
				Effect.sync(() => {
					c.note(site)
					const defect = new Defect({ site: `a ${kind} defect in ${site}` })
					const { shape: decoder, value } = placed(site, defective(kind, defect))
					assert.throws(
						() => S.decodeWith(decoder, value, "v"),
						(e) => e === defect
					)
				}),
		oracle: {
			kind: "specification",
			name: "a decoder's own defect escapes decodeWith as itself"
		},
		box: "each kind of decoder defect at each site a shape decodes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: "\t\t\treturn Result.err(caught.error)\n\t\t}\n\t\tthrow caught",
				replacement:
					'\t\t\treturn Result.err(caught.error)\n\t\t}\n\t\treturn Result.err(malformedAt(path.subject, path.keys, "a value its decoder reads"))',
				why: "A decoder's own defect is refused as malformed instead of escaping; the defects property fails."
			}
		]
	}
)

/**
 * Shapes accept exactly the distinct nonempty names, the nonempty lists and the safe and positive integers.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:532 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts refinementSketches), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const shapesAcceptExactlyTheDistinctNonemptyNamesTheNonemptyListsAndTheSafeAndPositiveIntegers =
	property.explore(refinementSketches, {
		needs: {},
		budget: { floor: 50, steered: refinementSituations.length },
		situations: refinementSituations,
		check:
			(_, c: Case<RefinementFeature>) =>
			({ names, list, n }) =>
				Effect.sync(() => {
					const distinct = new Set(names).size === names.length
					const nonempty = Arr.every(names, (name) => name.length > 0)
					const decodedNames = S.decodeWith(S.uniqueStrings("names", S.nonEmptyString), names, "v")
					if (distinct && nonempty) {
						c.note("names accepted")
						assert.deepEqual(succeeded(decodedNames), names)
					} else {
						c.note(nonempty ? "a repeated name refused" : "an empty name refused")
						refused(decodedNames, "MalformedDescription")
					}
					const decodedList = S.decodeWith(S.nonEmptyArray(S.integer), list, "v")
					if (list.length > 0) {
						assert.deepEqual<ReadonlyArray<number>>(succeeded(decodedList), list)
					} else {
						c.note("an empty list refused")
						refused(decodedList, "MalformedDescription")
					}
					const safe = Number.isSafeInteger(n)
					const integer = S.decodeWith(S.integer, n, "v")
					if (safe) {
						assert.equal(succeeded(integer), n)
					} else {
						c.note("an integer refused")
						refused(integer, "MalformedDescription")
					}
					const positive = S.decodeWith(S.positiveInteger, n, "v")
					if (safe && n > 0) {
						c.note("a positive integer accepted")
						assert.equal(succeeded(positive), n)
					} else {
						c.note("a positive integer refused")
						refused(positive, "MalformedDescription")
					}
				}),
		oracle: {
			kind: "specification",
			name: "distinct nonempty names, nonempty lists, safe and positive integers"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: '\treturn n > 0 ? n : refuseAtPath(path, "a positive integer")',
				replacement: '\treturn n >= 0 ? n : refuseAtPath(path, "a positive integer")',
				why: "positiveInteger admits zero; the refinements property fails."
			}
		]
	})

/**
 * A record's keys keep __proto__ an ordinary key of a record, in this process and where Object.prototype.__proto__
 * exists.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:826 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts recordSketches), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const aRecordsKeysKeepProtoAnOrdinaryKeyOfARecordInThisProcessAndWhereObjectPrototypeProtoExists =
	property.explore(recordSketches, {
		needs: { checkout: Checkout.dir },
		budget: { floor: 25, steered: recordSituations.length },
		situations: recordSituations,
		check:
			({ checkout }, c: Case<`an own __proto__ key in ${DecodedIn}`>) =>
			([entries, where]) =>
				Effect.gen(function* () {
					if (Arr.some(entries, ([key]) => key === "__proto__")) {
						c.note(`an own __proto__ key in ${where}`)
					}
					/** Record.fromEntries, which is Object.fromEntries, defines each key as an own property, as JSON.parse does. */
					const input = Rec.fromEntries(entries)
					switch (where) {
						case "this process": {
							const out = succeeded(
								S.decodeWith(S.recordShape(S.integer, S.nonEmptyString), input, "v")
							)
							assertThat(Rec.toEntries(out), setOf(Rec.toEntries(input)))
							assert.equal(Object.getPrototypeOf(out), Object.prototype)
							return
						}
						case "a consumer's process": {
							const root = yield* checkout
							const ran = yield* consumerRun(root, entries)
							assert.equal(ran.status, 0, `the consumer's child failed:\n${ran.stderr}`)
							const answer = trustedJson<ConsumerRecord>(ran.stdout)
							assert.equal(
								answer.accessor,
								true,
								"the consumer's child has Object.prototype.__proto__"
							)
							assert.equal(answer.decoded.kind, "decoded", Formatter.format(answer.decoded))
							if (answer.decoded.kind === "decoded") {
								assertThat(
									answer.decoded.entries,
									setOf<readonly [string, number]>(Rec.toEntries(input))
								)
								assert.equal(
									answer.decoded.plain,
									true,
									"the decoded record's prototype is Object.prototype"
								)
							}
							return
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "a record's entries are its own keys, __proto__ an ordinary one"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original:
					"\tObject.defineProperty(target, key, {\n\t\tvalue,\n\t\tenumerable: true,\n\t\twritable: true,\n\t\tconfigurable: true\n\t})",
				replacement: "\ttarget[key] = value",
				why: "setOwn assigns every key, so where Object.prototype.__proto__ exists a \"__proto__\" key is lost, or sets the copy's prototype; the record keys property fails in the consumer's process."
			}
		]
	})

/**
 * A value nested through a recursive shape decode at any depth, the call stack no deeper for it: a fresh copy decoded.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 3, a quarter of 12, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:924 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts nestedSketches), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const aValueNestedThroughARecursiveShapeDecodeAtAnyDepthTheCallStackNoDeeperForItAFreshCopyDecoded =
	property.explore(nestedSketches, {
		needs: {},
		budget: { floor: 3, steered: nestedSituations.length },
		situations: nestedSituations,
		check:
			(_, c: Case<NestingFeature>) =>
			([depth, form]) =>
				Effect.sync(() => {
					c.note(form)
					c.note(depthFeature(depth))
					const value = built(form, depth)
					const decoded = succeeded(S.decodeWith(formShape(form), value, "v"))
					assert.equal(depthOf(form, decoded), depth)
					assert.equal(
						decoded === value,
						depth === 0 && form === "nested array",
						"every container decodes to a fresh copy, and an integer to itself"
					)
				}),
		oracle: {
			kind: "specification",
			name: "the value's own construction: its form and its depth"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: "\t\t\treturn yield* deferred(shape().parse(value, path))",
				replacement: "\t\t\treturn yield* shape().parse(value, path)",
				why: "ref reads its part on the call stack, not deferred to the driver; the depth and cycles property fails past a small stack."
			}
		]
	})

/**
 * A value nested through a recursive shape refuse a value that holds itself as a cycle where it meets itself, however
 * long the cycle.
 *
 * @limitKind derived
 * @owner test/unit/ir/shape.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 3, a quarter of 12, what its suite stated before it became a property
 *   (test/unit/ir/shape.test.ts:980 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (shape.fixtures.ts cycleSketches), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const aValueNestedThroughARecursiveShapeRefuseAValueThatHoldsItselfAsACycleWhereItMeetsItselfHoweverLongTheCycle =
	property.explore(cycleSketches, {
		needs: {},
		budget: { floor: 3, steered: cycleSituations.length },
		situations: cycleSituations,
		check:
			(_, c: Case<NestingFeature>) =>
			([length, back, form]) =>
				Effect.sync(() => {
					c.note(form)
					c.note(depthFeature(length))
					c.note(
						back === 0
							? "a cycle back to its root"
							: back === length - 1
								? "a cycle back to its last container"
								: "a cycle back to a container between"
					)
					const reads = new CycleReads(length)
					const value = cyclic(form, length, back, reads)
					const refusal = refused(S.decodeWith(formShape(form), value, "v"), "MalformedDescription")
					assert.equal(
						reads.made,
						reads.most,
						`a decode refusing a cycle of ${length} containers reads each link once and the one it meets again once more, ${reads.most} reads; this one made ${reads.made}, so it went round the cycle with no container on its path refused`
					)
					assert.deepEqual(
						refusalLoc(refusal).path,
						Arr.map(indices(length), () => stepOf(form))
					)
				}),
		oracle: {
			kind: "specification",
			name: "the cycle's own construction: the path from its root back to itself"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: '\tif (path.onPath.has(value)) {\n\t\tabort(path, "an acyclic value")\n\t}\n',
				replacement: "",
				why: "A container on the path is not refused as a cycle, so the decode goes round one that holds itself; the depth and cycles property fails one read past the cycle."
			}
		]
	})
