/**
 * Roles that write each relation by its mode, `role(base, name, entries, { writes, contexts, scope })`
 * (schema/world.ts admitRole, physical/ddl/roles.ts grantedPrivileges, write/program/insert-only.ts), over generated
 * worlds: two roles, each writing each relation whole, through a query entry holding every row, or not at all, each
 * written relation by insert or by write, over a counted family with a fold and an ordered one, each
 * owner and the counted member mutable or not, and a ChangeSet of drawn members over one of the roles.
 *
 * - **The declaration:** a role names a closed relation under its write list exactly when its ownership refuses it,
 *   `RoleRefused` (`writeClosed`) naming the relation, by the closedness the owned base states; otherwise its
 *   Description holds each entry under its list.
 * - **The grants are the declaration's, relation by relation:** each role's table privileges on each table, a column
 *   privilege counting as its table's, are the rule restated: on a table it writes SELECT and INSERT, UPDATE exactly
 *   where its write list names it, DELETE there too but on an owner its write list names through a query entry, which
 *   is put-only (schema/entry.ts EntryDeletes), and UPDATE on a member of a mutable owner's family it writes in full,
 *   whose successor ‹s› its appends set; on the owner of a family whose member it writes, and which it does
 *   not write whole, SELECT, and UPDATE on a mutable owner whose member its write list names. No UPDATE or DELETE stands
 *   on a relation under the insert list but a recount's of an owner and a successor's of a member. These are the role's
 *   writes' authority (grantedPrivileges, what the borrow rules read and every statement of its flights is bound under);
 *   the installation grants the role none of them, its flights running as the writer.
 * - **A role's grants are its own:** the installation with every role stated as its control, each open relation it
 *   writes under its write list and each closed one under its insert list, holds the same objects in the same order
 *   with the same DDL, the same edges, revokes, defaults and comments, save each role's own privileges object, where
 *   its lists differ from its control's, and the edges that name it.
 * - **A program beyond its grants is refused when it compiles:** the ChangeSet compiled for the role is the control's
 *   compilation wherever the control is refused, and wherever no statement of the control's program updates or
 *   deletes from a table the rule grants the role no UPDATE or DELETE on, and updates no column its grants hold no
 *   UPDATE of (a put of an owner under the insert list, whose recount holds UPDATE of its drawn columns
 *   alone); otherwise it is `OutsideRole` at the role,
 *   naming such a table's relation and operation. An admitted program is the control's, statement for statement, save
 *   each UPDATE's anchor (sql/generation.ts), a column it assigns its own value, chosen among the columns its updater
 *   may assign, which the role's grants decide and grizzle widens none for.
 * - **Never a defect:** every drawn program of a role compiles or is refused with a CompileError, and never throws. The
 *   kept case is the one that found familyProgram reading a family owner from the role's own schema (CLOSED-B-00b): a
 *   role writing a mutable owner through a query entry, whose ChangeSet inserts another owner and puts the entry in one
 *   stratum.
 *
 * Oracles: the rule restated over the case, the control installation and the control compilation.
 *
 * Features: each declaration refused and admitted, each role's way and list of writing each relation, an owner's
 * recount granted and refused, and each program the control admits or the role is refused, with the kept case's
 * stratum.
 */

import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { holdsColumn, type RoleGrants, type TablePrivilege } from "#compiler/core/privilege.ts"
import { grantedPrivileges, roleGrants } from "#compiler/physical/ddl/roles.ts"
import { ownRole } from "#compiler/schema/own.ts"
import { roleDescOf } from "#compiler/schema/world.ts"
import {
	comparable,
	compiled,
	compiledOrRefused,
	controlOf,
	declarationRefusal,
	type InsertDeclared,
	entriesOf,
	features,
	holds,
	type InsertFeature,
	isOwner,
	type MemberCase,
	memberOf,
	type Modification,
	modificationsOf,
	mutableIn,
	privilegesIdent,
	roleIn,
	roleNames,
	roleOf,
	rulePrivileges,
	schemaOf,
	setsSuccessors,
	sortedPrivileges,
	anchorlessStatementsOf,
	tablePrivileges,
	type InsertWorld,
	worldSpace,
	writesCopies,
	written
} from "#test/support/unit/physical/insert-grants.fixtures.ts"

