import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { sameContent, withoutSourceLocs } from "#compiler/core/canonical.ts"
import {
	type CompileError,
	crossInstallation,
	type UnstatedSpelling,
	malformedDescription,
	ruleRefused
} from "#compiler/core/errors.ts"
import { type FunctionDigest, functionDigest } from "#compiler/core/fingerprint.ts"
import {
	type DeclaredName,
	DeclaredNamespace,
	type Identity,
	identifierOf,
	identity,
	internalsSchema,
	parseSchemaName
} from "#compiler/core/identity.ts"
import { type SourceLoc, labeledChildLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	bareDesc,
	type FieldDesc,
	type FunctionDesc,
	type FunctionTypeDesc,
	type HeadingDesc,
	type SchemaDesc,
	signatureKindOf,
	type UnsignedKind
} from "#compiler/ir/desc.ts"
import { lex, type Token } from "#compiler/sql/lexer.ts"

/**
 * A declared function as ownership admitted it: its declared name, parsed; the level that declares it, whose
 * PostgreSQL schema it installs in; its identity at the naming door; its Description; and the digest of its
 * Description, which a call of it carries (core/fingerprint.ts FunctionDigest).
 */
export interface OwnedFunction {
	readonly name: DeclaredName
	readonly level: number
	readonly named: Identity<"declaredFunction">
	readonly desc: FunctionDesc
	readonly definition: FunctionDigest
}

/**
 * Whether a declared function's signature takes a field of this type: a value of a base type PostgreSQL passes as it
 * is, a closed id, passed as its code, which the call casts to its roster's domain where it reads the function's value,
 * a digest, passed as its bytea, which the call casts to the installation's digest domain where it reads the value, so
 * the domain's CHECK holds its 32 octets, or a domain or a refined text over one; or a variant, passed as its
 * composite, which the call casts to the variant's domain where it reads the function's value, so the domain's CHECK
 * holds its arm whole; never money, whose text is the session's locale's, an exact value of any size, whose integers or
 * scale only a stored column's CHECK holds and no cast of a function's value checks, a computed numeric's bound, which
 * no function's body is held to, bytes, a set, a range, a vector or a search document.
 */
const signatureType = (t: FieldDesc): boolean =>
	t.kind === "domain" ? signatureType(t.base) : signatureTakes[signatureKindOf(t)]

/**
 * Whether a signature takes a value of each kind, total over FieldDesc's kinds and money (signatureKindOf), so a new
 * kind states it where it is added; its type makes each entry the roster's word (ir/desc.ts unsignedKinds), false for
 * a kind the roster names and true for any other, so ownership and the types (types/fields/field.ts Unsigned) read one
 * list. A domain is read through its base (signatureType).
 */
const signatureTakes: {
	readonly [K in Exclude<FieldDesc["kind"], "domain"> | "money"]: K extends UnsignedKind
		? false
		: true
} = {
	pg: true,
	numeric: true,
	uuid: true,
	text: true,
	closedId: true,
	sha256: true,
	variant: true,
	exact: false,
	computedNumeric: false,
	pattern: false,
	callPattern: false,
	bytea: false,
	refinedBytea: false,
	range: false,
	bit: false,
	vector: false,
	search: false,
	money: false
}

/** The fields an argument or a result's type reads: its value's type, or each field's of its heading, a heading a
 * field holds rows or a row of among them. */
const typesOf = (t: FunctionTypeDesc): ReadonlyArray<FieldDesc> =>
	t.kind === "value" ? [t.type] : t.heading.flatMap((f) => typesOf(f.type))

/** The headings a type names: the heading it is rows or a row of, then each heading a field of that one names. */
const headingsOf = (t: FunctionTypeDesc): ReadonlyArray<HeadingDesc> =>
	t.kind === "value" ? [] : [t.heading, ...t.heading.flatMap((f) => headingsOf(f.type))]

/**
 * Whether a signature's type is a closed id of a subset of its roster, through its domains: a value of a subset comes
 * from a value of that subset (ir/scalar.ts subsetWithin), and no function's body is one, since the call casts its
 * value to the roster's domain alone, so a function's closed id is of its whole roster. A variant's arm field of a
 * subset is its domain's, which the call casts the function's value to (physical/ddl/variants.ts).
 */
const subsetId = (t: FieldDesc): boolean => {
	const bare = bareDesc(t)
	return bare.kind === "closedId" && bare.only !== undefined
}

