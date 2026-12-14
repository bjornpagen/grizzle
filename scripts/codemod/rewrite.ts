/**
 * The v1-to-Next codemod: one module's source written against grizzle v1's authoring API (`import * as g from
 * "@bjornpagen/grizzle"`), rewritten into Next's (`@bjornpagen/grizzle-schema`, packages/schema), deterministically.
 *
 * Each construct whose Next counterpart is fixed by the two APIs is rewritten in place, keeping the text around it as
 * written; every other construct is replaced by a gap, a call of an identifier no module declares,
 * `__v1_<construct>__awaits_<feature>(/* v1: the original text *\/)`, so the module does not type-check until it is
 * ported, and the type checker's "Cannot find name" names the construct and the Next feature it waits on. The codemod
 * never guesses: a construct whose translation depends on a fact the source does not state (a lock group's first
 * insert, a watch's freshness, a query's name where nothing binds it) is a gap.
 *
 * What is rewritten:
 * - the import: `@bjornpagen/grizzle` to `@bjornpagen/grizzle-schema` (other v1 subpaths are left for the checker to
 *   name: they are the runtime's, not the schema's);
 * - reads: `g.query(L).rule((r) => { const { a } = g.v(R, "x"); return r.match(R, { a }).where(p).find({ a }) })` to
 *   `g.query("name", L).params({ ... }).rule((r, p) => { const { a } = r.vars({ x: R }).x; return r.atom(R, { a })
 *   .select(p).project({ a }) })`: the name is the binding the query is declared at, each `g.param("n", T)` and
 *   `r.relation("n", H)` of its rules is hoisted to the query's parameters and read as `p.n`, `r.not` / `r.exists`
 *   become `r.antijoin` / `r.semijoin`, `.attach(n, (o) => g.query(L).rule(...), "array" | "one")` becomes
 *   `.nest({ n: (q, o) => q.rule(...) }, g.many | g.one)`, `.orderBy(["a", "desc"])` becomes
 *   `.orderBy((h) => [g.desc(h.a)])`, and `.named(n)` names the query;
 * - terms: `g.Logic.*` to the operators of the same name (`and` / `or` of an array literal to their variadic forms,
 *   `in` of an array literal to `g.isIn`), `g.Num.*`, `g.Text.*` and `g.Time.*` to the catalogue functions of the same
 *   name, `g.Type.base(x)` to `x` (Next's operators take a refinement at its base), `g.Type.cast(x, T)` to
 *   `g.cast(T, x)`;
 * - schema statements: `g.relation(n, H, ["k"])` keys to handles, `g.on(R, "a", g.pred("b"))` to
 *   `g.on(R, (r) => [r.a, g.pred(r.b)])`, `g.contained(a, b)` to `g.inclusion(name, g.hidden, a, b)`, `g.mirrors(a, b)`
 *   (an array element) to both inclusions, `g.key(s)` to `g.key(name, g.hidden, s)`, `g.check(n, R, f)` to
 *   `g.tupleConstraint(n, g.hidden, R, f)`, `g.closed.unordered` / `g.closed.ordered` to the enumerations and
 *   `g.closedId(E)` to `E.one`, `g.str.regex(s, "u" | "su")` to `g.str.matching(g.regex(s))` /
 *   `g.str.matching(g.regexDotAll(s))`, `g.schema(n, rs, ss)` as it stands and `g.schema.extend(bs, n, rs, ss)` to
 *   `g.layer(n, bs, rs, ss)`.
 *
 * A constraint's name, which v1 derived at compile time, is derived here from its sides (`From_a_b_in_To`); its
 * disclosure is `g.hidden`, the engine-proved form, as no v1 refusal disclosed a tuple its caller could not read.
 */

import MagicString from "magic-string"
import { parseSync } from "oxc-parser"

/** A construct the codemod left as a gap: what it is, the Next feature it waits on, and where it stood. */
export interface Gap {
	readonly construct: string
	readonly awaits: string
	readonly line: number
}

export interface Rewritten {
	readonly code: string
	readonly gaps: ReadonlyArray<Gap>
	readonly changed: boolean
}

/** What Next's API exports, by path: `["str", "matching"]` is `g.str.matching`. */
export type Surface = (path: ReadonlyArray<string>) => boolean

interface AstNode {
	readonly type: string
	readonly start: number
	readonly end: number
}

const isNode = (v: unknown): v is AstNode =>
	typeof v === "object" && v !== null && typeof Reflect.get(v, "type") === "string"

const child = (n: AstNode, k: string): AstNode | undefined => {
	const v: unknown = Reflect.get(n, k)
	return isNode(v) ? v : undefined
}

const childList = (n: AstNode, k: string): ReadonlyArray<AstNode> => {
	const v: unknown = Reflect.get(n, k)
	return Array.isArray(v) ? v.filter(isNode) : []
}

const textOf = (n: AstNode, k: string): string | undefined => {
	const v: unknown = Reflect.get(n, k)
	return typeof v === "string" ? v : undefined
}

const childrenOf = (n: AstNode): ReadonlyArray<AstNode> =>
	Object.entries(n).flatMap(([k, v]: readonly [string, unknown]) =>
		k === "parent" ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []
	)

