import { array, boolean, element, type Gen, int, map, span } from "@bjornpagen/testing/gen"
import type { Source } from "@bjornpagen/testing/source"
import { keep, type Swarm, swarm, swarmChoice, weightOf } from "@bjornpagen/testing/swarm"
import { Array as Arr, Option, Record as Rec } from "effect"
import { valueText } from "#test/support/laws/model.ts"
import {
	closedField,
	fieldsOfSource,
	isIntegerDomain,
	knownNonEmpty,
	pooled,
	sameDomain
} from "#test/support/worlds/generate/domain.ts"
import { classifyEntry, impliedNegation, literalDefault } from "#test/support/worlds/model/host.ts"
import { borrowSites, refusedWrites, writtenOf } from "#test/support/worlds/model/session/writes.ts"
import {
	type BaseSpec,
	type ComparisonOp,
	type ContextSpec,
	type DrawnInstall,
	type DrawnRole,
	type EntrySpec,
	type FieldDomain,
	type FieldSpec,
	type HostValue,
	type InstallSpec,
	installSpec,
	type LoginSpec,
	type Occurrence,
	type RelationSpec,
	type RoleSpec,
	type Rule,
	type Term
} from "#test/support/worlds/model/types.ts"

/**
 * The forms an installation may take, each a swarm feature: a case turns a random subset on, so features that crowd
 * others out are left out of some installations and the rest combine.
 */
const installFeatures = [
	"whole",
	"query",
	"ordinary-source",
	"closed-source",
	"second-rule",
	"head",
	"head-claimed",
	"head-literal",
	"literal",
	"handle-term",
	"claimed",
	"claim-term",
	"free",
	"omitted",
	"alias",
	"compare",
	"exists",
	"absent",
	"absent-second",
	"closed-filter",
	"context-filter",
	"negated-contexts",
	"foreign-head",
	"head-alias",
	"two-logins",
	"read-beside-write"
] as const

type InstallFeature = (typeof installFeatures)[number]

/** Whether a swarm turns a feature on at all. */
const on = (drawn: Swarm<InstallFeature>, feature: InstallFeature): boolean =>
	weightOf(drawn, feature) > 0

/** The pool index a literal or a constant head field takes its value at. */
const poolIndex = int(0, 15)

/** The names roles and logins take, in order: none is a relation's name in any base the worlds suites declare. */
export const roleNames = ["alpha", "beta", "gamma"] as const
const loginNames = ["web", "ops"] as const

const comparisonOps: Arr.NonEmptyReadonlyArray<ComparisonOp> = ["<", "<=", "=", "<>", ">=", ">"]

const bit = (mask: number, i: number): boolean => (mask & (1 << i)) !== 0

/** The items whose positions the mask's bits name. */
const byBits = <A>(items: ReadonlyArray<A>, mask: number): ReadonlyArray<A> =>
	Arr.flatMap(items, (item: A, i: number): ReadonlyArray<A> => (bit(mask, i) ? [item] : []))

const isInteger = isIntegerDomain

/** A context field a field of `domain` may be equated to. */
interface ClaimSite {
	readonly context: ContextSpec
	readonly field: string
}

const claimSites = (base: BaseSpec, domain: FieldDomain): ReadonlyArray<ClaimSite> =>
	Arr.flatMap(base.contexts, (context) =>
		Arr.map(
			Arr.filter(context.fields, (f) => sameDomain(f.domain, domain)),
			(f) => ({ context, field: f.name })
		)
	)

/** A field of another relation-valued source whose domain is a source field's: what `exists`, `absent` and a foreign head read. */
interface Link {
	readonly from: string
	readonly relation: string
	readonly to: string
	/** The linked source's other fields, which a foreign head or a second negated binding may take. */
	readonly others: ReadonlyArray<FieldSpec>
}

