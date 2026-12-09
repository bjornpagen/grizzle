/** What law-column-swaps.test.ts reads: two counted families over one member, and the draft of a declared swap of
 * their fields. */

import { Array as Arr, Option } from "effect"
import type { Declarations, Rename } from "#compiler/deploy/diff/plan.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { counted, f, fin, on, relation, type SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	asDrafted,
	compile,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations,
	stepsOf
} from "#test/support/migrate/kit.ts"
import { statementsOf } from "#test/unit/deploy/renames.fixtures.ts"

/**
 * The schema at both versions: Owner, an id and two drawn counts, na and nb, and Member, an id and two owners, ga and
 * gb, each the group of a counted family over Member, ga's counted by na and gb's by nb. The two families are alike but
 * for their names, so each law column of one is named by its statement as the other's is, but for the fields it names.
 */
const desc: SchemaDesc = {
	name: "Swapped",
	relations: [
		relation("Owner", { id: f.integer, na: f.drawn, nb: f.drawn }, ["id"]),
		relation("Member", { member: f.integer, ga: f.integer, gb: f.integer }, ["member"])
	],
	statements: [
		counted(on("Member", ["ga"]), fin("Owner", "na")),
		counted(on("Member", ["gb"]), fin("Owner", "nb"))
	],
	bases: []
}

/** A field's rename on `relation`, from `from` to `to`. */
const fieldRename = (relation: string, from: string, to: string): Rename => ({
	kind: "field",
	from: { kind: "field", relation: parsedName(relation), field: parsedName(from) },
	to: { kind: "field", relation: parsedName(relation), field: parsedName(to) }
})

/** Whether the second version keeps every field's name, or swaps ga with gb and na with nb, every rename declared. */
export const swapKinds = ["kept", "swapped"] as const

export type SwapKind = (typeof swapKinds)[number]

const declarationsOf = (kind: SwapKind): Declarations =>
	kind === "kept"
		? noDeclarations
		: {
				writes: [],
				renames: [
					fieldRename("Member", "ga", "gb"),
					fieldRename("Member", "gb", "ga"),
					fieldRename("Owner", "na", "nb"),
					fieldRename("Owner", "nb", "na")
				],
				drops: []
			}

/** The renames of Member's columns `statements` run, each previous column to its last name, a chain through an aside
 * name followed: what each column the migration keeps is called after it. */
export const columnRenames = (
	statements: ReadonlyArray<SqlStatement>,
	table: string
): ReadonlyMap<string, string> => {
	const out = new Map<string, string>()
	for (const st of statements) {
		if (st.kind !== "renameColumn" || st.table.name !== table) {
			continue
		}
		const origin = Arr.findFirst([...out], ([, now]) => now === st.from).pipe(
			Option.match({ onNone: () => st.from, onSome: ([from]) => from })
		)
		out.set(origin, st.to)
	}
	return out
}

/** The draft from the schema's first version to its second as `kind` declares it: its statements, and the law columns
 * of Member's table the first version installs, by name. */
export const swapDraft = (
	kind: SwapKind
): {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly table: string
	readonly lawColumns: ReadonlyArray<string>
} => {
	const installation = compile(desc, asDrafted)
	const { snapshot } = succeeded(
		generate({
			installation,
			ordinal: draftedAt(1),
			previous: fromEmpty,
			declared: noDeclarations,
			name: "installed"
		})
	)
	const steps = stepsOf(
		succeeded(
			generate({
				installation: compile(desc, asDrafted),
				ordinal: draftedAt(2),
				previous: fromSnapshot(snapshot),
				declared: declarationsOf(kind),
				name: "swapped"
			})
		)
	)
	const table = installation.names.relation("Member").name
	const lawColumns = Arr.flatMap(installation.laws.natives, (n) =>
		n.namespace === "column" && n.owner === table ? [n.object.column] : []
	)
	return { statements: statementsOf(steps), table, lawColumns }
}