/** A string literal's value. */
const stringValue = (n: AstNode | undefined): string | undefined =>
	n?.type === "Literal"
		? typeof Reflect.get(n, "value") === "string"
			? textOf(n, "value")
			: undefined
		: undefined

const identName = (n: AstNode | undefined): string | undefined =>
	n?.type === "Identifier" ? textOf(n, "name") : undefined

/** A member access's property name, where it is a plain one. */
const memberName = (n: AstNode | undefined): string | undefined =>
	n?.type === "MemberExpression" && Reflect.get(n, "computed") === false
		? identName(child(n, "property"))
		: undefined

const isFunction = (n: AstNode | undefined): n is AstNode =>
	n !== undefined && (n.type === "ArrowFunctionExpression" || n.type === "FunctionExpression")

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u

/** A record key as written: bare where it is an identifier, quoted otherwise. */
const keyText = (k: string): string => (IDENTIFIER.test(k) ? k : JSON.stringify(k))

/** A gap's identifier: the construct and the feature, as identifier characters. */
const gapName = (construct: string, awaits: string): string =>
	`__v1_${construct.replaceAll(/[^\w$]/gu, "_")}__awaits_${awaits.replaceAll(/[^\w$]/gu, "_")}`

/**
 * The Next feature each v1 construct without a mechanical translation waits on, by the construct's v1 path (`g.` and
 * its members). A construct not listed waits on `port`: Next holds no counterpart of that name, and none was ruled.
 */
const AWAITS: ReadonlyMap<string, string> = new Map([
	["g.v", "rule_scope"],
	["g.param", "query_params_in_scope"],
	["g.unit", "lockGroup_firstInsert_and_retention"],
	["g.unit.sealed", "lockGroup_firstInsert_and_retention"],
	["g.mutable", "mutable_relation_under_its_lockGroup"],
	["g.ChangeSet", "updateProgram_from_changeSet"],
	["g.workload", "principal_reads_and_updates_by_name"],
	["g.role", "principal_and_policies"],
	["g.login", "loginRole"],
	["g.answered", "principal_reads_by_name"],
	["g.paged", "page_form"],
	["g.clocked", "transactionTime_leaf"],
	["g.derived", "derivedRelation_by_name"],
	["g.derivedRoster", "constant_relation"],
	["g.domain", "refinement_by_name"],
	["g.mintOf", "refinement_literal"],
	["g.variant", "sum_type"],
	["g.generated", "computed_attribute"],
	["g.relation.generated", "withComputed_heading"],
	["g.instant", "transactionTime_attribute"],
	["g.law", "denialConstraint_or_named_relation"],
	["g.empty", "denialConstraint"],
	["g.race", "firstWriterWinsKey"],
	["g.series", "position_attribute"],
	["g.fold", "derived_aggregation"],
	["g.accumulated", "derived_aggregation"],
	["g.drawn", "position_attribute"],
	["g.place", "position_attribute"],
	["g.fin", "sequence_constraint"],
	["g.counted", "sequence_constraint"],
	["g.ordered", "sequence_constraint"],
	["g.slots", "sequence_constraint"],
	["g.tree", "hierarchy_constraint"],
	["g.fragment", "layer"],
	["g.context", "claims"],
	["g.writesUnder", "principal_updates"],
	["g.recordsFacts", "den_flow"],
	["g.records", "den_flow"],
	["g.derivedName", "den_flow"],
	["g.wholeEntriesOf", "den_flow"],
	["g.wholeWritesOf", "den_flow"],
	["g.Logic.when", "guarded_term"],
	["g.Logic.greatest", "variadic_greatest"],
	["g.Logic.least", "variadic_least"],
	["g.Num.isFinite", "catalogue_fn"],
	["g.Num.within", "catalogue_fn"],
	["g.Num.nonzero", "guarded_term"],
	["g.Sha256", "sha256_host_value"],
	["g.Crypto.sha256", "sha256Of_text"],
	["g.Numeric", "numeric_host_value"],
	["g.Type.literal", "typed_literal"],
	["g.Text.pattern", "regex_value"],
	["g.Text.patternParam", "regex_param"],
	["g.Text.patternColumn", "regex_column"],
	["g.Text.lower", "catalogue_fn"],
	["g.str.and", "text_type_conjunction"],
	["g.str.matches", "regex_value"],
	["query.reads", "multi_body_read"],
	["query.recursive", "recursiveRule_arms"],
	["query.interior", "interior_stage"],
	["query.approximateNearest", "nearest"],
	["query.take.param", "take_param_outside_rule"],
	["query.attach.option", "variant_or_fact_relation_no_optional"],
	["query.attach", "nest_child_read"],
	["query.orderBy", "orderBy_terms"],
	["query.name", "query_name"],
	["query.rule", "rule_body"],
	["rule.count", "aggregate_head"],
	["rule.sum", "aggregate_head"],
	["rule.mean", "aggregate_head"],
	["rule.min", "aggregate_head"],
	["rule.max", "aggregate_head"],
	["rule.split", "builtin_set_source"],
	["rule.tokens", "builtin_set_source"],
	["rule.rest", "builtin_set_source"],
	["rule.splitLast", "builtin_set_source"],
	["rule.srcset", "builtin_set_source"],
	["rule.srcsetTrail", "builtin_set_source"],
	["rule.decodedPath", "builtin_set_source"],
	["rule.resolvedWithin", "builtin_set_source"],
	["rule.series", "builtin_set_source"],
	["rule.interior", "interior_stage"],
	["rule.range", "range_producer"],
	["rule.intersection", "range_producer"],
	["rule.difference", "range_producer"],
	["rule.pack", "range_producer"],
	["rule.allen", "allen_in_rule"],
	["rule.pointIn", "pointIn_in_rule"],
	["rule.param", "query_params_in_scope"],
	["rule.relation", "relation_param_name"],
	["rule.chain", "rule_chain_through_a_binding"],
	["on.term", "side_term"],
	["relation.key", "key_handles"],
	["closed.roster", "enumeration_values_literal"]
])