/** The refusal of a signature over a type no declared function takes (signatureType), as the types name it. */
const signatureRefused = (loc: SourceLoc): CompileError =>
	ruleRefused(
		loc,
		"a declared function takes and returns values of a base type, a closed id, a digest, a domain or a refined text over one, or a variant: no serial, money, exact value, numeric.within bound, pattern, bytes, set, range, vector or search document"
	)

/**
 * The refusal of a call graph that breaks its rule, at the caller `fn`: a call of a function no level declares, of one
 * another level declares, whose schema the caller's search_path does not name, or a cycle back to the caller, which no
 * order of creation lets every SQL body find its callees standing.
 */
const callRefused = (fn: FunctionDesc, what: string): CompileError =>
	malformedDescription(fn.loc, `the calls of function ${fn.name} as ${what}`)

/** The first cycle through `start` among the calls of `functions`, as the names along it; none where there is none. */
const cycleThrough = (
	start: string,
	functions: Readonly<Record<string, OwnedFunction>>
): ReadonlyArray<string> | undefined => {
	const seen = new Set<string>()
	const walk = (name: string, path: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
		for (const callee of functions[name]?.desc.calls ?? []) {
			if (callee === start) {
				return [...path, callee]
			}
			if (!seen.has(callee)) {
				seen.add(callee)
				const found = walk(callee, [...path, callee])
				if (found !== undefined) {
					return found
				}
			}
		}
		return undefined
	}
	return walk(start, [start])
}

/**
 * Each function's calls held to the call graph's rule (callRefused): every callee declared at the caller's own level,
 * and no cycle.
 */
const callsHeld = (
	functions: Readonly<Record<string, OwnedFunction>>
): Result.Result<Readonly<Record<string, OwnedFunction>>, CompileError> => {
	for (const fn of Object.values(functions)) {
		for (const callee of fn.desc.calls) {
			const called = functions[callee]
			if (called === undefined) {
				return Result.err(
					callRefused(
						fn.desc,
						`calls of declared functions; it calls ${callee}, which no level declares`
					)
				)
			}
			if (called.level !== fn.level) {
				return Result.err(
					callRefused(
						fn.desc,
						`calls of its own level's functions, whose schema its search_path names; it calls ${callee}, which another level declares`
					)
				)
			}
		}
		const cycle = cycleThrough(fn.name, functions)
		if (cycle !== undefined) {
			return Result.err(callRefused(fn.desc, `a call graph of no cycle; ${cycle.join(" calls ")}`))
		}
	}
	return Result.ok(functions)
}

/** The headings a declared function's signature names, each once a use: those its arguments and its result are rows
 * or a row of, and every heading a field of one of them names. */
const signatureHeadings = (fn: FunctionDesc): ReadonlyArray<HeadingDesc> =>
	[...fn.args.map((a) => a.type), fn.returns].flatMap(headingsOf)

/**
 * Each function's body held to the row types its level holds for it: every heading it names is one its own signature
 * names (signatureHeadings), a heading a field of its arguments' or its result's holds among them, or a callee's
 * signature does, each of its own level (callsHeld), whose row types the installation creates before the function. A
 * heading no signature of the function's reach names may stand in no schema of its level, or stand there for another
 * function alone and go with it, so naming one is refused.
 */
const bodiesHeld = (
	functions: Readonly<Record<string, OwnedFunction>>
): Result.Result<Readonly<Record<string, OwnedFunction>>, CompileError> => {
	for (const fn of Object.values(functions)) {
		const held = [
			...signatureHeadings(fn.desc),
			...fn.desc.calls.flatMap((callee) =>
				signatureHeadings(
					defined(functions[callee], `the function ${callee} ${fn.name} calls`).desc
				)
			)
		]
		for (const placeholder of fn.desc.body.named) {
			if (placeholder.kind === "spelling") {
				continue
			}
			const { rowType } = placeholder
			if (!held.some((h) => sameContent(h, rowType))) {
				return Result.err(
					malformedDescription(
						fn.desc.loc,
						`the row types function ${fn.name}'s body names as those of the headings its own signature or its callees' names; it names the row type of fields ${rowType.map((f) => f.name).join(", ")}, which none of them does`
					)
				)
			}
		}
	}
	return Result.ok(functions)
}

/** A body's text as PostgreSQL's scanner reads it, each placeholder a number on a line of its own, which names nothing,
 * qualifies nothing and ends any line comment before it. */
