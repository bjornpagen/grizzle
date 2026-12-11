/**
 * A read outside every unit at a group of a relation's rows, whose lock every served write of them borrows, is held
 * where every role that writes the relation writes it through a ChangeSet, a precheck's read as any other read its
 * member decides by; where roles write it by direct SQL, which borrows no lock, the read faults as theirs
 * (core/certificate.ts BorrowFault `direct`, analysis/isolation/borrows.ts memberBorrows), naming them in code point
 * order as the installation's writes record them (program/isolation/borrows.ts installationWrites, WrittenBy
 * `direct`), whatever order its logins and their roles come in, and its refusal (core/errors.ts BorrowRefused) names
 * those roles and the fix, to write the relation in them through a ChangeSet. A read of no group is no such fault,
 * whoever writes the relation: no ChangeSet's write would hold it either.
 *
 * The box: Seen's Visit(no, seq), keyed by no, insert-only and outside every unit, and Note(doc, no, seen), keyed by
 * (doc, no) under the unit Docs at its doc, mutable. Role `member` writes Notes through its query Visited, the Notes
 * whose seen a Visit holds, at Visit's key `no` or at `seq`, no key of it, by two members: `act` puts a Note, and `drop`
 * deletes the Note at a doc and a no. Visit is inserted by role `admin` through a ChangeSet (`record`), by `admin` with
 * no program, by `zed` and `admin` with none, declared in that order, or by `admin` through `record` and by `zed` with
 * none: 4 × 2 = 8 cases. Where `zed` and `admin` write it directly, the installation's writes are also taken over two
 * logins, `one` holding `zed` and then `two` holding `admin`.
 *
 * Oracle: the specification. Each member's reads of Visit that decide a write (visitReads), each by its statement and
 * mode:
 *
 * - `act`'s precheck (statement 1) reads the Visit its proposed row has seen, positive, deciding the call as the writes
 *   after it do. Read at Visit's key it binds a whole key of an insert-only fact and needs no lock. Its one write,
 *   INSERT ... ON CONFLICT DO UPDATE (write/put/choose.ts), reads Visit only through the role's row policy over the
 *   row it proposes (WITH CHECK) and over the stored row it meets (PostgreSQL 19 nodeModifyTable.c
 *   ExecOnConflictUpdate, WCO_RLS_CONFLICT_CHECK), each refusing a row and keeping none from the statement, at the
 *   snapshot that writes it (program/isolation/extract.ts memberFacts): no fact, no borrow, no fault.
 * - `drop`'s DELETE (statement 0) finds the Note through the role's view of Visited and through the row policy's USING
 *   over the stored row, each reading the Visit the stored Note has seen, positive, and the view's key counting it:
 *   reads of Visit's group, which each ChangeSet's insert of Visit borrows exclusively at its no. The delete borrows
 *   it shared at each no it reads and is held where ChangeSets alone write Visit; otherwise each read faults as the
 *   direct writers' (admin; admin and zed; zed), its refusal reading "... that role admin writes by direct SQL, which
 *   borrows no lock, ...: write Visit in role admin through a ChangeSet, whose writes borrow the group's lock".
 *
 * Read at seq, no read binds a key: `act`'s precheck faults as a group by seq no lock serves, and `drop`'s reads as
 * rows of no one group and a count of rows no lock holds absent, whoever writes Visit. Over the two logins, Visit is
 * written directly by admin and zed, in that order.
 */

import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { BorrowFault, ReadMode } from "#compiler/core/certificate.ts"
import { installationWrites } from "#compiler/program/isolation/borrows.ts"
import { borrowRefused } from "#compiler/program/isolation/certification.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

interface Case {
	readonly writers: "changeset" | "direct" | "two direct" | "changeset and direct"
	readonly read: "at no" | "at seq"
}

type Feature =
	| "Visit written through a ChangeSet"
	| "Visit written by one direct role"
	| "Visit written by two direct roles, declared out of order"
	| "Visit written by two direct roles of two logins, out of order"
	| "Visit written through a ChangeSet and by a direct role"
	| "Visit read at its key"
	| "Visit read at no key"

const caseGen: Gen<Case> = (s) => ({
	writers: s.draw(element(["changeset", "direct", "two direct", "changeset and direct"] as const)),
	read: s.draw(element(["at no", "at seq"] as const))
})

const Visit = relation("Visit", { no: int4, seq: int4 }, ["no"])
const Note = relation("Note", { doc: int4, no: int4, seen: int4 }, ["doc", "no"])

