/**
 * A whole deletion states each field its call equates to a literal by the literal's canonical text (core/certificate.ts
 * EqualedField, program/isolation/borrows.ts equaledFields), the text the borrow rules compare one call's fields by
 * (analysis/isolation/borrows.ts covered) and the snapshot records (deploy/snapshot/build.ts writtenByForm). It stated
 * a literal by its JSON text, which no bigint has: a deleteWhere at an int8, a numeric or a money literal, each held
 * with a bigint, crashed the installation's writes with a TypeError (Do not know how to serialize a BigInt), so
 * generate of any app whose ChangeSet deletes so crashed (census FOUND.md, ORACLE-GEN seed s2 run 23). A deleteWhere
 * equates a field to a literal only of a head's values, a scalar, a numeric or a money (types/changeset EqualedTo).
 *
 * The box: Item(id int4, n4 int4, n8 int8, m8 int8, amount numeric, price money, label text, flag bool) keyed (id), open in its unit Item at id, written by one role whose one member deletes Item at the call's id and at the
 * case's literal, the login compiled as generate compiles it.
 *
 * Oracle: the canonical texts spelled out: the call's id `:id`, and each literal field `literal ` and its text: an int4
 * 5 `5`, a bool `true`, a text `"a"`, a text `~x` `"~~x"` (a tilde doubled, so no text reads as a tagged value), an int8
 * 5 `"~n:5"`, two int8 fields at 5 that one text each, a numeric 1.5 `"~d:1.5"`, a money of 150 minor units `"~m:150"`;
 * Item served by that one whole deletion, with no other relation, and by no insert or update.
 *
 * Features: each literal.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type EqualedField } from "#compiler/core/certificate.ts"
import { installationWrites } from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { bool, int4, int8, Money, money, Numeric, numeric } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin } from "#test/support/change-login.ts"

/** The literal a case's deletion equates a field of Item to. */
type Literal =
	| "an int4"
	| "a bool"
	| "a text"
	| "a text beginning with a tilde"
	| "an int8"
	| "two int8 fields at one value"
	| "a numeric"
	| "a money"

const LITERALS = [
	"an int4",
	"a bool",
	"a text",
	"a text beginning with a tilde",
	"an int8",
	"two int8 fields at one value",
	"a numeric",
	"a money"
] as const satisfies ReadonlyArray<Literal>

const Item = relation(
	"Item",
	{
		id: int4,
		n4: int4,
		n8: int8,
		m8: int8,
		amount: numeric,
		price: money,
		label: str.regex("^.*$", "su"),
		flag: bool
	},
	["id"]
)

/** Item open in its unit, keyed by id. */
const Items = schema(
	"EqualedLiterals",
	[Item],
	[unit("Item", { id: int4 }, "keyed"), mutable(Item)]
)

/** The case's login: one role, its one member deleting Item at the call's id and at the case's literal. */
const loginOf = (literal: Literal) => {
	const writer = role(
		Items,
		"writer",
		{ Item },
		{ writes: { Item: "write" }, contexts: [], scope: {} }
	)
	const empty = ChangeSet.empty(writer)
	const id = param("id", int4)
	const clear = (() => {
		switch (literal) {
			case "an int4":
				return empty.deleteWhere({ Item: { id, n4: 5 } })
			case "a bool":
				return empty.deleteWhere({ Item: { id, flag: true } })
			case "a text":
				return empty.deleteWhere({ Item: { id, label: "a" } })
			case "a text beginning with a tilde":
				return empty.deleteWhere({ Item: { id, label: "~x" } })
			case "an int8":
				return empty.deleteWhere({ Item: { id, n8: 5n } })
			case "two int8 fields at one value":
				return empty.deleteWhere({ Item: { id, n8: 5n, m8: 5n } })
			case "a numeric":
				return empty.deleteWhere({ Item: { id, amount: Numeric.of("1.5") } })
			case "a money":
				return empty.deleteWhere({ Item: { id, price: Money.of(150n) } })
		}
	})()
	return changeLogin(
		login(Items, "app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(writer, { clear })]
		})
	)
}

/** The fields the case's deletion states, in field order, each by its text spelled out. */
const fieldsOf = (literal: Literal): NonEmptyReadonlyArray<EqualedField> => {
	const id = { field: "id", value: ":id" }
	switch (literal) {
		case "an int4":
			return [id, { field: "n4", value: "literal 5" }]
		case "a bool":
			return [{ field: "flag", value: "literal true" }, id]
		case "a text":
			return [id, { field: "label", value: 'literal "a"' }]
		case "a text beginning with a tilde":
			return [id, { field: "label", value: 'literal "~~x"' }]
		case "an int8":
			return [id, { field: "n8", value: 'literal "~n:5"' }]
		case "two int8 fields at one value":
			return [
				id,
				{ field: "m8", value: 'literal "~n:5"' },
				{ field: "n8", value: 'literal "~n:5"' }
			]
		case "a numeric":
			return [{ field: "amount", value: 'literal "~d:1.5"' }, id]
		case "a money":
			return [id, { field: "price", value: 'literal "~m:150"' }]
	}
}

/** A whole deletion states each literal field by the literal's canonical text, a bigint's among them. */
export const aWholeDeletionStatesEachLiteralByItsCanonicalText = property.exhaust(
	finite((source): Literal => source.draw(element(LITERALS))),
	{
		box: "Item(id, n4 int4, n8 int8, m8 int8, amount numeric, price money, label text, flag bool) keyed (id), open in unit Item at id, deleted by one member at the call's id and the case's literal",
		needs: {},
		situations: LITERALS satisfies ReadonlyArray<Reached<Literal>>,
		check: (_, c: Case<Literal>) => (literal: Literal) =>
			Effect.sync(() => {
				c.note(literal)
				const changes = loginOf(literal)
				const writes = succeeded(
					installationWrites(changes.artifacts, [changes]),
					"the login's writes"
				)
				assert.deepEqual(
					Arr.map(writes, (w) => ({ relation: w.relation, by: w.by })),
					[
						{
							relation: "Item",
							by: {
								kind: "served",
								inserts: false,
								updates: false,
								deletes: [{ kind: "whole", fields: fieldsOf(literal), with: [] }],
								grouped: []
							}
						}
					],
					`${literal}: how the installation's calls write Item`
				)
			}),
		oracle: {
			kind: "specification",
			name: "each literal field stated `literal ` and the literal's canonical text, spelled out per literal; the call's id `:id`"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: `\t\t\tvalue: e.kind === "param" ? \`:\${e.name}\` : \`literal \${canonicalTextOf(e.value)}\`\n`,
				replacement: `\t\t\tvalue: e.kind === "param" ? \`:\${e.name}\` : \`literal \${JSON.stringify(e.value)}\`\n`,
				why: 'A literal is stated by its JSON text, as before: the int8, numeric and money literals, each held with a bigint, crash the installation\'s writes (TypeError: Do not know how to serialize a BigInt), and the text `~x` is stated `"~x"`; the property fails.'
			}
		]
	}
)