const linksOf = (
	base: BaseSpec,
	source: string,
	fields: ReadonlyArray<FieldSpec>,
	targets: ReadonlyArray<string>
): ReadonlyArray<Link> =>
	Arr.flatMap(fields, (f: FieldSpec) =>
		Arr.flatMap(
			Arr.filter(targets, (r: string) => r !== source),
			(relation: string): ReadonlyArray<Link> => {
				const theirs = fieldsOfSource(base, relation)
				const meeting: ReadonlyArray<FieldSpec> = Arr.filter(theirs, (g: FieldSpec) =>
					sameDomain(g.domain, f.domain)
				)
				return Arr.map(meeting, (g: FieldSpec): Link => ({
					from: f.name,
					relation,
					to: g.name,
					others: Arr.filter(theirs, (h) => h.name !== g.name)
				}))
			}
		)
	)

const variable = (name: string): Term => ({ kind: "var", name })
/** The kind of a relation-valued source of the base, by its name: an ordinary relation or a closed roster. */
const sourceKind = (base: BaseSpec, name: string): "ordinary" | "closed" =>
	Arr.some(base.closed, (c) => c.name === name) ? "closed" : "ordinary"

const relationOccurrence = (
	base: BaseSpec,
	name: string,
	fields: Readonly<Record<string, Term>>
): Occurrence => ({
	source: { kind: sourceKind(base, name), name },
	fields
})

const contextOccurrence = (name: string, fields: Readonly<Record<string, Term>>): Occurrence => ({
	source: { kind: "context", name },
	fields
})

/** The variable a field of the source binds. */
const own = (field: string): string => `v_${field}`

/** What an entry's every rule shares: the source, its fields, the head fields, and the foreign head's link. */
interface EntryPlan {
	readonly source: string
	readonly fields: ReadonlyArray<FieldSpec>
	readonly head: ReadonlySet<string>
	readonly foreign: { readonly link: Link; readonly field: FieldSpec } | undefined
	readonly ordinary: boolean
}

/** A comparison of an integer or roster field the rule binds with a pool constant, kept when the swarm keeps it. */
type Comparison = Rule["comparisons"][number]

/**
 * One rule over the plan's source: its occurrence first, every field drawn into the head as it binds it, claimed by a
 * context field, as a literal, or (outside the head) fixed to a literal, claimed, free, omitted or aliased to an earlier
 * field of its domain; then the filters the swarm keeps. Every variable a head, a comparison or a negation reads is
 * bound by a positive match, every equated pair shares a domain and every literal is a pool value, and a negation a
 * positive match implies is dropped (host.ts impliedNegation, an arm grizzle refuses), so the rule is one the host
 * model's ruleFaults admits. A constant of a roster's field is its typed handle in a head, and in an
 * occurrence or a comparison its JavaScript value or, under `handle-term`, its typed handle, which also stands first.
 */
