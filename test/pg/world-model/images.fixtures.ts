/**
 * What the property of images.test.ts reads: the installation whose world holds two views' instances, each hashed, under
 * names one stem spells, and the names it is planned under, drawn until two order those instances apart or alike; and
 * the installation whose delta's row type takes the longest hashed name, planned under any two.
 */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order, Record as Rec, type Scope, String as Str } from "effect"
import { maxIdentifierBytes } from "#compiler/core/identity.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { query, v } from "#compiler/query/build/query.ts"
import { draftedHistory, noPlaceholders } from "#test/support/install-migrate.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import type { SqlError } from "#test/support/pg.ts"
import { installationAbstraction } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { draftedWorld } from "#test/support/worlds/execute/index.ts"
import { docsWorlds } from "#test/support/worlds/model/bases/docs.ts"
import {
	declaring,
	type DeclaredRead,
	type EntrySpec,
	type InstallSpec,
	installSpec
} from "#test/support/worlds/model/types.ts"

/**
 * Two query entries of the nightly `job` whose names share their first 56 characters and differ past them, each a view
 * of the documents' ids, organizations and word counts beside their organizations, a body of more than one level, the
 * only body a second read makes an instance of (sql/bind.ts Binder `#world`): a read of either attached to itself by
 * `doc` reads its view twice, so the installation holds its second instance (core/identity.ts roleViewInstance),
 * hashed, whose stem the shared characters spell and whose digest the installation's schema is in, so only the digests
 * order the two.
 */
const twins = [
	"SegmentSegmentSegmentSegmentSegmentSegmentSegmentCharlie",
	"SegmentSegmentSegmentSegmentSegmentSegmentSegmentFoxtrot"
] as const

const docsOfOrgs: EntrySpec = {
	kind: "query",
	rules: [
		{
			matches: [
				{
					source: { kind: "ordinary", name: "Doc" },
					fields: {
						doc: { kind: "var", name: "doc" },
						org: { kind: "var", name: "org" },
						words: { kind: "var", name: "words" }
					}
				},
				{
					source: { kind: "ordinary", name: "Org" },
					fields: { id: { kind: "var", name: "org" }, plan: { kind: "var", name: "plan" } }
				}
			],
			negations: [],
			comparisons: [],
			head: {
				doc: { kind: "var", name: "doc" },
				org: { kind: "var", name: "org" },
				words: { kind: "var", name: "words" }
			}
		}
	]
}

/** The documents base's README-shaped worlds (docsWorlds), the `job` holding the twins and reading each attached to itself. */
const instancesInstall: InstallSpec = declaring(
	installSpec({
		...docsWorlds,
		roles: Arr.map(docsWorlds.roles, (r) =>
			r.name === "job"
				? {
						...r,
						entries: {
							...r.entries,
							...Rec.fromEntries(Arr.map(twins, (name) => [name, docsOfOrgs]))
						}
					}
				: r
		)
	}),
	"job",
	Arr.map(twins, (name): DeclaredRead => ({
		entry: name,
		read: { kind: "attach", relation: name, parent: "doc", child: "doc" }
	}))
)

/** How a case's second name orders the views' instances beside its first's: apart, or alike. */
type InstancesOrder = "ordered apart" | "ordered alike"

/** A case: the views' instances under two names ordered as it says, or a delta's row type of the longest hashed name. */
export type ImagesCase = InstancesOrder | "a delta's row type of the longest hashed name"

/**
 * The box: the two names ordering the instances apart, which readCatalog lists apart, and alike; and the longest hashed
 * name a type takes.
 */
export const imagesCaseGen: Gen<ImagesCase> = element([
	"ordered apart",
	"ordered alike",
	"a delta's row type of the longest hashed name"
])

/**
 * The views' instances of an installation (core/identity.ts roleViewInstance), each by its label under the
 * installation's abstraction (installationAbstraction), in the order of their installed names, PostgreSQL's order of
 * a world's relations by name (catalog/read.ts viewSchemas).
 */
const instancesOrder = (installation: Installation): ReadonlyArray<string> => {
	const instances = Arr.filter(installation.identities, (i) => i.kind === "roleViewInstance")
	return Arr.map(
		Arr.sort(
			Arr.map(instances, (i) => i.identifier),
			Order.String
		),
		installationAbstraction(installation)
	)
}

const sameOrder = Arr.makeEquivalence(Str.Equivalence)

/** The names a case draws at most, each ordering the instances apart from the first's about half the time. */
const namesDrawn = 32

/** Two plans of one installation under two names the scope holds, the first planned first. */
type TwoPlans = Effect.Effect<
	readonly [RealInstallPlan, RealInstallPlan],
	SqlError,
	Substrate | Scope.Scope
>

/** `instancesInstall` planned under a name the scope holds, drafted as a world's fresh install is (draftedWorld). */
const plannedUnderName = Effect.gen(function* () {
	const substrate = yield* Substrate
	const name = yield* substrate.schema({ create: false, label: "image" })
	return (yield* Effect.orDie(draftedWorld(instancesInstall, name))).plan
})

