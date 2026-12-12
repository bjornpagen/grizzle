/**
 * A write's call is one flight and every statement of it one execution over every fact of the call, in its one
 * transaction (runtime/write/bind.ts BoundStatement `execution`). On PostgreSQL 19 at its default work_mem, over a
 * relation of two keys as wide as edullm's qti.node, whose insert's met window sorts every fact it carries twice and
 * whose CTEs keep them (whole-call.fixtures.ts): the insert of thousands of wide facts is one execution, which answers
 * one row, the count the outcome reads of an insert its write writes nothing else of (write/program/counted.ts), so the
 * host's answer is one row, never one per fact; it inserts every fact once, or refuses two facts at one key storing
 * nothing. An insert that carries a write's admission of a relation parameter (write/program/admission.ts) binds the
 * whole parameter in its one execution, whose Bind admits it before anything runs.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type AdmittedFeature,
	admittedGen,
	admittedTemplate,
	type WholeCallFeature,
	wholeCallGen,
	runAdmitted,
	runWholeCall
} from "#test/pg/write/whole-call/whole-call.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * An insert of thousands of wide facts is one execution answering one row, inserts every fact once, and refuses two
 * facts at one key storing nothing.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anInsertOfManyFactsIsOneExecutionInsertingEveryFactOnceOrRefusingAPairStoringNothing =
	property.explore(wholeCallGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"every fact inserted",
			"a pair refused",
			"after a write of the same transaction"
		] satisfies ReadonlyArray<WholeCallFeature>,
		check:
			({ substrate }, c) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runWholeCall(drawn, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "bound: one execution answering one row; the host's count of facts added and stored once each, a note written before them stored with them; a pair at the second key refused, storing nothing"
		},
		kept: [],
		kills: []
	})

/**
 * An insert of thousands of wide facts that carries the admission of a relation parameter is one execution in the
 * call's one flight, binding the whole parameter at its admission's placeholders, so its Bind refuses a value outside
 * the parameter's type as ParamRejected, and inside it the write inserts every fact.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anInsertCarryingARelationParametersAdmissionIsOneExecutionInOneFlightItsBindAdmittingTheWholeParameter =
	property.explore(admittedGen, {
		needs: { fixture: Substrate.fresh(admittedTemplate) },
		situations: [
			"every fact inserted in one execution binding the whole parameter",
			"an outside code refused at the execution's Bind"
		] satisfies ReadonlyArray<Reached<AdmittedFeature>>,
		check:
			({ fixture }, k) =>
			(drawn) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(runAdmitted(drawn, k, taken), Substrate, taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "Code restated over the call's codes: inside it, one flight sending one execution of the insert and every fact and code stored once; outside it, ParamRejected at named's field, nothing stored, and the execution, sent alone, refused as the parameter's"
		},
		kept: [],
		kills: []
	})
