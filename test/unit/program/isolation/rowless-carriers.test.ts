/**
 * A carrier whose fill aggregates a core that yields no row whatever the tables hold holds no row, so a later
 * statement's read of it yields none, and a write whose rows come only through it changes none (program/isolation/
 * extract.ts Statement `emptyCarriers`, `fills`, emptySource, changesNoRow): the judge reads the flight as the lowering
 * folded it, a region the compiler proved empty reading and writing nothing to borrow. Before (metis at grizzle
 * ba267d2a), a relation parameter bound to a query an IN of no member empties (lower/optimize/simplify/boolean.ts) was
 * filled from a constant-false core, which the judge read as reading nothing, its carrier's columns bound to nothing;
 * the statements after it read the carrier as rows of no binding, so each read and write keyed at its columns faulted
 * `key`, unbound: metis's ops assign refused at TestFluency and TestContent, test unbound, beside a law of AssignmentForm.
 *
 * The box: Test(test), Fluency(test, f) and Out(test), Out2(test, f) in a unit at test, Needs a closed relation of
 * programs; `may` the programs of Needs IN a list, `target` Test at :test where `may` holds assign, and a sequence of two
 * inserts reading `assignable`, a relation parameter bound to `target`, Out2's joined with Fluency at its test, then a
 * put of Out2's f at `assignable`'s tests (an UPDATE) and a delete of Out at them. The list empty or holding every
 * program: 2 cases.
 *
 * Oracle: specification: the list empty, the flight writes no row, so it faults nothing and borrows nothing; the list
 * whole, it borrows the unit exclusive at :test and faults nothing.
 *
 * Features: each list.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { keyValueText } from "#compiler/analysis/isolation/borrows.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	closed,
	login,
	mutable,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

type Feature = "an IN of no member" | "an IN of every program"

type Program = "assign" | "invalidate"

const Programs = closed.ordered("Program", ["assign", "invalidate"])

/** The login: the box's flight, `may` the programs IN `members`. */
const loginOf = (members: ReadonlyArray<Program>) => {
	const Test = relation("Test", { test: int4 }, ["test"])
	const Fluency = relation("Fluency", { test: int4, f: int4 }, ["test"])
	const Needs = closed.relation(
		"Needs",
		{ program: closedId(Programs) },
		["program"],
		[{ program: "assign" }, { program: "invalidate" }]
	)
	const Out = relation("Out", { test: int4 }, ["test"])
	const Out2 = relation("Out2", { test: int4, f: int4 }, ["test"])
	const S = schema(
		"RowlessCarriers",
		[Programs, Test, Fluency, Needs, Out, Out2],
		[unit("Tests", { test: int4 }, "keyed"), mutable(Fluency), mutable(Out), mutable(Out2)]
	)
	const top = schema.extend([S], "RowlessCarriersTop", [], [])
	const admin = role(
		top,
		"admin",
		{ Fluency },
		{ writes: { Fluency: "write" }, contexts: [], scope: {} }
	)
	const writer = role(top, "writer", wholeEntriesOf(top), {
		writes: { Out: "write", Out2: "write" },
		contexts: [],
		scope: {}
	})
	const may = query(top).rule((r) => {
		const { program } = v(Needs, "needs")
		return r.match(Needs, { program }).where(Logic.in(program, members)).find({ program })
	})
	const target = query(top).rule((r) =>
		r
			.match(Test, { test: param("test", int4) })
			.match(may, { program: Programs.handle("assign") })
			.find({ test: param("test", int4) })
	)
	const heading = { test: int4 } as const
	const first = query(S).rule((r) => {
		const { test } = v(r.relation("assignable", heading), "a")
		return r.match(r.relation("assignable", heading), { test }).find({ test })
	})
	const second = query(S).rule((r) => {
		const { test } = v(r.relation("assignable", heading), "a")
		const { f } = v(Fluency, "fluency")
		return r
			.match(r.relation("assignable", heading), { test })
			.match(Fluency, { test, f })
			.find({ test, f })
	})
	const refreshed = query(S).rule((r) => {
		const { test } = v(r.relation("assignable", heading), "a")
		return r
			.match(r.relation("assignable", heading), { test })
			.match(Out2, { test, f: param("old", int4) })
			.find({ test, f: param("f", int4) })
	})
	const act = ChangeSet.sequence(
		ChangeSet.sequence(
			ChangeSet.empty(S).insert(Out, first),
			ChangeSet.empty(S).insert(Out2, second)
		),
		ChangeSet.sequence(
			ChangeSet.empty(S).put(Out2, refreshed),
			ChangeSet.empty(S).delete(Out, first)
		)
	).bind({ assignable: target })
	return login(top, "app", [admin, writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { act })]
	})
}

