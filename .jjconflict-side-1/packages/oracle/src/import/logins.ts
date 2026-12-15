import type {
	Attribute,
	Change,
	Claims,
	Endpoint,
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	Expr,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	LoginRole,
	Param,
	Policy,
	Principal,
	Query,
	ReadBack,
	Route,
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	Type,
	UpdateProgram
} from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Option } from "effect"
import { canonicalText, type Named, typeOf } from "#oracle/import/expr.ts"
=======
	Stratum,
	Type,
	UpdateProgram
} from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Option, Order, Result } from "effect"
import { type Clock, canonicalText, type Named, typeOf } from "#oracle/import/expr.ts"
import { type Grant, policiesOfGrants } from "#oracle/import/grants.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
import {
	approximate,
	at,
	entriesAt,
	type Gather,
	gap,
	isUndefined,
	kindOf,
	listAt,
	numberText,
	textAt,
	textsAt,
	within
} from "#oracle/import/read.ts"
import type { Json } from "#oracle/json.ts"
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { isArray, isObject } from "#oracle/json.ts"
=======
import { canonical, isArray, isObject, jsonNull, jsonObject } from "#oracle/json.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

/** A declaration as the import builds it, with the relations it reads (to leave it out after them). */
export interface Built<T> {
	readonly declaration: string
	readonly value: T
	readonly reads: ReadonlyArray<string>
}

/** Each relation's attributes and their types, by relation name (and each relation parameter's, by its key). */
export type Headings = Map<string, ReadonlyMap<string, Type>>

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A translated body of rules: the relational expression, and the relations it reads. */
interface Body {
	readonly body: Query["body"]
	readonly reads: ReadonlyArray<string>
=======
/** A translated body of rules: the relational expression, the relations it reads, and the gates over claims it states. */
interface Body {
	readonly body: Query["body"]
	readonly reads: ReadonlyArray<string>
	readonly gates: ReadonlyArray<Expr>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
}

/** What the login import reads of the schema import. */
interface SchemaImport {
	readonly top: Gather
	readonly named: Named
	readonly headings: Headings
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	/**
	 * Each base relation's attributes the engine fills, never its caller (a stamp, a computed attribute, a position,
	 * transaction time): a caller's rows of the relation leave each out, as v1's host rows leave out every instant.
	 */
	readonly filled: ReadonlyMap<string, ReadonlySet<string>>
	/** The v1 relations of kind "closed", each an enumerated type in v2, whose labels every reader's client holds. */
	readonly enumerated: ReadonlySet<string>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	/** The headings key of a relation parameter. */
	readonly paramKey: (name: string) => string
	/**
	 * A program's rules translated: `owner` names the relations its inline queries are lifted to, `headings` holds its
	 * relation parameters' beside every relation's, `clock` its parameters bound to the database's clock.
	 */
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly body: (
		g: Gather,
		owner: string,
		headings: Headings,
		clock: ReadonlySet<string>,
		query: Json
	) => Body
}

=======
	readonly body: (g: Gather, owner: string, headings: Headings, clock: Clock, query: Json) => Body
}

