/** What the property of read-past.test.ts reads: its schema, its queries and the run of each pass by pass. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import type { CertificateRule } from "#compiler/ir/certificate.ts"
import { makePassContext } from "#compiler/ir/pass.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import { queryEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { annotatedInput, rewritePasses } from "#compiler/lower/optimize/pipeline.ts"
import { ownSchema, querySchema } from "#compiler/program/compile.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"
import { checkOptions } from "#test/support/policy.ts"
import { runFramed } from "#test/support/unit/lower/rewrite/support.ts"

/** The roster Kind: three handles, the codes of a row's kind and of Mark's fields. */
const Kind = closed.ordered("Kind", ["Open", "Done", "Gone"])

/**
 * A sparse closed relation keyed by a kind: two of Kind's three codes, so its membership is a test of its installed
 * cells; a relation of one fact is that fact's key, stated as constants in the region (closed/index.ts fixedAt).
 */
const Mark = closed.relation(
	"Mark",
	{ k: closedId(Kind), w: closedId(Kind) },
	["k"],
	[
		{ k: "Open", w: "Done" },
		{ k: "Done", w: "Open" }
	]
)

/** The rows a region matches, each of a kind Mark is keyed by. */
const Row = relation("Row", { k: int8, f: int8, c: closedId(Kind) }, ["k"])

/** The schema of Kind, Mark and Row. */
const ReadPast = schema("ReadPast", [Kind, Mark, Row], [])

/** The f of the row at the key `p`, delivered as a key: the sub-read a region binds at its own row's key. */
const atKey = query(ReadPast).rule((r) => {
	const { f } = v(Row, "a")
	return r.match(Row, { k: param("p", Row.fields.k), f }).find({ k: f })
})

/**
 * The rows of a positive f: a chain with a predicate, which fusion (fuse/index.ts) copies into a region matching it, its
 * predicate a filter over the region.
 */
const positive = query(ReadPast).rule((r) => {
	const { k, f } = v(Row, "a")
	return r.match(Row, { k, f }).where(Logic.gt(f, 0n)).find({ k, f })
})

/**
 * What stands beside a row's match in its region that a rewrite takes out of the region to a new cell over it: a row
 * matched at its key alone, which nothing else reads, an existence test (existence/index.ts, R02.semiJoin); Mark matched at
 * the row's kind, a membership test of its installed cells (closed/index.ts, R07.closedMembership); or the chain of positive
 * rows, matched whole, which fusion copies in (R01.fusion).
 */
export type Candidate = "an existence-only occurrence" | "a closed membership" | "a filtered chain"

/** The rule that takes each candidate out of its region. */
export const ruleOf: Readonly<Record<Candidate, CertificateRule>> = {
	"an existence-only occurrence": "R02.semiJoin",
	"a closed membership": "R07.closedMembership",
	"a filtered chain": "R01.fusion"
}

/**
 * Where atKey bound at the row's key is read: matched in the region and refused past it by `r.not` of the same bound
 * sub-read, at the row's key, the anti-join over the region binding the row's key where it reads it (NAME-CLASH-BOOL's
 * shape: the one correlated node read in the region and past it); matched in the region alone; or refused past it alone.
 */
type Sharing = "in the region and past it" | "in the region alone" | "past the region alone"

/** Each candidate beside the sub-read read each way. */
export const shapes: Gen<readonly [Candidate, Sharing]> = (source) =>
	[
		source.draw(
			element<Candidate>([
				"an existence-only occurrence",
				"a closed membership",
				"a filtered chain"
			])
		),
		source.draw(
			element<Sharing>([
				"in the region and past it",
				"in the region alone",
				"past the region alone"
			])
		)
	] as const

/** The row's key of each row matched beside `candidate`, atKey bound at it read as `sharing` says. */
export const readPast = (candidate: Candidate, sharing: Sharing) => {
	switch (candidate) {
		case "an existence-only occurrence":
			return existenceOnly(sharing)
		case "a closed membership":
			return membership(sharing)
		case "a filtered chain":
			return filtered(sharing)
	}
}

