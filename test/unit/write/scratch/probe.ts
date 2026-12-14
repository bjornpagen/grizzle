import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, fin, login, on, ordered, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLoginOrRefused } from "#test/support/change-login.ts"

const Name = str.and(str.bytes(64), str.regex("^[a-z_0-9]+$"))
const Session = context.claims("Session", { sub: Name })
const Task = relation("Task", { p: int4, t: int4, items: drawn(natural) }, ["p", "t"])
const TaskItem = relation("TaskItem", { p: int4, t: int4, at: drawn(natural), path: Name }, ["p", "t", "at"])
const Editor = relation("Editor", { sub: Name }, ["sub"])
const base = schema("probe", [Task, TaskItem, Editor], [ordered(on(TaskItem, "p", "t", "at"), fin(Task, "items"))])
const myTasks = query(base).rule((r) => {
	const { p, t, items } = v(Task, "mine")
	const { sub } = v(Editor, "ed")
	return r.match(Session, { sub }).match(Editor, { sub }).match(Task, { p, t, items }).find({ p, t })
})
const myItems = query(base).rule((r) => {
	const { p, t, at, path } = v(TaskItem, "mine")
	const { sub } = v(Editor, "ed")
	return r.match(Session, { sub }).match(Editor, { sub }).match(TaskItem, { p, t, at, path }).find({ p, t, at, path })
})
const mode = process.argv[2] ?? "entries"
const writes: Record<string, "insert"> = mode === "entries" ? { MyTask: "insert", MyTaskItem: "insert" } : mode === "owner" ? { MyTask: "insert", TaskItem: "insert" } : { Task: "insert", MyTaskItem: "insert" }
try {
	const r = role(base, "compiler", { Task, TaskItem, Editor, MyTask: myTasks, MyTaskItem: myItems }, { writes, contexts: [Session], scope: {} })
	const rel: any = mode === "member" ? r.relations.Task : r.relations.MyTask
	const l = login(base, "app", [r], { connections: 10, sla: { millis: 600_000 }, workload: [workload(r, { found: (ChangeSet.empty(r) as any).insert(rel, []) })] })
	const out = changeLoginOrRefused(l)
	console.log(mode, out.ok ? "OK" : JSON.stringify((out as any).error?.error ?? (out as any).error?.cause ?? Object.keys((out as any).error.workload ?? {}), (_k, v) => typeof v === "bigint" ? String(v) : v).slice(0, 2500))
} catch (e) { console.log(mode, "THROWN", String((e as any)?.message ?? e).slice(0, 1500)) }
import { compiledMembers } from "#test/support/change-login.ts"
if (process.argv[3] === "sql") {
	const r = role(base, "compiler", { Task, TaskItem, Editor, MyTask: myTasks, MyTaskItem: myItems }, { writes, contexts: [Session], scope: {} })
	const l = login(base, "app", [r], { connections: 10, sla: { millis: 600_000 }, workload: [workload(r, { found: (ChangeSet.empty(r) as any).insert(r.relations.MyTask, []) })] })
	const out = changeLoginOrRefused(l)
	if (out.ok) for (const m of compiledMembers(out.value)) for (const s of m.entry.compiled.artifact.statements) console.log(JSON.stringify(s).slice(0, 3000))
}
