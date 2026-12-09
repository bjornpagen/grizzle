/**
 * The strata of the optimized populations whose reaching only the optimized lowering decides (aims.ts strataFeatures):
 * rules no query of the oracle's builder short of restating the rule fires, each aimed by a witness, a case of the
 * generator's own population a deterministic search of it found reaching the rule (test/support/witnesses/search.ts),
 * judged by the optimized lowering's certificates over the case's own schema, lowered without a database.
 */
import * as Engine from "@bjornpagen/grizzle-text/base/result"
import type { Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { generate, recorder, simplestChooser } from "@bjornpagen/testing/source"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { CertificateRule } from "#compiler/ir/certificate.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import { loweringEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { lowerOptimized, optimizedInput } from "#compiler/lower/optimize/pipeline.ts"
import { costChosen } from "#compiler/sql/emit.ts"
import type { OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import { admitGenerated } from "#test/support/compile.ts"
import { installedCatalog } from "#test/support/evidence.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	defaultGenConfig,
	type GenConfig,
	type QueryCase,
	type QueryCaseSketch,
	queryCaseSketchGen,
	resolveQueryCase
} from "#test/support/oracle/gen/case.ts"
import { schemaCodes, schemaDesc } from "#test/support/oracle/gen/schema.ts"
import { oraclePlanUnder } from "#test/support/oracle/install/drafted.ts"

/**
 * The strata a witness aims: a containment's owed equality, arms told apart by a tag alone, and a column restricted and
 * substituted at the value the statement holds it at.
 */
export const strataSearched = [
	"R03.containedEquality",
	"R17.elide.disjointArms",
	"propagate.restrict",
	"propagate.substitute"
] as const satisfies ReadonlyArray<OptimizedFeature>

/**
 * The population a witness is drawn from: the generator's own, every feature on at full weight, so a sketch resolves
 * to its case with no draw of its own and a witness is its sketch alone.
 */
const strataConfig: GenConfig = { ...defaultGenConfig, swarm: false }

/** The sketches the search draws. */
export const strataSketchGen: Gen<QueryCaseSketch> = queryCaseSketchGen(strataConfig)

/** The case a witness's sketch resolves to. */
export const resolvedStratum = (sketch: QueryCaseSketch): Gen<QueryCase> =>
	resolveQueryCase(sketch, strataConfig)

/** A case's parameters as the checker declares them. */
const paramDecls = (c: QueryCase): ReadonlyArray<ParamDecl> =>
	Arr.map(Rec.toEntries(c.query.params), ([id, p]): ParamDecl =>
		p.kind === "scalar"
			? { id: ParamId(id), name: id, kind: "scalar", type: p.type }
			: { id: ParamId(id), name: id, kind: "relation", heading: p.heading }
	)

/**
 * The certificate rules the optimized lowering's artifact for `c` rests on, compiled for the snapshot context against
 * the installation's own evidence catalog, as the differential compiles it (support.ts runDifferential); a refusal is
 * the lowering's defect, thrown.
 */
const certifiedRules = (c: QueryCase): ReadonlyArray<CertificateRule> => {
	const params = paramDecls(c)
	const plan = oraclePlanUnder(
		schemaDesc(c.schema),
		identity.schema(parsedSchemaName("strata")),
		schemaCodes(c.schema),
		params
	)
	if (!plan.ok) {
		throw new Error(`a stratum's case plans no installation: ${plan.error.message}`)
	}
	const catalog = installedCatalog(plan.value.installation)
	const lowered = Engine.flatMap(
		Engine.flatMap(admitGenerated({ dag: c.query.dag, params }), (q) =>
			optimizedInput(q, new SharedAnalyses(loweringEvidence("snapshot", catalog), () => true))
		),
		(input) =>
			lowerOptimized(input, {
				binding: costChosen,
				names: plan.value.installation.names,
				catalog,
				subject: { kind: "query" },
				context: "snapshot"
			})
	)
	if (!lowered.ok) {
		throw new Error(`the optimized lowering refuses a stratum's case: ${lowered.error.message}`)
	}
	return Arr.map(lowered.value.certificates, (certificate) => certificate.rule)
}

/**
 * The case a witness's sketch is: its resolution (resolvedStratum), which under strataConfig makes no decision, so it is
 * the sketch's alone; a resolution that made one would be a case the sketch does not determine, thrown.
 */
const sketchedStratum = (sketch: QueryCaseSketch): QueryCase => {
	const resolved = generate(recorder(), resolvedStratum(sketch), simplestChooser)
	if (resolved.tape.length > 0) {
		throw new Error(
			"a stratum's sketch resolves by decisions of its own: its witness is not its sketch alone"
		)
	}
	return resolved.value
}

/** A sketch's judgment: the rules its case's optimized artifact rests on, noted. */
export const judgeStratum = (sketch: QueryCaseSketch, c: Case<OptimizedFeature>) =>
	Effect.sync(() => {
		c.noteAll(certifiedRules(sketchedStratum(sketch)))
	})
