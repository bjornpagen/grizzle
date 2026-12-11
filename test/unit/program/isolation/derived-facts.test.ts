/**
 * Every view grizzle names a role's reads through states the relation it is to the borrow rules
 * (program/isolation/member-facts.ts extractNames, over the role's named views, physical/ddl/names.ts NamedRole
 * `views`): a declared whole entry's whole view, and the whole view of each stored derived relation the role reads in
 * full though it holds no entry of it (schema/own.ts OwnedRole `wholeDerived`), in its level's schema of whole views,
 * `__<level>`. Before, the extractor resolved the declared whole entries' views alone, so a role that read a stored
 * derived relation it sees whole, by the view worldNames names it by, read a table the installation stated no fact of,
 * and the isolation certifier then served it SERIALIZABLE by it: qti-pie's result suite at candidate 83aaa65f (lane LEDGER-VALUECELL's probe), whose
 * role result_runner reported "facts 54", every line a view of `__delivery`, `__qti_queries`, `__ledger`, `__qti_views`
 * or `__registry`, "the installation states no fact of it".
 *
 * The box: T and U, and Rows, a stored derived relation joining them within a package, declared in the
 * level the login is over or in the level beneath it; and one role holding T and U whole, whose change member reads
 * Rows at a package, compiled as generate compiles it.
 *
 * Oracle: the specification: the role reads Rows in full through its whole view, and its member is proved with no
 * fault at all, the proof its other facts allow: it writes nothing and reads one package's rows of a relation no role
 * writes but grizzle's upkeep, so no fault is `facts` or names an object the borrow rules read no fact of (`?...`).
 *
 * Each read of Rows binds its package to the call's parameter, as its statement states it: the extractor names the
 * fields of a stored derived relation's table as it names an ordinary relation's (extractNames `fieldOf`), where it
 * named none, so every read of one bound no field.
 *
 * Features: each level.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	derivedLoginOf,
	type Level,
	levelGen
} from "#test/unit/program/isolation/derived-facts.fixtures.ts"

/** A role that reads a stored derived relation in full through its whole view is proved over that relation's facts. */
export const aRoleReadingAStoredDerivedRelationThroughItsWholeViewIsProvedOverItsFacts =
	property.exhaust(finite(levelGen), {
		box: "one role holding T and U whole, whose change member reads at a package Rows, a stored derived relation joining them it holds no entry of, declared in the login's level or the level beneath",
		needs: {},
		situations: ["the login's level", "the level beneath"] satisfies ReadonlyArray<Reached<Level>>,
		check: (_, c: Case<Level>) => (level: Level) =>
			Effect.sync(() => {
				c.note(level)
				const login = derivedLoginOf(level)
				const writer = login.named.roles[0]
				assert.deepEqual(
					writer?.owned.wholeDerived,
					["Rows"],
					"the writer reads Rows in full, holding no entry of it"
				)
				assert.ok(
					Arr.some(login.artifacts.checked.derived, (d) => d.name === "Rows"),
					"Rows is stored"
				)
				const members = compiledMembers(login)
				const rowsReads = Arr.flatMap(members, ({ facts }) =>
					Arr.flatMap(facts, (f) =>
						Arr.flatMap(f.statements, (s) =>
							Arr.flatMap([s, ...s.ctes], (body) =>
								Arr.filter(body.reads, (r) => r.relation === "Rows")
							)
						)
					)
				)
				assert.ok(rowsReads.length > 0, `the member reads Rows (${level})`)
				for (const read of rowsReads) {
					assert.equal(
						Arr.findFirst(read.bound, (b) => b.field === "package").pipe(
							Option.map((b) => b.by.kind),
							Option.getOrUndefined
						),
						"param",
						`each read of Rows binds its package to the call's parameter, as its statement states (${level})`
					)
				}
				for (const { role, member, entry } of members) {
					assert.deepEqual(
						entry.compiled.locks.faults,
						[],
						`${role}.${member} (${level}): proved with no fault, where it faults ${Formatter.format(entry.compiled.locks.faults)}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "every view a role reads through stated to the borrow rules as its relation, a stored derived relation's whole view among them, and the member proved with no fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\t\t...artifacts.checked.derived.map((a) => a.name),\n",
				replacement:
					'\t\t...artifacts.checked.derived.filter((a) => a.name !== "Rows").map((a) => a.name),\n',
				why: "The extractor resolves no table of a stored derived relation the role holds no entry of: the read of Rows reads its table, a table the installation states no fact of, and the member faults `facts`, as qti-pie's result_runner was refused by 54 when it read Rows through a whole view the extractor resolved nowhere; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original:
					"\tfor (const a of artifacts.checked.derived) {\n\t\tfor (const c of a.heading) {\n",
				replacement:
					"\tfor (const a of artifacts.checked.derived) {\n\t\tfor (const c of a.heading.slice(a.heading.length)) {\n",
				why: "The extractor names no field of a stored derived relation's table, as before: `package = $1`, stated on Rows's read, binds nothing, so the read binds no group and the borrow checker sees a read of a unit binding no unit key (qti-pie's ledger: 118 of its 485 such reads, every read of TestMember, the Declaration and Walk relations); the property fails."
			}
		]
	})
