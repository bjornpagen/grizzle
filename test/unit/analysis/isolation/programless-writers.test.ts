/**
 * A role writes a table only through its ChangeSets' flights, which run as the writer (physical/ddl/writer.ts): no role
 * holds a privilege that writes a table, so a role whose workload runs no ChangeSet writes nothing, whatever its write
 * entries declare. The installation's writes record no write of such a role (program/isolation/borrows.ts
 * installationWrites, every WrittenBy a served one), so a relation only such roles declare writes of is written by no
 * call, and a read of it decides a write unseen by none: no borrow and no fault. A relation a ChangeSet writes is read
 * as its served writes borrow it, whatever other role declares writes of it without running one.
 *
 * The box: Seen's Visit(no, seq), keyed by no, insert-only and outside every unit, and Note(doc, no, seen), keyed by
 * (doc, no) under the unit Docs at its doc, mutable. Role `member` writes Notes through its query Visited, the Notes
 * whose seen a Visit holds, at Visit's key `no` or at `seq`, no key of it, by two members: `act` puts a Note, and `drop`
 * deletes the Note at a doc and a no. Visit is inserted by role `admin` through a ChangeSet (`record`), by `admin` with
 * no program, by `zed` and `admin` with none, declared in that order, or by `admin` through `record` and by `zed` with
 * none: 4 × 2 = 8 cases. Where `zed` and `admin` run no program, the installation's writes are also taken over two
 * logins, `one` holding `zed` and then `two` holding `admin`.
 *
 * Oracle: the specification. Each member's reads of Visit that decide a write (visitReads), each by its statement and
 * mode:
 *
 * - `act`'s precheck (statement 1) reads the Visit its proposed row has seen, positive. Read at Visit's key it binds a
 *   whole key of an insert-only fact and needs no lock.
 * - `drop`'s DELETE (statement 0) finds the Note through the role's view of Visited, reading the Visit the stored Note
 *   has seen, positive, and the view's key counting it: reads of Visit's group, which `record`'s insert of Visit borrows
 *   exclusively at its no, so the delete borrows it shared at each no it reads.
 *
 * Read at seq, no read binds a key: where `record` writes Visit, `act`'s precheck faults as a group by seq no lock
 * serves, and `drop`'s reads as rows of no one group and a count of rows no lock holds absent. Where no ChangeSet writes
 * Visit, no read of it faults, at any key or none, and the installation's writes over the two logins record none of
 * Visit.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { BorrowFault } from "#compiler/core/certificate.ts"
import { installationWrites } from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

interface Case {
	readonly writers: "changeset" | "programless" | "two programless" | "changeset and programless"
	readonly read: "at no" | "at seq"
}

type Feature =
	| "Visit written through a ChangeSet"
	| "Visit declared written by one role with no program"
	| "Visit declared written by two roles with no program, declared out of order"
	| "Visit declared written by two roles with no program, of two logins"
	| "Visit written through a ChangeSet beside a role with no program"
	| "Visit read at its key"
	| "Visit read at no key"

const caseGen: Gen<Case> = (s) => ({
	writers: s.draw(
		element(["changeset", "programless", "two programless", "changeset and programless"] as const)
	),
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
			return login(Seen, "seen", [admin, member], { connections: 1000, sla: { millis: 600_000 }, workload: [put, record] })
		case "programless":
			return login(Seen, "seen", [admin, member], { connections: 1000, sla: { millis: 600_000 }, workload: [put] })
		case "two programless":
			return login(Seen, "seen", [zed, admin, member], { connections: 1000, sla: { millis: 600_000 }, workload: [put] })
		case "changeset and programless":
			return login(Seen, "seen", [zed, admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [put, record]
			})
	}
}

/** Whether a ChangeSet of a case writes Visit. */
const servedVisit = (c: Case): boolean => {
	switch (c.writers) {
		case "changeset":
		case "changeset and programless":
			return true
		case "programless":
		case "two programless":
			return false
	}
}

/**
 * Each member's reads of Visit that decide its writes, by the member, its statement and mode (the module's doc): `act`'s
 * precheck's (1), the Visit the proposed row has seen, positive; `drop`'s DELETE's (0), the Visit the stored Note has
 * seen, positive, and the view's key's count of it. Read at no, each is either a whole key of an insert-only fact or a
 * read of Visit's group, held by the group's lock; read at seq, each is the fault `atSeq`, a read of no one group,
 * where a ChangeSet writes Visit.
 */
const visitReads: ReadonlyArray<{
	readonly member: "act" | "drop"
	readonly statement: number
	readonly atSeq: BorrowFault
}> = [
	{
		member: "act",
		statement: 1,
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
		atSeq: { statement: 0, relation: "Visit", kind: "absence", mode: "counted" }
	}
]

/** A role with no ChangeSet writes nothing: a read of what only such roles declare writes of decides no write unseen. */
export const aRoleWithNoChangeSetWritesNothingSoAReadOfARelationOnlySuchRolesDeclareWritesOfNeedsNoBorrow =
	property.exhaust(finite(caseGen), {
		box: "Seen's Visit(no, seq), insert-only outside every unit, and Note under unit Docs, mutable; member puts and deletes the Notes a Visit at no or at seq has seen; Visit written through a ChangeSet, declared written by one role with no program, by two declared out of order, or written through a ChangeSet beside a role with no program",
		needs: {},
		situations: [
			"Visit written through a ChangeSet",
			"Visit declared written by one role with no program",
			"Visit declared written by two roles with no program, declared out of order",
			"Visit declared written by two roles with no program, of two logins",
			"Visit written through a ChangeSet beside a role with no program",
			"Visit read at its key",
			"Visit read at no key"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(
					c.writers === "changeset"
						? "Visit written through a ChangeSet"
						: c.writers === "programless"
							? "Visit declared written by one role with no program"
							: c.writers === "two programless"
								? "Visit declared written by two roles with no program, declared out of order"
								: "Visit written through a ChangeSet beside a role with no program"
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
				for (const m of members) {
					const reads = Arr.filter(visitReads, (r) => r.member === m.member)
					const expected: ReadonlyArray<BorrowFault> =
						c.read === "at seq" && servedVisit(c) ? Arr.map(reads, (r) => r.atSeq) : []
					assert.deepEqual(
						m.entry.compiled.locks.faults,
						expected,
						`Visit written ${c.writers}, read ${c.read}: ${m.member}'s faults`
					)
				}
				if (c.writers === "two programless") {
					k.note("Visit declared written by two roles with no program, of two logins")
					const { Seen, admin, zed } = worldOf(c)
					const one = changeLogin(login(Seen, "one", [zed], { connections: 1000, sla: { millis: 600_000 }, workload: [] }))
					const two = changeLogin(login(Seen, "two", [admin], { connections: 1000, sla: { millis: 600_000 }, workload: [] }))
					const writes = succeeded(
						installationWrites(one.artifacts, [one, two]),
						"the installation's writes over logins one and two"
					)
					assert.deepEqual(
						Arr.filter(writes, (w) => w.relation === "Visit"),
						[],
						"no write of Visit is recorded where no role writes it through a ChangeSet"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a role writes only through its ChangeSets' flights, so a relation only roles with no ChangeSet declare writes of is written by no call, and no read of it decides a write unseen; a relation a ChangeSet writes is read as its served writes borrow it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\tif (!isNonEmpty(changes)) {\n\t\t\t\tcontinue\n\t\t\t}\n",
				replacement: "",
				why: "A role that runs no ChangeSet counted as a writer of Visit records a write no call can make, so every read of Visit's group by member's delete faults for a lock no write takes, and a program that is safe is refused."
			}
		]
	})
