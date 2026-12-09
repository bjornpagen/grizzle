import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { ConstraintName, LawId, NodeId, ParamId } from "#compiler/core/ids.ts"
import type { KeySet } from "#compiler/ir/rel.ts"

/**
 * The validity contexts evidence can hold in, least demanding first, the one order every consumer reads: a query's own
 * facts hold wherever it runs, an immediate constraint at every statement, and a committed-snapshot fact (a deferred
 * law's, which holds at COMMIT) only in a snapshot of committed facts. A claim resting on several needs the last of them
 * (strongest).
 */
export const evidenceContexts = ["queryLocal", "immediate", "committedSnapshot"] as const
export type EvidenceContext = (typeof evidenceContexts)[number]

/**
 * The execution contexts a template is compiled for: `snapshot` for Db reads, `transaction` for reads inside a write
 * transaction, as read-backs are.
 */
const templateContexts = ["snapshot", "transaction"] as const
export type TemplateContext = (typeof templateContexts)[number]

/**
 * The installed constraint families a premise can name: a key's, each immediate and validated; "uniqueIndex" is a
 * derived relation's inherited key, immediate on its stored table. A containment's premise is its law, whatever
 * discharges it (`ExistenceConstraint`).
 */
export const constraintKinds = ["primaryKey", "unique", "uniqueIndex"] as const
export type ConstraintKind = (typeof constraintKinds)[number]

/**
 * An installed uniqueness constraint backing a declared key: immediate and validated, as grizzle installs every key.
 */
export interface KeyConstraint {
	readonly relation: string
	readonly columns: KeySet
	/**
	 * The key's range columns, compared WITHOUT OVERLAPS: a stored relation's key with range fields holds at most one
	 * fact whose ranges hold given points for each value of its other columns. None for an equality key, a derived
	 * relation's unique index among them, which compares its ranges as values.
	 */
	readonly ranges: KeySet
	readonly constraint: ConstraintName
	readonly kind: ConstraintKind
}

/**
 * A containment proving that a referencing fact has a referenced one: its two sides, the laws every proof that rests
 * on it names, and the context it holds in. A declared containment rests on its own law, whatever discharges it, in the
 * context the law model's discharge of it holds in (theory/theory.ts ContainmentEvidence): immediate where an immediate
 * native holds it at every statement, committed snapshot where it holds at COMMIT, a deferred foreign key's or the rule
 * judge's. One a stored derived relation's definition draws (analysis/derived/drawn.ts viewContainments: every rule
 * draws its columns, jointly, from one row of the target) rests on the declared containments its draw rides on, none
 * where every rule reads the target's rows themselves, at committed snapshot at the least, where the relation's table
 * holds its definition's rows (laws/model/catalog.ts derivedEvidence).
 */
export interface ExistenceConstraint {
	readonly from: { readonly relation: string }
	readonly to: { readonly relation: string }
	/** Each field of the referencing fact with the field of the referenced one it equals, in the containment's order. */
	readonly fields: ReadonlyArray<{ readonly from: FieldName; readonly to: FieldName }>
	readonly laws: ReadonlyArray<LawId>
	readonly context: EvidenceContext
}

/** The referenced fields of a containment (ExistenceConstraint `fields`), in its order. */
export const targetFields = (c: ExistenceConstraint): ReadonlyArray<FieldName> =>
	c.fields.map((f) => f.to)

/**
 * A declared closed relation as a query reads it whole (ir/rel.ts Closed, as the checker builds it), and what answers
 * a membership of it without its facts: a roster, whose domain types every value of its closed id, so it holds every
 * value a column of its type can hold; or a relation keyed by closed ids, whose installed key set (ir/physical.ts
 * ClosedConstant keys) holds one bit per point of its key space. Its key fields in key order, then its payload fields,
 * are its heading, and `facts` counts its facts.
 */
export interface ClosedEvidence {
	readonly kind: "roster" | "relation"
	readonly key: NonEmptyReadonlyArray<FieldName>
	readonly payload: ReadonlyArray<FieldName>
	readonly facts: number
}

