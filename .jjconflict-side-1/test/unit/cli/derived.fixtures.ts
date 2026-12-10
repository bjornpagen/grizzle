/** What the properties of derived.test.ts read: its spaces, models and helpers. */

import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { type Need, NeedFailed } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, FileSystem, Order, Record as Rec } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import {
	manifestFileName,
	type SnapshotDerived,
	type SnapshotReport,
	snapshotFileName
} from "#compiler/deploy/snapshot/types.ts"
import { defineConfig } from "#index.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { shopV1 } from "#test/support/pg/cli/fixture.ts"
import { cliOver, configName, offlineOwner, workspace } from "#test/support/pg/cli/support.ts"
import { resealed } from "#test/unit/cli/manifest.fixtures.ts"

/**
 * The facts a committed snapshot records beside its record, outside the fingerprint and under the seal: snapshot.json's
 * derived runtime facts (`derived`, SnapshotDerived), which DbLayer.make reads, and manifest.json's report (`report`,
 * SnapshotReport), which only a reviewer reads.
 */
type Facts = "derived" | "report"

/**
 * How a case makes the draft's recorded facts stale, `of` naming which: the member removed whole (`removed`); its
 * recorded members `left` left out of it, one alone or every one (`leftOut`); or every derived member kept and the
 * closed facts holding a fact of a relation the schema does not declare (`foreign`). Every staling is stale, and is
 * sealed again over the pair it leaves, as a generate of another compile seals what it writes: a staling under the
 * draft's seal is a hand edit, which reads as no snapshot (manifest.test.ts).
 *
 * Each member's absence is decided apart from every other's: DbLayer.make's parse reads each derived member on its own
 * and refuses the first it lacks (deploy/snapshot/served.ts servedDerived), and `grizzle check` holds both to the
 * compile's by canonical equality (deploy/snapshot/build.ts derivedHolds), equal exactly where every member is. So each
 * member left out alone reaches its own reading, and a subset of members reaches none another subset does not: the
 * space is linear in the members, where every subset of them doubled it with each member the format added (6,144 cases
 * at twelve). The one dependency is the foreign fact's on the closed facts it is planted among, so it is drawn where
 * every member is kept.
 */
type Staling =
	| { readonly kind: "removed"; readonly of: Facts }
	| {
			readonly kind: "leftOut"
			readonly of: Facts
			readonly left: Arr.NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "foreign" }

/** The member of `derived` that holds the closed facts, which a foreign fact is planted among. */
const closedMember = "closed"

/**
 * Every staling of `of`'s facts, which record `members` (Staling): the whole member removed, each member left out
 * alone, and every member left out.
 */
const stalingsOf = (
	of: Facts,
	members: Arr.NonEmptyReadonlyArray<string>
): ReadonlyArray<Staling> => [
	{ kind: "removed", of },
	...Arr.map(members, (member): Staling => ({ kind: "leftOut", of, left: [member] })),
	{ kind: "leftOut", of, left: members }
]

/** What a staling leaves of the facts the layer reads, snapshot.json's derived facts alone: whether it records every
 * one of them. */
export const recordsEvery = (staling: Staling): boolean =>
	staling.kind === "foreign" || staling.of === "report"

/** What a staling does, as the search counts it. */
export type Situation =
	| "the derived member removed"
	| "a member left out"
	| "every member left out"
	| "a foreign fact beside every member"
	| "the report removed"
	| "a report member left out"
	| "every report member left out"

/** The situations a staling reaches. */
export const situationsOf = (staling: Staling): ReadonlyArray<Situation> => {
	switch (staling.kind) {
		case "removed":
			return staling.of === "derived" ? ["the derived member removed"] : ["the report removed"]
		case "leftOut": {
			const every = staling.left.length === factsMembers[staling.of].length
			if (staling.of === "derived") {
				return every ? ["a member left out", "every member left out"] : ["a member left out"]
			}
			return every
				? ["a report member left out", "every report member left out"]
				: ["a report member left out"]
		}
		case "foreign":
			return ["a foreign fact beside every member"]
	}
}

const shop = Object.freeze(shopV1("DerivedShop", "none"))
const ident = identifierOf(identity.schema(parsedSchemaName("DerivedShop")))
export const schemaDir = `migrations/${ident}`

export const config = defineConfig({
	installations: () => Promise.resolve({ schemas: [shop.schema], logins: [shop.server] }),
	migrations: "migrations",
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	connection: Effect.succeed(offlineOwner)
})

/** The facts a file records, by member, the closed facts by relation. */
type RecordedFacts = { readonly [member: string]: { readonly [key: string]: Json } }

