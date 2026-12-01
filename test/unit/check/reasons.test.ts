/**
 * What a check answers, a refusal for its reason at the place the input determines, or the checked result:
 *
 * - **A literal at a typed slot:** a literal of another host kind or outside its base's range is no literal of the
 *   base (MalformedDescription), one outside the slot's domain or language is DomainLiteral, and one within is
 *   admitted; a literal an import's bind map binds is refused at that bind entry.
 * - **A query's domains:** one descriptor per name across the query and its schema; a name declared with two is
 *   refused as DuplicateIdentity naming one of the clashing names (test/unit/check/domains.ts).
 * - **A fault planted in a generated query:** each fault is refused for its reason at the place it determines, and a
 *   delta planted at a stored relation's match is admitted as a ChangeSet's read-back (test/unit/check/faults.ts).
 *
 * Oracles: each slot's type restated over the literal (its host kind, its base's range, its domain and its language,
 * judged here by a regular expression where the checker runs its own automaton); one name, one descriptor, restated
 * over the declarations; and the reason and place each planted fault determines.
 *
 * Features: each slot, each verdict, each domain clash, and each fault, live, stale or wild.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { corruptedFeature } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { queryInput } from "#compiler/program/input.ts"
import { placeOf, refusalLoc, refused, succeeded } from "#test/support/assert.ts"
import { WorkDesc } from "#test/support/fixtures/ir/work.ts"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { checkAuthored, checking, checkOptions } from "#test/support/policy.ts"
import {
	conflicting,
	domainCaseSpace,
	type DomainFeature,
	domainFeatures,
	domainQuery,
	domainSchema,
	domainSituations
} from "#test/unit/check/domains.ts"
import { liveOf, type Planted } from "#test/unit/check/faults.ts"
import { programCaseOf } from "#test/unit/check/programs.fixtures.ts"
import {
	answers,
	expectedOf,
	type FaultFeature,
	faultOf,
	faultSituations,
	faultSpace,
	literalAt,
	type LiteralFeature,
	literalSituations,
	readAt,
	slotSpace
} from "#test/unit/check/reasons.fixtures.ts"
import { Lab } from "#test/unit/check/schemas.ts"

/**
 * A literal at a typed slot is no literal of another host kind or range, refused outside its domain or language,
 * and admitted within.
 *
 * @limitKind derived
 * @owner test/unit/check/reasons.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, its suite's count before it was a property (test/unit/check/reasons.test.ts
 *   at 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (reasons.fixtures.ts slotSpace, a literal chosen for each situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const aLiteralAtATypedSlotIsNoLiteralOfAnotherHostKindOrRangeRefusedOutsideItsDomainOrLanguageAndAdmittedWithin =
	property.explore(slotSpace, {
		needs: {},
		budget: { floor: 75, steered: literalSituations.length },
		situations: literalSituations satisfies ReadonlyArray<Reached<LiteralFeature>>,
		check:
			(_, c: Case<LiteralFeature>) =>
			({ slot, value }) =>
				Effect.sync(() => {
					const { query: q, located } = literalAt(slot, value)
					const expected = expectedOf(slot, value, located)
					answers(
						checkAuthored(
							checking(slot === "Cents bound" ? WorkDesc : Lab),
							q,
							checkOptions("query")
						),
						expected,
						`${slot} ${Formatter.format(value)}`
					)
					c.note(slot)
					c.note(
						expected.kind === "admitted"
							? "admitted"
							: expected.reason === "DomainLiteral"
								? "DomainLiteral"
								: "MalformedDescription"
					)
				}),
		oracle: {
			kind: "specification",
			name: "each slot's host kind, base range, domain and language, restated over the literal"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/evaluate.ts",
				original: "\treturn !holds.ok ? Result.err(holds.error) : Result.ok(holds.value === true)",
				replacement: "\treturn !holds.ok ? Result.err(holds.error) : Result.ok(true)",
				why: "A literal outside its domain is admitted, the domain's predicate evaluated and its verdict ignored (scalar/compute/evaluate.ts); the typed slot property fails."
			}
		]
	})

/**
 * A query's domains are one descriptor per name across the query and its schema, a name declared with two refused
 * with that name.
 *
 * @limitKind derived
 * @owner test/unit/check/reasons.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, its suite's count before it was a property (test/unit/check/reasons.test.ts
 *   at 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (domains.ts domainCaseSpace, the declarations built for each situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const aQuerysDomainsAreOneDescriptorPerNameAcrossTheQueryAndItsSchemaANameDeclaredWithTwoRefusedWithThatName =
	property.explore(domainCaseSpace, {
		needs: {},
		budget: { floor: 25, steered: domainSituations.length },
		situations: domainSituations satisfies ReadonlyArray<Reached<DomainFeature>>,
		check: (_, k: Case<DomainFeature>) => (c) =>
			Effect.sync(() => {
				k.noteAll(domainFeatures(c))
				const result = checkAuthored(
					checking(domainSchema(c)),
					domainQuery(c),
					checkOptions("domains")
				)
				const clash = conflicting(c)
				if (clash.length === 0) {
					succeeded(result, "one descriptor per name")
					return
				}
				const reason = refused(result, "DuplicateIdentity").reason
				const duplicate = reason._tag === "DuplicateIdentity" ? reason.duplicate : undefined
				const named = duplicate?.kind === "domain" ? duplicate.name : undefined
				assert.ok(
					named !== undefined && Arr.some(clash, (name) => name === named),
					`a domain of the names ${Arr.join(clash, ", ")}, not ${Formatter.format(duplicate)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "one name, one descriptor, restated over the drawn declarations (test/unit/check/domains.ts)"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/ir.ts",
				original: 'if (typeof piece !== "string") {\n\t\t\treturn piece\n\t\t}',
				replacement: "{}",
				why: 'Operator mutant b363c73c35 at packages/text/src/regex/ir.ts:403 in settle: `if (typeof piece !== "string") {    return piece   }` becomes `{}`; the property fails (the census, lane TESTPOLICY2).'
			}
		]
	})

/**
 * A fault planted in a generated query is refused with its reason at the location it determines, and the query
 * without it is admitted.
 *
 * @limitKind derived
 * @owner test/unit/check/reasons.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, its suite's count before it was a property (test/unit/check/reasons.test.ts
 *   at 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (reasons.fixtures.ts faultSpace, a program built for each situation and the fault it names at its
 *   first site, the fault's draw moved from the check into the sketch), and the runner's turns aim a window's cases at
 *   distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many steered
 *   cases as there are situations
 */
