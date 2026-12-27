/**
 * The v1-to-Next codemod: one module's source written against grizzle v1's authoring API (`import * as g from
 * "@bjornpagen/grizzle"`), rewritten into Next's (`@bjornpagen/grizzle/schema`, packages/schema), deterministically.
 *
 * Each construct whose Next counterpart is fixed by the two APIs is rewritten in place, keeping the text around it as
 * written; every other construct is replaced by a gap, a call of an identifier no module declares,
 * `__v1_<construct>__awaits_<feature>(/* v1: the original text *\/)`, so the module does not type-check until it is
 * ported, and the type checker's "Cannot find name" names the construct and the Next feature it waits on. The codemod
 * never guesses: a construct whose translation depends on a fact the source does not state (a lock group's first
 * insert, a watch's freshness, a query's name where nothing binds it) is a gap.
 *
 * What is rewritten:
 * - the import: `@bjornpagen/grizzle` to `@bjornpagen/grizzle/schema` (other v1 subpaths are left for the checker to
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

import { dirname, relative } from "node:path"
import { policiesOfGrants } from "@bjornpagen/grizzle-oracle/grants"
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { regex } from "arkregex"
import {
	type AstNode,
	bare,
	child,
	childList,
	childrenOf,
	identName,
	memberName,
	objectFields,
	stringValue
} from "#scripts/codemod/ast.ts"
import { editsOf } from "#scripts/codemod/edits.ts"
import {
	fittedName as fitted,
	inclusionNames,
	keyNames as lawKeyNames,
	type Candidates,
	declaredNames,
	type Side,
	wordOf
} from "#scripts/codemod/law-names.ts"
import { tsString } from "#scripts/codemod/literal.ts"
import { policyText } from "#scripts/codemod/policies.ts"
import {
	type Clock,
	clockSpec,
	type Factory,
	type FactorySite,
	type GroupRef,
	type Project,
	type RelationAt
} from "#scripts/codemod/project.ts"
import { type AddedExports, specifierOf } from "#scripts/codemod/redirect.ts"

/** A construct the codemod left as a gap: what it is, the Next feature it waits on, and where it stood. */
export interface Gap {
	readonly construct: string
	readonly awaits: string
	readonly line: number
}

interface Rewritten {
	readonly code: string
	readonly gaps: ReadonlyArray<Gap>
	readonly changed: boolean
}

/** What Next's API exports, by path: `["str", "matching"]` is `g.str.matching`. */
export type Surface = (path: ReadonlyArray<string>) => boolean

const isFunction = (n: AstNode | undefined): n is AstNode =>
	n !== undefined && (n.type === "ArrowFunctionExpression" || n.type === "FunctionExpression")

const IDENTIFIER = regex("^[A-Za-z_$][\\w$]*$", "u")

/** A v1 role a login names: its name and its declaration. */
interface RoleRef extends RelationAt {
	readonly name: string
}

/** A login's principal: the v1 role it ports and its `g.principal` call. */
interface PrincipalPort {
	readonly role: RoleRef
	readonly text: string
}

/**
 * The v1 roles whose grants become no policy (the lead's ruling, 14 Dec, qti-pie's Design R): every read of a sitting
 * runs on the grader, so the student's and the presence's sitting reads are their programs' alone.
 */
const NO_POLICIES: ReadonlySet<string> = new Set(["student", "presence"])

const NON_IDENTIFIER = regex("[^\\w$]", "gu")
const FIRST_CHARACTER = regex("^.", "u")

const NON_ALNUM_RUN = regex("[^A-Za-z0-9]+", "gu")

/** A rule variable's type as its source's column (`Mark.heading.kind`): the relation and the column. */
const HEADING_COLUMN = regex("^([A-Za-z_$][\\w$]*)\\.heading\\.([A-Za-z_$][\\w$]*)$", "u")
/** A v1 column type naming an enumeration's values (`g.closedId(Kind)`): the enumeration. */
const CLOSED_ID = regex("closedId\\(([A-Za-z_$][\\w$]*)", "u")

/** A workload entry v1 served answered once (a read) or clocked (an update program), by its text. */
const ANSWERED = regex("^[A-Za-z_$][\\w$]*\\.answered\\(", "u")
const CLOCKED = regex("^[A-Za-z_$][\\w$]*\\.clocked\\(", "u")

/** A role's name as a camel-case identifier: `key_entry_grader` is `keyEntryGrader`. */
const camelOf = (name: string): string =>
	name
		.split(NON_ALNUM_RUN)
		.filter((w) => w.length > 0)
		.map((w, i) => (i === 0 ? w : `${w[0]?.toUpperCase() ?? ""}${w.slice(1)}`))
		.join("")
const LEADING_COMMA = regex("^\\s*,\\s*", "u")

/** A record key as written: bare where it is an identifier, quoted otherwise. */
const keyText = (k: string): string => (IDENTIFIER.test(k) ? k : tsString(k))

/** A gap's identifier: the construct and the feature, as identifier characters. */
const gapName = (construct: string, awaits: string): string =>
	`__v1_${construct.replaceAll(NON_IDENTIFIER, "_")}__awaits_${awaits.replaceAll(NON_IDENTIFIER, "_")}`

/**
 * The Next feature each v1 construct without a mechanical translation waits on, by the construct's v1 path (`g.` and
 * its members). A construct not listed waits on `port`: Next holds no counterpart of that name, and none was ruled.
 */
const AWAITS: ReadonlyMap<string, string> = new Map([
	["g.v", "rule_scope"],
	["g.Bit.of", "R9_host_set_value"],
	["g.schemaNameOf", "N_SCHEMA3_installation_schema_name"],
	["g.param", "query_params_in_scope"],
	["g.unit", "lockGroup_firstInsert_and_retention"],
	["g.unit.sealed", "lockGroup_firstInsert_and_retention"],
	["g.mutable", "mutable_relation_under_its_lockGroup"],
	["g.ChangeSet", "updateProgram_composition"],
	["g.ChangeSet.sequence", "change_strata"],
	["changeSet", "updateProgram_composition"],
	["changeSet.read", "readBack_over_delta"],
	["changeSet.insertAll", "insertAll_record_of_relations"],
	["changeSet.insertAllComputed", "computed_tuples"],
	["changeSet.putAllComputed", "computed_tuples"],
	["changeSet.deleteWhere", "delete_by_fields"],
	["changeSet.name", "program_name"],
	["changeSet.insert.tuples", "change_tuples_form"],
	["changeSet.put.tuples", "change_tuples_form"],
	["changeSet.update.tuples", "change_tuples_form"],
	["changeSet.delete.tuples", "change_tuples_form"],
	["g.role", "principal_and_policies"],
	["Sum.digest.range", "sumDigest_over_a_range"],
	["Numeric.fraction", "numeric_fraction_literal"],
	["Numeric.of", "numeric_host_value"],
	["Numeric.fromString", "numeric_host_value"],
	["Numeric.parse", "numeric_host_value"],
	["layer.name", "ROOT_CUT_layer_map"],
	["g.login.principals", "workload_entry_kinds"],
	["g.login.entry", "workload_entry_kinds"],
	["g.login", "loginRole"],
	["g.answered", "principal_reads_by_name"],
	["g.paged", "page_form"],
	["g.clocked", "program_served_clocked_and_unclocked"],
	["series.over_a_refinement", "dense_sequence_over_a_refinement"],
	["g.derived", "derivedRelation_by_name"],
	["derived.union", "derivedRelation_of_a_union"],
	["derived.read_elsewhere", "codemod_cross_module_read"],
	["derived.parameters", "derivedRelation_with_parameters"],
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
	["g.Num.isFinite", "isFinite_registry_fn"],
	["g.Num.within", "catalogue_fn"],
	["g.Num.nonzero", "guarded_term"],
	["g.Sha256", "sha256_host_value"],
	["g.Numeric", "numeric_host_value"],
	["g.Type.literal", "typed_literal"],
	["g.Text.pattern", "pattern_type"],
	["g.Text.patternParam", "pattern_type"],
	["g.Text.patternColumn", "pattern_type"],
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
	["nest.outer_type", "parent_attribute_type"],
	["nest.constant_type", "column_the_constant_meets"],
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
	"between",
	"least",
	"greatest"
])

/** A function body selecting one row of values and reading no relation: `SELECT gen_random_uuid()`, a row per call. */
const ONE_ROW_SELECT = regex("^select\\s(?![\\s\\S]*\\bfrom\\b)[\\s\\S]*$", "iu")

/** The `X.arms>` a v1 `g.VariantValueOf<typeof X.arms>` closes with: Next's `g.SumValueOf<typeof X>` takes the sum. */
const ARMS_OF = regex("^([A-Za-z_$][\\w$]*)\\.arms>", "u")

/** A v1 enumeration's names read as a type, `typeof Kind.handles`. */
const HANDLES_OF = regex("typeof ([A-Za-z_$][\\w$]*)\\.handles\\b", "gu")

/** A decimal text of no fraction: a numeric term operand Next writes as its host bigint. */
const INTEGRAL = regex("^-?[0-9]+$", "u")

/** v1's arithmetic, whose operands Next takes numeric. */
const ARITHMETIC: ReadonlySet<string> = new Set(["add", "sub", "mul", "div"])

/** v1's guards over a numeric subject, each Next's comparison against zero. */
const GUARDS: ReadonlyMap<string, string> = new Map([
	["nonzero", "ne"],
	["positive", "gt"],
	["nonnegative", "ge"]
])

