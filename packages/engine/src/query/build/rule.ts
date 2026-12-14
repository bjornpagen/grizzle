import { builder } from "#compiler/core/builder.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { captureLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made, unstatedMark } from "#compiler/core/phantom.ts"
import { hasProperties, isPlainRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { InteriorDesc, RuleDesc, VarDesc } from "#compiler/ir/desc.ts"
import type {
	BuilderScope,
	InteriorRef,
	OpenBindings,
	OpenExpr,
	OpenHead,
	OpenMatch,
	OpenRule,
	VarRef,
	VarScope
} from "#compiler/ir/open.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"

import {
	admittedAttachment,
	attachedDecoders,
	parentVars,
	runAttach
} from "#compiler/query/build/attach.ts"

import {
	decodedPathRows,
	piecesRows,
	resolvedWithinRows,
	restRows,
	seriesRows,
	splitLastRows,
	srcsetRows,
	srcsetTrailRows,
	tokensRows
} from "#compiler/query/build/call.ts"
import {
	headingCarriers,
	columnField,
	descriptionField,
	type Heading,
	heading,
	typingOf,
	withAttachment
} from "#compiler/query/build/heading.ts"
import { hostArguments } from "#compiler/query/build/host.ts"
import {
	isCallback,
	newRuleContext,
	plainArm,
	type RuleArm,
	type RuleContext,
	recordVariables,
	requireDeclared,
	requireLevel,
	requireRelation,
	type SchemaInfo,
	sharedVariable,
	withRule
} from "#compiler/query/build/scope.ts"

import {
	type AttachedChild,
	nonePending,
	refusedRows,
	registerSource,
	relationParam,
	type SourceInfo,
	sourceInfo
} from "#compiler/query/build/state.ts"
import * as T from "#compiler/query/build/terms.ts"
import { spellRule } from "#compiler/query/build/walk.ts"
import { scalarTerm } from "#compiler/scalar/compute/builders.ts"
import { plainColumns } from "#compiler/scalar/compute/tables.ts"
import { type PredicateValue, predicateValue, type Typing } from "#compiler/scalar/compute/term.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { malformed, builderRefusal, requireName } from "#compiler/schema/protocol.ts"
import { carriersRecord, headRecord, record } from "#compiler/schema/record.ts"
import type { Carrier, Carriers } from "#compiler/types/core/phantom.ts"
import type { Evidence } from "#compiler/types/evidence/evidence.ts"
import type { Decoders, Finished } from "#compiler/types/query/query.ts"
import type { NoFacts, ParamConstructor, Rule } from "#compiler/types/query/rule.ts"
import type { HeadTerms, ResultOf } from "#compiler/types/query/terms.ts"

/**
 * A finished rule: its RuleDesc and heading, the rule callback it belongs to, the attachment children whose parent
 * variables its clauses spell (finishRule), and the attachments the arm made before it joins a query.
 */
interface FinishedState {
	readonly ctx: RuleContext
	readonly rule: RuleDesc
	readonly heading: Heading
	readonly pending: ReadonlySet<BuilderScope>
	readonly attached: ReadonlyArray<AttachedChild>
}

const finisheds = new WeakMap<object, FinishedState>()

const finishedState = (value: unknown): FinishedState | undefined =>
	(typeof value === "object" || typeof value === "function") && value !== null
		? finisheds.get(value)
		: undefined

/** A rule callback's run: the rule it finished, and the Finished it returned, of the type its callback gives it. */
export interface RuleRun<F> {
	readonly state: FinishedState
	readonly finished: F
}

/**
 * The rule builder a query arm receives.
 *
 * A rule callback runs once, at construction, and records a RuleDesc. `r` is an immutable value: match and
 * where return a new rule with the clause appended, and find seals the rule into a Finished. The callback must return
 * the Finished of a rule it was given; anything else is refused, because a rule a callback dropped on the floor would
 * silently lose clauses.
 *
 * - `match(source, bindings)` records one occurrence of a source: a stored, closed or derived relation, a query (never
 *   an Ordered), a bound import, a relation parameter, an interior stage of this rule, or, in a recursive arm, self.
 *   A binding is a term (a variable, a parent variable, a typed constant, a scalar term), a parameter use, or a
 *   JavaScript value of the bound field's base. Only fields of the source's heading may be bound; binding a variable is
 *   what binds it, and merely minting it with v does not.
 * - `where(...predicates)` adds filters; `find(head)` names the answer columns. A head term is a term (a parameter or
 *   a typed constant among them), an aggregate, a producer, or a JavaScript value, which find holds as its head literal
 *   (schema/record.ts headRecord); unaggregated head terms group an aggregate head, and an aggregate folds the rule's
 *   distinct full bindings.
 * - `interior(rule)` describes a local stage of this rule and returns it as a source of this rule.
 * - `param(name, descriptor)` is a scalar parameter, a term of the descriptor's type; `relation(name, heading)` and
 *   `relation(name, Relation)` are relation-valued parameters.
 * - `tokens(text)` is a source: the tokens of a whitespace-separated list (query/build/call.ts tokensRows).
 * - `split(text, separator)` is a source: the pieces of a text between its separator's occurrences (piecesRows).
 * - `rest(text, prefix)` is a source: the text after a prefix, one fact or none (restRows).
 * - `decodedPath(text)` is a source: the path a percent-encoded path spells, one fact or none (decodedPathRows).
 * - `resolvedWithin(base, reference)` is a source: a reference's target within its base, one fact or none
 *   (resolvedWithinRows).
 * - `splitLast(text, separator)` is a source: the text before and after its separator's last occurrence, one fact or
 *   none (splitLastRows).
 * - `srcset(text)` is a source: a `srcset`'s image candidates, as HTML parses them (srcsetRows); `srcsetTrail(text)`,
 *   what follows its last candidate, one fact (srcsetTrailRows).
 * - `series(low, high)` is a source: each integer from low to high (query/build/call.ts seriesRows).
 * - not, allen, pointIn, the producers and the aggregates are terms.ts's; a comparison and a connective are Logic's
 *   (public/compute.ts), the one spelling wherever a predicate stands, which terms.ts builds.
 *
 * At find the rule's references are spelled (scope.ts): its variables `<scope>.<field>`, one scope of each name, and
 * listed with their origins in RuleDesc.vars in order of first use; the interior stages its clauses read "i0", "i1",
 * ... in order of first use, in RuleDesc.interiors, a stage it made and never read in none; its parent variables by
 * their bare columns.
 *
 * Runs a rule callback over a fresh rule of schema S and returns the rule it finished. A recursive arm's callback is
 * run as one over the rule alone, beside its definition's self, the token of the definition whose self it may match.
 */
export const runRule = <S, F>(
	schema: SchemaInfo,
	callback: (r: Rule<S>) => F,
	label: string,
	arm: RuleArm
): RuleRun<F> => {
	if (!isCallback(callback)) {
		throw malformed(label, "a rule callback, (r) => r.match(...).find({ ... })")
	}
	const ctx = newRuleContext(schema, arm)
	const loc = captureLoc(label, [])
	const r = ruleValue<S, unknown, "no match", NoFacts, never, never>(ctx, [], [], loc)
	const finished = withRule(ctx, () => callback(r))
	const state = finishedState(finished)
	if (state === undefined || state.ctx !== ctx) {
		throw malformed(
			label,
			"a callback that returns the Finished of the rule it received: return r.match(...).find({ ... })"
		)
	}
	return { state, finished }
}

/**
 * param(name, descriptor): a scalar parameter, the one spelling, in a rule and outside any rule, where a ChangeSet's
 * deleteWhere equates a field to it (ParamConstructor): a name and a descriptor, its term the descriptor's (terms.ts
 * paramTerm).
 */
export const param: ParamConstructor = builder<ParamConstructor>(
	"param",
	[2, 2],
	(name, type, ...extra: ReadonlyArray<unknown>) => {
		hostArguments("param", [name, type, ...extra])
		const n = requireName(name, "param", "a parameter name")
		if (extra.length > 0) {
			throw malformed("param", "param(name, descriptor): two arguments")
		}
		return T.paramTerm(n, type, `param(${n})`)
	}
)

/**
 * What a JavaScript caller inside grizzle sees of param, as RuleValue is of a rule: the one builder, taking a name and
 * a descriptor as the values it reads them as (a relation's descriptor record holds unknown values), refused where the
 * registry describes no field (terms.ts paramTerm).
 */
export const paramValue = trusted<(name: unknown, descriptor: unknown) => Made>(param)

/** Whether a head term carries the column its cells are read with: every term the builder typed does. */
const carriesColumn = (term: unknown): boolean => hasProperties(term) && "column" in term

const requireActive = (ctx: RuleContext, label: string): void => {
	if (!ctx.active) {
		throw malformed(label, "a rule builder used inside the callback that received it")
	}
}

/**
 * Where a rule may read a source: a relation, in a rule over a fragment, only where it is one of the fragment's
 * relations, since a program over a fragment is compiled in schemas that hold relations beside the fragment's; an
 * interior stage, in the rule that describes it; self, in a recursive arm of its own definition; and a query, in a rule
 * over a level above the level it is written over.
 */
const checkScope = (info: SourceInfo, ctx: RuleContext, label: string): void => {
	switch (info.scope.kind) {
		case "anywhere":
			return
		case "relation": {
			const over = ctx.schema.over
			const { desc } = info.scope
			if (over.kind === "fragment" && !over.content.relations.has(desc.name)) {
				throw malformed(
					label,
					`a relation of the fragment the rule is written over, ${over.desc.name}; ${desc.name} is none of its relations`
				)
			}
			requireRelation(desc, over, label)
			return
		}
		case "interior":
			if (info.scope.ctx !== ctx) {
				throw malformed(label, "an interior stage matched in the rule that describes it")
			}
			return
		case "self":
			if (ctx.arm.kind !== "recursive" || ctx.arm.token !== info.scope.token) {
				throw malformed(label, "self matched in a recursive arm of its own definition")
			}
			return
		case "written":
			requireLevel(info.scope.over, ctx.schema.over, label, "match")
			return
		case "declared":
			requireDeclared(info.scope.name, info.scope.query, ctx.schema.over, label)
			return
	}
}

/**
 * The bindings of a match or negation: fields of the source's scalar heading, each bound to a term, a parameter or a
 * JavaScript value of the field's base, a variable to a field its type `pairs` with (terms.ts fieldBinding).
 */
const bindingsDesc = (
	bindings: unknown,
	source: Heading,
	label: string,
	pairs: (variable: ScalarType, field: ScalarType) => boolean
): OpenBindings => {
	if (!isPlainRecord(bindings)) {
		throw malformed(
			label,
			"bindings: a record from the source's fields to terms, parameters or literals"
		)
	}
	const out: Record<string, OpenExpr> = {}
	for (const [field, value] of Object.entries(bindings)) {
		if (source.attached.has(field)) {
			throw malformed(
				label,
				`a scalar field; ${JSON.stringify(field)} is an attachment, a nested set: match the child query to read it`
			)
		}
		const typing = source.anyArm.get(field)
		if (typing === undefined) {
			throw builderRefusal(label, "not a field of the arms the bindings select")
		}
		if (value === undefined) {
			throw malformed(
				label,
				`a binding for ${field}: a term, a parameter or a literal; leave a field unbound by omitting it`
			)
		}
		out[field] = T.fieldBinding(value, typingOf(typing), `${label} ${field}`, pairs)
	}
	return out
}

/**
 * The spelling find performs (scope.ts), refusing capture and a second scope of one name: each variable by its scope's
 * name and field, an interior stage by its id and a parent variable by its bare column, with the attachment children
 * whose parent variables the rule spells. The spelling refuses a comparison of a term with itself where it spells
 * one (walk.ts spellExpr, self-comparison.ts), so it reads what the author wrote and no rule grizzle writes.
 */
const finishRule = (
	raw: OpenRule,
	ctx: RuleContext,
	label: string
): { readonly rule: RuleDesc; readonly pending: ReadonlySet<BuilderScope> } => {
	const canonical = new Map<VarRef, string>()
	const scopes = new Map<string, VarScope>()
	const vars: Array<VarDesc> = []
	const interiors = new Map<InteriorRef, InteriorDesc>()
	const pending = new Set<BuilderScope>()
	const rule = spellRule(raw, {
		var: (ref) => {
			const known = canonical.get(ref)
			if (known !== undefined) {
				return known
			}
			const spelling = `${ref.scope.name}.${ref.field}`
			if (!ref.build.active) {
				throw malformed(label, "variables minted by v")
			}
			if (ref.owner !== "adopted" && ref.owner !== ctx && ref.owner.active) {
				throw malformed(
					label,
					`a variable of this rule: ${spelling} belongs to an enclosing rule, and reaches an inner stage only through Q.bind or an attachment's parent variables`
				)
			}
			if (sharedVariable(ctx, ref)) {
				throw malformed(
					label,
					`a variable of this rule: ${spelling} is also used by an enclosing or nested rule, where it would be a different variable; it reaches an inner stage only through Q.bind or an attachment's parent variables`
				)
			}
			const prior = scopes.get(ref.scope.name)
			if (prior !== undefined && prior !== ref.scope) {
				throw CompileError.make({
					_tag: "DuplicateIdentity",
					at: ref.scope.loc,
					duplicate: { kind: "scope", name: ref.scope.name, earlier: prior.loc }
				})
			}
			scopes.set(ref.scope.name, ref.scope)
			canonical.set(ref, spelling)
			vars.push({ id: spelling, origin: ref.origin, loc: ref.loc })
			return spelling
		},
		interior: (ref) => {
			if (ref.owner !== ctx) {
				throw malformed(label, "an interior stage matched in the rule that describes it")
			}
			const known = interiors.get(ref)
			if (known !== undefined) {
				return known.id
			}
			const id = `i${interiors.size}`
			interiors.set(ref, { id, arms: ref.arms })
			return id
		},
		parent: (ref) => {
			if (!ref.scope.active) {
				throw malformed(label, "a parent variable inside the attachment child that received it")
			}
			pending.add(ref.scope)
			return ref.column
		}
	})
	recordVariables(ctx, canonical.keys())
	return {
		rule: {
			vars,
			matches: rule.matches,
			where: rule.where,
			head: rule.head,
			interiors: [...interiors.values()],
			attach: rule.attach,
			loc: rule.loc
		},
		pending
	}
}

/**
 * What a JavaScript caller sees of a Finished: a view of the typed value (types/query Finished), never a second
 * builder, every member taking what such a caller may pass.
 */
export interface FinishedValue extends Made, Decoders<unknown, unknown> {
	attach(name: unknown, child: unknown, delivery: unknown): FinishedValue
}

/**
 * A Finished over a state and its decoders, implementing Finished<Head, Ev, P, S, IHead, Hc, Cx, At, Rl>: its heading
 * of carriers is read from its heading (heading.ts headingCarriers), its head's, and empty for a described arm. The
 * contexts it reads, Cx, its attachments, At, and the relations it reads, Rl, are phantoms; the state holds the
 * attachments' runtime twin.
 */
const finishedValue = <Head, Ev extends Evidence, P, S, IHead, Hc extends Carriers, Cx, At, Rl>(
	state: FinishedState,
	decoders: Decoders<Head, IHead>
): Finished<Head, Ev, P, S, IHead, Hc, Cx, At, Rl> => {
	const value: Finished<Head, Ev, P, S, IHead, Hc, Cx, At, Rl> = {
		...builtMark,
		heading: carriersRecord<Hc>(headingCarriers(state.heading)),
		rows: decoders.rows,
		immediate: decoders.immediate,
		/**
		 * An arm may attach before it joins a union; the arm keeps its own attached heading. Its parent variables are
		 * minted over the arm's fields (attach.ts parentVars), and its decoders built from the stated delivery (attach.ts attachedDecoders).
		 */
		attach: (name, child, delivery) => {
			const admitted = admittedAttachment("Finished", name, child, delivery, state.heading)
			const run = runAttach(
				admitted.name,
				(scope) => child(parentVars(scope, state.heading)),
				admitted.label,
				state.ctx.schema.over
			)
			return finishedValue(
				{
					ctx: state.ctx,
					rule: { ...state.rule, attach: [...state.rule.attach, run.desc] },
					heading: withAttachment(state.heading, admitted.name),
					pending: state.pending,
					attached: [
						...state.attached,
						{ name: admitted.name, delivery: admitted.delivery, child: run.state }
					]
				},
				attachedDecoders(decoders, name, run.child, delivery)
			)
		}
	}
	finisheds.set(value, state)
	return Object.freeze(value)
}

/**
 * What a JavaScript caller sees of a rule: a view of the typed value (types/query Rule), never a second builder, every
 * member taking what such a caller may pass.
 */
export interface RuleValue {
	readonly match: (source: unknown, bindings: unknown) => RuleValue
	readonly where: (...predicates: ReadonlyArray<unknown>) => RuleValue
	readonly find: (head: unknown) => FinishedValue
	readonly interior: (callback: unknown) => Made
	readonly relation: (
		name: unknown,
		heading: Readonly<Record<string, FieldBase>>,
		...extra: ReadonlyArray<unknown>
	) => Made
	readonly tokens: (text: unknown) => Made
	readonly split: (text: unknown, separator: unknown) => Made
	readonly rest: (text: unknown, prefix: unknown) => Made
	readonly decodedPath: (text: unknown) => Made
	readonly resolvedWithin: (base: unknown, reference: unknown) => Made
	readonly splitLast: (text: unknown, separator: unknown) => Made
	readonly srcset: (text: unknown) => Made
	readonly srcsetTrail: (text: unknown) => Made
	readonly series: (low: unknown, high: unknown) => Made
	readonly not: (source: unknown, bindings: unknown) => PredicateValue
	readonly allen: (left: unknown, mask: unknown, right: unknown) => PredicateValue
	readonly pointIn: (point: unknown, range: unknown) => PredicateValue
	readonly intersection: (left: unknown, right: unknown) => Made
	readonly difference: (left: unknown, right: unknown) => Made
	readonly pack: (ranges: unknown) => Made
	readonly range: (start: unknown, end: unknown) => Made
	readonly count: (...extra: ReadonlyArray<unknown>) => Made
	readonly sum: (term: unknown) => Made
	readonly mean: (term: unknown) => Made
	readonly min: (term: unknown) => Made
	readonly max: (term: unknown) => Made
}

/** A member's result once its arguments are read at the boundary (host.ts). */
const guarded = <A>(label: string, args: ReadonlyArray<unknown>, member: () => A): A => {
	hostArguments(label, args)
	return member()
}

/**
 * A rule over a state, implementing Rule<S, Params, Sole, Facts, Cx, Rl>: each method under its contextual
 * signature, so the terms, aggregates and producers it builds carry the columns and SQL types their types give them.
 */
const ruleValue = <S, Params, Sole, Facts, Cx, Rl>(
	ctx: RuleContext,
	matches: ReadonlyArray<OpenMatch>,
	where: ReadonlyArray<OpenExpr>,
	loc: SourceLoc
): Rule<S, Params, Sole, Facts, Cx, Rl> => {
	const value: Rule<S, Params, Sole, Facts, Cx, Rl> = {
		...unstatedMark,
		match: (source, bindings) => {
			hostArguments("r.match", [source, bindings])
			requireActive(ctx, "r.match")
			const info = sourceInfo(source, "r.match", ctx.schema.env)
			const label = `r.match(${info.label})`
			checkScope(info, ctx, label)
			const match: OpenMatch = {
				source: info.desc,
				bindings: bindingsDesc(bindings, info.heading, label, T.matchPairing),
				loc: captureLoc(label, [])
			}
			return ruleValue(ctx, [...matches, match], where, loc)
		},
		where: (...predicates) => {
			hostArguments("r.where", predicates)
			requireActive(ctx, "r.where")
			const added = predicates.map((p, i) => T.predicateOperand(p, `r.where predicate ${i + 1}`))
			return ruleValue(ctx, matches, [...where, ...added], loc)
		},
		find: (head) => {
			hostArguments("r.find", [head])
			requireActive(ctx, "r.find")
			if (!isPlainRecord(head)) {
				throw malformed("r.find", "a head: a record from answer column names to head terms")
			}
			for (const name of Object.keys(head)) {
				requireName(name, "r.find", "an answer column name")
			}
			const entries = headRecord(head, (given, name) => T.literalTerm(given, `r.find ${name}`))
			const carriers: Carriers = entries
			const terms: Record<string, OpenHead> = {}
			const answers: Array<readonly [string, Typing, Carrier]> = []
			for (const [name, term] of Object.entries(carriers)) {
				const answer = T.headTerm(term, `r.find ${name}`)
				terms[name] = answer.desc
				answers.push([name, answer.typing, term])
			}
			const raw: OpenRule = { matches, where, head: terms, attach: [], loc }
			/**
			 * The head's records, under either reading (schema/record.ts record): every head term the builder typed
			 * carries its column, and each head term as find holds it is its field's carrier. A term it could not type, of
			 * a source rebuilt from its Description alone, has none: every field of the arm has no column, and the arm
			 * delivers no records (refusedRows).
			 */
			const typed = Object.values<unknown>(entries).every(carriesColumn)
			const fields = answers.map(
				([name, typing, carrier]) =>
					[name, typed ? columnField(typing, carrier) : descriptionField(typing)] as const
			)
			const rows = typed ? record(entries) : refusedRows<ResultOf<HeadTerms<typeof head>>>()
			const finished = finishRule(raw, ctx, "r.find")
			/**
			 * The arm, which find returns as its signature types it (types/query/rule.ts FinishedHead), its records as the
			 * rule's filters restrict them (types/evidence/evidence.ts FoundOf): the decoder record() builds, each roster
			 * field a membership test restricts typed by the handles it lists, the only ones PostgreSQL delivers there,
			 * since the statement's WHERE holds the test of every row it returns (core/trusted.ts). The restriction is read
			 * off the rule's statements, the type parameter Facts of find's signature, which no term of this body names.
			 */
			const arm = finishedValue(
				{
					ctx,
					rule: finished.rule,
					heading: heading(fields, []),
					pending: finished.pending,
					attached: []
				},
				{ rows, immediate: rows }
			)
			return trusted(arm)
		},
		interior: (rule) => {
			hostArguments("r.interior", [rule])
			requireActive(ctx, "r.interior")
			const stage = runRule(ctx.schema, rule, "r.interior", plainArm)
			nonePending(stage.state.pending, "r.interior")
			return registerSource({
				desc: { kind: "interior", id: { owner: ctx, arms: [stage.state.rule] } },
				heading: stage.state.heading,
				scope: { kind: "interior", ctx },
				label: "interior stage"
			})
		},
		relation: (name, given, ...extra: ReadonlyArray<unknown>) => {
			hostArguments("r.relation", [name, given, ...extra])
			const n = requireName(name, "r.relation", "a parameter name")
			if (extra.length > 0) {
				throw malformed("r.relation", "r.relation(name, heading): two arguments")
			}
			return relationParam(n, given, ctx.schema.env, `r.relation(${n})`)
		},
		tokens: (text) => guarded("r.tokens", [text], () => tokensRows(text)),
		split: (text, separator) =>
			guarded("r.split", [text, separator], () => piecesRows(text, separator)),
		rest: (text, prefix) => guarded("r.rest", [text, prefix], () => restRows(text, prefix)),
		decodedPath: (text) => guarded("r.decodedPath", [text], () => decodedPathRows(text)),
		resolvedWithin: (base, reference) =>
			guarded("r.resolvedWithin", [base, reference], () => resolvedWithinRows(base, reference)),
		splitLast: (text, separator) =>
			guarded("r.splitLast", [text, separator], () => splitLastRows(text, separator)),
		srcset: (text) => guarded("r.srcset", [text], () => srcsetRows(text)),
		srcsetTrail: (text) => guarded("r.srcsetTrail", [text], () => srcsetTrailRows(text)),
		series: (low, high) => guarded("r.series", [low, high], () => seriesRows(low, high)),
		/** Relational negation only: no fact of the source matches the bindings. */
		not: (source, bindings) => {
			hostArguments("r.not", [source, bindings])
			if (T.isTerm(source) || (hasProperties(source) && "predicate" in source)) {
				throw malformed(
					"r.not",
					"a relation and bindings: r.not is relational negation; a scalar negation is the negated comparison or Logic.not"
				)
			}
			requireActive(ctx, "r.not")
			const info = sourceInfo(source, "r.not", ctx.schema.env)
			const label = `r.not(${info.label})`
			checkScope(info, ctx, label)
			return predicateValue({
				kind: "absent",
				source: info.desc,
				bindings: bindingsDesc(bindings, info.heading, label, T.negationPairing)
			})
		},
		/**
		 * Whether the source holds a fact at the bindings: a bool term over the existence (ir/desc.ts ExprDesc `exists`),
		 * bound as a negation's bindings are, which the head reads as a mark and a filter as a semi-join.
		 */
		exists: (source, bindings) => {
			hostArguments("r.exists", [source, bindings])
			if (T.isTerm(source) || (hasProperties(source) && "predicate" in source)) {
				throw malformed(
					"r.exists",
					"a relation and bindings: r.exists asks whether a source holds a fact; a scalar test is a comparison"
				)
			}
			requireActive(ctx, "r.exists")
			const info = sourceInfo(source, "r.exists", ctx.schema.env)
			const label = `r.exists(${info.label})`
			checkScope(info, ctx, label)
			return scalarTerm(
				{
					kind: "exists",
					source: info.desc,
					bindings: bindingsDesc(bindings, info.heading, label, T.negationPairing)
				},
				plainType("bool"),
				{ column: plainColumns.bool, sql: "bool" }
			)
		},
		allen: (left, mask, right) =>
			guarded("r.allen", [left, mask, right], () => T.allen(left, mask, right)),
		pointIn: (point, range) => guarded("r.pointIn", [point, range], () => T.pointIn(point, range)),
		intersection: (left, right) =>
			guarded("r.intersection", [left, right], () => T.intersection(left, right)),
		difference: (left, right) =>
			guarded("r.difference", [left, right], () => T.difference(left, right)),
		pack: (ranges) => guarded("r.pack", [ranges], () => T.pack(ranges)),
		range: (start, end) => guarded("r.range", [start, end], () => T.rangeFromEnds(start, end)),
		count: (...extra: ReadonlyArray<unknown>) => guarded("r.count", extra, () => T.count(extra)),
		sum: (term) => guarded("r.sum", [term], () => T.sum(term)),
		mean: (term) => guarded("r.mean", [term], () => T.mean(term)),
		min: (term) => guarded("r.min", [term], () => T.min(term)),
		max: (term) => guarded("r.max", [term], () => T.max(term))
	}
	return Object.freeze(value)
}
