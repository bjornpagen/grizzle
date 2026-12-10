import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { catchRefusal, Refusal, unwrap } from "#compiler/core/canonical.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import {
	type AdmittedClosedRelation,
	declaredRoster,
	decodeUnadmittedSchema,
	type RelationDesc,
	recordAdmitted,
	type SchemaBases,
	type SchemaDesc,
	levelOrder,
	schemaLevelDesc,
	type UnadmittedSchemaDesc
} from "#compiler/ir/desc.ts"
import { Roster, type RosterHandles, type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { irLiteral } from "#compiler/scalar/compute/literal.ts"
import { type ScalarEnv, scalarTypeOf } from "#compiler/scalar/registry.ts"

type ClosedRelationOf = Extract<RelationDesc, { readonly kind: "closedRelation" }>

/**
 * Every roster of every level of a schema, by name, its order and handles: the lowest level's declaration of a name.
 */
const rostersOf = (desc: UnadmittedSchemaDesc): ReadonlyMap<string, RosterHandles> => {
	const below = new Map<string, RosterHandles>()
	for (const level of levelOrder(desc)) {
		for (const r of level.relations) {
			if (r.kind === "closed" && !below.has(r.name)) {
				below.set(r.name, declaredRoster(r))
			}
		}
	}
	return below
}

/** A refusal at `at`, thrown to the admission's boundary (catchRefusal). */
const refused = (at: SourceLoc, what: string): never => {
	throw new Refusal(malformedDescription(at, what))
}

/**
 * A closed relation of a decoded schema admitted: each cell a literal of its field's type (scalar/compute/literal.ts
 * irLiteral), a closed id's a handle of its roster and of the subset of it its type holds (ir/expr.ts literalProblem),
 * as closed.relation's admission holds a JavaScript caller's (scalar/literal.ts storedAdmission). Its rows are then
 * registered as admitted (ir/desc.ts recordAdmitted), which no reader of the schema proves again.
 */
const admitted = (r: ClosedRelationOf, env: ScalarEnv): AdmittedClosedRelation => {
	const types = new Map<string, ScalarType>()
	for (const [field, desc] of Object.entries(r.fields)) {
		types.set(field, unwrap(scalarTypeOf(desc, env, childLoc(r.loc, "fields", field))))
	}
	for (const [i, row] of r.rows.entries()) {
		for (const [field, type] of types) {
			const value = row[field]
			const literal = value === undefined ? undefined : irLiteral(value, type)
			if (literal === undefined || !literal.ok) {
				refused(
					childLoc(r.loc, "rows", i, field),
					`a literal of ${typeLabel(type)}${literal === undefined ? "" : `: ${literal.error}`}`
				)
			}
		}
	}
	return recordAdmitted(r, (field) =>
		defined(types.get(field), "a key field is one of the relation's")
	)
}

/**
 * A decoded schema level and the levels below it, each closed relation admitted (admitted): every
 * other part is as its decode made it, so the levels are built over them (ir/desc.ts schemaLevelDesc), read no further.
 */
const admittedLevels = (desc: UnadmittedSchemaDesc, env: ScalarEnv): SchemaDesc =>
	schemaLevelDesc({
		name: desc.name,
		relations: desc.relations.map((r) => (r.kind === "closedRelation" ? admitted(r, env) : r)),
		statements: desc.statements,
		functions: desc.functions ?? [],
		variants: desc.variants ?? [],
		bases: admittedBases(desc.bases, env),
		loc: desc.loc
	})

/** A decoded level's bases, each admitted (admittedLevels): none for a root, or its one base. */
const admittedBases = (
	bases: SchemaBases<UnadmittedSchemaDesc>,
	env: ScalarEnv
): SchemaBases<SchemaDesc> => {
	const [base] = bases
	return base === undefined ? [] : [admittedLevels(base, env)]
}

/**
 * A schema description from outside the builders, decoded and admitted: the one door from `unknown` to a SchemaDesc
 * whose closed relations no builder admitted (a decoded description's, an authored fixture's). Each closed relation is
 * admitted once against the schema's rosters and its fields' base types, so every closed relation a SchemaDesc holds is
 * admitted (ir/desc.ts SchemaRelationDesc), and the levels are built over the decoded parts: a description that crosses
 * this door is a caller's, a builder's own included, and is admitted here whole. A refusal is MalformedDescription at the
 * first cell that is no value of its field.
 */
export const admitSchemaDesc = (value: unknown): Result.Result<SchemaDesc, CompileError> =>
	Result.flatMap(decodeUnadmittedSchema(value), (unadmitted) => {
		const rosters = rostersOf(unadmitted)
		const env: ScalarEnv = {
			kind: "builder",
			roster: (name) => {
				const roster = rosters.get(name)
				return roster === undefined ? undefined : Roster.of(name, roster.order, roster.handles)
			}
		}
		return catchRefusal(() => admittedLevels(unadmitted, env))
	})