/** Next's scalar types whose literals are bigints, and those whose literals are texts. */
const INTEGER_TYPES: ReadonlySet<string> = new Set(["int2", "int4", "int8", "natural", "integral"])
/** The text-literal types whose host value v1 computed as a number: its literal is the number's text. */
const NUMBER_TEXT_TYPES: ReadonlySet<string> = new Set(["float4", "float8", "numeric"])
const TEXT_TYPES: ReadonlySet<string> = new Set([
	"float4",
	"float8",
	"numeric",
	"money",
	"date",
	"timestamp",
	"uuid",
	"sha256",
	"inet",
	"cidr"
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
	/** The names a rule destructures from a session's claims (`const { sub } = g.v(Session, "s")`), each a claim. */
	readonly claimVars: Set<string>
	/** Each variable a rule destructures from a source, its column's field type (`R.heading.col`). */
	readonly varTypes: Map<string, string>
	/** Each variable a rule binds to a whole source's row (`const x = g.v(R, "x")`), the source. */
	readonly rowVars: Map<string, string>
}

interface QueryCtx {
	readonly params: Map<string, string>
	readonly paramsName: string
	readonly usesParams: Set<AstNode>
	/** The parameters every workload serving the program binds to the database's clock. */
	readonly clock: ReadonlyMap<string, Clock>
	/** The attributes its first rule projects. */
	readonly head: Array<string>
	/** The field type of each attribute its first rule projects, where the rule states one. */
	readonly headTypes: Map<string, () => string | undefined>
	/** A child read's parent row parameter (`root` of `(root) => g.query(L)...`), empty for any other read. */
	readonly outer: string
	/** The parent's attributes a child read reads (`root.snapshot`). */
	readonly outerFields: Set<string>
	/** A child read's constant parameters, and the field types of the columns its body compares or binds each to. */
	readonly extras: ReadonlySet<string>
	readonly extraTypes: Map<string, Set<string>>
	conflict: boolean
}

const PARAMS_CANDIDATES = ["p", "params", "$p", "$params"] as const

/** The v1 constructors of named types (enumerations, domains, sums), which no Next layer lists among its relations. */
const NAMED_TYPE_CALL: ReadonlySet<string> = new Set([
	"closed.ordered",
	"closed.unordered",
	"enumeration",
	"domain",
	"variant"
])

/**
 * A type read off v1's `g.law` parameter (`Parameters<typeof g.law>[1]`, a helper that names a declaration's law):
 * Next has no `g.law` (a law's name is its declaration's, its source a comment), so the declaration a law took is any
 * declaration (`unknown`), and one of a type argument `S` is `S` itself.
 */
const LAW_PARAMETER = regex(
	"Parameters<typeof ([A-Za-z_$][\\w$]*)\\.law(?:<string, ([A-Za-z_$][\\w$]*)>)?>\\[1\\]",
	"gu"
)

/**
 * A module's digest host values, which runtime code reads from `@bjornpagen/grizzle/run` (metis, 14 Dec): `g.Sha256`
 * (a value or a type) is `Sha256` imported from there, and the schema import goes where nothing else reads it.
 */
const IDENTIFIER_CHAR = regex("^[\\w$.]$", "u")

export const runtimeDigests = (code: string, ns: string): string => {
	const qualified = `${ns}.Sha256`
	const schemaImport = `import * as ${ns} from "@bjornpagen/grizzle/schema"`
	if (!code.includes(qualified) || !code.includes(schemaImport)) {
		return code
	}
	const replaced = code.split(qualified).join("Sha256")
	const reads = (text: string, at: number): boolean => {
		const i = text.indexOf(`${ns}.`, at)
		return i >= 0 && (IDENTIFIER_CHAR.test(text[i - 1] ?? " ") ? reads(text, i + 1) : true)
	}
	const stillSchema = reads(replaced, 0)
	const runImport = `import { Sha256 } from "@bjornpagen/grizzle/run"`
	return stillSchema
		? replaced.replace(schemaImport, `${schemaImport}\n${runImport}`)
		: replaced.replace(schemaImport, runImport)
}

/** v1 members of `g` read as values whose Next spelling differs (N-SURFACE, 14 Dec). */
const MEMBER_RENAMES: ReadonlyMap<string, string> = new Map([
	["exactInteger", "integral"],
	["instant.stored", "timestamp"],
	["Numeric.zero", "Decimal.zero"],
	["schema.empty", 'schema("Empty", [], [])']
])

/**
 * Rewrites one module, read as syntax.ts lays it out. `surface` answers whether Next's API holds a path; `layerNames`
 * names each v1 layer's Next layer (layers.ts).
 */
export const rewrite = (
	file: string,
	source: string,
	program: AstNode,
	surface: Surface,
	project: Project,
	layerNames: ReadonlyMap<string, string>,
	usedNames: Map<string, number>,
	addedExports: AddedExports
): Rewritten => {
	const ms = editsOf(source)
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
		ms.overwrite(from.start, from.end, `"@bjornpagen/grizzle/schema"`)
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
	const gapped: Array<AstNode> = []
	const inGap = (n: AstNode): boolean => gapped.some((g0) => g0.start <= n.start && n.end <= g0.end)
	const gap = (n: AstNode, construct: string): void => {
		gapped.push(n)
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

	/** A child read's chain (a factory an attachment names), by the parameter its parent's row is. */
	const childOuter = new Map<AstNode, string>()
	const childBindings = new Map<AstNode, string>()
	/** The module's child factories (functions of a parent row returning a read, which only attachments name). */
	const childFactories = new Map<
		string,
		{
			readonly fn: AstNode
			readonly param: string
			readonly extras: ReadonlyArray<string>
			readonly chain: AstNode
		}
	>()
	/** A child read's chain, by its constant parameters (`under` of `(root, under) => ...`). */
	const childExtras = new Map<AstNode, ReadonlyArray<string>>()
	/** The child factory an attachment's child names: itself, or a call of it on the parent row (`(o) => F(o, X)`). */
	const attachedFactory = (
		child0: AstNode | undefined
	): { readonly name: string; readonly args: ReadonlyArray<AstNode> } | undefined => {
		const direct = identName(child0)
		if (direct !== undefined) {
			return { name: direct, args: [] }
		}
		const body =
			child0 !== undefined && isFunction(child0) ? bare(child(child0, "body")) : undefined
		const row = child0 === undefined ? undefined : identName(childList(child0, "params")[0])
		const called = body?.type === "CallExpression" ? identName(child(body, "callee")) : undefined
		const [first, ...rest] = body === undefined ? [] : childList(body, "arguments")
		return called !== undefined && row !== undefined && identName(first) === row && rest.length > 0
			? { name: called, args: rest }
			: undefined
	}
	/** Each child read rewritten, by its binding: where its parameters go, and its read's state. */
	const childReads = new Map<string, { readonly headEnd: number; readonly query: QueryCtx }>()
	/** Each child read's parent row attributes, the field types each parent projects them at. */
	const childTypes = new Map<string, Array<ReadonlyMap<string, () => string | undefined>>>()

	/** A factory's program, by its chain: the parameter it takes its name from, and, paged, its page form's. */
	const factoryNames = new Map<AstNode, string>()
	const factoryForms = new Map<AstNode, string>()
	/** A paged program's order, by its `orderBy` link: the page form parameter it reads pages in. */
	const pageForms = new Map<AstNode, string>()

	/** A program's name: the key its one workload entry serves it under, or the name it is bound at. */
	const servedOrBound = (n: AstNode): string | undefined => {
		const bound = boundName(n)
		return bound === undefined ? undefined : (project.servedName(file, bound) ?? bound)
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
				const childName = attachedFactory(fn)?.name
				if (
					childName !== undefined &&
					childFactories.has(childName) &&
					stringValue(args[0]) !== undefined &&
					(delivery === "array" || delivery === "one")
				) {
					continue
				}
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
		if (n?.type !== "ArrayExpression") {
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
			} else if (
				l.method === "attach" &&
				property !== undefined &&
				childFactories.has(attachedFactory(args[1])?.name ?? "")
			) {
				const [nameArg, fn, delivery] = args
				const attached = attachedFactory(fn)
				const child0 = attached?.name ?? ""
				const extras = childFactories.get(child0)?.extras ?? []
				const info = baseReads.get(child0)
				const read = childReads.get(child0)
				const key = stringValue(nameArg)
				if (
					nameArg !== undefined &&
					delivery !== undefined &&
					info !== undefined &&
					read !== undefined &&
					key !== undefined
				) {
					const fields = [...read.query.outerFields]
					const own = [...read.query.params]
					own.forEach(([k, t]) => query.params.set(k, t))
					const types = childTypes.get(child0) ?? []
					types.push(
						new Map(fields.map((f0) => [f0, query.headTypes.get(f0) ?? (() => undefined)]))
					)
					childTypes.set(child0, types)
					const constants0 = extras.map((e, i) => {
						const types = [...(read.query.extraTypes.get(e) ?? [])]
						const [type, ...more] = types
						const arg = attached?.args[i]
						if (type === undefined || more.length > 0 || arg === undefined) {
							const construct = `nest.constant_type.${child0}.${e}`
							gaps.push({
								construct,
								awaits: awaitsOf("nest.constant_type"),
								line: lineOf(l.call.start)
							})
							return `${keyText(e)}: ${gapName(construct, awaitsOf("nest.constant_type"))}()`
						}
						return `${keyText(e)}: ${type}.of(${original(arg)})`
					})
					const binds = [
						...fields.map((f0) => `${keyText(f0)}: o.${f0}`),
						...own.map(([k]) => `${keyText(k)}: p.${k}`),
						...constants0
					].join(", ")
					const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
					ms.overwrite(property.start, property.end, "nest")
					ms.overwrite(
						nameArg.start,
						delivery.end,
						fields.length === 0 && constants0.length === 0 && own.length > 0
							? `{ ${keyText(key)}: (q) => q.over([${child0}]).rule((r, _p, [source]) => { const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) }) }, ${G}.${stringValue(delivery) === "one" ? "one" : "many"}`
							: `{ ${keyText(key)}: (q, o) => q.rule((r${own.length === 0 ? "" : ", p"}) => { const source = ${child0}.bind({ ${binds} }); const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) }) }, ${G}.${stringValue(delivery) === "one" ? "one" : "many"}`
					)
				} else {
					gap(l.call, "query.attach.child")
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
					const form = pageForms.get(l.call)
					ms.overwrite(
						first.start,
						last.end,
						`(h) => [${terms.join(", ")}]${form === undefined ? "" : `, ${form}`}`
					)
					if (form !== undefined && property !== undefined) {
						ms.overwrite(property.start, property.end, "page")
					}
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
		const scope: RuleScopeCtx = {
			r,
			query,
			fn,
			claimVars: new Set(),
			varTypes: new Map(),
			rowVars: new Map()
		}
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

	/**
	 * v1's several reads of one snapshot (`g.query(L).reads({ a: g.query(L).rule(...), ... })`) as Next's snapshot:
	 * `g.snapshot(name, L).params({...}).bodies((q) => ({ a: q.rule(...), ... }))`, every body's parameters the one
	 * record's (N-AGG-READS).
	 */
	const rewriteSnapshot = (outer: AstNode, links: ReadonlyArray<Link>): boolean => {
		const [head, reads] = links
		const layer = head === undefined ? undefined : childList(head.call, "arguments")[0]
		const record = reads === undefined ? undefined : childList(reads.call, "arguments")[0]
		const property = reads?.member === undefined ? undefined : child(reads.member, "property")
		const entries = record?.type === "ObjectExpression" ? childList(record, "properties") : []
		const named = (p: AstNode): string | undefined => {
			const id = identName(child(p, "value"))
			return id !== undefined && baseReads.has(id) ? id : undefined
		}
		const bodies = entries.flatMap((p) =>
			named(p) === undefined ? [queryChain(child(p, "value") ?? p)] : []
		)
		const name = servedOrBound(outer)
		if (
			head === undefined ||
			layer === undefined ||
			record === undefined ||
			property === undefined ||
			name === undefined ||
			links.length !== 2 ||
			entries.length === 0 ||
			bodies.some((b) => b === undefined || unsupportedLink(b) !== undefined)
		) {
			return false
		}
		const taken = new Set(
			bodies.flatMap((b) => ruleCallbacks(b ?? []).flatMap((fn) => [...namesIn(fn)]))
		)
		const paramsName = PARAMS_CANDIDATES.find((c) => !taken.has(c)) ?? "$params"
		const q = ["q", "read", "$q"].find((c) => !taken.has(c)) ?? "$read"
		const query: QueryCtx = {
			params: new Map(),
			paramsName,
			usesParams: new Set(),
			clock: clockOf(outer),
			head: [],
			headTypes: new Map(),
			outer: "",
			outerFields: new Set(),
			extras: new Set(childExtras.get(outer) ?? []),
			extraTypes: new Map(),
			conflict: false
		}
		visit(layer, undefined)
		ms.overwrite(
			head.call.start,
			head.call.end,
			`${G}.snapshot(${tsString(name)}, ${slice(layer)})`
		)
		bodies.forEach((b) => rewriteChain(b ?? [], query, q))
		for (const p of entries) {
			const id = named(p)
			const info = id === undefined ? undefined : baseReads.get(id)
			const k = child(p, "key")
			const key = identName(k) ?? stringValue(k)
			if (id === undefined || info === undefined || key === undefined) {
				continue
			}
			info.params.forEach((t, k0) => query.params.set(k0, t))
			const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
			ms.overwrite(
				p.start,
				p.end,
				info.params.size === 0
					? `${keyText(key)}: ${q}.rule((r) => { const source = ${id}.bind({  }); const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
					: `${keyText(key)}: ${q}.over([${id}]).rule((r, _p, [source]) => { const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
			)
		}
		ms.overwrite(property.start, property.end, "bodies")
		ms.appendLeft(record.start, `(${q}) => (`)
		ms.appendLeft(record.end, ")")
		if (query.conflict) {
			gaps.push({ construct: "g.param", awaits: awaitsOf("g.param"), line: lineOf(outer.start) })
		}
		if (query.params.size > 0) {
			ms.appendLeft(
				head.call.end,
				`.params({ ${[...query.params].map(([k, t]) => `${keyText(k)}: ${t}`).join(", ")} })`
			)
		}
		return true
	}

	/** A chain of nests, orders and takes on a read its module declares (`newestOperated.attach(...)`). */
	const baseChain = (
		outer: AstNode
	): { readonly base: AstNode; readonly links: ReadonlyArray<Link> } | undefined => {
		const links: Array<Link> = []
		let at: AstNode | undefined = outer
		while (at?.type === "CallExpression") {
			const callee = child(at, "callee")
			const method = memberName(callee)
			if (
				method === undefined ||
				callee === undefined ||
				!["attach", "orderBy", "take"].includes(method)
			) {
				return undefined
			}
			links.unshift({ method, call: at, member: callee })
			const object = child(callee, "object")
			if (object?.type === "Identifier") {
				return baseReads.has(identName(object) ?? "") && unsupportedLink(links) === undefined
					? { base: object, links }
					: undefined
			}
			at = object
		}
		return undefined
	}

	/**
	 * A chain on a read its module declares as a read of its own (the lead's ruling (c)): one rule reading the base as
	 * an atom, its parameters the base's, then the chain's nests, order and take.
	 */
	const rewriteBaseChain = (outer: AstNode, base: AstNode, links: ReadonlyArray<Link>): void => {
		const baseName = identName(base) ?? ""
		const info = baseReads.get(baseName)
		const served = servedOrBound(outer)
		const name = factoryNames.get(outer) ?? (served === undefined ? undefined : tsString(served))
		if (info === undefined || name === undefined) {
			gap(outer, "query.name")
			return
		}
		const taken = new Set(ruleCallbacks(links).flatMap((fn) => [...namesIn(fn)]))
		const paramsName = PARAMS_CANDIDATES.find((c) => !taken.has(c)) ?? "$params"
		const query: QueryCtx = {
			params: new Map(info.params),
			paramsName,
			usesParams: new Set(),
			clock: clockOf(outer),
			head: [...info.head],
			headTypes: new Map(info.headTypes),
			outer: "",
			outerFields: new Set(),
			extras: new Set(),
			extraTypes: new Map(),
			conflict: false
		}
		ms.overwrite(base.start, base.end, `${G}.query(${name}, ${info.layer})`)
		rewriteChain([{ method: "query", call: base, member: undefined }, ...links], query, undefined)
		const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
		const own = [...query.params].filter(([k]) => !info.params.has(k))
		if (info.params.size > 0) {
			ms.appendLeft(
				base.end,
				`.over([${baseName}], { ${own.map(([k, t]) => `${keyText(k)}: ${t}`).join(", ")} }).rule((r, _p, [source]) => { const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
			)
		} else {
			if (own.length > 0) {
				ms.appendLeft(
					base.end,
					`.params({ ${own.map(([k, t]) => `${keyText(k)}: ${t}`).join(", ")} })`
				)
			}
			ms.appendLeft(
				base.end,
				`.rule((r) => { const source = ${baseName}.bind({  }); const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
			)
		}
	}

	const rewriteQuery = (outer: AstNode, links: ReadonlyArray<Link>): void => {
		if (links[1]?.method === "reads" && rewriteSnapshot(outer, links)) {
			return
		}
		const unsupported = unsupportedLink(links)
		if (unsupported !== undefined) {
			gap(outer, unsupported)
			return
		}
		const named = links.find((l) => l.method === "named")
		const fromFactory = factoryNames.get(outer)
		const name =
			named === undefined
				? (fromFactory ?? servedOrBound(outer))
				: stringValue(childList(named.call, "arguments")[0])
		const form = factoryForms.get(outer)
		const ordered = links.find((l) => l.method === "orderBy")
		if (form !== undefined && ordered !== undefined) {
			pageForms.set(ordered.call, form)
		}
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
			clock: clockOf(outer),
			head: [],
			headTypes: new Map(),
			outer: childOuter.get(outer) ?? "",
			outerFields: new Set(),
			extras: new Set(childExtras.get(outer) ?? []),
			extraTypes: new Map(),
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
				: `${fromFactory ?? tsString(name)}, `
		)
		if (name === undefined) {
			gaps.push({
				construct: "query.name",
				awaits: awaitsOf("query.name"),
				line: lineOf(outer.start)
			})
		}
		const bound = childBindings.get(outer) ?? boundName(outer)
		if (bound !== undefined) {
			baseReads.set(bound, {
				layer: original(layer),
				params: query.params,
				head: query.head,
				headTypes: query.headTypes
			})
		}
		if (query.outer !== "" && bound !== undefined) {
			childReads.set(bound, { headEnd: head.call.end, query })
		} else if (query.params.size > 0) {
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

	/**
	 * A read of a program's parameter: the database's clock where every workload binds it to the clock (as epoch
	 * milliseconds or microseconds, cast to its domain where v1 typed it by one), the hoisted parameter otherwise.
	 */
	const paramRead = (scope: RuleScopeCtx, name: string, typeText: string): string => {
		const clock = scope.query.clock.get(name)
		if (clock !== undefined) {
			const reading = `${G}.${clock.unit === "millis" ? "epochMillis" : "epochMicros"}(${G}.transactionTimestamp)`
			return clock.keyed ? `${G}.cast(${typeText}, ${reading})` : reading
		}
		hoist(scope, name, typeText)
		return `${scope.query.paramsName}${IDENTIFIER.test(name) ? `.${name}` : `[${tsString(name)}]`}`
	}

	/** Programs a clocked wrapper in this module serves, each with the parameters it binds to the clock. */
	const pendingClock = new Map<AstNode, ReadonlyMap<string, Clock>>()

	/** The clock a program's parameters are bound to: its wrapper's here, or every workload's that serves it. */
	const clockOf = (outer: AstNode): ReadonlyMap<string, Clock> => {
		const here = pendingClock.get(outer)
		if (here !== undefined) {
			return here
		}
		const bound = boundName(outer)
		const served = bound === undefined ? undefined : project.clockOf(file, bound)
		return served?.kind === "clocked" ? served.params : new Map()
	}

	/** A parameter declared once and read by rules: `const kind = g.param("kind", T)`. */
	interface ParamConst {
		/** A helper returning the parameter (`const snapshotParam = () => g.param("snapshot", T)`), read by its calls. */
		readonly helper: boolean
		readonly name: string
		readonly type: AstNode
		readonly declarator: AstNode
		typeText: string | undefined
		refs: number
		replaced: number
	}
	const paramConsts: Array<ParamConst & { readonly id: string; readonly within: AstNode }> = []
	/** A record of parameters declared once (`const putVersion = { digest: g.param("digest", T), ... }`), read by rules. */
	const paramRecords: Array<{
		readonly id: string
		readonly within: AstNode
		readonly declarator: AstNode
		readonly fields: ReadonlyArray<{
			readonly key: string
			readonly name: string
			readonly type: AstNode
		}>
		refs: number
		replaced: number
	}> = []
	const recordAt = (id: string, n: AstNode): (typeof paramRecords)[number] | undefined =>
		paramRecords.find(
			(r0) =>
				r0.id === id &&
				r0.within.start <= n.start &&
				n.end <= r0.within.end &&
				r0.declarator !== parents.get(n)
		)
	const typeTexts = new Map<AstNode, string>()
	const typeTextOf = (type: AstNode): string => {
		const had = typeTexts.get(type)
		if (had !== undefined) {
			return had
		}
		visit(type, undefined)
		const text = slice(type)
		typeTexts.set(type, text)
		return text
	}
	/** The innermost parameter constant a reference to `id` at `n` reads, its declaration's scope holding `n`. */
	const paramConstAt = (id: string, n: AstNode): ParamConst | undefined => {
		const pc = paramConsts
			.filter((c) => c.id === id && c.within.start <= n.start && n.end <= c.within.end)
			.toSorted((a, b) => b.within.start - a.within.start)[0]
		if (pc === undefined) {
			return undefined
		}
		for (let at = parents.get(n); at !== undefined && at !== pc.within; at = parents.get(at)) {
			if (declares(at, id, pc.declarator)) {
				return undefined
			}
		}
		return pc
	}
	/** The names a binding pattern binds. */
	const patternNames = (p: AstNode | undefined): ReadonlyArray<string> => {
		if (p === undefined) {
			return []
		}
		const name = identName(p)
		if (name !== undefined) {
			return [name]
		}
		if (p.type === "ObjectPattern") {
			return childList(p, "properties").flatMap((q) =>
				patternNames(q.type === "RestElement" ? child(q, "argument") : child(q, "value"))
			)
		}
		if (p.type === "ArrayPattern") {
			return childList(p, "elements").flatMap(patternNames)
		}
		return p.type === "AssignmentPattern"
			? patternNames(child(p, "left"))
			: p.type === "RestElement"
				? patternNames(child(p, "argument"))
				: []
	}
	/** Whether a scope declares `id` itself (a parameter, or a declaration among its statements), but for `except`. */
	const declares = (scope: AstNode, id: string, except: AstNode): boolean => {
		if (isFunction(scope)) {
			return childList(scope, "params").some((p) => patternNames(p).includes(id))
		}
		return childList(scope, "body").some(
			(stmt) =>
				stmt.type === "VariableDeclaration" &&
				childList(stmt, "declarations").some(
					(d) => d !== except && patternNames(child(d, "id")).includes(id)
				)
		)
	}
	/** The scope a declaration is visible in: the nearest enclosing function body, block or module. */
	const scopeOf = (n: AstNode): AstNode => {
		let at = parents.get(n)
		while (
			at !== undefined &&
			!["BlockStatement", "FunctionBody", "Program", "ArrowFunctionExpression"].includes(at.type)
		) {
			at = parents.get(at)
		}
		return at ?? program
	}

	/** Whether an identifier stands where it is read: not a property's name, a member's, nor a binding. */
	const isReference = (n: AstNode): boolean => {
		const p = parents.get(n)
		if (p === undefined) {
			return false
		}
		if (
			p.type === "MemberExpression" &&
			child(p, "property") === n &&
			Reflect.get(p, "computed") === false
		) {
			return false
		}
		if (
			p.type === "Property" &&
			child(p, "key") === n &&
			(Reflect.get(p, "shorthand") !== true || child(p, "value") !== n)
		) {
			return false
		}
		if (p.type === "Property" && parents.get(p)?.type === "ObjectPattern") {
			return false
		}
		return (
			!(p.type === "VariableDeclarator" && child(p, "id") === n) &&
			!p.type.startsWith("Import") &&
			!["ArrayPattern", "AssignmentPattern", "RestElement"].includes(p.type)
		)
	}

	/** A parameter constant's type, as Next spells it. */
	const paramTypeText = (pc: ParamConst): string => {
		if (pc.typeText === undefined) {
			visit(pc.type, undefined)
			pc.typeText = slice(pc.type)
		}
		return pc.typeText
	}

	interface Unit {
		readonly call: AstNode
		readonly name: string
		readonly heading: AstNode
		readonly fields: ReadonlyArray<readonly [string, string]>
		readonly sealed: boolean
		readonly borrows: string
		group: string | undefined
	}

	interface RelationDecl {
		readonly id: string
		readonly call: AstNode
		readonly statement: AstNode
		readonly keys: ReadonlyArray<string>
		readonly types: ReadonlyMap<string, string>
	}

	const units: Array<Unit> = []
	const relations = new Map<string, RelationDecl>()
	const mutableOf = new Map<string, Unit>()
	const lawNames = new Map<AstNode, string>()

	const fieldsOf = (heading: AstNode): ReadonlyArray<readonly [string, string]> | undefined =>
		objectFields(heading, (name) => constants.get(name))?.map(([k, v]) => [k, original(v)] as const)

	/** The statement a node stands in, in the block or module that holds it: where a declaration beside it goes. */
	const enclosingStatement = (n: AstNode): AstNode => {
		let at = n
		for (
			let p = parents.get(at);
			p !== undefined && p.type !== "Program" && p.type !== "BlockStatement";
			p = parents.get(at)
		) {
			at = p
		}
		return at
	}

	/** The top-level statement a node stands in. */
	const statementOf = (n: AstNode): AstNode => {
		let at = n
		for (let p = parents.get(at); p !== undefined && p.type !== "Program"; p = parents.get(at)) {
			at = p
		}
		return at
	}

	/** A declaration through a law wrapper: `g.law(entry, d)` is `d`. */
	const unwrapLaw = (n: AstNode | undefined): AstNode | undefined =>
		n?.type === "CallExpression" && gPath(child(n, "callee"))?.join(".") === "law"
			? childList(n, "arguments")[1]
			: n

	/** The module's top-level constants, by name: a relation's key may be one (`const KEY = ["a"] as const`). */
	const constants = new Map<string, AstNode>()
	for (const stmt of childList(program, "body")) {
		const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
		for (const d of declaration?.type === "VariableDeclaration"
			? childList(declaration, "declarations")
			: []) {
			const id = identName(child(d, "id"))
			let init = child(d, "init")
			while (
				init !== undefined &&
				(init.type === "TSAsExpression" || init.type === "TSSatisfiesExpression")
			) {
				init = child(init, "expression")
			}
			if (id !== undefined && init !== undefined) {
				constants.set(id, init)
			}
		}
	}

	/** A relation's key attributes: an array literal of their names (spreads of constants laid out), or a constant holding one. */
	const keyNames = (keys: AstNode | undefined): ReadonlyArray<string | undefined> => {
		const id = identName(keys)
		const list = bare(
			id === undefined || keys === undefined ? keys : (localConstant(keys, id) ?? constants.get(id))
		)
		if (list?.type === "ArrayExpression") {
			return childList(list, "elements").flatMap((e) =>
				e.type === "SpreadElement" ? keyNames(child(e, "argument")) : [stringValue(e)]
			)
		}
		return id === undefined || constants.has(id) ? [] : (project.listOf(file, id) ?? [])
	}

	/** The value a const of a function enclosing `at` binds `id` to, the nearest scope's. */
	const localConstant = (at: AstNode, id: string): AstNode | undefined => {
		for (let scope = parents.get(at); scope !== undefined; scope = parents.get(scope)) {
			for (const stmt of scope.type === "BlockStatement" ? childList(scope, "body") : []) {
				for (const d of stmt.type === "VariableDeclaration"
					? childList(stmt, "declarations")
					: []) {
					if (identName(child(d, "id")) === id) {
						return child(d, "init")
					}
				}
			}
		}
		return undefined
	}

	/** Whether a source is a session's claims: a v1 context, declared here or imported. */
	const isClaims = (n: AstNode | undefined): boolean => {
		const id = identName(n)
		if (id === undefined) {
			return false
		}
		const init = constants.get(id)
		const path =
			init?.type === "CallExpression" ? gPath(child(init, "callee"))?.join(".") : undefined
		return path?.startsWith("context.") === true || project.kindOf(file, id) === "claims"
	}

	/**
	 * The query a derived relation's body builds where the body calls a module's factory (`g.derived("N", f(ledger))`,
	 * `const f = (ledger) => g.query(ledger).rule(body)`): the factory's returned query, whose rule body the factory
	 * returns instead, so the derived relation is `g.derivedRelation("N", f(ledger))` (N-SURFACE, 14 Dec).
	 */
	const factoryOfDerived = (body: AstNode | undefined): AstNode | undefined => {
		const callee = body?.type === "CallExpression" ? identName(child(body, "callee")) : undefined
		const fn =
			callee === undefined || body === undefined
				? undefined
				: bare(localConstant(body, callee) ?? constants.get(callee))
		const inner = fn !== undefined && isFunction(fn) ? child(fn, "body") : undefined
		const returned =
			inner?.type === "BlockStatement"
				? childList(inner, "body")
						.filter((st) => st.type === "ReturnStatement")
						.map((st) => child(st, "argument"))
						.at(-1)
				: inner
		const links = returned === undefined ? undefined : queryChain(returned)
		return links?.length === 2 && links[1]?.method === "rule" ? returned : undefined
	}
	/** Each relation a v1 tree is over (`g.tree(R, parent, at, children)`), by its binding: its children attribute. */
	const treeCounts = new Map<string, string>()

	/** The factories' returned queries (factoryOfDerived), each rewritten to its rule body. */
	const ruleFactories = new Set<AstNode>()

	const plan = (): void => {
		const walk = (n: AstNode): void => {
			if (n.type === "CallExpression") {
				const key = gPath(child(n, "callee"))?.join(".")
				const args = childList(n, "arguments")
				if (key === "unit" || key === "unit.sealed") {
					const [name, heading, borrows] = args
					const fields = heading === undefined ? undefined : fieldsOf(heading)
					const n0 = stringValue(name)
					const b = stringValue(borrows)
					if (
						heading !== undefined &&
						fields !== undefined &&
						n0 !== undefined &&
						(b === "keyed" || b === "bulk")
					) {
						units.push({
							call: n,
							name: n0,
							heading,
							fields,
							sealed: key === "unit.sealed",
							borrows: b,
							group: undefined
						})
					}
				}
				const [treeOf, , , treeChildren] = args
				const treeOwner = key === "tree" && args.length === 4 ? identName(treeOf) : undefined
				const childrenAttr = stringValue(treeChildren)
				if (treeOwner !== undefined && childrenAttr !== undefined) {
					treeCounts.set(treeOwner, childrenAttr)
				}
				const factory = key === "derived" ? factoryOfDerived(args[1]) : undefined
				if (factory !== undefined) {
					ruleFactories.add(factory)
				}
				if (key === "law") {
					const [entry, decl] = args
					const nameProp =
						entry === undefined
							? undefined
							: childList(entry, "properties").find((p) => identName(child(p, "key")) === "name")
					const lawName = stringValue(nameProp === undefined ? undefined : child(nameProp, "value"))
					if (decl !== undefined && lawName !== undefined) {
						lawNames.set(decl, lawName)
					}
				}
			}
			if (n.type === "VariableDeclarator") {
				const id = identName(child(n, "id"))
				const init = child(n, "init")
				const call = unwrapLaw(init)
				const path =
					call?.type === "CallExpression" ? gPath(child(call, "callee"))?.join(".") : undefined
				const args = call === undefined ? [] : childList(call, "arguments")
				const recordInit = bare(init)
				const recordFields =
					recordInit?.type === "ObjectExpression"
						? childList(recordInit, "properties").map((p) => {
								const v = child(p, "value")
								const args0 =
									v?.type === "CallExpression" && gPath(child(v, "callee"))?.join(".") === "param"
										? childList(v, "arguments")
										: []
								const key = identName(child(p, "key")) ?? stringValue(child(p, "key"))
								const name = stringValue(args0[0])
								const type = args0[1]
								return p.type === "Property" &&
									key !== undefined &&
									name !== undefined &&
									type !== undefined &&
									args0.length === 2
									? { key, name, type }
									: undefined
							})
						: []
				if (
					id !== undefined &&
					recordFields.length > 0 &&
					recordFields.every((r0) => r0 !== undefined)
				) {
					paramRecords.push({
						id,
						within: scopeOf(n),
						declarator: n,
						fields: recordFields,
						refs: 0,
						replaced: 0
					})
				}
				const helperBody =
					init !== undefined && isFunction(init) && childList(init, "params").length === 0
						? bare(child(init, "body"))
						: undefined
				const helperArgs =
					helperBody?.type === "CallExpression" &&
					gPath(child(helperBody, "callee"))?.join(".") === "param"
						? childList(helperBody, "arguments")
						: []
				const helperName = stringValue(helperArgs[0])
				const helperType = helperArgs[1]
				if (
					id !== undefined &&
					helperName !== undefined &&
					helperType !== undefined &&
					helperArgs.length === 2
				) {
					paramConsts.push({
						helper: true,
						id,
						within: scopeOf(n),
						name: helperName,
						type: helperType,
						declarator: n,
						typeText: undefined,
						refs: 0,
						replaced: 0
					})
				}
				if (id !== undefined && call !== undefined && path === "param" && args.length === 2) {
					const name = stringValue(args[0])
					const type = args[1]
					if (name !== undefined && type !== undefined && init === call) {
						paramConsts.push({
							helper: false,
							id,
							within: scopeOf(n),
							name,
							type,
							declarator: n,
							typeText: undefined,
							refs: 0,
							replaced: 0
						})
					}
				}
				if (
					id !== undefined &&
					call !== undefined &&
					(path === "relation" || path === "relation.generated") &&
					args.length >= 3
				) {
					const [, heading, keys] = args
					const fields = heading === undefined ? undefined : fieldsOf(heading)
					const k = keyNames(keys)
					if (fields !== undefined && k.length > 0 && k.every((a) => a !== undefined)) {
						relations.set(id, {
							id,
							call,
							statement: statementOf(n),
							keys: k,
							types: new Map(fields)
						})
					}
				}
			}
			childrenOf(n).forEach(walk)
		}
		walk(program)
		const refs = (n: AstNode): void => {
			const name = identName(n)
			const pc = name === undefined ? undefined : paramConstAt(name, n)
			if (pc !== undefined && isReference(n)) {
				pc.refs += 1
			}
			const record = name === undefined ? undefined : recordAt(name, n)
			if (record !== undefined && isReference(n)) {
				record.refs += 1
			}
			childrenOf(n).forEach(refs)
		}
		refs(program)
		const taken = namesIn(program)
		const walkMutables = (n: AstNode): void => {
			if (n.type === "CallExpression" && gPath(child(n, "callee"))?.join(".") === "mutable") {
				const target = identName(childList(n, "arguments")[0])
				const r =
					target === undefined || project.isGrouped(file, target)
						? undefined
						: relations.get(target)
				const matching =
					r === undefined
						? []
						: units.filter(
								(u) =>
									u.fields.length <= r.keys.length &&
									u.fields.every(([f, t], i) => r.keys[i] === f && r.types.get(f) === t)
							)
				const [u, ...more] = matching
				if (target !== undefined && u !== undefined && more.length === 0) {
					if (u.group === undefined) {
						let g0 = `${u.name.replaceAll(NON_IDENTIFIER, "_")}LockGroup`
						while (taken.has(g0)) {
							g0 = `${g0}_`
						}
						u.group = g0
					}
					mutableOf.set(target, u)
				}
			}
			childrenOf(n).forEach(walkMutables)
		}
		walkMutables(program)
		const attachUses = new Map<string, number>()
		const countAttach = (n: AstNode): void => {
			const callee = n.type === "CallExpression" ? child(n, "callee") : undefined
			const target =
				memberName(callee) === "attach"
					? attachedFactory(childList(n, "arguments")[1])?.name
					: undefined
			if (target !== undefined) {
				attachUses.set(target, (attachUses.get(target) ?? 0) + 1)
			}
			childrenOf(n).forEach(countAttach)
		}
		countAttach(program)
		for (const [name, uses] of attachUses) {
			const fn = bare(constants.get(name))
			const params = fn === undefined ? [] : childList(fn, "params")
			const param = identName(params[0])
			const chain = fn === undefined || !isFunction(fn) ? undefined : bare(child(fn, "body"))
			const head = chain === undefined ? undefined : queryChain(chain)?.[0]
			let refs = 0
			const count = (n: AstNode): void => {
				if (identName(n) === name && isReference(n)) {
					refs += 1
				}
				childrenOf(n).forEach(count)
			}
			count(program)
			const extras = params.slice(1).map(identName)
			if (
				fn !== undefined &&
				param !== undefined &&
				extras.every((e) => e !== undefined) &&
				chain !== undefined &&
				head !== undefined &&
				refs === uses
			) {
				childFactories.set(name, {
					fn,
					param,
					extras,
					chain
				})
			}
		}
	}

	/** A unit's lock group: its name, key, first insert (a sealed unit's is one transaction's), locking, kept. */
	const lockGroupText = (u: Unit): string => {
		visit(u.heading, undefined)
		return `${G}.lockGroup(${tsString(u.name)}, ${slice(u.heading)}, ${G}.${u.sealed ? "writeOnce" : "anyFirstInsert"}, ${G}.${u.borrows}, ${G}.kept)`
	}

	/** Declares each lock group a mutable relation is under before the first relation under it. */
	const declareGroups = (): void => {
		for (const u of units) {
			const group = u.group
			if (group === undefined) {
				continue
			}
			const first = [...mutableOf]
				.filter(([, v]) => v === u)
				.flatMap(([id]) => {
					const r = relations.get(id)
					return r === undefined ? [] : [r.statement]
				})
				.toSorted((a, b) => a.start - b.start)[0]
			if (first !== undefined) {
				ms.appendLeft(first.start, `const ${group} = ${lockGroupText(u)}\n\n`)
			}
		}
	}

	/** Imports (or re-exports) names of another module, once each, after this module's last import. */
	const imported = new Set<string>()
	const importFrom = (
		module: string,
		names: ReadonlyArray<string>,
		how: "import" | "export"
	): void => {
		const fresh = names.filter((n) => !imported.has(`${how}:${n}`))
		if (fresh.length === 0) {
			return
		}
		fresh.forEach((n) => imported.add(`${how}:${n}`))
		const last = childList(program, "body")
			.filter((d) => d.type === "ImportDeclaration")
			.at(-1)
		const path = relative(dirname(file), module)
		const specifier =
			specifierOf(addedExports, file, module) ?? (path.startsWith(".") ? path : `./${path}`)
		const line = `${how} { ${fresh.join(", ")} } from ${tsString(specifier)}`
		ms.appendLeft(last?.end ?? 0, last === undefined ? `${line}\n` : `\n${line}`)
	}
	/** Imports a lock group module's group. */
	const importGroup = (group: GroupRef): void => {
		importFrom(group.module, [group.name], "import")
	}

	/** Removes an element of an array literal with the separator after it (the last leaves a trailing comma). */
	const removeElement = (n: AstNode): boolean => {
		const p = parents.get(n)
		if (p?.type !== "ArrayExpression") {
			return false
		}
		const elements = childList(p, "elements")
		const i = elements.indexOf(n)
		const next = elements[i + 1]
		ms.remove(n.start, next === undefined ? n.end : next.start)
		return true
	}

	interface CsLink {
		readonly method: string
		readonly call: AstNode
	}

	/** The links of a change set chain, `g.ChangeSet.empty(L)` first, or undefined. */
	const changeSetChain = (outer: AstNode): ReadonlyArray<CsLink> | undefined => {
		const links: Array<CsLink> = []
		let at: AstNode | undefined = outer
		while (at?.type === "CallExpression") {
			const callee = child(at, "callee")
			const path = gPath(callee)
			if (path !== undefined) {
				if (path.join(".") === "ChangeSet.empty") {
					links.unshift({ method: "empty", call: at })
					return links
				}
				return undefined
			}
			const method = memberName(callee)
			if (method === undefined || callee === undefined) {
				return undefined
			}
			links.unshift({ method, call: at })
			at = child(callee, "object")
		}
		return undefined
	}

	const CHANGE_OPS: ReadonlySet<string> = new Set(["insert", "put", "update", "delete"])

	/** A change's tuples as Next takes them: the caller's (`[]`), or one rule's; undefined where neither. */
	const tuplesForm = (n: AstNode | undefined): "caller" | "read" | AstNode | undefined => {
		if (n?.type === "ArrayExpression" && childList(n, "elements").length === 0) {
			return "caller"
		}
		const read = identName(n)
		if (
			read !== undefined &&
			n?.type === "Identifier" &&
			baseReads.get(read)?.head.length !== undefined &&
			(baseReads.get(read)?.head.length ?? 0) > 0
		) {
			return "read"
		}
		const chain = n === undefined ? undefined : queryChain(n)
		const [q, rule, ...rest] = chain ?? []
		const fn = rule === undefined ? undefined : childList(rule.call, "arguments")[0]
		return q !== undefined &&
			rule?.method === "rule" &&
			rest.length === 0 &&
			unsupportedLink(chain ?? []) === undefined &&
			fn !== undefined
			? fn
			: undefined
	}

	/** Why a change set has no mechanical translation, or undefined where it has one. */
	/**
	 * The relations an `insertAll` of the caller's rows names, in order: a record of relations to `[]`
	 * (`{ UserGrade: [] }`), or one mapped to `[]` (`Rec.map(CATALOG, () => [])`, a module record of relations).
	 */
	/** Whether a name is bound at the module's top level, declared or imported. */
	const inScope = (name: string): boolean =>
		constants.has(name) ||
		childList(program, "body").some(
			(d) =>
				d.type === "ImportDeclaration" &&
				childList(d, "specifiers").some((sp) => identName(child(sp, "local")) === name)
		)

	const insertAllRelations = (arg: AstNode | undefined): ReadonlyArray<string> | undefined => {
		if (arg?.type === "ObjectExpression") {
			const out = childList(arg, "properties").map((p) => {
				const key = identName(child(p, "key")) ?? stringValue(child(p, "key"))
				const v = child(p, "value")
				return p.type === "Property" &&
					v?.type === "ArrayExpression" &&
					childList(v, "elements").length === 0 &&
					key !== undefined &&
					inScope(key)
					? key
					: undefined
			})
			return out.length > 0 && out.every((k) => k !== undefined) ? out : undefined
		}
		const [record, fn] =
			arg?.type === "CallExpression" && memberName(child(arg, "callee")) === "map"
				? childList(arg, "arguments")
				: []
		const mapped = fn === undefined ? undefined : bare(child(fn, "body"))
		const relations = bare(constants.get(identName(record) ?? ""))
		if (
			relations?.type !== "ObjectExpression" ||
			mapped?.type !== "ArrayExpression" ||
			childList(mapped, "elements").length > 0
		) {
			return undefined
		}
		const out = childList(relations, "properties").map((p) =>
			p.type === "Property" ? identName(child(p, "value")) : undefined
		)
		return out.length > 0 && out.every((k) => k !== undefined) ? out : undefined
	}

	const changeSetRefusal = (links: ReadonlyArray<CsLink>): string | undefined => {
		for (const l of links.slice(1)) {
			const args = childList(l.call, "arguments")
			if (l.method === "insertAll") {
				if (args.length !== 1 || insertAllRelations(args[0]) === undefined) {
					return "changeSet.insertAll"
				}
				continue
			}
			if (CHANGE_OPS.has(l.method)) {
				if (args.length !== 2 || tuplesForm(args[1]) === undefined) {
					return `changeSet.${l.method}.tuples`
				}
				continue
			}
			if (l.method === "read") {
				const [name, fn] = args
				const body = fn === undefined ? undefined : returned(fn)
				const param = fn === undefined ? undefined : identName(childList(fn, "params")[0])
				const inner = body === undefined ? undefined : queryChain(body)
				const declared = identName(body)
				if (
					declared !== undefined &&
					(baseReads.get(declared)?.head.length ?? 0) > 0 &&
					isFunction(fn) &&
					stringValue(name) !== undefined
				) {
					continue
				}
				if (
					stringValue(name) === undefined ||
					!isFunction(fn) ||
					inner === undefined ||
					unsupportedLink(inner) !== undefined ||
					(param !== undefined && body !== undefined && namesIn(body).has(param))
				) {
					return "changeSet.read"
				}
				continue
			}
			return `changeSet.${l.method}`
		}
		return undefined
	}

	/** The layer each change set rewritten to a transition writes, as written (its call no longer slices apart). */
	const transitionLayers = new Map<AstNode, string>()
	/** The change sets left a gap: a composition of one is a gap too, its operand's layer no longer written. */
	const gappedChangeSets = new Set<AstNode>()

	/** v1's change set compositions, each Next's composition of transitions. */
	const COMPOSITIONS: ReadonlyMap<string, string> = new Map([
		["ChangeSet.union", "parallel"],
		["ChangeSet.sequence", "sequential"]
	])

	/** The calls composing change sets (`g.ChangeSet.union(a, b)`, `g.ChangeSet.sequence(a, b)`) this module makes. */
	const compositions: ReadonlyArray<AstNode> = (() => {
		const out: Array<AstNode> = []
		const walk = (x: AstNode): void => {
			if (
				x.type === "CallExpression" &&
				COMPOSITIONS.has(gPath(child(x, "callee"))?.join(".") ?? "")
			) {
				out.push(x)
			}
			childrenOf(x).forEach(walk)
		}
		walk(program)
		return out
	})()

	/**
	 * What a composition composes, so each is a transition and no program: an operand written in place, and the name of
	 * an operand read by name (`filedText`) or made by a function (`stamped("opened")`).
	 */
	const composedOperands: ReadonlySet<AstNode> = new Set(
		compositions.flatMap((c) => childList(c, "arguments").map((a) => bare(a) ?? a))
	)
	const composedNames: ReadonlySet<string> = new Set(
		[...composedOperands].flatMap((a) => {
			const name = a.type === "CallExpression" ? identName(child(a, "callee")) : identName(a)
			return name === undefined ? [] : [name]
		})
	)

	/** The name of the function a node is returned from, bound at a const (`const stamped = (k) => ...`). */
	const enclosingFunctionName = (n: AstNode): string | undefined => {
		let at = parents.get(n)
		while (at !== undefined && !isFunction(at)) {
			at = parents.get(at)
		}
		const declarator = at === undefined ? undefined : parents.get(at)
		return declarator?.type === "VariableDeclarator"
			? identName(child(declarator, "id"))
			: undefined
	}

	/** Whether a change set is a composition's operand: a transition, never a program of its own. */
	const isComposed = (n: AstNode): boolean =>
		composedOperands.has(n) ||
		composedNames.has(boundName(n) ?? "") ||
		(boundName(n) === undefined && composedNames.has(enclosingFunctionName(n) ?? ""))

	/**
	 * The layer a change set or a composition of them writes, as this module now writes it: a chain's
	 * `g.ChangeSet.empty(L)`, through the consts and functions that name one and a composition's first operand.
	 */
	const composedLayer = (
		n: AstNode | undefined,
		seen: ReadonlySet<AstNode>
	): string | undefined => {
		const at = bare(n)
		if (at === undefined || seen.has(at)) {
			return undefined
		}
		const next = new Set([...seen, at])
		const written = transitionLayers.get(at)
		if (written !== undefined || gappedChangeSets.has(at)) {
			return written
		}
		const chain = changeSetChain(at)
		const head = chain?.[0]
		const layer = head === undefined ? undefined : childList(head.call, "arguments")[0]
		if (layer !== undefined) {
			return slice(layer)
		}
		const id = identName(at)
		if (at.type === "Identifier" && id !== undefined) {
			return composedLayer(localConstant(at, id) ?? constants.get(id), next)
		}
		if (at.type !== "CallExpression") {
			return undefined
		}
		if (COMPOSITIONS.has(gPath(child(at, "callee"))?.join(".") ?? "")) {
			return childList(at, "arguments").reduce<string | undefined>(
				(found, a) => found ?? composedLayer(a, next),
				undefined
			)
		}
		const callee = child(at, "callee")
		if (callee?.type === "MemberExpression") {
			return composedLayer(child(callee, "object"), next)
		}
		const fnName = identName(callee)
		const fn =
			fnName === undefined ? undefined : bare(localConstant(at, fnName) ?? constants.get(fnName))
		const body = isFunction(fn) ? returned(fn) : undefined
		return composedLayer(body, next)
	}

	const rewriteChangeSet = (outer: AstNode, links: ReadonlyArray<CsLink>): void => {
		const refusal = changeSetRefusal(links)
		const composed = isComposed(outer)
		const fromFactory = composed ? undefined : factoryNames.get(outer)
		const name = composed ? "" : (fromFactory ?? servedOrBound(outer))
		const head = links[0]
		const layer = head === undefined ? undefined : childList(head.call, "arguments")[0]
		if (refusal !== undefined || name === undefined || head === undefined || layer === undefined) {
			gappedChangeSets.add(outer)
			gap(outer, refusal ?? "changeSet.name")
			return
		}
		const taken = namesIn(outer)
		const paramsName = PARAMS_CANDIDATES.find((c) => !taken.has(c)) ?? "$$params"
		const u = ["u", "update", "$u"].find((c) => !taken.has(c)) ?? "$update"
		const ctx: QueryCtx = {
			params: new Map(),
			paramsName,
			usesParams: new Set(),
			clock: clockOf(outer),
			head: [],
			headTypes: new Map(),
			outer: childOuter.get(outer) ?? "",
			outerFields: new Set(),
			extras: new Set(childExtras.get(outer) ?? []),
			extraTypes: new Map(),
			conflict: false
		}
		/**
		 * The reads the transition reads at its own parameters of the same names, each by the name its body reads its
		 * rows by: Next's `.over`, the one way to read a query at its reader's parameters.
		 */
		const served: Array<{
			readonly read: string
			readonly alias: string
			readonly keys: ReadonlyArray<string>
		}> = []
		const servedAlias = (read: string, keys: ReadonlyArray<string>): string => {
			const had = served.find((x) => x.read === read)
			if (had !== undefined) {
				return had.alias
			}
			const alias = [`${read}Rows`, `${read}Served`].find((c) => !taken.has(c)) ?? `${read}Rows`
			served.push({ read, alias, keys })
			return alias
		}
		visit(layer, undefined)
		transitionLayers.set(outer, slice(layer))
		ms.overwrite(
			head.call.start,
			head.call.end,
			composed
				? `${G}.transition(${slice(layer)})`
				: `${G}.updateProgram(${fromFactory ?? tsString(name)}, ${slice(layer)}, ${G}.call, ${G}.transition(${slice(layer)})`
		)
		let prev = head.call
		links.slice(1).forEach((l, i) => {
			const args = childList(l.call, "arguments")
			const [first, second] = args
			const lead = i === 0 ? "" : ", "
			const all = l.method === "insertAll" ? insertAllRelations(first) : undefined
			if (all !== undefined) {
				const inserts = all.map((rel) => {
					const param = rel.replace(FIRST_CHARACTER, (c) => c.toLowerCase())
					ctx.params.set(param, `${G}.tuplesOf(${rel})`)
					return `${u}.insert(${rel}, ${paramsName}.${param})`
				})
				ms.overwrite(prev.end, l.call.end, `${lead}${inserts.join(", ")}`)
				prev = l.call
				return
			}
			if (first === undefined || second === undefined) {
				return
			}
			if (l.method === "read") {
				const body = returned(second)
				const inner = body === undefined ? undefined : queryChain(body)
				const declared = identName(body)
				const info = declared === undefined ? undefined : baseReads.get(declared)
				if (body !== undefined && declared !== undefined && info !== undefined) {
					const binds = [...info.params.keys()].map((k) => {
						const t = info.params.get(k) ?? ""
						const had = ctx.params.get(k)
						if (had !== undefined && had !== t) {
							ctx.conflict = true
						}
						ctx.params.set(k, t)
						return `${keyText(k)}: ${paramsName}${IDENTIFIER.test(k) ? `.${k}` : `[${tsString(k)}]`}`
					})
					const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
					const source =
						binds.length === 0
							? `${declared}.bind({  })`
							: servedAlias(declared, [...info.params.keys()])
					ms.overwrite(prev.end, first.start, `${lead}${u}.readBack(`)
					ms.overwrite(
						second.start,
						second.end,
						`(q) => q.rule((r) => { const source = ${source}; const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
					)
					prev = l.call
					return
				}
				if (body === undefined || inner === undefined) {
					return
				}
				const q = ["q", "read", "$q"].find((c) => !namesIn(second).has(c)) ?? "$read"
				ms.overwrite(prev.end, first.start, `${lead}${u}.readBack(`)
				ms.overwrite(second.start, body.start, `(${q}) => `)
				if (body.end < second.end) {
					ms.overwrite(body.end, second.end, "")
				}
				rewriteChain(inner, ctx, q)
			} else {
				ms.overwrite(prev.end, first.start, `${lead}${u}.${l.method}(`)
				visit(first, undefined)
				const form = tuplesForm(second)
				if (form === "caller") {
					const param = (identName(first) ?? memberName(first) ?? "rows").replace(
						FIRST_CHARACTER,
						(c) => c.toLowerCase()
					)
					const typeText = `${G}.tuplesOf(${slice(first)})`
					const had = ctx.params.get(param)
					if (had !== undefined && had !== typeText) {
						ctx.conflict = true
					}
					ctx.params.set(param, typeText)
					ms.overwrite(
						second.start,
						second.end,
						`${paramsName}${IDENTIFIER.test(param) ? `.${param}` : `[${tsString(param)}]`}`
					)
				} else if (form === "read") {
					const read = identName(second) ?? ""
					const info = baseReads.get(read)
					const binds = [...(info?.params.keys() ?? [])].map((k) => {
						const t = info?.params.get(k) ?? ""
						const had = ctx.params.get(k)
						if (had !== undefined && had !== t) {
							ctx.conflict = true
						}
						ctx.params.set(k, t)
						return `${keyText(k)}: ${paramsName}${IDENTIFIER.test(k) ? `.${k}` : `[${tsString(k)}]`}`
					})
					const heading = (info?.head ?? []).map((h) => `${keyText(h)}: row.${h}`).join(", ")
					const source =
						binds.length === 0
							? `${read}.bind({  })`
							: servedAlias(read, [...(info?.params.keys() ?? [])])
					ms.overwrite(
						second.start,
						second.end,
						`(r) => { const source = ${source}; const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) }`
					)
				} else if (form !== undefined) {
					rewriteRule(form, ctx)
					ms.overwrite(second.start, form.start, "")
					ms.overwrite(form.end, second.end, "")
				}
			}
			prev = l.call
		})
		if (ctx.conflict) {
			gaps.push({ construct: "g.param", awaits: awaitsOf("g.param"), line: lineOf(outer.start) })
		}
		if (ctx.params.size > 0) {
			const entries = [...ctx.params].map(([k, t]) => `${keyText(k)}: ${t}`).join(", ")
			ms.appendLeft(
				head.call.end,
				served.length === 0
					? `.params({ ${entries} })`
					: `.over([${served.map((x) => x.read).join(", ")}], { ${[...ctx.params]
							.filter(([k]) => !served.some((x) => x.keys.includes(k)))
							.map(([k, t]) => `${keyText(k)}: ${t}`)
							.join(", ")} })`
			)
		}
		ms.appendLeft(
			head.call.end,
			`.changes((${u}${ctx.params.size > 0 ? `, ${paramsName}` : ""}${served.length === 0 ? "" : `, [${served.map((x) => x.alias).join(", ")}]`}) => [`
		)
		ms.appendLeft(prev.end, composed ? "])" : "]), [], [], () => [])")
	}

	/** Replaces a wrapper call by a gap whose argument is its first argument rewritten, the rest kept as a comment. */
	const gapWrapper = (call: AstNode, construct: string, scope: RuleScopeCtx | undefined): void => {
		const [first, ...rest] = childList(call, "arguments")
		if (first === undefined) {
			gap(call, construct)
			return
		}
		const awaits = awaitsOf(construct)
		gaps.push({ construct, awaits, line: lineOf(call.start) })
		visit(first, scope)
		ms.overwrite(call.start, first.start, `${gapName(construct, awaits)}(`)
		const last = rest.at(-1)
		ms.overwrite(
			first.end,
			call.end,
			last === undefined
				? ")"
				: `, /* v1: ${source
						.slice(first.end, last.end)
						.replace(LEADING_COMMA, "")
						.replaceAll("*/", "*\\/")} */)`
		)
	}

	/** A side's terms as a callback over its row: `"a"` is `x.a`, `g.pred("b")` is `g.pred(x.b)`. */
	/** A side's terms with each spread of a module constant (`...KEY`, `const KEY = ["a"] as const`) laid out. */
	const expandTerms = (terms: ReadonlyArray<AstNode>): ReadonlyArray<AstNode> =>
		terms.flatMap((t) => {
			if (t.type !== "SpreadElement") {
				return [t]
			}
			const id = identName(child(t, "argument"))
			const list = bare(id === undefined ? undefined : (localConstant(t, id) ?? constants.get(id)))
			return list?.type === "ArrayExpression" ? expandTerms(childList(list, "elements")) : [t]
		})

	const sideTerms = (written: ReadonlyArray<AstNode>, row: string): string | undefined => {
		const out: Array<string> = []
		for (const t of expandTerms(written)) {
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
	const sideOf = (stated: AstNode | undefined): Side | undefined => {
		const id = identName(stated)
		const side =
			id === undefined || stated === undefined
				? stated
				: bare(localConstant(stated, id) ?? constants.get(id))
		if (side?.type !== "CallExpression") {
			return undefined
		}
		const [of, ...written] = childList(side, "arguments")
		const terms = expandTerms(written)
		if (of === undefined) {
			return undefined
		}
		const selected =
			of.type === "CallExpression" && gPath(child(of, "callee"))?.join(".") === "select"
		const table = selected ? original(childList(of, "arguments")[0] ?? of) : original(of)
		const relation = selected ? `${table}_where` : table
		const attributes = terms.map((t) => {
			const shifted =
				t.type === "CallExpression" ? stringValue(childList(t, "arguments")[0]) : undefined
			return wordOf(stringValue(t) ?? (shifted === undefined ? original(t) : `pred_${shifted}`))
		})
		return { relation: wordOf(relation), attributes: attributes.join("_"), table: wordOf(table) }
	}

	/**
	 * A law's name whose every physical name PostgreSQL holds whole (law-names.ts), used once in the installation
	 * (`usedNames`, the run's law names so far, a repeat numbered); undefined where none fits.
	 */
	const fittedName = (candidates: Candidates): string | undefined => fitted(candidates, usedNames)

	const inclusionName = (
		from: AstNode | undefined,
		to: AstNode | undefined
	): string | undefined => {
		const f = sideOf(from)
		const t = sideOf(to)
		return f === undefined || t === undefined ? undefined : fittedName(inclusionNames(f, t))
	}

	/** A name an author gave a law, used once in the installation (its repeat numbered), where it fits. */
	const authorName = (name: string): string | undefined => fittedName(declaredNames(name))

	const keyName = (stated: AstNode | undefined): string | undefined => {
		const side = sideOf(stated)
		return side === undefined ? undefined : fittedName(lawKeyNames(side))
	}

	/** The program a factory returns: its expression body, or its body's last return. */
	const factoryProgram = (fn: AstNode): AstNode | undefined => {
		const body = child(fn, "body")
		const last = body?.type === "BlockStatement" ? childList(body, "body").at(-1) : undefined
		return body?.type === "BlockStatement"
			? last?.type === "ReturnStatement"
				? child(last, "argument")
				: undefined
			: body
	}

	/** Each read this module declares, by its binding: its layer, its parameters and its heading, for its variants. */
	const baseReads = new Map<
		string,
		{
			readonly layer: string
			readonly params: ReadonlyMap<string, string>
			readonly head: ReadonlyArray<string>
			readonly headTypes: ReadonlyMap<string, () => string | undefined>
		}
	>()
	/** Programs already rewritten whole, which a visit passes by. */
	const handled = new Set<AstNode>()
	/** An order term of a variant: an attribute and a direction, each a literal or a term of the factory's. */
	const variantTerm = (n: AstNode): string => {
		const [a, d] = childList(n, "elements")
		const attribute = stringValue(a)
		const direction = stringValue(d)
		const at =
			attribute === undefined ? `h[${a === undefined ? "" : original(a)}]` : `h.${attribute}`
		const dir =
			direction === "asc" || direction === "desc"
				? `${G}.${direction}`
				: `(${d === undefined ? "" : original(d)} === "asc" ? ${G}.asc : ${G}.desc)`
		return `${dir}(${at})`
	}
	/**
	 * A variant of a read (`base.orderBy(...)`) as a read of its own (the lead's ruling): one rule reading the base as
	 * an atom, its parameters bound to the variant's own, the base's heading projected, then the order or the page.
	 */
	const variantText = (
		terms: string,
		base: string,
		info: {
			readonly layer: string
			readonly params: ReadonlyMap<string, string>
			readonly head: ReadonlyArray<string>
		},
		name: string,
		form: string
	): string => {
		const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
		return [
			`${G}.query(${name}, ${info.layer})`,
			info.params.size === 0
				? `.rule((r) => {const source = ${base}.bind({  }); `
				: `.over([${base}], {}).rule((r, _p, [source]) => { `,
			`const { row } = r.vars({ row: source }); `,
			`return r.atom(source, { ${heading} }).project({ ${heading} }) })`,
			form === "" ? `.orderBy(${terms})` : `.page(${terms}, ${form})`
		].join("")
	}

	/** A variant's order as a callback over its heading. */
	const orderOf = (call: AstNode): string =>
		`(h) => [${childList(call, "arguments").map(variantTerm).join(", ")}]`

	/**
	 * A call of a factory ordering the read it is given (`rangeListingOf(createdInDrivenOf, "createdAt", "asc")`),
	 * specialized by the read the call gives: that read's variant, its order the factory's under the call's other
	 * arguments, bound to the factory's other parameters as declared.
	 */
	const specializedOrder = (
		call: AstNode
	): { readonly base: string; readonly terms: string } | undefined => {
		const factory = identName(child(call, "callee"))
		const fn = factory === undefined ? undefined : bare(constants.get(factory))
		const ordered = fn === undefined || !isFunction(fn) ? undefined : bare(factoryProgram(fn))
		const callee = ordered?.type === "CallExpression" ? child(ordered, "callee") : undefined
		const params = fn === undefined ? [] : childList(fn, "params")
		const at = params.findIndex((p) => identName(p) === identName(child(callee ?? call, "object")))
		const base = identName(childList(call, "arguments")[at])
		if (
			ordered === undefined ||
			memberName(callee) !== "orderBy" ||
			at < 0 ||
			base === undefined ||
			!baseReads.has(base)
		) {
			return undefined
		}
		const others = params.filter((_, i) => i !== at)
		const args = childList(call, "arguments").filter((_, i) => i !== at)
		return {
			base,
			terms: `((${others.map(original).join(", ")}) => ${orderOf(ordered)})(${args.map(original).join(", ")})`
		}
	}

	/** The calls of each order factory specialized here, by the factory's name. */
	const specialized = new Map<string, number>()

	/** A program factory every call of which names its program: it takes the name first, and, paged, the form. */
	const rewriteFactory = (fn: AstNode, factory: Factory): void => {
		const paged = factory.paged
		const taken = namesIn(fn)
		const nameParam = ["queryName", "programName", "$name"].find((c) => !taken.has(c)) ?? "$name"
		const formParam = ["pageForm", "$form"].find((c) => !taken.has(c)) ?? "$form"
		const lead = `${nameParam}: string${paged ? `, ${formParam}: ${G}.PageForm` : ""}`
		if (factory.kind === "pagedRead") {
			const read = bare(fn)
			if (read !== undefined) {
				factoryNames.set(read, nameParam)
				factoryForms.set(read, formParam)
			}
			ms.appendLeft(fn.start, `(${lead}) => `)
			return
		}
		const program0 = bare(factoryProgram(fn))
		if (program0 === undefined) {
			return
		}
		if (factory.kind === "variant") {
			const info = baseReads.get(factory.base)
			if (info === undefined) {
				gap(program0, "query.variant")
			} else {
				ms.overwrite(
					program0.start,
					program0.end,
					variantText(orderOf(program0), factory.base, info, nameParam, paged ? formParam : "")
				)
				handled.add(program0)
			}
		} else {
			factoryNames.set(program0, nameParam)
			if (paged) {
				factoryForms.set(program0, formParam)
			}
		}
		const first = childList(fn, "params")[0]
		if (first === undefined) {
			ms.appendLeft(source.indexOf("(", fn.start) + 1, lead)
		} else if (
			source[fn.start] === "(" ||
			fn.type === "FunctionExpression" ||
			source.startsWith("async", fn.start)
		) {
			ms.appendLeft(first.start, `${lead}, `)
		} else {
			ms.overwrite(first.start, first.end, `(${lead}, ${original(first)})`)
		}
	}

	/** A call of a program factory: its program's name first. */
	const rewriteFactoryCall = (
		call: AstNode,
		site: FactorySite,
		scope: RuleScopeCtx | undefined
	): void => {
		const args = childList(call, "arguments")
		args.forEach((a) => visit(a, scope))
		ms.appendLeft(
			source.indexOf("(", child(call, "callee")?.end ?? call.start) + 1,
			`${tsString(site.name)}${args.length > 0 ? ", " : ""}`
		)
	}

	/**
	 * A workload entry serving a factory's paged program: one entry per page form its callers read it in (the lead's
	 * ruling), each the factory's program under its own name, the key alone where one form serves.
	 */
	const pagedEntry = (p: AstNode, scope: RuleScopeCtx | undefined): boolean => {
		let value = child(p, "value")
		let wasPaged = false
		while (
			value?.type === "CallExpression" &&
			["answered", "paged"].includes(gPath(child(value, "callee"))?.join(".") ?? "")
		) {
			wasPaged ||= gPath(child(value, "callee"))?.join(".") === "paged"
			value = childList(value, "arguments")[0]
		}
		const inlineCallee = value?.type === "CallExpression" ? child(value, "callee") : undefined
		const inlineBase =
			memberName(inlineCallee) === "orderBy"
				? identName(child(inlineCallee ?? p, "object"))
				: undefined
		const inlineInfo = inlineBase === undefined ? undefined : baseReads.get(inlineBase)
		const k0 = child(p, "key")
		const key0 = identName(k0) ?? stringValue(k0)
		const inlineForms = key0 === undefined || !wasPaged ? undefined : project.pageForms(key0)
		if (
			value !== undefined &&
			inlineBase !== undefined &&
			inlineInfo !== undefined &&
			key0 !== undefined &&
			inlineForms !== undefined
		) {
			const entries = inlineForms.map((form) => {
				const key =
					inlineForms.length === 1
						? key0
						: `${key0}${form.slice(0, 1).toUpperCase()}${form.slice(1)}`
				return `${keyText(key)}: ${variantText(orderOf(value), inlineBase, inlineInfo, tsString(key), `${G}.${form}`)}`
			})
			ms.overwrite(p.start, p.end, entries.join(", "))
			return true
		}
		const special =
			value?.type === "CallExpression" && wasPaged ? specializedOrder(value) : undefined
		const specialInfo = special === undefined ? undefined : baseReads.get(special.base)
		if (
			special !== undefined &&
			specialInfo !== undefined &&
			key0 !== undefined &&
			inlineForms !== undefined
		) {
			const factory = identName(child(value ?? p, "callee")) ?? ""
			specialized.set(factory, (specialized.get(factory) ?? 0) + 1)
			const entries = inlineForms.map((form) => {
				const key =
					inlineForms.length === 1
						? key0
						: `${key0}${form.slice(0, 1).toUpperCase()}${form.slice(1)}`
				return `${keyText(key)}: ${variantText(special.terms, special.base, specialInfo, tsString(key), `${G}.${form}`)}`
			})
			ms.overwrite(p.start, p.end, entries.join(", "))
			return true
		}
		const callee =
			value?.type === "CallExpression"
				? child(value, "callee")
				: value?.type === "Identifier"
					? value
					: undefined
		const site = value === undefined ? undefined : project.factorySite(file, value.start)
		if (value === undefined || callee === undefined || site === undefined || !site.paged) {
			return false
		}
		const args = value.type === "CallExpression" ? childList(value, "arguments") : []
		args.forEach((a) => visit(a, scope))
		const rest = args.map((a) => `, ${slice(a)}`).join("")
		const entries = site.forms.map((form) => {
			const key =
				site.forms.length === 1
					? site.name
					: `${site.name}${form.slice(0, 1).toUpperCase()}${form.slice(1)}`
			return `${keyText(key)}: ${original(callee)}(${tsString(key)}, ${G}.${form}${rest})`
		})
		ms.overwrite(p.start, p.end, entries.join(", "))
		return true
	}

	/**
	 * A v1 workload's record of programs, by the keys it serves them under: each live read (a read not answered once)
	 * stays the read, which its consumers read once, but where its consumer states a freshness (project.ts freshnessOf):
	 * then it is a watch of itself under its key at that freshness; every other entry is rewritten.
	 */
	const workloadEntries = (record: AstNode, scope: RuleScopeCtx | undefined): void => {
		for (const p of childList(record, "properties")) {
			if (pagedEntry(p, scope)) {
				continue
			}
			const k = child(p, "key")
			const entry = identName(k) ?? stringValue(k)
			const value = child(p, "value")
			if (p.type !== "Property" || entry === undefined || value === undefined) {
				visit(p, scope)
				continue
			}
			const local = identName(value)
			const inline = local === undefined ? queryChain(value) : undefined
			const kind =
				local === undefined
					? inline === undefined
						? undefined
						: "read"
					: project.kindOf(file, local)
			if (Reflect.get(p, "shorthand") !== true) {
				visit(value, scope)
			}
			const millis = project.freshnessOf(entry)
			if (kind === "read" && millis !== undefined) {
				const watched = `${G}.watch(${tsString(entry)}, ${local ?? slice(value)}, ${String(millis)})`
				ms.overwrite(p.start, p.end, `${keyText(entry)}: ${watched}`)
			}
		}
	}

	/**
	 * Rewrites a call whose callee is a v1 path, or gaps it; true where it was handled (its children visited as the
	 * rewrite needs).
	 *
	 * - `Logic.and([])` and `Logic.or([])` become Next's literal: the empty conjunction holds and the empty disjunction
	 *   holds of nothing.
	 * - `Text.pattern` becomes `regex`: v1's pattern value is Next's regex value; Next's g.pattern is a type.
	 * - A composition's update program is over the layer as its operand now writes it; an operand left a gap keeps the
	 *   layer it was written with.
	 * - A fractional numeric literal as a Logic operand is a gap: it has no host form a term takes (Decimal.fromText
	 *   answers a read).
	 * - `g.str.matches(P)`, P a `g.Text.pattern(S)` written there or a const holding one, is the pattern S, flags "u".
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
		if (key === "answered" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, arg.start, "")
			ms.overwrite(arg.end, call.end, "")
			return true
		}
		if (key === "clocked" && args.length === 2 && args[0] !== undefined) {
			const [program0, spec] = args
			const params = clockSpec(spec)
			const local = identName(program0)
			const served = local === undefined ? undefined : project.clockOf(file, local)
			if (
				params !== undefined &&
				(local === undefined
					? queryChain(program0) !== undefined || changeSetChain(program0) !== undefined
					: served?.kind === "clocked")
			) {
				pendingClock.set(program0, params)
				visit(program0, scope)
				ms.overwrite(call.start, program0.start, "")
				ms.overwrite(program0.end, call.end, "")
				return true
			}
		}
		const [clockedProgram] = args
		if (key === "clocked" && clockedProgram !== undefined) {
			visit(clockedProgram, scope)
			ms.overwrite(call.start, clockedProgram.start, "")
			ms.overwrite(clockedProgram.end, call.end, "")
			return true
		}
		if (key === "paged" && args.length > 0) {
			gapWrapper(call, `g.${key}`, scope)
			return true
		}
		if (key === "law" && args.length === 2 && args[1] !== undefined) {
			const [entry, decl] = args
			const cited =
				entry === undefined
					? undefined
					: childList(entry, "properties").find((p) => identName(child(p, "key")) === "source")
			const text =
				cited === undefined
					? undefined
					: (stringValue(child(cited, "value")) ?? original(child(cited, "value") ?? cited))
			const lineStart = source.lastIndexOf("\n", call.start - 1) + 1
			const indent = source.slice(lineStart, call.start)
			const note =
				text === undefined
					? ""
					: indent.trim() === ""
						? `// source: ${text.replaceAll("\n", " ")}\n${indent}`
						: `/* source: ${text.replaceAll("*/", "*\\/")} */ `
			ms.overwrite(call.start, decl.start, note)
			ms.overwrite(decl.end, call.end, "")
			visit(decl, scope)
			return true
		}
		const unitGroup =
			key === "unit" || key === "unit.sealed" ? project.groupOfUnit(file, call.start) : undefined
		if (unitGroup !== undefined) {
			importGroup(unitGroup)
			ms.overwrite(call.start, call.end, unitGroup.name)
			return true
		}
		if (
			key === "mutable" &&
			args.length === 1 &&
			identName(args[0]) !== undefined &&
			project.isGrouped(file, identName(args[0]) ?? "") &&
			removeElement(call)
		) {
			return true
		}
		if ((key === "unit" || key === "unit.sealed") && args.length === 3) {
			const u = units.find((x) => x.call === call)
			if (u !== undefined) {
				ms.overwrite(call.start, call.end, u.group ?? lockGroupText(u))
				return true
			}
		}
		if (key === "mutable" && args.length === 1) {
			const target = identName(args[0])
			if (target !== undefined && mutableOf.has(target) && removeElement(call)) {
				return true
			}
		}
		if (
			key === "workload" &&
			args.length === 2 &&
			(args[1]?.type === "ObjectExpression" || args[1]?.type === "Identifier")
		) {
			const [role, record] = args
			if (role !== undefined) {
				ms.overwrite(call.start, record.start, "")
				ms.overwrite(record.end, call.end, "")
				if (record.type === "ObjectExpression") {
					workloadEntries(record, scope)
				}
				return true
			}
		}
		if (key === "domain" && (args.length === 3 || args.length === 4)) {
			const [, name, base, check] = args
			if (name !== undefined && base !== undefined) {
				visit(name, scope)
				visit(base, scope)
				if (check !== undefined) {
					visit(check, scope)
				}
				ms.overwrite(
					call.start,
					call.end,
					check === undefined
						? `${G}.refinement(${slice(name)}, ${slice(base)})`
						: `${G}.checkedRefinement(${slice(name)}, ${slice(base)}, ${slice(check)})`
				)
				return true
			}
		}
		if (key === "relation.generated" && args.length === 4) {
			const [name, stored, keys, extra] = args
			const attributes = keyNames(keys)
			if (
				name !== undefined &&
				stored !== undefined &&
				keys !== undefined &&
				extra !== undefined &&
				attributes.length > 0 &&
				attributes.every((a) => a !== undefined)
			) {
				args.forEach((a) => visit(a, scope))
				const declared = [...relations.values()].find((r) => r.call === call)
				const shared =
					declared === undefined ? undefined : project.groupOfRelation(file, declared.id)
				if (shared !== undefined) {
					importGroup(shared)
				}
				const group =
					shared?.name ?? (declared === undefined ? undefined : mutableOf.get(declared.id)?.group)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.${group === undefined ? "relation" : "mutable"}(${group === undefined ? "" : `${group}, `}${slice(name)}, ${G}.withComputed(${slice(stored)}, ${slice(extra)}), (r) => [${attributes.map((a) => `r.${a}`).join(", ")}])`
				)
				return true
			}
		}
		if (key === "generated" && args.length === 2) {
			renameCallee("computed")
			visitArgs()
			return true
		}
		if (key === "derived" && args.length === 2 && args[0] !== undefined && args[1] !== undefined) {
			const [name, body] = args
			const links = queryChain(body)
			const [q, rule, ...rest] = links ?? []
			const fn = rule === undefined ? undefined : childList(rule.call, "arguments")[0]
			if (
				q !== undefined &&
				rule?.method === "rule" &&
				rest.length === 0 &&
				fn !== undefined &&
				unsupportedLink(links ?? []) === undefined
			) {
				const ctx: QueryCtx = {
					params: new Map(),
					paramsName: "p",
					usesParams: new Set(),
					clock: new Map(),
					head: [],
					headTypes: new Map(),
					outer: "",
					outerFields: new Set(),
					extras: new Set(),
					extraTypes: new Map(),
					conflict: false
				}
				rewriteRule(fn, ctx)
				if (ctx.params.size === 0) {
					visit(name, scope)
					renameCallee("derivedRelation")
					ms.overwrite(body.start, fn.start, "")
					ms.overwrite(fn.end, body.end, "")
					return true
				}
			}
			if (factoryOfDerived(body) !== undefined) {
				visit(name, scope)
				visit(body, scope)
				renameCallee("derivedRelation")
				return true
			}
			const read = identName(body)
			const info = read === undefined ? undefined : baseReads.get(read)
			if (read !== undefined && info?.params.size === 0 && info.head.length > 0) {
				const heading = info.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
				visit(name, scope)
				renameCallee("derivedRelation")
				ms.overwrite(
					body.start,
					body.end,
					`(r) => { const source = ${read}.bind({}); const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) }`
				)
				return true
			}
			const arms = (links ?? []).filter((l) => l.method === "rule").length
			const relationName = stringValue(name)
			if (
				arms > 1 &&
				links !== undefined &&
				relationName !== undefined &&
				links.every((l) => l.method === "query" || l.method === "rule") &&
				unsupportedLink(links) === undefined
			) {
				const backing = `${relationName.replaceAll(NON_IDENTIFIER, "_")}Rules`
				factoryNames.set(body, tsString(backing))
				childBindings.set(body, backing)
				visit(body, scope)
				const backed = baseReads.get(backing)
				if (backed?.params.size === 0 && backed.head.length > 0) {
					const heading = backed.head.map((h) => `${keyText(h)}: row.${h}`).join(", ")
					const statement = enclosingStatement(call)
					const doc: unknown = Reflect.get(statement, "docStart")
					ms.appendLeft(
						typeof doc === "number" ? doc : statement.start,
						`/** The rules of ${relationName}, one per arm of its union. */\nconst ${backing} = ${slice(body)}\n\n`
					)
					ms.overwrite(
						call.start,
						call.end,
						`${G}.derivedRelation(${original(name)}, (r) => { const source = ${backing}.bind({}); const { row } = r.vars({ row: source }); return r.atom(source, { ${heading} }).project({ ${heading} }) })`
					)
					return true
				}
				gap(call, "derived.parameters")
				return true
			}
			gap(
				call,
				arms > 1
					? "derived.union"
					: read === undefined
						? "g.derived"
						: info === undefined
							? "derived.read_elsewhere"
							: "derived.parameters"
			)
			return true
		}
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
			if (isClaims(source0)) {
				const declarator = parents.get(call)
				const names =
					declarator?.type === "VariableDeclarator" ? patternNames(child(declarator, "id")) : []
				names.forEach((v) => scope.claimVars.add(v))
				ms.overwrite(call.start, call.end, `${original(source0)}.claim`)
				return true
			}
			visit(source0, scope)
			const sourceText = `${slice(source0)}${isUnboundRead(source0) ? ".bind({})" : ""}`
			const declarator = parents.get(call)
			const id = declarator?.type === "VariableDeclarator" ? child(declarator, "id") : undefined
			const whole = identName(id)
			if (whole !== undefined) {
				scope.rowVars.set(whole, sourceText)
			}
			for (const p of id?.type === "ObjectPattern" ? childList(id, "properties") : []) {
				const column = identName(child(p, "key")) ?? stringValue(child(p, "key"))
				const bound = identName(child(p, "value"))
				if (column !== undefined && bound !== undefined) {
					scope.varTypes.set(bound, `${sourceText}.heading.${column}`)
				}
			}
			ms.overwrite(
				call.start,
				call.end,
				`${scope.r}.vars({ ${keyText(a)}: ${sourceText} }).${IDENTIFIER.test(a) ? a : `[${tsString(a)}]`}`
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
			ms.overwrite(call.start, call.end, paramRead(scope, n, slice(type)))
			return true
		}
		if (
			ns0 === "Logic" &&
			ns1 !== undefined &&
			ns1 !== "when" &&
			ns1 !== "whenHolds" &&
			path.length === 2
		) {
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
				if (elements.length === 0) {
					ms.overwrite(call.start, call.end, `${G}.bool.of(${ns1 === "and" ? "true" : "false"})`)
					return true
				}
				if (elements.every((e) => e.type !== "SpreadElement")) {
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
			const listed = ns1 === "in" && args.length === 2 ? keyNames(args[1]) : []
			const [x, values] = args
			if (
				x !== undefined &&
				values !== undefined &&
				listed.length > 0 &&
				listed.every((v): v is string => v !== undefined)
			) {
				visit(x, scope)
				const typed = scope === undefined ? undefined : typeOfTerm(x, scope)?.()
				const column = typed === undefined ? undefined : HEADING_COLUMN.exec(typed)
				const declaredType =
					column === null || column === undefined
						? undefined
						: relations.get(column[1])?.types.get(column[2])
				const enumeration =
					declaredType === undefined ? undefined : CLOSED_ID.exec(declaredType)?.[1]
				const value = (v: string): string =>
					enumeration === undefined
						? tsString(v)
						: `${enumeration}.value${IDENTIFIER.test(v) ? `.${v}` : `[${tsString(v)}]`}`
				ms.overwrite(
					call.start,
					call.end,
					`${G}.isIn(${slice(x)}, [${listed.map(value).join(", ")}])`
				)
				return true
			}
			gap(call, `g.${key}`)
			return true
		}
		if (
			key === "context.claims" &&
			args.length === 2 &&
			args[0] !== undefined &&
			args[1] !== undefined
		) {
			renameCallee("claims")
			ms.appendLeft(args[1].end, `, ${G}.fromToken`)
			visitArgs()
			return true
		}
		if (key === "context.claim" && args.length === 3) {
			const [name, claim, heading] = args
			if (name !== undefined && claim !== undefined && heading !== undefined) {
				visit(heading, scope)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.claims(${original(name)}, ${slice(heading)}, ${G}.fromTokenClaim(${original(claim)}))`
				)
				return true
			}
		}
		if (key === "Text.pattern" && args.length === 1) {
			renameCallee("regex")
			visitArgs()
			return true
		}
		const composition = COMPOSITIONS.get(key)
		if (composition !== undefined && args.length > 0) {
			const composed = isComposed(call)
			const name = composed ? "" : servedOrBound(call)
			const written = composed ? "" : composedLayer(call, new Set())
			if (name === undefined || written === undefined) {
				gap(call, name === undefined ? "changeSet.name" : `g.${key}`)
				return true
			}
			visitArgs()
			renameCallee(composition)
			const layer = composedLayer(call, new Set()) ?? written
			if (composed) {
				return true
			}
			ms.appendLeft(call.start, `${G}.updateProgram(${tsString(name)}, ${layer}, ${G}.call, `)
			ms.appendLeft(call.end, ", [], [], () => [])")
			return true
		}
		if (
			(key === "Numeric.of" || key === "Numeric.fromString" || key === "Numeric.parse") &&
			args.length === 1 &&
			args[0] !== undefined
		) {
			const arg = args[0]
			const value: unknown = Reflect.get(arg, "value")
			const staticBigInt = (n: AstNode): bigint | undefined => {
				if (n.type === "Literal") {
					const v: unknown = Reflect.get(n, "value")
					return typeof v === "bigint" ? v : undefined
				}
				if (n.type === "PrefixUnaryExpression" && original(n).startsWith("-")) {
					const inner = childList(n, "children")[0]
					const innerVal = inner === undefined ? undefined : staticBigInt(inner)
					return innerVal === undefined ? undefined : -innerVal
				}
				return undefined
			}
			const bigVal = staticBigInt(arg)
			const strVal = arg.type === "Literal" && typeof value === "string" ? value : undefined
			const operandOf = parents.get(call)
			const isOperand =
				operandOf?.type === "CallExpression" &&
				child(operandOf, "callee") !== call &&
				gPath(child(operandOf, "callee"))?.[0] === "Logic"
			if (
				isOperand &&
				arg.type === "Literal" &&
				(bigVal !== undefined || INTEGRAL.test(String(value)))
			) {
				ms.overwrite(call.start, call.end, `${String(value)}n`)
				return true
			}
			if (isOperand) {
				gap(call, "Numeric.fraction")
				return true
			}
			const narrowCall = (ctor: "ofInteger" | "fromText", rawArg: string): string =>
				`((r) => { if (r.tag === "Refused") { throw new RangeError(r.fault) } return r.value })(${G}.Decimal.${ctor}(${rawArg}))`
			if (bigVal !== undefined) {
				const read = Decimal.ofInteger(bigVal)
				if (read.tag === "Refused") {
					gap(call, key)
					return true
				}
				ms.overwrite(
					call.start,
					call.end,
					read.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("ofInteger", original(arg))
				)
				return true
			}
			if (strVal !== undefined) {
				const read = Decimal.fromText(strVal)
				if (read.tag === "Refused") {
					gap(call, key)
					return true
				}
				ms.overwrite(
					call.start,
					call.end,
					read.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("fromText", original(arg))
				)
				return true
			}
			gap(call, key)
			return true
		}
		if (key === "drawn" && args.length >= 1 && args[0] !== undefined) {
			const written = args[0]
			visit(written, scope)
			const property = parents.get(call)
			const heading = property === undefined ? undefined : parents.get(property)
			const relation = heading === undefined ? undefined : parents.get(heading)
			const declarator = relation === undefined ? undefined : parents.get(relation)
			const attribute =
				property?.type === "Property" ? identName(child(property, "key")) : undefined
			const counted =
				attribute !== undefined &&
				treeCounts.get(
					identName(declarator === undefined ? undefined : child(declarator, "id")) ?? ""
				) === attribute
			ms.overwrite(
				call.start,
				call.end,
				counted ? `${G}.accumulated(${slice(written)}, ${G}.Monoid.count)` : slice(written)
			)
			return true
		}
		const [treeOf, treeParent, treeAt, treeChildren] = args
		const treeDecl = key === "tree" ? relations.get(identName(treeOf) ?? "") : undefined
		const drawnKeys = new Set(
			[...(treeDecl?.types ?? new Map<string, string>())].flatMap(([k, t]) =>
				t.includes(".drawn(") ? [k] : []
			)
		)
		const treeRoot = (treeDecl?.keys ?? []).filter((k) => !drawnKeys.has(k))
		const [parentAttr, atAttr, childrenAttr] = [treeParent, treeAt, treeChildren].map((a) =>
			stringValue(a)
		)
		if (
			key === "tree" &&
			treeOf !== undefined &&
			treeDecl !== undefined &&
			parentAttr !== undefined &&
			atAttr !== undefined &&
			childrenAttr !== undefined &&
			treeRoot.length > 0
		) {
			const r = treeDecl.id
			ms.overwrite(
				call.start,
				call.end,
				`${G}.hierarchy(${tsString(`${r}_tree`)}, ${G}.hidden, ${G}.on(${r}, (o) => [o.${parentAttr}, o.${atAttr}]), ${G}.slots(${r}, (o) => o.${childrenAttr}), (o) => [${treeRoot.map((k) => `o.${k}`).join(", ")}], () => ${G}.callerWritten)`
			)
			return true
		}
		const [fnName, fnSpec] = args
		const fnProps = new Map(
			(fnSpec?.type === "ObjectExpression" ? childList(fnSpec, "properties") : []).flatMap((q) => {
				const k = identName(child(q, "key"))
				const v = child(q, "value")
				return k === undefined || v === undefined ? [] : [[k, v] as const]
			})
		)
		const fnArgs = fnProps.get("args")
		const fnReturns = fnProps.get("returns")
		const fnBody = fnProps.get("body")
		const language = stringValue(fnProps.get("language")) ?? "sql"
		const volatility = stringValue(fnProps.get("volatility")) ?? "immutable"
		const quasis =
			fnBody?.type === "TaggedTemplateExpression"
				? childList(child(fnBody, "quasi") ?? fnBody, "quasis")
				: []
		const [onlyQuasi] = quasis
		const quasiValue: unknown =
			onlyQuasi === undefined ? undefined : Reflect.get(onlyQuasi, "value")
		const cookedValue: unknown =
			quasis.length === 1 && typeof quasiValue === "object" && quasiValue !== null
				? Reflect.get(quasiValue, "cooked")
				: undefined
		const cooked = typeof cookedValue === "string" ? cookedValue : undefined
		const returnsRows =
			fnReturns?.type === "CallExpression" &&
			gPath(child(fnReturns, "callee"))?.join(".") === "rows"
				? childList(fnReturns, "arguments")[0]
				: undefined
		const oneRow = typeof cooked === "string" && ONE_ROW_SELECT.test(cooked.trim())
		if (
			key === "fn" &&
			fnName !== undefined &&
			fnArgs !== undefined &&
			fnReturns !== undefined &&
			typeof cooked === "string" &&
			(language === "sql" || language === "plpgsql") &&
			["immutable", "stable", "volatile"].includes(volatility) &&
			(returnsRows === undefined || oneRow)
		) {
			visit(fnName, scope)
			visit(fnArgs, scope)
			visit(returnsRows ?? fnReturns, scope)
			const tail = `${G}.${language}, ${G}.${volatility}, ${tsString(cooked)}`
			ms.overwrite(
				call.start,
				call.end,
				returnsRows === undefined
					? `${G}.fn(${slice(fnName)}, ${slice(fnArgs)}, ${slice(fnReturns)}, ${tail})`
					: `${G}.relationFn(${slice(fnName)}, ${slice(fnArgs)}, ${slice(returnsRows)}, 1, ${tail})`
			)
			return true
		}
		if (key === "keyTextBytes" && args.length === 1) {
			const [fields] = args
			visitArgs()
			if (fields !== undefined && fields.type !== "ArrayExpression") {
				ms.appendLeft(fields.start, "[...")
				ms.appendLeft(fields.end, "]")
			}
			return true
		}
		if (
			key === "fin" &&
			args.length === 2 &&
			args[0] !== undefined &&
			stringValue(args[1]) !== undefined
		) {
			const owner = args[0]
			visit(owner, scope)
			ms.overwrite(
				call.start,
				call.end,
				`${G}.slots(${slice(owner)}, (o) => o.${stringValue(args[1]) ?? ""})`
			)
			return true
		}
		if (key === "ordered" && args.length === 2 && args[0] !== undefined && args[1] !== undefined) {
			const [member, fin] = args
			const memberOf = childList(member, "arguments")[0]
			const terms = expandTerms(childList(member, "arguments").slice(1))
			const at = stringValue(terms.at(-1))
			const owner =
				fin.type === "CallExpression" && gPath(child(fin, "callee"))?.join(".") === "fin"
					? childList(fin, "arguments")[0]
					: undefined
			if (memberOf !== undefined && at !== undefined && owner !== undefined) {
				const memberWord = wordOf(original(memberOf))
				const ownerWord = wordOf(original(owner))
				const name = fittedName(
					inclusionNames(
						{ relation: memberWord, attributes: wordOf(at), table: memberWord },
						{ relation: ownerWord, attributes: "", table: ownerWord }
					)
				)
				if (name === undefined) {
					gap(call, "g.series.name")
					return true
				}
				visit(member, scope)
				visit(fin, scope)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.sequence(${tsString(name)}, ${G}.hidden, ${slice(member)}, ${slice(fin)}, () => ${G}.callerWritten)`
				)
				return true
			}
		}
		if (key === "series" && args.length === 1 && args[0] !== undefined) {
			const target = identName(args[0])
			const r = target === undefined ? undefined : relations.get(target)
			const [k, ...more] = r?.keys ?? []
			if (target !== undefined && k !== undefined && more.length === 0) {
				if (r?.types.get(k) !== `${G}.natural`) {
					gap(call, "series.over_a_refinement")
					return true
				}
				ms.overwrite(
					call.start,
					call.end,
					`${G}.denseSequence(${tsString(`${target}_${k}_series`)}, ${G}.hidden, ${target}, (r) => r.${k}, () => ${G}.callerWritten)`
				)
				return true
			}
		}
		const [variantName, variantTags, variantArms, armChecks] = args
		const armNames = bare(
			identName(variantArms) === undefined
				? variantArms
				: constants.get(identName(variantArms) ?? "")
		)
		const checks = armChecks === undefined ? [] : childList(armChecks, "properties")
		if (
			key === "variant" &&
			(args.length === 3 || args.length === 4) &&
			variantName !== undefined &&
			variantTags !== undefined &&
			variantArms !== undefined &&
			armNames?.type === "ObjectExpression" &&
			(armChecks === undefined || armChecks.type === "ObjectExpression")
		) {
			renameCallee("sum")
			args.forEach((a) => visit(a, scope))
			const checked = new Map(
				checks.flatMap((c) => {
					const k = identName(child(c, "key")) ?? stringValue(child(c, "key"))
					const v = child(c, "value")
					return k === undefined || v === undefined ? [] : [[k, slice(v)] as const]
				})
			)
			const record = childList(armNames, "properties").map((prop) => {
				const k = identName(child(prop, "key")) ?? stringValue(child(prop, "key")) ?? ""
				const c = checked.get(k)
				return `${keyText(k)}: ${c === undefined ? `${G}.noCheck` : `${G}.armCheck(${c})`}`
			})
			ms.overwrite(variantArms.end, call.end, `, { ${record.join(", ")} })`)
			return true
		}
		if (key === "Crypto.sha256" && args.length === 1) {
			renameCallee("sha256Of")
			visitArgs()
			return true
		}
		if (key === "Num.within" && args.length === 3) {
			renameCallee("between")
			visitArgs()
			return true
		}
		if (
			ns0 === "Num" &&
			ns1 !== undefined &&
			GUARDS.has(ns1) &&
			args.length === 1 &&
			args[0] !== undefined
		) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, `${G}.${GUARDS.get(ns1) ?? ""}(${slice(arg)}, 0n)`)
			return true
		}
		if (key === "Logic.when" && args.length === 3) {
			const [guard, branch, otherwise] = args
			const subject =
				guard?.type === "CallExpression" ? childList(guard, "arguments")[0] : undefined
			const guardPath =
				guard?.type === "CallExpression" ? gPath(child(guard, "callee"))?.join(".") : undefined
			const param =
				branch === undefined || !isFunction(branch) ? undefined : childList(branch, "params")[0]
			const p0 = identName(param)
			const body = branch === undefined ? undefined : child(branch, "body")
			const known =
				guardPath === "Num.within" ||
				(guardPath?.startsWith("Num.") === true && GUARDS.has(guardPath.slice(4)))
			if (
				guard !== undefined &&
				subject !== undefined &&
				known &&
				p0 !== undefined &&
				body !== undefined &&
				body.type !== "BlockStatement" &&
				body.type !== "FunctionBody" &&
				otherwise !== undefined &&
				branch !== undefined &&
				childList(branch, "params").length === 1
			) {
				visit(subject, scope)
				const subjectText = slice(subject)
				const bounds = childList(guard, "arguments").slice(1)
				bounds.forEach((b) => visit(b, scope))
				const guardText =
					guardPath === "Num.within"
						? `${G}.between(${subjectText}, ${bounds.map(slice).join(", ")})`
						: `${G}.${GUARDS.get(guardPath.slice(4)) ?? ""}(${subjectText}, 0n)`
				const refsOf = (n: AstNode): void => {
					if (identName(n) === p0 && isReference(n)) {
						ms.overwrite(n.start, n.end, `(${subjectText})`)
						return
					}
					childrenOf(n).forEach(refsOf)
				}
				refsOf(body)
				visit(body, scope)
				visit(otherwise, scope)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.cond(${guardText}, ${slice(body)}, ${slice(otherwise)})`
				)
				return true
			}
			gap(call, "g.Logic.when")
			return true
		}
		if (
			key === "Type.literal" &&
			args.length === 2 &&
			args[0] !== undefined &&
			args[1] !== undefined
		) {
			const [type, value] = args
			const typePath = gPath(type)?.join(".") ?? ""
			const raw: unknown = Reflect.get(value, "value")
			if (
				value.type === "Literal" &&
				["range", "vector", "search"].every((k) => !typePath.startsWith(k)) &&
				!typePath.startsWith("bytea")
			) {
				visit(type, scope)
				const text =
					typeof raw === "number" && INTEGER_TYPES.has(typePath) && Number.isInteger(raw)
						? `${String(raw)}n`
						: typeof raw === "number" && TEXT_TYPES.has(typePath)
							? tsString(String(raw))
							: original(value)
				ms.overwrite(call.start, call.end, `${slice(type)}.of(${text})`)
				return true
			}
			if (!["range", "vector", "search", "bytea"].some((k) => typePath.startsWith(k))) {
				visit(type, scope)
				visit(value, scope)
				const computed = NUMBER_TEXT_TYPES.has(typePath) ? `String(${slice(value)})` : slice(value)
				ms.overwrite(call.start, call.end, `${slice(type)}.of(${computed})`)
				return true
			}
		}
		if (key === "mintOf" && args.length === 1) {
			ms.overwrite(call.start, call.end, "(<V>(value: V): V => value)")
			return true
		}
		if (ns0 === "Type" && ns1 === "base" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, slice(arg))
			return true
		}
		if (ns0 === "Type" && ns1 === "cast" && (args.length === 2 || args.length === 3)) {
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
			if (ns0 === "Num" && ARITHMETIC.has(ns1)) {
				args.filter(isExtremal).forEach((x) => {
					ms.appendLeft(x.start, `${G}.cast(${G}.int8, `)
					ms.appendLeft(x.end, ")")
				})
			}
			return true
		}
		if (key === "relation" && args.length === 3) {
			const [name, heading, keys] = args
			const attributes = keyNames(keys)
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
			const declared = [...relations.values()].find((r) => r.call === call)
			const shared = declared === undefined ? undefined : project.groupOfRelation(file, declared.id)
			if (shared !== undefined) {
				importGroup(shared)
			}
			const group =
				shared?.name ?? (declared === undefined ? undefined : mutableOf.get(declared.id)?.group)
			if (group !== undefined) {
				renameCallee("mutable")
				ms.appendLeft(name.start, `${group}, `)
			}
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
			const named = lawNames.get(call)
			const name = named === undefined ? inclusionName(args[0], args[1]) : authorName(named)
			if (name === undefined) {
				gap(call, "g.contained")
				return true
			}
			renameCallee("inclusion")
			if (args[0] !== undefined) {
				ms.appendLeft(args[0].start, `${tsString(name)}, ${G}.hidden, `)
			}
			visitArgs()
			return true
		}
		if (key === "mirrors" && args.length === 2) {
			const law = parents.get(call)
			const inLaw =
				law?.type === "CallExpression" && gPath(child(law, "callee"))?.join(".") === "law"
			const p = inLaw ? parents.get(law) : law
			const [a, b] = args
			const named = lawNames.get(call)
			const ab = named === undefined ? inclusionName(a, b) : authorName(named)
			const ba = named === undefined ? inclusionName(b, a) : authorName(`${named}_back`)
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
				`${G}.inclusion(${tsString(ab)}, ${G}.hidden, ${sa}, ${sb}), ${G}.inclusion(${tsString(ba)}, ${G}.hidden, ${sb}, ${sa})`
			)
			return true
		}
		if (key === "key" && args.length === 1 && args[0] !== undefined) {
			const named = lawNames.get(call)
			const name = named === undefined ? keyName(args[0]) : authorName(named)
			if (name === undefined) {
				gap(call, "g.key")
				return true
			}
			ms.appendLeft(args[0].start, `${tsString(name)}, ${G}.hidden, `)
			visitArgs()
			return true
		}
		if (key === "check" && args.length === 3 && args[0] !== undefined) {
			const named = lawNames.get(call) ?? stringValue(args[0])
			const name = named === undefined ? undefined : authorName(named)
			if (named !== undefined && name === undefined) {
				gap(call, "g.check.name")
				return true
			}
			renameCallee("tupleConstraint")
			if (name !== undefined) {
				ms.overwrite(args[0].start, args[0].end, tsString(name))
			}
			ms.appendLeft(args[0].end, `, ${G}.hidden`)
			visitArgs()
			return true
		}
		if ((key === "closed.unordered" || key === "closed.ordered") && args.length === 2) {
			renameCallee(key === "closed.ordered" ? "enumeration" : "unorderedEnumeration")
			visitArgs()
			return true
		}
		const [, , keyList] = args
		const closedKey =
			keyList?.type === "ArrayExpression"
				? childList(keyList, "elements").map((e) => stringValue(e))
				: undefined
		if (
			key === "closed.relation" &&
			args.length === 4 &&
			keyList !== undefined &&
			closedKey !== undefined &&
			closedKey.length > 0 &&
			closedKey.every((k) => k !== undefined && IDENTIFIER.test(k))
		) {
			renameCallee("constant")
			ms.overwrite(
				keyList.start,
				keyList.end,
				`(r) => [${closedKey.map((k) => `r.${k ?? ""}`).join(", ")}]`
			)
			visitArgs()
			return true
		}
		const [loginLayer, loginName, loginRoles, loginOptions] = args
		const optionOf = (k: string): AstNode | undefined =>
			(loginOptions === undefined ? [] : childList(loginOptions, "properties"))
				.filter((p) => identName(child(p, "key")) === k)
				.map((p) => child(p, "value"))[0]
		const sla = optionOf("sla")
		const connections = optionOf("connections")
		if (
			key === "login" &&
			args.length === 4 &&
			loginLayer !== undefined &&
			loginName !== undefined &&
			loginRoles !== undefined &&
			loginOptions?.type === "ObjectExpression" &&
			sla !== undefined &&
			connections !== undefined
		) {
			args.forEach((a) => visit(a, scope))
			const principals = principalsOf(loginLayer, loginRoles, optionOf("workload"))
			if (principals === undefined) {
				gap(call, "g.login.principals")
				return true
			}
			const declarator = parents.get(call)
			const statement = declarator === undefined ? undefined : parents.get(declarator)
			const exported = statement === undefined ? undefined : parents.get(statement)
			const at = exported?.type === "ExportNamedDeclaration" ? exported : statement
			const binding = identName(declarator === undefined ? undefined : child(declarator, "id"))
			if (
				declarator?.type !== "VariableDeclarator" ||
				at === undefined ||
				binding === undefined ||
				parents.get(at) !== program
			) {
				ms.overwrite(
					call.start,
					call.end,
					`${G}.loginRole(${slice(loginName)}, ${slice(loginLayer)}, [${principals.map((p) => p.text).join(", ")}], ${slice(connections)}, (${slice(sla)}).millis)`
				)
				return true
			}
			const named = principals.map((p) => ({ ...p, local: `${camelOf(p.role.name)}Principal` }))
			ms.overwrite(
				call.start,
				call.end,
				`${G}.loginRole(${slice(loginName)}, ${slice(loginLayer)}, [${named.map((p) => p.local).join(", ")}], ${slice(connections)}, (${slice(sla)}).millis)`
			)
			const doc: unknown = Reflect.get(at, "docStart")
			ms.appendLeft(
				typeof doc === "number" ? doc : at.start,
				named
					.map(
						(p) =>
							`/** The principal ${p.role.name} of ${original(loginName)}: the queries it reads and the programs it updates. */\nexport const ${p.local} = ${p.text}\n\n`
					)
					.join("")
			)
			return true
		}
		if (key === "role" && args.length === 4 && args[0] !== undefined) {
			const layer = args[0]
			visit(layer, scope)
			ms.overwrite(call.start, call.end, slice(layer))
			return true
		}
		if (key === "range" && args.length === 1) {
			visitArgs()
			return true
		}
		if (key === "numeric" && args.length === 2) {
			renameCallee("numericOf")
			visitArgs()
			return true
		}
		if (key === "Fn.call" && args.length === 2 && args[0] !== undefined && args[1] !== undefined) {
			const [fn, record] = args
			visit(fn, scope)
			visit(record, scope)
			ms.overwrite(call.start, call.end, `${slice(fn)}.call(${slice(record)})`)
			return true
		}
		if (key === "Uuid.parse" && args.length === 1 && args[0] !== undefined) {
			const text = args[0]
			visit(text, scope)
			ms.overwrite(call.start, call.end, slice(text))
			return true
		}
		if (key === "bit" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, `${slice(arg)}.set`)
			return true
		}
		if (
			(key === "Bit.subset" || key === "Bit.singleton") &&
			args.length === (key === "Bit.subset" ? 2 : 1)
		) {
			renameCallee(key === "Bit.subset" ? "subset" : "singleton")
			visitArgs()
			return true
		}
		if (key === "Logic.whenHolds" && args.length === 3) {
			const [pred, thunk, otherwise] = args
			const body =
				thunk !== undefined && isFunction(thunk) && childList(thunk, "params").length === 0
					? child(thunk, "body")
					: undefined
			const literal: unknown =
				otherwise?.type === "Literal" ? Reflect.get(otherwise, "value") : undefined
			if (
				pred !== undefined &&
				body !== undefined &&
				body.type !== "BlockStatement" &&
				otherwise !== undefined
			) {
				visit(pred, scope)
				visit(body, scope)
				visit(otherwise, scope)
				const fallback =
					typeof literal === "boolean" ? `${G}.bool.of(${String(literal)})` : slice(otherwise)
				ms.overwrite(call.start, call.end, `${G}.cond(${slice(pred)}, ${slice(body)}, ${fallback})`)
				return true
			}
		}
		if (key === "closedId" && args.length === 1 && args[0] !== undefined) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(call.start, call.end, `${slice(arg)}.one`)
			return true
		}
		const onlyOf = (options: AstNode | undefined): ReadonlyArray<string | undefined> => {
			const only = childList(options ?? call, "properties").find(
				(p) => identName(child(p, "key")) === subsetKind
			)
			return options?.type === "ObjectExpression" && childList(options, "properties").length === 1
				? keyNames(only === undefined ? undefined : child(only, "value"))
				: []
		}
		const subsetKind =
			identName(child(childList(args[1] ?? call, "properties")[0] ?? call, "key")) === "except"
				? "except"
				: "only"
		const only = key === "closedId" && args.length === 2 ? onlyOf(args[1]) : []
		if (
			key === "closedId" &&
			args[0] !== undefined &&
			only.length > 0 &&
			only.every((v): v is string => v !== undefined)
		) {
			const arg = args[0]
			visit(arg, scope)
			ms.overwrite(
				call.start,
				call.end,
				`${slice(arg)}.${subsetKind}([${only.map(tsString).join(", ")}])`
			)
			return true
		}
		if (key === "str.and" && args.length === 2) {
			const byPath = (p: string): AstNode | undefined =>
				args.find((a) => a.type === "CallExpression" && gPath(child(a, "callee"))?.join(".") === p)
			const bytes = byPath("str.bytes")
			const named = args.map((a) => {
				const v = bare(constants.get(identName(a) ?? "")) ?? a
				const last =
					v.type === "CallExpression" && child(v, "callee")?.type === "Identifier"
						? childList(v, "arguments").at(-1)
						: undefined
				return last?.type === "CallExpression" &&
					gPath(child(last, "callee"))?.join(".") === "str.regex"
					? last
					: v
			})
			const pattern =
				byPath("str.regex") ??
				named.find(
					(a) => a.type === "CallExpression" && gPath(child(a, "callee"))?.join(".") === "str.regex"
				)
			const matched = byPath("str.matches")
			const matchedArg = matched === undefined ? undefined : childList(matched, "arguments")[0]
			const patternCall = bare(
				matchedArg?.type === "Identifier"
					? (localConstant(matchedArg, identName(matchedArg) ?? "") ??
							constants.get(identName(matchedArg) ?? ""))
					: matchedArg
			)
			const textPattern =
				patternCall?.type === "CallExpression" &&
				gPath(child(patternCall, "callee"))?.join(".") === "Text.pattern"
					? childList(patternCall, "arguments")[0]
					: undefined
			const textSource = bare(
				textPattern?.type === "Identifier"
					? (localConstant(textPattern, identName(textPattern) ?? "") ??
							constants.get(identName(textPattern) ?? ""))
					: textPattern
			)
			const [src, flags] =
				pattern !== undefined
					? childList(pattern, "arguments")
					: textSource !== undefined && stringValue(textSource) !== undefined
						? [textSource]
						: []
			const imported = args
				.map((a) => identName(a))
				.flatMap((id) => (id === undefined || constants.has(id) ? [] : [project.regexOf(file, id)]))
				.find((r) => r !== undefined)
			const flag =
				pattern === undefined
					? src !== undefined
						? "u"
						: imported?.flags
					: flags === undefined
						? "u"
						: stringValue(flags)
			const source =
				src !== undefined
					? original(src)
					: imported === undefined
						? undefined
						: tsString(imported.source)
			const n0 = bytes === undefined ? undefined : childList(bytes, "arguments")[0]
			if (n0 !== undefined && source !== undefined && (flag === "u" || flag === "su")) {
				visit(n0, scope)
				ms.overwrite(
					call.start,
					call.end,
					`${G}.str.matchingWithin(${G}.${flag === "u" ? "regex" : "regexDotAll"}(${source}), ${slice(n0)})`
				)
				return true
			}
		}
		if (key === "str.regex" && (args.length === 1 || args.length === 2) && args[0] !== undefined) {
			const flags = args.length === 1 ? "u" : stringValue(args[1])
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
			renameLayer(args[0])
			dropNamedTypes(args[1])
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
				renameLayer(name)
				dropNamedTypes(relations)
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

	/**
	 * The field type of a projected term, where the rule states it: a variable over a source's column
	 * (`R.heading.col`), a column of a row variable, or a parameter (its hoisted type, read once the rule is rewritten).
	 */
	const typeOfTerm = (v: AstNode, scope: RuleScopeCtx): (() => string | undefined) | undefined => {
		const id = identName(v)
		const known = id === undefined ? undefined : scope.varTypes.get(id)
		if (known !== undefined) {
			return () => known
		}
		const pc = id === undefined ? undefined : paramConstAt(id, v)
		if (pc !== undefined) {
			return () => scope.query.params.get(pc.name)
		}
		const row = identName(child(v, "object"))
		const column = memberName(v)
		const source0 = row === undefined ? undefined : scope.rowVars.get(row)
		if (source0 !== undefined && column !== undefined) {
			return () => `${source0}.heading.${column}`
		}
		const param =
			v.type === "CallExpression" && gPath(child(v, "callee"))?.join(".") === "param"
				? stringValue(childList(v, "arguments")[0])
				: undefined
		return param === undefined ? undefined : () => scope.query.params.get(param)
	}

	/**
	 * Whether a term is an extremum, which Next types Ordered (`g.greatest`, `g.least`) or Extremal (`r.min`, `r.max`)
	 * and arithmetic takes only cast to a numeric type (qti-pie, 14 Dec).
	 */
	const isExtremal = (n: AstNode): boolean => {
		const callee = n.type === "CallExpression" ? child(n, "callee") : undefined
		const path = gPath(callee)?.join(".")
		return (
			path === "Logic.greatest" ||
			path === "Logic.least" ||
			(path === undefined && (memberName(callee) === "min" || memberName(callee) === "max"))
		)
	}

	/**
	 * Whether a rule source is a read named bare: Next reads a query as a source only bound (`Q.bind({})`), a module's
	 * read or a query a const of its own or of an enclosing function holds (qti-pie's level functions).
	 */
	const isUnboundRead = (n: AstNode | undefined): n is AstNode => {
		const id = n?.type === "Identifier" ? identName(n) : undefined
		const chain = n?.type === "CallExpression" ? queryChain(n) : undefined
		const local =
			id === undefined || n === undefined
				? undefined
				: bare(localConstant(n, id) ?? constants.get(id))
		const localChain = local?.type === "CallExpression" ? queryChain(local) : undefined
		return (
			(id !== undefined && project.kindOf(file, id) === "read") ||
			(chain !== undefined && chain.length > 1) ||
			(localChain !== undefined && localChain.length > 1)
		)
	}

	/**
	 * A layer's relation list without the named types v1 listed in it (enumerations, domains, sums): Next lists none in a
	 * layer, each belonging to the lowest layer whose relations use it.
	 */
	const dropNamedTypes = (list: AstNode | undefined): void => {
		const elements = list?.type === "ArrayExpression" ? childList(list, "elements") : []
		const named = (e: AstNode): boolean => {
			const id = identName(e)
			return (
				id !== undefined &&
				(project.isNamedType(file, id) ||
					NAMED_TYPE_CALL.has(
						gPath(child(bare(constants.get(id)) ?? e, "callee"))?.join(".") ?? ""
					))
			)
		}
		if (list === undefined || !elements.some(named)) {
			return
		}
		ms.overwrite(
			list.start,
			list.end,
			`[${elements
				.filter((e) => !named(e))
				.map(slice)
				.join(", ")}]`
		)
	}

	/**
	 * A role's grants as its principal's policies (the lead's ruling, 14 Dec: on Next an unnamed (principal, relation,
	 * operation) is no access), by the importer's own mapping (`@bjornpagen/grizzle-oracle/grants`), so the two never
	 * disagree. Each relation a policy names is imported where the login's module does not already read it by its name. A
	 * grant naming nothing known is a gap.
	 */
	const policiesOf = (role: RoleRef, at: AstNode): ReadonlyArray<string> => {
		const granted = project.grantsOf(role.file, role.binding)
		if (granted === undefined) {
			gaps.push({
				construct: "g.role.grants",
				awaits: awaitsOf("g.role.grants"),
				line: lineOf(at.start)
			})
			return []
		}
		if (NO_POLICIES.has(role.name)) {
			return []
		}
		granted.unresolved.forEach(() =>
			gaps.push({
				construct: "g.role.grant",
				awaits: awaitsOf("g.role.grant"),
				line: lineOf(at.start)
			})
		)
		const grants = granted.grants.flatMap((gr) => {
			const [first, ...rest] = gr.attributes
			if (first === undefined) {
				gaps.push({
					construct: "g.role.grant",
					awaits: awaitsOf("g.role.grant"),
					line: lineOf(at.start)
				})
				return []
			}
			return [{ relation: relationLocal(gr), kind: gr.kind, attributes: [first, ...rest] as const }]
		})
		return policiesOfGrants(role.name, grants).map((p) => policyText(G, p))
	}

	/** The name the module reads a relation by: its own, or an import of it this rewrite adds. */
	const relationImports = new Map<string, Map<string, string>>()
	const relationLocal = (r: RelationAt): string => {
		const here = project.declaredAt(file, r.binding)
		if (here !== undefined && here.file === r.file && here.binding === r.binding) {
			return r.binding
		}
		const local = here === undefined ? r.binding : `${r.binding}Relation`
		const path = relative(dirname(file), r.file)
		const from =
			specifierOf(addedExports, file, r.file) ?? (path.startsWith(".") ? path : `./${path}`)
		relationImports.set(
			from,
			(relationImports.get(from) ?? new Map<string, string>()).set(local, r.binding)
		)
		return local
	}

	/**
	 * A login's principals (the lead's ruling on g.role, 14 Dec): each v1 role it names is `g.principal` of the role's
	 * name over the login's layer, reading exactly the queries and updating exactly the programs the login's v1 workload
	 * serves under that role (its policies, from the role's grants, are `policiesOf`). A principal that reads and updates nothing
	 * touches no relation, so it has no policy: one would be dead. Undefined where a role, a
	 * workload or an entry's kind is not known.
	 */
	const principalsOf = (
		layer: AstNode,
		roles: AstNode,
		workload: AstNode | undefined
	): ReadonlyArray<PrincipalPort> | undefined => {
		const listed = roles.type === "ArrayExpression" ? childList(roles, "elements") : []
		const loads = workload?.type === "ArrayExpression" ? childList(workload, "elements") : []
		const out: Array<PrincipalPort> = []
		const unknownEntries: Array<string> = []
		for (const r of listed) {
			const local = identName(r)
			const role = local === undefined ? undefined : project.roleOf(file, local)
			if (role === undefined) {
				return undefined
			}
			const readable: Array<string> = []
			const updates: Array<string> = []
			for (const w of loads) {
				const inline =
					w.type === "CallExpression" && gPath(child(w, "callee"))?.join(".") === "workload"
				if (inline) {
					const [over, record] = childList(w, "arguments")
					const at = project.declaredAt(file, identName(over) ?? "")
					if (at?.file !== role.file || at.binding !== role.binding) {
						continue
					}
					for (const q of childList(record ?? w, "properties")) {
						const value = child(q, "value")
						const wrapped =
							value?.type === "CallExpression" ? childList(value, "arguments")[0] : value
						const program = identName(wrapped)
						const kind =
							program === undefined
								? undefined
								: value !== undefined && ANSWERED.test(original(value))
									? "answeredRead"
									: (project.kindOf(file, program) ??
										(value !== undefined && CLOCKED.test(original(value)) ? "write" : undefined))
						if (program !== undefined && (kind === "read" || kind === "answeredRead")) {
							readable.push(program)
						} else if (program !== undefined && kind === "write") {
							updates.push(program)
						} else {
							unknownEntries.push(original(q))
						}
					}
					continue
				}
				const wl = identName(w)
				const of = wl === undefined ? undefined : project.workloadOf(file, wl)
				if (wl === undefined || of === undefined) {
					return undefined
				}
				if (of.role?.file !== role.file || of.role.binding !== role.binding) {
					continue
				}
				for (const e of of.entries) {
					const member = `${wl}${IDENTIFIER.test(e.key) ? `.${e.key}` : `[${tsString(e.key)}]`}`
					const kind =
						e.kind ??
						(ANSWERED.test(e.text) ? "answeredRead" : CLOCKED.test(e.text) ? "write" : undefined)
					if (kind === "read" || kind === "answeredRead") {
						readable.push(member)
					} else if (kind === "write") {
						updates.push(member)
					} else {
						unknownEntries.push(member)
					}
				}
			}
			const policies = readable.length + updates.length === 0 ? [] : policiesOf(role, layer)
			out.push({
				role,
				text: `${G}.principal(${tsString(role.name)}, ${slice(layer)}, [], [${readable.join(", ")}], [${updates.join(", ")}], [], [], [${policies.join(", ")}], [], [])`
			})
		}
		unknownEntries.forEach(() =>
			gaps.push({
				construct: "g.login.entry",
				awaits: awaitsOf("g.login.entry"),
				line: lineOf(layer.start)
			})
		)
		return out
	}

	/** A v1 layer's name as its Next layer's, or a gap where `layerNames` names none. */
	const renameLayer = (name: AstNode | undefined): void => {
		const v1 = stringValue(name)
		const next = v1 === undefined ? undefined : layerNames.get(v1)
		if (name !== undefined && next !== undefined) {
			ms.overwrite(name.start, name.end, tsString(next))
		} else if (name !== undefined) {
			gap(name, "layer.name")
		}
	}

	/**
	 * Rewrites a call on a rule (`r.match(...)`, `r.not(...)`), or gaps it; true where it was handled. A `.find` whose
	 * head is a whole row of one relation (`const row = g.v(R, "row")`, `.find(row)`) heads R's attributes.
	 */
	const rewriteRuleCall = (call: AstNode, scope: RuleScopeCtx): boolean => {
		const callee = child(call, "callee")
		const method = memberName(callee)
		const property = callee === undefined ? undefined : child(callee, "property")
		if (method === undefined || property === undefined || chainRoot(callee) !== scope.r) {
			return false
		}
		const args = childList(call, "arguments")
		const direct = identName(child(callee ?? call, "object")) === scope.r
		const object = callee === undefined ? undefined : child(callee, "object")
		if (method === "match" && object !== undefined && args.length === 2 && isClaims(args[0])) {
			const [source0, bindings] = args
			const pairs =
				bindings === undefined
					? []
					: childList(bindings, "properties").map(
							(p) =>
								[
									identName(child(p, "key")) ?? stringValue(child(p, "key")),
									child(p, "value")
								] as const
						)
			visit(object, scope)
			const claimed = pairs.every(([, v]) => {
				const id = identName(v)
				return id !== undefined && scope.claimVars.has(id)
			})
			if (claimed) {
				ms.overwrite(object.end, call.end, "")
				return true
			}
			pairs.forEach(([, v]) => {
				if (v !== undefined) {
					visit(v, scope)
				}
			})
			const conjuncts = pairs.map(
				([k, v]) =>
					`${G}.eq(${v === undefined ? "" : slice(v)}, ${original(source0 ?? call)}.claim.${k ?? ""})`
			)
			ms.overwrite(
				object.end,
				call.end,
				`.select(${conjuncts.length === 1 ? (conjuncts[0] ?? "") : `${G}.and(${conjuncts.join(", ")})`})`
			)
			return true
		}
		const renamed: Record<string, string> = { match: "atom", where: "select", find: "project" }
		const to =
			renamed[method] ?? (direct ? { not: "antijoin", exists: "semijoin" }[method] : undefined)
		if (to !== undefined) {
			if (to === "project" && scope.query.head.length === 0) {
				const wholeRow = identName(args[0])
				const rowOf = bare(
					wholeRow === undefined || args[0] === undefined
						? undefined
						: localConstant(args[0], wholeRow)
				)
				const rowRelation =
					rowOf?.type === "CallExpression" && gPath(child(rowOf, "callee"))?.join(".") === "v"
						? identName(childList(rowOf, "arguments")[0])
						: undefined
				const rowAttributes =
					rowRelation === undefined ? undefined : project.attributesOf(file, rowRelation)
				rowAttributes?.forEach((a) => scope.query.head.push(a))
				for (const p of childList(args[0] ?? call, "properties")) {
					const k = child(p, "key")
					const name = identName(k) ?? stringValue(k)
					if (name === undefined) {
						continue
					}
					scope.query.head.push(name)
					const v = child(p, "value")
					const t = v === undefined ? undefined : typeOfTerm(v, scope)
					if (t !== undefined) {
						scope.query.headTypes.set(name, t)
					}
				}
			}
			ms.overwrite(property.start, property.end, to)
			const object = callee === undefined ? undefined : child(callee, "object")
			if (object !== undefined) {
				visit(object, scope)
			}
			args.forEach((a) => visit(a, scope))
			const [first] = args
			const last = args.at(-1)
			if ((to === "atom" || to === "antijoin" || to === "semijoin") && isUnboundRead(first)) {
				ms.appendLeft(first.end, ".bind({})")
			}
			if (to === "select" && args.length > 1 && first !== undefined && last !== undefined) {
				ms.overwrite(first.start, last.end, `${G}.and(${ms.slice(first.start, last.end)})`)
			}
			return true
		}
		if (
			direct &&
			[
				"count",
				"sum",
				"mean",
				"min",
				"max",
				"rest",
				"split",
				"splitLast",
				"tokens",
				"series"
			].includes(method)
		) {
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
				`${scope.query.paramsName}${IDENTIFIER.test(n) ? `.${n}` : `[${tsString(n)}]`}`
			)
			return true
		}
		gap(call, `rule.${method}`)
		return true
	}

	/** Visits a node: the first rule that handles it rewrites it, and otherwise its children are visited. */
	/**
	 * A closed relation's lookup by its key, as Next's constant relation states it: `R.has(v)` is
	 * `g.constantHas(R, { k: v })` and `R.at("c", v)` is `g.constantAt(R, { k: v }, (r) => r.c)`, `k` its one key.
	 */
	const constantLookup = (call: AstNode, scope: RuleScopeCtx | undefined): boolean => {
		const callee = child(call, "callee")
		const method = callee?.type === "MemberExpression" ? memberName(callee) : undefined
		const object = callee?.type === "MemberExpression" ? child(callee, "object") : undefined
		const relation = identName(object)
		const keys = relation === undefined ? undefined : project.closedKeysOf(file, relation)
		const [k] = keys ?? []
		const args = childList(call, "arguments")
		const [a0, a1] = args
		if (keys?.length !== 1 || k === undefined || relation === undefined) {
			return false
		}
		if (method === "has" && args.length === 1 && a0 !== undefined) {
			visit(a0, scope)
			ms.overwrite(
				call.start,
				call.end,
				`${G}.constantHas(${relation}, { ${keyText(k)}: ${slice(a0)} })`
			)
			return true
		}
		const column = stringValue(a0)
		if (
			method === "at" &&
			args.length === 2 &&
			a1 !== undefined &&
			column !== undefined &&
			IDENTIFIER.test(column)
		) {
			visit(a1, scope)
			ms.overwrite(
				call.start,
				call.end,
				`${G}.constantAt(${relation}, { ${keyText(k)}: ${slice(a1)} }, (r) => r.${column})`
			)
			return true
		}
		return false
	}

	const visit = (n: AstNode, scope: RuleScopeCtx | undefined): void => {
		if (handled.has(n) || n.type === "ImportDeclaration") {
			return
		}
		if (n.type === "VariableDeclarator" && paramRecords.some((r0) => r0.declarator === n)) {
			return
		}
		const recordRef =
			scope !== undefined && n.type === "Identifier" && isReference(n)
				? recordAt(identName(n) ?? "", n)
				: undefined
		if (scope !== undefined && recordRef !== undefined) {
			ms.overwrite(
				n.start,
				n.end,
				`{ ${recordRef.fields.map((f0) => `${keyText(f0.key)}: ${paramRead(scope, f0.name, typeTextOf(f0.type))}`).join(", ")} }`
			)
			recordRef.replaced += 1
			return
		}
		if (n.type === "VariableDeclarator" && paramConsts.some((pc) => pc.declarator === n)) {
			return
		}
		if (n.type === "Property" && pagedEntry(n, scope)) {
			return
		}
		if (n.type === "CallExpression" && ruleFactories.has(n)) {
			const links = queryChain(n)
			const fn = links?.[1] === undefined ? undefined : childList(links[1].call, "arguments")[0]
			const ctx: QueryCtx = {
				params: new Map(),
				paramsName: "p",
				usesParams: new Set(),
				clock: new Map(),
				head: [],
				headTypes: new Map(),
				outer: "",
				outerFields: new Set(),
				extras: new Set(),
				extraTypes: new Map(),
				conflict: false
			}
			if (fn !== undefined) {
				rewriteRule(fn, ctx)
			}
			if (fn === undefined || ctx.params.size > 0) {
				gap(n, "derived.parameters")
				return
			}
			ms.overwrite(n.start, fn.start, "")
			ms.overwrite(fn.end, n.end, "")
			return
		}
		if (n.type === "CallExpression" && constantLookup(n, scope)) {
			return
		}
		if (n.type === "CallExpression" && child(n, "callee")?.type === "Identifier") {
			const site = project.factorySite(file, n.start)
			if (site !== undefined && !site.paged) {
				rewriteFactoryCall(n, site, scope)
				return
			}
		}
		if (n.type === "VariableDeclarator") {
			const declared = identName(child(n, "id"))
			const factory = declared === undefined ? undefined : project.factoryOf(file, declared)
			const fn = child(n, "init")
			if (factory !== undefined && fn !== undefined) {
				rewriteFactory(fn, factory)
			}
			const childFactory = declared === undefined ? undefined : childFactories.get(declared)
			if (childFactory !== undefined && declared !== undefined) {
				ms.overwrite(childFactory.fn.start, childFactory.chain.start, "")
				childOuter.set(childFactory.chain, childFactory.param)
				childBindings.set(childFactory.chain, declared)
				childExtras.set(childFactory.chain, childFactory.extras)
				factoryNames.set(childFactory.chain, tsString(declared))
			}
		}
		if (n.type === "VariableDeclarator") {
			const id = identName(child(n, "id"))
			let init = child(n, "init")
			while (
				init !== undefined &&
				(init.type === "TSAsExpression" || init.type === "TSSatisfiesExpression")
			) {
				init = child(init, "expression")
			}
			if (id !== undefined && init?.type === "ObjectExpression" && project.isWorkload(file, id)) {
				workloadEntries(init, scope)
				return
			}
		}
		if (
			scope !== undefined &&
			(n.type === "Identifier" || (n.type === "Property" && Reflect.get(n, "shorthand") === true))
		) {
			const ref = n.type === "Property" ? child(n, "value") : n
			const id = identName(ref)
			const pc = id === undefined || ref === undefined ? undefined : paramConstAt(id, ref)
			if (
				ref !== undefined &&
				pc !== undefined &&
				!pc.helper &&
				(n.type === "Property" ? parents.get(n)?.type === "ObjectExpression" : isReference(n))
			) {
				const read = paramRead(scope, pc.name, paramTypeText(pc))
				ms.overwrite(n.start, n.end, n.type === "Property" ? `${id ?? ""}: ${read}` : read)
				pc.replaced += 1
				return
			}
		}
		const helperCallee = n.type === "CallExpression" ? child(n, "callee") : undefined
		const helperId = identName(helperCallee)
		const helper =
			scope === undefined || helperId === undefined || helperCallee === undefined
				? undefined
				: paramConstAt(helperId, helperCallee)
		if (scope !== undefined && helper?.helper === true && childList(n, "arguments").length === 0) {
			ms.overwrite(n.start, n.end, paramRead(scope, helper.name, paramTypeText(helper)))
			helper.replaced += 1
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
				const based = baseChain(n)
				if (based !== undefined) {
					rewriteBaseChain(n, based.base, based.links)
					return
				}
				const cs = changeSetChain(n)
				if (cs !== undefined) {
					rewriteChangeSet(n, cs)
					return
				}
				if (scope !== undefined && rewriteRuleCall(n, scope)) {
					return
				}
			}
		}
		const extra =
			scope !== undefined && n.type === "Identifier" && isReference(n) ? identName(n) : undefined
		if (scope !== undefined && extra !== undefined && scope.query.extras.has(extra)) {
			const parent = parents.get(n)
			const grand = parent === undefined ? undefined : parents.get(parent)
			const call0 = grand === undefined ? undefined : parents.get(grand)
			const column =
				parent?.type === "Property" && child(parent, "value") === n
					? (identName(child(parent, "key")) ?? stringValue(child(parent, "key")))
					: undefined
			const source0 =
				call0?.type === "CallExpression" &&
				["match", "atom", "not", "exists"].includes(memberName(child(call0, "callee")) ?? "")
					? childList(call0, "arguments")[0]
					: undefined
			const sibling =
				parent?.type === "CallExpression"
					? childList(parent, "arguments").find(
							(a) => a !== n && scope.varTypes.has(identName(a) ?? "")
						)
					: undefined
			const type =
				column !== undefined && source0 !== undefined
					? `${original(source0)}.heading.${column}`
					: sibling === undefined
						? undefined
						: scope.varTypes.get(identName(sibling) ?? "")
			if (type !== undefined) {
				scope.query.extraTypes.set(
					extra,
					(scope.query.extraTypes.get(extra) ?? new Set()).add(type)
				)
			}
			scope.query.usesParams.add(scope.fn)
			ms.overwrite(n.start, n.end, `${scope.query.paramsName}.${extra}`)
			return
		}
		const outerRow =
			scope === undefined || n.type !== "MemberExpression"
				? undefined
				: identName(child(n, "object"))
		const outerField = memberName(n)
		if (
			scope !== undefined &&
			outerRow !== undefined &&
			outerField !== undefined &&
			outerRow === scope.query.outer
		) {
			scope.query.outerFields.add(outerField)
			scope.query.usesParams.add(scope.fn)
			ms.overwrite(n.start, n.end, `${scope.query.paramsName}.${outerField}`)
			return
		}
		if (n.type === "MemberExpression" && memberName(n) === "fields") {
			const of = identName(child(n, "object"))
			const property = child(n, "property")
			if (
				of !== undefined &&
				property !== undefined &&
				(relations.has(of) || project.kindOf(file, of) === "relation")
			) {
				ms.overwrite(property.start, property.end, "heading")
				return
			}
		}
		if (n.type === "MemberExpression" && gPath(n)?.join(".") === "instant") {
			ms.overwrite(n.start, n.end, `${G}.transactionTime(${G}.timestamp)`)
			return
		}
		const renamedMember =
			n.type === "MemberExpression" ? MEMBER_RENAMES.get(gPath(n)?.join(".") ?? "") : undefined
		if (renamedMember !== undefined) {
			ms.overwrite(n.start, n.end, `${G}.${renamedMember}`)
			return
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
		const tagCallee = n.type === "CallExpression" ? child(n, "callee") : undefined
		const tagOf =
			tagCallee?.type === "MemberExpression" && memberName(tagCallee) === "tag"
				? identName(child(tagCallee, "object"))
				: undefined
		const [tagged] = n.type === "CallExpression" ? childList(n, "arguments") : []
		if (tagOf !== undefined && tagged !== undefined && project.isNamedType(file, tagOf)) {
			visit(tagged, scope)
			ms.overwrite(n.start, n.end, `${G}.sumTag(${slice(tagged)})`)
			return
		}
		const digestOf =
			tagCallee?.type === "MemberExpression" && memberName(tagCallee) === "digest"
				? identName(child(tagCallee, "object"))
				: undefined
		if (digestOf !== undefined && tagged !== undefined && project.isNamedType(file, digestOf)) {
			if (project.sumHoldsRange(file, digestOf)) {
				gap(n, "Sum.digest.range")
				return
			}
			visit(tagged, scope)
			ms.overwrite(n.start, n.end, `${G}.sumDigest(${slice(tagged)})`)
			return
		}
		const aliased =
			n.type === "Identifier" && isReference(n) ? aliasLocal(identName(n) ?? "") : undefined
		if (aliased !== undefined) {
			ms.overwrite(n.start, n.end, aliased)
			return
		}
		const enumRead =
			n.type === "MemberExpression" && memberName(n) === "handles" ? child(n, "object") : undefined
		const enumMember = child(n, "property")
		if (enumRead !== undefined && enumMember !== undefined && isEnum(enumRead)) {
			ms.overwrite(enumMember.start, enumMember.end, "values")
			visit(enumRead, scope)
			return
		}
		const memberCallee = n.type === "CallExpression" ? child(n, "callee") : undefined
		const member = memberCallee?.type === "MemberExpression" ? memberName(memberCallee) : undefined
		const memberArgs = n.type === "CallExpression" ? childList(n, "arguments") : []
		const [lead, fields] = memberArgs
		const named = stringValue(lead)
		const owner = memberCallee === undefined ? undefined : child(memberCallee, "object")
		if (
			member === "make" &&
			memberArgs.length === 2 &&
			named !== undefined &&
			lead !== undefined &&
			fields !== undefined &&
			owner !== undefined
		) {
			visit(owner, scope)
			visit(fields, scope)
			ms.overwrite(lead.start, fields.start, "")
			ms.appendLeft(
				memberCallee?.end ?? n.start,
				IDENTIFIER.test(named) ? `.${named}` : `[${tsString(named)}]`
			)
			return
		}
		if (
			member === "handle" &&
			memberArgs.length === 1 &&
			named !== undefined &&
			owner !== undefined &&
			isEnum(owner)
		) {
			visit(owner, scope)
			ms.overwrite(
				owner.end,
				n.end,
				IDENTIFIER.test(named) ? `.value.${named}` : `.value[${tsString(named)}]`
			)
			return
		}
		if (n.type === "TSType") {
			const written = typeText(original(n))
			if (written !== original(n)) {
				ms.overwrite(n.start, n.end, written)
			}
			return
		}
		for (const c of childrenOf(n)) {
			visit(c, scope)
		}
	}

	/** Whether a node names a v1 enumeration (`g.closed.ordered`, `g.closed.unordered`), through imports. */
	const isEnum = (n: AstNode | undefined): boolean => {
		const owner = identName(n)
		return owner !== undefined && project.enumValuesOf(file, owner) !== undefined
	}

	/**
	 * A type written in v1's vocabulary in Next's: a sum's host value (`g.VariantValueOf<typeof X.arms>`) is
	 * `g.SumValueOf<typeof X>`, and an enumeration's names (`typeof Kind.handles`) are `typeof Kind.values`.
	 */
	const typeText = (text: string): string =>
		text
			.split(`${G}.VariantValueOf<typeof `)
			.map((part, i) => (i === 0 ? part : part.replace(ARMS_OF, "$1>")))
			.join(`${G}.SumValueOf<typeof `)
			.replace(HANDLES_OF, (whole, owner: string) =>
				project.enumValuesOf(file, owner) === undefined ? whole : `typeof ${owner}.values`
			)

	/**
	 * The name this module reads the layer a name aliases by (project.ts aliasOf): its own binding where it declares or
	 * imports it, else an import of it the rewrite adds (relationImports).
	 */
	const aliasLocal = (name: string): string | undefined => {
		const target = name === "" ? undefined : project.aliasOf(file, name)
		return target === undefined ? undefined : relationLocal(target)
	}

	plan()
	declareGroups()
	visit(program, undefined)
	for (const record of paramRecords) {
		const declaration = parents.get(record.declarator)
		const exported = declaration === undefined ? undefined : parents.get(declaration)
		if (
			record.replaced === record.refs &&
			declaration?.type === "VariableDeclaration" &&
			childList(declaration, "declarations").length === 1 &&
			exported?.type !== "ExportNamedDeclaration"
		) {
			const doc: unknown = Reflect.get(declaration, "docStart")
			const start = typeof doc === "number" ? doc : declaration.start
			const lineStart = source.lastIndexOf("\n", start - 1) + 1
			ms.remove(
				source.slice(lineStart, start).trim() === "" ? lineStart : start,
				source.startsWith("\n", declaration.end) ? declaration.end + 1 : declaration.end
			)
		} else {
			childrenOf(record.declarator).forEach((c) => visit(c, undefined))
		}
	}
	for (const [name, read] of childReads) {
		const sites = childTypes.get(name) ?? []
		const typed = [...read.query.outerFields].map((field) => {
			const types = new Set(sites.map((site) => site.get(field)?.()))
			const [only, ...more] = [...types]
			return [
				field,
				only !== undefined && more.length === 0
					? only
					: `${gapName("nest.outer_type", awaitsOf("nest.outer_type"))}()`
			] as const
		})
		typed.forEach(([field, t]) => {
			if (t.startsWith("__v1_")) {
				gaps.push({
					construct: `nest.outer_type.${field}`,
					awaits: awaitsOf("nest.outer_type"),
					line: lineOf(read.headEnd)
				})
			}
		})
		const constantsTyped = [...read.query.extras].map((e) => {
			const [type, ...more] = [...(read.query.extraTypes.get(e) ?? [])]
			return [
				e,
				type !== undefined && more.length === 0
					? type
					: `${gapName("nest.constant_type", awaitsOf("nest.constant_type"))}()`
			] as const
		})
		const entries = [...typed, ...constantsTyped, ...read.query.params]
			.map(([k, t]) => `${keyText(k)}: ${t}`)
			.join(", ")
		if (entries !== "") {
			ms.appendLeft(read.headEnd, `.params({ ${entries} })`)
		}
	}
	for (const [factory, calls] of specialized) {
		let refs = 0
		const count = (n: AstNode): void => {
			if (identName(n) === factory && isReference(n)) {
				refs += 1
			}
			childrenOf(n).forEach(count)
		}
		count(program)
		const declarator = [...parents].find(
			([n, p]) =>
				p.type === "VariableDeclarator" && child(p, "id") === n && identName(n) === factory
		)?.[1]
		const statement = declarator === undefined ? undefined : parents.get(declarator)
		if (
			refs === calls &&
			statement?.type === "VariableDeclaration" &&
			childList(statement, "declarations").length === 1
		) {
			const doc: unknown = Reflect.get(statement, "docStart")
			ms.remove(
				typeof doc === "number" ? doc : statement.start,
				source.startsWith("\n", statement.end) ? statement.end + 1 : statement.end
			)
		}
	}
	for (const group of project.movedFrom(file)) {
		for (const moved of group.moved) {
			ms.remove(moved.start, source.startsWith("\n", moved.end) ? moved.end + 1 : moved.end)
			importFrom(group.module, moved.names, "import")
			if (moved.exported) {
				importFrom(group.module, moved.names, "export")
			}
		}
	}
	for (const pc of paramConsts) {
		if (inGap(pc.declarator)) {
			continue
		}
		const init = child(pc.declarator, "init")
		const declaration = parents.get(pc.declarator)
		const exported = declaration === undefined ? undefined : parents.get(declaration)
		if (
			pc.replaced === pc.refs &&
			declaration?.type === "VariableDeclaration" &&
			childList(declaration, "declarations").length === 1 &&
			exported?.type !== "ExportNamedDeclaration"
		) {
			const doc: unknown = Reflect.get(declaration, "docStart")
			const start = typeof doc === "number" ? doc : declaration.start
			const lineStart = source.lastIndexOf("\n", start - 1) + 1
			const end = source.startsWith("\n", declaration.end) ? declaration.end + 1 : declaration.end
			ms.remove(
				source.slice(lineStart, start).trim() === "" ? lineStart : start,
				source.startsWith("\n", end) ? end + 1 : end
			)
		} else if (init !== undefined) {
			gap(init, "g.param")
		}
	}
	for (const m of source.matchAll(LAW_PARAMETER)) {
		const [whole, namespace, declared] = m
		if (namespace !== undefined && ns.has(namespace)) {
			ms.overwrite(m.index, m.index + whole.length, declared ?? "unknown")
		}
	}
	for (const stmt of childList(program, "body")) {
		const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
		const declarators =
			declaration?.type === "VariableDeclaration" ? childList(declaration, "declarations") : []
		const [d] = declarators
		const id = identName(d === undefined ? undefined : child(d, "id"))
		if (declarators.length === 1 && id !== undefined && project.aliasOf(file, id) !== undefined) {
			const doc: unknown = Reflect.get(stmt, "docStart")
			const trailing = source.startsWith("\n\n", stmt.end)
				? 2
				: source.startsWith("\n", stmt.end)
					? 1
					: 0
			ms.overwrite(typeof doc === "number" ? doc : stmt.start, stmt.end + trailing, "")
		}
		if (stmt.type === "ImportDeclaration") {
			const specifiers = childList(stmt, "specifiers")
			const alias = specifiers.filter(
				(x) =>
					x.type === "ImportSpecifier" &&
					project.aliasOf(file, identName(child(x, "local")) ?? "") !== undefined
			)
			if (alias.length > 0 && alias.length === specifiers.length) {
				ms.overwrite(stmt.start, stmt.end, "")
			} else {
				alias.forEach((x) => {
					const after = source.slice(x.end).match(LEADING_COMMA)?.[0] ?? ""
					ms.overwrite(x.start, x.end + after.length, "")
				})
			}
		}
	}
	const lastImport = childList(program, "body")
		.filter((x) => x.type === "ImportDeclaration")
		.at(-1)
	if (relationImports.size > 0) {
		const lines = [...relationImports].map(
			([from, names]) =>
				`import { ${[...names].map(([local, b]) => (local === b ? b : `${b} as ${local}`)).join(", ")} } from ${tsString(from)}`
		)
		ms.appendLeft(lastImport?.end ?? 0, `\n${lines.join("\n")}`)
	}
	return { code: ms.toString(), gaps, changed: ms.hasChanged() }
}