/** A file's text with the facts it records under `of` made stale by `staling`. */
const staledFile = (text: string, of: Facts, staling: Staling): string => {
	const { [of]: _recorded, ...rest } = trustedJson<{ readonly [key: string]: Json }>(text)
	const facts = defined(
		trustedJson<{ readonly [key: string]: RecordedFacts }>(text)[of],
		`the draft's ${of} facts`
	)
	switch (staling.kind) {
		case "removed":
			return jsonText(rest)
		case "leftOut":
			return jsonText({
				...rest,
				[of]: Rec.filter(facts, (_, member) => !Arr.contains(staling.left, member))
			})
		case "foreign":
			return jsonText({
				...rest,
				[of]: {
					...facts,
					[closedMember]: { ...facts[closedMember], Stale: { function: "stale" } }
				}
			})
	}
}

/** A committed snapshot's two files' texts. */
interface Pair {
	readonly snapshot: string
	readonly manifest: string
}

/** The draft's two files with the facts `staling` stales made stale, snapshot.json's derived facts or manifest.json's
 * report, sealed again over the pair. */
export const staled = (pair: Pair, staling: Staling): Pair => {
	const of = staling.kind === "foreign" ? "derived" : staling.of
	const snapshot = of === "derived" ? staledFile(pair.snapshot, of, staling) : pair.snapshot
	const manifest = of === "report" ? staledFile(pair.manifest, of, staling) : pair.manifest
	return { snapshot, manifest: resealed(snapshot, manifest) }
}

/**
 * Every member of the derived facts snapshot.json records (SnapshotDerived), each under its own name: the record's type
 * holds it to every member, and a case's check holds it to the members the first draft records.
 */
const derivedMembers: { readonly [K in keyof SnapshotDerived]: K } = {
	closed: "closed",
	fkCycles: "fkCycles",
	references: "references",
	textDomains: "textDomains",
	library: "library",
	storedForms: "storedForms",
	tables: "tables",
	indexSet: "indexSet",
	borrows: "borrows",
	roles: "roles",
	live: "live",
	params: "params",
	planned: "planned"
}

/**
 * Every member of the report manifest.json records (SnapshotReport), each under its own name, as derivedMembers holds
 * the derived facts'.
 */
const reportMembers: { readonly [K in keyof SnapshotReport]: K } = {
	liveDerived: "liveDerived",
	proved: "proved"
}

/** The members the first draft's facts record, of each file's. */
const factsMembers: { readonly [F in Facts]: Arr.NonEmptyReadonlyArray<string> } = {
	derived: [derivedMembers.closed, ...Rec.values(Rec.remove(derivedMembers, "closed"))],
	report: [reportMembers.liveDerived, ...Rec.values(Rec.remove(reportMembers, "liveDerived"))]
}

/** Every staling of the first draft's recorded facts: the foreign fact beside every derived member, and each of both
 * files' (stalingsOf). */
export const stalingGen: Gen<Staling> = element<Staling>([
	{ kind: "foreign" },
	...stalingsOf("derived", factsMembers.derived),
	...stalingsOf("report", factsMembers.report)
])

/** What the search built once before its cases (fs, base, snapshot, manifest, entries), now once per worker: every case on it reads them. */
export const baseNeed = {
	key: "test/unit/cli/derived.fixtures.ts baseNeed",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const base = yield* workspace("derived-base")
		const drafted = yield* cliOver(base, config, ["generate", configName, "--name", "init"])
		assert.equal(drafted.code, 0, drafted.stderr)
		const snapshot = yield* fs.readFileString(`${base}/${schemaDir}/${snapshotFileName}`)
		const manifest = yield* fs.readFileString(`${base}/${schemaDir}/${manifestFileName}`)
		const listed = yield* fs.readDirectory(`${base}/${schemaDir}`)
		const entries = Arr.sort(listed, Order.String)
		unorderedEqual(
			Rec.keys(trustedJson<{ readonly derived: RecordedFacts }>(snapshot).derived),
			factsMembers.derived,
			"the first draft records every member of the derived facts, and only those"
		)
		unorderedEqual(
			Rec.keys(trustedJson<{ readonly report: RecordedFacts }>(manifest).report),
			factsMembers.report,
			"the first draft records every member of the report, and only those"
		)
		return { fs, base, snapshot, manifest, entries }
	}).pipe(
		Effect.mapBoth({
			onFailure: (error) =>
				NeedFailed.make({
					need: "test/unit/cli/derived.fixtures.ts baseNeed",
					message: error.pipe(Cause.fail, Cause.pretty)
				}),
			onSuccess: (made) => Effect.succeed(made)
		})
	)
} as const satisfies Need<unknown>
