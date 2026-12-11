import { unwrap } from "#compiler/core/canonical.ts"
import { type DagDigest, rooted, rowsDigestWithin, StatedFacts } from "#compiler/ir/dag.ts"
import { servedQuery } from "#compiler/ir/derived.ts"
import { makePassContext } from "#compiler/ir/pass.ts"
import { evidenceCatalog, modelViews } from "#compiler/laws/model/catalog.ts"
import { lastPrune } from "#compiler/lower/optimize/prune/index.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"

/**
 * A stored derived relation is identified by what it means, never by its SQL: the digest of the rows its admitted
 * definition's DAG, as its check stated it (check/complete.ts statedRoot, each merge's projection with the outputs its
 * check stated, never the canonical zero a merge spells a term as), yields of the rows it reads, as it reads them
 * (ir/dag.ts rowsDigestWithin), the definition pruned
 * by the last prune, which narrows the sources beside the DAG (lower/optimize/prune lastPrune), so it reads of each
 * relation the columns it binds and the relation's primary key, as a law's check is identified (snapshot/violation.ts
 * checkOf), but with no key a law declares: a key the relations it reads gain or lose yields no other row, and the
 * view's own keys are unique indexes beside it, which a draft adds or drops alone. A change of the definition, of a
 * relation it reads or of a column it reads is a new meaning, and a change of how grizzle lowers, rewrites, analyzes
 * or settles it, or of a key, is none. The snapshot records each view's meaning (deploy/snapshot/types.ts SnapshotRelation), by
 * which a draft creates the view again exactly when its meaning changes (deploy/diff/diff.ts viewDropsOf); a stored
 * table is recorded by its typed columns alone (sql/ast.ts StoredTableShape), so a change of how grizzle lowers its
 * definition changes no record.
 *
 * Each view's meaning, by its derived relation's declared name, in the installation's order of its derived relations.
 */
export const definitionMeanings = (installation: Installation): ReadonlyMap<string, DagDigest> => {
	const catalog = evidenceCatalog({
		laws: installation.laws,
		views: modelViews(installation.laws)
	})
	/** The closed facts every definition's meaning reads, each read once for all of them (ir/dag.ts StatedFacts). */
	const stated = new StatedFacts(installation.checked.closed)
	return new Map(
		installation.checked.derived.map((a) => {
			/** As its check stated it (DerivedRelationAnalysis `stated`), read as its fill reads it (physical/derived/objects.ts
			 * viewObjects): a lower level's stored relation and each stored relation it imports by its table, a live one by
			 * its definition, whose meaning is then its own (ir/derived.ts servedQuery, analysis/schema.ts CheckedSchema
			 * definitionRows). */
			const served = servedQuery(
				{ dag: a.stated, params: a.query.params },
				installation.checked.definitionRows(a.name)
			)
			const pruned = unwrap(
				lastPrune(
					{
						query: { dag: rooted([served.dag.root]), params: [] },
						held: "none",
						certificates: []
					},
					makePassContext({ evidenceContext: "transaction", catalog })
				)
			)
			const dag = pruned.query.dag
			const meaning = unwrap(
				rowsDigestWithin(dag, pruned.narrowing, dag.roots, "derived-definition", stated)
			)
			return [a.name, meaning] as const
		})
	)
}
