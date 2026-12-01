/**
 * A workload ChangeSet's member is prepared once for each set of its fill contexts (write/program/compile.ts
 * PreparedWrite: its front end, compileChangeSet, and its put targets) and compiled once from it, its flight proved
 * and borrowed as it compiles (PreparedWrite.compile, LockPlan). The lowering prepared each member again from its value
 * (qti-pie's ledger result composition: 38 s of its 75 s lowering); keeping each prepared write past its compile held
 * every role's front ends at once (metis: 1.12 GB more heap as certification began).
 *
 * The boxes, exhausted: logins of one or two roles, each writing a closed relation (Room), one mutable inside the unit
 * of its room (Hold) and one inside the unit of its id (Plain), each role's workload one or two of the four programs
 * (Room's insert, Hold's put, Plain's insert and put): every login of one or two such roles for the compile's work
 * (110), every one-role login for its heap (10). The heap is read by node:v8 queryObjects, a scan of the worker's whole
 * heap a count (0.55 s of CPU at a 40 MB heap, ten times a full collection), so only the heap's property reads it.
 *
 * Property (work): the login's compile (loginChanges) prepared every member once (write/program/compile.ts
 * preparedWrite), compiled and placed it once (compileAt, placementOf), and compiled no front end, each its plan's
 * (write/frontend/compile.ts compileChangeSet), each call counted (test/support/kernel/calls.ts); each role holds one
 * entry per program. Kill: each read of a member prepares it again.
 *
 * Property (heap): at the start of a role's first compile, reported to the login's phases (core/phase.ts
 * `changeSet`), the prepared writes alive (counted by V8 after a full collection) are those alive before the login
 * compiled and one for each of its members; once the login compiled as generate compiles it (servableChanges), with its
 * compile held, those alive before it alone. And no placement outlives the compile that read it: at the start of the
 * role's last ChangeSet's compile, where each earlier member has compiled with its prepared write alive, and once the
 * login compiled, the physical analyses alive (analysis/physical/analyze.ts PropsUnder, one for each) are those alive
 * before the login compiled (edullm's qti: the learner role's decideStage placement alone ~1.1 GB). Every count is read
 * in the one synchronous run of the compile (heapOverCompile), on code the call counter's restart left cold, so no
 * other code of the worker runs between two of them and each difference is this compile's own. Kills: each read of a
 * member prepares it again; a prepared write keeps its placement for its next compile; a servable entry keeps its
 * prepared write.
 *
 * Features: one program of a role, several.
 */

import { queryObjects } from "node:v8"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, finite, type Gen, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { PropsUnder } from "#compiler/analysis/physical/analyze.ts"
import { type Phases, silentPhases } from "#compiler/core/phase.ts"
import { loginChanges, servableChanges } from "#compiler/program/workload/change.ts"
import { PreparedWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	changeLoginOf,
	entriesOf,
	installationOf,
	type Program,
	programNames
} from "#test/unit/program/prepared-once.fixtures.ts"

type Situation = "one program of a role" | "several programs of a role"

/** A role's workload: one or two of the four programs, in their order (prepared-once.fixtures.ts programs). */
const workloadGen = subset(programNames, { min: 1, max: 2 })

/** Every login of one or two roles, each its workload (workloadGen): 10 one-role logins and 100 of two. */
const loginsGen: Gen<NonEmptyReadonlyArray<ReadonlyArray<Program>>> = (source) => [
	source.draw(workloadGen),
	...source.draw(array(workloadGen, { min: 0, max: 1 }))
]

/** Every one-role login (workloadGen): 10. */
const oneRoleGen: Gen<NonEmptyReadonlyArray<ReadonlyArray<Program>>> = (source) => [
	source.draw(workloadGen)
]

/** The physical analyses alive, counted by V8 after a full collection: one for each placement held. */
const analysesAlive = (): number => queryObjects(PropsUnder, { format: "count" })

/** The prepared writes alive, counted by V8 after a full collection. */
const preparedAlive = (): number => queryObjects(PreparedWrite, { format: "count" })

/**
 * The work a compile does, each call counted: a member's preparation over its plan's front end, a write's compile, its
 * placement, and a front end's compile.
 */
const counted = {
	prepares: { file: "packages/engine/src/write/program/compile.ts", name: "preparedWrite" },
	compiles: { file: "packages/engine/src/write/program/compile.ts", name: "compileAt" },
	placements: { file: "packages/engine/src/write/program/compile.ts", name: "placementOf" },
	frontEnds: { file: "packages/engine/src/write/frontend/compile.ts", name: "compileChangeSet" }
} as const

/** Nothing counted: what callCounts runs a measured effect under, code the restart of its counting leaves cold. */
const cold = {} as const

/**
 * The login's compile as generate compiles it (servableChanges) and the heap around it, read in one synchronous run of the
 * compile, so no other code of the worker runs between two counts and each count's difference from the ones before it
 * is exactly what this compile left alive (both node:v8 queryObjects counts follow a full collection): the physical
 * analyses and the prepared writes alive before the compile; at its one role's first ChangeSet's start, the prepared
 * writes alive (one for each of its members, the ones its forms were read from); at its last ChangeSet's start, where
 * each earlier member has compiled and its prepared write is alive, the analyses alive (none past the compile that read
 * it); and both once the login compiled, its compile held.
 */