const bodyTokens = (fn: FunctionDesc): ReadonlyArray<Token> =>
	lex([fn.body.text, ...fn.body.named.map((n) => n.text)].join("\n0\n")).tokens

/** A token a name is: a word or a quoted identifier. */
type NameToken = Extract<Token, { readonly kind: "word" | "quotedIdent" }>

const isName = (t: Token): t is NameToken => t.kind === "word" || t.kind === "quotedIdent"

/** A name as PostgreSQL names by it: an unquoted word folded to lower case, a quoted one as it stands. */
const nameOf = (t: NameToken): string => (t.kind === "word" ? t.text.toLowerCase() : t.text)

const isPunct = (t: Token, text: string): boolean => t.kind === "punct" && t.text === text

const isWord = (t: Token, upper: string): boolean => t.kind === "word" && t.upper === upper

/** The edge of a body's text, before its first token and after its last: punctuation of no text, which names nothing. */
const edge: Token = { kind: "punct", text: "", start: -1 }

/** The token at `i` of `tokens`, the edge past either end. */
const tokenAt = (tokens: ReadonlyArray<Token>, i: number): Token => tokens[i] ?? edge

/**
 * The names a body binds, which a name in it may be qualified by: the function's own name and its arguments'; each
 * alias written after AS; each loop variable after FOR or FOREACH; each block label, `<<label>>`; and each variable a
 * PL/pgSQL DECLARE section declares, the first name of each of its declarations. A name a qualifier follows is no
 * binding (CAST(x AS s.t)): a binding is one name.
 */
const bodyBinders = (fn: FunctionDesc, tokens: ReadonlyArray<Token>): ReadonlySet<string> => {
	const out = new Set<string>([fn.name.toLowerCase(), ...fn.args.map((a) => a.name.toLowerCase())])
	let declaring = false
	let expect = false
	for (const [i, t] of tokens.entries()) {
		const prior = tokenAt(tokens, i - 1)
		if (
			isName(t) &&
			!isPunct(tokenAt(tokens, i + 1), ".") &&
			(isWord(prior, "AS") ||
				((isWord(prior, "FOR") || isWord(prior, "FOREACH")) &&
					isWord(tokenAt(tokens, i + 1), "IN")) ||
				(prior.kind === "operator" &&
					prior.text === "<<" &&
					tokenAt(tokens, i + 1).kind === "operator" &&
					tokenAt(tokens, i + 1).text === ">>") ||
				(declaring && expect))
		) {
			out.add(nameOf(t))
		}
		expect = false
		if (isWord(t, "DECLARE")) {
			declaring = true
			expect = true
		} else if (isWord(t, "BEGIN")) {
			declaring = false
		} else if (declaring && isPunct(t, ";")) {
			expect = true
		}
	}
	return out
}

/**
 * The schemas a body of an installation of `levels` may qualify a name by: pg_catalog, each level's schema and the
 * installation's internals schema (core/identity.ts internalsSchema), the schemas its functions' pinned search_path and
 * its own objects stand in.
 */
const ownSchemas = (levels: NonEmptyReadonlyArray<SchemaDesc>): ReadonlySet<string> => {
	const out = new Set<string>(["pg_catalog"])
	for (const [i, level] of levels.entries()) {
		const parsed = parseSchemaName(level.name)
		if (parsed.ok) {
			const ident = identifierOf(identity.schema(parsed.value))
			out.add(ident)
			if (i === 0) {
				out.add(internalsSchema(ident))
			}
		}
	}
	return out
}

/**
 * The spelling by which a body would run SQL its own text does not state, or read names its pinned search_path does
 * not resolve, at the token `t` followed by `next`, or `stated` where `t` is none: EXECUTE, whose SQL is a text; DO before
 * a string, a block whose text is one; CREATE, an object whose body is one; search_path, as a word or a string
 * (SET, RESET, set_config), which moves where its unqualified names resolve; UESCAPE, which spells an identifier the
 * parser reads past the scanner.
 */
const unstatedSql = (t: Token, next: Token): UnstatedSpelling | "stated" => {
	if (t.kind === "string" && t.text.toLowerCase() === "search_path") {
		return "search_path"
	}
	if (t.kind !== "word") {
		return "stated"
	}
	switch (t.upper) {
		case "EXECUTE":
			return "EXECUTE"
		case "CREATE":
			return "CREATE"
		case "UESCAPE":
			return "UESCAPE"
		case "SEARCH_PATH":
			return "search_path"
		case "DO":
			return next.kind === "string" || next.kind === "dollar" ? "DO" : "stated"
		default:
			return "stated"
	}
}

