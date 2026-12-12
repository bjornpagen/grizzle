import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { failureText } from "@bjornpagen/testing/failure"
import { array, element, followed, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Option, Result, type Scope } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { type AmbientSession, ambientFeatures, ambientSessionGen } from "#test/support/ambient.ts"
import { type Restorage, restorageGen } from "#test/support/oracle/gen/restorage.ts"
import { type Perturbation, perturbationGen } from "#test/support/oracle/perturb.ts"
import {
	buildChangeSet,
	plantedArms,
	type WChangeSet
} from "#test/support/oracle/write/changeset.ts"
import { compileRefusalOf } from "#test/support/oracle/write/expect.ts"
import {
	CaseFailed,
	drawnCase,
	type PlantedCases,
	plantedCase,
	plantedCasesGen,
	type ResolvedCase,
	caseHeader,
	runCase,
	offlineCompile,
	type SettledCase,
	settledCase,
	type WriteCase,
	type WriteOracleFeature,
	writeCaseGen
} from "#test/support/oracle/write/harness.ts"
import { canonical } from "#test/support/oracle/write/readings.ts"
import {
	installTarget,
	privilegeProblems,
	programOf,
	type Statistics,
	type WriteInstallation,
	type WriteTarget,
	withTarget
} from "#test/support/oracle/write/run.ts"
import {
	buildWSchema,
	printSchema,
	relationIn,
	resolveSchema,
	type SchemaSketch,
	schemaSketchGen,
	type WGroup,
	type WSchema
} from "#test/support/oracle/write/schema.ts"
import {
	freshStagedRun,
	type InstallationStages,
	installationStagesOf
} from "#test/support/oracle/write/stages.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { Substrate } from "#test/support/substrate/substrate.ts"

export interface WriteRun {
	readonly schema: SchemaSketch
	readonly statistics: Statistics
	/** The defaults the run's installation's owner sessions start under (test/support/ambient.ts). */
	readonly ambient: AmbientSession
	readonly cases: ReadonlyArray<WriteCase>
	readonly planted: PlantedCases
}

const maxCasesPerRun = 12

const writeRunGen: Gen<WriteRun> = (source) => ({
	schema: source.draw(schemaSketchGen),
	statistics: source.draw(element<Statistics>(["analyzed", "none"])),
	ambient: source.draw(ambientSessionGen),
	cases: source.draw(array(writeCaseGen, { min: 1, max: maxCasesPerRun })),
	planted: source.draw(plantedCasesGen)
})

/**
 * A write run, the plan perturbation it runs under and how its second readings store their facts, drawn together so
 * they shrink together: the sketch of one case of a write suite, as a kept case states it.
 */
type WriteSketch = readonly [WriteRun, Perturbation, Restorage]

const writeSketchGen: Gen<WriteSketch> = (source) =>
	[source.draw(writeRunGen), source.draw(perturbationGen), source.draw(restorageGen)] as const

/** A write suite's case: its sketch, then the run's resolution drawn after it (resolveRun). */
export const perturbedRunGen: Gen<readonly [WriteSketch, ResolvedRun]> = followed(
	writeSketchGen,
	([run]) => resolveRun(run)
)

/**
 * What a run's resolution draws: its schema and its drawn cases, each thinned by its swarm as the resolution meets each
 * place, so the property's space draws them once, after the run, and they replay and shrink with it.
 */
interface ResolvedRun {
	readonly schema: WSchema
	readonly drawn: ReadonlyArray<ResolvedCase>
}

export const resolveRun =
	(run: WriteRun): Gen<ResolvedRun> =>
	(source) => {
		const schema = source.draw(resolveSchema(run.schema))
		return { schema, drawn: Arr.map(run.cases, (wc) => source.draw(drawnCase(schema, wc))) }
	}

/**
 * A resolved run with its cases in order, each settled once over the run's declared schema, the schema run.ts
 * installTarget declares (harness.ts settledCase): its drawn cases, then, where its schema holds the planted group, the
 * planted arms. Its installation and its cases both read these (installRun, runCases).
 */
interface SettledRun {
	readonly schema: WSchema
	readonly cases: ReadonlyArray<SettledCase>
}

export const settledRun = (run: WriteRun, resolved: ResolvedRun): SettledRun => {
	const planted = Arr.findFirst(resolved.schema.groups, (g) => g.role === "planted")
	const cases: ReadonlyArray<ResolvedCase> = [
		...resolved.drawn,
		...Option.match(planted, {
			onNone: () => [],
			onSome: (group) => Arr.map(plantedArms, (arm) => plantedCase(group, arm, run.planted.facts))
		})
	]
	const built = buildWSchema(resolved.schema, "Wo")
	const compile = offlineCompile(built)
	return { schema: resolved.schema, cases: Arr.map(cases, (rc) => settledCase(built, compile, rc)) }
}

