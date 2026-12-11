import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { owning } from "#test/support/policy.ts"
import { judgeSchemaX } from "#test/pg/laws/rule-whole.fixtures.ts"
const owned: any = owning(judgeSchemaX("whole", "1 key", "sealed", ["F", "R", "L"]))
const inst: any = (compileInstallation(owned, installOptions(owned, "pinned")) as any).value
for (const l of inst.laws.theory.laws) console.log("LAW", l.id, l.detail.kind, l.detail.kind === "rule" ? l.detail.rule.kind + " " + (l.detail.rule.law?.kind ?? "") : (l.detail.relation ?? l.detail.from?.relation ?? ""))
for (const r of inst.laws.rules) console.log("RULE", r.law.id, r.rule.kind, r.rule.kind === "whole" ? r.rule.reads.map((x: any) => x.relation).join(",") : "")
console.log("CTL", JSON.stringify(inst.constraintToLaw, (k, v) => typeof v === "bigint" ? String(v) : v).slice(0, 3000))
console.log("recheck", JSON.stringify(inst.recheck, (k, v) => typeof v === "bigint" ? String(v) : v).slice(0, 300))
