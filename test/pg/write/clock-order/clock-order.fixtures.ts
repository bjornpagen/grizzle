/**
 * What clock-order.test.ts installs: under the unit U over (a, a text of at most 8 bytes; b, a natural), Ab keyed (a, b, at) and Ba keyed (b, a, at), `at` a
 * clock of U's scope in each, a relation keying U's heading in its own order and one keying it in the other; the role
 * `filer`, which inserts both; and its workload, `file`, the insert of rows of both with their instants left out.
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { instant, natural } from "#compiler/public/fields.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** The installation under the schema name `name`. */
export const ordersAt = (name: string) => {
	const Code = str.bytes(8)
	const Ab = relation("Ab", { a: Code, b: natural, at: instant }, ["a", "b", "at"])
	const Ba = relation("Ba", { a: Code, b: natural, at: instant }, ["b", "a", "at"])
	const base = schema(
		name,
		[Ab, Ba],
		[unit("U", { a: Code, b: natural }), mutable(Ab), mutable(Ba)]
	)
	const filer = role(
		base,
		"filer",
		{ Ab, Ba },
		{ writes: { Ab: "insert", Ba: "insert" }, contexts: [], scope: {} }
	)
	return {
		Ab,
		Ba,
		base,
		login: login(base, "orders", [filer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(filer, {
					file: ChangeSet.empty(filer).insert(filer.relations.Ab, []).insert(filer.relations.Ba, [])
				})
			]
		})
	}
}

export const ordersTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "clock order",
	stored: [],
	live: [],
	options: {
		label: "orders",
		first: (name) => {
			const s = ordersAt(name)
			return { schema: s.base, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