/** A row beside another matched at its key alone, atKey read as `sharing` says. */
const existenceOnly = (sharing: Sharing) =>
	query(ReadPast).rule((r) => {
		const row = v(Row, "row")
		const other = v(Row, "other")
		const bound = atKey.bind({ p: row.k })
		const sub = v(bound, "sub")
		switch (sharing) {
			case "in the region and past it":
				return r
					.match(Row, { k: row.k })
					.match(bound, { k: sub.k })
					.match(Row, { k: other.k })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
			case "in the region alone":
				return r
					.match(Row, { k: row.k })
					.match(bound, { k: sub.k })
					.match(Row, { k: other.k })
					.find({ out: row.k })
			case "past the region alone":
				return r
					.match(Row, { k: row.k })
					.match(Row, { k: other.k })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
		}
	})

/** A row beside Mark at its kind, atKey read as `sharing` says. */
const membership = (sharing: Sharing) =>
	query(ReadPast).rule((r) => {
		const row = v(Row, "row")
		const bound = atKey.bind({ p: row.k })
		const sub = v(bound, "sub")
		switch (sharing) {
			case "in the region and past it":
				return r
					.match(Row, { k: row.k, c: row.c })
					.match(bound, { k: sub.k })
					.match(Mark, { k: row.c })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
			case "in the region alone":
				return r
					.match(Row, { k: row.k, c: row.c })
					.match(bound, { k: sub.k })
					.match(Mark, { k: row.c })
					.find({ out: row.k })
			case "past the region alone":
				return r
					.match(Row, { k: row.k, c: row.c })
					.match(Mark, { k: row.c })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
		}
	})

/** A row beside the chain of positive rows, atKey read as `sharing` says. */
const filtered = (sharing: Sharing) =>
	query(ReadPast).rule((r) => {
		const row = v(Row, "row")
		const chain = v(positive, "chain")
		const bound = atKey.bind({ p: row.k })
		const sub = v(bound, "sub")
		switch (sharing) {
			case "in the region and past it":
				return r
					.match(Row, { k: row.k })
					.match(bound, { k: sub.k })
					.match(positive, { k: chain.k, f: chain.f })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
			case "in the region alone":
				return r
					.match(Row, { k: row.k })
					.match(bound, { k: sub.k })
					.match(positive, { k: chain.k, f: chain.f })
					.find({ out: row.k })
			case "past the region alone":
				return r
					.match(Row, { k: row.k })
					.match(positive, { k: chain.k, f: chain.f })
					.where(r.not(bound, { k: row.k }))
					.find({ out: row.k })
		}
	})

/** The artifacts of ReadPast, compiled once. */
const artifacts = succeeded(testArtifacts(ReadPast, testCompile))

/**
 * The rules the rewrite pipeline fires over `read`, checked as a query's compile checks it and run pass by pass in a
 * snapshot (support.ts runFramed), the DAG each pass hands on validated: a pass that leaves a column read where nothing
 * binds it fails where it ran.
 */
export const rulesFired = (read: unknown): ReadonlyArray<CertificateRule> => {
	const { source } = succeeded(
		Result.flatMap(queryInput(read), (parsed) => querySchema(parsed, ownSchema))
	)
	const checked = succeeded(checkQuery(artifacts.checked, source.desc, checkOptions("query")))
	const ctx = makePassContext({ evidenceContext: "snapshot", catalog: evidenceCatalog(artifacts) })
	const ran = succeeded(
		Result.flatMap(
			annotatedInput(checked, new SharedAnalyses(queryEvidence, () => true)),
			(annotated) => runFramed(annotated.query, rewritePasses(annotated.analyses), ctx)
		)
	)
	return Arr.map(ran.certificates, (c) => c.rule)
}