const resolveRule =
	(base: BaseSpec, plan: EntryPlan, drawn: Swarm<InstallFeature>): Gen<Rule> =>
	(source) => {
		const negated = base.contexts.length > 0 && source.draw(keep(drawn, "negated-contexts"))
		/** A constant met in an occurrence or a comparison: a roster's member as its typed handle under `handle-term`. */
		const constantOf = (at: Source, domain: FieldDomain, value: HostValue): Term =>
			domain.kind === "handle" && at.draw(keep(drawn, "handle-term"))
				? { kind: "handle", closed: domain.closed, member: valueText(value) }
				: { kind: "literal", value }
		const terms = new Map<string, Term>()
		const head: Array<readonly [string, Term]> = []
		const matches: Array<Occurrence> = []
		const negations: Array<Arr.NonEmptyReadonlyArray<Occurrence>> = []
		const claimed = new Set<string>()
		const bindClaim = (site: ClaimSite, term: Term): void => {
			const occurrence = contextOccurrence(site.context.name, { [site.field]: term })
			if (negated) {
				negations.push([occurrence])
			} else {
				matches.push(occurrence)
			}
		}
		const useField = (f: FieldSpec, i: number): void => {
			const sites = plan.ordinary ? claimSites(base, f.domain) : []
			const [site, ...moreSites] = sites
			const claim = site === undefined ? undefined : source.draw(element([site, ...moreSites]))
			if (plan.head.has(f.name)) {
				const value = pooled(base, f.domain, source.draw(poolIndex))
				/**
				 * A constant head field: a roster's typed handle, its type carried by the value; else a plain literal, which
				 * grizzle types by its JavaScript value, so none of a value that has no default type (a range).
				 */
				const constant: Term | undefined =
					f.domain.kind === "handle"
						? { kind: "handle", closed: f.domain.closed, member: valueText(value) }
						: literalDefault(value) === undefined
							? undefined
							: { kind: "literal", value }
				const use = source.draw(
					swarmChoice<InstallFeature, "head" | "head-claimed" | "head-literal">(drawn, [
						"head",
						...(claim === undefined ? [] : (["head-claimed"] as const)),
						...(constant === undefined ? [] : (["head-literal"] as const))
					])
				)
				terms.set(f.name, variable(own(f.name)))
				if (use === "head-literal" && constant !== undefined) {
					head.push([f.name, constant])
					return
				}
				head.push([f.name, variable(own(f.name))])
				if (use === "head-claimed" && claim !== undefined) {
					bindClaim(claim, variable(own(f.name)))
				}
				return
			}
			const earlier = Arr.filter(
				plan.fields.slice(0, i),
				(g) => sameDomain(g.domain, f.domain) && terms.get(g.name)?.kind === "var"
			)
			const [alias, ...moreAliases] = earlier
			const use = source.draw(
				swarmChoice<InstallFeature, "literal" | "claimed" | "free" | "omitted" | "alias">(drawn, [
					"literal",
					...(claim === undefined ? [] : (["claimed"] as const)),
					"free",
					"omitted",
					...(alias === undefined ? [] : (["alias"] as const))
				])
			)
			switch (use) {
				case "literal":
					terms.set(
						f.name,
						constantOf(source, f.domain, pooled(base, f.domain, source.draw(poolIndex)))
					)
					return
				case "claimed": {
					if (claim === undefined) {
						return
					}
					if (source.draw(keep(drawn, "claim-term"))) {
						terms.set(f.name, { kind: "context", context: claim.context.name, field: claim.field })
						return
					}
					const name = negated ? own(f.name) : `c_${claim.context.name}_${claim.field}`
					terms.set(f.name, variable(name))
					if (negated || !claimed.has(name)) {
						claimed.add(name)
						bindClaim(claim, variable(name))
					}
					return
				}
				case "free":
					terms.set(f.name, variable(own(f.name)))
					return
				case "omitted":
					return
				case "alias": {
					const of = alias === undefined ? undefined : source.draw(element([alias, ...moreAliases]))
					const term = of === undefined ? undefined : terms.get(of.name)
					if (term !== undefined) {
						terms.set(f.name, term)
					}
					return
				}
			}
		}
		for (const [i, f] of plan.fields.entries()) {
			useField(f, i)
		}
		const compared = Arr.filter(
			plan.fields,
			(f) =>
				(isInteger(f.domain) || f.domain.kind === "handle") && terms.get(f.name)?.kind === "var"
		)
		const [firstCompared, ...moreCompared] = compared
		const comparison: Gen<ReadonlyArray<Comparison>> = (inner) => {
			if (firstCompared === undefined || !inner.draw(keep(drawn, "compare"))) {
				return []
			}
			const f = inner.draw(element([firstCompared, ...moreCompared]))
			const bound = terms.get(f.name) ?? variable(own(f.name))
			const constant = constantOf(inner, f.domain, pooled(base, f.domain, inner.draw(poolIndex)))
			const op = inner.draw(element(comparisonOps))
			return constant.kind === "handle" && inner.draw(boolean)
				? [{ left: constant, op, right: bound }]
				: [{ left: bound, op, right: constant }]
		}
		const comparisons = plan.ordinary
			? Arr.flatten(source.draw(array(comparison, { min: 0, max: 2 })))
			: []
		const ordinaryNames = Arr.map(base.relations, (r) => r.name)
		const termOf = (field: string): Term => {
			const known = terms.get(field)
			if (known !== undefined) {
				return known
			}
			const made = variable(own(field))
			terms.set(field, made)
			return made
		}
		if (plan.foreign !== undefined) {
			const { link, field } = plan.foreign
			const w = `w_${field.name}`
			matches.push(
				relationOccurrence(base, link.relation, {
					[link.to]: termOf(link.from),
					[field.name]: variable(w)
				})
			)
			head.push([`${field.name}_via`, variable(w)])
		}
		const links = plan.ordinary ? linksOf(base, plan.source, plan.fields, ordinaryNames) : []
		const [link, ...moreLinks] = links
		if (link !== undefined && source.draw(keep(drawn, "exists"))) {
			const l = source.draw(element([link, ...moreLinks]))
			matches.push(relationOccurrence(base, l.relation, { [l.to]: termOf(l.from) }))
		}
		if (link !== undefined && source.draw(keep(drawn, "absent"))) {
			const l = source.draw(element([link, ...moreLinks]))
			const fields: Record<string, Term> = { [l.to]: termOf(l.from) }
			const bound = Arr.filter([...terms], ([, t]) => t.kind === "var")
			const seconds = Arr.flatMap(l.others, (h) =>
				Arr.flatMap(bound, ([name, t]) => {
					const field = Arr.findFirst(plan.fields, (f) => f.name === name)
					return Option.isSome(field) && sameDomain(field.value.domain, h.domain)
						? [[h.name, t] as const]
						: []
				})
			)
			const [second, ...moreSeconds] = seconds
			if (second !== undefined && source.draw(keep(drawn, "absent-second"))) {
				const [h, t] = source.draw(element([second, ...moreSeconds]))
				fields[h] = t
			}
			negations.push([relationOccurrence(base, l.relation, fields)])
		}
		const [roster, ...moreRosters] = base.closed
		if (roster !== undefined && source.draw(keep(drawn, "closed-filter"))) {
			const c = source.draw(element([roster, ...moreRosters]))
			matches.push(
				relationOccurrence(base, c.name, {
					[closedField]: { kind: "literal", value: source.draw(element(c.members)) }
				})
			)
		}
		const [context, ...moreContexts] = base.contexts
		if (context !== undefined && source.draw(keep(drawn, "context-filter"))) {
			const c = source.draw(element([context, ...moreContexts]))
			if (source.draw(boolean)) {
				negations.push([contextOccurrence(c.name, {})])
			} else {
				matches.push(contextOccurrence(c.name, {}))
			}
		}
		const positive: Arr.NonEmptyReadonlyArray<Occurrence> = [
			relationOccurrence(base, plan.source, Rec.fromEntries(terms)),
			...matches
		]
		return {
			matches: positive,
			negations: Arr.filter(negations, (n) => !impliedNegation(positive, n)),
			comparisons,
			head: Rec.fromEntries(head)
		}
	}

