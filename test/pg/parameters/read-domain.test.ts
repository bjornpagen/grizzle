/**
 * A read's refusal by a declared domain, against PostgreSQL 19, is the domain's law, whether or not a stored field
 * declares the domain.
 *
 * A read is one statement, and every placeholder of a caller parameter is cast to its checked type, so PostgreSQL
 * checks a value as it binds it and reports a 23514 on the domain. A declared domain that a stored field declares is
 * installed with each column it types; one that only a parameter is cast to is installed with no column (physical/
 * install/plan.ts domainConstraintLaws), and its refusal names the same law: the domain's.
 *
 * The box: Priced stores two prices whose amount is of Cents, 0 to 100. Its two reads bind an int8 parameter, one
 * cast to Cents and matched against the amount, the other cast to Share, the same bounds, which no field declares,
 * and delivered beside every price. Each case draws the read and the value, inside the bounds or outside. The oracle
 * restates the bounds and the reads: a value outside is refused as `refused`, `every` of the domain's law; otherwise
 * the first read answers the stored prices of that amount and the second every price.
 *
 * Features: each read refused outside its domain and answered inside it.
 */

import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import {
	caseGen,
	domainInstall,
	domainOf,
	domainTemplate,
	type Feature,
	inside,
	Priced,
	stored,
	toCents,
	toRatio,
	toShare
} from "#test/pg/parameters/read-domain.fixtures.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A read's refusal by a declared domain against PostgreSQL 19 is the domain's law, whether or not a stored field declares it. */
export const aReadsRefusalByADeclaredDomainAgainstPostgreSQL19IsTheDomainsLawWhetherOrNotAStoredFieldDeclaresIt =
	property.exhaust(finite(caseGen), {
		box: "each of the three reads over every int8 from -20 to 120",
		needs: { fixture: Substrate.fresh(domainTemplate) },
		situations: [
			"stored outside its domain refused",
			"shared outside its domain refused",
			"own outside its domain refused",
			"stored answered",
			"shared answered",
			"own answered"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: CaseOf<Feature>) =>
			(k) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(Priced, { Price: [...stored] }, domainInstall, taken)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const read: Result.Result<
									ReadonlyArray<Readonly<Record<string, unknown>>>,
									CallError
								> = k.via === "stored"
									? yield* db.workload.byAmount
											.once({ params: { amount: toCents(k.value) }, facts: {} })
											.pipe(listedRows, Effect.result)
									: k.via === "shared"
										? yield* db.workload.shared
												.once({ params: { share: toShare(k.value) }, facts: {} })
												.pipe(listedRows, Effect.result)
										: yield* db.workload.rated
												.once({ params: { ratio: toRatio(k.value) }, facts: {} })
												.pipe(listedRows, Effect.result)
								const rule = domainOf[k.via]
								if (!inside(k.via, k.value)) {
									if (Result.isSuccess(read)) {
										return assert.fail(
											`a value outside ${rule.domain} is refused, not answered ${Formatter.format(read.success)}`
										)
									}
									const refused = read.failure
									assertVariant(refused, "_tag", "refused", "refused by the domain's laws")
									const broken = refused.refused
									if (broken.kind !== (rule.laws.length === 1 ? "every" : "some")) {
										return assert.fail(
											`one law decided, several some of: ${Formatter.format(broken)}`
										)
									}
									assert.deepEqual(
										Arr.map(broken.laws, (l) =>
											l.law.kind === "domain" ? l.law.domain : `a ${l.law.kind} law`
										),
										[...rule.laws],
										`the refusal names the laws of every domain of ${rule.domain}'s definition`
									)
									c.note(`${k.via} outside its domain refused`)
									return
								}
								if (Result.isFailure(read)) {
									return assert.fail(
										`a value inside ${rule.domain} is answered: ${Formatter.format(read.failure)}`
									)
								}
								const expected =
									k.via === "stored"
										? Arr.map(
												Arr.filter(stored, (price) => price.amount === k.value),
												(price) => bareRecord({ id: price.id })
											)
										: Arr.map(stored, (price) =>
												bareRecord(
													k.via === "shared"
														? { id: price.id, share: k.value }
														: { id: price.id, ratio: k.value }
												)
											)
								unorderedEqual(read.success, expected, "the read's rows")
								c.note(`${k.via} answered`)
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the domains' bounds restated over the bound value, then the reads' rows restated over the stored prices"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original:
					"\t\t\t\t\trefused: canonicalRefusal(objectRefused(domainLaws(native, new Set(), by)))",
				replacement:
					"\t\t\t\t\trefused: canonicalRefusal(objectRefused(domainLaws({ ...native, laws: [native.laws[0]] }, new Set(), by)))",
				why: "A read's refusal by a domain names its first law alone, so Cents and Share, one installed domain, name one of their two laws, decided."
			},
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original:
					'\t\tswitch (native.kind) {\n\t\t\tcase "domain":\n\t\t\t\treturn {\n\t\t\t\t\tkind: "laws",',
				replacement:
					'\t\tswitch (native.kind) {\n\t\t\tcase "domain":\n\t\t\t\treturn undefined\n\t\t\t\treturn {\n\t\t\t\t\tkind: "laws",',
				why: "A read's refusal by a domain is no law outcome, as one no stored column types was, so Ratio's refusal is a ServerError."
			}
		]
	})
