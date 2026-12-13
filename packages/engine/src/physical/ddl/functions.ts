import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { routineAdviceUnder } from "#compiler/core/advice.ts"
import type { FunctionNullInput, FunctionVolatility } from "#compiler/core/function.ts"
import { type Identity, identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { codecOf, codeOf } from "#compiler/ir/codes.ts"
import {
	type BodyPlaceholderDesc,
	type BodySpellingDesc,
	type FieldDesc,
	type FunctionTypeDesc,
	type HeadingDesc,
	nullInputOf,
	type VariantSpellingDesc
} from "#compiler/ir/desc.ts"
import {
	baseTypeRef,
	installedAt,
	missing,
	qualifiedType,
	type RowAttribute,
	type RowType,
	rowTypeOf,
	variantAttributes,
	variantAttributeType
} from "#compiler/ir/physical.ts"
import { baseOf, rosterOf } from "#compiler/ir/scalar.ts"
import { negativeZeroTest } from "#compiler/lower/conservative/expr/variant.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import type { OwnedFunction } from "#compiler/schema/function-own.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	type CreateDeclaredFunction,
	type DeclaredNullInput,
	type DeclaredVolatility,
	declaredBody,
	type FunctionName,
	type FunctionParam
} from "#compiler/sql/ast.ts"
import { arrayOf, functionNameOf, sameTypeRef } from "#compiler/sql/build.ts"
import { typeOnSearchPath } from "#compiler/sql/print.ts"
import { installationTypes } from "#compiler/sql/type-schemas.ts"

/**
 * The installation's declared functions (schema/function.ts fn): each a SECURITY DEFINER function of its level's
 * schema, the row types its headings install as, and the installation's function owner, which owns every one of them.
 *
 * - The function owner (identity.functionOwner): CREATE ROLE <owner> NOLOGIN, granted to the migration identity WITH
 *   INHERIT TRUE, SET TRUE (sql/ast.ts AdoptRole), which hands each function to it and replaces or drops each later as
 *   a member of its owner, and USAGE on every level's schema, where its functions call each other and name their row
 *   types: it holds no privilege on any table or view, so a declared function, which runs as its owner, reads no
 *   relation, and a body that reads one fails as it runs, 42501 permission denied, wherever it is called.
 * - Each heading a function's signature names (rows()), and each heading a field of one names, once per level that
 *   declares a function over it: CREATE TYPE <level>.<row type> AS (<attributes>), its attributes in its heading's
 *   order, code point order of the fields' names (schema/function.ts byName), named by its definition's digest
 *   (identity.rowType), each value attribute its field's base type, text collated as every grizzle column is
 *   (ir/physical.ts lawColumnType), a field of rows an array of its heading's row type and a field of one row (row())
 *   that row type, each created before the row types that hold it; USAGE revoked from PUBLIC. A function's argument of
 *   rows is an array of it, its result of rows a set of it, and an argument or a result of one row the row type itself.
 * - Each function: CREATE OR REPLACE FUNCTION <level>.<name>(<arguments>), its parameters in code point order of the
 *   arguments' names (schema/function.ts byName), RETURNS <type> | SETOF <row type> LANGUAGE <language> <volatility>
 *   [STRICT, a strict function's] SECURITY DEFINER SET search_path = pg_catalog, <level>[, <installation>], pg_temp
 *   SET pg_plan_advice.advice = '' AS <body>, under no plan advice, its caller's included (sql/print.ts
 *   adviceClause; no SET clause of it under an installation whose advice is `absent`), the body byte for byte but for each heading it names, which is its row type's name alone, and each variant's
 *   spelling, which names the variant's composite and domain alone, the ones the pinned search_path resolves
 *   (sql/print.ts typeOnSearchPath), the installation's types schema on it after the level's wherever a body at a level
 *   below the installation's own names a variant (sql/ast.ts CreateDeclaredFunction `namedAlone`), and which the
 *   function's object depends on;
 *   EXECUTE revoked from PUBLIC; then handed over to the owner (sql/ast.ts HandOverFunction). A value's type is its field's base type: PostgreSQL holds a function's arguments and result to
 *   their declared types exactly, so a domain's or a pattern's domain is a statement's to check where it reads the
 *   value, never the signature's.
 *
 * Every object is created in Setup, after its level's schema, so a law, a stored table or a world that calls a
 * function finds it, each function after the functions its body calls (`calls`), so PostgreSQL validates an SQL body
 * against its callees as it creates it; no installation that declares no function holds any of them.
 */

