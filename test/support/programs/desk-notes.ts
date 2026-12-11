/**
 * A login whose ChangeSet writes into a query entry over a claimed context, so it compiles a variant for a Db whose
 * claims hold a fact of the context and one for a Db whose claims hold none (program/workload/change.ts Variants): what
 * test/pg/plan-bounds/realized-variant.test.ts measures and test/unit/adapter/realized-variant.test.ts counts.
 *
 * Memo(id, author, body) is written by the role `app` through its writable query entry Filed, the memos whose author is
 * the desk the token's `desk` claim names (the Desk context, no row without the claim), by id and body alone, so an
 * insert of one fills its author from Desk; Plain(id) is inserted whole. The ChangeSet `file` inserts facts of Filed
 * and of Plain.
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"

const Memo = relation("Memo", { id: int4, author: int4, body: int4 }, ["id"])
const Plain = relation("Plain", { id: int4 }, ["id"])

/** The desk the token's `desk` claim names: no row without the claim. */
const Desk = context.claim("Desk", "desk", { sub: int4 })

/** The desk notes over a schema of the declared name `name`. */
export const notesAt = (name: string) => {
	const base = schema(name, [Memo, Plain], [])
	const filed = query(base).rule((r) => {
		const { id, author, body } = v(Memo, "memo")
		return r.match(Memo, { id, author, body }).match(Desk, { sub: author }).find({ id, body })
	})
	const app = role(
		base,
		"app",
		{ Filed: filed, Plain },
		{ writes: { Filed: "insert", Plain: "insert" }, contexts: [Desk], scope: {} }
	)
	const programs = {
		file: ChangeSet.empty(app).insert(app.relations.Filed, []).insert(app.relations.Plain, [])
	}
	return {
		schema: base,
		login: login(base, "desk", [app], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(app, programs)]
		}),
		programs
	}
}
