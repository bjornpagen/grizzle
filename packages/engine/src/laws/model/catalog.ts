import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { viewContainments } from "#compiler/analysis/derived/drawn.ts"
import { type CatalogKey, theoryCatalog } from "#compiler/analysis/physical/evidence.ts"
import { type DerivedAnalysis, derivedAnalysis } from "#compiler/analysis/schema.ts"
import type { EvidencedTheory } from "#compiler/analysis/theory/theory.ts"
import { type EvidenceCatalog, type ExistenceConstraint, strongest } from "#compiler/ir/evidence.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"

/**
 * Each containment's existence evidence a query may rely on, read off the theory's containment laws alone, whatever
 * discharges each (laws/model/plan.ts ContainmentDischarge): its two sides, the law, and the context the law model's
 * discharge of it holds in, immediate exactly where an immediate native holds it at every statement (the law model's
 * `immediate`), committed-snapshot where a deferred foreign key or the rule judge holds it at COMMIT. A coverage law
 * proves coverage of a range, not the existence of one matching fact, and a containment with a selected side holds only
 * for the facts its selector picks, which no catalog can say: neither gives evidence. The law model states them once
 * (LawModel.existence).
 */
export const existenceConstraints = (
	containments: EvidencedTheory["evidence"]["containments"]
): ReadonlyArray<ExistenceConstraint> =>
	containments.flatMap((c): ReadonlyArray<ExistenceConstraint> =>
		c.coverage || c.from.selection.length > 0 || c.to.selection.length > 0
			? []
			: [
					{
						from: { relation: c.from.relation },
						to: { relation: c.to.relation },
						fields: c.from.fields.map((from, i) => ({
							from,
							to: defined(c.to.fields[i], "a containment pairs its fields one for one")
						})),
						laws: [c.law],
						context: c.context
					}
				]
	)

/**
 * What the derived relations of a schema prove: each one's inherited keys, the first its primary one, each with the
 * unique index its view is installed with, and the containments its definition draws (analysis/derived/drawn.ts
 * viewContainments). An evidence catalog resolves a view's key to its index and reads its containments beside the
 * declared ones (evidenceCatalog).
 */
export interface ViewEvidence {
	readonly keys: ReadonlyArray<CatalogKey>
	readonly containments: ReadonlyArray<ExistenceConstraint>
}

/** No derived relation's evidence: a catalog over the base relations alone. */
export const noViewEvidence: ViewEvidence = { keys: [], containments: [] }

/**
 * The evidence of a schema's derived relations (ViewEvidence), their containments grounded on `existence`, the
 * declared containments' (LawModel.existence):
 *
 * - each inherited key with its unique index, so every compilation that reads a view relies on exactly the indexes the
 *   installation creates; a view's unique index compares its ranges as values;
 * - each containment a definition draws, the view's columns in the target's fields, resting on the laws of the declared
 *   containments its draw rides on, in the strongest of their contexts and committed snapshot, where the view's table
 *   holds its definition's rows: every committed state's. A draw riding on a containment no existence evidence states
 *   (a coverage or a selected side) proves nothing and is dropped.
 */
const derivedEvidence = (
	analysis: DerivedAnalysis,
	existence: ReadonlyArray<ExistenceConstraint>
): ViewEvidence => ({
	keys: analysis.order.flatMap((a) =>
		a.keys.map((k): CatalogKey => ({
			relation: a.name,
			fields: k.fields,
			ranges: [],
			kind: "uniqueIndex",
			constraint: k.index
		}))
	),
	containments: analysis.order.flatMap((a) =>
		viewContainments(analysis.schema.containments, a.query.dag.roots[0]).flatMap(
			(c): ReadonlyArray<ExistenceConstraint> => {
				const hops = c.through.map((h) =>
					existence.filter((e) => e.from.relation === h.relation && e.to.relation === h.target)
				)
				if (hops.some((h) => h.length === 0)) {
					return []
				}
				const rides = hops.flat()
				return [
					{
						from: { relation: a.name },
						to: { relation: c.target },
						fields: c.pairs.map((p) => ({ from: p.left, to: p.right })),
						laws: rides.flatMap((e) => e.laws),
						context: strongest(["committedSnapshot", ...rides.map((e) => e.context)])
					}
				]
			}
		)
	)
})

/** Each law model's view evidence, derived once whatever reads it (modelViews). */
const viewsOfModel = new WeakMap<LawModel, ViewEvidence>()

/**
 * The evidence of a law model's derived relations (derivedEvidence): those of its checked schema, their containments
 * grounded on its own (LawModel.existence), so a pure function of the model, derived once per model however many
 * readers read it (generate's configured artifacts and its served ones over one basis, an installation's worlds, its
 * views' meanings), where each derived it again.
 */
export const modelViews = (model: LawModel): ViewEvidence => {
	const known = viewsOfModel.get(model)
	if (known !== undefined) {
		return known
	}
	const views = derivedEvidence(derivedAnalysis(model.checked), model.existence)
	viewsOfModel.set(model, views)
	return views
}

/** What a catalog is built from: the schema's law model, and its derived relations' evidence (derivedEvidence). */
export interface CatalogSchema {
	readonly laws: LawModel
	readonly views: ViewEvidence
}

/** The catalog of a schema.
 *
 * The evidence catalog a schema's templates are compiled against: the one builder every compilation's catalog comes
 * from (a query, a write's placement and read-backs, a derived definition's installation), so each relies on exactly
 * the constraints and indexes the installation creates.
 *
 * Every key a rewrite may rely on resolves to the constraint ownership derived for it, a derived relation's inherited
 * key to the unique index its view is installed with (derivedEvidence), and every containment to the native
 * object the law model specialized it into (LawModel.existence, existenceConstraints). The kind follows the object: an
 * immediate foreign key, a deferred one, a PERIOD foreign key, a roster's domain, or a table CHECK reading a closed
 * side's constant (ClosedCheck). The evidence admission (`admit`) then decides, per execution context, which of them
 * may prove anything. */
export const evidenceCatalog = (schema: CatalogSchema): EvidenceCatalog =>
	theoryCatalog(schema.laws.catalog, schema.views.keys, [
		...schema.laws.existence,
		...schema.views.containments
	])
