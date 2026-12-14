import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { Record as Rec } from "effect"
import { silentPhases } from "#compiler/core/phase.ts"
import { trusted } from "#compiler/core/trusted.ts"
import {
	noneKept,
	servableChanges,
	type ServableRole,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import { PreparedWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	changeLoginOf,
	installationOf,
	type Program
} from "#test/unit/program/prepared-once.fixtures.ts"

/**
 * What servable-roles.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the login's compile (program/workload/change.ts and what it reads, through prepared-once.fixtures.ts) and the
 * case's roles alone, so its counts scan that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the compiler's change compile and effect.
 *
 * @limitKind measured
 * @owner test/unit/program/servable-roles.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   44.9 MB heap, a count over it 568 ms of CPU at load average ~50; a worker thread importing grizzle's whole
 *   closed-index test module spent 3.6 s of CPU at load average ~400 (lane T-HEAPISO)
 * @observed 2026-12-02 05:40 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared, Node 26.13.1
 * @workload one thread started and this module imported in it
 * @result this module's closure is a part of the 3.6 s a whole test module took
 * @decision 10 s: past it the open is a runaway, at any load the machine has shown
 * @revalidate a change to what this module imports, a Node upgrade, another machine
 */
const isolateBudgetMillis = 10_000

/** The isolate. */
export const servableRolesIsolate = isolate(import.meta.url, isolateBudgetMillis)

/** An object's own fields, by name in code point order. */
const fieldsOf = (o: object): ReadonlyArray<string> => Rec.keys(o)

/** The prepared writes alive, counted by V8 after a full collection. */
const preparedAlive = (): number => census({ preparedWrite: PreparedWrite }).preparedWrite

/** The fields of one servable entry, of its compiled write and of its compiled write's front end. */
interface EntryFields {
	readonly entry: ReadonlyArray<string>
	readonly compiled: ReadonlyArray<string>
	readonly frontend: ReadonlyArray<string>
}

/**
 * What a login's servable roles showed: each role's program count, each entry's fields, how many roles were held at the
 * first count, and the prepared writes alive with them held and once released.
 */
interface Held {
	readonly programs: ReadonlyArray<number>
	readonly entries: ReadonlyArray<EntryFields>
	readonly roles: number
	readonly withRoles: number
	readonly released: number
}

/**
 * The servable roles of `drawn`'s login, compiled as generate compiles them (servableChanges), each whole role and the
 * login itself unreachable once this returns, by its program count.
 */
const servableRoles = (
	drawn: NonEmptyReadonlyArray<ReadonlyArray<Program>>
): ReadonlyArray<ServableRole> => {
	const login = changeLoginOf(drawn)
	return [
		...succeeded(
			servableChanges(login, installationOf(login), silentPhases, noneKept),
			"the login's compile"
		).values()
	]
}

/**
 * A login's servable roles, read in the frame that holds them: their programs and entries' fields, and the prepared
 * writes alive there; then, the frame returned and the roles released, the prepared writes alive again. Two counts of one
 * synchronous job, so what the isolate holds beside the roles is in both and cancels. Its login and answer are the
 * test's own data, through the trusted door both ways.
 */
export const heldRoles = servableRolesIsolate.entry(
	{ value: trusted<NonEmptyReadonlyArray<ReadonlyArray<Program>>>, answer: trusted<Held> },
	(drawn) => {
		const held = (): Omit<Held, "released"> => {
			const roles = servableRoles(drawn)
			const programs: Array<number> = []
			const entries: Array<EntryFields> = []
			for (const role of roles) {
				programs.push(role.members.size)
				for (const variants of role.members.values()) {
					for (const entry of variantsEntries(variants)) {
						entries.push({
							entry: fieldsOf(entry),
							compiled: fieldsOf(entry.compiled),
							frontend: fieldsOf(entry.compiled.frontend)
						})
					}
				}
			}
			const alive = preparedAlive()
			return { programs, entries, roles: roles.length, withRoles: alive }
		}
		const withRoles = held()
		return { ...withRoles, released: preparedAlive() }
	}
)
