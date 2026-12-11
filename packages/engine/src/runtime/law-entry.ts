import type { Patterns } from "@bjornpagen/grizzle-text/regex/parse"
import {
	connectiveExpr,
	type SideDesc,
	type SlotsDesc,
	type TermDesc,
	termText,
	type TransitionDesc,
	type TransitionSideDesc
} from "#compiler/ir/desc.ts"
import { predicateSource, spelledPattern } from "#compiler/scalar/compute/predicate-source.ts"
import type {
	AboveLaw,
	BrokenLaws,
	Law,
	LawEntry,
	OwnLaw,
	RecordedLaw,
	RefusedLaw,
	StatedEntry,
	StatedLaw,
	StatedTransitionLaw
} from "#compiler/types/changeset/changeset.ts"

/**
 * Where a law is named: an author's entry rides beside what the law states (RecordedLaw), and every other law's entry
 * is derived here, from what the law states, wherever the law is read, lawsOf, a preview's refusal and a Db's refusal
 * naming each by namedLaw, so a recorded law and the law an application reads differ by a derived entry alone, which no
 * artifact holds. What a schema's authors declare of the entries (DeclaredEntries, mergedDeclared) is the schema's
 * (schema/law-entries.ts), which the schema builders read and the runtime reads none of.
 */

/** A name as a statement spells it: a JSON string. */
const quoted = (name: string): string => JSON.stringify(name)

/** A side's selection's conjuncts as the law's name reads them: each its author's predicate over the bare fields. */
const conjunctNames = (side: SideDesc): ReadonlyArray<string> =>
	side.selection.conjuncts.map((c) => predicateSource(c, (f) => f, spelledPattern))

/** A side's selection as select(R, …) takes it: one predicate of the row `r`, its conjuncts' conjunction. */
const selectionSource = (side: SideDesc): string =>
	`(r) => ${predicateSource(connectiveExpr("and", side.selection.conjuncts), (f) => `r.${f}`, spelledPattern)}`

/** A side as a law's name spells it: R(t…), and `where` each conjunct of its selection as its author writes it. */
const sideName = (side: SideDesc): string => {
	const texts = conjunctNames(side)
	return `${side.relation}(${side.terms.map(termText).join(", ")})${texts.length === 0 ? "" : ` where ${texts.join(" and ")}`}`
}

/** A term as on(...) takes it: a field's name, or pred of one. */
const termSource = (term: TermDesc): string =>
	term.kind === "field" ? quoted(term.field) : `pred(${quoted(term.field)})`

/** A side as a statement spells it: on(R, t…), its source select(R, …) where it selects. */
const sideSource = (side: SideDesc): string => {
	const source =
		side.selection.conjuncts.length === 0
			? side.relation
			: `select(${side.relation}, ${selectionSource(side)})`
	return `on(${[source, ...side.terms.map(termSource)].join(", ")})`
}

/** A family's slots as a statement spells them: fin(O, n). */
const slotsSource = (slots: SlotsDesc): string => `fin(${slots.owner}, ${quoted(slots.count)})`

/** Fields as a statement lists them. */
const fieldList = (fields: ReadonlyArray<string>): string => `[${fields.map(quoted).join(", ")}]`

/** A derived entry. */
const derived = (name: string, source: string): LawEntry =>
	Object.freeze({ kind: "derived", name, source })

/**
 * The entry grizzle derives for a law whose schema's author declares none (LawEntry `derived`), from what it states: its
 * name as the naming door displays the law, but a check's and a domain's, which are their declared names, and its
 * source the statement that states it, as grizzle spells it. A primary key is its relation's, a pattern law its field's
 * text refinement and a variant law its field's variant, which no statement states.
 */
