/**
 * The type/engine agreements over drawn queries (test/support/agreement/queries.ts), each a program a batch checks
 * disarmed:
 *
 * 1. Evidence (`evidence`): the drawn queries, the engine's verdict on each stated as types: each query's claimed keys
 *    lie over the engine's, its cardinality is the engine's, and its records, parameters and reads the engine's decoded
 *    heading and parameters. A refused query raises exactly its directive's refusal, so a claimed key the engine does
 *    not prove, a cardinality the engine does not state, or a record or parameter the engine does not deliver, fails
 *    its assertion. One class is declared, the one the types cannot decide: a closed relation's column of distinct
 *    constant values, which the engine keys the relation by (docs/schema.md "Closed relations") and the types cannot see, as
 *    a value no literal types (ToneWeight's weight, a Cents bigint). A query over ToneWeight whose cardinality its
 *    rows prove more of than its declared key does is of the class, and is stated under its declared key's reading,
 *    the types' (test/support/agreement/queries.ts closedDistinct); a query its rows prove less of is no class, and
 *    holds the types to the engine. The kept case holds one of the class; no witness reaches it. Each query no take
 *    closes, of one heading, is paged: its page is of that very ordered query, and its unordered self is refused a
 *    page.
 * 2. Order invariance, in the same program: the batch's queries again in the other order, as a second module, and
 *    every query's head and keys asserted equal across the two, so TypeScript's evidence never depends on unrelated
 *    statements' order.
 * 3. Admission (`admission`, test/support/agreement/admission.ts): every position a constant stands in against every
 *    constant kind, each under every value and stage its kind has, a parameter of the column's descriptor and of
 *    another's among them, a self-join's second scope among them, the program admitting exactly what the engine admits;
 *    every combinator over every shape of query; and the scope axis: a query matched, as it is and bound, over each
 *    level against its rule's schema, a relation parameter bound to each kind of source, each query at each level of
 *    the import's, the rule's and of neither, a write's parameters bound by ChangeSet.bind to each kind of value, and a
 *    relational negation at each place in a rule's filters, each admitted cell's parameters the ones a call of it
 *    supplies. Beside it, the argument axis (`arguments`, test/support/agreement/arguments.ts):
 *    every shape of a query's parameters against every form of argument, through every method that takes one, the
 *    program admitting exactly what the runtime's reading of an argument admits.
 * 4. Faults (`faults`): queries of the same generator, each planting one fault at a site whose drawn value the engine
 *    decides; a query it refuses is stated under the refusal its reason is, at the fault's site, and one it admits as a
 *    clean query is. One fault binds a variable at a field of another type over its base, a domain's at a plain
 *    bigint field, a plain bigint's at a domain's and one domain's at another's, which the builder and the types
 *    both refuse, the class metis met on an older pin (refiningBinding); the faulted space aims a case at each fault and
 *    each such binding while no witness has reached it.
 * 5. Filter order (`reordered`): every drawn query's verdict, the engine's, is the same with each rule's filters in the
 *    other order, so a variable two filters fix is fixed to both values, whichever is written first, as the types read
 *    it.
 *
 * The clean space aims a case at each situation it requires (test/support/agreement/queries.ts evidenceAim), an
 * equality across refining types among them: two variables of Cents and natural, and a variable of either equated with
 * Type.base of a variable, metis's `r.eq(stage, Type.base(number))`, which the types and the engine both admit at the
 * carrier.
 *
 * The witnesses of the clean space reach every construct the evidence types reason about, and those of the faulted
 * space every fault refused and each whose site may hold a valid value admitted, so neither program is vacuous; the
 * admission and argument boxes hold every position, kind, shape and form by construction.
 */
import { assert } from "@bjornpagen/testing/assert"
import { oneOf } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { admissionProgram } from "#test/support/agreement/admission.ts"
import { argumentProgram } from "#test/support/agreement/arguments.ts"
import {
	agreementCases,
	agreementReached,
	evidencePrelude,
	evidenceProgram,
	evidenceRequired,
	evidenceSpace,
	faultCases,
	faultProgram,
	faultSpace,
	faultsRequired,
	reorderedVerdicts
} from "#test/support/agreement/queries.ts"
import { agreement, boxAgreement } from "#test/support/types/batch/agreement.ts"
import { argumentBox, admissionBox } from "#test/types/evidence/agreement.dictionary.ts"

