/**
 * A crossing's move of a role (`ALTER ROLE :"<from>" RENAME TO :"<to>"`) is filled with its `from` in the role space
 * the database holds the record's roles in and its `to` in the connection's (adapter/migrate/input.ts filledAt): where
 * the two fill alike, the role already stands there and the move sends nothing (`same`); where they differ, it is sent.
 * A statement of a folder before the crossing names every role in the former space.
 *
 * - **Property:** each case's statement, read for its variables under the crossing's naming (variablesOf), filled at
 *   its place, is the case's kind of statement with the case's text.
 * - **Oracle:** specification, PostgreSQL's: a role renamed onto its own name is refused (role already exists), so a
 *   move whose two sides name one role sends nothing; a role moved across spaces is renamed by its two full names.
 * - **Features:** a key-equal stem across a space change, a key-equal stem with no space change, a hashed role across a
 *   space change, a renamed stem with no space change, a grant before the crossing.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { filledAt } from "#adapter/migrate/input.ts"
import { prefixedSpaceOf, variablesOf } from "#compiler/plan/migrate.ts"
import type { InstallationNames, RoleSpace } from "#compiler/plan/migration.ts"

/** A role-move case: the statement, the spaces, where it stands, and what it fills to. */
interface MoveCase {
	readonly what: string
	readonly statement: string
	readonly former: RoleSpace
	readonly connection: RoleSpace
	readonly at: "former" | "connection"
	readonly filled: { readonly kind: "send" | "same"; readonly text: string }
}

/** The role space under `prefix`, a prefix the rule admits (prefixedSpaceOf), or a defect of the case table. */
const prefixed = (prefix: string): RoleSpace => {
	const space = prefixedSpaceOf(prefix)
	if (!space.ok) {
		throw new Error(`the case table's prefix ${prefix} is a role prefix`)
	}
	return space.value
}

const cases: Arr.NonEmptyReadonlyArray<MoveCase> = [
	{
		what: "a key-equal stem across a space change",
		statement: 'ALTER ROLE :"qti__reader" RENAME TO :"qti__reader"',
		former: prefixed("timeback"),
		connection: { kind: "stems" },
		at: "connection",
		filled: { kind: "send", text: 'ALTER ROLE "timeback__qti__reader" RENAME TO "qti__reader"' }
	},
	{
		what: "a key-equal stem with no space change",
		statement: 'ALTER ROLE :"qti__reader" RENAME TO :"qti__reader"',
		former: prefixed("timeback"),
		connection: prefixed("timeback"),
		at: "connection",
		filled: {
			kind: "same",
			text: 'ALTER ROLE "timeback__qti__reader" RENAME TO "timeback__qti__reader"'
		}
	},
	{
		what: "a hashed role across a space change",
		statement: 'ALTER ROLE :"__live_45eyaeakup" RENAME TO :"__live_45eyaeakup"',
		former: prefixed("timeback"),
		connection: { kind: "stems" },
		at: "connection",
		filled: {
			kind: "send",
			text: 'ALTER ROLE "timeback____live_45eyaeakup" RENAME TO "__live_45eyaeakup"'
		}
	},
	{
		what: "a renamed stem with no space change",
		statement: 'ALTER ROLE :"timeback_lists__reader" RENAME TO :"qti__reader"',
		former: prefixed("timeback"),
		connection: prefixed("timeback"),
		at: "connection",
		filled: {
			kind: "send",
			text: 'ALTER ROLE "timeback__timeback_lists__reader" RENAME TO "timeback__qti__reader"'
		}
	},
	{
		what: "a grant before the crossing",
		statement: 'GRANT USAGE ON SCHEMA "qti" TO :"timeback_lists__reader"',
		former: prefixed("timeback"),
		connection: { kind: "stems" },
		at: "former",
		filled: {
			kind: "send",
			text: 'GRANT USAGE ON SCHEMA "qti" TO "timeback__timeback_lists__reader"'
		}
	}
]

/** A crossing's role moves fill to a sent rename or to none, as the two spaces say. */
export const aCrossingsRoleMoveSendsARenameAcrossSpacesAndNothingWhereTheRoleAlreadyStands =
	property.exhaust(
		finite((source): MoveCase => source.draw(element(cases))),
		{
			needs: {},
			situations: Arr.map(cases, (m) => m.what),
			check: (_, c: Case<string>) => (m) =>
				Effect.sync(() => {
					c.note(m.what)
					const read = variablesOf(m.statement, { kind: "former", leads: ["timeback_lists"] })
					assert.ok(read.ok, `${m.what}: read for its variables`)
					if (!read.ok) {
						return
					}
					const names: InstallationNames = { database: "qti", roles: m.connection }
					const filled = filledAt(read.value, names, m.former, m.at)
					assert.ok(Result.isSuccess(filled), `${m.what}: filled`)
					if (Result.isSuccess(filled)) {
						assert.equal(filled.success.kind, m.filled.kind, `${m.what}: ${m.filled.kind}`)
						const text: string = filled.success.text
						assert.equal(text, m.filled.text, `${m.what}: its text`)
					}
				}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL: ALTER ROLE ... RENAME refuses a role's own name; a role moved across spaces is renamed by its two full names"
			},
			box: "a key-equal stem and a hashed role across a space change, a key-equal stem and a renamed stem within one, a grant before the crossing",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/input.ts",
					original: "\t\tfrom.value === to.value\n",
					replacement: "\t\tfalse\n",
					why: "A move onto the role's own name is sent: PostgreSQL refuses it (role already exists), and every adoption without a space change dies at the crossing's first kept role."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/input.ts",
					original:
						"\tconst from = fillStatement([move.from], { ...names, roles: space }, bound)\n",
					replacement: "\tconst from = fillStatement([move.from], names, bound)\n",
					why: "A move's `from` filled in the connection's space: a role the database holds under the former prefix is named where it does not stand (42704, 11's statement 110)."
				}
			]
		}
	)
