/** What the properties of transform.test.ts read: its spaces, models and helpers. */

import { String as Str } from "effect"
import type { Expr, SqlStatement } from "#compiler/sql/ast.ts"
import {
	arrays,
	col,
	lit,
	namedType,
	param,
	positionalValue,
	provedCore,
	select,
	target,
	types
} from "#compiler/sql/build.ts"
import {
	identityHooks,
	inertVisitor,
	transformStatement,
	visitSelect
} from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"

/** Whether an expression is a leaf: a literal, a column or a parameter. */
const isLeaf = (e: Expr): boolean =>
	e.kind === "literal" || e.kind === "column" || e.kind === "param"

/** The leaves of a statement in traversal order: the visitor's for a query, the rewrite's own for any other kind. */
export const leaves = (s: SqlStatement): ReadonlyArray<Expr> => {
	const out: Array<Expr> = []
	if (s.kind === "select") {
		visitSelect(s, { ...inertVisitor, expr: (e) => (isLeaf(e) ? void out.push(e) : undefined) })
	} else {
		transformStatement(s, {
			...identityHooks,
			expr: (e) => {
				if (isLeaf(e)) {
					out.push(e)
				}
				return e
			}
		})
	}
	return out
}

/** The literal a rewrite puts at the one leaf it changes. */
export const marker = lit.text("rewritten", types.text)

/** Each name-bearing statement form of the names property: what it names, and the parameters a Bind of it supplies. */
export interface NamedStatement {
	readonly form: NamedForm
	readonly statement: SqlStatement
	readonly binds: number
}

export const namedForms = [
	"an INSERT's ON CONFLICT ON CONSTRAINT",
	"a RENAME's new name",
	"a function's RENAME's new name",
	"a relation input's domain check",
	"an added CHECK constraint",
	"a constant's arguments"
] as const

export type NamedForm = (typeof namedForms)[number]

/** The installation schema the statements name their types in. */
const schemaTypes = installedTypes("s")

/** A statement of each name-bearing form, every name it holds spelled `old_<name>`. */
export const namedStatements: readonly [NamedStatement, ...Array<NamedStatement>] = [
	{
		form: "an INSERT's ON CONFLICT ON CONSTRAINT",
		statement: {
			kind: "insert",
			with: undefined,
			table: { schema: "s", name: "old_t" },
			alias: undefined,
			columns: ["c"],
			source: { kind: "values", rows: [[lit.int(1, types.integer)]] },
			onConflict: { kind: "constraint", constraint: "old_k", action: { kind: "doNothing" } },
			returning: []
		},
		binds: 0
	},
	{
		form: "a RENAME's new name",
		statement: {
			kind: "rename",
			object: "TABLE",
			name: { schema: "s", name: "old_t" },
			to: "old_u"
		},
		binds: 0
	},
	{
		form: "a function's RENAME's new name",
		statement: {
			kind: "rename",
			object: "FUNCTION",
			name: { schema: "s", name: "old_f" },
			args: [namedType(schemaTypes, "old_d", [])],
			to: "old_g"
		},
		binds: 0
	},
	{
		form: "a relation input's domain check",
		statement: select(
			provedCore(
				"keyed",
				[target(col("a", "c"))],
				[
					arrays(
						{
							kind: "columns",
							columns: [
								{
									definition: { name: "c", type: types.text, collation: undefined },
									array: positionalValue(1),
									check: { kind: "domain", domain: namedType(schemaTypes, "old_d", []) }
								}
							],
							ordinal: undefined
						},
						"a"
					)
				],
				undefined
			)
		),
		binds: 1
	},
	{
		form: "an added CHECK constraint",
		statement: {
			kind: "alterTable",
			table: { schema: "s", name: "old_t" },
			actions: [
				{
					kind: "addConstraint",
					constraint: { kind: "check", name: "old_k", predicate: lit.bool(true) },
					notValid: false
				}
			]
		},
		binds: 0
	},
	{
		form: "a constant's arguments",
		statement: {
			kind: "createConstant",
			language: "sql",
			name: { schema: "s", name: "old_f" },
			params: [{ name: "x", type: types.integer }],
			returns: types.integer,
			body: param(1, types.integer)
		},
		binds: 0
	}
]

/** `old_<name>` as `new_<name>`, any other name kept. */
const renamed = (name: string): string => Str.replace("old_", "new_")(name)

/**
 * A statement with every name it holds renamed (`renamed`), through each name hook, and the constraint names the
 * constraint hook was asked for, in order.
 */
export const everyNameRenamed = (
	s: SqlStatement
): { readonly statement: SqlStatement; readonly constraints: ReadonlyArray<string> } => {
	const constraints: Array<string> = []
	const statement = transformStatement(s, {
		...identityHooks,
		objectName: (name) => ({ ...name, name: renamed(name.name) }),
		constraintName: (_table, name) => {
			constraints.push(name)
			return renamed(name)
		},
		typeRef: (type) => (type.kind === "named" ? { ...type, name: renamed(type.name) } : type)
	})
	return { statement, constraints }
}
