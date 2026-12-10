import { CompileError } from "#compiler/core/errors.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { mapRecord } from "#compiler/core/record.ts"
import {
	type BindingsDesc,
	type BindMapDesc,
	type BindTermDesc,
	type ExprDesc,
	type HeadTermDesc,
	type MatchDesc,
	mapExpr,
	mapHeadTerms,
	type RowsDesc,
	type RuleDesc,
	type SourceDesc
} from "#compiler/ir/desc.ts"
import type {
	InteriorRef,
	OpenBindings,
	OpenBound,
	OpenExpr,
	OpenHead,
	OpenMatch,
	OpenRows,
	OpenRule,
	OpenSource,
	ParentRef,
	VarRef
} from "#compiler/ir/open.ts"
import { selfComparison } from "#compiler/query/build/self-comparison.ts"

/** How an open rule's references are spelled: a variable, a parent variable and an interior stage. */
export interface Spellings {
	readonly var: (ref: VarRef) => string
	readonly parent: (ref: ParentRef) => string
	readonly interior: (ref: InteriorRef) => string
}

const spellBindings = (b: OpenBindings, s: Spellings, at: SourceLoc): BindingsDesc =>
	mapRecord(b, (e, column) => spellExpr(e, s, childLoc(at, column)))

const spellSource = (source: OpenSource, s: Spellings, at: SourceLoc): SourceDesc => {
	switch (source.kind) {
		case "interior":
			return { kind: "interior", id: s.interior(source.id) }
		case "query":
		case "step":
			return { kind: source.kind, query: source.query, bind: spellBind(source.bind, s, at) }
		case "call":
		case "callField":
			return {
				...source,
				args: mapRecord(source.args, (a, arg) =>
					a.kind === "rows"
						? spellRows(a, s, childLoc(at, arg))
						: spellExpr(a, s, childLoc(at, arg))
				)
			}
		case "split":
			return {
				kind: "split",
				split: source.split,
				args: mapRecord(source.args, (a, arg) => spellExpr(a, s, childLoc(at, arg)))
			}
		case "series":
			return {
				kind: "series",
				low: spellExpr(source.low, s, childLoc(at, "low")),
				high: spellExpr(source.high, s, childLoc(at, "high"))
			}
		case "param":
		case "relation":
		case "self":
		case "delta":
		case "context":
		case "row":
			return source
		case "arm":
			return {
				kind: "arm",
				variant: source.variant,
				handle: source.handle,
				value: spellExpr(source.value, s, childLoc(at, "value"))
			}
	}
}

/**
 * A bind map spelled: its terms, and the bind map of each query's rows it binds a relation parameter to, are the
 * importing rule's; the queries are nested scopes, already spelled.
 */
const spellBind = (
	bind: Readonly<Record<string, OpenBound>>,
	s: Spellings,
	at: SourceLoc
): BindMapDesc =>
	mapRecord(bind, (b, param): BindTermDesc =>
		b.kind === "relationParam"
			? b
			: b.kind === "rows"
				? spellRows(b, s, childLoc(at, param))
				: spellExpr(b, s, childLoc(at, param))
	)

/**
 * The rows of a query, a call's argument or a relation parameter's binding, at `at`, its bind map spelled (spellBind).
 */
export const spellRows = (rows: OpenRows, s: Spellings, at: SourceLoc): RowsDesc => ({
	kind: "rows",
	query: rows.query,
	bind: spellBind(rows.bind, s, childLoc(at, "bind"))
})

/**
 * An open expression with every reference spelled, refused where it or a term it holds compares a term with itself
 * (self-comparison.ts selfComparison), located at `at`, the clause that holds it. The spelling reads only the terms its
 * author wrote (spellRule's rule at r.find, spellRows's bind map of a ChangeSet), so it refuses no comparison grizzle
 * writes over them: a query the engine composes over the author's (physical/ddl/rules.ts, a law's upkeep, navigation's
 * correlated imports) may equate a literal of the head with one of a match, `eq(false, false)` where a derived
 * relation's head finds `admitted: false` and a reader matches it at false, true of every row by construction and no
 * comparison the author stated (lane SELFCMP, 2026-12-02: qti-pie's ledger UnadmittedSave, and metis's EffectiveGrant,
 * whose upkeep reads its rules at a fact a write withdraws, its third rule's head literal equated with the fact's).
 */
export const spellExpr = (e: OpenExpr, s: Spellings, at: SourceLoc): ExprDesc => {
	const spelled = mapExpr(e, {
		leaf: (x) =>
			x.kind === "var"
				? { kind: "var", var: s.var(x.var) }
				: x.kind === "parent"
					? { kind: "parent", column: s.parent(x.column) }
					: x,
		term: (x) => spellExpr(x, s, at),
		source: (x) => spellSource(x, s, at)
	})
	const what = selfComparison(spelled)
	if (what !== undefined) {
		throw CompileError.make({ _tag: "MalformedDescription", at, what })
	}
	return spelled
}

/** A head term spelled: an aggregate's argument, a producer's arguments, or the scalar expression. */
const spellHead = (h: OpenHead, s: Spellings, at: SourceLoc): HeadTermDesc =>
	mapHeadTerms(h, (a) => spellExpr(a, s, at))

const spellMatch = (m: OpenMatch, s: Spellings): MatchDesc => ({
	...m,
	source: spellSource(m.source, s, childLoc(m.loc, "bind")),
	bindings: spellBindings(m.bindings, s, childLoc(m.loc, "bindings"))
})

/**
 * An open rule with its own clauses spelled: its matches (each source's bind map and the bindings), its where
 * predicates and its head. Its interior stages, its attachments' children and the queries its sources import are
 * nested scopes, already spelled, and are kept as they are; a relational negation (`absent`) is part of the clause it
 * appears in, its bindings and its source's bind map clause terms, the query it reads nested.
 *
 * The clauses are visited in the order they were written: the matches, then the predicates, then the head, so a
 * spelling that numbers first uses numbers them in reading order.
 */
export const spellRule = (rule: OpenRule, s: Spellings): Omit<RuleDesc, "vars" | "interiors"> => {
	const matches = rule.matches.map((m) => spellMatch(m, s))
	const where = rule.where.map((w, i) => spellExpr(w, s, childLoc(rule.loc, "where", i)))
	const head: Record<string, HeadTermDesc> = {}
	for (const [k, h] of Object.entries(rule.head)) {
		head[k] = spellHead(h, s, childLoc(rule.loc, "head", k))
	}
	return { ...rule, matches, where, head }
}
