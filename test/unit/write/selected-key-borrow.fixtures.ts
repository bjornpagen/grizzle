/**
 * What the property of selected-key-borrow.test.ts reads: its schema, a case's copy of a row of R, and its statements
 * and faults as generate compiles it.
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
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** The unit the copy's row lands in: the row's own, the copy then a repeat of it, or the one the call names. */
type Lands = "its own unit" | "the named unit"

/** The copy's d: the row's own, which may leave the copy outside the selected key, or true, which holds it there. */
type Selected = "its own d" | "d true"

export type Feature = `${Lands}, ${Selected}`

export interface Drawn {
	readonly lands: Lands
	readonly selected: Selected
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(["its own unit", "the named unit"] as const, (lands) =>
		Arr.map(["its own d", "d true"] as const, (selected) => ({ lands, selected }))
	)
)

/** R, closed, each row in unit Writer at a, its rows where d holds keyed by (b, c): a UNIQUE over the law column
 * `CASE WHEN d THEN b END` and c. */
const R = relation("R", { a: int8, b: int4, c: int4, d: bool }, ["a"])
const Base = schema(
	"selected_key_borrow",
	[R],
	[
		unit("Writer", { a: int8 }, "keyed"),
		key(
			on(
				select(R, (r) => r.d),
				"b",
				"c"
			)
		)
	]
)

/** The copy of R's row at `$p0` into the unit the case lands it in, at the d the case gives it. */
const copyOf = (drawn: Drawn) =>
	ChangeSet.empty(Base).insert(
		R,
		query(Base).rule((r) => {
			const at = param("p0", int8)
			const { b, c, d } = v(R, "row")
			const a = drawn.lands === "its own unit" ? at : param("p1", int8)
			return r
				.match(R, { a: at, b, c, d })
				.find({ a, b, c, d: drawn.selected === "its own d" ? d : true })
		})
	)

/** What generate compiles of the case's copy: its statements in their order and its faults, `statement, relation|kind`. */
interface Compiled {
	readonly statements: ReadonlyArray<ArtifactStatement>
	readonly faults: ReadonlyArray<string>
}

/** The case's copy compiled as generate compiles it, its login's role `writer` inserting R whole. */
export const compiledOf = (drawn: Drawn): Compiled => {
	const writer = role(Base, "writer", wholeEntriesOf(Base), {
		writes: { R: "insert" },
		contexts: [],
		scope: {}
	})
	const [member, ...rest] = compiledMembers(
		changeLogin(
			login(Base, "app", [writer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { copy: copyOf(drawn) })]
			})
		)
	)
	if (member === undefined || rest.length > 0) {
		throw new Error("the login compiles its one change member once")
	}
	return {
		statements: member.entry.compiled.artifact.statements,
		faults: Arr.map(
			member.entry.compiled.locks.faults,
			(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
		)
	}
}
