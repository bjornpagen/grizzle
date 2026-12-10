import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, finite, type Gen, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Option, Record as Rec, Result } from "effect"
import { ReadFailure } from "#adapter/errors/execution.ts"
import type { InputTooLarge } from "#adapter/errors/failures.ts"
import { hostParams, readParams } from "#adapter/reader/params.ts"
import { executionInputs, paramCodecs } from "#adapter/reader/relations.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import type { RelationParamDecl } from "#compiler/ir/products.ts"
import type { RelationColumn } from "#compiler/lower/conservative/types.ts"
import { int4 } from "#compiler/public/fields.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import { paramValue, type RuleValue } from "#compiler/query/build/rule.ts"
import { paramArrayTexts } from "#test/support/arrays.ts"
import { failed, succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import {
	Color,
	type ColumnName,
	delivered,
	factsOf,
	headingOf,
	inputSpace,
	type InputFeature,
	Pinned,
	pinnedCodes,
	type PinnedFeature,
	pinnedReadGen,
	plantedFacts,
	refusalOf,
	refusedSlot,
	Sample,
	slotColumn,
	uuidScalar,
	uuidAt
} from "#test/unit/adapter/reader.fixtures.ts"

/**
 * Every declared parameter admitted at the read boundary refuses a scalar parameter of another host type whether or
 * not the optimized artifact binds it, and admits a valid one.

 */
export const everyDeclaredParameterAdmittedAtTheReadBoundaryRefusesAScalarParameterOfAnotherHostTypeWhetherOrNotTheOptimizedArtifactBindsItAndAdmitsAValidOne =
	property.exhaust(finite(pinnedReadGen), {
		box: "each interior and outer pin, each type p is declared as, and each value of another host type given for it",
		needs: {},
		situations: [
			"a parameter only an eliminated rule reads",
			"a parameter a statement binds"
		] satisfies ReadonlyArray<Reached<PinnedFeature>>,
		check:
			(_, c: Case<PinnedFeature>) =>
			({ read: { inner, outer, kind }, wrong }) =>
				Effect.sync(() => {
					const q = queryOver(Pinned)
						.rule((r: RuleValue) => {
							const { id, [kind.field]: x } = varsOver(Sample, "sample")
							const pinned = r.interior((r2: RuleValue) => {
								const { id: handle } = varsOver(Color, "color")
								return r2
									.match(Color, { id: handle })
									.where(logicValue.eq(handle, inner))
									.find({ handle })
							})
							return r
								.match(Sample, { id, color: outer, [kind.field]: x })
								.match(pinned, { handle: outer })
								.where(logicValue.eq(x, paramValue("p", kind.type)))
								.find({ id })
						})
						.rule((r: RuleValue) => {
							const { id, whole } = varsOver(Sample, "sample")
							return r
								.match(Sample, { id, whole })
								.where(logicValue.eq(whole, paramValue("q", int4)))
								.find({ id })
						})
					const template = succeeded(compileTemplate(q, Pinned, testCompile))
					const p = Option.getOrThrowWith(
						Arr.findFirst(template.params, (d) => d.name === "p"),
						() => new Error("the read declares p")
					)
					/** The optimized artifact's statement: a rule that is not empty binds p. */
					const bound = Arr.some(
						template.programs.optimized.statement.params,
						(slot) => slot.kind === "scalar" && slot.param === p.id
					)
					if (inner === outer) {
						assert.ok(bound, `pinned and matched at ${inner}: its statement binds p`)
					}
					c.note(
						bound ? "a parameter a statement binds" : "a parameter only an eliminated rule reads"
					)
					const valid = { p: kind.valid, q: 3 }
					const refused = executionInputs(paramCodecs(template.params, pinnedCodes), {
						...valid,
						p: wrong
					})
					assert.ok(
						Result.isFailure(refused),
						`p declared ${kind.field}, given a value of another host type, is admitted`
					)
					assert.deepEqual(refusalOf(new ReadFailure({ reason: refused.failure })), {
						kind: "codec",
						slot: "p"
					})
					/**
					 * A valid value is admitted, and every declared scalar parameter is encoded, the eliminated one too.
					 */
					const admitted = Result.getOrThrow(
						executionInputs(paramCodecs(template.params, pinnedCodes), valid)
					)
					assert.deepEqual(
						new Set(admitted.scalars.keys()),
						new Set(Arr.flatMap(template.params, (d) => (d.kind === "relation" ? [] : [d.id])))
					)
				}),
		oracle: {
			kind: "specification",
			name: "every declared parameter is admitted at the read boundary, whatever the optimizer eliminated"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/reader/relations.ts",
				original: "\t\t\t\treturn Result.fail(text.error)",
				replacement: "\t\t\t\tcontinue",
				why: "A scalar parameter its codec refuses is left out rather than refused."
			}
		]
	})

