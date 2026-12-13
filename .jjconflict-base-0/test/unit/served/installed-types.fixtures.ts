/** What the properties of installed-types.test.ts read: its spaces, models and helpers. */

import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, constant, type Gen } from "@bjornpagen/testing/gen"
import { Result as Answered, Array as Arr, Effect, Formatter, Option, Record as Rec } from "effect"
import { servedEntryOf, type ServedRefusal, snapshotCompiled } from "#adapter/served/compile.ts"
import { builtLogin, ownLoginOver } from "#adapter/served/login.ts"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import { isCompileError } from "#compiler/core/errors.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { servedSnapshot } from "#compiler/deploy/snapshot/served.ts"
import { transactionClock } from "#compiler/ir/clock.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { paramDomainIdentity, paramDomainUses } from "#compiler/physical/ddl/domains.ts"
import { levelOrder } from "#compiler/plan/common.ts"
import type { CreateDomain } from "#compiler/sql/ast.ts"
import { domainPredicate } from "#compiler/sql/build.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation, compiledSnapshot } from "#test/support/compiled-served.ts"
import {
	admittedSketchGen,
	type CaseSketch,
	caseSketchGen,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import { type LawLevel, lawLevelGen } from "#test/support/oracle/public/laws.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import { fieldKinds } from "#test/support/oracle/public/program.ts"
import { pickOf } from "#test/support/pick.ts"
import {
	compiledLogin,
	drawnLogin,
	type DrawnSchema,
	drawnSchema,
	liveLoginGen,
	type RoleShape,
	rolesOf
} from "#test/support/served-login.ts"
import { declaredBy } from "#test/support/served-reach.ts"

/** The situations a case must reach. */
export const installedSituations = [
	"an uninstalled pattern domain refused",
	"an uninstalled domain refused",
	"a dropped program whose parameter types the installation installs, compiled",
	"a pattern parameter installed, compiled",
	"a domain parameter outside the base installed, compiled",
	"a parameter's pattern domain over a field's structural domain",
	"a read through an index the installation does not hold refused"
] as const

export type Feature = (typeof installedSituations)[number]

/** Which of a role's programs the dropped installation keeps (see the header). */
interface Kept {
	readonly clocked: boolean
	readonly reads: boolean
	readonly world: boolean
}

const keptGen: Gen<Kept> = (source) => ({
	clocked: source.draw(boolean),
	reads: source.draw(boolean),
	world: source.draw(boolean)
})

/** Whether a case's first role serves its clocked read whatever its draw, or each role serves it as drawn. */
type Serving = "as drawn" | "its clocked read"

/** What a case aimed at a pending feature reads, serves and keeps. */
interface Aim {
	readonly sketches: Gen<CaseSketch>
	readonly serving: Serving
	readonly kept: Kept
}

/** The pick of a field kind among the drawn ones. */
const kindPick = (kind: (typeof fieldKinds)[number]): number =>
	pickOf(
		defined(
			Option.getOrUndefined(Arr.findFirstIndex(fieldKinds, (k) => k === kind)),
			`the ${kind} field kind`
		),
		fieldKinds.length
	)

/**
 * A case sketch whose case binds and compares parameters, its reads looking up by them (admittedSketchGen, the
 * form-directed population), over relations every drawn field of which is of `kind`.
 */
const admittedOver =
	(kind: (typeof fieldKinds)[number]): Gen<CaseSketch> =>
	(source) => {
		const sketch = source.draw(admittedSketchGen)
		const pick = kindPick(kind)
		return {
			...sketch,
			relations: Arr.map(sketch.relations, (r) => ({
				...r,
				fields: Arr.map(r.fields, (f) => ({ ...f, kind: pick }))
			}))
		}
	}

/** A case over text fields under their pattern, so each parameter it binds is cast to its pattern domain. */
const patternSketchGen = admittedOver("text")

/**
 * A case over int4 fields, of no pattern, so each parameter it binds is cast to a type of the base, its reads looking
 * up through indexes the installation plans for them.
 */
const indexedSketchGen = admittedOver("int4")

/**
 * What a case aimed at a pending feature reads, serves and keeps of every role: a case over text fields, its
 * parameters cast to their pattern domains, keeping every program, for a pattern parameter installed and compiled and
 * its domain over its field's structural domain, or the clocked reads alone, for an uninstalled pattern domain; the
 * first role's clocked read, whose `now` is the one domain outside the base, kept, for that domain installed and
 * compiled, or dropped, for an uninstalled domain; and all but the reads of the role's own world, for a dropped program
 * whose parameter types the installation installs, each such read binding its key as the entry's own key field is
 * typed, a type of the base (liveLoginGen gives the first role a read of its law level's view, so every login drops
 * one); and the reads of the case's queries dropped from a case over int4 fields, whose reads look up by their
 * parameters through indexes planned for them, for a read through an index the installation does not hold.
 */
const aims: ReadonlyArray<readonly [Feature, Aim]> = [
	[
		"a pattern parameter installed, compiled",
		{
			sketches: patternSketchGen,
			serving: "as drawn",
			kept: { clocked: true, reads: true, world: true }
		}
	],
	[
		"a parameter's pattern domain over a field's structural domain",
		{
			sketches: patternSketchGen,
			serving: "as drawn",
			kept: { clocked: true, reads: true, world: true }
		}
	],
	[
		"an uninstalled pattern domain refused",
		{
			sketches: patternSketchGen,
			serving: "as drawn",
			kept: { clocked: true, reads: false, world: false }
		}
	],
	[
		"a domain parameter outside the base installed, compiled",
		{
			sketches: caseSketchGen,
			serving: "its clocked read",
			kept: { clocked: true, reads: true, world: true }
		}
	],
	[
		"an uninstalled domain refused",
		{
			sketches: caseSketchGen,
			serving: "its clocked read",
			kept: { clocked: false, reads: true, world: true }
		}
	],
	[
		"a dropped program whose parameter types the installation installs, compiled",
		{
			sketches: caseSketchGen,
			serving: "as drawn",
			kept: { clocked: true, reads: true, world: false }
		}
	],
	[
		"a read through an index the installation does not hold refused",
		{
			sketches: indexedSketchGen,
			serving: "as drawn",
			kept: { clocked: true, reads: false, world: true }
		}
	]
]

/** What the dropped installation keeps of a case's roles: each role's own, drawn, or one `Kept` for every role. */
type Keeping = Readonly<{ kind: "drawn" }> | Readonly<{ kind: "every role"; kept: Kept }>

/** A case: its schema extended by its law level, the level, and its login's roles with what its installation keeps of each. */
type InstalledCase = readonly [DrawnSchema, LawLevel, Arr.NonEmptyReadonlyArray<DrawnRole>]

/**
 * A case of a sketch of `sketches`, serving as `serving` says, whose installation keeps of its roles what `keeping`
 * says: the sketch, its law level, the case it resolves to, its login over the schema, then what is kept of each role,
 * drawn in that order.
 */
const caseOf =
	(sketches: Gen<CaseSketch>, keeping: Keeping, serving: Serving): Gen<InstalledCase> =>
	(source) => {
		const sketch = source.draw(sketches)
		const level = source.draw(lawLevelGen)
		const schema = drawnSchema(source.draw(resolveCase(sketch)), level)
		const roles = mapNonEmpty(servedAs(serving, source.draw(liveLoginGen(schema))), (shape) => ({
			shape,
			kept: source.draw(keptOf(keeping))
		}))
		return [schema, level, roles]
	}

/** A case, each role keeping and serving as drawn. */
export const drawnCaseGen: Gen<InstalledCase> = caseOf(caseSketchGen, { kind: "drawn" }, "as drawn")

/** The spaces a case aimed at a pending feature `aims` names is drawn from. */
export const aimsAt: ReadonlyArray<readonly [Feature, Gen<InstalledCase>]> = Arr.map(
	aims,
	([feature, aim]) =>
		[feature, caseOf(aim.sketches, { kind: "every role", kept: aim.kept }, aim.serving)] as const
)

/** A login's roles serving as `serving` says: the first's clocked read served whatever its draw, or as drawn. */
const servedAs = (
	serving: Serving,
	shapes: Arr.NonEmptyReadonlyArray<RoleShape>
): Arr.NonEmptyReadonlyArray<RoleShape> => {
	if (serving === "as drawn") {
		return shapes
	}
	const [first, ...rest] = shapes
	return [{ ...first, clocked: true }, ...rest]
}

/** What the dropped installation keeps of one role, as its case's sketch says: drawn, or the one `Kept` of every role. */
const keptOf = (keeping: Keeping): Gen<Kept> => {
	switch (keeping.kind) {
		case "drawn":
			return keptGen
		case "every role":
			return constant(keeping.kept)
	}
}

/** A drawn role and which of its programs the dropped installation keeps. */
interface DrawnRole {
	readonly shape: RoleShape
	readonly kept: Kept
}

/** A role's shape with only the programs its installation keeps. */
const keptShape = ({ shape, kept }: DrawnRole): RoleShape => ({
	...shape,
	clocked: shape.clocked && kept.clocked,
	reads: kept.reads ? shape.reads : [],
	worldReads: kept.world ? shape.worldReads : []
})

/** Whether the dropped installation drops a program of the role. */
const drops = ({ shape, kept }: DrawnRole): boolean =>
	(shape.clocked && !kept.clocked) ||
	(!kept.reads && shape.reads.length > 0) ||
	(!kept.world && shape.worldReads.length > 0)

/** The domains a value of `type` is checked under, outermost first. */
const domainsOf = (type: ScalarType): ReadonlyArray<string> => {
	const { domain } = type
	return domain === undefined ? [] : [domain.name, ...domainsOf(domain.base)]
}

/** The types of the columns a parameter binds: a relation's heading's, a scalar's or a clock reading's one. */
const paramTypes = (param: ParamDecl): ReadonlyArray<ScalarType> => {
	switch (param.kind) {
		case "relation":
			return Arr.map(param.heading, (c) => c.type)
		case "pattern":
			return []
		case "scalar":
		case "clock":
			return [param.type]
	}
}

/** The parameter types a set of declarations casts to, in installed terms: pattern domains and outside domains. */
interface Needed {
	readonly patternDomains: ReadonlySet<string>
	readonly domains: ReadonlySet<string>
}

/** What the parameters `params` are cast to (Needed), the domains outside the base `declared` names. */
const neededBy = (params: ReadonlyArray<ParamDecl>, declared: ReadonlySet<string>): Needed => ({
	patternDomains: new Set(
		Arr.map(paramDomainUses(params), (use) =>
			identifierOf(paramDomainIdentity(use.place, use.regex))
		)
	),
	domains: new Set(
		Arr.filter(Arr.flatMap(Arr.flatMap(params, paramTypes), domainsOf), (c) => !declared.has(c))
	)
})

/** A domain's body: its base, its collation and its CHECKs' predicates, its names aside. */
const bodyOf = (d: CreateDomain) => ({
	base: d.base,
	collation: d.collation,
	checks: Arr.map(d.constraints, domainPredicate)
})

/** Whether a compile's refusal is UninstalledDomain. */
const uninstalled = (refusal: ServedRefusal): boolean =>
	isCompileError(refusal.error) && refusal.error.reason._tag === "UninstalledDomain"

/**
 * Whether a refusal is of a read through an index the snapshot does not hold (deploy/snapshot/served.ts
 * snapshotResolver, UninstalledIndex).
 */
const unheldIndex = (refusal: ServedRefusal): boolean =>
	isCompileError(refusal.error) && refusal.error.reason._tag === "UninstalledIndex"

/**
 * The property over one case: its login compiled under its own snapshot and under the dropped installation's, each
 * parameter type it casts to installed or the compile refused as UninstalledDomain, and no two installed domains
 * sharing a CHECK body (see the header).
 */
export const castsInstalled = (
	schema: DrawnSchema,
	level: LawLevel,
	roles: Arr.NonEmptyReadonlyArray<DrawnRole>,
	note: (feature: Feature) => void
) =>
	Effect.gen(function* () {
		const printed = () =>
			`${printCase(schema.case)}\n${Formatter.format(level)}\n${Formatter.format(roles)}`
		const login = drawnLogin(
			schema,
			mapNonEmpty(roles, (r) => r.shape)
		)
		const full = yield* Effect.result(compiledLogin(login, schema.laws.codes))
		if (Answered.isFailure(full)) {
			assert.ok(
				!uninstalled(full.failure) && !unheldIndex(full.failure),
				`a login compiles under its own snapshot as far as its parameter types and its indexes go: ${Formatter.format(full.failure)}\n${printed()}`
			)
			return
		}
		const built = defined(builtLogin(login), "the drawn login")
		const base = succeeded(built.base.content.owned(), "the login's base")
		const owned = succeeded(ownLoginOver(built, base), "the login over its base")
		const needed = neededBy(
			Arr.flatMap(rolesOf(full.success), (r) => declaredBy(r.served, r.compiled)),
			new Set(Rec.keys(base.domains))
		)
		const { installation } = yield* compiledInstallation(built, base, schema.laws.codes(base))
		const checked = Arr.filter(
			Arr.flatMap(installation.statements, (st) => (st.kind === "createDomain" ? [st] : [])),
			(d) => d.constraints.length > 0
		)
		for (const [i, d] of checked.entries()) {
			const twin = Arr.findFirst(Arr.drop(checked, i + 1), (e) =>
				canonicalEquals(bodyOf(d), bodyOf(e))
			)
			assert.ok(
				Option.isNone(twin),
				`no two installed domains share a CHECK body: ${d.name.name} and ${Option.match(twin, { onNone: () => "", onSome: (e) => e.name.name })}\n${printed()}`
			)
		}
		if (
			Arr.some(
				installation.statements,
				(st) =>
					st.kind === "createDomain" &&
					needed.patternDomains.has(st.name.name) &&
					st.constraints.length === 0
			)
		) {
			note("a parameter's pattern domain over a field's structural domain")
		}
		const dropped = defined(
			builtLogin(drawnLogin(schema, mapNonEmpty(roles, keptShape))),
			"the dropped login"
		)
		const snapshot = yield* Effect.result(compiledSnapshot(dropped, base, schema.laws.codes(base)))
		if (Answered.isFailure(snapshot)) {
			return
		}
		const installed = succeeded(
			servedSnapshot(snapshot.success, levelOrder(built.base.desc).length - 1),
			"the dropped installation's snapshot"
		).derived.params
		const installedPatternDomains = new Set(installed.patternDomains)
		const installedDomains = new Set<string>(Arr.map(installed.domains, (c) => c.name))
		const missingPatternDomains = Arr.filter(
			[...needed.patternDomains],
			(d) => !installedPatternDomains.has(d)
		)
		const missingDomains = Arr.filter([...needed.domains], (c) => !installedDomains.has(c))
		const compiled = yield* Effect.result(
			snapshotCompiled({ login: built, owned }, snapshot.success, transactionClock)
		)
		if (Answered.isSuccess(compiled)) {
			const served = yield* Effect.result(servedEntryOf(compiled.success, { kind: "snapshot" }))
			if (Answered.isFailure(served) && unheldIndex(served.failure)) {
				note("a read through an index the installation does not hold refused")
			}
		}
		if (missingPatternDomains.length > 0 || missingDomains.length > 0) {
			assert.ok(
				Answered.isFailure(compiled) && uninstalled(compiled.failure),
				`a login casting a parameter to ${Formatter.format([...missingPatternDomains, ...missingDomains])}, which the installation does not install, is refused as UninstalledDomain\n${printed()}`
			)
			if (Answered.isFailure(compiled) && uninstalled(compiled.failure)) {
				if (missingDomains.length === 0) {
					note("an uninstalled pattern domain refused")
				}
				if (missingPatternDomains.length === 0) {
					note("an uninstalled domain refused")
				}
			}
			return
		}
		assert.ok(
			Answered.isSuccess(compiled) || !uninstalled(compiled.failure),
			`a login casting its parameters only to installed types is not refused as UninstalledDomain\n${printed()}`
		)
		if (Answered.isFailure(compiled)) {
			return
		}
		if (Arr.some(roles, drops)) {
			note("a dropped program whose parameter types the installation installs, compiled")
		}
		if (needed.patternDomains.size > 0) {
			note("a pattern parameter installed, compiled")
		}
		if (needed.domains.size > 0) {
			note("a domain parameter outside the base installed, compiled")
		}
	})
