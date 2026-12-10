import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { baseTypeRef, qualifiedType } from "#compiler/ir/physical.ts"
import type { HeadingColumn } from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	type LowerContext,
	type Lowerers,
	nodeLabel,
	type NodeLowerer,
	refuseFault
} from "#compiler/lower/conservative/context.ts"
import type { ContextClaims, ContextColumn, ContextSource } from "#compiler/sql/ast.ts"
import { col, columnDefinition, provedCore, select, target } from "#compiler/sql/build.ts"
import type { NameOrigin } from "#compiler/sql/naming.ts"

/**
 * The type a context field's claim is judged by (sql/ast.ts ContextColumn `judged`): its field's own, a domain's or a
 * pattern's domain (the lowering's physical type), or, for a closed id, its roster's domain, which admits a live
 * handle's code alone; else its base.
 */
const judgedType = (cx: LowerContext, t: ScalarType): TypeRef => {
	const base = baseOf(t)
	return t.domain === undefined && base.carrier === "code"
		? qualifiedType(cx.names.rosterDomain(base.roster.closed))
		: cx.typeRef(t)
}

/**
 * Context: a context's one fact, read where its reader stands (contextSourceOf).
 *
 *   SELECT r1.c1, r1.c2 FROM <Session's fact, holding exactly sid and sub> AS r1(c1 text COLLATE pg_c_utf8, c2 uuid)
 *
 * A context belongs to no schema and installs nothing: every reader reads the claims where it stands, a view of a role
 * and a statement a Db sends alike, each as its names read them (ir/physical.ts ClaimsReading). The read holds one row
 * when the claims hold the context, none otherwise, so it is at most one fact, a set without DISTINCT. A Context's
 * heading is every field the context declares, at least one (ir/desc.ts ContextDesc) and never pruned, so a verified
 * read holds the member to exactly the keys the Db path writes for it (adapter/db/claims.ts), and a member holding any
 * other keys is refused where the context is read. Each claim is judged by its field's own type (judgedType): a
 * domain's, a pattern's or a roster's domain, else its base, so a claim its refinement refuses raises 23514 wherever
 * the context is read, whoever set the claims, a Db or a direct writer by hand; and each field is a column of it,
 * delivered by its base type, the type a relation parameter's arrays read (input-set/). A text field is collated
 * pg_catalog.pg_c_utf8, as every stored text column is.
 */
const lowerContext: NodeLowerer<"Context"> = (node, cx) => {
	if (!isNonEmpty(node.heading)) {
		return refuseFault(nodeLabel(node), { kind: "contextFields" })
	}
	const source = contextSourceOf(cx, node.context, node.heading, { kind: "node", node: node.id })
	return select(
		provedCore(
			"oneRow",
			source.columns.map((c) => target(col(source.alias, c.column.name))),
			[source],
			[]
		)
	)
}

/**
 * The source of the claims of the context `context` over its heading `heading`, every field it declares (lowerContext),
 * its names `origin`'s, read where the lowering's names read claims (ir/physical.ts ClaimsReading): verified, through
 * the installation's claims reader, what an object the installation creates reads; entered, from the settings a Db's
 * prologue filled, what a statement a Db sends reads. One row where the claims hold the context, none otherwise, each
 * claim judged by its field's own type. A Context node's lowering reads it, and so does a borrow statement whose key a
 * context field binds (write/borrow/plan.ts).
 */
export const contextSourceOf = (
	cx: LowerContext,
	context: string,
	heading: NonEmptyReadonlyArray<HeadingColumn>,
	origin: NameOrigin
): ContextSource => ({
	kind: "context",
	context,
	columns: mapNonEmpty(heading, (c): ContextColumn => ({
		field: c.name,
		column: columnDefinition(cx.supply.column(origin), baseTypeRef(cx.names, c.type)),
		judged: judgedType(cx, c.type)
	})),
	refusal: cx.names.refusal,
	claims: sourceClaims(cx),
	inner: cx.relationAlias(origin),
	alias: cx.relationAlias(origin)
})

/** Where a context source of `cx` reads its claims (sql/ast.ts ContextClaims), as its names read them. */
const sourceClaims = (cx: LowerContext): ContextClaims => {
	const claims = cx.names.claims
	switch (claims.kind) {
		case "verified":
			return { kind: "verified", reader: claims.reader }
		case "entered":
			return claims
	}
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const contextLowering: Lowerers<"Context"> = { Context: lowerContext }