/** A query entry over a source the swarm allows: an ordinary relation or a closed roster. */
const resolveEntry =
	(base: BaseSpec, drawn: Swarm<InstallFeature>): Gen<EntrySpec> =>
	(source) => {
		const kind = source.draw(
			swarmChoice<InstallFeature, "ordinary-source" | "closed-source">(drawn, [
				"ordinary-source",
				...(base.closed.length > 0 ? (["closed-source"] as const) : [])
			])
		)
		const names =
			kind === "closed-source"
				? Arr.map(base.closed, (c) => c.name)
				: Arr.map(base.relations, (r) => r.name)
		const sourceName = source.draw(element(knownNonEmpty(names, "the sources of a kind")))
		const fields = fieldsOfSource(base, sourceName)
		const ordinary = kind === "ordinary-source"
		const links = ordinary
			? linksOf(
					base,
					sourceName,
					fields,
					Arr.map(base.relations, (r) => r.name)
				)
			: []
		const foreignOptions = Arr.flatMap(links, (link) =>
			Arr.map(link.others, (field) => ({ link, field }))
		)
		const [firstForeign, ...moreForeign] = foreignOptions
		const foreign =
			firstForeign !== undefined && source.draw(keep(drawn, "foreign-head"))
				? source.draw(element([firstForeign, ...moreForeign]))
				: undefined
		const chosen = new Set(Arr.map(byBits(fields, source.draw(int(0, 0xff))), (f) => f.name))
		const [first] = fields
		if (chosen.size === 0 && foreign === undefined && first !== undefined) {
			chosen.add(first.name)
		}
		const plan: EntryPlan = { source: sourceName, fields, head: chosen, foreign, ordinary }
		const rules: Arr.NonEmptyReadonlyArray<Rule> = source.draw(keep(drawn, "second-rule"))
			? [source.draw(resolveRule(base, plan, drawn)), source.draw(resolveRule(base, plan, drawn))]
			: [source.draw(resolveRule(base, plan, drawn))]
		const aliased = Arr.findFirst(fields, (f) => chosen.has(f.name))
		if (
			Option.isSome(aliased) &&
			source.draw(keep(drawn, "head-alias")) &&
			Arr.every(rules, (r) => r.head[aliased.value.name]?.kind === "var")
		) {
			const name = aliased.value.name
			const again = (r: Rule): Rule => {
				const term = r.head[name]
				return term === undefined ? r : { ...r, head: { ...r.head, [`${name}_again`]: term } }
			}
			const [r0, ...rest] = rules
			return { kind: "query", rules: [again(r0), ...Arr.map(rest, again)] }
		}
		return { kind: "query", rules }
	}

