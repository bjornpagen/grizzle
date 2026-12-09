import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	analyzedDefinition,
	type DeclaredColumn,
	definitionRead
} from "#compiler/analysis/derived/analyze.ts"
import type { SchemaContainments } from "#compiler/analysis/derived/drawn.ts"
import { type InheritedKey, inheritedKeys } from "#compiler/analysis/logical/derived.ts"
import type { AdmittedQuery } from "#compiler/check/index.ts"
import type { SchemaReading } from "#compiler/check/schema.ts"
import type { CheckSession } from "#compiler/check/session.ts"
import { nominal } from "#compiler/core/brand.ts"
import { type CompileError, ruleRefused } from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { QueryDesc } from "#compiler/ir/desc.ts"
import type { ViewRead } from "#compiler/ir/keys.ts"
import type { SharedAnalyses } from "#compiler/logical/annotate.ts"
import type { WholeKey } from "#compiler/logical/props.ts"

declare const worldQueryBrand: unique symbol

/**
 * A query entry's checked definition (WorldAnalysis `query`), which its role's world alone lowers
 * (physical/derived/definition.ts lowerWorldView): its every read of a member of a unit the role's scope binds is a read
 * at the claims' keys, so no lowering of it under reality's world, which reads every row, can be stated
 * (lowerDefinition takes no WorldQuery).
 */
export type WorldQuery = AdmittedQuery & { readonly [worldQueryBrand]: true }

/** A checked definition that is no query entry's (WorldQuery), which lowerDefinition lowers under the rows it is given. */
export type RowsQuery = AdmittedQuery & { readonly [worldQueryBrand]?: never }

const worldQuery = nominal<AdmittedQuery, WorldQuery>()

/** A query entry of a role, as the role's Description records it. */
export interface WorldEntry {
	readonly name: string
	readonly query: QueryDesc
	readonly loc: SourceLoc
}

export interface WorldAnalysis {
	readonly name: string
	readonly loc: SourceLoc
	/** The definition as checked (analyze.ts AnalyzedDefinition `checked`), which its role's world alone lowers
	 * (WorldQuery), the lowering annotating it after (physical/derived/definition.ts lowerWorldView): as a derived
	 * relation's (analyze.ts DerivedRelationAnalysis `query`), its nodes are its imports' forms (ir/derived.ts
	 * storedForms), so its view reads each stored import by its table. */
	readonly query: WorldQuery
	/** The definition's heading: the view's columns, in canonical order, each a declared name of the view. */
	readonly heading: NonEmptyReadonlyArray<DeclaredColumn>
	/** The relations of the base the definition reads, sorted. */
	readonly reads: ReadonlyArray<string>
	/** The contexts the definition matches, by declared name, sorted. */
	readonly contexts: ReadonlyArray<string>
	/** The view as a Base over it reads it: the definition's heading and its keys (`worldKeys`), narrowest first, each
	 * resting on the definition's proof, which the checker stamps on every Base over it. */
	readonly read: ViewRead
}

/**
 * The keys of a definition whose root proves `inherited` and is read whole as `whole`, over its declared heading
 * `heading`: the inherited ones where there are any; else the whole heading, the one key of rows of one heading group,
 * a set; else none for rows told apart as a set's members alone (logical/props.ts Distinctness), two of which may be
 * natively equal, as a live derived relation over the definition has none; undefined for rows of several heading
 * groups, which no view holds.
 */
const worldKeys = (
	inherited: ReadonlyArray<InheritedKey<DeclaredColumn>>,
	whole: WholeKey,
	heading: NonEmptyReadonlyArray<DeclaredColumn>
): ReadonlyArray<InheritedKey<DeclaredColumn>> | undefined => {
	if (isNonEmpty(inherited)) {
		return inherited
	}
	switch (whole.kind) {
		case "set":
			return [{ columns: heading, proof: whole.key, root: whole.key }]
		case "members":
			return []
		case "groups":
			return undefined
	}
}