const awaitsOf = (construct: string): string => {
	for (let at = construct; at.length > 0; at = at.slice(0, Math.max(0, at.lastIndexOf(".")))) {
		const found = AWAITS.get(at)
		if (found !== undefined) {
			return found
		}
		if (!at.includes(".")) {
			break
		}
	}
	return "port"
}

/** v1's `g.Logic` members whose Next operator of the same name takes the same arguments. */
const LOGIC_SAME: ReadonlySet<string> = new Set([
	"eq",
	"ne",
	"lt",
	"le",
	"gt",
	"ge",
	"not",
	"cond",
	"between"
])

/** v1's catalogue namespaces whose members map to Next's function of the same name, where Next has one. */
const CATALOGUE_NAMESPACES: ReadonlySet<string> = new Set([
	"Num",
	"Text",
	"Time",
	"Range",
	"Net",
	"Bytes"
])

/**
 * Next names v1 also uses at the top of `g`, whose meaning changed: the codemod rewrites each where its form is
 * fixed, and leaves a gap otherwise; never passed through as they stand.
 */
const CHANGED: ReadonlySet<string> = new Set([
	"query",
	"relation",
	"on",
	"key",
	"mutable",
	"schema",
	"select",
	"pred",
	"fn",
	"sum",
	"range",
	"union",
	"intersection",
	"difference",
	"position",
	"layer",
	"not"
])

interface RuleScopeCtx {
	readonly r: string
	readonly query: QueryCtx
	readonly fn: AstNode
}

interface QueryCtx {
	readonly params: Map<string, string>
	readonly paramsName: string
	readonly usesParams: Set<AstNode>
	conflict: boolean
}

const PARAMS_CANDIDATES = ["p", "params", "$p", "$params"] as const