/**
 * The features every write suite's population must reach: each member kind under every op, one to three strata, each
 * read-back source, every put target, refusals by every kind of law, each schema shape, TOAST-sized payloads, numeric
 * casts between typmods, a run that reads back, on one Db, relations sharing field names with other types, references
 * into candidate keys, bound parameters, db.compile, a described member reading a wider text
 * into a narrower field (a deletion among them) refused by the domain,
 * second readings over facts stored in another order and with a value respelled, a stratum whose writes the keys order
 * in a cycle refused as it compiles, a deletion where facts meet nowhere left unordered beside an addition, which
 * orders a stratum that would otherwise hold such a cycle, and an addition a later stratum removes, which the change's
 * counts net away, and a field-equality deletion (ChangeSet.deleteWhere), by a literal among them; and, of the staged
 * reading (harness.ts runCase), a call whose inputs are copied into stages, one refused, one refused for one fault, one
 * after a copied call that did not commit on the same Db, and a session holding a stage of every (heading, rank) pair
 * of its installation.
 */
export const writeSituations = [
	"strata:1",
	"strata:2",
	"strata:3",
	"insert array",
	"delete array",
	"put array",
	"insert project",
	"delete project",
	"put project",
	"insert param",
	"delete param",
	"put param",
	"delete scoped",
	"delete equal",
	"delete equal by a literal",
	"read added",
	"read removed",
	"read state",
	"put target insertHalf",
	"put target onConflictDoUpdate",
	"put target updateFrom",
	"outcome accepted",
	"outcome unchanged",
	"outcome invariant-rejected",
	"refused by a primary key",
	"refused by a candidate key",
	"refused at COMMIT by a containment the rule judge holds",
	"refused at COMMIT by a deferred foreign key",
	"refused by an immediate foreign key",
	"refused by a projected key",
	"mutable relation",
	"deferred containment",
	"immediate containment",
	"projected key",
	"numeric cast between typmods",
	"toast-sized input",
	"toast-sized unchanged",
	"toast-sized accepted",
	"two members of one relation in one stratum",
	"a member reads a relation its stratum writes",
	"flight logged",
	"statistics analyzed",
	"statistics none",
	"delta read-backs of one heading's field names over other types",
	"reference into a candidate key",
	"parameters bound",
	"described member wider than its field",
	"a deletion described wider than its field",
	"outcome outside a domain",
	"outcome refused at bind",
	"an attached read-back with its parent present",
	"an attached read-back with its parent absent",
	"an attached read-back over a deferred containment that the write violates",
	"anchored deletion",
	"a member slot staged",
	"a staged slot an exact deletion excepts",
	"a staged slot beside another slot of its heading",
	"two staged slots of one heading",
	"a staged slot a put's halves read",
	"single-statement stratum",
	"a single statement refused by a law",
	"sequential stratum of several writes",
	"facts reordered on a second reading",
	"a fact respelled on a second reading",
	"an unorderable stratum refused",
	"an equality on an unbounded text refused",
	"an addition a later stratum removes",
	"a deletion meeting nowhere unordered beside an addition",
	"a call's inputs copied into stages",
	"a copied call refused",
	"a copied call refused for one fault",
	"a copied call on a Db whose last copied call did not commit",
	"a session holding a stage of every (heading, rank) pair"
] as const satisfies ReadonlyArray<WriteOracleFeature>

/**
 * Whether two relations of a run, both read back through a delta, have the same field names in order and other types:
 * one read-back statement text over carriers of different column types, which a session's server statement must not
 * meet as a stale result type.
 */
const sharesHeadingNames = (
	reads: ReadonlyArray<{ readonly group: WGroup; readonly relation: string }>
): boolean =>
	Arr.some(reads, (a, i) =>
		Arr.some(reads.slice(i + 1), (b) => {
			const x = relationIn(a.group, a.relation).columns
			const y = relationIn(b.group, b.relation).columns
			return (
				x.length === y.length &&
				Arr.every(x, (c, j) => c.name === y[j]?.name) &&
				Arr.some(x, (c, j) => c.kind !== y[j]?.kind)
			)
		})
	)

/** The delta read-backs a case ran, by group and relation. */
const deltaReads = (group: WGroup, reads: WChangeSet["reads"]) =>
	Arr.map(
		Arr.filter(reads, (r) => r.source !== "state"),
		(r) => ({ group, relation: r.relation })
	)

/**
 * One run: its schema and drawn cases as its space resolved them (`resolved`), the schema installed and opened, its
 * privileges checked, its cases in order (see the header).
 */
