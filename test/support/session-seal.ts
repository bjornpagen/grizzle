import { Array as Arr, Effect, Record as Rec } from "effect"
import type { ServerError } from "#adapter/errors/failures.ts"
import { type ApartFailure, oneShotStatement, rowsAlone, unbounded } from "#adapter/wire/batch.ts"
import {
	type SealedSession,
	type Session,
	sessionSecret,
	unsettled
} from "#adapter/wire/session.ts"
import { textArrayParam } from "#compiler/codec/recordset.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { claimSetting } from "#compiler/core/parameters.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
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
import type { ServedSeal } from "#compiler/plan/serve.ts"
import { printStatement } from "#compiler/sql/print.ts"
/**
 * The session functions of an installation (engine physical/ddl/session.ts), as a test installs them in a schema of its
 * own, beside a bare login no installation holds, so a pool over it seals its sessions at their first lease as a
 * served login's pool does (adapter wire/pool.ts firstRead), and the seal statement such a pool sends.
 */
import { testTransactionTimeout } from "#test/support/deadline.ts"
import { testSql } from "#test/support/sql.ts"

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

/** A transition read that proves no transition, one count of nothing: the pools these seals serve meet no migration. */
const noTransition = testSql("SELECT '0'::text")

/**
 * The seal of the session functions in `schema` as a pool sends it (deploy/ledger/ledger.ts LedgerStatements seal and
 * sealPlaced).
 */
export const sealText = (schema: string): ServedSeal => {
	const statements = ledgerStatements(schema)
	if (!statements.ok) {
		const error: CompileError = statements.error
		throw new Error(`the ledger statements of ${schema}: ${error.message}`)
	}
	return {
		call: statements.value.seal.text,
		placed: statements.value.sealPlaced.text,
		transition: noTransition
	}
}

/**
 * `session` sealed by the session functions in `schema`, as its pool would seal it at its first lease: the seal run
 * alone on it, its one row's text the secret.
 */
export const sealSession = <S extends Session>(
	session: S,
	schema: string
): Effect.Effect<S & SealedSession, ApartFailure | ServerError> =>
	Effect.map(
		rowsAlone(session, oneShotStatement(sealText(schema).call, []), unbounded),
		(rows) => ({
			...session,
			secret: sessionSecret(String(rows[0]?.[0])),
			transactionTimeout: testTransactionTimeout,
			settle: unsettled
		})
	)

/**
 * The statement a test's own session states its transaction's claims by, `document`, as the session's sealer and as a Db's
 * prologue enters them: the seal of `schema`'s session functions and the entry under its secret, then each claim of
 * the document entered for the statements a Db sends (engine core/parameters.ts claimSetting), in one statement, so a
 * session sealed in a transaction the case rolls back is unsealed again at its end, its row of the sealed sessions
 * rolled back with it. The document holds every context the statements read, each member an object of strings.
 */
export const sealedEntrySql = (
	schema: string,
	document: Readonly<Record<string, Readonly<Record<string, string>>>>
): string => {
	const at = quoteIdent(schema)
	const object = (members: ReadonlyArray<readonly [string, string]>): string =>
		`{${Arr.join(
			Arr.map(members, ([key, json]) => `${jsonText(key)}:${json}`),
			","
		)}}`
	const text = object(
		Arr.map(Rec.toEntries(document), ([context, fact]) => [
			context,
			object(Arr.map(Rec.toEntries(fact), ([field, claim]) => [field, jsonText(claim)]))
		])
	)
	const entered = Arr.flatMap(Rec.toEntries(document), ([context, fact]) =>
		Arr.map(
			Rec.toEntries(fact),
			([field, claim]) =>
				`pg_catalog.set_config(${quoteString(claimSetting(context, field))}, ${quoteString(textArrayParam([claim]))}, true)`
		)
	)
	const entry = `${at}.${quoteIdent(claimsEntryName)}(${at}.${quoteIdent(sessionSealName)}(), ${quoteString(text)}::pg_catalog.text)`
	return `SELECT ${Arr.join([entry, ...entered], ", ")}`
}