/** Every relation a role may hold whole: the base's ordinary and closed relations. */
const wholeCandidates = (base: BaseSpec): ReadonlyArray<string> => [
	...Arr.map(base.relations, (r) => r.name),
	...Arr.map(base.closed, (c) => c.name)
]

/** A query entry's name: none is a relation of the base, so a role's whole entries and query entries never meet. */
const queryName = (base: BaseSpec, i: number): string => {
	const taken = new Set(wholeCandidates(base))
	let name = `View${i}`
	while (taken.has(name)) {
		name = `${name}x`
	}
	return name
}

/** A role: its entries, and its write list of writable entries at most one per relation. */
const resolveRole =
	(base: BaseSpec, name: string, drawn: Swarm<InstallFeature>): Gen<DrawnRole> =>
	(source) => {
		const wholes = on(drawn, "whole")
			? byBits(wholeCandidates(base), source.draw(int(0, 0xffff)))
			: []
		const queries = on(drawn, "query")
			? Arr.map(
					source.draw(array(resolveEntry(base, drawn), { min: 0, max: 3 })),
					(q, i) => [queryName(base, i), q] as const
				)
			: []
		const listed: ReadonlyArray<readonly [string, EntrySpec]> = [
			...Arr.map(wholes, (relation) => [relation, { kind: "whole", relation }] as const),
			...queries
		]
		const [firstRelation] = base.relations
		const entries: ReadonlyArray<readonly [string, EntrySpec]> =
			listed.length > 0
				? listed
				: [[firstRelation.name, { kind: "whole", relation: firstRelation.name }]]
		const classes = Arr.map(entries, ([entry, spec]) => ({
			entry,
			class: classifyEntry(base, spec)
		}))
		const writable = Arr.flatMap(classes, (c) =>
			c.class.kind === "writable" ? [{ entry: c.entry, target: c.class.target }] : []
		)
		const writes = source.draw(int(0, 0xffff))
		const targets = new Set<string>()
		const write: Array<string> = []
		for (const [i, w] of writable.entries()) {
			if (bit(writes, i) && !targets.has(w.target)) {
				targets.add(w.target)
				write.push(w.entry)
			}
		}
		/**
		 * Beside each query entry it writes, the role reads the entry's target whole, so a fact of the target outside the
		 * entry is one the role sees through another entry: a write meeting it at a key is refused on a fact the role holds.
		 */
		const beside: ReadonlyArray<readonly [string, EntrySpec]> = on(drawn, "read-beside-write")
			? Arr.flatMap(writable, (w): ReadonlyArray<readonly [string, EntrySpec]> =>
					write.includes(w.entry) &&
					Arr.some(entries, ([entry, spec]) => entry === w.entry && spec.kind === "query") &&
					!Arr.some(entries, ([, spec]) => spec.kind === "whole" && spec.relation === w.target)
						? [[w.target, { kind: "whole", relation: w.target }]]
						: []
				)
			: []
		return { name, entries: Rec.fromEntries([...entries, ...beside]), write }
	}

