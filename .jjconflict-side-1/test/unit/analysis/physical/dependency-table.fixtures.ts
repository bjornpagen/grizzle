import { Array as Arr } from "effect"
import {
	type Dependencies,
	DependencyDraft,
	hiddenIn,
	justify
} from "#compiler/analysis/physical/fds.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { EvidenceContext } from "#compiler/ir/evidence.ts"

/**
 * A dependency table's spec and the table it makes, apart from the specs' generators and oracles
 * (dependencies.fixtures.ts): what an isolate that builds tables imports (table-retention.isolate.fixtures.ts), so its
 * heap holds the table code (analysis/physical/fds.ts) and what its case makes, and no test support beside them.
 */

/** The contexts a spec's dependencies and pins are admitted at. */
export type SpecContext = Extract<EvidenceContext, "queryLocal" | "immediate">

/** A dependency: from its columns, at its range columns, to its columns, admitted at its context. */
export interface Dep {
	readonly from: ReadonlyArray<string>
	readonly at: ReadonlyArray<string>
	readonly to: ReadonlyArray<string>
	readonly context: SpecContext
}

/** A pin: from its columns to one range column, admitted at its context. */
export interface Pin {
	readonly from: ReadonlyArray<string>
	readonly range: string
	readonly context: SpecContext
}

/** Alternatives, each a conjunction of requirements, each a disjunction of key options over the heading. */
export type Identity = ReadonlyArray<ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>>

/** A table's spec: its heading, its dependencies and pins, and its identity. */
export interface Spec {
	readonly heading: Arr.NonEmptyReadonlyArray<string>
	readonly deps: ReadonlyArray<Dep>
	readonly pins: ReadonlyArray<Pin>
	readonly identity: Identity
}

/** A requirement's hidden attribute, as a rule region names an occurrence's row. */
export const requirementAttr = (alternative: number, requirement: number): string =>
	hiddenIn(`alternative${alternative}`, `requirement${requirement}`)

/** The table a spec states. */
export const tableOf = (s: Spec): Dependencies => {
	const draft = new DependencyDraft(s.heading)
	for (const d of s.deps) {
		draft.implyAt(d.from, d.at, d.to, justify({ context: d.context }))
	}
	for (const p of s.pins) {
		draft.pin(p.from, p.range, justify({ context: p.context }))
	}
	for (const [a, alternative] of s.identity.entries()) {
		for (const [r, requirement] of alternative.entries()) {
			for (const o of requirement) {
				draft.imply(o, [requirementAttr(a, r)], justify({}))
			}
		}
		draft.identify(
			Arr.map(alternative, (_, r) => requirementAttr(a, r)),
			justify({})
		)
	}
	return draft.freeze(Arr.map(s.heading, (c) => statedFieldName(c)))
}
