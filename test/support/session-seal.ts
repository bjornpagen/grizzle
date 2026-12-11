/**
 * The session functions of an installation (engine physical/ddl/session.ts), as a test installs them in a schema of its
 * own, beside a bare login no installation holds, so a pool over it seals its sessions at their first lease as a
 * served login's pool does (adapter wire/pool.ts firstRead), and the seal statement such a pool sends.
 */
import { Array as Arr, Effect } from "effect"
import type { ServerError } from "#adapter/errors/failures.ts"
import { type ApartFailure, oneShotStatement, rowsAlone } from "#adapter/wire/batch.ts"
import { type SealedSession, type Session, sessionSecret } from "#adapter/wire/session.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { ledgerStatements } from "#compiler/deploy/ledger/ledger.ts"
import {
	claimsEntryDdl,
	claimsEntryName,
	claimsReaderDdl,
	claimsReaderName,
	sessionSealDdl,
	sessionSealName,
	sessionsDdl
} from "#compiler/physical/ddl/session.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"

/**
 * The statements that install the sealed sessions' table and the session functions in `schema`, USAGE on the schema and
 * EXECUTE on all three granted to each of `grantees`; the seal as an installation whose advice is pinned drafts it,
 * refusing a session that did not load pg_plan_advice, which every session of the test clusters loads.
 */
export const sessionFunctionsSql = (
	schema: string,
	grantees: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const at = quoteIdent(schema)
	return [
		...Arr.flatMap(
			[
				sessionsDdl(schema),
				sessionSealDdl(schema, "pinned"),
				claimsEntryDdl(schema),
				claimsReaderDdl(schema)
			],
			(ddl) => Arr.map(ddl, printStatement)
		),
		...Arr.map(grantees, (grantee) => `GRANT USAGE ON SCHEMA ${at} TO ${quoteIdent(grantee)}`),
		...Arr.map(
			grantees,
			(grantee) =>
				`GRANT EXECUTE ON FUNCTION ${at}.${quoteIdent(sessionSealName)}(), ${at}.${quoteIdent(claimsEntryName)}(pg_catalog.uuid, pg_catalog.text), ${at}.${quoteIdent(claimsReaderName)}() TO ${quoteIdent(grantee)}`
		)
	]
}

/** The seal statement of the session functions in `schema` (deploy/ledger/ledger.ts LedgerStatements seal). */
export const sealText = (schema: string): EmittedText => {
	const statements = ledgerStatements(schema)
	if (!statements.ok) {
		const error: CompileError = statements.error
		throw new Error(`the ledger statements of ${schema}: ${error.message}`)
	}
	return statements.value.seal.text
}

/**
 * `session` sealed by the session functions in `schema`, as its pool would seal it at its first lease: the seal run
 * alone on it, its one row's text the secret.
 */
export const sealSession = <S extends Session>(
	session: S,
	schema: string
): Effect.Effect<S & SealedSession, ApartFailure | ServerError> =>
	Effect.map(rowsAlone(session, oneShotStatement(sealText(schema), [])), (rows) => ({
		...session,
		secret: sessionSecret(String(rows[0]?.[0]))
	}))

/**
 * The statement a test's own session states its transaction's claims by, `text`, as the session's sealer: the seal of
 * `schema`'s session functions and the entry under its secret, in one statement, so a session sealed in a transaction
 * the case rolls back is unsealed again at its end, its row of the sealed sessions rolled back with it.
 */
export const sealedEntrySql = (schema: string, text: string): string => {
	const at = quoteIdent(schema)
	return `SELECT ${at}.${quoteIdent(claimsEntryName)}(${at}.${quoteIdent(sessionSealName)}(), ${quoteString(text)}::pg_catalog.text)`
}
