import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { mapRecord } from "#compiler/core/record.ts"
import {
	type AttachDesc,
	type BindingsDesc,
	type BindMapDesc,
	type BindTermDesc,
	type ExprDesc,
	type HeadTermDesc,
	type InteriorDesc,
	type MatchDesc,
	mapBindingTerms,
	mapExpr,
	mapHeadTerms,
	type QueryDesc,
	type QueryStageDesc,
	type RowsDesc,
	type RuleDesc,
	type SourceDesc,
	type VarDesc
} from "#compiler/ir/desc.ts"

/** A world relation as inlineWorlds reads it: its name, its definition, and the fields of its heading. */
interface InlinedWorld {
	readonly name: string
	readonly definition: QueryDesc
	readonly fields: ReadonlyArray<string>
}

/**
 * A query over a role as its base reads it (inlineWorlds): unchanged, where it reads no world relation of the role, each
 * relation it reads one its role holds whole, the base's own, so the base reads the query itself; or inlined, where it
 * reads one (a source, a match or a variable's origin naming it), the query with each read of a world relation reading
 * the relation's definition.
 */
export type InlinedQuery =
	| { readonly kind: "unchanged" }
	| { readonly kind: "inlined"; readonly query: QueryDesc }

/**
 * A program over a role, read over the role's base for planning.
 *
 * A role's world relation is a view over its base, and the indexes that serve a program reading it are the base
 * tables' indexes its definition reads through. inlineWorlds rewrites a query over a role so that each match of a world
 * relation imports its definition instead, a query source over the base, under the same bindings: the definition's
 * heading is the world relation's, so every binding names the same column. A whole entry is the base relation of its
 * name and stays. The workload's plan reads the inlined query over the base (program/workload/compile.ts queryRead and
 * plannedRead, through analyzedQuery), its footprint and its access paths reading base relations only, so a program
 * over a role plans exactly the indexes its views' definitions need, and a world relation's own name, which may be a
 * base relation's, never reaches an index. A variable a world relation's field named is a fresh one over the base.
 *
 * A match of a world relation reads the view by its whole heading (check/checker.ts source), keyed by the keys the
 * view's analysis proves, while a matched query is keyed by its heading alone (check/checker.ts #sourceKeys). So the
 * import binds every field of the heading: each field the match leaves unbound to a variable of its own, spelled
 * `__world<n>.<field>` for the rule's n-th match, which no scope a caller names spells (core/identity.ts
 * parseNameCharacters). A fold the role admits binds a key of the view, which determines every other field, so it reads
 * the same facts, each once, through the import; one that binds none is refused (FoldOverProjection) by the program's
 * own check over the role (program/compile.ts compileQuery). A negated match binds only what it constrains, and
 * imports the definition under its bindings.
 *
 * `query`, over `role`, the role's checked schema: inlined, every match of a world relation importing its definition,
 * where it reads one; else unchanged, the query itself being what the base reads.
 */
