// Probe (not committed): which cross-installation paths v1 refuses today.
import { Effect, Result } from "effect"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v, param } from "#compiler/public/query.ts"
import { Fn } from "#compiler/public/compute.ts"
import { contained, derived, login, on, relation, rows, fn, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

const AItem = relation("AItem", { id: int4 }, ["id"])
const Shared = relation("Shared", { id: int4 }, ["id"])
const SharedB = relation("Shared", { id: int4, x: int4 }, ["id"])
const A = schema("Alpha", [AItem, Shared], [])
const BRow = relation("BRow", { id: int4 }, ["id"])
const aQuery = query(A).rule((r) => {
	const { id } = v(AItem, "i")
	return r.match(AItem, { id }).find({ id })
})

const gen = (name: string, f: () => { schemas: Array<unknown>; logins: Array<unknown> }) =>
	Effect.gen(function* () {
		const made = yield* Effect.try({ try: () => f(), catch: (e) => e })
		const config = yield* Effect.flatMap(
			resolveConfig(
				defineConfig({
					installations: () => Promise.resolve(made as never),
					migrations: "migrations",
					rolePrefixBytes: 0,
					planAdvice: "pinned",
					connection: Effect.succeed(offlineOwner)
				}),
				file
			),
			loadedConfig
		)
		for (const configured of config.schemas) {
			const compiled = yield* Effect.fromResult(compileSchema(configured))
			yield* draftSchema(
				compiled,
				emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
				[],
				noDeclarations,
				silentPhases
			)
		}
	}).pipe(
		Effect.result,
		Effect.map((r) =>
			console.log(
				name.padEnd(44),
				Result.isSuccess(r) ? "ACCEPTED" : `refused: ${String((r.failure as any)?.reason?._tag ?? "") + " " + String((r.failure as Error).message ?? r.failure).slice(0, 300).replaceAll("\n", " ")}`
			)
		)
	)

const cases: Array<[string, () => { schemas: Array<unknown>; logins: Array<unknown> }]> = [
	["extend bases over two roots", () => {
		const B = schema("Beta", [BRow], [])
		return { schemas: [schema.extend([A, B], "Both", [], [])], logins: [] }
	}],
	["derived over other installation's query", () => {
		const D = derived("DA", aQuery)
		return { schemas: [A, schema("Beta", [BRow, D], [])], logins: [] }
	}],
	["containment into other's relation", () => ({
		schemas: [A, schema("Beta", [BRow], [contained(on(BRow, "id"), on(AItem, "id"))])],
		logins: []
	})],
	["B lists A's relation object (own table)", () => ({ schemas: [A, schema("Beta", [BRow, AItem], [])], logins: [] })],
	["role of B holding A's relation", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", { AItem } as never, { writes: {}, contexts: [], scope: {} } as never)
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [] } as never)] }
	}],
	["workload of B serving A's query", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: {}, contexts: [], scope: {} })
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r as never, { q: aQuery } as never)] } as never)] }
	}],
	["B query matching A's query", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: {}, contexts: [], scope: {} })
		const q = query(B).rule((rr) => { const { id } = v(BRow, "b"); return (rr as any).match(aQuery, { id }).find({ id }) })
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { q } as never)] } as never)] }
	}],
	["B query matching A's relation (other name)", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: {}, contexts: [], scope: {} })
		const q = query(B).rule((rr) => { const { id } = v(AItem as any, "b") as any; return (rr as any).match(AItem, { id }).find({ id }) })
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { q } as never)] } as never)] }
	}],
	["B query matching A's Shared, B has Shared", () => {
		const B = schema("Beta", [BRow, SharedB], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: {}, contexts: [], scope: {} })
		const q = query(B).rule((rr) => { const { id } = v(Shared as any, "b") as any; return (rr as any).match(Shared, { id }).find({ id }) })
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { q } as never)] } as never)] }
	}],
	["B changeset inserting from A's query", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: { BRow: "insert" }, contexts: [], scope: {} } as never)
		const cs = (ChangeSet.empty(r) as any).insertAll(BRow, aQuery)
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { cs } as never)] } as never)] }
	}],
	["login over A listed in B-only config", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(A, "r", wholeEntriesOf(A), { writes: {}, contexts: [], scope: {} })
		return { schemas: [B], logins: [login(A, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [] } as never)] }
	}],

	["relation param of B bound to A's query", () => {
		const B = schema("Beta", [BRow], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: {}, contexts: [], scope: {} })
		const pq = query(B).rule((rr: any) => { const rel = rr.relation("ids", { id: int4 }); const { id } = v(rel, "x") as any; return rr.match(rel, { id }).match(BRow, { id }).find({ id }) })
		const bound = (pq as any).bind({ ids: aQuery })
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { q: bound } as never)] } as never)] }
	}],
	["extend B with derived over A's query", () => {
		const B = schema("Beta", [BRow], [])
		const B2 = schema.extend([B], "Beta2", [derived("DA", aQuery)] as never, [])
		return { schemas: [A, B2], logins: [] }
	}],
	["ChangeSet.union of A and B changesets", () => {
		const B = schema("Beta", [BRow], [])
		const u = (ChangeSet as any).union(ChangeSet.empty(A).insert(AItem as never, [] as never), ChangeSet.empty(B).insert(BRow as never, [] as never))
		void u
		return { schemas: [A, B], logins: [] }
	}],
	["ChangeSet.over(B, A changeset)", () => {
		const B = schema("Beta", [BRow], [])
		const u = (ChangeSet as any).over(B, ChangeSet.empty(A).insert(AItem as never, [] as never))
		void u
		return { schemas: [A, B], logins: [] }
	}],
	["login over B with role over A", () => {
		const B = schema("Beta", [BRow], [])
		const ra = role(A, "r", wholeEntriesOf(A), { writes: {}, contexts: [], scope: {} })
		return { schemas: [A, B], logins: [login(B, "app", [ra] as never, { connections: 1, sla: { millis: 1000 }, workload: [] } as never)] }
	}],
	["containment B into A's same-name Shared", () => ({
		schemas: [A, schema("Beta", [BRow, SharedB], [contained(on(BRow, "id"), on(Shared, "id"))])],
		logins: []
	})],
	["B whole role names A's Shared object", () => {
		const B = schema("Beta", [BRow, SharedB], [])
		const r = role(B, "r", { Shared } as never, { writes: {}, contexts: [], scope: {} } as never)
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [] } as never)] }
	}],
	["B insert of A's same-name Shared", () => {
		const B = schema("Beta", [BRow, SharedB], [])
		const r = role(B, "r", wholeEntriesOf(B), { writes: { Shared: "insert" }, contexts: [], scope: {} } as never)
		const cs = (ChangeSet.empty(r) as any).insert(Shared, [])
		return { schemas: [A, B], logins: [login(B, "app", [r], { connections: 1, sla: { millis: 1000 }, workload: [workload(r, { cs } as never)] } as never)] }
	}],
	["fn body naming other schema", () => {
		const H = rows({ id: int4 })
		const f = fn("peek", { calls: [], args: {}, returns: H, volatility: "stable", nullInput: "called", language: "sql", body: fn.body`SELECT id FROM alpha.a_item` } as never)
		return { schemas: [A, schema("Beta", [BRow, f], [])], logins: [] }
	}]
]
for (const [n, f] of cases) {
	await Effect.runPromise(Effect.provide(gen(n, f), NodeServices.layer) as never)
}
void param; void Fn
