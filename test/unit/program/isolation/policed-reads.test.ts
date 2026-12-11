/**
 * A write through a query entry whose filter narrows its target T is read over the objects its role's row security
 * holds it to (program/isolation/member-facts.ts extractNames, program/isolation/extract.ts): T is its relation, a read
 * of T the role makes directly is filtered by the role's policy on T, whose USING is the entry's membership
 * (physical/ddl/roles.ts entryMembership), a call of the entry's filter function is its body at its arguments, a call of
 * a key probe reads nothing, its answer the arbitration of the insert it stands before (program/isolation/extract.ts
 * CallReads `nothing`), and a read of the entry's view is its definition. At 1d105e86c the extractor named no T the role reaches
 * under a policy whose filter reads another relation, read the filter function, the key probe and the view as objects
 * it states no fact of, and charged every relation the installation names with a foreign key check of each statement
 * writing T: metis core's operator held 30,120 such reasons (15,060 pivot, 15,060 snapshot) of 55,910.
 *
 * The box: Account (clerk -> person) and Grant (person, program), which `admin` inserts with Item and Holder (clerk,
 * number); T (number, item, origin), contained in Item, written by `writer` only through `Mine`, T's rows while the
 * session's user holds `act` (a filter reading Account and Grant), T's rows while the session's claim stands (one
 * reading no relation), every row of T, or every row of T in the writer's world, its scope binding T's unit at the
 * numbers Holder gives the session's user; the write an insert, a put, or a delete by `number`, or an insert of Item
 * from the numbers Mine's view holds; compiled as generate compiles it.
 *
 * Oracle: the policy's own semantics, over the writer's facts:
 * - every object a fact names is a relation of the installation or the call's own carrier;
 * - every update or delete of T that reaches its rows by reads is fed by a positive read of T and of each relation the
 *   filter reads: USING keeps a row of T the statement changes only where the membership holds of it;
 * - the insert of T is fed by none of them: WITH CHECK only refuses a row, so no row it writes is joined with them;
 *   and so is a put's ON CONFLICT DO UPDATE (a write keyed by its arbiter, a put of an existing key an upsert since
 *   26dc2598): PostgreSQL checks the UPDATE policy's USING over the row its arbitration meets and raises where it fails
 *   (nodeModifyTable.c ExecOnConflictUpdate, WCO_RLS_CONFLICT_CHECK), refusing the statement and filtering no row;
 * - where the write states rows (an insert, a put), a statement that writes nothing, the entry's precheck, reads each
 *   relation the filter reads, its filter function's, by their rows, as the writes it lets run read them, and T by none,
 *   its key probe reading nothing;
 * - the read of the numbers Mine's view holds, which the insert of Item copies, reads T and, in the statement that reads
 *   T, every relation the view reads, by their rows, its definition as the installation renders it
 *   (physical/access/world-views.ts): the filter's relations, and a scoped writer's scope owner's, Holder, at whose
 *   keys the view reads T in the writer's world, so the borrow rules prove the owner's read wherever the scope
 *   restricts the rows a write reads.
 *
 * Features: each filter and each write.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type {
	MemberFacts,
	ReadFact,
	StatementFacts,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	type Drawn,
	drawnGen,
	type Filter,
	filterReads,
	policedLoginOf,
	viewReads,
	type Write
} from "#test/unit/program/isolation/policed-reads.fixtures.ts"

type Feature = Filter | Write

/** The relations the installation states, besides the call's own carriers. */
const RELATIONS: ReadonlyArray<string> = ["Account", "Grant", "Holder", "Item", "T"]

/** Every read a statement makes: its own body's and each query CTE instance's. */
const readsOf = (s: StatementFacts): ReadonlyArray<ReadFact> => [
	...s.reads,
	...Arr.flatMap(s.ctes, (c) => c.reads)
]

/** The reads a write's rows are positively joined with, each an alternative of a clause (WriteFact `joined`). */
const fedBy = (s: StatementFacts, w: WriteFact): ReadonlyArray<ReadFact> =>
	Arr.flatMap(w.joined, (clause) =>
		Arr.flatMap(clause, (a) => {
			const read =
				a.kind === "carrier"
					? undefined
					: a.at.cte === "statement"
						? s.reads[a.at.read]
						: s.ctes[a.at.cte]?.reads[a.at.read]
			return read === undefined ? [] : [read]
		})
	)

/** Every object a member's facts name, read or written. */
const namedBy = (m: MemberFacts): ReadonlyArray<string> =>
	Arr.flatMap(m.statements, (s) => [
		...Arr.map(readsOf(s), (r) => r.relation),
		...Arr.map(s.writes, (w) => w.relation)
	])

/** The writer's facts in a case, every variant's. */
const writerFacts = (drawn: Drawn): ReadonlyArray<MemberFacts> =>
	Arr.flatMap(compiledMembers(policedLoginOf(drawn)), ({ role, facts }) =>
		role === "writer" ? facts : []
	)

