import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { owning } from "#test/support/policy.ts"
import { judgeSchemaX } from "#test/pg/laws/rule-whole.fixtures.ts"
for (const [j, p] of [["probed", "probed"], ["whole", "immutable"]] as const) {
const owned: any = owning(judgeSchemaX(j, "2 reversed", p, ["F", "L"]))
const inst: any = (compileInstallation(owned, installOptions(owned, "pinned")) as any).value
console.log(p, "upkeeps", inst.laws.theory.upkeeps.map((u: any) => u.relation))
for (const r of inst.laws.rules) console.log(" RULE", r.law.id, r.rule.kind)
console.log(" tables", Object.keys(inst.constraintToLaw.tables))
}
