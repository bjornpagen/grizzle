import { owning } from "#test/support/policy.ts"
import { judgeSchemaX } from "#test/pg/laws/rule-whole.fixtures.ts"
const owned: any = owning(judgeSchemaX("whole", "1 key", "sealed", ["F"]))
console.log("units", [...owned.units.entries()].map(([k, v]: any) => [k, JSON.stringify(v).slice(0, 300)]))
console.log("unitOf", [...owned.unitOf.entries()].map(([k, v]: any) => [k, JSON.stringify(v).slice(0, 300)]))
for (const [n, r] of Object.entries(owned.relations) as any) console.log(n, r.kind, r.desc?.kind, JSON.stringify(r.holding ?? r.storage ?? r.stored ?? "").slice(0,200))
