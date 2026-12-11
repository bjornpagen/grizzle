/**
 * A VALUES list's column carries what its one row's item there carries, so a read equated to it binds what a read
 * equated to the item would (program/isolation/extract.ts ownColumns, rowBindings): a placeholder's value, or an
 * enclosing row's column, the field of the row that row's read finds (ReadBinding `stored`), so a read equated to the
 * column binds what the item holds; its items see the names around the core alone, never a source before the list in
 * its FROM, since a VALUES list is never LATERAL (namedAfter); and a list of more rows carries nothing, its rows
 * holding different values.
 * Before, a VALUES list in FROM carried nothing, so a read equated to its column bound it own, one per row: the
 * membership check a role's write of a rule's relation renders over a one-row VALUES of the written row
 * (write/entry/render.ts renderMembership) bound the rule's Doc read at id own, not at the Note row's doc, and the
 * member's MyNote put and delete faulted `key` at Doc(id) under unit Docs (lanes ISO-BORROWS and RED-C, census B5).
 * And a whole put, an INSERT ... ON CONFLICT (no) DO UPDATE SET doc = EXCLUDED.doc, updates the row it met to the doc the
 * INSERT proposed, so EXCLUDED.c binds what the proposed c binds (extract.ts assignedBinding): reading it as binding
 * nothing, its update bound no Docs key at the row's doc and faulted law __note_in_doc at Doc (lane VALUES-BINDINGS).
 *
 * The box: `SELECT 1 FROM app.s AS q WHERE EXISTS (SELECT 1 FROM [app.w AS q,] (VALUES (<item>)[, ($2)]) AS v(x),
 * app.r AS r WHERE r.c_id = v.x)`, the item $1 or the enclosing q.c_id, one row or two, W shadowing q before the list
 * or not: 8 cases; and a Notes world of Doc(id, org) and Note(no, doc, author) contained at doc, whose member role puts
 * or deletes the rows of its MyNote rule, Note's rows of the session's author at a Doc of the tenant's org, or whose
 * admin role puts Note whole, compiled as generate compiles it: 3 cases.
 *
 * Oracle: the specification: R binds id to $1, or to S's id, for one row, W shadowing q or not, and to v's x, one per
 * row, for two; each write has no fault, and every Doc read binds id to a placeholder or to the doc of a Note read
 * beside it. The put's insert half reads no Doc: a row its INSERT meets is met only where it equals its request at
 * every field MyNote reads, so its membership is the precheck's over the request (write/stored.ts outsideOf).
 *
 * Features: each item, row count and shadowing; each write.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import {
	type ReadBinding,
	type ReadFact,
	storedFields
} from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { param as queryParam, query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { Expr, FromSource, Select } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	eq,
	exists,
	lit,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

interface Case {
	/** The list's first item: the placeholder $1, or the enclosing S's q.c_id. */
	readonly item: "$1" | "q.c_id"
	/** Whether the list has a second row, ($2). */
	readonly rows: 1 | 2
	/** Whether W, under the alias q, stands before the list in its FROM. */
	readonly shadowed: boolean
}

const caseGen: Gen<Case> = (s) => ({
	item: s.draw(element(["$1", "q.c_id"] as const)),
	rows: s.draw(element([1, 2] as const)),
	shadowed: s.draw(boolean)
})

const ONE = targetAs(lit.int(1, types.integer), "one")

const statementOf = (c: Case): Select => {
	const item: Expr = c.item === "$1" ? param(1, types.integer) : col("q", "c_id")
	const list: FromSource = {
		kind: "values",
		rows: c.rows === 1 ? [[item]] : [[item], [param(2, types.integer)]],
		alias: "v",
		columns: ["x"]
	}
	const inner = operandSelect(
		core(
			[ONE],
			[...(c.shadowed ? [table("app", "w", "q")] : []), list, table("app", "r", "r")],
			[eq(col("r", "c_id"), col("v", "x"))]
		)
	)
	return select(
		proved("keyed", core([ONE], [table("app", "s", "q")], [exists(writtenSublink, () => inner)]))
	)
}

/** What a read binds `field` to, none where it binds it to nothing. */
const boundAt = (read: ReadFact | undefined, field: string): ReadBinding | undefined =>
	Option.getOrUndefined(Arr.findFirst(read?.bound ?? [], (b) => b.field === field))?.by

/** R's id by the specification: the item's for one row, $1's or S's id, and v's x, one per row, for two. */
const expectedOf = (c: Case, s: number): ReadBinding =>
	c.rows === 2
		? { kind: "own", alias: "v", column: "x", rows: "many" }
		: c.item === "$1"
			? { kind: "param", name: "p1" }
			: { kind: "stored", at: { uses: [], read: s, field: "id" } }