/** A write through a query entry is read over the objects its role's row security holds it to. */
export const aWriteThroughAPolicedEntryIsReadOverItsRowSecurity = property.exhaust(
	finite(drawnGen),
	{
		box: "T contained in Item, written through an entry filtered by Account and Grant, by the session alone, not at all or by the writer's scope over Holder, by insert, put or delete, or copied into Item",
		needs: {},
		situations: [
			"others",
			"session",
			"none",
			"scoped",
			"insert",
			"put",
			"delete",
			"copy"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const { filter, write } = drawn
				c.note(filter)
				c.note(write)
				const label = `${filter} filter, ${write}`
				const reads = filterReads[filter]
				const members = writerFacts(drawn)
				assert.ok(members.length > 0, `${label}: the writer's member states facts`)
				for (const m of members) {
					assert.deepEqual(
						Arr.filter(
							namedBy(m),
							(relation) => !RELATIONS.includes(relation) && !Str.startsWith("carrier:")(relation)
						),
						[],
						`${label}: every object a fact names is a relation or the call's carrier`
					)
					for (const s of m.statements) {
						for (const w of s.writes) {
							const fed = Arr.map(fedBy(s, w), (r) => r.relation)
							if ((w.op === "update" || w.op === "delete") && w.keyedBy !== "arbiter") {
								assert.deepEqual(
									Arr.filter(["T", ...reads], (r) => !fed.includes(r)),
									[],
									`${label}: an update or delete of T is fed by T and every relation the filter reads`
								)
							}
							if (
								(w.op === "insert" || w.op === "update") &&
								w.keyedBy === "arbiter" &&
								w.relation === "T"
							) {
								assert.deepEqual(
									Arr.filter(reads, (r) => fed.includes(r)),
									[],
									`${label}: an insert of T and its ON CONFLICT DO UPDATE are fed by no relation the filter reads`
								)
							}
						}
					}
					if (write === "copy") {
						/** Each relation a statement reads by its rows' presence or their number. */
						const found = (s: StatementFacts): ReadonlyArray<string> =>
							Arr.flatMap(readsOf(s), (r) =>
								r.mode === "positive" || r.mode === "counted" ? [r.relation] : []
							)
						/** The statements that read T by its rows: the read of the view's numbers. */
						const viewing = Arr.filter(m.statements, (s) => found(s).includes("T"))
						assert.ok(viewing.length > 0, `${label}: a statement reads T by its rows`)
						for (const s of viewing) {
							assert.deepEqual(
								Arr.filter(viewReads[filter], (r) => !found(s).includes(r)),
								[],
								`${label}: the read of the view's numbers reads, beside T, every relation the view reads by their rows`
							)
						}
					}
					if (write === "insert" || write === "put") {
						const prechecked = Arr.flatMap(
							Arr.filter(m.statements, (s) => s.writes.length === 0),
							readsOf
						)
						assert.deepEqual(
							Arr.filter(
								reads,
								(relation) =>
									!Arr.some(prechecked, (r) => r.relation === relation && r.mode === "positive")
							),
							[],
							`${label}: the precheck reads every relation the filter reads by their rows`
						)
						assert.deepEqual(
							Arr.flatMap(prechecked, (r) => (r.relation === "T" ? [r.mode] : [])),
							[],
							`${label}: the precheck reads T by none of its rows, its key probe reading nothing`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the role's row security: T a relation, USING a delete's join, WITH CHECK no join, a world function its body"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: '\t\t\tr.kind === "relation" ? [r.name] : []\n',
				replacement:
					'\t\t\tr.kind === "relation" && ![...owned.writes.values()].some((w) => w.kind !== "whole" && w.writable.target === r.name) ? [r.name] : []\n',
				why: 'A table the role writes through a query entry left unnamed, as at 1d105e86c: T reads as `?"policed_reads"."t"`, so a fact names an object the installation states no fact of; the property fails.'
			},
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\t\tif (writable.filter.readsOther) {",
				replacement: "\t\tif (!writable.filter.readsOther) {",
				why: "The entry's filter function left opaque, as at 1d105e86c: its call reads as `?function:...`, an object the installation states no fact of; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\t\tdefinitions.set([viewName.schema, viewName.name], {",
				replacement: "\t\tdefinitions.set([viewName.schema, viewName.name.toUpperCase()], {",
				why: 'The entry\'s view read as a table no relation is, as at 1d105e86c: a delete through it reads `?"policed_reads__writer"."mine"`; the property fails.'
			},
			{
				file: "packages/engine/src/physical/derived/definition.ts",
				original:
					"\t\trows: {\n\t\t\t...options.role.world.base.rows(options.role.writable),\n\t\t\tworld: options.role.worldRows()\n\t\t},\n",
				replacement: "\t\trows: options.role.world.base.rows(options.role.writable),\n",
				why: "A scoped writer's view, the one the installation creates and the certifier reads, read in reality's world, as at 3a53e9d9: the read of the view's numbers reads T alone, Holder only in the insert's precheck, never in the statement that reads the view, as the installed view reads the scope owner's rows; the property fails."
			}
		]
	}
)
