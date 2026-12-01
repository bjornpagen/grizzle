/**
 * A variable's type is the one its columns' types settle on, whatever order a rule's matches bind it in, and a relation
 * parameter's rows are of its declared heading, wherever it is bound (check/checker.ts RuleCheck #settle, Checker
 * #deliversHeading and #boundRows): a variable bound to several columns holds values that lie in every one of their
 * types, so its type is the one that guarantees all the others (check/refinement guarantees, by the automata of their
 * languages within their byte bounds), each other column bound to a hidden variable of its type, one class with it; a
 * variable no one of whose columns' types guarantees the others is refused, naming each. A relation parameter bound to a
 * query reads the query's rows at its declared types, admitted where each delivered type guarantees its field's and
 * refused otherwise. metis, before: its guards bound a sitting's child first to the signed-in person's column, a Timeback
 * user, then to its assignment's LearnerId, so the sitting delivered the wider type, by the order of the matches alone,
 * and its `sittings` parameter of LearnerId took that wider type for its own, its declared refinement lost.
 *
 * The boxes, exhausted: one variable bound to two holders of a learner's id, a LearnerId's and a person's in either
 * order, one refinement twice, or two that neither holds the other's values of, with or without an import between them
 * whose bind map reads the variable, which waits for both, so reads the type they settle on; and a relation parameter
 * declared at a LearnerId or a person's id, bound to a query delivering either (variable-types.fixtures.ts).
 *
 * Oracles: specification, a variable delivers the narrower holder's own type in either order, and two incomparable
 * holders are refused; a parameter delivers its declared type, and a wider delivery is refused.
 *
 * Features: the narrower first, the wider first, one refinement and incomparable, and read between its binders; one
 * refinement, a narrower one delivered and a wider one delivered.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, elementsAre, fieldsAre } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import type { BoundColumn } from "#compiler/core/causes.ts"
import { sameScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	type BindingFeature,
	bindingCaseGen,
	bindingFeature,
	boundOf,
	declaredTypeOf,
	deliveredBy,
	deliveredTypeOf,
	narrowestOf,
	type ParamFeature,
	paramCaseGen,
	paramFeature,
	paramOf
} from "#test/unit/check/variable-types.fixtures.ts"

/** A variable bound to columns of two refinements takes the one that guarantees the other, whatever the match order. */
export const aVariableTakesTheTypeItsColumnsSettleOnWhateverTheOrderOfItsMatches = property.exhaust(
	finite(bindingCaseGen),
	{
		needs: {},
		situations: [
			"the narrower first",
			"the wider first",
			"one refinement",
			"incomparable",
			"read between its binders"
		],
		check: (_, k: Case<BindingFeature>) => (c) =>
			Effect.sync(() => {
				const feature = bindingFeature(c)
				k.note(feature)
				if (c.reader === "between") {
					k.note("read between its binders")
				}
				const bound = boundOf(c)
				if (feature === "incomparable") {
					const why = `${Formatter.format(c)}: a variable of two incomparable refinements is refused, naming each column's type in the order its matches bind it`
					const { reason } = refused(bound, "MalformedDescription", why)
					assertVariant(reason, "_tag", "MalformedDescription", why)
					assertVariant(reason.what, "kind", "incomparableBinding", why)
					assertThat(
						reason.what,
						fieldsAre({
							variable: "child",
							columns: elementsAre(
								Arr.map([c.first, c.second], (holder) =>
									fieldsAre<BoundColumn>({ column: "child", type: typeLabel(deliveredBy(holder)) })
								)
							)
						}),
						why
					)
					return
				}
				const delivered = succeeded(bound, `${Formatter.format(c)}: the read compiles`)
				const expected = narrowestOf(c)
				assert.ok(
					sameScalarType(delivered, expected),
					`${Formatter.format(c)}: the variable delivers ${typeLabel(expected)}, not ${typeLabel(delivered)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a variable delivers the narrower holder's own type in either order, and two incomparable holders are refused"
		},
		box: "one variable bound to a LearnerId's and a person's holder in either order, to one refinement twice, or to two incomparable refinements, with or without an import reading it between its binders",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					"\t\tif (this.#settled.has(slot.id)) {\n\t\t\treturn\n\t\t}\n\t\tthis.#settled.add(slot.id)\n",
				replacement:
					"\t\tif (this.#settled.has(slot.id) || true) {\n\t\t\treturn\n\t\t}\n\t\tthis.#settled.add(slot.id)\n",
				why: "A variable takes its first binding's type: a sitting's child bound first to a person's id delivers the wider type, by the order of the matches alone, and two incomparable refinements pass."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					"\t\t\t!this.#unbound(x) &&\n\t\t\t(this.#binders.get(x) ?? []).every(\n\t\t\t\t(j) => j === index || this.#resolved.has(j) || waitsOn(j, index)\n\t\t\t)\n",
				replacement: "\t\t\t!this.#unbound(x)\n",
				why: "A bind map reads a variable once one match binding it is resolved, waiting for no other: the import between a person's holder and a LearnerId's reads the child at the person's type, settled before the LearnerId's binding, which that type does not guarantee, and the read is refused."
			}
		]
	}
)

/** A relation parameter's rows are of its declared heading, a binding that delivers a wider type refused. */
export const aRelationParametersRowsAreOfItsDeclaredHeadingWhereverItIsBound = property.exhaust(
	finite(paramCaseGen),
	{
		needs: {},
		situations: ["one refinement", "a narrower one delivered", "a wider one delivered"],
		check: (_, k: Case<ParamFeature>) => (c) =>
			Effect.sync(() => {
				const feature = paramFeature(c)
				k.note(feature)
				const read = paramOf(c)
				if (feature === "a wider one delivered") {
					const why = `${Formatter.format(c)}: a query delivering a wider type than the parameter declares is refused, naming the field, its declared type and the type delivered`
					const { reason } = refused(read, "MalformedDescription", why)
					assertVariant(reason, "_tag", "MalformedDescription", why)
					assert.deepEqual(
						Arr.last(reason.at.path),
						Option.some("child"),
						`${Formatter.format(c)}: refused at the parameter's field it delivers wider`
					)
					assertVariant(reason.what, "kind", "widerDelivery", why)
					assertThat(
						reason.what,
						{
							kind: "widerDelivery",
							parameter: "sittings",
							field: "child",
							declared: typeLabel(declaredTypeOf(c)),
							delivered: typeLabel(deliveredTypeOf(c))
						},
						why
					)
					return
				}
				const expected = declaredTypeOf(c)
				assert.ok(
					read.ok && sameScalarType(read.value, expected),
					`${Formatter.format(c)}: the parameter's rows are of ${typeLabel(expected)}${read.ok ? `, not ${typeLabel(read.value)}` : ""}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a parameter delivers its declared type, and a wider delivery is refused"
		},
		box: "a relation parameter declared at a LearnerId or a person's id, bound to a query delivering either",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\tif (!guarantees(delivered.type, f.type, this.patterns)) {\n",
				replacement: "\t\t\tif (!compatible(delivered.type, f.type)) {\n",
				why: "A binding is admitted where its types are compatible alone: a query delivering a person's id binds a parameter of LearnerId, whose rows then hold values no LearnerId holds."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					"\t\tthis.#deliversHeading(name, heading, rows.heading, loc)\n\t\treturn this.#widenArm(\n",
				replacement:
					"\t\tthis.#deliversHeading(name, heading, rows.heading, loc)\n\t\treturn rows\n\t\treturn this.#widenArm(\n",
				why: "A bound parameter's rows keep the query's types: a parameter declared at a person's id, bound to a query of LearnerIds, reads them as LearnerIds, its declared heading lost."
			}
		]
	}
)