/** A set of gates by their canonical texts, so two changes' gates compare as sets. */
const gateKey = (gates: ReadonlyArray<Expr>): string =>
	Arr.join(Arr.sort(Arr.map(gates, canonicalText), Order.String), "\n")

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
/** The access and program declarations of every login, each built with what it reads. */
interface Logins {
	readonly claims: ReadonlyArray<Built<Claims>>
	readonly principals: ReadonlyArray<Built<Principal>>
	readonly policies: ReadonlyArray<Built<Policy>>
	readonly queries: ReadonlyArray<Built<Query>>
	readonly updatePrograms: ReadonlyArray<Built<UpdateProgram>>
	readonly loginRoles: ReadonlyArray<Built<LoginRole>>
	readonly endpoints: ReadonlyArray<Built<Endpoint>>
}

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A program's parameters, read off its parameter leaves (a relation parameter's off its source), each once. */
export const paramsOf = (
	g: Gather,
	named: Named,
	clock: ReadonlySet<string>,
=======
/**
 * A program's parameters, read off its parameter leaves (a relation parameter's off its source), each once. A leaf
 * of an inline query its match binds (`bind`) is that binding's, never the program's: the binding's own leaves are.
 */
/**
 * The heading a bound query states for its relation parameter `name` where a rule reads it, or where it passes it on to
 * a query of its own that does, so a reader passing its own relation parameter on (`.bind({ clauses: p.clauses })`)
 * declares it at that heading; JSON's null where none reads it.
 */
const calleeHeading = (node: Json, name: string): Json => {
	const none: Json = jsonNull
	if (isArray(node)) {
		return Arr.reduce(node.items, none, (found: Json, item): Json =>
			isObject(found) ? found : calleeHeading(item, name)
		)
	}
	if (!isObject(node)) {
		return jsonNull
	}
	if (kindOf(node) === "param" && textAt(node, "name") === name && isObject(at(node, "heading"))) {
		return at(node, "heading")
	}
	const bind = at(node, "bind")
	const passed = isObject(bind)
		? Arr.reduce(Arr.fromIterable(bind.members), none, (found: Json, [key, value]): Json =>
				isObject(found) || kindOf(value) !== "relationParam" || textAt(value, "name") !== name
					? found
					: calleeHeading(at(node, "query"), key)
			)
		: none
	if (isObject(passed)) {
		return passed
	}
	return Arr.reduce(Arr.fromIterable(node.members.values()), none, (found: Json, value): Json =>
		isObject(found) ? found : calleeHeading(value, name)
	)
}

export const paramsOf = (
	g: Gather,
	named: Named,
	clock: Clock,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	program: Json
): ReadonlyArray<{ readonly param: Param; readonly heading: ReadonlyArray<Attribute> }> => {
	const found = new Map<
		string,
		{ readonly param: Param; readonly heading: ReadonlyArray<Attribute>; readonly stated: string }
	>()
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const walk = (node: Json): void => {
		if (isArray(node)) {
			for (const item of node.items) {
				walk(item)
=======
	const walk = (node: Json, bound: ReadonlySet<string>): void => {
		if (isArray(node)) {
			for (const item of node.items) {
				walk(item, bound)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
			}
			return
		}
		if (!isObject(node)) {
			return
		}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const name = textAt(node, "name")
=======
		const bind = at(node, "bind")
		if ((kindOf(node) === "query" || kindOf(node) === "rows") && isObject(bind)) {
			for (const [key, value] of bind.members) {
				const heading =
					kindOf(value) === "relationParam" ? calleeHeading(at(node, "query"), key) : jsonNull
				walk(
					isObject(heading)
						? jsonObject([
								["kind", "param"],
								["name", textAt(value, "name")],
								["heading", heading]
							])
						: value,
					bound
				)
			}
			walk(at(node, "query"), new Set([...bound, ...bind.members.keys()]))
			return
		}
		const name = bound.has(textAt(node, "name")) ? "" : textAt(node, "name")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
		const already = found.get(name)
		if (kindOf(node) === "param" && name !== "" && !clock.has(name) && already !== undefined) {
			const restated = at(node, "heading")
			const scalar = at(node, "type")
			const sameKind = isObject(restated)
				? already.heading.length > 0
				: already.heading.length === 0
			if (!sameKind || (!isObject(restated) && canonicalText(scalar) !== already.stated)) {
				gap(g, `a parameter stated twice with two types (${name})`)
			}
		}
		if (kindOf(node) === "param" && name !== "" && !clock.has(name) && already === undefined) {
			const heading = at(node, "heading")
			if (isObject(heading)) {
				const attributes = Arr.map(entriesAt(node, "heading"), ([attribute, desc]) => ({
					name: attribute,
					type: typeOf(g, named, desc)
				}))
				if (Arr.isReadonlyArrayNonEmpty(attributes)) {
					found.set(name, {
						param: { name, type: { kind: "relation", heading: attributes } },
						heading: attributes,
						stated: ""
					})
				} else {
					gap(g, `a relation parameter of no attribute (${name})`)
				}
			} else {
				const type = at(node, "type")
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				if (
					kindOf(type) === "callPattern" &&
					Arr.some(entriesAt(type, "flags"), ([, on]) => on === true)
				) {
					approximate(
						g,
						"a caller's pattern carried without its match flags (v2's pattern parameter states none)"
					)
				}
				found.set(name, {
					param: {
						name,
						type:
							kindOf(type) === "patternParam" || kindOf(type) === "callPattern"
								? { kind: "pattern" }
								: { kind: "scalar", type: typeOf(g, named, type) }
					},
=======
				found.set(name, {
					param: { name, type: { kind: "scalar", type: typeOf(g, named, type) } },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
					heading: [],
					stated: canonicalText(type)
				})
			}
		}
		for (const value of node.members.values()) {
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			walk(value)
		}
	}
	walk(program)
=======
			walk(value, bound)
		}
	}
	walk(program, new Set())
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	return Arr.map(Arr.fromIterable(found.values()), ({ param, heading }) => ({ param, heading }))
}

/** Values of a set, each once by its canonical text. */
const once = <T>(values: ReadonlyArray<T>): ReadonlyArray<T> => {
	const seen = new Set<string>()
	return Arr.filter(values, (v) => {
		const text = canonicalText(v)
		if (seen.has(text)) {
			return false
		}
		seen.add(text)
		return true
	})
}

/** A context's claims declaration. */
const claimsOf = (g: Gather, named: Named, context: Json): Option.Option<Claims> => {
	const attributes = Arr.map(entriesAt(context, "fields"), ([name, desc]) => ({
		name,
		type: typeOf(g, named, desc)
	}))
	const source = at(context, "source")
	const where = at(source, "at")
	if (!Arr.isReadonlyArrayNonEmpty(attributes)) {
		gap(g, "a context of no field")
		return Option.none()
	}
	switch (kindOf(source)) {
		case "token":
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if (kindOf(where) !== "topLevel" && kindOf(where) !== "claim") {
=======
			if (
				kindOf(where) !== "topLevel" &&
				kindOf(where) !== "claim" &&
				kindOf(where) !== "claimObject"
			) {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				gap(g, `a context read from a token's ${kindOf(where)}`)
				return Option.none()
			}
			return Option.some({
				name: textAt(context, "name"),
				attributes,
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
				shape: { kind: "product" },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				source:
					kindOf(where) === "topLevel"
						? { kind: "token", at: { kind: "payload" } }
						: { kind: "token", at: { kind: "claim", claim: textAt(where, "claim") } }
			})
		case "attested":
			return Option.some({
				name: textAt(context, "name"),
				attributes,
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
				shape: { kind: "product" },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				source: { kind: "attested" }
			})
		default:
			gap(g, `a context read from ${kindOf(source)}`)
			return Option.none()
	}
}

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The import of every login of a dump: its roles as principals, policies and claims, its workloads as programs. */
export const importLogins = (schema: SchemaImport, logins: ReadonlyArray<Json>): Logins => {
=======
/**
 * The names the logins declare, decided in one pass before anything is imported: each principal by its login's and its
 * role's ordinals in the dump, each program by its own v1 name, declared once (Codex's F2): the first workload stating a
 * program declares it, and every later one stating the same v1 program under that name shares it, so the one
 * declaration is read or called by every principal whose workload states it. A later workload stating another program
 * under a taken name is a gap, as is one principal's workloads stating one program twice, and a name already in the
 * installation's namespace (a relation's, or one an earlier declaration took), whose refusal stands once for every
 * later workload stating it; every other name is taken into the namespace, so a name the import mints later (a
 * lift's) is chosen outside it.
 */
interface LoginNames {
	/** Each principal's name, by `<login ordinal>/<role ordinal>`. */
	readonly principals: ReadonlyMap<string, string>
	/** Each program's name, by `<login ordinal>/<role ordinal>/<workload ordinal>/<v1 name>`. */
	readonly programs: ReadonlyMap<string, ProgramName>
}

/** A workload's program: the one declaring its name, or one sharing the declaration an earlier workload made. */
type ProgramName =
	| { readonly kind: "declares"; readonly name: string }
	| { readonly kind: "shares"; readonly name: string }

const principalOrdinals = (login: number, role: number): string =>
	`${String(login)}/${String(role)}`

const programOrdinals = (
	login: number,
	role: number,
	workload: number,
	programName: string
): string => `${principalOrdinals(login, role)}/${String(workload)}/${programName}`

export const nameLogins = (
	top: Gather,
	logins: ReadonlyArray<Json>,
	namespace: Set<string>
): LoginNames => {
	const principals = new Map<string, string>()
	const programs = new Map<string, ProgramName>()
	/** Each declared program's v1 statement, by its name, so a later workload stating it shares the declaration. */
	const declared = new Map<string, string>()
	const take = (g: Gather, name: string): boolean => {
		if (namespace.has(name)) {
			gap(g, `the name ${name}, given twice (two v1 names join to it, or it names a relation)`)
			return false
		}
		namespace.add(name)
		return true
	}
	for (const [li, entry] of logins.entries()) {
		const loginName = textAt(entry, "name")
		const workloads = listAt(entry, "workloads")
		for (const [ri, role] of listAt(at(entry, "login"), "roles").entries()) {
			const roleName = textAt(role, "name")
			const principal = `${loginName}_${roleName}`
			if (!take(within(top, `principal ${principal}`), principal)) {
				continue
			}
			principals.set(principalOrdinals(li, ri), principal)
			/** The programs this principal's workloads state, each once. */
			const stating = new Set<string>()
			for (const [wi, workload] of workloads.entries()) {
				if (textAt(workload, "over") !== roleName) {
					continue
				}
				for (const [programName, program] of entriesAt(at(workload, "desc"), "programs")) {
					const key = programOrdinals(li, ri, wi, programName)
					if (stating.has(programName)) {
						gap(
							within(top, `program ${programName}`),
							`the v1 program ${programName}, stated twice by ${principal}'s workloads`
						)
						continue
					}
					stating.add(programName)
					const stated = canonical(program)
					const first = declared.get(programName)
					if (first === undefined) {
						declared.set(programName, stated)
						if (take(within(top, `program ${programName}`), programName)) {
							programs.set(key, { kind: "declares", name: programName })
						}
					} else if (first === stated) {
						programs.set(key, { kind: "shares", name: programName })
					} else {
						gap(
							within(top, `program ${programName}`),
							`the v1 program ${programName}, stated by ${principal}'s workload as another program than its declaration`
						)
					}
				}
			}
		}
	}
	return { principals, programs }
}

/** Whether a v1 change's operation is one a v2 change states. */
const isChangeOp = (op: string): op is "insert" | "put" | "update" | "delete" =>
	op === "insert" || op === "put" || op === "update" || op === "delete"

/** The import of every login of a dump: its roles as principals, policies and claims, its workloads as programs. */
export const importLogins = (
	schema: SchemaImport,
	logins: ReadonlyArray<Json>,
	names: LoginNames
): Logins => {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	const { top, named, headings } = schema
	const claims = new Map<string, Built<Claims>>()
	const principals: Array<Built<Principal>> = []
	const policies: Array<Built<Policy>> = []
	const queries: Array<Built<Query>> = []
	const updatePrograms: Array<Built<UpdateProgram>> = []
	const loginRoles: Array<Built<LoginRole>> = []
	const endpoints: Array<Built<Endpoint>> = []
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** Every name this import gives, so two v1 names that join to one v2 name are a gap, never one declaration. */
	const given = new Set<string>(headings.keys())
	const giveName = (g: Gather, name: string): boolean => {
		if (given.has(name)) {
			gap(g, `the name ${name}, given twice (two v1 names join to it, or it names a relation)`)
			return false
		}
		given.add(name)
		return true
	}
	for (const entry of logins) {
=======
	/** Each program whose declaration imported, as a principal names it (a read or an update), for a sharing workload. */
	const imported = new Map<string, "read" | "update">()
	for (const [li, entry] of logins.entries()) {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
		const login = at(entry, "login")
		const loginName = textAt(entry, "name")
		if (kindOf(at(entry, "endpoint")) === "mcp") {
			gap(
				within(top, `endpoint ${loginName} (MCP)`),
				"an MCP endpoint (its tools, resources and admission are not yet imported)"
			)
		}
		if (isUndefined(login) || !isObject(login)) {
			gap(within(top, `login ${loginName}`), "a login v1 describes no roles of")
			continue
		}
		const workloads = listAt(entry, "workloads")
		const roleNames: Array<string> = []
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		for (const role of listAt(login, "roles")) {
			const roleName = textAt(role, "name")
			const principal = `${loginName}_${roleName}`
			const g = within(top, `principal ${principal}`)
			if (!giveName(g, principal)) {
				continue
			}
=======
		for (const [ri, role] of listAt(login, "roles").entries()) {
			const roleName = textAt(role, "name")
			const principal = names.principals.get(principalOrdinals(li, ri))
			if (principal === undefined) {
				continue
			}
			const g = within(top, `principal ${principal}`)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
			roleNames.push(principal)
			const contexts = listAt(role, "contexts")
			for (const c of contexts) {
				const cg = within(top, `claims ${textAt(c, "name")}`)
				const declared = claimsOf(cg, named, c)
				if (Option.isNone(declared)) {
					gap(g, `a context the import cannot carry (${textAt(c, "name")})`)
					continue
				}
				const before = claims.get(declared.value.name)
				if (before === undefined) {
					claims.set(declared.value.name, {
						declaration: cg.declaration,
						value: declared.value,
						reads: []
					})
				} else if (canonicalText(before.value) !== canonicalText(declared.value)) {
					gap(g, `a context declared twice with two meanings (${declared.value.name})`)
				}
			}
			if (Arr.isReadonlyArrayNonEmpty(listAt(role, "scope"))) {
				gap(g, "a role's scope")
			}
			const relationsRead: Array<string> = []
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			const grants: Array<Grant> = []
			/** A grant of `relation` by `kind` over its heading's attributes, a gap where its heading is unknown. */
			const grant = (relation: string, kind: Grant["kind"]): void => {
				const attributes = Arr.fromIterable(headings.get(relation)?.keys() ?? [])
				if (Arr.isReadonlyArrayNonEmpty(attributes)) {
					grants.push({ relation, kind, attributes })
				} else {
					gap(
						within(top, `policy ${principal} ${kind} ${relation}`),
						"a grant of a relation of no known heading"
					)
				}
			}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
			for (const granted of listAt(role, "relations")) {
				const relation = textAt(granted, "name")
				if (kindOf(granted) !== "whole") {
					gap(within(top, `policy ${principal} ${relation}`), `a ${kindOf(granted)} grant`)
					continue
				}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				relationsRead.push(relation)
				const attributes = Arr.fromIterable(headings.get(relation)?.keys() ?? [])
				if (!Arr.isReadonlyArrayNonEmpty(attributes)) {
					gap(
						within(top, `policy ${principal} read ${relation}`),
						"a grant of a relation of no known heading"
					)
				} else {
					policies.push({
						declaration: `policy ${principal} read ${relation}`,
						value: {
							principal,
							relation,
							rule: { kind: "read", attributes, using: { kind: "all" } }
						},
						reads: [relation]
					})
				}
			}
			for (const relation of textsAt(role, "insert")) {
				policies.push({
					declaration: `policy ${principal} insert ${relation}`,
					value: { principal, relation, rule: { kind: "insert", check: { kind: "all" } } },
					reads: [relation]
				})
			}
			for (const relation of textsAt(role, "write")) {
				const attributes = Arr.fromIterable(headings.get(relation)?.keys() ?? [])
				if (!Arr.isReadonlyArrayNonEmpty(attributes)) {
					gap(
						within(top, `policy ${principal} update ${relation}`),
						"a grant of a relation of no known heading"
					)
					gap(
						within(top, `policy ${principal} delete ${relation}`),
						"a grant of a relation of no known heading"
					)
					continue
				}
				policies.push({
					declaration: `policy ${principal} update ${relation}`,
					value: {
						principal,
						relation,
						rule: { kind: "update", attributes, using: { kind: "all" }, check: { kind: "all" } }
					},
					reads: [relation]
				})
				policies.push({
					declaration: `policy ${principal} delete ${relation}`,
					value: { principal, relation, rule: { kind: "delete", using: { kind: "all" } } },
					reads: [relation]
=======
				if (schema.enumerated.has(relation)) {
					approximate(
						within(top, `policy ${principal} read ${relation}`),
						`a grant of the enumerated type ${relation}: readable by construction`
					)
					continue
				}
				relationsRead.push(relation)
				grant(relation, "whole")
			}
			for (const relation of textsAt(role, "insert")) {
				grant(relation, "insert")
			}
			for (const relation of textsAt(role, "write")) {
				grant(relation, "write")
			}
			for (const value of policiesOfGrants(principal, grants)) {
				policies.push({
					declaration: `policy ${principal} ${value.relation}`,
					value,
					reads: [value.relation]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				})
			}
			const reads: Array<string> = [...relationsRead]
			const updates: Array<string> = []
			const routes: Array<Route> = []
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			for (const workload of workloads) {
=======
			for (const [wi, workload] of workloads.entries()) {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				if (textAt(workload, "over") !== roleName) {
					continue
				}
				for (const [programName, program] of entriesAt(at(workload, "desc"), "programs")) {
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = `${principal}_${programName}`
					if (!giveName(within(top, `program ${name}`), name)) {
=======
					const naming = names.programs.get(programOrdinals(li, ri, wi, programName))
					if (naming === undefined) {
						continue
					}
					const name = naming.name
					const route: Route = {
						method: "POST",
						path: [
							{ kind: "literal", text: loginName },
							{ kind: "literal", text: roleName },
							{ kind: "literal", text: programName }
						],
						program: name
					}
					if (naming.kind === "shares") {
						/** The declaring workload's import stands for this one; one that was refused is refused once. */
						const as = imported.get(name)
						if (as !== undefined) {
							;(as === "read" ? reads : updates).push(name)
							routes.push(route)
						}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
						continue
					}
					const clocked = kindOf(program) === "clocked"
					const inner = clocked ? at(program, "program") : program
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const clock = new Set(
						clocked ? Arr.map(entriesAt(program, "clock"), ([param]) => param) : []
=======
					const clock: Clock = new Map(
						clocked
							? Arr.flatMap(entriesAt(program, "clock"), ([param, resolution]) => {
									if (resolution === "millis" || resolution === "micros") {
										return [[param, resolution] as const]
									}
									gap(
										within(top, `program ${name}`),
										`a parameter bound to the clock in ${kindOf(resolution)}`
									)
									return []
								})
							: []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
					)
					if (clocked && clock.size === 0) {
						gap(
							within(top, `program ${name}`),
							"a clocked program binding no parameter to the clock"
						)
						continue
					}
					switch (kindOf(inner)) {
						case "query":
						case "answered": {
							const pg = within(top, `query ${name}`)
							if (kindOf(inner) === "query") {
								approximate(pg, "a live read carried as a query")
							}
							const params = paramsOf(pg, named, clock, inner)
							const local: Headings = new Map(headings)
							for (const p of params) {
								local.set(
									schema.paramKey(p.param.name),
									new Map(Arr.map(p.heading, (a) => [a.name, a.type] as const))
								)
							}
							const translated = schema.body(pg, name, local, clock, at(inner, "query"))
							queries.push({
								declaration: pg.declaration,
								value: {
									name,
									cardinality: "many",
									params: once(Arr.map(params, (p) => p.param)),
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
									body: translated.body
=======
									body: translated.body,
									gates: Arr.dedupeWith(
										translated.gates,
										(a, b) => canonicalText(a) === canonicalText(b)
									),
									// v1 declared no scan: Next refuses a whole read until its author binds a key or declares it
									scans: [],
									premise: { kind: "none" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
								},
								reads: translated.reads
							})
							reads.push(name)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
							imported.set(name, "read")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
							break
						}
						case "changeSet": {
							const pg = within(top, `update program ${name}`)
							const changeSet = at(inner, "changeSet")
							if (Arr.isReadonlyArrayNonEmpty(entriesAt(changeSet, "boundRows"))) {
								gap(pg, "a change set's bound rows (row sets read by later strata)")
							}
							if (Arr.isReadonlyArrayNonEmpty(listAt(changeSet, "bindings"))) {
								gap(pg, "a change set's bindings")
							}
							const stated = paramsOf(pg, named, clock, changeSet)
							const params: Array<Param> = Arr.map(stated, (p) => p.param)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							const paramNames = new Set([...clock, ...Arr.map(stated, (p) => p.param.name)])
							const strata = listAt(changeSet, "strata")
							if (strata.length > 1) {
								approximate(
									pg,
									"a change set's strata carried as one set of changes, which the engine orders"
								)
							}
=======
							const paramNames = new Set(Arr.map(stated, (p) => p.param.name))
							const strata = listAt(changeSet, "strata")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
							const local: Headings = new Map(headings)
							for (const p of stated) {
								local.set(
									schema.paramKey(p.param.name),
									new Map(Arr.map(p.heading, (a) => [a.name, a.type] as const))
								)
							}
							const programReads: Array<string> = []
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							const changes: Array<Change> = []
							for (const [index, member] of Arr.map(
								Arr.flatMap(listAt(changeSet, "strata"), (stratum) => listAt(stratum, "members")),
								(m, i) => [i, m] as const
							)) {
								const relation = textAt(member, "relation")
								const op = textAt(member, "op")
								programReads.push(relation)
								if (op !== "insert" && op !== "put" && op !== "update" && op !== "delete") {
=======
							/** Each v1 stratum's changes, v2's strata in v1's order. */
							const stratumChanges: Array<Array<Change>> = Arr.map(strata, () => [])
							/** Each change's and read-back's gates over claims, which v2 states once for the program. */
							const changeGates: Array<ReadonlyArray<Expr>> = []
							const members = Arr.flatMap(strata, (stratum, k) =>
								Arr.map(listAt(stratum, "members"), (member) => ({ member, k }))
							)
							/** The relations the change set's caller-row members write more than once. */
							const seen = new Set<string>()
							const repeated = new Set<string>()
							for (const { member: m } of members) {
								if (kindOf(at(m, "member")) !== "array") {
									continue
								}
								const r = textAt(m, "relation")
								if (seen.has(r)) {
									repeated.add(r)
								}
								seen.add(r)
							}
							for (const [index, { member, k }] of members.entries()) {
								const changes = stratumChanges[k] ?? []
								const relation = textAt(member, "relation")
								const op = textAt(member, "op")
								programReads.push(relation)
								if (!isChangeOp(op)) {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
									gap(pg, `a change of the operation ${op}`)
									continue
								}
								const source = at(member, "member")
								switch (kindOf(source)) {
									case "array": {
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
										let slot = `rows${String(index)}`
										while (paramNames.has(slot)) {
											slot = `${slot}_`
										}
										paramNames.add(slot)
										const attributes = Arr.map(
											Arr.fromIterable(headings.get(relation) ?? []),
											([attribute, type]) => ({
												name: attribute,
												type
											})
=======
										/**
										 * The caller's rows of a relation are named by the relation it authored them for, or, where the change
										 * set writes one relation's caller rows twice, by each member's authored binding name; a name the
										 * program already holds is a named gap, never renamed.
										 */
										const slot = repeated.has(relation) ? textAt(source, "slot") : relation
										if (slot === "") {
											gap(
												pg,
												`caller's rows named by no ${repeated.has(relation) ? "binding" : "relation"}`
											)
											continue
										}
										if (paramNames.has(slot)) {
											gap(
												pg,
												`the caller's rows of ${relation} named ${slot}, a name the program already holds`
											)
											continue
										}
										const engineFilled = schema.filled.get(relation) ?? new Set<string>()
										const attributes = Arr.filterMap(
											Arr.fromIterable(headings.get(relation) ?? []),
											([attribute, type]) =>
												engineFilled.has(attribute)
													? Result.failVoid
													: Result.succeed({ name: attribute, type })
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
										)
										if (!Arr.isReadonlyArrayNonEmpty(attributes)) {
											gap(pg, `a change of ${relation}, a relation of no known heading`)
											continue
										}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
										params.push({ name: slot, type: { kind: "relation", heading: attributes } })
										changes.push({
											op,
											relation,
											tuples: { kind: "param", name: slot },
											guards: []
=======
										paramNames.add(slot)
										params.push({ name: slot, type: { kind: "relation", heading: attributes } })
										changes.push({
											op,
											target: { kind: "relation", name: relation },
											branches: [{ tuples: { kind: "param", name: slot }, guards: [] }]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
										})
										break
									}
									case "query": {
										const translated = schema.body(
											pg,
											`${name}C${String(index)}`,
											local,
											clock,
											at(source, "query")
										)
										for (const r of translated.reads) {
											programReads.push(r)
										}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
										changes.push({
											op,
											relation,
											tuples: { kind: "expr", body: translated.body },
											guards: []
=======
										changeGates.push(translated.gates)
										changes.push({
											op,
											target: { kind: "relation", name: relation },
											branches: [{ tuples: { kind: "expr", body: translated.body }, guards: [] }]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
										})
										break
									}
									default:
										gap(pg, `a ${kindOf(source)} change`)
								}
							}
							const readBacks: Array<ReadBack> = []
							for (const [readIndex, read] of Arr.map(
								listAt(changeSet, "reads"),
								(r, i) => [i, r] as const
							)) {
								const translated = schema.body(
									pg,
									`${name}R${String(readIndex)}`,
									local,
									clock,
									at(read, "query")
								)
								for (const r of translated.reads) {
									programReads.push(r)
								}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								readBacks.push({ name: textAt(read, "name"), body: translated.body })
							}
							const distinct = once(changes)
							if (distinct.length !== changes.length) {
								gap(pg, "a change set stating one change twice (in two strata)")
							}
							if (!Arr.isReadonlyArrayNonEmpty(distinct)) {
								gap(pg, "a change set of no change")
								continue
							}
=======
								changeGates.push(translated.gates)
								readBacks.push({ name: textAt(read, "name"), body: translated.body })
							}
							const v2Strata: Array<Stratum> = []
							for (const changes of stratumChanges) {
								const distinct = once(changes)
								if (distinct.length !== changes.length) {
									gap(pg, "a change set stating one change twice in one stratum")
								}
								if (Arr.isReadonlyArrayNonEmpty(distinct)) {
									v2Strata.push({
										lets: [],
										changes: distinct
									})
								}
							}
							const [firstStratum, ...laterStrata] = v2Strata
							if (firstStratum === undefined || v2Strata.length !== stratumChanges.length) {
								gap(pg, "a change set of a stratum of no change")
								continue
							}
							/**
							 * The program's gates: the one set every gated change and read-back states (v1 gated each one's rule;
							 * v2 refuses the whole call).
							 */
							const gateSets = Arr.dedupeWith(
								Arr.filter(changeGates, (gs) => gs.length > 0),
								(a: ReadonlyArray<Expr>, b: ReadonlyArray<Expr>) => gateKey(a) === gateKey(b)
							)
							if (gateSets.length > 1) {
								gap(pg, "a change set whose changes and read-backs are gated differently")
							}
							const gates = Option.getOrElse(Arr.head(gateSets), (): ReadonlyArray<Expr> => [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
							updatePrograms.push({
								declaration: pg.declaration,
								value: {
									name,
									mode: "call",
									params,
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
									changes: distinct,
									reads: once(readBacks),
									expected: []
=======
									strata: [firstStratum, ...laterStrata],
									reads: once(readBacks),
									expected: [],
									gates: Arr.dedupeWith(gates, (a, b) => canonicalText(a) === canonicalText(b)),
									scans: [],
									outcome: []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
								},
								reads: programReads
							})
							updates.push(name)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
							imported.set(name, "update")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
							break
						}
						default:
							gap(within(top, `program ${name}`), `a ${kindOf(inner)} program`)
							continue
					}
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					routes.push({
						method: "POST",
						path: `/${loginName}/${roleName}/${programName}`,
						program: name
					})
=======
					routes.push(route)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				}
			}
			principals.push({
				declaration: g.declaration,
				value: {
					name: principal,
					claims: Arr.map(contexts, (c) => textAt(c, "name")),
					reads,
					updates,
					releases: [],
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					hiddenReads: []
=======
					requests: [],
					hiddenReads: [],
					scopes: [],
					opens: []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				},
				reads: []
			})
			if (Arr.isReadonlyArrayNonEmpty(routes)) {
				endpoints.push({
					declaration: `endpoint ${principal}`,
					value: { kind: "http", name: principal, loginRole: loginName, principal, routes },
					reads: []
				})
			}
		}
		const roleSet = new Set(Arr.map(listAt(login, "roles"), (r) => textAt(r, "name")))
		for (const workload of workloads) {
			if (!roleSet.has(textAt(workload, "over"))) {
				gap(
					within(top, `login ${loginName}`),
					`a workload over ${textAt(workload, "over")}, which is no role of the login`
				)
			}
		}
		const connections = at(login, "connections")
		const count = Number(numberText(at(connections, "count")))
		const slaMillis = Number(numberText(at(at(login, "sla"), "millis")))
		if (
			!Number.isInteger(count) ||
			!Number.isInteger(slaMillis) ||
			numberText(at(connections, "count")) === ""
		) {
			gap(within(top, `login role ${loginName}`), "a login of no stated connections or SLA")
		}
		const principalNames: ReadonlyArray<string> = roleNames
		if (!Arr.isReadonlyArrayNonEmpty(principalNames)) {
			gap(within(top, `login role ${loginName}`), "a login of no role")
		} else {
			loginRoles.push({
				declaration: `login role ${loginName}`,
				value: {
					name: loginName,
					principals: principalNames,
					connections: count,
					slaMillis
				},
				reads: []
			})
		}
	}
	return {
		claims: Arr.fromIterable(claims.values()),
		principals,
		policies,
		queries,
		updatePrograms,
		loginRoles,
		endpoints
	}
}