/**
 * A read's relation input is its distinct facts, in arrays of every column order a slot reads, from any delivery and
 * any number of facts; a codec's refusal names its slot.
 *
 * Budget: its rotating stream runs its suite's 120 independent cases from before the conversion
 * (unit/adapter/reader-inputs, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (inputSpace),
 * so its steered phase is one case per situation, derived.
 */
export const aReadsRelationInputIsItsDistinctFactsInArraysOfEveryColumnOrderASlotReadsFromAnyDeliveryAndAnyNumberOfFactsACodecsRefusalNamesItsSlot =
	property.explore(inputSpace, {
		needs: {},
		check: (_2, k: Case<InputFeature>) => (c) =>
			Effect.gen(function* () {
				const heading = headingOf(c.width)
				const ids: RelationParamDecl = {
					id: ParamId("p1"),
					name: "ids",
					kind: "relation",
					heading: Arr.map(heading, (name) => ({ name: statedFieldName(name), type: uuidScalar }))
				}
				const account = uuidAt(c.account)
				const declared = [
					ids,
					{ id: ParamId("p2"), name: "account", kind: "scalar", type: uuidScalar } as const
				]
				const facts = factsOf(c)
				const value = delivered(c, plantedFacts(c, facts))
				const slot = refusedSlot(c)
				const host = yield* Effect.exit(
					value.kind === "typed"
						? hostParams("the case's read", declared, { ids: value.value, account })
						: Effect.succeed({ ids: value.value, account })
				)
				const prepared = Exit.isSuccess(host)
					? executionInputs(paramCodecs(declared, emptyCodebook), host.value)
					: undefined
				if (c.fault.kind !== "no iterable") {
					k.note(c.delivery)
				}
				if (slot !== undefined) {
					const refusal: EncodingFailure | InputTooLarge | ReadFailure | undefined = Exit.isFailure(
						host
					)
						? host.pipe(Exit.findErrorOption, Option.getOrUndefined)
						: prepared !== undefined && Result.isFailure(prepared)
							? prepared.failure
							: undefined
					const reason = refusal instanceof ReadFailure ? refusal.reason : refusal
					assert.deepEqual(
						reason?._tag === "EncodingFailure" ? reason.place : undefined,
						{ _tag: "Slot", name: slot },
						"the refusal names its slot"
					)
					k.note(
						c.fault.kind === "none"
							? "refused: a failing Stream"
							: c.delivery === "a Stream that fails" && c.fault.kind !== "no iterable"
								? "refused: a failing Stream"
								: `refused: ${c.fault.kind}`
					)
					return
				}
				assert.ok(Exit.isSuccess(host), "the host step admits the input")
				const passed = host.value["ids"]
				assert.ok(
					passed === value.value || c.delivery !== "an array",
					"an array passes the host step as it is"
				)
				const inputs = succeeded(defined(prepared, "the inputs"))
				assert.ok(inputs.scalars.has(ParamId("p2")), "the scalar parameter is admitted")
				const input = defined(inputs.relations.get(ids.id), "the read admits ids")
				/** The input's arrays over `columns`, each placeholder's written by itself at its part. */
				const arraysOver = (columns: ReadonlyArray<RelationColumn>) =>
					Arr.map(columns, (_, part) => succeeded(input.array(columns, part)))
				const otherNames = Arr.map(c.order, (i) => defined(heading[i], "a column"))
				const declaredColumns = Arr.map(heading, (name, i) => slotColumn(name, `c${i}`))
				const otherColumns = Arr.map(otherNames, (name, i) => slotColumn(name, `d${i}`))
				/** A row as one text: its values, uuids which hold no space, joined by spaces. */
				const keyOf = (row: ReadonlyArray<unknown>): string =>
					Arr.join(
						Arr.map(row, (value) => String(value)),
						" "
					)
				const projectedKeys = (names: ReadonlyArray<ColumnName>) => [
					...new Set(Arr.map(facts, (fact) => keyOf(Arr.map(names, (name) => fact[name]))))
				]
				for (const [names, columns] of [
					[heading, declaredColumns],
					[otherNames, otherColumns]
				] as const) {
					const literals = Arr.map(arraysOver(columns), paramArrayTexts)
					const rows = Arr.map(defined(literals[0], "a column's array"), (_, row) =>
						keyOf(Arr.map(literals, (column) => column[row]))
					)
					unorderedEqual(
						rows,
						projectedKeys(names),
						"the distinct facts over the slot's columns, each once"
					)
				}
				const distinct = projectedKeys(heading)
				const declaredArrays = arraysOver(declaredColumns)
				assert.deepEqual(
					arraysOver(otherColumns),
					Arr.map(c.order, (i) => defined(declaredArrays[i], "a column's array")),
					"another order's arrays are the declared order's, permuted"
				)
				if (distinct.length === 0) {
					k.note("no fact")
				}
				if (distinct.length < facts.length) {
					k.note("a repeated fact")
				}
				if (facts.length > 65_535) {
					k.note("more facts than a statement binds parameters")
				}
				if (Arr.some(c.order, (position, i) => position !== i)) {
					k.note("columns read in another order")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the input's distinct facts, projected onto each column order a slot reads"
		},
		budget: { floor: 30 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/reader/relations.ts",
				original: '\tif (typeof value !== "object" || !Predicate.isIterable(value)) {',
				replacement: '\tif (typeof value === "object" || !Predicate.isIterable(value)) {',
				why: "Operator mutant (comparison) at packages/grizzle/src/adapter/reader/relations.ts:144 in prepareInput: `!==` becomes `===`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/** The names of Object.prototype's own members, each a name a program may declare a parameter by. */
const prototypeNames: ReadonlyArray<string> = Object.getOwnPropertyNames(Object.prototype)

/** A call's declared parameters named like Object.prototype's members, each a scalar or a relation, and each given or left out. */
interface PrototypeNamedCase {
	readonly declared: ReadonlyArray<{
		readonly name: string
		readonly relation: boolean
		readonly given: boolean
	}>
}

const prototypeNamedGen: Gen<PrototypeNamedCase> = (source) => ({
	declared: Arr.map(
		source.draw(subset(prototypeNames, { min: 1, max: prototypeNames.length })),
		(name) => ({ name, relation: source.draw(boolean), given: source.draw(boolean) })
	)
})

type PrototypeNamedFeature = "a relation left out" | "a scalar left out" | "a parameter given"

/**
 * A call's parameters are read off its map by the map's own properties alone, one own entry per declared name: a
 * parameter named like a member of Object.prototype (`constructor`, `toString`) and left out is refused as itself
 * (`unstated`, the first one left out in declared order), scalar or relation, never read as the prototype's member,
 * and one given is its value.
 */
export const aCallsParametersAreReadOffItsMapsOwnPropertiesSoOneNamedLikeAPrototypeMemberAndLeftOutIsRefusedAsItself =
	property.explore(prototypeNamedGen, {
		needs: {},
		situations: [
			"a relation left out",
			"a scalar left out",
			"a parameter given"
		] satisfies ReadonlyArray<Reached<PrototypeNamedFeature>>,
		check: (_, c: Case<PrototypeNamedFeature>) => (drawn) =>
			Effect.sync(() => {
				const declared = Arr.map(drawn.declared, (d, at) => {
					const relation: RelationParamDecl = {
						id: ParamId(`p${at}`),
						name: d.name,
						kind: "relation",
						heading: [{ name: statedFieldName("id"), type: uuidScalar }]
					}
					return d.relation
						? relation
						: ({ id: ParamId(`p${at}`), name: d.name, kind: "scalar", type: uuidScalar } as const)
				})
				const given = new Map(
					Arr.flatMap(drawn.declared, (d, at) =>
						d.given ? [[d.name, `given ${at}`] as const] : []
					)
				)
				const result = readParams("the case's read", declared, Rec.fromEntries(given))
				const leftOut = Arr.findFirst(drawn.declared, (d) => !d.given)
				if (leftOut._tag === "Some") {
					const refused = failed(result)
					assert.deepEqual(
						refused.fault,
						{ kind: "unstated", program: "the case's read", parameter: leftOut.value.name },
						`${leftOut.value.name} left out is refused as itself`
					)
					c.note(leftOut.value.relation ? "a relation left out" : "a scalar left out")
					return
				}
				const read = succeeded(result)
				for (const d of drawn.declared) {
					assert.ok(Rec.has(read, d.name), `${d.name} has an own entry`)
					assert.equal(read[d.name], given.get(d.name), `${d.name} is the value given`)
					c.note("a parameter given")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a call's parameters, its map's own properties by its declared names, one left out refused as unstated"
		},
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original: "(decl) => decl.name !== clockInstantName && !Rec.has(params, decl.name)",
				replacement: "(decl) => decl.name !== clockInstantName && !(decl.name in params)",
				why: "A parameter named like a prototype member and left out is found on Object.prototype: it is read as the prototype's member, never refused as left out."
			}
		]
	})
