import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type BindMapDesc,
	type BindTermDesc,
	type CallArgDesc,
	type ContextDesc,
	type ExprDesc,
	exprChildren,
	type FieldDesc,
	type HeadTermDesc,
	headTerms,
	nestedFields,
	type QueryDesc,
	type QueryStageDesc,
	type RuleDesc,
	type SourceDesc
} from "#compiler/ir/desc.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"

/** A domain's field descriptor. */
type DomainFieldDesc = Extract<FieldDesc, { readonly kind: "domain" }>

/**
 * An input a query needs, by its kind: a scalar parameter, a relation parameter, a read-back's delta source, or the row
 * a write filter is asked at. A bind map binds a scalar parameter by a scalar term and a relation parameter by a
 * relation parameter or rows, each by its name, so an input is read by its kind and never by its text.
 */
export type QueryInput =
	| { readonly kind: "parameter"; readonly name: string }
	| { readonly kind: "relationParameter"; readonly name: string }
	| { readonly kind: "delta"; readonly side: DeltaSide; readonly relation: string }
	| { readonly kind: "row" }

/** An input as a refusal names it. */
const inputText = (input: QueryInput): string => {
	switch (input.kind) {
		case "parameter":
			return `parameter ${input.name}`
		case "relationParameter":
			return `relation parameter ${input.name}`
		case "delta":
			return `delta.${input.side}(${input.relation})`
		case "row":
			return "row"
	}
}

/** The inputs a query needs as a refusal names them, in name order. */
export const inputTexts = (inputs: ReadonlyArray<QueryInput>): ReadonlyArray<string> =>
	inputs.map(inputText).toSorted(compareStrings)

/** The term `bind` binds the name `name` to, none where it names none. */
const boundTerm = (bind: BindMapDesc, name: string): BindTermDesc | undefined =>
	Object.hasOwn(bind, name) ? bind[name] : undefined

/**
 * Whether `bind` binds the input `input`: a scalar parameter by a scalar term of its name, a relation parameter by a
 * relation parameter or rows of its name. A delta source and the row are no parameter, so no bind map binds them.
 */
const boundBy = (input: QueryInput, bind: BindMapDesc): boolean => {
	switch (input.kind) {
		case "parameter": {
			const term = boundTerm(bind, input.name)
			return term !== undefined && term.kind !== "relationParam" && term.kind !== "rows"
		}
		case "relationParameter": {
			const term = boundTerm(bind, input.name)
			return term?.kind === "relationParam" || term?.kind === "rows"
		}
		case "delta":
		case "row":
			return false
	}
}

interface QueryUses {
	/** The stored, closed, derived and world relations the query reads, by name. */
	readonly relations: ReadonlySet<string>
	/** The relations whose changes its delta sources read, by name: a read-back's, inside a ChangeSet. */
	readonly deltas: ReadonlySet<string>
	/** The inputs it needs, each once: what a parameterless definition cannot have. */
	readonly inputs: ReadonlyArray<QueryInput>
	/** The contexts it matches, by name, each as its first match carries it. */
	readonly contexts: ReadonlyMap<string, ContextDesc>
	/** The domains it types a value by, each as written, at any depth of a type: each cast's target and each typed
	 * literal's type (a retype, which the engine writes, declares nothing). */
	readonly domains: ReadonlyArray<DomainFieldDesc>
	/** Whether it searches approximately anywhere, a nearest-neighbour stage of it or of any query it reads, a negation's,
	 * a binding's or a call's among them: a role's query entry does not. */
	readonly approximates: boolean
	/**
	 * The queries it imports under an empty bind map, at any depth, each Description object once, every query one imports
	 * before it: each such import of a match or a negation, and each query a bind map or a call binds rows to under an
	 * empty bind map of its own, wherever the query reads one, that matches no context at any depth. Such an import reads
	 * no parameter of its reader, no outer value and no session's claims, so its rows are a relation of the schema's
	 * alone, a canonical relation's; an import under a bind map, or one matching a context, is read for the closed
	 * imports inside it.
	 */
	readonly closedImports: ReadonlyArray<QueryDesc>
}

/** One walk of a QueryDesc, every part of it that reads a relation, an input, a context, a type or a query. */
class Collector {
	readonly relations = new Set<string>()
	readonly deltas = new Set<string>()
	readonly inputs = new Map<string, QueryInput>()
	readonly contexts = new Map<string, ContextDesc>()
	readonly domains: Array<DomainFieldDesc> = []
	approximates = false
	readonly closedImports = new Set<QueryDesc>()

	query(q: QueryDesc): void {
		this.stage(q.stage)
	}