/** The schema and roles of a case: `member`'s put and delete of the Notes a Visit has seen, and Visit's writers. */
const worldOf = (c: Case) => {
	const Seen = schema("Seen", [Visit, Note], [unit("Docs", { doc: int4 }, "keyed"), mutable(Note)])
	const visited = query(Seen).rule((r) => {
		const { doc, no, seen } = v(Note, "note")
		return r
			.match(Note, { doc, no, seen })
			.match(Visit, c.read === "at no" ? { no: seen } : { seq: seen })
			.find({ doc, no, seen })
	})
	const member = role(
		Seen,
		"member",
		{ Note, Visited: visited },
		{ writes: { Visited: "write" }, contexts: [], scope: {} }
	)
	const note = query(member).rule((r) =>
		r.find({ doc: param("doc", int4), no: param("no", int4), seen: param("seen", int4) })
	)
	const admin = role(
		Seen,
		"admin",
		{ Visit },
		{ writes: { Visit: "insert" }, contexts: [], scope: {} }
	)
	const zed = role(Seen, "zed", { Visit }, { writes: { Visit: "insert" }, contexts: [], scope: {} })
	const put = workload(member, {
		act: ChangeSet.empty(member).put(member.relations.Visited, note),
		drop: ChangeSet.empty(member).deleteWhere({
			Visited: { doc: param("doc", int4), no: param("no", int4) }
		})
	})
	const record = workload(admin, {
		record: ChangeSet.empty(admin).insert(
			admin.relations.Visit,
			query(admin).rule((r) => r.find({ no: param("no", int4), seq: param("seq", int4) }))
		)
	})
	return { Seen, member, admin, zed, put, record }
}

/** The login of a case: `member`'s put and delete beside Visit's writers as drawn. */
const loginOf = (c: Case) => {
	const { Seen, member, admin, zed, put, record } = worldOf(c)
	switch (c.writers) {
		case "changeset":
			return login(Seen, "seen", [admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [put, record]
			})
		case "direct":
			return login(Seen, "seen", [admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [put]
			})
		case "two direct":
			return login(Seen, "seen", [zed, admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [put]
			})
		case "changeset and direct":
			return login(Seen, "seen", [zed, admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [put, record]
			})
	}
}

/** The roles of a case that write Visit by direct SQL, in code point order, and how its refusal names them. */
const directWriters = (
	c: Case
): { readonly roles: ReadonlyArray<string>; readonly named: string; readonly write: string } => {
	switch (c.writers) {
		case "changeset":
			return { roles: [], named: "", write: "" }
		case "direct":
			return { roles: ["admin"], named: "role admin", write: "writes" }
		case "two direct":
			return { roles: ["admin", "zed"], named: "roles admin, zed", write: "write" }
		case "changeset and direct":
			return { roles: ["zed"], named: "role zed", write: "writes" }
	}
}

/**
 * Each member's reads of Visit that decide its writes, by the member, its statement and mode (the module's doc): `act`'s
 * precheck's (1), the Visit the proposed row has seen, positive; `drop`'s DELETE's (0), the Visit the stored Note has
 * seen, positive, and the view's key's count of it. Read at no, each is either a whole key of an insert-only fact
 * (`fact`) or a read of Visit's group (`group`), held by the group's lock where ChangeSets alone write Visit and the
 * direct writers' fault otherwise; read at seq, each is the fault `atSeq`, a read of no one group.
 */
const visitReads: ReadonlyArray<{
	readonly member: "act" | "drop"
	readonly statement: number
	readonly mode: ReadMode
	readonly atNo: "fact" | "group"
	readonly atSeq: BorrowFault
}> = [
	{
		member: "act",
		statement: 1,
		mode: "positive",
		atNo: "fact",
		atSeq: {
			statement: 1,
			relation: "Visit",
			kind: "borrow",
			detail: "its group by seq is neither a family's counted members nor a whole declared key"
		}
	},
	{
		member: "drop",
		statement: 0,
		mode: "positive",
		atNo: "group",
		atSeq: {
			statement: 0,
			relation: "Visit",
			kind: "borrow",
			detail: "it reads rows of no one group"
		}
	},
	{
		member: "drop",
		statement: 0,
		mode: "counted",
		atNo: "group",
		atSeq: { statement: 0, relation: "Visit", kind: "absence", mode: "counted" }
	}
]