/** Rewrites one module. `surface` answers whether Next's API holds a path. */
export const rewrite = (file: string, source: string, surface: Surface): Rewritten => {
	const parsed = parseSync(file, source, { lang: file.endsWith(".tsx") ? "tsx" : "ts" })
	const program: unknown = parsed.program
	if (!isNode(program) || parsed.errors.length > 0) {
		return { code: source, gaps: [], changed: false }
	}
	const ms = new MagicString(source)
	const gaps: Array<Gap> = []
	const parents = new Map<AstNode, AstNode>()
	const index = (n: AstNode): void => {
		for (const c of childrenOf(n)) {
			parents.set(c, n)
			index(c)
		}
	}
	index(program)

	const lineOf = (at: number): number => {
		let line = 1
		for (let i = 0; i < at; i += 1) {
			if (source.charCodeAt(i) === 10) {
				line += 1
			}
		}
		return line
	}

	const ns = new Set<string>()
	for (const decl of childList(program, "body")) {
		if (decl.type !== "ImportDeclaration") {
			continue
		}
		const from = child(decl, "source")
		if (stringValue(from) !== "@bjornpagen/grizzle" || from === undefined) {
			continue
		}
		ms.overwrite(from.start, from.end, `"@bjornpagen/grizzle-schema"`)
		for (const s of childList(decl, "specifiers")) {
			if (s.type === "ImportNamespaceSpecifier") {
				const local = identName(child(s, "local"))
				if (local !== undefined) {
					ns.add(local)
				}
			}
		}
	}
	if (ns.size === 0) {
		return { code: ms.toString(), gaps, changed: ms.hasChanged() }
	}
	const G = [...ns][0] ?? "g"

	/** The path of a member chain rooted at a v1 namespace: `g.Logic.eq` is `["Logic", "eq"]`. */
	const gPath = (n: AstNode | undefined): ReadonlyArray<string> | undefined => {
		if (n === undefined) {
			return undefined
		}
		if (n.type === "Identifier") {
			const name = identName(n)
			return name !== undefined && ns.has(name) ? [] : undefined
		}
		const name = memberName(n)
		if (name === undefined) {
			return undefined
		}
		const base = gPath(child(n, "object"))
		return base === undefined ? undefined : [...base, name]
	}

	const slice = (n: AstNode): string => ms.slice(n.start, n.end)
	const original = (n: AstNode): string => source.slice(n.start, n.end)

	/** Replaces `n` by a gap naming `construct`, the original kept in a comment. */
	const gap = (n: AstNode, construct: string): void => {
		const awaits = awaitsOf(construct)
		gaps.push({ construct, awaits, line: lineOf(n.start) })
		ms.overwrite(
			n.start,
			n.end,
			`${gapName(construct, awaits)}(/* v1: ${original(n).replaceAll("*/", "*\\/")} */)`
		)
	}

	/** The outermost call or member a member chain at `n` is the callee or object of. */
	const usesOf = (n: AstNode): AstNode => {
		const p = parents.get(n)
		return p?.type === "CallExpression" && child(p, "callee") === n ? p : n
	}

	/** The name a value is declared at: its binding, its property's key, through `as` and wrapper calls. */
	const boundName = (n: AstNode): string | undefined => {
		let at: AstNode = n
		for (;;) {
			const p = parents.get(at)
			if (p === undefined) {
				return undefined
			}
			if (
				p.type === "TSAsExpression" ||
				p.type === "TSSatisfiesExpression" ||
				p.type === "ParenthesizedExpression"
			) {
				at = p
				continue
			}
			if (p.type === "CallExpression" && childList(p, "arguments")[0] === at) {
				const path = gPath(child(p, "callee"))
				if (path?.length === 1 && ["answered", "paged", "clocked"].includes(path[0] ?? "")) {
					at = p
					continue
				}
				return undefined
			}
			if (p.type === "VariableDeclarator" && child(p, "init") === at) {
				return identName(child(p, "id"))
			}
			if (
				p.type === "Property" &&
				child(p, "value") === at &&
				Reflect.get(p, "computed") === false
			) {
				const k = child(p, "key")
				return identName(k) ?? stringValue(k)
			}
			return undefined
		}
	}

	/** The identifiers a subtree names, to pick a parameter name none shadows. */
	const namesIn = (n: AstNode): ReadonlySet<string> => {
		const out = new Set<string>()
		const walk = (x: AstNode): void => {
			const name = identName(x)
			if (name !== undefined) {
				out.add(name)
			}
			childrenOf(x).forEach(walk)
		}
		walk(n)
		return out
	}

	/** The root identifier of a call/member chain. */
	const chainRoot = (n: AstNode | undefined): string | undefined => {
		let at = n
		while (at !== undefined) {
			if (at.type === "Identifier") {
				return identName(at)
			}
			if (at.type === "CallExpression") {
				at = child(at, "callee")
			} else if (at.type === "MemberExpression") {
				at = child(at, "object")
			} else {
				return undefined
			}
		}
		return undefined
	}

	// Reads

	interface Link {
		readonly method: string
		readonly call: AstNode
		readonly member: AstNode | undefined
	}

	/** The links of a query chain, the `g.query(L)` call first, or undefined where `outer` is no query chain. */
	const queryChain = (outer: AstNode): ReadonlyArray<Link> | undefined => {
		const links: Array<Link> = []
		let at: AstNode | undefined = outer
		while (at?.type === "CallExpression") {
			const callee = child(at, "callee")
			const path = gPath(callee)
			if (path !== undefined) {
				if (path.length === 1 && path[0] === "query") {
					links.unshift({ method: "query", call: at, member: undefined })
					return links
				}
				return undefined
			}
			const method = memberName(callee)
			if (method === undefined || callee === undefined) {
				return undefined
			}
			links.unshift({ method, call: at, member: callee })
			at = child(callee, "object")
		}
		return undefined
	}

	const SUPPORTED_LINKS: ReadonlySet<string> = new Set([
		"query",
		"rule",
		"attach",
		"orderBy",
		"take",
		"named"
	])

	/** Whether a query chain can be rewritten: each link supported and each rule a callback of one parameter. */
	const unsupportedLink = (links: ReadonlyArray<Link>): string | undefined => {
		for (const l of links) {
			if (!SUPPORTED_LINKS.has(l.method)) {
				return `query.${l.method}`
			}
			const args = childList(l.call, "arguments")
			if (l.method === "rule") {
				const fn = args[0]
				if (
					!isFunction(fn) ||
					identName(childList(fn, "params")[0]) === undefined ||
					args.length !== 1
				) {
					return "query.rule"
				}
			}
			if (l.method === "attach") {
				const delivery = stringValue(args[2])
				if (delivery === "option") {
					return "query.attach.option"
				}
				const fn = args[1]
				const body = fn === undefined ? undefined : returned(fn)
				if (
					stringValue(args[0]) === undefined ||
					(delivery !== "array" && delivery !== "one") ||
					!isFunction(fn) ||
					childList(fn, "params").length !== 1 ||
					identName(childList(fn, "params")[0]) === undefined ||
					body === undefined
				) {
					return "query.attach"
				}
				const inner = queryChain(body)
				if (inner === undefined) {
					return "query.attach"
				}
				const deeper = unsupportedLink(inner)
				if (deeper !== undefined) {
					return deeper
				}
			}
			if (l.method === "orderBy" && !args.every((a) => orderTerm(a) !== undefined)) {
				return "query.orderBy"
			}
			if (l.method === "take" && args[0] !== undefined && stringValue(args[0]) !== undefined) {
				return "query.take.param"
			}
			if (l.method === "named" && stringValue(args[0]) === undefined) {
				return "query.name"
			}
		}
		return undefined
	}

	/** The expression a function returns: its expression body, or its block's one return. */
	const returned = (fn: AstNode): AstNode | undefined => {
		const body = child(fn, "body")
		if (body === undefined) {
			return undefined
		}
		if (body.type !== "BlockStatement" && body.type !== "FunctionBody") {
			return body
		}
		const statements = childList(body, "body")
		const last = statements.at(-1)
		return statements.length === 1 && last?.type === "ReturnStatement"
			? child(last, "argument")
			: undefined
	}

	const orderTerm = (
		n: AstNode | undefined
	): { readonly attribute: string; readonly direction: string } | undefined => {
		if (n === undefined || n.type !== "ArrayExpression") {
			return undefined
		}
		const [a, d, ...rest] = childList(n, "elements")
		const attribute = stringValue(a)
		const direction = stringValue(d)
		return attribute !== undefined &&
			(direction === "asc" || direction === "desc") &&
			rest.length === 0
			? { attribute, direction }
			: undefined
	}

	/** Rewrites a query chain (or a nested child's, whose `g.query(L)` becomes `childRead`) under `query`. */
	const rewriteChain = (
		links: ReadonlyArray<Link>,
		query: QueryCtx,
		childRead: string | undefined
	): void => {
		for (const l of links) {
			const args = childList(l.call, "arguments")
			if (l.method === "query") {
				if (childRead !== undefined) {
					ms.overwrite(l.call.start, l.call.end, childRead)
				}
				continue
			}
			const member = l.member
			const property = member === undefined ? undefined : child(member, "property")
			if (l.method === "rule") {
				const fn = args[0]
				if (fn !== undefined) {
					rewriteRule(fn, query)
				}
			} else if (l.method === "attach" && property !== undefined) {
				const [nameArg, fn, delivery] = args
				const body = fn === undefined ? undefined : returned(fn)
				const inner = body === undefined ? undefined : queryChain(body)
				const name = stringValue(nameArg)
				const param = fn === undefined ? undefined : childList(fn, "params")[0]
				if (
					nameArg === undefined ||
					fn === undefined ||
					delivery === undefined ||
					inner === undefined ||
					name === undefined ||
					param === undefined
				) {
					continue
				}
				const taken = namesIn(fn)
				const q = ["q", "child", "read", "$q"].find((c) => !taken.has(c)) ?? "$child"
				ms.overwrite(property.start, property.end, "nest")
				ms.overwrite(nameArg.start, fn.start, `{ ${keyText(name)}: `)
				addLeadingParam(fn, param, q)
				rewriteChain(inner, query, q)
				ms.overwrite(
					fn.end,
					delivery.end,
					` }, ${G}.${stringValue(delivery) === "one" ? "one" : "many"}`
				)
			} else if (l.method === "orderBy") {
				const first = args[0]
				const last = args.at(-1)
				if (first !== undefined && last !== undefined) {
					const terms = args.flatMap((a) => {
						const t = orderTerm(a)
						return t === undefined ? [] : [`${G}.${t.direction}(h.${t.attribute})`]
					})
					ms.overwrite(first.start, last.end, `(h) => [${terms.join(", ")}]`)
				}
			} else if (l.method === "named" && member !== undefined) {
				const object = child(member, "object")
				if (object !== undefined) {
					ms.remove(object.end, l.call.end)
				}
			}
		}
	}

	/** Gives a callback a parameter before its first: `(o) =>` becomes `(q, o) =>`, `o =>` becomes `(q, o) =>`. */
	const addLeadingParam = (fn: AstNode, first: AstNode, name: string): void => {
		if (source[fn.start] === "(" || fn.type === "FunctionExpression") {
			ms.appendLeft(first.start, `${name}, `)
		} else {
			ms.overwrite(first.start, first.end, `(${name}, ${original(first)})`)
		}
	}

	/** Rewrites a rule callback: its body under the rule scope; its parameters gain `p` where its body reads one. */
	const rewriteRule = (fn: AstNode, query: QueryCtx): void => {
		const first = childList(fn, "params")[0]
		const r = identName(first)
		if (first === undefined || r === undefined) {
			return
		}
		const scope: RuleScopeCtx = { r, query, fn }
		const body = child(fn, "body")
		if (body !== undefined) {
			visit(body, scope)
		}
		if (query.usesParams.has(fn)) {
			if (source[fn.start] === "(" || fn.type === "FunctionExpression") {
				ms.appendLeft(first.end, `, ${query.paramsName}`)
			} else {
				ms.overwrite(first.start, first.end, `(${r}, ${query.paramsName})`)
			}
		}
	}

	/** The rule callbacks of a query chain and of its nested children, to pick the parameters' name. */
	const ruleCallbacks = (links: ReadonlyArray<Link>): ReadonlyArray<AstNode> =>
		links.flatMap((l) => {
			const args = childList(l.call, "arguments")
			if (l.method === "rule") {
				return args.slice(0, 1)
			}
			if (l.method === "attach") {
				const fn = args[1]
				const body = fn === undefined ? undefined : returned(fn)
				const inner = body === undefined ? undefined : queryChain(body)
				return inner === undefined ? [] : ruleCallbacks(inner)
			}
			return []
		})

	const rewriteQuery = (outer: AstNode, links: ReadonlyArray<Link>): void => {
		const unsupported = unsupportedLink(links)
		if (unsupported !== undefined) {
			gap(outer, unsupported)
			return
		}
		const named = links.find((l) => l.method === "named")
		const name =
			named === undefined ? boundName(outer) : stringValue(childList(named.call, "arguments")[0])
		const head = links[0]
		const layer = head === undefined ? undefined : childList(head.call, "arguments")[0]
		if (
			head === undefined ||
			layer === undefined ||
			childList(head.call, "arguments").length !== 1
		) {
			gap(outer, "query.layer")
			return
		}
		const taken = new Set(ruleCallbacks(links).flatMap((fn) => [...namesIn(fn)]))
		const paramsName = PARAMS_CANDIDATES.find((c) => !taken.has(c)) ?? "$$params"
		const query: QueryCtx = {
			params: new Map(),
			paramsName,
			usesParams: new Set(),
			conflict: false
		}
		visit(layer, undefined)
		rewriteChain(links, query, undefined)
		if (query.conflict) {
			gaps.push({ construct: "g.param", awaits: awaitsOf("g.param"), line: lineOf(outer.start) })
		}
		ms.appendLeft(
			layer.start,
			name === undefined
				? `${gapName("query.name", awaitsOf("query.name"))}(), `
				: `${JSON.stringify(name)}, `
		)
		if (name === undefined) {
			gaps.push({
				construct: "query.name",
				awaits: awaitsOf("query.name"),
				line: lineOf(outer.start)
			})
		}
		if (query.params.size > 0) {
			const entries = [...query.params].map(([k, t]) => `${keyText(k)}: ${t}`).join(", ")
			ms.appendLeft(head.call.end, `.params({ ${entries} })`)
		}
	}

	/** Hoists a parameter into its query: its type's text, refused where two sites give one name two types. */
	const hoist = (scope: RuleScopeCtx, name: string, typeText: string): void => {
		const had = scope.query.params.get(name)
		if (had !== undefined && had !== typeText) {
			scope.query.conflict = true
		}
		scope.query.params.set(name, had ?? typeText)
		scope.query.usesParams.add(scope.fn)
	}

	// Terms and statements

	/** A side's terms as a callback over its row: `"a"` is `x.a`, `g.pred("b")` is `g.pred(x.b)`. */
	const sideTerms = (terms: ReadonlyArray<AstNode>, row: string): string | undefined => {
		const out: Array<string> = []
		for (const t of terms) {
			const attribute = stringValue(t)
			if (attribute !== undefined) {
				out.push(`${row}.${attribute}`)
				continue
			}
			if (t.type === "CallExpression") {
				const path = gPath(child(t, "callee"))
				const [arg, ...rest] = childList(t, "arguments")
				const inner = stringValue(arg)
				if (path?.length === 1 && path[0] === "pred" && inner !== undefined && rest.length === 0) {
					out.push(`${G}.pred(${row}.${inner})`)
					continue
				}
			}
			return undefined
		}
		return out.join(", ")
	}

	/** The relation a side reads, by its text, and its attributes, to name a constraint. */
	const sideName = (side: AstNode | undefined): string | undefined => {
		if (side === undefined || side.type !== "CallExpression") {
			return undefined
		}
		const [of, ...terms] = childList(side, "arguments")
		if (of === undefined) {
			return undefined
		}
		const relation =
			of.type === "CallExpression" && gPath(child(of, "callee"))?.join(".") === "select"
				? `${original(childList(of, "arguments")[0] ?? of)}_where`
				: original(of)
		const attributes = terms.map((t) => {
			const shifted =
				t.type === "CallExpression" ? stringValue(childList(t, "arguments")[0]) : undefined
			return stringValue(t) ?? (shifted === undefined ? original(t) : `pred_${shifted}`)
		})
		return `${relation}_${attributes.join("_")}`
			.replaceAll(/[^\w]+/gu, "_")
			.replaceAll(/^_+|_+$/gu, "")
	}

	/** The names given in this module, so a derived constraint name is used once. */
	const usedNames = new Map<string, number>()
	const uniqueName = (base: string): string => {
		const seen = usedNames.get(base) ?? 0
		usedNames.set(base, seen + 1)
		return seen === 0 ? base : `${base}_${seen + 1}`
	}

	const inclusionName = (
		from: AstNode | undefined,
		to: AstNode | undefined
	): string | undefined => {
		const f = sideName(from)
		const t = sideName(to)
		return f === undefined || t === undefined ? undefined : uniqueName(`${f}_in_${t}`)
	}

	/**
	 * Rewrites a call whose callee is a v1 path, or gaps it; true where it was handled (its children visited as the
	 * rewrite needs).
	 */
	const rewriteGCall = (
		call: AstNode,
		path: ReadonlyArray<string>,
		scope: RuleScopeCtx | undefined
	): boolean => {
		const callee = child(call, "callee")
		const args = childList(call, "arguments")
		const key = path.join(".")
		const visitArgs = (): void => args.forEach((a) => visit(a, scope))
		const renameCallee = (to: string): void => {
			if (callee !== undefined) {
				ms.overwrite(callee.start, callee.end, `${G}.${to}`)
			}
		}
		const [ns0, ns1] = path
		if (key === "query") {
			const links = queryChain(call)
			if (links !== undefined) {
				rewriteQuery(call, links)
				return true
			}
		}
		if (key === "v") {
			const [source0, alias] = args
			const a = stringValue(alias)
			if (scope === undefined || source0 === undefined || a === undefined || args.length !== 2) {
				gap(call, "g.v")
				return true
			}
			visit(source0, scope)
			ms.overwrite(
				call.start,
				call.end,
				`${scope.r}.vars({ ${keyText(a)}: ${slice(source0)} }).${IDENTIFIER.test(a) ? a : `[${JSON.stringify(a)}]`}`
			)
			return true
		}
		if (key === "param") {
			const [nameArg, type] = args
			const n = stringValue(nameArg)
			if (scope === undefined || n === undefined || type === undefined || args.length !== 2) {
				gap(call, "g.param")
				return true
			}
			visit(type, scope)
			hoist(scope, n, slice(type))
			ms.overwrite(
				call.start,
				call.end,
				`${scope.query.paramsName}${IDENTIFIER.test(n) ? `.${n}` : `[${JSON.stringify(n)}]`}`
			)
			return true
		}
		if (ns0 === "Logic" && ns1 !== undefined && path.length === 2) {
			if (LOGIC_SAME.has(ns1)) {
				renameCallee(ns1)
				visitArgs()
				return true
			}
			if (
				(ns1 === "and" || ns1 === "or") &&
				args.length === 1 &&
				args[0]?.type === "ArrayExpression"
			) {
				const list = args[0]
				const elements = childList(list, "elements")
				if (elements.length > 0 && elements.every((e) => e.type !== "SpreadElement")) {
					renameCallee(ns1)
					ms.remove(list.start, list.start + 1)
					ms.remove(list.end - 1, list.end)
					visitArgs()
					return true
				}
			}
			if (ns1 === "in" && args.length === 2 && args[1]?.type === "ArrayExpression") {
				const list = args[1]
				const elements = childList(list, "elements")
				if (elements.length > 0 && elements.every((e) => e.type !== "SpreadElement")) {
					renameCallee("isIn")
					ms.remove(list.start, list.start + 1)
					ms.remove(list.end - 1, list.end)
					visitArgs()
					return true
				}
			}
			gap(call, `g.${key}`)
			return true
		}
		if (ns0 === "Type" && ns1 === "base" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, slice(arg))
			return true
		}
		if (ns0 === "Type" && ns1 === "cast" && args.length === 2) {
			const [x, to] = args
			if (x !== undefined && to !== undefined) {
				visit(x, scope)
				visit(to, scope)
				ms.overwrite(call.start, call.end, `${G}.cast(${slice(to)}, ${slice(x)})`)
				return true
			}
		}
		if (
			ns0 !== undefined &&
			ns1 !== undefined &&
			path.length === 2 &&
			CATALOGUE_NAMESPACES.has(ns0) &&
			surface([ns1])
		) {
			renameCallee(ns1)
			visitArgs()
			return true
		}
		if (key === "relation" && args.length === 3) {
			const [name, heading, keys] = args
			const attributes =
				keys?.type === "ArrayExpression" ? childList(keys, "elements").map(stringValue) : []
			if (
				name === undefined ||
				heading === undefined ||
				keys === undefined ||
				attributes.length === 0 ||
				attributes.some((a) => a === undefined)
			) {
				gap(call, "relation.key")
				return true
			}
			visit(name, scope)
			visit(heading, scope)
			ms.overwrite(
				keys.start,
				keys.end,
				`(r) => [${attributes.map((a) => `r.${a ?? ""}`).join(", ")}]`
			)
			return true
		}
		if (key === "on") {
			const [of, ...terms] = args
			const row = "x"
			const t = sideTerms(terms, row)
			if (of === undefined || t === undefined || terms.length === 0) {
				gap(call, "on.term")
				return true
			}
			visit(of, scope)
			ms.overwrite(of.end, call.end - 1, `, (${row}) => [${t}]`)
			return true
		}
		if (key === "select" && args.length === 2) {
			visitArgs()
			return true
		}
		if (key === "contained" && args.length === 2) {
			const name = inclusionName(args[0], args[1])
			if (name === undefined) {
				gap(call, "g.contained")
				return true
			}
			renameCallee("inclusion")
			if (args[0] !== undefined) {
				ms.appendLeft(args[0].start, `${JSON.stringify(name)}, ${G}.hidden, `)
			}
			visitArgs()
			return true
		}
		if (key === "mirrors" && args.length === 2) {
			const p = parents.get(call)
			const [a, b] = args
			const ab = inclusionName(a, b)
			const ba = inclusionName(b, a)
			if (
				p?.type !== "ArrayExpression" ||
				a === undefined ||
				b === undefined ||
				ab === undefined ||
				ba === undefined
			) {
				gap(call, "g.mirrors")
				return true
			}
			visitArgs()
			const sa = slice(a)
			const sb = slice(b)
			ms.overwrite(
				call.start,
				call.end,
				`${G}.inclusion(${JSON.stringify(ab)}, ${G}.hidden, ${sa}, ${sb}), ${G}.inclusion(${JSON.stringify(ba)}, ${G}.hidden, ${sb}, ${sa})`
			)
			return true
		}
		if (key === "key" && args.length === 1 && args[0] !== undefined) {
			const name = sideName(args[0])
			if (name === undefined) {
				gap(call, "g.key")
				return true
			}
			ms.appendLeft(args[0].start, `${JSON.stringify(uniqueName(`${name}_key`))}, ${G}.hidden, `)
			visitArgs()
			return true
		}
		if (key === "check" && args.length === 3 && args[0] !== undefined) {
			renameCallee("tupleConstraint")
			ms.appendLeft(args[0].end, `, ${G}.hidden`)
			visitArgs()
			return true
		}
		if ((key === "closed.unordered" || key === "closed.ordered") && args.length === 2) {
			renameCallee(key === "closed.ordered" ? "enumeration" : "unorderedEnumeration")
			visitArgs()
			return true
		}
		if (key === "closedId" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, `${slice(arg)}.one`)
			return true
		}
		if (key === "str.regex" && args.length === 2 && args[0] !== undefined) {
			const flags = stringValue(args[1])
			if (flags === "u" || flags === "su") {
				const s = args[0]
				visit(s, scope)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.str.matching(${G}.${flags === "u" ? "regex" : "regexDotAll"}(${slice(s)}))`
				)
				return true
			}
		}
		if (key === "schema" && args.length === 3) {
			visitArgs()
			return true
		}
		if (key === "schema.extend" && args.length === 4) {
			const [bases, name, relations, statements] = args
			if (
				bases !== undefined &&
				name !== undefined &&
				relations !== undefined &&
				statements !== undefined
			) {
				args.forEach((a) => visit(a, scope))
				ms.overwrite(
					call.start,
					call.end,
					`${G}.layer(${slice(name)}, ${slice(bases)}, ${slice(relations)}, ${slice(statements)})`
				)
				return true
			}
		}
		if (!CHANGED.has(ns0 ?? "") && surface(path)) {
			visitArgs()
			return true
		}
		gap(call, `g.${key}`)
		return true
	}

	/** Rewrites a call on a rule (`r.match(...)`, `r.not(...)`), or gaps it; true where it was handled. */
	const rewriteRuleCall = (call: AstNode, scope: RuleScopeCtx): boolean => {
		const callee = child(call, "callee")
		const method = memberName(callee)
		const property = callee === undefined ? undefined : child(callee, "property")
		if (method === undefined || property === undefined || chainRoot(callee) !== scope.r) {
			return false
		}
		const args = childList(call, "arguments")
		const direct = identName(child(callee ?? call, "object")) === scope.r
		const renamed: Record<string, string> = { match: "atom", where: "select", find: "project" }
		const to =
			renamed[method] ?? (direct ? { not: "antijoin", exists: "semijoin" }[method] : undefined)
		if (to !== undefined) {
			ms.overwrite(property.start, property.end, to)
			const object = callee === undefined ? undefined : child(callee, "object")
			if (object !== undefined) {
				visit(object, scope)
			}
			args.forEach((a) => visit(a, scope))
			return true
		}
		if (method === "relation" && direct) {
			const [nameArg, heading] = args
			const n = stringValue(nameArg)
			if (n === undefined || heading === undefined || args.length !== 2) {
				gap(call, "rule.relation")
				return true
			}
			visit(heading, scope)
			hoist(scope, n, `${G}.relationParam(${slice(heading)})`)
			ms.overwrite(
				call.start,
				call.end,
				`${scope.query.paramsName}${IDENTIFIER.test(n) ? `.${n}` : `[${JSON.stringify(n)}]`}`
			)
			return true
		}
		gap(call, `rule.${method}`)
		return true
	}

	/** Visits a node: the first rule that handles it rewrites it, and otherwise its children are visited. */
	const visit = (n: AstNode, scope: RuleScopeCtx | undefined): void => {
		if (n.type === "ImportDeclaration") {
			return
		}
		if (n.type === "CallExpression") {
			const callee = child(n, "callee")
			const path = gPath(callee)
			if (path !== undefined && path.length > 0 && rewriteGCall(n, path, scope)) {
				return
			}
			if (path === undefined && callee !== undefined) {
				const links = queryChain(n)
				if (links !== undefined) {
					rewriteQuery(n, links)
					return
				}
				if (scope !== undefined && rewriteRuleCall(n, scope)) {
					return
				}
			}
		}
		if (n.type === "MemberExpression") {
			const path = gPath(n)
			if (path !== undefined && path.length > 0) {
				const used = usesOf(n)
				if (used !== n) {
					gap(used, `g.${path.join(".")}`)
					return
				}
				const [first] = path
				if (!CHANGED.has(first ?? "") && surface(path)) {
					return
				}
				const p = parents.get(n)
				if (p?.type === "MemberExpression" && child(p, "object") === n) {
					return
				}
				gap(n, `g.${path.join(".")}`)
				return
			}
		}
		if (n.type === "TSTypeReference" || n.type === "TSTypeQuery" || n.type === "TSQualifiedName") {
			return
		}
		for (const c of childrenOf(n)) {
			visit(c, scope)
		}
	}

	visit(program, undefined)
	return { code: ms.toString(), gaps, changed: ms.hasChanged() }
}
