/**
 * Each compiled write's borrow facts are extracted once, as its member compiles (write/program/compile.ts LockPlan
 * `facts`, program/isolation/member-facts.ts compiledFacts), and the borrow rules prove its flight from that one
 * extraction (analysis/isolation/borrows.ts memberBorrows); certification reads the proof the compile kept
 * (CompiledWrite `locks`), never the write's statements, which a served entry no longer holds. At hub 74dc1011f a fence
 * extracted the facts afresh from the write's statements, and on edullm's qti GENMEM's split of the heap 48 s into
 * certification (perf/perf-phys/qti-cert-holders-tip.md) held one statement's ~119 MB of facts twice. The work is
 * counted (test/support/kernel/calls.ts): the calls of compiledFacts over the login's compile and its certification,
 * each one extraction of one compiled write.
 *
 * The box, drawn: G3's shape over one published relation, closed, its facts inserted and never changed or deleted, each
 * sighting under its reader's unit, one login of a writer, whose gate insert runs or not, a publisher of one or both of
 * a post (inserting what the learner references) and a publish gated on Gate's absence, and a learner inserting what it
 * sees under its reader's unit, compiled as generate compiles it (servableChanges), then certified.
 *
 * Oracle: a model of what the compile and certification extract: each compiled write once, whether certification
 * serves the login or refuses a member.
 *
 * Features: a login served; a member refused by the borrow rules; a write that borrows a lock.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { LoginName } from "#compiler/core/ids.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import {
	borrowFacts,
	installationWrites,
	installedBorrows
} from "#compiler/program/isolation/borrows.ts"
import { certification } from "#compiler/program/isolation/certification.ts"
import { noneKept, servableChanges, variantsEntries } from "#compiler/program/workload/change.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { fencedLoginOf, drawnGen } from "#test/unit/program/isolation/extraction-once.fixtures.ts"

type Situation =
	| "a login served"
	| "a member refused by the borrow rules"
	| "a write that borrows a lock"

/** The compile and certification extract each compiled write's facts once. */
export const theCompileAndCertificationExtractEachCompiledWritesFactsOnce = property.exhaust(
	finite(drawnGen),
	{
		box: "each primary, with a declared function or none",
		needs: { calls: callCounting },
		situations: [
			"a login served",
			"a member refused by the borrow rules",
			"a write that borrows a lock"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawn) =>
			Effect.gen(function* () {
				const login = fencedLoginOf(drawn)
				const installation = installedBorrows(
					borrowFacts(login.artifacts),
					succeeded(installationWrites(login.artifacts, [login]), "the login's writes")
				)
				const [{ roles, certified }, counts] = yield* callCounts(
					Effect.sync(() => {
						const compiled = succeeded(
							servableChanges(login, installation, silentPhases, noneKept),
							"the login's compile"
						)
						return {
							roles: compiled,
							certified: succeeded(
								certification(
									login.artifacts.laws,
									login.artifacts.names.codes.locks,
									new Map([[LoginName("app"), compiled]])
								),
								"the login's certification"
							)
						}
					}),
					{
						extractions: {
							file: "packages/engine/src/program/isolation/member-facts.ts",
							name: "compiledFacts"
						}
					}
				)
				const entries = Arr.flatMap([...roles.values()], (role) =>
					Arr.flatMap([...role.members.values()], variantsEntries)
				)
				if (Arr.some(entries, (e) => Arr.isReadonlyArrayNonEmpty(e.compiled.locks.borrows))) {
					c.note("a write that borrows a lock")
				}
				c.note(
					Arr.isReadonlyArrayNonEmpty(certified.refused)
						? "a member refused by the borrow rules"
						: "a login served"
				)
				assert.equal(
					counts.extractions,
					entries.length,
					"one extraction for each compiled write, none by certification"
				)
			}),
		oracle: {
			kind: "specification",
			name: "what the compile and certification extract: each compiled write's facts, once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/change.ts",
				original:
					"\t\t\t\tfacts: (artifact) => compiledFacts(program.name, artifact, base.names)\n",
				replacement:
					"\t\t\t\tfacts: (artifact) => [...compiledFacts(program.name, artifact, base.names), ...compiledFacts(program.name, artifact, base.names)].slice(0, 1)\n",
				why: "Each member's facts are extracted twice, as two readers each extracted them at 74dc1011f: every compiled write counts two extractions, and the property fails."
			}
		]
	}
)