export const aValuesListsColumnCarriesWhatItsOneRowsItemCarries = property.exhaust(
	finite(caseGen),
	{
		box: "SELECT 1 FROM app.s AS q WHERE EXISTS (SELECT 1 FROM [app.w AS q,] (VALUES (<$1 | q.c_id>)[, ($2)]) AS v(x), app.r AS r WHERE r.c_id = v.x)",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const label = `VALUES (${c.item})${c.rows === 2 ? ", ($2)" : ""}${c.shadowed ? " after W as q" : ""}`
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const reads = facts.statements[0].reads
				const s = Option.getOrThrow(Arr.findFirstIndex(reads, (r) => r.relation === "S"))
				const r = Option.getOrUndefined(Arr.findFirst(reads, (read) => read.relation === "R"))
				assert.deepEqual(boundAt(r, "id"), expectedOf(c, s), `${label}: R binds id`)
			}),
		oracle: {
			kind: "specification",
			name: "R's id is the one row's item, $1 or S's id, W shadowing q or not, and v's x, one per row, for two rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\tif (source.kind === "values") {\n\t\treturn rowBindings(source.rows, source.columns, scope, statement.slotOf)\n\t}\n',
				replacement: "",
				why: "A VALUES list in FROM carries nothing, as before: R binds id to v's x, one per row, for one row too; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\tif (rest.length > 0) {\n\t\treturn new Map()\n\t}\n\treturn new Map(\n",
				replacement: "\treturn new Map(\n",
				why: "A list of two rows carries its first row's item: R binds id to $1 or S's id where the second row holds $2."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\tsource.kind === "values" ? scope : new Map([...scope, ...named])\n',
				replacement: "\t\t\tnew Map([...scope, ...named])\n",
				why: "A VALUES list sees the sources before it, as a LATERAL source does: q.c_id names W, not the enclosing S, where W stands before the list, and R binds id to W's."
			}
		]
	}
)

/** The member's put or delete through MyNote, or the admin's put of Note whole, an INSERT ... ON CONFLICT DO UPDATE
 * (write/stored.ts storedUpsert), which only a whole write takes. */
type Write = "put" | "delete" | "whole put"

const Clerk = str.regex("^u_[a-z]{1,8}$")
const Session = context.claims("Session", { sub: Clerk })
const Tenant = context.claims("Tenant", { org: int4 })

/**
 * Notes: Doc(id, org) and Note(no, doc, author) contained at doc, each mutable, units Docs over id and Nos over no; an
 * admin role writing both, which deletes a Doc at its id through its ChangeSet `drop` (a role that runs no ChangeSet
 * writes nothing, so Doc would be unwritten and no read of it need a borrow), and a member role writing MyNote, Note's
 * rows of the session's author at a Doc of the tenant's org, putting the row its request names or deleting the row at
 * its no; or the admin putting Note whole (`whole put`).
 */
const loginOf = (write: Write) => {
	const Doc = relation("Doc", { id: int4, org: int4 }, ["id"])
	const Note = relation("Note", { no: natural, doc: int4, author: Clerk }, ["no"])
	const Notes = schema(
		"Notes",
		[Doc, Note],
		[
			contained(on(Note, "doc"), on(Doc, "id")),
			unit("Docs", { id: int4 }, "keyed"),
			unit("Nos", { no: natural }, "keyed"),
			mutable(Doc),
			mutable(Note)
		]
	)
	const myNote = query(Notes).rule((r) => {
		const { no, doc } = v(Note, "n")
		const { sub } = v(Session, "s")
		const { org } = v(Tenant, "t")
		return r
			.match(Note, { no, doc, author: sub })
			.match(Session, { sub })
			.match(Tenant, { org })
			.match(Doc, { id: doc, org })
			.find({ no, doc, author: sub })
	})
	const admin = role(
		Notes,
		"admin",
		{ Doc, Note },
		{ writes: { Doc: "write", Note: "write" }, contexts: [], scope: {} }
	)
	const member = role(
		Notes,
		"member",
		{ Doc, Note, MyNote: myNote },
		{ writes: { MyNote: "write" }, contexts: [Session, Tenant], scope: {} }
	)
	const stated = query(member).rule((r) =>
		r.find({
			no: queryParam("no", natural),
			doc: queryParam("doc", int4),
			author: queryParam("author", Clerk)
		})
	)
	const whole = query(admin).rule((r) =>
		r.find({
			no: queryParam("no", natural),
			doc: queryParam("doc", int4),
			author: queryParam("author", Clerk)
		})
	)
	return login(Notes, "app", [admin, member], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(admin, {
				drop: ChangeSet.empty(admin).deleteWhere({ Doc: { id: queryParam("id", int4) } }),
				...(write === "whole put"
					? { act: ChangeSet.empty(admin).put(admin.relations.Note, whole) }
					: {})
			}),
			...(write === "whole put"
				? []
				: [
						workload(member, {
							act:
								write === "put"
									? ChangeSet.empty(member).put(member.relations.MyNote, stated)
									: ChangeSet.empty(member).deleteWhere({ MyNote: { no: queryParam("no", natural) } })
						})
					])
		]
	})
}

