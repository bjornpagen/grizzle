/** What the properties of sent-text.test.ts read: their spaces and the texts each side gives. */

import * as gCompile from "@bjornpagen/grizzle/compile"
import { boolean, type FiniteSpace, finite, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { key, mutable, on, schema, unit } from "#compiler/public/schema.ts"
import { relationBuilder } from "#compiler/schema/relation.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { projectWrite, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { offlineAdvice, offlineFence, offlineFlight } from "#test/support/offline-flight.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { upTo } from "#test/support/up-to.ts"

/** How many relations the write inserts a fact into, each a part of its single statement. */
export const relations = int(2, 4)

/** A write of sent-text.test.ts's whole-text property: its inserts' relations, and whether it deletes by queries. */
interface Written {
	readonly relations: number
	readonly deletes: boolean
}

/** The whole-text property's space: an insert into two to four relations, with two deletes of D's facts by queries or none. */
export const written: FiniteSpace<Written> = finite((source) => ({
	relations: source.draw(relations),
	deletes: source.draw(boolean)
}))

/** One parted statement of the write, as each side gives its text: the exported assembly's and the runtime's. */
interface SentPair {
	readonly index: number
	readonly exported: { readonly text: string; readonly params: number }
	readonly runtime: { readonly text: string; readonly params: number }
}

/** One parted statement of the write, as its artifact prints it whole and as the runtime sends every unit of it. */
interface WholePair {
	readonly index: number
	readonly whole: string
	readonly sent: string
}

/**
 * One write of `w`: an insert of a fact into each of `w.relations` relations R0..R(n-1), each keyed by its id and keyed
 * again by `ref`, so the write's one statement holds a part per relation; and where `w.deletes`, two deletes of D's
 * facts, each read by a query of one `ref`, D mutable in the unit of its `ref`, which the deletes borrow at the refs they
 * read: one action, an exact delete of their union, whose input its DELETE reads once, by USING, and again at each key
 * it holds among them (write/probe.ts keyedAmong), which the binding states no more where the USING's equalities imply
 * it (sql/bind.ts impliedMembership). Compiled, its servable form, its projection and its flight as an application
 * loads it.
 */
const compiledOf = (w: Written) => {
	const inserted = upTo(w.relations, (i) =>
		relationBuilder(`R${i}`, { id: int4, ref: int4, v: int4 }, ["id"], [])
	)
	const deleted = relationBuilder("D", { ref: int4, id: int4 }, ["ref", "id"], [])
	const wide = schema(
		"Sent",
		[...inserted, deleted],
		[
			unit("Ref", { ref: int4 }, "keyed"),
			mutable(deleted),
			...Arr.map(inserted, (r) => key(on(r, "ref")))
		]
	)
	const artifacts = succeeded(testArtifacts(wide, testCompile))
	const facts = Rec.fromEntries(
		upTo(w.relations, (i) => [`R${i}`, [{ id: 1, ref: 2, v: 3 }]] as const)
	)
	const inserts = ChangeSet.empty(wide).insertAll(facts)
	const ofRef = (at: number) =>
		query(wide).rule((r) => {
			const { ref, id } = v(deleted, "d")
			return r.match(deleted, { ref, id }).where(Logic.eq(ref, at)).find({ ref, id })
		})
	const change = w.deletes ? inserts.delete(deleted, ofRef(2)).delete(deleted, ofRef(3)) : inserts
	const compiled = succeeded(compileWrite(checking(wide), descOf(change), writeOver(artifacts)))
	const servable = servableWrite(compiled)
	return {
		compiled,
		served: projectWrite(servable, offlineAdvice, transactionLocks, "advised", offlineFence),
		flight: offlineFlight(servable, compiled.frontend.codes)
	}
}

/**
 * The parted statements of one insert of a fact into each of `n` relations (compiledOf, no delete): for each, the text
 * and the placeholder count of its every unit assembled by @bjornpagen/grizzle/compile's `assembled` over the served
 * form's units (what a served file decodes to), and of the form the runtime's loaded write sends when every part's
 * needs hold (runtime/write/flight.ts partedFlight `sentFor`), the text a Db prepares and sends on the wire as it stands.
 */
export const sentPairs = (n: number): ReadonlyArray<SentPair> => {
	const { served, flight } = compiledOf({ relations: n, deletes: false })
	return Arr.flatMap(served.statements, (s, index) => {
		const loaded = flight.statements[index]
		if (s.kind !== "parted" || loaded?.kind !== "parted") {
			return []
		}
		const exported = gCompile.assembled(s.form.units, "bound")
		const sent = loaded.form.sentFor(() => true, "bound")
		return sent === undefined
			? []
			: [
					{
						index,
						exported: { text: exported.text, params: exported.params.length },
						runtime: { text: sent.text.sql, params: sent.paramSlots.length }
					}
				]
	})
}

/**
 * The parted statements of the write of `w` (compiledOf): for each, its artifact's text, the print of its whole bound
 * statement (write/program/artifact.ts ArtifactStatement `spec.sql`), and the text the runtime's loaded write sends when
 * every part's needs hold (runtime/write/flight.ts partedFlight `sentFor`). The flight holds the artifact's statements
 * but its read-backs', which their own programs run (write/program/served.ts servedStatements), in order.
 */
export const wholePairs = (w: Written): ReadonlyArray<WholePair> => {
	const { compiled, flight } = compiledOf(w)
	const own = Arr.filter(compiled.artifact.statements, (s) => s.step.kind !== "readBack")
	return Arr.flatMap(flight.statements, (loaded) => {
		const statement = own[loaded.index]
		const sent = loaded.kind === "parted" ? loaded.form.sentFor(() => true, "bound") : undefined
		return statement === undefined || sent === undefined
			? []
			: [{ index: loaded.index, whole: statement.spec.sql, sent: sent.text.sql }]
	})
}
