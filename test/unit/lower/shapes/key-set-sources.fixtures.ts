/** What key-set-sources.test.ts reads: its schema, its box and the cores of a case's optimized statement. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { SelectCore } from "#compiler/sql/ast.ts"
import { identityHooks, transformSelect } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

/**
 * Accounts, each of one region; their transactions, keyed by account and number; holdings, one per account and person;
 * and grants of an account to a person, one per account, person and date.
 */
const Account = relation("Account", { id: int4, region: int4 }, ["id"])
const Tx = relation("Tx", { account: int4, n: int4, amount: int4 }, ["account", "n"])
const Holding = relation("Holding", { account: int4, person: int4, since: int4 }, [
	"account",
	"person"
])
const Grant = relation("Grant", { account: int4, person: int4, since: int4 }, [
	"account",
	"person",
	"since"
])
const Ledger = schema("KeySetSources", [Account, Tx, Holding, Grant], [])

/** How many transactions each account holds: a fold of Tx by account, which a read at some accounts reads at their key set. */
const counts = query(Ledger).rule((r) => {
	const { account, n, amount } = v(Tx, "tx")
	return r.match(Tx, { account, n, amount }).find({ account, k: r.count() })
})

/**
 * A read whose plan computes a node at a key set of accounts: the fold of counts read at the accounts of the asked
 * region, a semi-join they drive (lower/shapes/semi-join drivenSemiJoin, its keys the right side's rows the physical
 * analysis keys, shapes/index.ts rowKeysOf), or at the accounts the asked person holds or is granted, beside each
 * holding or grant, the fold computed at a key set of the statement (lower/shapes/share/keyed.ts #keySetCte, the set's
 * source read at the person and keyed by #sourceKeys), the person a variable the read equates to its parameter or
 * the parameter itself in the holding's match, a constant of the read no slot binds; and the transactions of a region's accounts or of the accounts
 * granted to a person, a semi-join they drive. A holding is one per account and person, so the accounts one person
 * holds are each one holding; a grant is one per date too, so one account may be granted to a person twice.
 */
export type Read =
	| "a fold read at a region's accounts"
	| "a fold read at the accounts a person holds"
	| "a fold read at the accounts the person its match names holds"
	| "a fold read at the accounts granted to a person"
	| "the transactions of a region's accounts"
	| "the transactions of the accounts granted to a person"

/**
 * Whether the rows a read's key set reads hold each account once: a region's accounts, keyed by id, and a person's
 * holdings, keyed by account and person, do; a person's grants, one per date, may not.
 */
export const keyedSource = (read: Read): boolean =>
	read !== "a fold read at the accounts granted to a person" &&
	read !== "the transactions of the accounts granted to a person"

interface Box {
	readonly read: Read
}

export const boxGen: Gen<Box> = element<Box>([
	{ read: "a fold read at a region's accounts" },
	{ read: "a fold read at the accounts a person holds" },
	{ read: "a fold read at the accounts the person its match names holds" },
	{ read: "a fold read at the accounts granted to a person" },
	{ read: "the transactions of a region's accounts" },
	{ read: "the transactions of the accounts granted to a person" }
])

const queryOf = (read: Read) => {
	switch (read) {
		case "a fold read at a region's accounts":
			return query(Ledger).rule((r) => {
				const { id, region } = v(Account, "a")
				const { k } = v(counts, "c")
				return r
					.match(Account, { id, region })
					.match(counts, { account: id, k })
					.where(Logic.eq(region, param("region", int4)))
					.find({ id, k })
			})
		case "a fold read at the accounts a person holds":
			return query(Ledger).rule((r) => {
				const { account, person, since } = v(Holding, "h")
				const { k } = v(counts, "c")
				return r
					.match(Holding, { account, person, since })
					.match(counts, { account, k })
					.where(Logic.eq(person, param("person", int4)))
					.find({ account, since, k })
			})
		case "a fold read at the accounts the person its match names holds":
			return query(Ledger).rule((r) => {
				const { account, since } = v(Holding, "h")
				const { k } = v(counts, "c")
				return r
					.match(Holding, { account, person: param("person", int4), since })
					.match(counts, { account, k })
					.find({ account, since, k })
			})
		case "a fold read at the accounts granted to a person":
			return query(Ledger).rule((r) => {
				const { account, person, since } = v(Grant, "g")
				const { k } = v(counts, "c")
				return r
					.match(Grant, { account, person, since })
					.match(counts, { account, k })
					.where(Logic.eq(person, param("person", int4)))
					.find({ account, since, k })
			})
		case "the transactions of a region's accounts":
			return query(Ledger).rule((r) => {
				const { account, n, amount } = v(Tx, "tx")
				const { region } = v(Account, "a")
				return r
					.match(Tx, { account, n, amount })
					.match(Account, { id: account, region })
					.where(Logic.eq(region, param("region", int4)))
					.find({ account, n, amount })
			})
		case "the transactions of the accounts granted to a person":
			return query(Ledger).rule((r) => {
				const { account, n, amount } = v(Tx, "tx")
				const { person, since } = v(Grant, "g")
				return r
					.match(Tx, { account, n, amount })
					.match(Grant, { account, person, since })
					.where(Logic.eq(person, param("person", int4)))
					.find({ account, n, amount })
			})
	}
}

/** The case's read compiled: its optimized statement's text, and every core of its AST, at any depth. */
export const compiledOf = (
	read: Read
): { readonly sql: string; readonly cores: ReadonlyArray<SelectCore> } => {
	const template = succeeded(
		compileTemplate(queryOf(read), undefined, testCompile),
		`${read}: the read compiles`
	)
	const cores: Array<SelectCore> = []
	transformSelect(template.run.statement.ast, {
		...identityHooks,
		core: (c) => {
			cores.push(c)
			return c
		}
	})
	return { sql: template.run.statement.sql.text, cores }
}
