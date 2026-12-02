import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { type CheckedSchema, checkedRoleOver, closedTableOf } from "#compiler/analysis/schema.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { ChangeSetDesc } from "#compiler/ir/desc.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { closedIndexOf } from "#compiler/runtime/write/fill.ts"
import { ownRole } from "#compiler/schema/own.ts"
import {
	compileChangeSet,
	type FrontendOptions,
	type WriteFrontend
} from "#compiler/write/frontend/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { frontendOptions } from "#test/support/compile.ts"
import { Plans, plansWorlds, Work } from "#test/support/fixtures/api/work.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, switchToManual } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * What closed-index.test.ts reads, run in an isolate of its own (`@bjornpagen/testing/isolate`), which holds the front
 * end's compile, Work and Plans and the case's front ends alone, so its count scans that heap and nothing its worker ran
 * before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the front end's compile, the box's schemas and effect.
 *
 * @limitKind measured
 * @owner test/unit/write/closed-index.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   45.8 MB heap, a count over it 594 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const closedIndex = isolate(import.meta.url, isolateBudgetMillis)

/** A case's base schema. */
export type Shape = "Work" | "Plans"

/** The TupleMaps alive, counted by V8 after a full collection. */
const tupleMapsAlive = (): number => census({ tupleMap: TupleMap }).tupleMap

/** The roles a case reads over its base: Plans' reader, none of Work's. */
const rolesOver = (shape: Shape, base: CheckedSchema): ReadonlyArray<CheckedSchema> => {
	if (shape === "Work") {
		return []
	}
	const input = succeeded(parseSchemaInput(plansWorlds(Plans).reader), "the reader parses")
	if (input.kind !== "role") {
		throw new Error("the reader is a role")
	}
	const role = succeeded(ownRole(input.desc), "the reader owns")
	return [succeeded(checkedRoleOver(role, base), "the reader checks over the base")]
}

/** A write over Work compiled `count` times over one checked schema, its front ends held. */
const frontendsOver =
	(checked: CheckedSchema, options: FrontendOptions, desc: ChangeSetDesc) =>
	(count: number): ReadonlyArray<WriteFrontend> =>
		Array.from({ length: count }, () =>
			succeeded(compileChangeSet(checked, desc, options), "the write's front end")
		)

/** A case: its base schema and how many front ends it holds beside the first. */
interface Asked {
	readonly shape: Shape
	readonly frontends: 1 | 8
}

/**
 * What a case showed: its base's closed relations, the roles it read over the base, each closed relation whose index a
 * read through the base's table or a role's was another value than the first read's, the TupleMaps alive with every
 * front end held beyond those alive with the first alone, and the front ends held while counted.
 */
interface Indexed {
	readonly closed: number
	readonly roles: number
	readonly indexedAgain: ReadonlyArray<string>
	readonly extra: number
	readonly held: number
}

/**
 * Each closed relation's index read through the base's table and each role's, against the first read's; and the
 * TupleMaps alive with the case's front ends held beside the first, against those alive with the first alone. Its case
 * and answer are the test's own data, through the trusted door both ways.
 */
export const indexedOnce = closedIndex.entry(
	{ value: trusted<Asked>, answer: trusted<Indexed> },
	({ shape, frontends }) => {
		const base = checking(shape === "Work" ? Work : Plans)
		const roles = rolesOver(shape, base)
		const first = closedIndexOf(closedTableOf(base))
		const indexedAgain: Array<string> = []
		for (const schema of [base, ...roles]) {
			const again = closedIndexOf(closedTableOf(schema))
			for (const [name, index] of first) {
				if (again.get(name) !== index) {
					indexedAgain.push(name)
				}
			}
		}
		const compiled = frontendsOver(checking(Work), frontendOptions(Work), descOf(switchToManual()))
		const one = compiled(1)
		const alone = tupleMapsAlive()
		const held = compiled(frontends)
		const extra = tupleMapsAlive() - alone
		return {
			closed: first.size,
			roles: roles.length,
			indexedAgain,
			extra,
			held: one.length + held.length
		}
	}
)