/**
 * Over drawn queries in two orders, the types accept a query, its records and its parameters exactly as the engine
 * does, and its keys. Its space is aimed (evidenceSpace): a steered case whose turn aims at a pending situation is a
 * query drawn to reach it, so the steered phase reaches every situation the floor left in at most as many cases as
 * there are situations.
 *
 * @limitKind derived
 * @owner test/types/evidence/agreement.test.ts's evidence property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 150, the runner's default it ran at, which cost less than the pre-conversion suite's rotating count
 *   of 240 (budgets/r2/evidence.*.txt, ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure, 2026-11-16); steered, one
 *   case per situation: each steered case reaches the situation its turn aims at on every draw (queries.ts
 *   evidenceAim, a swarm keeping exactly the features that reach it and the draws it fixes), and the runner's turns aim
 *   a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending
 *   after as many steered cases as there are situations, where the runner's 200 ran out: a producer over date ranges
 *   was drawn by about one case in 55 (a census of 1,000 cases on one stream)
 */
export const evidence = agreement(
	evidenceSpace,
	{
		budget: { floor: 38, steered: evidenceRequired.length },
		situations: evidenceRequired,
		notes: agreementReached,
		program: evidenceProgram,
		oracle: { kind: "second-implementation", name: "the engine's verdict on each drawn query" },
		kept: [
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:1m.2.1.2.1.2.2.1.1.2.0.2.2.1.0.1.1.3.0.3.1.0.2.0.0.1.1.1.2.3.2.0.3.0.0.1.3.2.1.2.2.1.2.0.1.3.1.3.3.0.1.3.0.3.3.3.3.1.3.2.2.3.0.1.1.2.1.0.0.4.2.4.2.0.0.1.1.1.2.1.0.1.0.1.4.2.0.1.0.1.0.0.0.6.2.1.1.1.1.3.2.1.2.1.1.2.5.0.1.1.4.1"
				),
				reason:
					"a rule fixing Slot's key by a constant item and r.allen(slot.during, ALLEN.converse(ALLEN.equals), a range parameter): the engine proves get, an equality its equals mask lowers to, where the types read every mask as stating nothing (TEST_SEED=2458598146); its head's cosine distance reads Slot's embedding, which the fixed key determines, one value per delivered row, so the head's rows are natively distinct and keyed (trunk red at 055ecb6fd, where every float a projection computed told its rows apart as members)",
				since: "2026-11-16"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:13.2.1.0.1.2.1.0.0.3.1.2.0.1.3.2.1.1.2.3.2.2.3.1.0.1.1.0.2.3.3.3.2.1.2.0.1.3.2.0.3.0.1.3.3.2.2.0.2.1.2.2.2.0.1.1.3.2.2.3.0.1.0.3.3.3.0.0.1.1.1.0.0.3.1.0.0.0.6.3.0.2.0.0.0.1.1.3.2.0.0.0.0.1.1.1.1.0.3.3.1.1.0.0.1.0.1.1.0.1.2.2.0.0.0.0.0.1.t.1.1.9.c.1.1.1.4.0.0.a.1.2.1.0.2.1.0.0.5.1.0.1.0.0.0.0.0.1.2"
				),
				reason:
					"a union of three rules of constants, h0 low throughout and b y, x, x, two rules alike: the engine keys it by b, the fields its rules do not all fix alike, where the types, which required every two rules told apart, keyed it by its whole heading (TEST_SEED=1635200356)",
				since: "2026-11-16"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:c.0.0.0.0.3.0.0.0.0.2.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.2.2.3.3.0.4.1.2.0.1.2.0.2.0.0"
				),
				reason:
					"a union of three rules of constants, d z, y, x and b x, z, z: the engine keeps d alone, which tells all three apart, and drops b, the first separator of two pairs that d tells apart too, so the union is keyed by d, not by b and d",
				since: "2026-11-16"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.1.0.0.1.0.0"
				),
				reason:
					"ToneWeight matched with a flag fixing its tone by p0 or its weight by p1, its tone in the head: the engine proves at most one row under both readings, its weights distinct, where the types, which read its declared key, the tone, prove many under the weight's; the declared class, a closed relation's column of distinct constant values (TEST_SEED=669114265)",
				since: "2026-11-18"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0"
				),
				reason:
					"an approximate search over Item, an interior stage of Item equated to the item by a where, and Slot under a range filter: the semi-join rewrite took the stage out of the region and left the projection restoring the region's heading between it and the filter, which the lowering's trace of the search stopped at, refusing a search the checker admitted (UnsupportedOperation, the ranked vector from a rule whose head produces ranges); the trace passes the projections a rewrite leaves between the region and the rule's filters (check/approximate/trace.ts toRegion; floor seed 0xa72d70a7, base red at b2a268bd4; its token restated unsteered once every situation had an aim of its own, its turn's situation, constantBinding, now drawn by its aim)",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.1.1.0.1.0.1.0.0.0.1.0.0.0.0.0"
				),
				reason:
					"an approximate search over Item matched for its existence, Slot and Days, Slot's count of slots per day, at the day Slot binds (searchedFold): the semi-join rewrite took Item out of the region, the catalog's R28 folded Slot and Days into a window count over Slot, and the lowering's trace of the search found the window where the checker ranked Slot, refusing a search the checker admitted (UnsupportedOperation, the ranked vector from a Window node); the catalog roots no entry at a search's base (check/approximate/trace.ts searchBases; rotating seed 0x1308c668, case 258, shrunk)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:1.0.0.0.1.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.3.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.0.0.1.1.0.0.3.1.3.2.1.0.1.0.1.0.0.2.0.0.0.0.0.0.1.0.0.0.0.0"
				),
				reason:
					"an approximate search over Slot's embedding, Item matched at its id and owner at slot.item, Owned bound at slot.item and matched at its id at it, Slot at its item at item.id, and the Tones union, where slot.item = item.id: Slot binds the class without reading it, so the semi-join rewrite took Item out, and counted Owned's binding of slot.item, the variable it reads, as the class's binder, so slot.item stayed Owned's own, read by itself, and the region had no order in which Owned follows what it reads (StrayRefusal, UnsupportedOperation at the lowering); a correlated source's binding of a variable it reads binds none of it, so the rewrite replaces slot.item by item.id, Slot's, at Owned's binding as at its read (lower/optimize/existence rewrite boundBy; red on its replay at 2f80b28a, not shrunk)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#evidence:-:1.0.0.0.1.1.0.0.0.1.0.0.0.1.0.0.3.0.0.3.0.0.0.0.0.0.0.0.1.0.0.0.0.1.1.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.1.1.1.0.1.1.1.1.0.0.0.1.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"an approximate search over Slot's embedding, Item matched at its id and owner at tag.item, its n at tag.label and its m at item.n, and Slot at its item at tag.item, under `slot.during = p1 or tag.label < 0`: Item's own variables are read by that disjunction alone, which joins Item to Slot, so the semi-join rewrite takes Item out as an existence test, the disjunction its semi-join's own condition; RED-D2's change split the test there into two semi-joins and their union, which the lowering's trace of the search stopped at, refusing a search the checker admitted (StrayRefusal, UnsupportedOperation: the ranked vector from a union of rules); the semi-join stays one, the region one rule's, and the lowering spells the disjunction as an EXISTS for each side of it (lower/conservative/semi-join/exists.ts existenceOf; rotating seed 0x0ef571dd, case 550, shrunk, red on RED-D2's change while it split the test in the IR)",
				since: "2026-12-04"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/types/db.ts",
				original: "\t\t? LawNameOf<B>",
				replacement: "\t\t? string",
				why: "A Db's calls fail with a CallError naming any law, not its role's base's (LawNamesOfRole), so a refusal compared with a name its schema never declares compiles; every reading case's error channel fails."
			},
			{
				file: "packages/engine/src/lower/shapes/catalog/rewrite.ts",
				original: "\t\tconst searched = searchBases(dag)\n",
				replacement: "\t\tconst searched = new Set<NodeId>()\n",
				why: "The catalog roots its entries at a search's base: R28 folds the kept searchedFold case's Slot and Days into a window count over Slot, and the lowering refuses the search the checker admitted (the ranked vector from a Window node); the kept case dies."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\treaches(reached, c)",
				replacement: "\t\t\t\tfalse",
				why: "A float a projection computes from columns its delivered row determines is held apart in a zero's sign (logical/props.ts oneValuePerRow), so the kept allen-mask query's head claims no key, where the types prove one; the program fails."
			},
			{
				file: "packages/engine/src/types/db/workload.ts",
				original:
					'type PagedArgument<O> = O extends OrderedBase ? PageOf<O> : Refusal<"page needs an ordered query">',
				replacement: "type PagedArgument<O> = O extends OrderedBase ? PageOf<O> : unknown",
				why: "paged takes a query no orderBy made (types/db/workload.ts PagedArgument answers unknown for it), so a paged query's unordered self is admitted; the agreements' program fails."
			},
			{
				file: "packages/engine/src/check/approximate/trace.ts",
				original: "\tconst scored = canonicalPeeled(out.expr).term\n",
				replacement: "\tconst scored = out.expr\n",
				why: "An approximate search's score is read without its canonical zero, which the merge completion puts on a float its head delivers (check/complete.ts), so the lowering refuses a cosine distance the checker admitted; a clean drawn query's nearest search dies."
			},
			{
				file: "packages/engine/src/types/query/terms.ts",
				original: "	readonly [K in AnyKeyOf<Head>]: BindingAt<C, K> | StatedAt<C, K>",
				replacement: "	readonly [K in AnyKeyOf<Head>]: BindingAt<C, K>",
				why: "A negation's binding meets its field as a match's does, of one identity: a Cents variable bound to a natural field in r.not is refused by the types, where the engine correlates the two by base carrier; the program of the witness of a negation across refining types fails."
			},
			{
				file: "packages/engine/src/query/build/terms.ts",
				original: "export const negationPairing = sameCarrier",
				replacement: "export const negationPairing = compatible",
				why: "The builder binds a negation's variable only to a field of its identity: a Cents variable in r.not of a natural field is refused when the rule is built, where the types admit it; the program of the witness of a negation across refining types fails."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\t\tb: B & RefinedEquality<A, B>",
				replacement: "\t\tb: B & Operand<T<A>, SqlOfTerm<A>, LanguageOf<A>>",
				why: "r.eq takes only an operand that meets its first's type: a Cents variable equated with a natural one is refused by the types, where the engine types the equality at their carrier; the program of the witness of an equality across refining types fails."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\tif (!meets(against, term.nominal) && !refinedPair(against, term.nominal)) {",
				replacement: "\t\tif (!meets(against, term.nominal)) {",
				why: "The engine refuses an equality of two refinements of one base carrier, where the types admit it: the program of the witness of an equality across refining types fails."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"const refinedPair = (a: ScalarType, b: ScalarType): boolean => !meets(a, b) && sameCarrier(a, b)",
				replacement:
					"const refinedPair = (a: ScalarType, b: ScalarType): boolean =>\n\t!meets(a, b) && sameCarrier(a, b) && a.domain !== undefined && b.domain !== undefined",
				why: "The engine types an equality at the carrier only between two domains, as Cents and natural are, and refuses a domain beside its own base, metis's r.eq(stage, Type.base(number)): a variable of Cents or natural equated with Type.base of a variable is refused where the types admit it, and the witness of an equality of a variable and a computed term of its base carrier dies."
			}
		]
	},
	property.batched
)