/** Roles that write each relation under its list: the declaration, its grants relation by relation, roles stated as their controls and the refusal of programs beyond the grants. */
export const rolesThatWriteEachRelationUnderItsListTheDeclarationItsGrantsAndTheRefusalOfProgramsBeyondThem =
	property.explore(worldSpace, {
		needs: {},
		budget: { floor: 40, steered: 160 },
		situations: features,
		check: (_, c: Case<InsertFeature>) => (w: InsertWorld) =>
			Effect.sync(() => {
				const s = schemaOf(w.mutability, "Shops")
				const declared = Arr.flatMap(roleNames, (name): ReadonlyArray<InsertDeclared> => {
					const rc = w.roles[name]
					const desc = defined(roleDescOf(roleOf(s, name, rc)), "a role built by role(...)")
					const owned = ownRole(desc)
					const refusal = declarationRefusal(s, rc, w.mutability)
					if (!owned.ok) {
						const error = owned.error
						c.note("a closed relation under write refused")
						assert.ok(
							refusal !== undefined,
							`${name} is refused, which the rule admits: ${error.message}`
						)
						const reason = error.reason
						assert.equal(reason._tag, "RoleRefused", error.message)
						if (reason._tag === "RoleRefused") {
							assert.equal(reason.rule.kind, "writeClosed", error.message)
							assert.equal(
								reason.rule.kind === "writeClosed" ? reason.rule.relation : undefined,
								refusal,
								error.message
							)
						}
						return []
					}
					assert.equal(refusal, undefined, `${name} is owned, which the rule refuses`)
					const { names } = entriesOf(s, rc.writes)
					for (const mode of ["insert", "write"] as const) {
						assert.deepEqual(
							desc[mode],
							Arr.flatMap(names, ([t, entry]) => (rc.modes[t] === mode ? [entry] : [])),
							`${name}'s Description holds each entry under its list`
						)
					}
					c.note(
						Arr.some(names, ([t]) => rc.modes[t] === "write")
							? "a role writing an open relation"
							: "a role inserting alone"
					)
					return [{ name, role: rc }]
				})
				const result = compiled(s, declared)
				assert.ok(result.ok, result.ok ? "" : result.error.message)
				const i = result.value
				const controls = Arr.map(declared, (d) => ({ ...d, role: controlOf(d.role, w.mutability) }))
				const control = compiled(s, controls)
				assert.ok(control.ok, control.ok ? "" : control.error.message)
				const ci = control.value
				for (const d of declared) {
					const theory = roleIn(i, d.name)
					const checked = defined(
						Option.getOrUndefined(
							Arr.findFirst(
								Arr.flatMap(i.logins, (l) => l.roles),
								(r) => r.checked.world.role.name === d.name
							)
						),
						`the checked role ${d.name}`
					).checked
					const granted = grantedPrivileges(i.laws, checked)
					const { writes, modes } = d.role
					for (const t of [...written, "Open"] as const) {
						const table = i.names.relation(t)
						assert.deepEqual(
							Arr.filter(
								tablePrivileges,
								(p) => p !== "SELECT" && holds(i.statements, theory, table, p)
							),
							[],
							`${d.name} is granted no privilege that writes ${t}: its writes are its flights, which run as the writer; a SELECT it holds is the read of a table it holds whole`
						)
						const held: ReadonlyArray<TablePrivilege> = sortedPrivileges(granted.get(t) ?? [])
						assert.deepEqual(
							held,
							rulePrivileges(d, w.mutability, t),
							`${d.name}'s privileges on ${t}, its writes' authority (grantedPrivileges), are the rule's`
						)
						if (t === "Open") {
							continue
						}
						if (writes[t] !== "none" && modes[t] === "insert") {
							const recounts =
								(isOwner(t) && writes[memberOf[t]] !== "none") ||
								setsSuccessors(d, w.mutability, t) ||
								writesCopies(d, w.mutability, t)
							assert.ok(
								Arr.every(
									held,
									(p) => p === "SELECT" || p === "INSERT" || (recounts && p === "UPDATE")
								),
								`${d.name} holds no DELETE on ${t}, which its insert list names, and no UPDATE but a recount's, a successor's or a copy's`
							)
							if (mutableIn(w.mutability, t)) {
								c.note("an open relation inserted into alone")
							}
						}
						if (
							isOwner(t) &&
							writes[memberOf[t]] !== "none" &&
							(writes[t] !== "whole" || modes[t] === "insert")
						) {
							c.note(
								Arr.some(held, (p) => p === "UPDATE")
									? "an owner's recount granted"
									: "an inserting role holding a family owner's columns"
							)
						}
					}
					assert.deepEqual(
						sortedPrivileges(granted.get("Open") ?? []),
						["SELECT"],
						`${d.name} holds SELECT alone on what it only reads, which it reads whole`
					)
				}
				const differing = new Set(
					Arr.flatMap(declared, (d) => {
						const ctl = controlOf(d.role, w.mutability)
						return Arr.some(
							written,
							(t) => d.role.writes[t] !== "none" && d.role.modes[t] !== ctl.modes[t]
						)
							? [privilegesIdent(i, d.name)]
							: []
					})
				)
				assert.deepEqual(
					comparable(i, differing),
					comparable(ci, differing),
					"the installation is the control's but for each role's privileges where its lists differ"
				)
				const programmed = Arr.findFirst(declared, (d) => d.name === w.program.role)
				if (Option.isNone(programmed)) {
					return
				}
				const d = programmed.value
				const { names } = entriesOf(s, d.role.writes)
				const targeted: Array<readonly [MemberCase, string]> = []
				for (const m of w.program.members) {
					const at = Arr.findFirst(names, ([t]) => t === m.relation)
					const repeated = Arr.some(targeted, ([x]) => x.op === m.op && x.relation === m.relation)
					if (Option.isSome(at) && !repeated) {
						targeted.push([m, at.value[1]])
					}
				}
				if (!isNonEmpty(targeted)) {
					return
				}
				const program = compiledOrRefused(roleOf(s, d.name, d.role), targeted)
				const controlProgram = compiledOrRefused(
					roleOf(s, d.name, controlOf(d.role, w.mutability)),
					targeted
				)
				if (!controlProgram.ok) {
					c.note("a program the control refuses")
					assert.ok(!program.ok, "the control's refusal stands")
					assert.deepEqual(
						program.error.reason,
						controlProgram.error.reason,
						"the control's refusal stands"
					)
					return
				}
				const relationOf = (table: string): Option.Option<(typeof written)[number]> =>
					Arr.findFirst(written, (t) => i.names.relation(t).name === table)
				/** The grants the role's writes are held to (roleGrants), its writes' authority. */
				const authorityOf = (name: string): RoleGrants =>
					roleGrants(
						i.laws,
						defined(
							Option.getOrUndefined(
								Arr.findFirst(
									Arr.flatMap(i.logins, (l) => l.roles),
									(r) => r.checked.world.role.name === name
								)
							),
							`the checked role ${name}`
						).checked
					)
				/** Whether `m` of `t` lies within the role's grants: its operation the rule's on the table, and an UPDATE's
				 * every column one its grants hold UPDATE of, at the table or by a column grant (roleGrants). */
				const within = (t: (typeof written)[number], m: Modification): boolean =>
					Arr.some(rulePrivileges(d, w.mutability, t), (p) => p === m.operation) &&
					(m.operation === "DELETE" ||
						Arr.every(m.columns, (column) => holdsColumn(authorityOf(d.name), t, "UPDATE", column)))
				/** The control's statements, each UPDATE's anchor taken out: the role's compilation chooses its own among the
				 * columns its updater may assign (sql/generation.ts), so the control's anchor is no column the role sets. */
				const beyond = Arr.flatMap(
					modificationsOf(anchorlessStatementsOf(controlProgram.value)),
					(m) =>
						Option.match(relationOf(m.table), {
							onNone: () => [],
							onSome: (t) => (within(t, m) ? [] : [{ relation: t, operation: m.operation }])
						})
				)
				if (!isNonEmpty(beyond)) {
					c.note("an admitted program")
					assert.ok(program.ok, program.ok ? "" : program.error.message)
					assert.deepEqual(
						anchorlessStatementsOf(program.value),
						anchorlessStatementsOf(controlProgram.value),
						"an admitted program is the control's"
					)
					return
				}
				assert.ok(!program.ok, `refused: ${Formatter.format(beyond)}`)
				const reason = program.error.reason
				assert.equal(reason._tag, "OutsideRole", program.error.message)
				if (reason._tag !== "OutsideRole") {
					return
				}
				assert.equal(reason.role, d.name)
				assert.equal(reason.access.kind, "insert", program.error.message)
				if (reason.access.kind !== "insert") {
					return
				}
				const access = reason.access
				assert.ok(
					Arr.some(
						beyond,
						(b) => b.relation === access.relation && b.operation === access.operation
					),
					`${access.operation} of ${access.relation} is one the control's program makes beyond the role's grants`
				)
				const recounted = Arr.some(
					written,
					(t) => t === access.relation && isOwner(t) && d.role.writes[t] === "none"
				)
				c.note(
					access.operation === "DELETE"
						? "a DELETE refused"
						: recounted
							? "a recount refused"
							: "an UPDATE refused"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated over the world, the control installation and the control compilation"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/insert-grants.test.ts#rolesThatWriteEachRelationUnderItsListTheDeclarationItsGrantsAndTheRefusalOfProgramsBeyondThem:-:2.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.2.0.2.2.0"
				),
				reason:
					"a put through a query entry over a mutable family owner under the write list, beside an owner's insertion",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/unit/physical/insert-grants.test.ts#rolesThatWriteEachRelationUnderItsListTheDeclarationItsGrantsAndTheRefusalOfProgramsBeyondThem:-:0.0.0.0.0.0.0.0.0.0.2.1.0.0.0.1.0.0.0.0.1.1.0.1.1.2.0"
				),
				reason:
					"TOOLTRUST's sync at faa39c3c1: a put of a mutable owner whose counted member the role inserts, whose UPDATE carries the control's anchor on the count and none of the role's",
				since: "2026-11-25"
			},
			{
				token: ReplayToken(
					"test/unit/physical/insert-grants.test.ts#rolesThatWriteEachRelationUnderItsListTheDeclarationItsGrantsAndTheRefusalOfProgramsBeyondThem:-:0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.4"
				),
				reason:
					"a clerk writing Ticket whole under its insert list, its program a delete of Ticket: the grants law held the DELETE to the role's grants as the statement was emitted, an internal compiler error, before the program's refusal beyond its role ran over the artifact, where the program is OutsideRole (REDS4's run of main dc1f439e)",
				since: "2026-11-29"
			},
			{
				token: ReplayToken(
					"test/unit/physical/insert-grants.test.ts#rolesThatWriteEachRelationUnderItsListTheDeclarationItsGrantsAndTheRefusalOfProgramsBeyondThem:-:0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.2.2"
				),
				reason:
					"a clerk writing a mutable Shelf and its Slots whole under its insert list, its program a put of Shelf: its recount holds UPDATE of Shelf's drawn columns alone, the role's admission judged its UPDATE by the table and passed it, and the grants law refused the put's UPDATE of Shelf's tag as an internal compiler error, where the program is OutsideRole; kept first as a keeper's put of Store and its Items, whose statement writes Item's region copy too since grizzle writes an owner's copies itself (1f6f3408), which the keeper holds no UPDATE of, refused at Item by the table, the kill or not",
				since: "2026-11-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\treturn [...base, ...copyGrants(model, base)]\n",
				replacement: "\treturn base\n",
				why: "A role's grants leave out the copies its owner updates write (physical/ddl/roles.ts roleTableGrants, copyGrants): a keeper writing a mutable Store under its write list holds no UPDATE of Item's region copy, so its put of Store, whose statement writes the copy, is refused OutsideRole though its write list names Store."
			},
			{
				file: "packages/engine/src/write/program/insert-only.ts",
				original:
					'\t\t\t\treturn modified.columns.every((column) => holdsColumn(grants, relation, "UPDATE", column))\n',
				replacement: '\t\t\t\treturn grants.get(relation)?.has("UPDATE") === true\n',
				why: "An UPDATE is admitted by its table: a clerk's put of Shelf, under its insert list, holding UPDATE of Shelf's drawn columns alone, passes its role and is the grants law's internal compiler error, never the program's OutsideRole."
			},
			{
				file: "packages/engine/src/sql/emit.ts",
				original: "\t\tunwrap(binding.admits(bound.statement))\n",
				replacement: "",
				why: "A served statement is held to its role's grants before its role admits it: a clerk's delete of Ticket, under its insert list, is the grants law's internal compiler error, never the program's OutsideRole."
			},
			{
				file: "packages/engine/src/sql/generation.ts",
				original:
					"\t\t: brand([...set, { column: anchor.column, value: col(target, anchor.column) }])\n",
				replacement:
					"\t\t: brand([...set, { column: anchor.column, value: col(target, set[0].column) }])\n",
				why: "An UPDATE's anchor assigns another column's value, not its own (sql/generation.ts assignments), so it changes the row: the control's put of the owner differs from the role's, which carries no anchor."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: '\t\t\treturn ["SELECT", "INSERT"]',
				replacement: '\t\t\treturn ["SELECT", "INSERT", "UPDATE", "DELETE"]',
				why: "An entry of the insert list holds the write list's privileges: its role's UPDATE and DELETE on the table differ from the rule's."
			},
			{
				file: "packages/engine/src/schema/entry.ts",
				original: '\t\t? "none"\n\t\t: "rows"\n',
				replacement: '\t\t? "rows"\n\t\t: "rows"\n',
				why: "A query entry over a family's owner deletes rows: its role holds DELETE on the owner's table, which no delete through the entry uses, against the rule's."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\tif (mode === "write" && !isMutableRelation(base.relations, relation)) {',
				replacement: "\t\tif (false) {",
				why: "Ownership admits a closed relation under the write list: the declaration the rule refuses is owned."
			}
		]
	})