export const derivedEntry = (law: StatedLaw): LawEntry => {
	switch (law.kind) {
		case "primaryKey":
			return derived(
				`primary key ${law.relation}(${law.fields.join(", ")})`,
				`relation(${quoted(law.relation)}, …, ${fieldList(law.fields)})`
			)
		case "key":
			return derived(`key ${sideName(law.side)}`, `key(${sideSource(law.side)})`)
		case "check":
			return derived(law.name, `check(${quoted(law.name)}, ${law.relation}, …)`)
		case "contained":
			return derived(
				`${sideName(law.from)} in ${sideName(law.to)}`,
				`contained(${sideSource(law.from)}, ${sideSource(law.to)})`
			)
		case "coverage":
			return derived(
				`${sideName(law.from)} covered by ${sideName(law.to)}`,
				`contained(${sideSource(law.from)}, ${sideSource(law.to)})`
			)
		case "family":
			return derived(
				`${law.order} ${sideName(law.member)} in ${slotsSource(law.slots)}`,
				`${law.order}(${sideSource(law.member)}, ${slotsSource(law.slots)})`
			)
		case "tree":
			return derived(
				`tree ${law.member.relation}(${[...law.root, ...law.member.terms.map(termText)].join(", ")}) in ${slotsSource(law.slots)}`,
				`tree(${law.member.relation}, ${law.member.terms.map((t) => quoted(termText(t))).join(", ")}, ${quoted(law.slots.count)})`
			)
		case "fold":
			return derived(
				`${law.monoid} fold over ${slotsSource(law.family)} of ${sideName(law.step)} into ${sideName(law.end)}`,
				`fold(${slotsSource(law.family)}, Monoid.${law.monoid}, ${sideSource(law.step)}, ${sideSource(law.end)})`
			)
		case "domain":
			return derived(law.domain, `domain(…, ${quoted(law.domain)}, …)`)
		case "pattern":
			return derived(
				`pattern of ${law.relation}.${law.field}`,
				`${law.relation}.${law.field}: ${patternsSource(law.patterns)}`
			)
		case "variant":
			return derived(
				`variant of ${law.relation}.${law.field}`,
				`${law.relation}.${law.field}: variant(${quoted(law.variant)}, …)`
			)
		case "sealed":
			return derived(`sealed ${law.unit}`, `unit.sealed(${quoted(law.unit)}, …)`)
		case "transition":
			return transitionEntry(law.law)
	}
}

/** A transition as a statement spells it: entered(R), step(R) or exited(R). */
const transitionText = (t: TransitionDesc): string => `${t.kind}(${t.relation})`

/** A transition's side as a relation's is spelled (`sideName`, `sideSource`), its source the transition. */
const transitionSide = (side: TransitionSideDesc): SideDesc => ({
	relation: transitionText(side.source),
	terms: side.terms,
	selection: side.selection
})

/** A law over a transition's derived entry (`derivedEntry`), each spelled as the same law over a relation is. */
const transitionEntry = (law: StatedTransitionLaw): LawEntry => {
	switch (law.kind) {
		case "empty":
			return derived(law.name, `empty(${quoted(law.name)}, ${transitionText(law.source)})`)
		case "check":
			return derived(law.name, `check(${quoted(law.name)}, ${transitionText(law.source)}, …)`)
		case "key": {
			const side = transitionSide(law.side)
			return derived(`key ${sideName(side)}`, `key(${sideSource(side)})`)
		}
		case "contained": {
			const from = transitionSide(law.from)
			const to = law.to.kind === "relation" ? law.to.side : transitionSide(law.to.side)
			return derived(
				`${sideName(from)} in ${sideName(to)}`,
				`contained(${sideSource(from)}, ${sideSource(to)})`
			)
		}
	}
}

/** A field's patterns as its type declares them: str.regex of one, str.and of several, each a regular expression. */
const patternsSource = (patterns: Patterns): string => {
	const spelled = patterns.map((p) => `/${p.source}/${p.flags}`)
	return spelled.length === 1 ? `str.regex(${spelled.join("")})` : `str.and(${spelled.join(", ")})`
}