/**
 * Over drawn queries each planting one fault, the types refuse exactly the faults the engine refuses, at the fault's
 * site and under the refusal its reason is, and state an admitted one as a clean query is stated. It runs the runner's
 * default budget, not the pre-conversion suite's rotating count (152): at TEST_SEED=777, run beside it, the default's
 * whole process tree took 95.9 CPU-s against the old count's 104.4, both reaching every situation
 * (~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets/r2/faults.*.txt, 2026-11-16, load 470 to 670).
 */
export const faults = agreement(
	faultSpace,
	{
		situations: faultsRequired,
		notes: agreementReached,
		program: faultProgram,
		oracle: { kind: "second-implementation", name: "the engine's verdict on each faulted query" },
		kept: [
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#faults:-:6.h.0.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.3.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.2.1.0.1.0.1.1.1.1.1.0.3.1.0.1.2.1.1.1.1.1.0.0"
				),
				reason:
					"a union of two rules whose constant heads differ at four fields, three of them roster handles: the types keyed it by each of the four, where the engine keeps the first in heading order, d (TEST_SEED=1635200356)",
				since: "2026-11-16"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#faults:-:0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0"
				),
				reason:
					"a Reader query over Item binding its cost, a Cents domain that declares nonnegative, to a parameter: its map's entry is ParamType of the declared domain, its brand and declared fact with it, where the oracle wrote the plain base's, bigint, once a domain's descriptor held its carrier and domain alone (011a72711) and its domain was read off the base (test/support/agreement/heading.ts paramDomain)",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/types/evidence/agreement.test.ts#faults:-:b.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.3.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"Item, Owned bound at the item's id and matched at a variable a where equates to it, an interior stage and Slot: Owned's rows read the id's class and bind it, which the existence rule told apart by name, so they passed for its binder, Item's match became an existence test, and the region had no order in which Owned follows what it reads (UnsupportedOperation at the lowering); reads and bindings are told apart by class (lower/optimize/existence unreadBindings; seed 0xc0714ea1, base red at b2a268bd4)",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/query/build/terms.ts",
				original: "export const matchPairing = compatible",
				replacement: "export const matchPairing = sameCarrier",
				why: "The builder binds a match's variable at any field of its base carrier, as a negation's: a Cents variable at Cell's plain bigint or its natural, and Cell's bigint or natural at its Cents, are admitted when the rule is built, where the types refuse each (TS2322); the program of the witness of each misbinding fails."
			},
			{
				file: "packages/engine/src/types/query/terms.ts",
				original:
					"export type Bindings<Head, C> = { readonly [K in AnyKeyOf<Head>]: BindingAt<C, K> }",
				replacement:
					"export type Bindings<Head, C> = { readonly [K in AnyKeyOf<Head>]: BindingAt<C, K> | StatedAt<C, K> }",
				why: "A match's binding pairs with its field by base carrier, as a negation's does: a Cents variable at Cell's plain bigint is admitted by the types, where the builder refuses it as a variable bound to fields of its own type; the directive of the witness of each misbinding is unused."
			},
			{
				file: "packages/engine/src/types/query/rule.ts",
				original: "\t{ readonly [K in Name]: ParamType<D, Sql, H> },",
				replacement: "\t{ readonly [K in Name]: ParamType<H, Sql, H> },",
				why: "A scalar parameter's map entry is typed by its descriptor's host values, not its domain (types/query/rule.ts ParamTerm), so a domain's declared facts leave it; the kept Cents parameter's entry disagrees with the engine's."
			}
		]
	},
	property.batched
)