/**
 * The roles as drawn, minus each write grizzle refuses as it compiles it (session/writes.ts refusedWrites): a role's
 * write list loses each query entry one of whose reads is held at no lock key, or whose borrow statement looks up a
 * relation the role does not hold whole, and the entry stays, read only, so every installation drawn is one grizzle
 * builds. A write left out can only make another's reads held, never unheld: a read of a relation no role writes is no
 * site, and one no role changes is found at its keys; but a read it makes held may be held by a lookup outside its
 * role, so the lists are judged again until none is refused, each round leaving one write out at least. An
 * installation whose write is unheld is reached through a migration to it (plantedInstall, install:unborrowable-write),
 * which grizzle refuses.
 */
const borrowable = <R extends DrawnRole>(
	base: BaseSpec,
	roles: Arr.NonEmptyReadonlyArray<R>
): Arr.NonEmptyReadonlyArray<R> => {
	const refused = refusedWrites(base, roles)
	return refused.length === 0
		? roles
		: borrowable(
				base,
				Arr.map(roles, (r) => ({
					...r,
					write: Arr.filter(
						r.write,
						(name) => !Arr.some(refused, (w) => w.role === r.name && w.entry === name)
					)
				}))
			)
}

/** The logins of the roles: one holding them all, or two splitting them by drawn bits, neither empty. */
const resolveLogins =
	(
		roles: Arr.NonEmptyReadonlyArray<DrawnRole>,
		drawn: Swarm<InstallFeature>
	): Gen<Arr.NonEmptyReadonlyArray<LoginSpec>> =>
	(source) => {
		const names = Arr.map(roles, (r) => r.name)
		if (names.length < 2 || !on(drawn, "two-logins")) {
			return [{ name: loginNames[0], roles: knownNonEmpty(names, "the roles") }]
		}
		const second = byBits(names, source.draw(int(0, 7)))
		const ops =
			second.length === 0
				? names.slice(-1)
				: second.length === names.length
					? names.slice(1)
					: second
		const web = Arr.filter(names, (r) => !ops.includes(r))
		return [
			{ name: loginNames[0], roles: knownNonEmpty(web, "the first login's roles") },
			{ name: loginNames[1], roles: knownNonEmpty(ops, "the second login's roles") }
		]
	}

/**
 * The worlds of a base as drawn: roles of whole entries and query entries (one or two rules over one source; each field
 * in the head, claimed, fixed to a literal, free, omitted, aliased, or in the head as a literal; filters of
 * comparisons, matches and negations of linked relations, closed rosters and contexts; contexts matched or negated),
 * write lists of writable entries at most one per relation, a written query entry's target held whole beside it, and
 * one or two logins, every role in exactly one. A case draws its swarm first, then one to three roles under it, each in
 * its own region. Some write's reads may be ones grizzle cannot borrow, which installGen leaves out.
 */
export const drawnInstallGen =
	(base: BaseSpec): Gen<DrawnInstall> =>
	(source) => {
		const drawn = source.draw(swarm(installFeatures))
		const roleAt = (i: number): Gen<DrawnRole> =>
			span("element", resolveRole(base, roleNames[i] ?? `role${i}`, drawn))
		const roles = source.draw(
			span("array", (inner): Arr.NonEmptyReadonlyArray<DrawnRole> => {
				const count = inner.draw(int(1, 3))
				const first = inner.draw(roleAt(0))
				const rest: Array<DrawnRole> = []
				for (let i = 1; i < count; i += 1) {
					rest.push(inner.draw(roleAt(i)))
				}
				return [first, ...rest]
			})
		)
		return { base, roles, logins: source.draw(resolveLogins(roles, drawn)) }
	}

/**
 * The installations of a base, each one grizzle builds: its worlds as drawn (drawnInstallGen), each write whose reads
 * grizzle cannot borrow left out (borrowable).
 */
export const installGen = (base: BaseSpec): Gen<InstallSpec> =>
	map(drawnInstallGen(base), (drawn) =>
		installSpec({ ...drawn, roles: borrowable(base, drawn.roles) })
	)

/**
 * The write-list kinds an installation grizzle refuses carries: at build, an unwritable entry or two over one relation;
 * at its compile, a write whose reads it cannot borrow (session/writes.ts unborrowedSites).
 */
export type InstallKind =
	| "install:unwritable-write"
	| "install:two-writes-one-relation"
	| "install:unborrowable-write"

