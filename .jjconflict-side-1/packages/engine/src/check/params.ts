import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { refuseCheck, refuseCheckGap } from "#compiler/check/fail.ts"
import type { CheckSession } from "#compiler/check/session.ts"
import { canonicalTag, type TaggedValue } from "#compiler/core/canonical.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings, mapInput } from "#compiler/core/order.ts"
import {
	type AttachDesc,
	type BindingsDesc,
	type BindTermDesc,
	type ExprDesc,
	type HeadTermDesc,
	type ImportDesc,
	type Inferred,
	type InteriorDesc,
	type Located,
	type MatchDesc,
	mapQueryParams,
	type ParamSpelling,
	type ParamsAs,
	type ParamTyping,
	type QueryDesc,
	type QueryStageDesc,
	type RecursiveDesc,
	type RuleDesc,
	type SourceDesc,
	type TakeDesc
} from "#compiler/ir/desc.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { commonType, compatible } from "#compiler/scalar/compute/types.ts"
import { searchedOnly, storedOnly } from "#compiler/scalar/registry.ts"

/**
 * A parameter is of one kind once a use types it: a scalar of the type its uses declare, a Text.matches pattern of the
 * flags its uses read it under, a relation of the heading every use declares, or a relation parameter its ChangeSet binds to a query whose one evaluation its uses read
 * (`bound`, CheckSession `bound`), which its caller never passes. Until its first use is checked it is untyped.
 */
type Entry =
	| { readonly kind: "untyped" }
	| { readonly kind: "scalar"; readonly type: ScalarType }
	| { readonly kind: "pattern"; readonly flags: MatchFlags }
	| { readonly kind: "relation"; readonly heading: Heading }
	| { readonly kind: "bound" }

const untyped: Entry = { kind: "untyped" }

const sameHeading = (a: Heading, b: Heading): boolean =>
	a.length === b.length &&
	a.every((c, i) => {
		const d = b[i]
		return d !== undefined && c.name === d.name && compatible(c.type, d.type)
	})

/**
 * One parameter of a namespace the checker's walk resolves (resolveQuery): one of the query's own, typed by the
 * declarations of its uses, or one of an imported query's, which its import's bind map replaces at every use, so
 * nothing types it.
 *
 * `param(name, descriptor)` declares a scalar parameter of the descriptor's type at each of its uses, and the
 * declarations of one parameter unify within a query: they must be compatible (scalar/compute/types.ts compatible), and
 * where they differ only in a numeric typmod or a text refinement, the parameter widens to their common type, as
 * PostgreSQL's own common-type rule does. Its placeholder is bound as the base type, plain text for regex text. A
 * relation parameter has a declared heading, and every use declares the same one. One parameter is never both a
 * scalar and a relation parameter, and no parameter is bytes or holds a bytes field. `take("batch")` joins the
 * parameters as int4.
 */
export class ParamCell {
	readonly name: string
	readonly id: ParamId
	#entry: Entry

	constructor(name: string, entry: Entry) {
		this.name = name
		this.id = ParamId(name)
		this.#entry = entry
	}

	/**
	 * Its identity in a resolved Description's canonical text (core/canonical.ts): its name, the one parameter of that name
	 * its namespace declares, as an import's term reads it (check/checker.ts boundTerm), so two existences of one
	 * Description are one mark wherever they bind a parameter (checker.ts #marks), a unit step's channel among them.
	 */
	[canonicalTag](): TaggedValue {
		return { tag: "param", payload: this.name }
	}