/** A read of a group whose roles write it by direct SQL is their fault, and its refusal names them and the fix. */
export const aReadOfAGroupThatRolesWriteByDirectSqlFaultsAsTheirsAndItsRefusalNamesThemAndTheFix =
	property.exhaust(finite(caseGen), {
		box: "Seen's Visit(no, seq), insert-only outside every unit, and Note under unit Docs, mutable; member puts and deletes the Notes a Visit at no or at seq has seen; Visit written through a ChangeSet, by one direct role, by two declared out of order, or by both a ChangeSet and a direct role",
		needs: {},
		situations: [
			"Visit written through a ChangeSet",
			"Visit written by one direct role",
			"Visit written by two direct roles, declared out of order",
			"Visit written by two direct roles of two logins, out of order",
			"Visit written through a ChangeSet and by a direct role",
			"Visit read at its key",
			"Visit read at no key"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(
					c.writers === "changeset"
						? "Visit written through a ChangeSet"
						: c.writers === "direct"
							? "Visit written by one direct role"
							: c.writers === "two direct"
								? "Visit written by two direct roles, declared out of order"
								: "Visit written through a ChangeSet and by a direct role"
				)
				k.note(c.read === "at no" ? "Visit read at its key" : "Visit read at no key")
				const members = Arr.filter(
					compiledMembers(changeLogin(loginOf(c))),
					(m) => m.role === "member"
				)
				assert.deepEqual(
					Arr.map(members, (m) => m.member),
					["act", "drop"],
					`Visit written ${c.writers}, read ${c.read}: member's compiled members`
				)
				const writers = directWriters(c)
				const roles = writers.roles
				const direct = c.read === "at no" && writers.named !== ""
				const texts = Arr.map(members, (m) => {
					const reads = Arr.filter(visitReads, (r) => r.member === m.member)
					const grouped = Arr.filter(reads, (r) => r.atNo === "group")
					const faults = m.entry.compiled.locks.faults
					const expected: ReadonlyArray<BorrowFault> =
						c.read === "at seq"
							? Arr.map(reads, (r) => r.atSeq)
							: isNonEmpty(roles)
								? Arr.map(grouped, (r): BorrowFault => ({
										statement: r.statement,
										relation: "Visit",
										kind: "direct",
										mode: r.mode,
										roles
									}))
								: []
					assert.deepEqual(
						faults,
						expected,
						`Visit written ${c.writers}, read ${c.read}: ${m.member}'s faults`
					)
					const text = isNonEmpty(faults)
						? borrowRefused(
								[
									{
										member: {
											login: "seen",
											role: "member",
											member: { kind: "workload", name: m.member }
										},
										faults
									}
								],
								"direct-writers"
							).message
						: ""
					for (const r of grouped) {
						assert.deepEqual(
							Str.includes(
								`statement ${r.statement + 1}, Visit: a ${r.mode} read of rows at a group, outside every unit, that ${writers.named} ${writers.write} by direct SQL, which borrows no lock, so another call's write of the group can change what the read found: write Visit in ${writers.named} through a ChangeSet, whose writes borrow the group's lock`
							)(text),
							direct,
							`Visit written ${c.writers}, read ${c.read}: ${m.member}'s refusal names Visit's direct writers and the fix at statement ${r.statement + 1} exactly where they are its fault (${text})`
						)
					}
					return text
				})
				if (c.writers === "two direct") {
					k.note("Visit written by two direct roles of two logins, out of order")
					const { Seen, admin, zed } = worldOf(c)
					const one = changeLogin(
						login(Seen, "one", [zed], { connections: 1000, sla: { millis: 600_000 }, workload: [] })
					)
					const two = changeLogin(
						login(Seen, "two", [admin], {
							connections: 1000,
							sla: { millis: 600_000 },
							workload: []
						})
					)
					const writes = succeeded(
						installationWrites(one.artifacts, [one, two]),
						"the installation's writes over logins one and two"
					)
					assert.deepEqual(
						Arr.map(
							Arr.filter(writes, (w) => w.relation === "Visit"),
							(w) => w.by
						),
						[{ kind: "direct", roles: ["admin", "zed"] }],
						"Visit is written directly by admin and zed, in code point order though login one's zed comes first"
					)
				}
				assert.deepEqual(
					Arr.some(texts, Str.includes("by direct SQL")),
					direct,
					`Visit written ${c.writers}, read ${c.read}: no refusal blames direct SQL but a read of a group it writes`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read outside every unit at a group that decides a write, a precheck's or a DELETE's through the row policy's USING, is held where ChangeSets alone write its rows, and is otherwise the fault of the roles that write them by direct SQL, its refusal naming them and the fix; a read of no group is no direct writer's fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\tby?.kind === "direct" && groupOf(at, reach, siteOf(member, p)) !== undefined\n',
				replacement: "\t\t\t\tfalse\n",
				why: "A read of a group that admin writes by direct SQL refused as a read of no group sends the schema's author to a unit or a whole key, though the read binds a whole key and a ChangeSet's writes of Visit would hold it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\tby?.kind === "direct" && groupOf(at, reach, siteOf(member, p)) !== undefined\n',
				replacement: '\t\t\t\tby?.kind === "direct"\n',
				why: "A read of no group blamed on the roles that write it by direct SQL sends the author to a ChangeSet whose writes would hold the read no better: Visit at seq is no group any write borrows."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					"\t\t\tconst roles = [...(direct.get(relation) ?? [])].toSorted(compareStrings)\n",
				replacement: "\t\t\tconst roles = [...(direct.get(relation) ?? [])]\n",
				why: "Direct writers recorded in the order the login declares its roles, zed before admin, make the installation's writes, and the snapshot that records them, move with a reordering of the login that changes no write."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: `: write \${fault.relation} in \${roles} through a ChangeSet, whose writes borrow the group's lock`,
				replacement: "",
				why: "A refusal that names admin's direct SQL and no fix leaves the author to guess that a ChangeSet's writes of Visit, which borrow its group's lock, would hold the read."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: "\t\t\tconst several = fault.roles.length > 1\n",
				replacement: "\t\t\tconst several = false\n",
				why: "A refusal that names two roles as one, role admin, zed writes, misreads as a single role named with a comma."
			}
		]
	})