/** Every write-list kind, each once: a kind the union adds is a compile error here until it is listed. */
const installKindOf: { readonly [K in InstallKind]: K } = {
	"install:unwritable-write": "install:unwritable-write",
	"install:two-writes-one-relation": "install:two-writes-one-relation",
	"install:unborrowable-write": "install:unborrowable-write"
}

/** Every write-list kind an installation grizzle refuses carries. */
const plantedKinds: ReadonlyArray<InstallKind> = Rec.values(installKindOf)

/** A name for a planted entry: none of the role's entries, nor any relation of the base. */
const freshName = (base: BaseSpec, role: RoleSpec, stem: string): string => {
	const taken = new Set([...wholeCandidates(base), ...Rec.keys(role.entries)])
	let name = stem
	while (taken.has(name)) {
		name = `${name}x`
	}
	return name
}

/** A planted rule's variable for a field, spelled apart from the lawful rules' own. */
const plantedVariable = (name: string): Term => ({ kind: "var", name: `v_${name}` })

/**
 * Where a write grizzle cannot borrow the reads of is planted over a base (install:unborrowable-write): a query entry
 * over an open relation `target`, its every field in its head, beside a negation of another open relation `read` at
 * one of its fields `at` alone, bound to the target's field `field` of its domain, `read` written whole beside it. The
 * negation is a read of a written relation at none of its lock keys (session/writes.ts borrowSites), so grizzle refuses
 * the installation, BorrowRefused at `read`: the documents base's is a document beside no share by its owner (Share at
 * `user`), the rooms base's an opening beside no booking during its hours (Booking at `during`), each the first such
 * pair in the base's order. None over a base with no such pair.
 */
interface Unborrowed {
	readonly target: RelationSpec
	readonly read: RelationSpec
	readonly entry: EntrySpec
}

/** The entry of an unborrowable write (Unborrowed): every field of `target` in its head, none of `read` at `at`. */
const unborrowedEntry = (
	target: RelationSpec,
	field: FieldSpec,
	read: RelationSpec,
	at: string
): EntrySpec => {
	const every = Rec.fromEntries(
		Arr.map(target.fields, (f) => [f.name, plantedVariable(f.name)] as const)
	)
	return {
		kind: "query",
		rules: [
			{
				matches: [{ source: { kind: "ordinary", name: target.name }, fields: every }],
				negations: [
					[
						{
							source: { kind: "ordinary", name: read.name },
							fields: { [at]: plantedVariable(field.name) }
						}
					]
				],
				comparisons: [],
				head: every
			}
		]
	}
}

/** Each base's unborrowable write (Unborrowed), found once. */
const unborrowedWrites = new WeakMap<BaseSpec, Unborrowed | undefined>()

/**
 * A base's unborrowable write (Unborrowed): the first pair of open relations, field and field of one domain in the
 * base's order whose entry, written beside `read` whole by a role of its own, makes a read the model holds at no lock
 * key (session/writes.ts borrowSites), the predicate the refusal is predicted by.
 */
const unborrowedOf = (base: BaseSpec): Unborrowed | undefined =>
	unborrowedWrites.getOrInsertComputed(base, () => {
		const open = Arr.filter(base.relations, (r) => r.mutability === "mutable")
		const found = Arr.findFirst(
			Arr.flatMap(open, (target) =>
				Arr.flatMap(target.fields, (field) =>
					Arr.flatMap(open, (read) =>
						read.name === target.name
							? []
							: Arr.flatMap(read.fields, (g) =>
									sameDomain(g.domain, field.domain)
										? [{ target, read, entry: unborrowedEntry(target, field, read, g.name) }]
										: []
								)
					)
				)
			),
			({ read, entry }) =>
				Arr.some(
					borrowSites(base, [
						{
							name: "planted",
							entries: { Unborrowed: entry, [read.name]: { kind: "whole", relation: read.name } },
							write: ["Unborrowed", read.name]
						}
					]),
					(s) => !s.held && s.relation === read.name
				)
		)
		return Option.getOrUndefined(found)
	})

/**
 * The write-list kinds a defect of which is planted over a base (plantedInstall): each but an unborrowable write over a
 * base with none (unborrowedOf).
 */