/**
 * Every constant kind at every position, under every value and stage of its kind, every combinator over every shape
 * of query and every cell of the scope axis: the types admit exactly what the engine admits, and name its refusal.
 */
export const admission = boxAgreement(admissionBox, {
	box: "every position against every constant kind, under every value and stage of the kind; every combinator over every shape under every wrapper; every level, relation source, write binding and negation place of the scope axis",
	situations: [],
	notes: () => [],
	program: (cells, entry) => admissionProgram(cells, evidencePrelude(entry)),
	oracle: {
		kind: "second-implementation",
		name: "the engine's compilation of each cell's statement"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/check/checker.ts",
			original: 'k === c.name && h.kind === "parent" && h.column === c.parent',
			replacement: "true",
			why: 'Operator mutant 21a6720246 at packages/engine/src/check/checker.ts:3856 in <module>: `k === c.name && h.kind === "parent" && h.column === c.parent` becomes `true`; the property fails (the census, lane TESTPOLICY2).'
		},
		{
			file: "packages/engine/src/types/query/query.ts",
			original: "\t): BoundSource<\n\t\tBoundOver<Over, B, P>,\n",
			replacement: "\t): BoundSource<\n\t\tOver,\n",
			why: "A bound import keeps its query's schema whatever its relation parameter is bound to, so a rule over Agree matching byIds bound to a query over AgreeAbove (aboveRule) is admitted by the types, where the engine refuses it a level above the rule (ForeignLevel)."
		},
		{
			file: "packages/engine/src/types/query/query.ts",
			original:
				'\t\t? Refusal<"a relation parameter binds a query over a level of the schema it is bound in, or over a schema that schema is a level of">\n',
			replacement: "\t\t? unknown\n",
			why: "A relation parameter takes a query over a level apart from the import's (apart), which the engine refuses by the levels rule, so the types admit what the engine refuses."
		},
		{
			file: "packages/engine/src/query/build/query.ts",
			original: "\tconst over = highestLevel(levels)\n",
			replacement: "\tconst over = state.schema.over\n",
			why: "The bound import keeps its query's level, so the engine admits a query over Apart bound into byIds (apart) and a rule over Agree matching a bound import that reads AgreeAbove (aboveRule), both of which the types refuse."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original:
				'\t: "sourceParams" extends keyof B\n\t\t? B["sourceParams" & keyof B]\n\t\t: unknown\n',
			replacement: "\t: unknown\n",
			why: "No program's parameter reader reads a bound query's, those its bind map needs (core/phantom.ts BundleParams, types/query/query.ts ParamsOf), so a write whose ids is bound to a bound query whose bind map reads the call's q (callerBoundQuery) states p alone where the engine needs p and q; the program fails."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original:
				"\t\tUnionToIntersection<{ [K in keyof A]-?: ParamsContribution<ParamsOf<A[K]>> }[keyof A]>\n",
			replacement: "\t\tUnionToIntersection<{ [K in keyof A]-?: ParamsOf<A[K]> }[keyof A]>\n",
			why: "ChangeSet.bind folds its bind map's values as maps, so the value bound to p, which needs none, is unknown beside the query of q (valueBeside) and erases q: the write states no parameter where the engine needs q; the program fails."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original:
				"export type NegationFreeEach<Ps> = { readonly [I in keyof Ps]: Ps[I] & NegationFree<Ps[I]> }\n",
			replacement:
				"export type NegationFreeEach<Ps> = {\n\treadonly [I in keyof Ps]: Ps[I] & (I extends number ? unknown : NegationFree<Ps[I]>)\n}\n",
			why: "A disjunction's list holds its fixed positions alone negation-free, never an array's element: a relational negation in the array a disjunction's list spreads, the rule's or Logic's (spreadInDisjunction), is admitted by the types where the engine refuses it; the program fails."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original: "\t: Xs extends ReadonlyArray<infer X>\n\t\t? ParamsOfTerm<X>\n\t\t: unknown\n",
			replacement: "\t: unknown\n",
			why: "A list's parameters are its fixed positions' alone, an array's elements' dropped: Logic.or over a list a spread array of a parameter's predicates leads (besideSpreadLedComputeDisjunction) states no parameter where the engine needs p; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\tps: NegationFreeEach<Qs>\n",
			replacement: "\t\tps: Qs & { readonly [I in keyof Qs]: NegationFree<Qs[I]> }\n",
			why: "Logic.or takes the list intersected with its refusals, as before: a list a spread array leads, qti-pie's E1_derived shape (besideSpreadLedComputeDisjunction), is typed an array no tuple of a leading rest holds (TS2345), where the engine admits it; the program fails."
		}
	]
})