/**
 * Each function's body held to its installation (CrossInstallation): every name it qualifies, the first name of each
 * dotted chain, is pg_catalog, a schema of its installation (ownSchemas) or a name the body binds (bodyBinders), so no
 * body names a relation, a view, a function or a type of another installation; and it runs no SQL its text does not
 * state, nor moves its search_path (unstatedSql). The database holds a body to the same bound as it runs: its function owner holds no privilege on
 * any table or view, and PUBLIC executes no installation's functions (physical/ddl/functions.ts).
 */
const bodiesOwn = (
	levels: NonEmptyReadonlyArray<SchemaDesc>,
	functions: Readonly<Record<string, OwnedFunction>>
): Result.Result<Readonly<Record<string, OwnedFunction>>, CompileError> => {
	const own = ownSchemas(levels)
	const installation = levels[0].name
	for (const fn of Object.values(functions)) {
		const tokens = bodyTokens(fn.desc)
		const binders = bodyBinders(fn.desc, tokens)
		const at = labeledChildLoc(fn.desc.loc, "body", `function ${fn.desc.name} body`)
		for (const [i, t] of tokens.entries()) {
			const unstated = unstatedSql(t, tokenAt(tokens, i + 1))
			if (unstated !== "stated") {
				return Result.err(
					crossInstallation(at, installation, {
						kind: "dynamic",
						fn: fn.desc.name,
						by: unstated
					})
				)
			}
			if (
				isName(t) &&
				isPunct(tokenAt(tokens, i + 1), ".") &&
				!isPunct(tokenAt(tokens, i - 1), ".") &&
				!own.has(nameOf(t)) &&
				!binders.has(nameOf(t))
			) {
				return Result.err(
					crossInstallation(at, installation, {
						kind: "schema",
						schema: nameOf(t),
						fn: fn.desc.name
					})
				)
			}
		}
	}
	return Result.ok(functions)
}

/**
 * Each function the levels declare, by name: one namespace across every level, since a call names a function by its
 * declaration alone, each name parsed by the declared-name rule (IdentifierCollision for two whose conversions agree),
 * each argument's and its result's types ones a signature takes, its calls those of its own level's functions in a call
 * graph of no cycle (callsHeld), and every heading its body names one its signature or a callee's takes or returns
 * (bodiesHeld). A function's level is the one that declares it.
 */
export const ownFunctions = (
	levels: NonEmptyReadonlyArray<SchemaDesc>
): Result.Result<Readonly<Record<string, OwnedFunction>>, CompileError> => {
	const names = DeclaredNamespace.of("function")
	const out: Record<string, OwnedFunction> = {}
	for (const [level, schema] of levels.entries()) {
		for (const fn of schema.functions ?? []) {
			const name = names.declare(fn.name, "function", fn.loc)
			if (!name.ok) {
				return name
			}
			const typed: ReadonlyArray<readonly [string, FunctionTypeDesc]> = [
				...fn.args.map((a) => [a.name, a.type] as const),
				["result", fn.returns]
			]
			for (const [at, t] of typed) {
				const loc = labeledChildLoc(fn.loc, at, `function ${fn.name} ${at}`)
				if (!typesOf(t).every(signatureType)) {
					return Result.err(signatureRefused(loc))
				}
				if (typesOf(t).some(subsetId)) {
					return Result.err(
						ruleRefused(
							loc,
							"a declared function's closed id is of its whole roster: no function's body is a value of a subset"
						)
					)
				}
			}
			out[name.value] = {
				name: name.value,
				level,
				named: identity.declaredFunction(name.value),
				desc: fn,
				definition: functionDigest(fn, withoutSourceLocs)
			}
		}
	}
	return Result.flatMap(Result.flatMap(callsHeld(out), bodiesHeld), (held) =>
		bodiesOwn(levels, held)
	)
}

/** A level's functions in canonical order, by name: what its canonical Description holds. */
export const canonicalFunctions = (schema: SchemaDesc): ReadonlyArray<FunctionDesc> =>
	(schema.functions ?? []).toSorted((a, b) => compareStrings(a.name, b.name))