/**
 * Two plans of `instancesInstall` under two names the scope holds, the second's instances ordered as `order` says
 * beside the first's (instancesOrder): drawn name after name, of namesDrawn at most, and a defect of the fixture when
 * none is, its twins' instances spelt apart by their stems.
 */
const plansOrdered = (order: InstancesOrder): TwoPlans =>
	Effect.gen(function* () {
		const first = yield* plannedUnderName
		const wanted = instancesOrder(first.installation)
		for (let drawn = 0; drawn < namesDrawn; drawn++) {
			const second = yield* plannedUnderName
			if (sameOrder(instancesOrder(second.installation), wanted) === (order === "ordered alike")) {
				return [first, second] as const
			}
		}
		return yield* Effect.die(new Error(`no name of ${namesDrawn} drawn ${order} the instances`))
	})

/**
 * A relation whose delta's stem (core/identity.ts ruleDelta), `delta_news_` and its name's segments joined, takes 49
 * bytes, the stem's budget (stemBudget): its row type's name, `__`, the stem, `_` and the digest, is the longest hashed
 * name, 62 bytes, and its array type's, `_` and that name, 63, the longest identifier (maxIdentifierBytes).
 */
const Filled = relation("SegmentSegmentSegmentSegmentLetter", { doc: int4, at: int4, b: int4 }, [
	"doc",
	"at"
])

/**
 * A relation whose delta's stem would take 50 bytes, one past the budget, whose last segment the stem drops: were the
 * budget the longest identifier's less the hashed name's lead, separator and digest alone, its row type's name would
 * be 63 bytes and its array type's that name clipped by the digest's last character (pg_type.c makeArrayTypeName),
 * which no name of the installation spells.
 */
const Past = relation("SegmentSegmentSegmentSegmentSegment", { doc: int4, at: int4, b: int4 }, [
	"doc",
	"at"
])

const BoundaryBase = schema(
	"images_boundary",
	[Filled, Past],
	[unit("Document", { doc: int4 }, "keyed")]
)

/**
 * The `b` of `holder`'s facts by document, a projection no wider than the document's unit, so it is live
 * (analysis/derived/storage.ts) and a check over it a rule the judge holds over `holder`'s delta
 * (rule-delta-reads.fixtures.ts ofKind).
 */
const bsOf = (holder: typeof Filled | typeof Past) =>
	query(BoundaryBase).rule((r) => {
		const { doc, at, b } = v(holder, "h")
		return r.match(holder, { doc, at, b }).find({ doc, b })
	})

const filledBs = derived("FilledBs", bsOf(Filled))
const pastBs = derived("PastBs", bsOf(Past))

/** Filled and Past, each read by a check the judge holds over its delta, so the installation holds each delta's row type. */
const Boundary = schema.extend(
	[BoundaryBase],
	"images_boundary_1",
	[filledBs, pastBs],
	[
		check("FilledAtLeastZero", filledBs, (d) => Logic.ge(d.b, 0)),
		check("PastAtLeastZero", pastBs, (d) => Logic.ge(d.b, 0))
	]
)

/** Whether one of `installation`'s deltas' row types takes the longest hashed name, maxIdentifierBytes - 1 bytes. */
const holdsTheLongestDelta = (installation: Installation): boolean =>
	Arr.some(
		installation.identities,
		(i) => i.kind === "ruleDelta" && utf8Length(i.identifier) === maxIdentifierBytes - 1
	)

/** `Boundary` planned under a name the scope holds, drafted as `grizzle generate` drafts its first version. */
const boundaryUnderName = Effect.gen(function* () {
	const substrate = yield* Substrate
	const name = yield* substrate.schema({ create: false, label: "image" })
	const [drafted] = yield* Effect.orDie(
		draftedHistory(
			[{ schema: Boundary, declarations: noDeclarations }],
			{ extensions: [], compile: compileInstallation, review: noPlaceholders },
			name
		)
	)
	return drafted.plan
})

/**
 * Two plans of `Boundary` under two names the scope holds, asserting that a delta's row type of the first takes the
 * longest hashed name (holdsTheLongestDelta), without which the case reads no name of that length.
 */
const boundaryPlans: TwoPlans = Effect.gen(function* () {
	const first = yield* boundaryUnderName
	assert.ok(
		holdsTheLongestDelta(first.installation),
		`a delta's row type of the boundary takes ${maxIdentifierBytes - 1} bytes, the longest hashed name`
	)
	return [first, yield* boundaryUnderName] as const
})

/** The two plans each case installs fresh: the instances' ordered as it says (plansOrdered), or `Boundary`'s (boundaryPlans). */
export const plansOf: Readonly<Record<ImagesCase, TwoPlans>> = {
	"ordered apart": plansOrdered("ordered apart"),
	"ordered alike": plansOrdered("ordered alike"),
	"a delta's row type of the longest hashed name": boundaryPlans
}