const heapOverCompile = (login: ReturnType<typeof changeLoginOf>, members: number) => {
	const analysesBefore = analysesAlive()
	const preparedBefore = preparedAlive()
	let started = 0
	let atFirst = -1
	let atLast = -1
	const phases: Phases = {
		report: (phase, edge) => {
			if (phase.name !== "changeSet" || edge !== "start") {
				return
			}
			started += 1
			if (started === 1) {
				atFirst = preparedAlive()
			}
			if (started === members) {
				atLast = analysesAlive()
			}
		}
	}
	const roles = succeeded(
		servableChanges(login, installationOf(login), phases),
		"the login's compile"
	)
	return {
		analysesBefore,
		preparedBefore,
		atFirst,
		atLast,
		analysesAfter: analysesAlive(),
		preparedAfter: preparedAlive(),
		roles
	}
}

/** A role's members are prepared once and compiled once. */
export const aRolesMembersArePreparedOnceAndCompiledOnce = property.exhaust(finite(loginsGen), {
	needs: {},
	box: "every login of one or two roles, each role's workload one or two of Room's insert, Hold's put and Plain's insert and put",
	situations: ["one program of a role", "several programs of a role"] satisfies ReadonlyArray<
		Reached<Situation>
	>,
	check: (_, c: Case<Situation>) => (drawn) =>
		Effect.gen(function* () {
			const login = changeLoginOf(drawn)
			const installation = installationOf(login)
			const [roles, work] = yield* callCounts(
				Effect.sync(() =>
					succeeded(loginChanges(login, installation, silentPhases), "the login's compile")
				),
				counted
			)
			const members = Arr.reduce(drawn, 0, (n, held) => n + held.length)
			assert.equal(work.prepares, members, "each member prepared once")
			assert.equal(work.compiles, members, "each member compiled once")
			assert.equal(work.placements, members, "each member placed once")
			assert.equal(work.frontEnds, 0, "no front end compiled: each member's its plan's")
			for (const [i, held] of drawn.entries()) {
				c.note(held.length === 1 ? "one program of a role" : "several programs of a role")
				const compiled = roles.get(`writer${i}`)
				assert.ok(compiled !== undefined, `role writer${i} compiled`)
				const entries = Arr.flatMap([...compiled.members.values()], entriesOf)
				assert.equal(entries.length, held.length, "one entry per program")
			}
		}),
	oracle: {
		kind: "specification",
		name: "one preparation, one compile and one placement of each member"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/workload/change.ts",
			original: "\t\t\tconst variants = once(() =>\n",
			replacement: "\t\t\tconst variants = (() =>\n",
			why: "Each read of a member prepares it again: its preparation's phase prepares one prepared write and its compile prepares another, so each member is prepared twice, and the search fails."
		}
	]
})

/** A one-role login's compile holds each member's prepared write from its form's reading to its compile, and no prepared write or placement past it. */
export const aRolesCompileHoldsEachPreparedWriteUntilItsMemberCompilesAndNoPlacementPastTheCompileThatReadIt =
	property.exhaust(finite(oneRoleGen), {
		needs: {},
		box: "every one-role login, its workload one or two of Room's insert, Hold's put and Plain's insert and put",
		situations: [],
		check: () => (drawn) =>
			Effect.gen(function* () {
				const held = drawn[0]
				const login = changeLoginOf(drawn)
				const [heap] = yield* callCounts(
					Effect.sync(() => heapOverCompile(login, held.length)),
					cold
				)
				assert.equal(
					heap.atFirst,
					heap.preparedBefore + held.length,
					"the role's first compile: one prepared write for each of its members, the ones its forms were read from"
				)
				assert.equal(
					heap.atLast,
					heap.analysesBefore,
					"the role's last ChangeSet's start: no placement alive past the compile that read it"
				)
				assert.equal(
					heap.analysesAfter,
					heap.analysesBefore,
					"no placement alive once the login compiled"
				)
				assert.equal(
					heap.preparedAfter,
					heap.preparedBefore,
					"the login's compile held: no prepared write alive, each servable entry holding none"
				)
				assert.equal(heap.roles.size, 1, "the login's one role, held")
			}),
		oracle: {
			kind: "specification",
			name: "a prepared write lives from its form's reading to its compile, a placement within the compile that read it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/change.ts",
				original: "\t\t\tconst variants = once(() =>\n",
				replacement: "\t\t\tconst variants = (() =>\n",
				why: "Each read of a member prepares it again: the prepared write its form was read from is dropped and its compile prepares another, so at the role's first compile its members' prepared writes are not alive, and the search fails."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original:
					"\t\t\treturn compileAt(this, restated, placementOf(restated.ir.dag, this.frontend), locks)\n",
				replacement:
					"\t\t\treturn compileAt(this, restated, (this.held ??= placementOf(restated.ir.dag, this.frontend)), locks)\n",
				why: "A prepared write keeps its placement for its next compile, as the role's compile kept every member's: the placement's physical analysis outlives the compile that read it, so at the role's last ChangeSet's start the analyses alive outnumber those before the login compiled, and the search fails."
			},
			{
				file: "packages/engine/src/program/workload/change.ts",
				original: "\t\tnames: entry.names,\n\t\tcompiled: servableWrite(entry.compiled)\n",
				replacement:
					"\t\tnames: entry.names,\n\t\tprepared: entry.prepared,\n\t\tcompiled: servableWrite(entry.compiled)\n",
				why: "A servable entry keeps its prepared write, as e353fdad's kept one for its lowering: once the login compiled, the role holds a prepared write for each member, every role's front ends alive at once into certification (metis: 1.12 GB), and the search fails."
			}
		]
	})