/** A declared function as its installation created it: its object, and its name with its argument types, which a
 * GRANT of EXECUTE names. */
export interface InstalledFunction {
	readonly node: Node<"setup">
	readonly name: FunctionName
}

/** A declared function's volatility as its CREATE FUNCTION spells it, and as a call's reference states it (names.ts). */
export const volatilityClause: { readonly [V in FunctionVolatility]: DeclaredVolatility } = {
	immutable: "IMMUTABLE",
	stable: "STABLE",
	volatile: "VOLATILE"
}

/** A null input's clause: STRICT for a strict function, and CALLED ON NULL INPUT, PostgreSQL's default, for one called on it. */
const nullInputClause: { readonly [N in FunctionNullInput]: DeclaredNullInput } = {
	called: "CALLED ON NULL INPUT",
	strict: "STRICT"
}

/** A row type of one level, its object and the row type, once per definition. */
interface InstalledRowType {
	readonly node: Node<"setup">
	readonly rowType: RowType
}

/** The type a value of `desc` is as an argument or a result: its base type, never a domain. */
const valueType = (b: InstallBuilder, desc: FieldDesc, at: OwnedFunction): TypeRef =>
	baseTypeRef(b.names, b.checked.fieldType(desc, at.desc.loc))

const why = (fn: OwnedFunction) => enforcement(`function ${fn.name}`)

/** The function owner's object: its role, its membership in the migration identity and its USAGE on every level and on
 * the internals schema, whose domains and types a declared function's signature and body may name. */
const addOwner = (b: InstallBuilder, owner: Identity<"functionOwner">): Node<"setup"> => {
	const role = b.name(owner)
	return b.add(
		{
			kind: "functionOwner",
			ident: { kind: "role", name: owner },
			ddl: [
				{ kind: "createRole", name: role, attributes: { kind: "nologin" } },
				{ kind: "adoptRole", role },
				{
					kind: "grant",
					privileges: ["USAGE"],
					on: {
						kind: "SCHEMA",
						names: [b.schema, ...mapNonEmpty(b.names.levels, identifierOf)]
					},
					to: [{ kind: "role", name: role }]
				}
			],
			reasons: [enforcement(`the owner of schema ${b.owned.name}'s declared functions`)],
			phase: "setup"
		},
		[b.schemaNode, ...b.levelNodes]
	)
}

/**
 * The functions of `owned` with every function's callees before it, each once, by name where none calls another: the
 * order of their creation, a callee first, so an SQL body, which PostgreSQL validates against the functions standing
 * as it creates it, finds each it calls. Ownership refused a cycle (schema/function-own.ts), so every walk ends.
 */
const calleesFirst = (
	functions: Readonly<Record<string, OwnedFunction>>
): ReadonlyArray<OwnedFunction> => {
	const out: Array<OwnedFunction> = []
	const placed = new Set<string>()
	const place = (fn: OwnedFunction): void => {
		if (placed.has(fn.name)) {
			return
		}
		placed.add(fn.name)
		for (const callee of fn.desc.calls) {
			place(defined(functions[callee], `the declared function ${callee} that ${fn.name} calls`))
		}
		out.push(fn)
	}
	for (const fn of Object.values(functions).toSorted((x, y) => compareStrings(x.name, y.name))) {
		place(fn)
	}
	return out
}

/**
 * Every declared function of the installation, each with its row types and, where there is one, the function owner,
 * by the function's declared name, each created after the functions it calls; none, and no object, for an
 * installation that declares none.
 */