	/**
	 * Records a use of the parameter as a scalar at `type`, the type the use declares; a stored-only type
	 * (scalar/registry.ts storedOnly), as bytes is, which no parameter carries, is refused.
	 */
	use(type: ScalarType, loc: SourceLoc): ParamId {
		if (storedOnly(type)) {
			return refuseCheckGap(loc, { kind: "storedParam", param: this.name, type: typeLabel(type) })
		}
		if (searchedOnly(type)) {
			return refuseCheckGap(loc, { kind: "searchParam", param: this.name, type: typeLabel(type) })
		}
		const prior = this.#entry
		switch (prior.kind) {
			case "relation":
			case "bound":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "relation" })
			case "pattern":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "pattern" })
			case "untyped":
				this.#entry = { kind: "scalar", type }
				return this.id
			case "scalar":
				if (!compatible(prior.type, type)) {
					refuseCheck(loc, {
						kind: "incompatibleUses",
						param: this.name,
						first: typeLabel(prior.type),
						second: typeLabel(type)
					})
				}
				this.#entry = { kind: "scalar", type: commonType(prior.type, type) }
				return this.id
		}
	}

	/**
	 * Records a use of the parameter as a relation with its declared heading; a heading of a stored-only field, which no
	 * parameter carries, is refused.
	 */
	relationUse(heading: Heading, loc: SourceLoc): ParamId {
		const stored = heading.find((c) => storedOnly(c.type) || searchedOnly(c.type))
		if (stored !== undefined) {
			return refuseCheckGap(loc, {
				kind: "storedRelationField",
				param: this.name,
				field: stored.name,
				type: typeLabel(stored.type)
			})
		}
		const prior = this.#entry
		switch (prior.kind) {
			case "scalar":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "scalar" })
			case "pattern":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "pattern" })
			case "bound":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "bound" })
			case "untyped":
				this.#entry = { kind: "relation", heading }
				return this.id
			case "relation":
				if (!sameHeading(prior.heading, heading)) {
					refuseCheck(loc, { kind: "relationHeadings", param: this.name })
				}
				return this.id
		}
	}

	/**
	 * Records a use of the parameter as a relation parameter its ChangeSet binds to a query, whose one evaluation the use
	 * reads (CheckSession `bound`): it is never passed, so it declares nothing (`decl`). A scalar use of it is refused
	 * (`use`), and every use of its name reads it so, so none declares it a relation of the caller's.
	 */
	boundUse(loc: SourceLoc): ParamId {
		const prior = this.#entry
		switch (prior.kind) {
			case "scalar":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "scalar" })
			case "pattern":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "pattern" })
			case "relation":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "bound" })
			case "untyped":
			case "bound":
				this.#entry = { kind: "bound" }
				return this.id
		}
	}

	/**
	 * Records a use of the parameter as a Text.matches pattern under `flags` (Text.patternParam): every use of its name reads
	 * it so, under one flags, and no use reads it as a scalar or a relation.
	 */
	patternUse(flags: MatchFlags, loc: SourceLoc): ParamId {
		const prior = this.#entry
		switch (prior.kind) {
			case "scalar":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "scalar" })
			case "relation":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "relation" })
			case "bound":
				return refuseCheck(loc, { kind: "paramKinds", param: this.name, also: "bound" })
			case "pattern":
				if (prior.flags !== flags) {
					refuseCheck(loc, {
						kind: "patternFlags",
						param: this.name,
						first: prior.flags,
						second: flags
					})
				}
				return this.id
			case "untyped":
				this.#entry = { kind: "pattern", flags }
				return this.id
		}
	}

	/** The parameter's declaration, none for one its ChangeSet binds to a query, refused at `loc` when no use typed it. */
	decl(loc: SourceLoc): ReadonlyArray<ParamDecl> {
		const e = this.#entry
		switch (e.kind) {
			case "scalar":
				return [{ id: this.id, name: this.name, kind: "scalar", type: e.type }]
			case "pattern":
				return [{ id: this.id, name: this.name, kind: "pattern", flags: e.flags }]
			case "relation":
				return [{ id: this.id, name: this.name, kind: "relation", heading: e.heading }]
			case "bound":
				return []
			case "untyped":
				return refuseCheck(loc, { kind: "uncheckedParam", param: this.name })
		}
	}
}

/**
 * A parameter an imported query's bind map binds, which the checker itself writes: the state and parent parameters of
 * a factored recursive step's transitions (recursion/factor.ts).
 */
export const boundParam = (name: string): ParamCell => new ParamCell(name, untyped)

/**
 * A description's references once the checker resolves them: each parameter reference carries its cell, and a typed
 * literal states an inferred field's descriptor, as a Description grizzle writes itself may (ir/desc.ts Inferred).
 */
export type Resolved = ParamsAs<{ readonly cell: ParamCell }, ParamTyping>