/** Resolves declared keys, containments and closed relations to their installed constraints and constants. */
export interface EvidenceCatalog {
	/**
	 * The constraint backing a declared key of a relation (its primary key, an additional key, or a derived
	 * relation's inherited key), of the kind the key was installed as, or undefined when none is installed.
	 */
	readonly keyConstraint: (relation: string, columns: KeySet) => KeyConstraint | undefined
	/** The containments the schema installs, and those its stored derived relations' definitions draw. */
	readonly containments: ReadonlyArray<ExistenceConstraint>
	/** A declared closed relation by its name, or undefined when the schema declares none of that name. */
	readonly closed: (relation: string) => ClosedEvidence | undefined
}

/**
 * Evidence: the premises a proof rests on and the contexts they are valid in.
 *
 * A proof names the premises it rests on and the context in which they hold. Unknown evidence means no rewrite, never
 * a guessed default. Only the constraints the schema installs create evidence, every one of them immediate and
 * validated as grizzle installs it: SQL statistics, TypeScript assertions, approximate results and ordinary nonunique
 * indexes are none, and a deferred containment proves nothing inside a transaction (analysis/physical/evidence.ts).
 * This module fixes the vocabulary and the one rule every consumer shares: which validity contexts an execution
 * context admits.
 */
export type Premise =
	| {
			readonly kind: "constraint"
			readonly constraint: ConstraintName
			readonly constraintKind: ConstraintKind
	  }
	| { readonly kind: "law"; readonly law: LawId }
	| { readonly kind: "node"; readonly node: NodeId }
	| { readonly kind: "param"; readonly param: ParamId }

/**
 * What a claim rests on: the premises, and the context they all hold in. A key proof (ir/keys.ts KeyProof), a key a
 * lowering rewrite relies on (lower/shapes/catalog/context.ts KeyGrounds), a physical key's justification
 * (analysis/physical/fds.ts Justification), a view's key (ir/keys.ts ViewKey) and an installed constraint's evidence
 * (analysis/physical/evidence.ts) each rest on grounds.
 */
export interface Grounds {
	readonly premises: ReadonlyArray<Premise>
	readonly context: EvidenceContext
}

/** The canonical text of a premise, which orders and deduplicates premises. */
export const premiseText = (p: Premise): string => {
	switch (p.kind) {
		case "constraint":
			return `c\u0000${p.constraint}\u0000${p.constraintKind}`
		case "law":
			return `l\u0000${p.law}`
		case "node":
			return `n\u0000${p.node}`
		case "param":
			return `p\u0000${p.param}`
	}
}

/** Whether two premises name the same thing. */
export const samePremise = (a: Premise, b: Premise): boolean => {
	switch (a.kind) {
		case "constraint":
			return (
				b.kind === "constraint" &&
				a.constraint === b.constraint &&
				a.constraintKind === b.constraintKind
			)
		case "law":
			return b.kind === "law" && a.law === b.law
		case "node":
			return b.kind === "node" && a.node === b.node
		case "param":
			return b.kind === "param" && a.param === b.param
	}
}

/** A context's place in the one order (evidenceContexts), least demanding first. */
const rank = (context: EvidenceContext): number => evidenceContexts.indexOf(context)

/**
 * The most demanding context an execution context admits; it admits every context before it in the one order. A
 * snapshot read may rely on lawful committed-snapshot facts; a transaction (a read-back) relies only on immediate
 * constraints, because every deferred law may still be false before COMMIT.
 */
const ceiling: Readonly<Record<TemplateContext, EvidenceContext>> = {
	snapshot: "committedSnapshot",
	transaction: "immediate"
}

export const contextAdmits = (execution: TemplateContext, item: EvidenceContext): boolean =>
	rank(item) <= rank(ceiling[execution])

/** The most demanding of several evidence contexts: what a claim resting on all of them needs, query-local of none. */
export const strongest = (contexts: ReadonlyArray<EvidenceContext>): EvidenceContext =>
	contexts.reduce<EvidenceContext>((a, b) => (rank(b) > rank(a) ? b : a), "queryLocal")

/** Whether a claim resting on context `a` holds wherever one resting on `b` does, and somewhere more. */
export const lessDemanding = (a: EvidenceContext, b: EvidenceContext): boolean => rank(a) < rank(b)