export const addFunctions = (b: InstallBuilder): ReadonlyMap<string, InstalledFunction> => {
	const functions = calleesFirst(b.owned.functions)
	const out = new Map<string, InstalledFunction>()
	const [first] = functions
	if (first === undefined) {
		return out
	}
	const ownerIdentity = identity.functionOwner(identifierOf(b.settings.levels[0]))
	const owner = addOwner(b, ownerIdentity)
	const ownerRole = identifierOf(ownerIdentity)
	const rowTypes = new Map<string, InstalledRowType>()
	for (const fn of functions) {
		const level = installedAt(b.settings.levels, fn.level)
		const levelNode = installedAt(b.levelNodes, fn.level)
		const types = installationTypes(level)
		/** What a heading's field holds as an attribute, each row type it holds created first, among `held`. */
		const attributeOf = (t: FunctionTypeDesc, held: Array<Node<"setup">>): RowAttribute => {
			switch (t.kind) {
				case "value":
					return { kind: "value", type: b.checked.fieldType(t.type, fn.desc.loc) }
				case "rows":
				case "row": {
					const inner = rowTypeIn(t.heading)
					held.push(inner.node)
					return { kind: t.kind, rowType: inner.rowType }
				}
			}
		}
		/** The row type of `heading` at this level, created once, after every row type a field of it holds. */
		const rowTypeIn = (heading: HeadingDesc): InstalledRowType => {
			const held: Array<Node<"setup">> = []
			const rowType = rowTypeOf(
				b.names,
				types,
				mapNonEmpty(heading, (f) => ({ name: f.name, type: attributeOf(f.type, held) }))
			)
			const { attributes, named } = rowType
			const key = `${identifierOf(level)}.${identifierOf(named)}`
			const known = rowTypes.get(key)
			if (known !== undefined) {
				return known
			}
			const name = { schema: identifierOf(level), name: b.name(named) }
			const node = b.add(
				{
					kind: "rowType",
					ident: { kind: "type", schema: level, name: named },
					ddl: [
						{ kind: "createRowType", name, attributes },
						revokedFromPublic(["ALL"], { kind: "TYPE", names: [name] })
					],
					reasons: [why(fn)],
					phase: "setup"
				},
				[levelNode, ...held]
			)
			const made = { node, rowType }
			rowTypes.set(key, made)
			return made
		}
		const used: Array<Node<"setup">> = []
		/** Every type the body names alone, in the order it first names it (sql/ast.ts CreateDeclaredFunction). */
		const namedAlone: Array<TypeRef> = []
		/** `type` as the body names it, alone, its search_path finding it (sql/print.ts typeOnSearchPath). */
		const alone = (type: TypeRef): string => {
			if (type.kind === "named" && !namedAlone.some((t) => sameTypeRef(t, type))) {
				namedAlone.push(type)
			}
			return typeOnSearchPath(type)
		}
		/** The type of the row type of `heading`, which the function's object depends on. */
		const rowType = (heading: HeadingDesc): TypeRef => {
			const made = rowTypeIn(heading)
			used.push(made.node)
			return made.rowType.type
		}
		/**
		 * A variant's spelling as the body holds it (ir/desc.ts VariantSpellingDesc), under the installing installation's
		 * codes and its composite's layout (ir/physical.ts variantAttributes), as a column of the variant is: its arm's
		 * code; the attribute an arm's field's value is, quoted; or a value of an arm, `ROW(<code>, …)::<composite>::<domain>`,
		 * each of the arm's fields the body's text at its attribute, a float's zero sign beside it, every other attribute
		 * NULL, the composite and the domain named alone, which the function's pinned search_path resolves (`alone`): a
		 * function of any level names a variant of any level its schema extends, whose types stand in the installation's
		 * types schema, so two installations of one level's function, of two codebooks, print its body each under its own
		 * codes. The function's object depends on the variant's domain, which is created after its composite.
		 */
		const variantText = (spelling: VariantSpellingDesc): string => {
			const type = b.checked.fieldType(spelling.variant, fn.desc.loc)
			const base = baseOf(type)
			if (base.carrier !== "variant") {
				defect("a variant's spelling names a variant")
			}
			const { variant } = base
			const domain = b.names.variantDomain(variant.name)
			const created = b.typeNamed(domain)
			if (created.kind === "absent") {
				missing(
					`function ${fn.name}'s variant ${variant.name}, which a relation of the schema holds`
				)
			}
			used.push(created.node)
			const layout = variantAttributes(variant, b.names.codes)
			const arm = layout.find((a) => a.handle === spelling.handle)
			if (arm === undefined) {
				return missing(`an arm ${spelling.handle} of variant ${variant.name}`)
			}
			switch (spelling.kind) {
				case "code":
					return String(arm.code)
				case "attribute":
					return quoteIdent(
						defined(
							arm.fields.find((f) => f.field.name === spelling.field),
							`the field ${spelling.field} of the arm ${spelling.handle}`
						).attribute
					)
				case "of": {
					const given = new Map(spelling.fields.map((f) => [f.name, f.sql] as const))
					const items = [`${arm.code}::int2`]
					for (const other of layout) {
						for (const f of other.fields) {
							const held = variantAttributeType(b.names, f.field.type).type
							if (other.handle === arm.handle) {
								const value = `(${defined(given.get(f.field.name), `the field ${f.field.name} of a value of the arm ${arm.handle}`)})::${alone(held)}`
								items.push(value)
								if (f.kind === "float") {
									const test = negativeZeroTest(f.field.type)
									items.push(`(${test.send}(${value}) = decode('${test.hex}', 'hex'))`)
								}
							} else {
								items.push(`NULL::${alone(held)}`)
								if (f.kind === "float") {
									items.push("NULL::boolean")
								}
							}
						}
					}
					return `ROW(${items.join(", ")})::${alone(qualifiedType(b.names.variantRow(variant.name)))}::${alone(qualifiedType(domain))}`
				}
			}
		}
		/**
		 * A closed id's handle's code as the body holds it (ir/desc.ts BodySpellingDesc `handleCode`), under the
		 * installing installation's codebook of the roster (ir/codes.ts), as a closed id argument or result is passed as
		 * its code: two installations of one level's function, of two codebooks, print its body each under its own codes.
		 * A roster the installation's levels declare none of is the schema's defect, refused as a variant's is.
		 */
		const handleCodeText = (closedId: FieldDesc, handle: string): string => {
			const roster = rosterOf(b.checked.fieldType(closedId, fn.desc.loc))
			if (roster === undefined) {
				return defect("a closed id's spelling names a closed id")
			}
			if (!b.names.codes.rosters.has(roster.closed)) {
				return missing(
					`function ${fn.name}'s roster ${roster.closed}, which a level of the schema declares`
				)
			}
			return String(codeOf(codecOf(b.names.codes, roster), handle))
		}
		/** A body's spelling, printed: a variant's (variantText), or a closed id's handle's code (handleCodeText). */
		const spellingText = (spelling: BodySpellingDesc): string => {
			switch (spelling.kind) {
				case "handleCode":
					return handleCodeText(spelling.closedId, spelling.handle)
				case "code":
				case "attribute":
				case "of":
					return variantText(spelling)
			}
		}
		const argType = (t: FunctionTypeDesc): TypeRef => {
			switch (t.kind) {
				case "value":
					return valueType(b, t.type, fn)
				case "rows":
					return defined(arrayOf(rowType(t.heading)), "the array of a row type")
				case "row":
					return rowType(t.heading)
			}
		}
		/** A placeholder's text: a heading's row type named alone, or a spelling printed (spellingText). */
		const placeholderText = (placeholder: BodyPlaceholderDesc): string => {
			switch (placeholder.kind) {
				case "rowType":
					return alone(rowType(placeholder.rowType))
				case "spelling":
					return spellingText(placeholder.spelling)
			}
		}
		const params: ReadonlyArray<FunctionParam> = fn.desc.args.map((a) => ({
			name: a.name,
			type: argType(a.type)
		}))
		const returned = fn.desc.returns
		const returns: CreateDeclaredFunction["returns"] =
			returned.kind === "rows"
				? { setOf: rowType(returned.heading), rows: { kind: "planner" } }
				: argType(returned)
		const body = fn.desc.body.named.reduce(
			(text, next) => `${text}${placeholderText(next)}${next.text}`,
			fn.desc.body.text
		)
		const callees = fn.desc.calls.map(
			(callee) => defined(out.get(callee), `the function ${callee}, created before ${fn.name}`).node
		)
		const fnName = { schema: identifierOf(level), name: b.name(fn.named) }
		const signature = functionNameOf({ name: fnName, params })
		const node = b.add(
			{
				kind: "declaredFunction",
				ident: { kind: "function", schema: level, name: fn.named },
				ddl: [
					{
						kind: "createDeclaredFunction",
						name: fnName,
						params,
						returns,
						language: fn.desc.language,
						volatility: volatilityClause[fn.desc.volatility],
						nullInput: nullInputClause[nullInputOf(fn.desc)],
						namedAlone,
						body: declaredBody(body),
						/** No advice, PostgreSQL's empty advice, set on every call and the caller's given back on return:
						 * grizzle binds no statement of the application's body, so no advice is its; and the advice a Db
						 * transaction or a routine is in force under names relations by aliases its own scope minted (`r<n>`),
						 * which a body may spell too, so an inherited item that met a relation the body reads under the same
						 * alias would constrain the body's plan by a scan grizzle proved of another statement. */
						advice: routineAdviceUnder[b.settings.planAdvice](noAdvice)
					},
					revokedFromPublic(["ALL"], { kind: "FUNCTION", names: [signature] }),
					{ kind: "handOverFunction", name: signature, owner: ownerRole }
				],
				reasons: [why(fn)],
				phase: "setup"
			},
			[levelNode, owner, ...used, ...callees]
		)
		out.set(fn.name, { node, name: signature })
	}
	return out
}