/**
 * Every shape of a query's parameters against every form of argument: the types admit exactly what the runtime's
 * reading of an argument admits.
 */
export const argumentForms = boxAgreement(argumentBox, {
	box: "every parameter shape against every form of argument it has one of",
	situations: [],
	notes: () => [],
	program: (cells, entry) => argumentProgram(cells, evidencePrelude(entry)),
	oracle: { kind: "second-implementation", name: "the runtime's reading of each argument" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original:
				"\t\t\treadonly [K in keyof P as K extends ScalarKeys<P> ? never : K]?: ArgumentOf<P[K]>\n",
			replacement:
				"\t\t\treadonly [K in keyof P as K extends ScalarKeys<P> ? never : K]: ArgumentOf<P[K]>\n",
			why: "A relation parameter's key is required of the argument, as a scalar's is: a record leaving it out, which the runtime reads as no facts, is refused by the types (the empty form for the relation shape, metis M-PROCTOR's forged empty sidecars); the program fails."
		},
		{
			file: "packages/grizzle/src/adapter/reader/params.ts",
			original: "\t\t\t\tvalues[decl.name] = noFacts\n",
			replacement: "\t\t\t\tvalues[decl.name] = undefined\n",
			why: "A relation parameter the map leaves out reaches the encoder absent, which refuses it as no facts' shape, where the types admit it (the empty form for the relation shape); the program fails."
		}
	]
})

