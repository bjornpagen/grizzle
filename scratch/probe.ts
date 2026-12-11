import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { owning } from "#test/support/policy.ts"
import { judgeSchemaX } from "#test/pg/laws/rule-whole.fixtures.ts"
import * as Result from "@bjornpagen/grizzle-text/base/result"

for (const placement of ["sealed", "immutable", "probed"] as const) {
	for (const extra of [[], ["F"], ["R"], ["L"]]) {
		for (const shape of ["1 key", "3 reversed"] as const) {
		const judge = placement === "probed" ? "probed" : "whole"
		let line = `${placement} ${shape} [${extra.join("")}]: `
		try {
			const owned = owning(judgeSchemaX(judge, shape, placement, extra))
			const r = compileInstallation(owned, installOptions(owned, "pinned"))
			if (Result.isErr(r)) { line += "REFUSED " + JSON.stringify(r).slice(0, 600) } else {
				const inst = (r as any).value
				line += inst.laws.rules.map((x: any) => `${x.law.detail.kind === "rule" ? (x.law.detail.rule.kind) : x.law.detail.kind}:${x.rule.kind}`).join(", ")
				line += " | tables: " + inst.keyedTables.map((t: any) => t.name?.name ?? t.table?.name ?? JSON.stringify(t).slice(0,60)).join(",")
			}
		} catch (e) { line += "THREW " + String(e).slice(0, 600) }
		console.log(line)
		}
	}
}
