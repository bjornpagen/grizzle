/**
 * The installation's secret: its table (sql/ast.ts CreateSecret, identity.judgeSecret), one draw of the installation's,
 * owner-only, of which the prefix of the names of the installation's own settings is `'grizzle.j'` and the hex of its
 * first 16 bytes (`prefixAt`): the rule judge's settings (physical/ddl/rules.ts JudgeSettings) and a load's mark
 * (physical/ddl/load-apply.ts). Each statement that names a setting reads the secret's one row itself, at its tuple id
 * (`secretRow`), one heap fetch, never a scan of the table: a function's read of the prefix into its variable, and a
 * netting's claim of its captures' rows (deltas.ts CapturedRows). No function stands between the statement and the
 * secret, so a session compiles and plans no body of its own for the prefix: the statement that reads it is the one
 * plan.
 *
 * So no login can name a setting of the installation's: a placeholder setting is listed in neither pg_settings nor
 * pg_show_all_settings, a login cannot read the secret (42501), and no plan holds the prefix, which a statement computes
 * from the secret's row as it runs and only a variable of a function of the installation's holds, every expression
 * naming a setting by that variable a simple expression of PL/pgSQL, which it plans with no variable's value, so none
 * reads, sets or forges one. The secret is drawn once, by the migration that first creates it, and never replaced
 * (deploy/diff/diff.ts, `secret`), so the prefix is one for the installation's life. The installation creates it once,
 * where the first of its readers asks for it (InstallBuilder `secret`), and none where nothing reads it.
 *
 * @module
 */
import { identity } from "#compiler/core/identity.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import { type Expr, type FromSource, type ObjectName, secretColumn } from "#compiler/sql/ast.ts"
import { binary, call, col, eq, lit, objectName, secretCreated, types } from "#compiler/sql/build.ts"

/** The installation's secret: its table, and the object every reader of it is created after. */
export interface InstallationSecret {
	readonly secret: ObjectName
	readonly node: Node<"structure">
}

/**
 * The tuple id of a secret's one row (sql/ast.ts CreateSecret): the first item of its table's first page, where its
 * CREATE TABLE ... AS writes the one row it draws into the empty table, and where it stands for the table's life, since
 * no statement updates or deletes it, and a rewrite of the table or a dump's COPY writes it there again, alone.
 */
const secretRow: Expr = lit.text("(0,1)", types.tid)

/** The installation's secret, created (the module's doc): read through InstallBuilder `secret`, which creates it once. */
export const addSecret = (b: InstallBuilder): InstallationSecret => {
	const secretIdent = identity.judgeSecret()
	const secret = objectName(b.schema, b.name(secretIdent))
	const node = b.add(
		{
			kind: "secret",
			ident: b.qualified("table", secretIdent),
			ddl: [
				...secretCreated(secret),
				revokedFromPublic(["ALL"], { kind: "TABLE", names: [secret] })
			],
			reasons: [enforcement("the names of the installation's own settings: the rule judge's and a load's mark")],
			phase: "structure"
		},
		[b.schemaNode]
	)
	return { secret, node }
}

/** The secret's table `secret` read under `alias`, at its one row (`secretRowAt`). */
export const secretRead = (secret: ObjectName, alias: string): FromSource => ({
	kind: "table",
	table: secret,
	alias
})

/** That the secret read under `alias` stands at its one row, by its tuple id (`secretRow`): one heap fetch. */
export const secretRowAt = (alias: string): Expr => eq(col(alias, "ctid"), secretRow)

/**
 * The installation's prefix off the secret read under `alias` (`secretRead`): `'grizzle.j'` and the hex of its first 16
 * bytes, a value its statement computes as it runs, never a constant of its plan.
 */
export const prefixAt = (alias: string): Expr =>
	binary(
		"||",
		lit.text("grizzle.j", types.text),
		call("encode", [
			call("substring", [
				col(alias, secretColumn),
				lit.int(1, types.integer),
				lit.int(16, types.integer)
			]),
			lit.text("hex", types.text)
		])
	)