export const aFaultPlantedInAGeneratedQueryIsRefusedWithItsReasonAtTheLocationItDeterminesAndTheQueryWithoutItIsAdmitted =
	property.explore(faultSpace, {
		needs: {},
		budget: { floor: 50, steered: faultSituations.length },
		situations: faultSituations satisfies ReadonlyArray<Reached<FaultFeature>>,
		check: (_, k: Case<FaultFeature>) => (sketch) =>
			Effect.sync(() => {
				const c = programCaseOf(sketch.program, k.draw)
				const built = buildSchema(c.schema)
				for (const read of c.reads) {
					if (read.kind !== "query") {
						continue
					}
					const desc = succeeded(
						queryInput(buildRoot(built, built.schema, read.query)),
						"the builder admits a generated read"
					).desc
					succeeded(readAt(built.schema, desc, "query"), "the live read is admitted")
					const drawnFault = faultOf(sketch.fault, liveOf(c, desc), k.draw)
					k.note(corruptedFeature(drawnFault))
					if (drawnFault.kind === "live") {
						continue
					}
					const planted: Planted = drawnFault.refusal
					const label = `${drawnFault.rule} at ${drawnFault.at}`
					const e = refused(
						readAt(built.schema, planted.desc, planted.boundary),
						planted.reason,
						label
					)
					assert.deepEqual(placeOf(refusalLoc(e)), placeOf(planted.at), `${label}: located`)
					if (planted.admittedAs !== "none") {
						succeeded(
							readAt(built.schema, planted.desc, planted.admittedAs),
							`${label}, read as a ${planted.admittedAs}`
						)
						k.note("admitted as a read-back")
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the reason and location each planted fault determines (test/unit/check/faults.ts)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/description.ts",
				original: '\t\t\t\texpr(e, childLoc(childLoc(m.loc, "bindings"), column))',
				replacement: '\t\t\t\texpr(e, childLoc(m.loc, "bindings"))',
				why: "A binding's refusal is placed at its match's bindings, not at its entry (check/description.ts); the generated query's faults property fails."
			}
		]
	})