/** Over drawn queries, clean and faulted, the engine's verdict is the same with each rule's filters in the other order. */
export const reordered = property.explore(oneOf([agreementCases, faultCases]), {
	situations: [],
	needs: {},
	check: () => (c) =>
		Effect.sync(() => {
			const verdicts = reorderedVerdicts(c)
			assert.equal(
				verdicts.reordered,
				verdicts.written,
				`the filters' order moves the verdict of\n${c.source}`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a rule's filters are a conjunction, whose order is no part of it"
	},
	kept: [
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:1.0.1.0.0.0.0.0.0.1.0.3.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.7.1"
			),
			reason:
				"a count over two matches of OwnerCounts, Rollup's live derived relation keyed by its owner, each binding its owner to a parameter: each match binds a key of the relation, so the fold reads each fact once, where the engine read a live derived relation as an import of its definition, a set keyed by its whole heading, and refused the fold as binding none of its keys, (owner, items), naming no relation; the types, and a stored OwnerCounts, read its proven key (TEST_SEED=2219874524, trunk red since e1b52df00 made OwnerCounts live)",
			since: "2026-11-24"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:0.6.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.1.0.0.0.1.0.1.0.0.0.0.1.0.1.1.1.0.0.0.0.0.0.3.0.0.0.0.0.0.3.1.1.0.0.0.0.0.0.0.0.0.1.1.0.2.0.0.1.0.1.0.0.0.0.1.1.0.1.0.0.2.0.0.0.0.0.0.0.0.0.1.0.1.0.1.1.1.0.0.0.0.1.0.0.1.0.0.0.0.0"
			),
			reason:
				"a union whose rule reads an owned item bound at a tag's item beside the stage that binds the same item, read per row of a driven key set: the key's chain led with the owned items, whose correlation read the stage's id, the occurrence that first bound the item in placement order, so their fenced read named the stage's alias before it was in scope (\"r20\" is not a relation in scope); the chain places each step after every occurrence its derived table reads (lower/shapes/region readableOrder; slice 2 red, the gate of FOLDKEY's combined landing)",
			since: "2026-11-26"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:0.0.0.0.0.0.0.0.1.0.1.3.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.1.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.0.3.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.c.0.0.0.0.0"
			),
			reason:
				"an approximate search ranking a second match of Slot, beside Item pinned at a handle, Tag equated to the first Slot's item, and the Tones union: the semi-join rewrite took Tag out of the region and left the projection restoring its heading, narrowed by demand to the vector column, between the region and the search's projection, where the lowering's trace stopped and refused a search the checker admitted; the trace passes the projections a rewrite leaves between the region and the rule's filters (check/approximate/trace.ts toRegion; seed 0xe1d76d2e, base red at b2a268bd4)",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:1.h.0.0.0.1.1.1.1.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.0.1.0.0.0.0.1.3.1.1.0.1.1.0.1.1.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.1.0.0.2.2.0.2.0.3.0.0.1.1.0.0.2.0.1.0.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.1.0"
			),
			reason:
				"an approximate search over Item pinned by its key, Owned bound at a parameter, an interior stage equated to the item's n, which a parameter fixes, Slot and the Tones union: the semi-join rewrite's restoring projection held n under its class's other name, then constant propagation made it the parameter, a projection that computes a column, where the trace stopped (seed 0x80ae3f4d, found once the first projections passed)",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:1.0.0.0.0.0.0.0.0.1.0.3.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.3.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.1.0.1.1.1.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0"
			),
			reason:
				"Tone, Item at its owner pinned to a handle, Owned bound at the item's owner and matched at its n, and Slot under a range filter, where item.owner = slot.item: Slot binds the owner's class, so the semi-join rewrite took Item out, and Owned, still correlated on the item's owner, which the region no longer bound, had no order to follow it in (UnsupportedOperation at the lowering); a remaining source reads the class's kept member instead, Slot's item (lower/optimize/existence redirectReads; seed 0x437f2318)",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:1.e.18.0.1.0.1.1.1.0.0.1.0.0.0.3.0.0.3.1.0.0.0.3.0.0.1.0.0.0.1.1.3.0.0.3.3.1.1.3.0.0.0.0.0.0.0.0.2.3.1.3.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.1.0.3.0.2.0.0.0.1.0.2.1.0.1.0.0.1.0.1.1.0.0.0.1.2.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6.0.0.1.0.0"
			),
			reason:
				"Item matched at Rows, the relation input, bound at a parameter, beside Slot and the Tones union, under filters pinning the item's tone to two handles: the binding reads the level empty, WHERE false beside num_nonnulls of the placeholders its conditions read, which read the WHERE's value placeholders alone and left out the arrays of the input the EXISTS over Rows unnests, so two parameter slots stood in no text (census 9, seed 0x3c5fc926, case 63)",
			since: "2026-11-30"
		},
		{
			token: ReplayToken(
				"test/types/evidence/agreement.test.ts#reordered:-:0.v.0.1.1.0.0.0.1.0.3.0.0.0.1.0.3.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.1.0.0.1.2.1.1.0.1.0.1.1.1.1.1.0.1.0.0.0.2.0.0.0.0.1.0.0"
			),
			reason:
				"Item with its tone pinned to a handle, Tag at the item's m, Owned bound at the item's owner and matched at its id at it and its n at the item's m, Slot, and the Tones union, where item.owner = slot.item: Slot binds the owner's class without reading it, so the semi-join rewrite took Item out, and counted Owned's binding of the item's owner, the variable it reads, as the class's binder, so the owner stayed Owned's own, read by itself, and the region had no order in which Owned follows what it reads (UnsupportedOperation at the lowering); a correlated source's binding of a variable it reads binds none of it, so the rewrite replaces the owner by Slot's item at Owned's binding as at its read (lower/optimize/existence rewrite boundBy; red on its replay at 2f80b28a, not shrunk)",
			since: "2026-12-03"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/transform.ts",
			original: "\t\t\t\t\tnote({ number: c.array.number, read: arrayReading(c) })\n",
			replacement: "",
			why: "The placeholders a level read empty keeps beside its false are its conditions' value placeholders alone, as before: the kept case's EXISTS over Rows unnests $3 and $4 in a FROM of arrays, which no expression reads, so the emptied level reads neither and the lowering leaves two parameter slots its text never uses"
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original: "\treturn readableOrder(steps, new Set(steps.map((p) => p.part.alias)))\n",
			replacement: "\treturn steps\n",
			why: "The chain takes its steps in the key's order alone, as before: the kept union's owned items, ordered before the stage whose id their correlation reads, name that stage's alias before it is in scope, and the lowering breaks its statement audit; the property fails."
		},
		{
			file: "packages/engine/src/query/build/rule.ts",
			original: "!isPlainRecord(head)",
			replacement: "isPlainRecord(head)",
			why: "Operator mutant deee5fdd24 at packages/engine/src/query/build/rule.ts:470 in ruleValue: `!isPlainRecord(head)` becomes `isPlainRecord(head)`; the property fails (the census, lane TESTPOLICY2)."
		},
		{
			file: "packages/engine/src/query/build/state.ts",
			original: '\t\t\tdesc: { kind: "relation", name: derived.name },',
			replacement: '\t\t\tdesc: { kind: "query", query: derived.query, bind: {} },',
			why: "A rule reads a derived relation as an import of its definition (query/build/state.ts sourceInfo), a set the checker keys by its whole heading, so the kept count over OwnerCounts, each match binding its owner, is refused as binding none of its keys; the property dies on the generator's defect."
		}
	]
})