export type ResolvedQuery = QueryDesc<Located, Resolved>
export type ResolvedStage = QueryStageDesc<Located, Resolved>
export type ResolvedRecursive = RecursiveDesc<Located, Resolved>
export type ResolvedTake = TakeDesc<Resolved>
export type ResolvedAttach = AttachDesc<Located, Resolved>
export type ResolvedInterior = InteriorDesc<Located, Resolved>
export type ResolvedRule = RuleDesc<Located, Resolved>
export type ResolvedMatch = MatchDesc<Located, Resolved>
export type ResolvedSource = SourceDesc<Located, Resolved>
export type ResolvedBindings = BindingsDesc<Located, Resolved>
export type ResolvedBound = BindTermDesc<Located, Resolved>
export type ResolvedImport = ImportDesc<Located, Resolved>
export type ResolvedHead = HeadTermDesc<Located, Resolved>
export type ResolvedExpr = ExprDesc<Located, Resolved>

/**
 * The parameters of one query, its attachments and interiors included: the cells the walk minted for the query's own
 * namespace (ir/desc.ts mapQueryParams), which queryParamNames reads too, so the declared parameters are exactly the
 * description's.
 */
export class ParamTable {
	readonly #cells: ReadonlyArray<ParamCell>
	readonly #named: ReadonlyMap<string, ParamCell>
	readonly size: number

	constructor(cells: ReadonlyArray<ParamCell>) {
		this.#cells = cells.toSorted(mapInput(compareStrings, (c: ParamCell) => c.name))
		this.#named = new Map(cells.map((c) => [c.name, c] as const))
		this.size = cells.length
	}

	/** The query's own parameter of `name`, none where the query names none. */
	cell(name: string): ParamCell | undefined {
		return this.#named.get(name)
	}

	/** Whether `cell` is one of the query's own parameters, never an imported query's or one the checker writes. */
	owns(cell: ParamCell): boolean {
		return this.#named.get(cell.name) === cell
	}

	/** The declared parameters, in name order, refused at `loc` for a parameter no checked use typed. */
	decls(loc: SourceLoc): ReadonlyArray<ParamDecl> {
		return this.#cells.flatMap((c) => c.decl(loc))
	}
}

/** The cell of `name` in a namespace, minted at its first reference. */
const cellIn = (cells: Map<string, ParamCell>, name: string, mint: () => ParamCell): ParamCell => {
	const known = cells.get(name)
	if (known !== undefined) {
		return known
	}
	const cell = mint()
	cells.set(name, cell)
	return cell
}

/** An imported query's namespace: its own cells, which its bind map replaces. */
const importedNamespace = (): ParamSpelling<Resolved["param"]> => {
	const cells = new Map<string, ParamCell>()
	return {
		param: (name) => ({ cell: cellIn(cells, name, () => boundParam(name)) }),
		imported: importedNamespace
	}
}

/**
 * `q` resolved as every import of it is (ir/desc.ts ParamWalk, an imported query's own namespace): once for its
 * identity in `session` (CheckSession `resolved`), so a closed import of it built from this resolution stands at the key
 * every importer of it reads (check/checker.ts importedKey).
 */
export const resolveImport = (
	q: QueryDesc<Located, Inferred>,
	session: CheckSession
): ResolvedQuery => {
	const known = session.resolved.get(q)
	if (known !== undefined) {
		return known
	}
	const walked = mapQueryParams<{ readonly cell: ParamCell }, ParamTyping>(
		q,
		importedNamespace(),
		session.resolved
	)
	session.resolved.set(q, walked)
	return walked
}

/**
 * A query description resolved for the checker, in the one walk over its parameters (ir/desc.ts mapQueryParams): each
 * parameter reference carries its cell, and the table holds the query's own.
 */
export const resolveQuery = (
	q: QueryDesc<Located, Inferred>,
	session: CheckSession
): { readonly query: ResolvedQuery; readonly params: ParamTable } => {
	const own = new Map<string, ParamCell>()
	const query = mapQueryParams<{ readonly cell: ParamCell }, ParamTyping>(
		q,
		{
			param: (name) => ({ cell: cellIn(own, name, () => new ParamCell(name, untyped)) }),
			imported: importedNamespace
		},
		session.resolved
	)
	return { query, params: new ParamTable([...own.values()]) }
}