/** A borrow as the comparison reads it: its unit, its mode and each bound site's keys' fields with what binds them. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.kind} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? Arr.join(
						Arr.map(k.keys, (key) =>
							Arr.join(
								Arr.map(key, (f) =>
									f.source.kind === "found"
										? `${f.field}=found`
										: `${f.field}=${keyValueText(f.source)}`
								),
								","
							)
						),
						" | "
					)
				: k.kind
		),
		";"
	)}`

const listGen: Gen<ReadonlyArray<Program>> = (source) =>
	source.draw(element<ReadonlyArray<Program>>([[], ["assign", "invalidate"]]))

/** A flight whose bound relation an IN of no member empties writes no row, and borrows and faults nothing. */
export const aCarrierFilledFromNoRowHoldsNoneAndTheWritesThroughItChangeNone = property.exhaust(
	finite(listGen),
	{
		box: "a sequence of two inserts, a put and a delete reading a relation parameter bound to Test at :test where the programs of a closed relation IN a list hold assign, the second joined with Fluency in a unit at test; the list empty or whole",
		needs: {},
		situations: ["an IN of no member", "an IN of every program"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (members: ReadonlyArray<Program>) =>
			Effect.sync(() => {
				const folded = members.length === 0
				c.note(folded ? "an IN of no member" : "an IN of every program")
				const writers = Arr.filter(
					compiledMembers(changeLogin(loginOf(members))),
					(m) => m.role === "writer"
				)
				assert.deepEqual(
					Arr.flatMap(writers, ({ entry }) => entry.compiled.locks.faults),
					[],
					"the flight's faults"
				)
				assert.deepEqual(
					Arr.flatMap(writers, ({ entry }) => Arr.map(entry.compiled.locks.borrows, borrowText)),
					folded ? [] : ["Tests exclusive test=:test"],
					"the flight's borrows"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the list empty, no row is written, so nothing is borrowed or refused; the list whole, the unit is borrowed exclusive at :test"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\tif (carrier !== undefined) {\n\t\treturn carriers.has(carrier)\n\t}\n",
				replacement: "\tif (carrier !== undefined) {\n\t\treturn false\n\t}\n",
				why: "A read of a carrier its fill left empty yields rows, as before (metis at ba267d2a): the inserts read the carrier as rows of no binding, and Out, Out2 and Fluency fault `key` at Tests, test unbound, the list empty."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\tthis.#statement.filledFrom(carrier, rowless ? "no row" : "rows")\n',
				replacement: '\t\t\tthis.#statement.filledFrom(carrier, "rows")\n',
				why: "A fill of a core that yields no row fills the carrier from rows: no carrier is empty, and the empty list faults `key` at Tests as before."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\tbody.kind !== "select" &&\n\t\t\tchangesNoRow(body, c.ctes, this.#statement.emptyCarriers, new Set())\n',
				replacement: "\t\t\tfalse\n",
				why: "A write whose rows come only through an empty carrier writes them still: Out's and Out2's inserts state rows keyed at the carrier's test, bound to nothing, and fault `key` at Tests, the list empty."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\tcase "update":\n\t\t\treturn rowlessFrom(\n',
				replacement: '\t\tcase "update":\n\t\t\treturn false && rowlessFrom(\n',
				why: "An update whose target and sources yield no row changes rows still: the put of Out2 at the carrier's test states its assignment bound to nothing, and faults at Tests, the list empty."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\tcase "delete":\n\t\t\treturn rowlessFrom(\n',
				replacement: '\t\tcase "delete":\n\t\t\treturn false && rowlessFrom(\n',
				why: "A delete whose target and sources yield no row changes rows still: the delete of Out at the carrier's test faults at Tests, the list empty."
			}
		]
	}
)