export const runWrite = (
	run: WriteRun,
	resolved: ResolvedRun,
	c: Case<WriteOracleFeature>
): Effect.Effect<void, CaseFailed, Substrate | Scope.Scope> =>
	Effect.suspend(() =>
		runResolved(run, resolved, c.note).pipe(
			Effect.catchCause((cause) => {
				if (Cause.hasInterruptsOnly(cause)) {
					return Effect.interrupt
				}
				const error = Cause.squash(cause)
				return error instanceof CaseFailed
					? Effect.fail(error)
					: Effect.fail(
							new CaseFailed({
								report: `${printSchema(resolved.schema)}\n${failureText(cause)}`
							})
						)
			})
		)
	)

/**
 * A settled run's schema installed, in the scope, its privileges checked. The installation installs the parameter
 * types of every ChangeSet the run applies (run.ts installTarget), each settled (harness.ts settledCase), so it holds no
 * read-back its compile refuses as crossing statements: a ChangeSet whose stratum the keys order in a cycle is refused
 * as it compiles, and one that reads a text of no byte bound by equality alone is refused as generate drafts its
 * workload (expect.ts compileRefusalOf), so its case applies nothing and the installation leaves it out.
 */
export const installRun = (
	run: WriteRun,
	settled: SettledRun
): Effect.Effect<
	WriteInstallation,
	CaseFailed | CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const installation = yield* installTarget(
			settled.schema,
			run.statistics,
			run.ambient,
			Arr.filter(settled.cases, (rc) => compileRefusalOf(rc.group, rc.changes).kind === "none")
		)
		const privileges = yield* privilegeProblems(installation)
		if (privileges.length > 0) {
			return yield* new CaseFailed({
				report: `${printSchema(settled.schema)}\n${Arr.join(privileges, "\n")}`
			})
		}
		return installation
	})

/**
 * The installation's stages (stages.ts InstallationStages): those of every case's program the run compiles, each by its
 * name and its heading, its columns' kinds as the stage pass states them (sql/ast.ts StageCopy `columns`).
 */
const installationStages = (
	t: WriteTarget,
	cases: ReadonlyArray<SettledCase>
): InstallationStages =>
	installationStagesOf(
		Arr.flatMap(cases, (rc) =>
			Result.match(
				programOf(t, buildChangeSet(t.value, t.built.relations, rc.group, rc.changes).changes),
				{
					onFailure: () => [],
					onSuccess: (compiled) => [
						Arr.map(compiled.program.artifact.stages, (staged) => ({
							name: staged.copy.stage,
							heading: canonical(staged.copy.columns)
						}))
					]
				}
			)
		)
	)

/**
 * A settled run's cases in order on its writer's Db (`t`, run.ts withTarget). Every way a case fails but an interrupt
 * fails it as the case it is, named by its place and its header (harness.ts caseHeader): its own CaseFailed's report
 * already holds the header; a typed error or a defect of its run gets it here, at the case's boundary. An interrupt
 * stays one.
 */
export const runCases = (
	settled: SettledRun,
	t: WriteTarget,
	note: Case<WriteOracleFeature>["note"]
): Effect.Effect<void, CaseFailed, Substrate> =>
	Effect.gen(function* () {
		const cases = settled.cases
		const stages = installationStages(t, cases)
		const run = freshStagedRun()
		const reads: Array<{ readonly group: WGroup; readonly relation: string }> = []
		for (const [i, rc] of cases.entries()) {
			const ran = yield* runCase(t, rc, stages, run, note).pipe(
				Effect.catchCause((cause) => {
					if (Cause.hasInterruptsOnly(cause)) {
						return Effect.interrupt
					}
					const error = Cause.squash(cause)
					return Effect.fail(
						new CaseFailed({
							report: `case ${i + 1} of ${cases.length}:\n${
								error instanceof CaseFailed
									? error.report
									: `${caseHeader(rc)}\n${failureText(cause)}`
							}`
						})
					)
				})
			)
			appendAll(reads, deltaReads(ran.group, ran.reads))
		}
		if (sharesHeadingNames(reads)) {
			note("delta read-backs of one heading's field names over other types")
		}
	})

/**
 * A resolved run: its cases settled once (settledRun), its schema installed (installRun), then its cases on the
 * writer's Db, which withTarget opens in a scope nested inside the installation's, so the Db's sessions end before any
 * of its roles is released.
 */
const runResolved = (
	run: WriteRun,
	resolved: ResolvedRun,
	note: Case<WriteOracleFeature>["note"]
) =>
	Effect.gen(function* () {
		note(`statistics ${run.statistics}`)
		for (const feature of ambientFeatures(run.ambient)) {
			note(feature)
		}
		const settled = settledRun(run, resolved)
		const installation = yield* installRun(run, settled)
		yield* withTarget(installation, (t) => runCases(settled, t, note))
	})