/**
 * The analysis of one query entry over its base's checked schema.
 *
 * World relation analysis: a role's query entry, checked over its base, with its heading and its keys.
 *
 * A query entry is a definition, as a derived relation's is (analyze.ts), installed as a plain view in the role's
 * schema instead of a materialized one (physical/ddl/roles.ts). A role's checked schema analyzes each of its query
 * entries when it is built (analysis/schema.ts): analyzeWorld checks the definition over the base's checked schema in
 * `session`, the role's one session of its entries' checks, where it may match a context, annotates it through
 * `analyses`, the role's one store of their analyses, under the evidence that keys each Base over a derived relation by
 * its view's keys (logical/annotate.ts queryEvidence), so an import two entries read is one node, annotated once, and
 * reads:
 *
 * - its heading, the view's columns in canonical order;
 * - its keys (`worldKeys`): the root's minimal candidate keys (analysis/logical/derived.ts inheritedKeys), narrowest
 *   first, or the whole heading when nothing narrower is proven, since a query is a set, or none for rows two of which
 *   may be apart in a float zero's sign alone, which no key holds of, as a derived relation over the definition has
 *   none. A view's keys rest on its definition's evidence and no index states them, so no key is refused for its
 *   B-tree entry, and a definition of at most one fact is keyed by its first column;
 * - what it reads: the stored, closed and derived relations of the base its Bases and Closed sources name, and the
 *   contexts it matches;
 * - the view as a Base over it reads it (`read`): its heading and its keys, and the dependencies its columns hold over
 *   the base's declared containments, collected once for the base (drawn.ts SchemaContainments).
 *
 * It refuses, at the entry's location, a definition whose delivered rows carry an attachment or are a union of several
 * heading groups, and one with an empty heading (UnsupportedOperation), exactly as a derived relation's: a view has one
 * flat heading of at least one column; and, at its field, a heading name the declared-name rule refuses
 * (MalformedDescription) or two that convert to one column (IdentifierCollision), as a derived relation's
 * (analyze.ts declaredHeading). What role admission refuses before (a parameter, an attachment on the
 * definition's own heading, an approximate search, a relation outside the base) is schema/world.ts's. A world view
 * evaluates its own expressions on facts outside the world, which is safe because no expression raises
 * (scalar/compute/registry.ts Totality).
 */
export const analyzeWorld = (
	base: SchemaReading & { readonly containments: SchemaContainments },
	entry: WorldEntry,
	session: CheckSession,
	analyses: SharedAnalyses
): Result.Result<WorldAnalysis, CompileError> => {
	const definition = analyzedDefinition(
		base,
		`world ${entry.name}`,
		entry.query,
		entry.name,
		entry.loc,
		session,
		analyses
	)
	if (!definition.ok) {
		return definition
	}
	const { checked, root, analyzed, heading, declared } = definition.value
	const props = defined(analyzed.props.get(root), "a definition's root, kept")
	const keys = worldKeys(
		inheritedKeys(root, declared, props.keys, props.prove, () => true),
		props.whole(),
		declared
	)
	if (keys === undefined) {
		return Result.err(
			ruleRefused(
				entry.loc,
				"a derived definition has one heading: a stored table holds one heading group"
			)
		)
	}
	const reads = new Set<string>()
	const contexts = new Set<string>()
	for (const node of topoOrder(analyzed.dag)) {
		if (node.kind === "Base") {
			reads.add(node.relation)
		}
		if (node.kind === "Closed") {
			reads.add(node.closed)
		}
		if (node.kind === "Context") {
			contexts.add(node.context)
		}
	}
	return Result.ok({
		name: entry.name,
		loc: entry.loc,
		query: worldQuery(checked),
		heading: declared,
		reads: [...reads].toSorted(compareStrings),
		contexts: [...contexts].toSorted(compareStrings),
		read: definitionRead(base.containments, root, heading, keys)
	})
}