	#input(input: QueryInput): void {
		this.inputs.getOrInsert(inputText(input), input)
	}

	stage(s: QueryStageDesc): void {
		switch (s.kind) {
			case "rules":
				for (const arm of s.arms) {
					this.rule(arm)
				}
				return
			case "recursive":
				for (const arm of s.recursive.base) {
					this.rule(arm)
				}
				for (const arm of s.recursive.rec) {
					this.rule(arm)
				}
				return
			case "union":
				this.stage(s.input)
				for (const arm of s.arms) {
					this.rule(arm)
				}
				return
			case "attach":
				this.stage(s.input)
				this.query(s.attach.child)
				return
			case "approx":
				this.approximates = true
				this.stage(s.input)
				return
			case "named":
			case "order":
				this.stage(s.input)
				return
			case "take":
				this.stage(s.input)
				if (s.take.kind === "param") {
					this.#input({ kind: "parameter", name: s.take.name })
				}
				return
		}
	}

	rule(r: RuleDesc): void {
		for (const m of r.matches) {
			this.source(m.source)
			for (const e of Object.values(m.bindings)) {
				this.expr(e)
			}
		}
		for (const w of r.where) {
			this.expr(w)
		}
		for (const h of Object.values(r.head)) {
			this.head(h)
		}
		for (const i of r.interiors) {
			for (const arm of i.arms) {
				this.rule(arm)
			}
		}
		for (const a of r.attach) {
			this.query(a.child)
		}
	}

	/**
	 * A query read under a bind map, an import's or a call's rows argument's: what it reads is the importer's, but its
	 * bound parameters are the binding's, not the importer's: only what the binding expressions use, and any input the
	 * binding leaves open (every one, for the empty binding), is an input of the importer. A query read under the empty
	 * binding, but a step's, that matches no context at any depth (`Reads` `schema`), is a closed import of the
	 * importer's, after every closed import inside it; one that matches a context reads its session's claims, no
	 * relation of the schema's alone, and is read for the closed imports inside it.
	 */
	#imported(query: QueryDesc, bind: BindMapDesc, closed: boolean): void {
		const inner = new Collector()
		inner.query(query)
		for (const r of inner.relations) {
			this.relations.add(r)
		}
		for (const r of inner.deltas) {
			this.deltas.add(r)
		}
		for (const [name, c] of inner.contexts) {
			this.contexts.getOrInsert(name, c)
		}
		for (const d of inner.domains) {
			this.domains.push(d)
		}
		this.approximates ||= inner.approximates
		for (const q of inner.closedImports) {
			this.closedImports.add(q)
		}
		if (closed && Object.keys(bind).length === 0 && inner.contexts.size === 0) {
			this.closedImports.add(query)
		}
		for (const input of inner.inputs.values()) {
			if (!boundBy(input, bind)) {
				this.#input(input)
			}
		}
		for (const b of Object.values(bind)) {
			this.#bound(b)
		}
	}

	/** A term a bind map or a call binds: a relation parameter, rows read under their own bind map, or a scalar term. */
	#bound(b: BindTermDesc | CallArgDesc): void {
		if (b.kind === "relationParam") {
			this.#input({ kind: "relationParameter", name: b.name })
		} else if (b.kind === "rows") {
			this.#imported(b.query, b.bind, true)
		} else {
			this.expr(b)
		}
	}

	source(s: SourceDesc): void {
		switch (s.kind) {
			case "relation":
				this.relations.add(s.name)
				return
			case "query":
				this.#imported(s.query, s.bind, true)
				return
			case "step":
				this.#imported(s.query, s.bind, false)
				return
			case "call":
			case "callField":
				for (const a of Object.values(s.args)) {
					this.#bound(a)
				}
				return
			case "split":
				for (const a of Object.values(s.args)) {
					this.expr(a)
				}
				return
			case "series":
				this.expr(s.low)
				this.expr(s.high)
				return
			case "arm":
				this.expr(s.value)
				return
			case "param":
				this.#input({ kind: "relationParameter", name: s.name })
				return
			case "paramOf":
				this.#input({ kind: "relationParameter", name: s.name })
				this.relations.add(s.relation)
				return
			case "delta":
				this.#input({ kind: "delta", side: s.side, relation: s.relation })
				this.deltas.add(s.relation)
				return
			case "row":
				this.#input({ kind: "row" })
				return
			case "context":
				this.contexts.getOrInsert(s.context.name, s.context)
				return
			case "interior":
			case "self":
				return
		}
	}

	head(h: HeadTermDesc): void {
		for (const e of headTerms(h)) {
			this.expr(e)
		}
	}

	expr(e: ExprDesc): void {
		if (e.kind === "param") {
			this.#input({ kind: "parameter", name: e.name })
			return
		}
		if (e.kind === "absent" || e.kind === "exists") {
			this.source(e.source)
			for (const b of Object.values(e.bindings)) {
				this.expr(b)
			}
			return
		}
		if (e.kind === "closedAt" || e.kind === "closedRow" || e.kind === "closedHas") {
			this.relations.add(e.relation)
		}
		if (e.kind === "cast") {
			this.#typed(e.to)
		}
		if (e.kind === "literal" && e.type !== undefined) {
			this.#typed(e.type)
		}
		for (const c of exprChildren(e)) {
			this.expr(c.term)
		}
	}

	/** Each domain `type` names, at any depth. */
	#typed(type: FieldDesc): void {
		nestedFields(type, (d) => {
			if (d.kind === "domain") {
				this.domains.push(d)
			}
		})
	}
}

