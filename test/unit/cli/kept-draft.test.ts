/**
 * What check keeps of a schema's plan as the plan ends holds neither the plan, nor its advised files, nor what its
 * rendering reads, nor the installation (cli/check.ts checkedPlan, CheckedPlan): the plan, every step's statement as its
 * tree, the files' drafts, the previous installation the folder would be rendered against and the installation it is
 * planned against are the plan's own, which nothing check does after the plan reads (the literal packs are held to the
 * installation as the plan ends), so its served files compile without them, where check kept the installation and a
 * rendered draft through them (edullm's qti App at hub 5374a0575: the plan alone 217 MB of the 2.2 GB live as the served
 * phase starts).
 *
 * Property, per case: a drawn schema's first migration planned from nothing (whole-tables.fixtures.ts), the objects
 * reachable from what check keeps of it (each object's own properties, a list's elements, a map's keys and values, a
 * set's members) include its snapshot and neither its plan, nor its files, nor its rendering's input, nor its
 * installation. Oracle: specification, what check reads of a plan. Kills: check keeps the planned draft whole beside its
 * fields; check keeps the installation.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { checkedPlan } from "#cli/check.ts"
import { noDeclarations } from "#compiler/deploy/diff/plan.ts"
import { planMigration } from "#compiler/deploy/render/generate.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { succeeded } from "#test/support/assert.ts"
import { installationOf, wholeCaseGen } from "#test/support/unit/deploy/whole-tables.fixtures.ts"

/** Every object reachable from `root`: its own properties' values, a list's elements, a map's entries, a set's members. */
const reachable = (root: unknown): ReadonlySet<object> => {
	const seen = new Set<object>()
	const pending: Array<unknown> = [root]
	while (pending.length > 0) {
		const next = pending.pop()
		if (
			(typeof next !== "object" && typeof next !== "function") ||
			next === null ||
			seen.has(next)
		) {
			continue
		}
		seen.add(next)
		if (next instanceof Map) {
			for (const [key, value] of next) {
				pending.push(key, value)
			}
		} else if (next instanceof Set) {
			for (const member of next) {
				pending.push(member)
			}
		}
		for (const key of Reflect.ownKeys(next)) {
			const descriptor = Reflect.getOwnPropertyDescriptor(next, key)
			if (descriptor !== undefined && "value" in descriptor) {
				pending.push(descriptor.value)
			}
		}
	}
	return seen
}

/** What check keeps of a schema's plan holds its snapshot, and neither its plan, its files, its rendering's input nor its installation. */
export const whatCheckKeepsOfASchemasPlanHoldsItsSnapshotAndNeitherItsPlanItsFilesItsRenderingsInputNorItsInstallation =
	property.explore(wholeCaseGen, {
		needs: {},
		situations: [],
		check: () => (spec) =>
			Effect.sync(() => {
				const installation = installationOf(spec)
				const planned = succeeded(
					planMigration({
						previous: emptySnapshot({ schemaName: "Whole", schema: "whole" }),
						installation,
						declared: noDeclarations,
						abandoned: []
					})
				)
				if (planned.change === "none") {
					return assert.fail("a first migration from nothing changes the schema")
				}
				const owner = {
					declared: "Whole",
					root: "Whole",
					ident: "whole",
					directory: "migrations/whole"
				}
				const kept = checkedPlan(owner, [])({ planned, installation, served: { kind: "noLogin" } })
				const reached = reachable(kept)
				assert.ok(reached.has(planned.snapshot), "the kept plan holds its snapshot")
				assert.ok(!reached.has(planned.plan), "the kept plan holds no plan")
				assert.ok(!reached.has(planned.plan.steps), "the kept plan holds none of the plan's steps")
				assert.ok(!reached.has(planned.files), "the kept plan holds no advised files")
				assert.ok(!reached.has(planned.rendering), "the kept plan holds no rendering input")
				assert.ok(!reached.has(installation), "the kept plan holds no installation")
			}),
		oracle: {
			kind: "specification",
			name: "what check reads of a schema's plan past the plan's end"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/check.ts",
				original: "\t(plan: SchemaPlan): CheckedPlan => ({\n\t\tchange: plan.planned.change,",
				replacement:
					"\t(plan: SchemaPlan): CheckedPlan => ({\n\t\t...plan.planned,\n\t\tchange: plan.planned.change,",
				why: "check keeps the planned draft whole beside the fields it reads, so its plan, its files and the previous installation live through the served files' compile."
			},
			{
				file: "packages/grizzle/src/cli/check.ts",
				original: "\t(plan: SchemaPlan): CheckedPlan => ({\n\t\tchange: plan.planned.change,",
				replacement:
					"\t(plan: SchemaPlan): CheckedPlan => ({\n\t\t...{ installation: plan.installation },\n\t\tchange: plan.planned.change,",
				why: "check keeps the installation beside what it reads of the plan through the served files' compile, as it kept it beside its draft."
			}
		]
	})
