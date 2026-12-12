/**
 * What the property of union-key-borrow.test.ts reads: its schema, a case's inserts into R, and their faults as generate
 * compiles them.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { bool, int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	key,
	login,
	on,
	relation,
	role,
	schema,
	select,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** Where each insert copies its row from: T's row at a parameter, or R's own. */
type Source = "from T" | "from R"

/** R's key beside its primary key: (b, c) over every row, or over the rows where d holds. */
type Keyed = "a plain key" | "a selected key"

/** How many inserts into R the stratum holds. */
type Inserts = "two inserts" | "three inserts"

export type Feature = `${Source}, ${Keyed}, ${Inserts}`

export interface Drawn {
	readonly source: Source
	readonly keyed: Keyed
	readonly inserts: Inserts
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(["from T", "from R"] as const, (source) =>
		Arr.flatMap(["a plain key", "a selected key"] as const, (keyed) =>
			Arr.map(["two inserts", "three inserts"] as const, (inserts) => ({ source, keyed, inserts }))
		)
	)
)

/** R and T, closed, each row in unit Writer at a. */
const R = relation("R", { a: int8, b: int4, c: int4, d: bool }, ["a"])
const T = relation("T", { a: int8, b: int4, c: int4, d: bool }, ["a"])

/** R keyed by (b, c) as the case keys it, beside its primary key. */
const baseOf = (keyed: Keyed) =>
	schema(
		"union_key_borrow",
		[R, T],
		[
			unit("Writer", { a: int8 }, "keyed"),
			keyed === "a plain key"
				? key(on(R, "b", "c"))
				: key(
						on(
							select(R, (r) => r.d),
							"b",
							"c"
						)
					)
		]
	)

/** The stratum's inserts into R, the i-th copying the source's row at `$p<i>` into Writer at `$q<i>`. */
const changeOf = (drawn: Drawn) => {
	const Base = baseOf(drawn.keyed)
	const source = drawn.source === "from T" ? T : R
	const copyAt = <P extends string, Q extends string>(p: P, q: Q) =>
		query(Base).rule((r) => {
			const at = param(p, int8)
			const { b, c, d } = v(source, "row")
			return r.match(source, { a: at, b, c, d }).find({ a: param(q, int8), b, c, d })
		})
	const two = ChangeSet.empty(Base).insert(R, copyAt("p0", "q0")).insert(R, copyAt("p1", "q1"))
	return drawn.inserts === "two inserts" ? two : two.insert(R, copyAt("p2", "q2"))
}

/** The case's faults as generate compiles its change, `statement, relation|kind`, its role inserting R and T whole. */
export const faultsOf = (drawn: Drawn): ReadonlyArray<string> => {
	const Base = baseOf(drawn.keyed)
	const writer = role(Base, "writer", wholeEntriesOf(Base), {
		writes: { R: "insert", T: "insert" },
		contexts: [],
		scope: {}
	})
	const [member, ...rest] = compiledMembers(
		changeLogin(
			login(Base, "app", [writer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { copies: changeOf(drawn) })]
			})
		)
	)
	if (member === undefined || rest.length > 0) {
		throw new Error("the login compiles its one change member once")
	}
	return Arr.map(
		member.entry.compiled.locks.faults,
		(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
	)
}