export const inlineWorlds = (query: QueryDesc, role: CheckedSchema): InlinedQuery => {
	const worlds = new Map<string, InlinedWorld>(
		role.entries.flatMap((e) =>
			e.kind === "world"
				? [
						[
							e.name,
							{
								name: e.name,
								definition: e.entry.query,
								fields: e.analysis.read.heading.map((c) => c.name)
							}
						] as const
					]
				: []
		)
	)
	/** The world relations the query reads, by name, each where it is inlined. */
	const read = new Set<string>()
	const source = (s: SourceDesc): SourceDesc => {
		switch (s.kind) {
			case "relation": {
				const world = worlds.get(s.name)
				if (world === undefined) {
					return s
				}
				read.add(s.name)
				return { kind: "query", query: world.definition, bind: {} }
			}
			case "query":
			case "step":
				return { ...s, query: inQuery(s.query), bind: bound(s.bind) }
			case "call":
			case "callField":
				return {
					...s,
					args: mapRecord(s.args, (a) => (a.kind === "rows" ? rows(a) : expr(a)))
				}
			case "split":
				return { ...s, args: mapRecord(s.args, expr) }
			case "series":
				return { ...s, low: expr(s.low), high: expr(s.high) }
			case "param":
			case "paramOf":
			case "interior":
			case "self":
			case "delta":
			case "context":
			case "row":
				return s
			case "arm":
				return { ...s, value: expr(s.value) }
		}
	}
	/** A bind map's terms and bound rows read through the worlds; a relation parameter of the importer as it is. */
	const bound = (bind: BindMapDesc): BindMapDesc =>
		mapRecord(bind, (b): BindTermDesc =>
			b.kind === "relationParam" ? b : b.kind === "rows" ? rows(b) : expr(b)
		)
	const rows = (a: RowsDesc): RowsDesc => ({
		kind: "rows",
		query: inQuery(a.query),
		bind: bound(a.bind)
	})
	const bindings = (b: BindingsDesc): BindingsDesc => mapBindingTerms(b, expr)
	const expr = (e: ExprDesc): ExprDesc => mapExpr(e, { leaf: (x) => x, term: expr, source })
	const head = (t: HeadTermDesc): HeadTermDesc => mapHeadTerms(t, expr)
	const variable = (v: VarDesc): VarDesc => {
		if (v.origin === undefined || !worlds.has(v.origin.relation)) {
			return v
		}
		read.add(v.origin.relation)
		return { ...v, origin: undefined }
	}
	/** A match of the rule at `place`, with the variables it adds for the fields of a world relation it leaves unbound. */
	const match = (
		m: MatchDesc,
		place: number
	): { readonly match: MatchDesc; readonly vars: ReadonlyArray<VarDesc> } => {
		const world = m.source.kind === "relation" ? worlds.get(m.source.name) : undefined
		if (world === undefined) {
			return {
				match: { ...m, source: source(m.source), bindings: bindings(m.bindings) },
				vars: []
			}
		}
		read.add(world.name)
		const fresh = world.fields.flatMap((field) =>
			Object.hasOwn(m.bindings, field)
				? []
				: [{ field, v: { id: `__world${place}.${field}`, origin: undefined, loc: m.loc } }]
		)
		return {
			match: {
				...m,
				source: { kind: "query", query: world.definition, bind: {} },
				bindings: {
					...bindings(m.bindings),
					...Object.fromEntries(fresh.map(({ field, v }) => [field, { kind: "var", var: v.id }]))
				}
			},
			vars: fresh.map(({ v }) => v)
		}
	}
	const interior = (i: InteriorDesc): InteriorDesc => ({ ...i, arms: mapNonEmpty(i.arms, rule) })
	const attach = (a: AttachDesc): AttachDesc => ({ ...a, child: inQuery(a.child) })
	const rule = (r: RuleDesc): RuleDesc => {
		const matched = r.matches.map(match)
		return {
			...r,
			vars: [...r.vars.map(variable), ...matched.flatMap((m) => m.vars)],
			matches: matched.map((m) => m.match),
			where: r.where.map(expr),
			head: Object.fromEntries(Object.entries(r.head).map(([field, t]) => [field, head(t)])),
			interiors: r.interiors.map(interior),
			attach: r.attach.map(attach)
		}
	}
	const stage = (s: QueryStageDesc): QueryStageDesc => {
		switch (s.kind) {
			case "rules":
				return { ...s, arms: mapNonEmpty(s.arms, rule) }
			case "recursive":
				return {
					...s,
					recursive: {
						...s.recursive,
						base: mapNonEmpty(s.recursive.base, rule),
						rec: mapNonEmpty(s.recursive.rec, rule)
					}
				}
			case "union":
				return { ...s, input: stage(s.input), arms: mapNonEmpty(s.arms, rule) }
			case "attach":
				return { ...s, input: stage(s.input), attach: attach(s.attach) }
			case "named":
			case "order":
			case "take":
			case "approx":
				return { ...s, input: stage(s.input) }
		}
	}
	const inQuery = (q: QueryDesc): QueryDesc => ({ ...q, stage: stage(q.stage) })
	const inlined = inQuery(query)
	return read.size > 0 ? { kind: "inlined", query: inlined } : { kind: "unchanged" }
}