/**
 * A law as grizzle's artifacts record it (types/changeset RecordedLaw): what it states, with `entry` beside it where its
 * statements' author declares one, and nothing beside it otherwise, so a schema whose author declares no entry records
 * its laws as they state themselves.
 */
export const recordedLaw = (law: StatedLaw, entry: StatedEntry): RecordedLaw =>
	entry.kind === "declared" ? Object.freeze({ ...law, entry }) : law

/** A law with the entry grizzle derives for it, as an application reads a law no author's entry names. */
export const derivedLaw = (law: StatedLaw): OwnLaw =>
	Object.freeze({ ...law, entry: derivedEntry(law) })

/** A recorded law as an application reads it (types/changeset OwnLaw): its declared entry, or its derived one. */
export const namedLaw = (law: RecordedLaw): OwnLaw => ("entry" in law ? law : derivedLaw(law))

/** A recorded law of a level above as an outcome names it: the law with its entry. */
export const namedAbove = (above: AboveLaw<RecordedLaw>): AboveLaw =>
	Object.freeze({ kind: "above", level: above.level, law: namedLaw(above.law) })

/**
 * namedLaws(refused): every law a refusal names, with its identity and the object that refused it, in the refusal's
 * order: an `every`, `first` or `some` refusal's laws; an `above` refusal's laws of the levels above first, then, where
 * its `own` is `every`, its own; none of a `missing` refusal, an update's fact at a key its relation holds no row at. How each was decided is the refusal's `kind` (types/changeset
 * BrokenLaws), which this list keeps nothing of: a law of a `some` refusal is one of the laws at least one of which the
 * write broke, never a law it is known to break; refusedBy reads that.
 */
export const namedLaws = <N extends string>(
	refused: BrokenLaws<N>
): ReadonlyArray<RefusedLaw<Law<N>>> => {
	switch (refused.kind) {
		case "every":
		case "first":
		case "some":
			return refused.laws
		case "above":
			return refused.own === "every" ? [...refused.above, ...refused.laws] : refused.above
		case "missing":
			return []
	}
}

/**
 * What a refusal says of one of the Db's own laws (refusedBy): `broken`, the write broke it, which grizzle decided; or
 * `possible`, it is one of the laws of the object that refused the write, at least one of which the write broke, and
 * nothing decides which; or `unnamed`, the refusal names it not.
 */
export type RefusalVerdict = "broken" | "possible" | "unnamed"

/**
 * refusedBy(refused, name): what the refusal `refused` says of the Db's own laws named `name`, each law whose entry
 * carries that name (types/changeset LawEntry), one of the names the Db's levels declare where its schema's type states
 * them (types/schema LawNameOf), so a name no level declares fails to compile. `broken` where an `every` refusal, an
 * `above` one whose `own` is `every`, or a `first` one of one law names it: the host judged the row against it, or
 * PostgreSQL's one rule of the CHECK it tried first is it. `possible` where a `some` refusal, or a `first` one of several
 * laws, names it: one object discharges them all, and the write broke at least one. `unnamed` otherwise, every `above`
 * refusal that judged none of the Db's own among them. Laws of the levels above are no law of the Db's own, and are
 * never read here.
 */
export const refusedBy = <N extends string>(
	refused: BrokenLaws<N>,
	name: NoInfer<N>
): RefusalVerdict => {
	const names = (laws: ReadonlyArray<RefusedLaw<OwnLaw<N>>>): boolean =>
		laws.some((l) => l.law.entry.name === name)
	switch (refused.kind) {
		case "every":
			return names(refused.laws) ? "broken" : "unnamed"
		case "first":
			return names(refused.laws) ? (refused.laws.length === 1 ? "broken" : "possible") : "unnamed"
		case "some":
			return names(refused.laws) ? "possible" : "unnamed"
		case "above":
			return refused.own === "every" && names(refused.laws) ? "broken" : "unnamed"
		case "missing":
			return "unnamed"
	}
}