/**
 * What a query description reads and what inputs it needs, by one walk of every part of it (Collector).
 *
 * A derived relation's definition reads only lower levels and reads no parameter and no context; a role's query entry
 * reads only its base and no parameter, may read contexts, and searches approximately nowhere. These are structural
 * facts of a QueryDesc: the relations its match sources and relational negations name, through imported queries,
 * attachments, interior stages and recursive arms; the contexts it matches; every input it uses, scalar or
 * relation-valued, including a take bound to a parameter; whether any stage of it approximates; and its closed imports.
 * A read-back's delta source is an input too: it exists only inside a ChangeSet.
 */
export const queryUses = (q: QueryDesc): QueryUses => {
	const c = new Collector()
	c.query(q)
	return {
		relations: c.relations,
		deltas: c.deltas,
		inputs: [...c.inputs.values()],
		contexts: c.contexts,
		domains: c.domains,
		approximates: c.approximates,
		closedImports: [...c.closedImports]
	}
}

/** The rules stage under any names `.named()` gives a query or a definition. */
export const unnamed = (stage: QueryStageDesc): QueryStageDesc =>
	stage.kind === "named" ? unnamed(stage.input) : stage

/** Whether a query's own heading carries an attachment: an attach stage on its stage chain, or an arm that attaches. */
const stageAttaches = (stage: QueryStageDesc): boolean => {
	switch (stage.kind) {
		case "attach":
			return true
		case "rules":
			return stage.arms.some((a) => a.attach.length > 0)
		case "recursive":
			return false
		case "union":
			return stageAttaches(stage.input) || stage.arms.some((a) => a.attach.length > 0)
		case "named":
		case "order":
		case "take":
		case "approx":
			return stageAttaches(stage.input)
	}
}

/** Whether a query's delivered heading carries an attachment: a role's query entry, a flat view, does not. */
export const attachesHeading = (q: QueryDesc): boolean => stageAttaches(q.stage)

/**
 * What a query reads at any depth, through every query it imports: the relations it names, in name order, and the
 * contexts it matches. A query that matches none (`schema`) reads relations of the schema's alone, so its rows are the
 * installation's; one that matches a context (`session`) reads the claims of the session that runs it, an input no
 * installation holds, however closed the relations beside it. The one fact the closed imports (queryUses `closedImports`), the
 * canonical relations they admit (analysis/schema.ts) and the key a relation is frozen at (analysis/theory/frozen.ts)
 * read.
 */
type Reads =
	| { readonly kind: "schema"; readonly relations: ReadonlyArray<string> }
	| {
			readonly kind: "session"
			readonly relations: ReadonlyArray<string>
			readonly contexts: NonEmptyReadonlyArray<string>
	  }

/** What `query` reads (`Reads`). */
const readsOf = (query: QueryDesc): Reads => {
	const uses = queryUses(query)
	const relations = [...uses.relations].toSorted(compareStrings)
	const contexts = [...uses.contexts.keys()].toSorted(compareStrings)
	return isNonEmpty(contexts)
		? { kind: "session", relations, contexts }
		: { kind: "schema", relations }
}

/**
 * The relations a closed import `query` reads (queryUses `closedImports`), its rows the schema's alone: a canonical relation's
 * definition, which an installation holds or freezes (analysis/theory/frozen.ts frozenAt). One that matches a context is
 * no closed import, so its reaching here is an internal compiler error.
 */
export const closedReadsOf = (query: QueryDesc): ReadonlyArray<string> => {
	const reads = readsOf(query)
	switch (reads.kind) {
		case "schema":
			return reads.relations
		case "session":
			return defect(
				`a closed import matches no context, which no installation holds, yet this one matches ${reads.contexts.join(", ")}`
			)
	}
}