export const plantedKindsOf = (base: BaseSpec): ReadonlyArray<InstallKind> =>
	Arr.filter(
		plantedKinds,
		(kind) => kind !== "install:unborrowable-write" || unborrowedOf(base) !== undefined
	)

/**
 * A role with a defect planted beside its lawful entries, grizzle refusing the installation that holds it: an entry the
 * writable rule refuses in its write list (a query over the base's first relation whose head names one field twice,
 * the aliasing grizzle refuses), a second writable entry over a relation it writes (the relation whole, and a query
 * selecting every field of it), or a write whose reads grizzle cannot borrow (unborrowedOf), in place of any the role
 * makes of its target, beside its read relation written whole. A base with no unborrowable write leaves the role as it
 * is (plantedKindsOf offers none).
 */
const planted = (base: BaseSpec, role: RoleSpec, kind: InstallKind): RoleSpec => {
	const [relation] = base.relations
	const [field] = relation.fields
	switch (kind) {
		case "install:unwritable-write": {
			const name = freshName(base, role, "Aliased")
			const entry: EntrySpec = {
				kind: "query",
				rules: [
					{
						matches: [
							{
								source: { kind: "ordinary", name: relation.name },
								fields: { [field.name]: plantedVariable(field.name) }
							}
						],
						negations: [],
						comparisons: [],
						head: {
							[field.name]: plantedVariable(field.name),
							[`${field.name}_again`]: plantedVariable(field.name)
						}
					}
				]
			}
			return { ...role, entries: { ...role.entries, [name]: entry }, write: [...role.write, name] }
		}
		case "install:two-writes-one-relation": {
			const name = freshName(base, role, "Twin")
			const every = Rec.fromEntries(
				Arr.map(relation.fields, (f) => [f.name, plantedVariable(f.name)] as const)
			)
			const entry: EntrySpec = {
				kind: "query",
				rules: [
					{
						matches: [{ source: { kind: "ordinary", name: relation.name }, fields: every }],
						negations: [],
						comparisons: [],
						head: every
					}
				]
			}
			return {
				...role,
				entries: {
					...role.entries,
					[relation.name]: { kind: "whole", relation: relation.name },
					[name]: entry
				},
				write: [...Arr.filter(role.write, (w) => w !== relation.name), relation.name, name]
			}
		}
		case "install:unborrowable-write": {
			const unborrowed = unborrowedOf(base)
			if (unborrowed === undefined) {
				return role
			}
			const { target, read, entry } = unborrowed
			const name = freshName(base, role, "Unborrowed")
			const moved = new Set(
				Arr.flatMap(writtenOf(base, role), (w) =>
					w.target === target.name || w.target === read.name ? [w.entry] : []
				)
			)
			return {
				...role,
				entries: {
					...role.entries,
					[read.name]: { kind: "whole", relation: read.name },
					[name]: entry
				},
				write: [...Arr.filter(role.write, (w) => !moved.has(w)), read.name, name]
			}
		}
	}
}

/**
 * Each installation's installations with a defect planted, by kind, built once: every enumeration of a state's
 * migrations offers the same planted installation of the state's, the same object, which a reader keeping what it
 * learned of an installation by its object (model/session/compiled.ts compiledOf) learns once (enumerate.ts `boxes`).
 */
const plantings = new WeakMap<InstallSpec, Map<InstallKind, InstallSpec>>()

/**
 * An installation grizzle refuses for the write-list kind `kind`, at build or at its compile (InstallKind): its first
 * role with the defect planted, over a base it is planted over (plantedKindsOf).
 */
export const plantedInstall = (install: InstallSpec, kind: InstallKind): InstallSpec =>
	plantings
		.getOrInsertComputed(install, () => new Map())
		.getOrInsertComputed(kind, () => {
			const [first, ...rest] = install.roles
			return { ...install, roles: [planted(install.base, first, kind), ...rest] }
		})

/**
 * The installations of a base grizzle refuses, by the write-list kind each carries (InstallKind): a lawful installation
 * (installGen) whose first role has the defect planted, so every one is of its kind by construction, a kind
 * plantedKindsOf offers for the base.
 */
export const plantedInstallGen = (base: BaseSpec, kind: InstallKind): Gen<InstallSpec> =>
	map(installGen(base), (install) => plantedInstall(install, kind))