/** Whether a Doc read binds id as the specification says: to a placeholder, or to the doc of a Note read beside it. */
const docBound = (reads: ReadonlyArray<ReadFact>, read: ReadFact): boolean => {
	const by = boundAt(read, "id")
	return (
		by?.kind === "param" ||
		((by?.kind === "stored" || by?.kind === "class") &&
			Arr.every(
				storedFields(by),
				(at) => at.uses.length === 0 && at.field === "doc" && reads[at.read]?.relation === "Note"
			))
	)
}

export const aMembersWriteOfARuleOverAContainedRowBindsTheContainersKeyAtTheRowsField =
	property.exhaust(
		finite((source): Write => source.draw(element(["put", "delete", "whole put"] as const))),
		{
			box: "Notes' member putting or deleting MyNote, Note's rows of the session's author at a Doc of the tenant's org, or the admin putting Note whole, Note contained in Doc at doc, compiled as generate compiles it",
			needs: {},
			situations: [],
			check: () => (write: Write) =>
				Effect.sync(() => {
					const members = Arr.filter(
						compiledMembers(changeLogin(loginOf(write))),
						(m) => m.role === (write === "whole put" ? "admin" : "member")
					)
					assert.deepEqual(
						Arr.flatMap(members, ({ entry }) => entry.compiled.locks.faults),
						[],
						`the member's ${write}: its faults`
					)
					const bodies = Arr.flatMap(members, ({ facts }) =>
						Arr.flatMap(facts, (f) =>
							Arr.flatMap(f.statements, (s) => [s.reads, ...Arr.map(s.ctes, (c) => c.reads)])
						)
					)
					const unbound = Arr.flatMap(bodies, (reads) =>
						Arr.filter(reads, (r) => r.relation === "Doc" && !docBound(reads, r))
					)
					assert.deepEqual(
						Arr.map(unbound, (r) => r.bound),
						[],
						`the member's ${write}: the Doc reads whose id is bound to neither a placeholder nor a Note's doc`
					)
				}),
			oracle: {
				kind: "specification",
				name: "no fault, and every Doc read's id a placeholder or the doc of a Note read beside it"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\tif (source.kind === "values") {\n\t\treturn rowBindings(source.rows, source.columns, scope, statement.slotOf)\n\t}\n',
					replacement: "",
					why: "A VALUES list in FROM carries nothing, as before: the membership check's Doc read binds id own, one per row of the VALUES of the written row, and the member's write faults key at Doc(id) under unit Docs."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\treturn row.kind === "arbitrated" ? row.proposed.get(u.column) : undefined\n',
					replacement: "\t\t\treturn undefined\n",
					why: "EXCLUDED.c binds nothing, as before: the whole put's ON CONFLICT DO UPDATE SET doc = EXCLUDED.doc sets doc unbound, so its update binds no Docs key at the row's doc, and the admin's put faults law __note_in_doc at Doc joined doc=id (a put through MyNote, held to its membership, takes no DO UPDATE: write/stored.ts storedUpsert)."
				},
				{
					file: "packages/engine/src/write/insert/protocol.ts",
					original:
						"\t\t...(differing === verdictClass.met ? [] : compared.filter((f) => !arbitrated.includes(f)))\n",
					replacement: "",
					why: "A met row is its request at its key alone: the put's insert half states MyNote's membership over each row it met, reading Doc at the met row's doc, a column of its INSERT's own rows, which keys no Docs: the member's put faults `key` at Doc under Docs (the red at A1-SCOPE, hidden while no ChangeSet wrote Doc)."
				},
				{
					file: "packages/engine/src/write/insert/protocol.ts",
					original: "\t\t\t\twhen: [classIs(verdictClass.met), outside],\n",
					replacement: "\t\t\t\twhen: [outside],\n",
					why: "The outside arm judges every verdict row, a change's among them, which differs from its request at the payload: it reads Doc at the changed row's doc, keyed by no Docs, and the member's put faults `key` at Doc."
				}
			]
		}
	)
