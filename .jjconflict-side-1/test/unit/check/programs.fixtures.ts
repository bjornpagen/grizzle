/**
 * Program cases built by hand, for the check properties over generated public programs (test/support/oracle/public):
 * a space that draws a case sketch, resolved as the generator resolves it, or takes a case built for one situation,
 * which reaches it on every draw. A built case is a value of the program language (program.ts), over one stored
 * relation and the case's roster, its session, planner settings and restorage taken from a drawn sketch, which decide
 * nothing a check of these properties reads.
 */

import { followed, type Gen, map } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { scalarOfSpec } from "#test/support/oracle/gen/domain.ts"
import {
	type CaseSketch,
	caseSketchGen,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import type {
	CaseRoster,
	HeadItem,
	Match,
	Param,
	ProgramCase,
	ProgramField,
	ProgramRead,
	Root,
	Rule,
	Stored,
	StoredFact,
	Var
} from "#test/support/oracle/public/program.ts"

/**
 * What a property over generated programs draws: a sketch and the case the generator resolves it to, drawn after it on
 * the same tape, or a case built for a situation.
 */
export type ProgramSketch =
	| { readonly kind: "drawn"; readonly sketch: CaseSketch; readonly resolved: ProgramCase }
	| { readonly kind: "built"; readonly built: ProgramCase }

/** Each sketch `sketches` draws, then the case the generator resolves it to. */
const resolvedGen = (sketches: Gen<CaseSketch>): Gen<ProgramSketch> =>
	map(followed(sketches, resolveCase), ([sketch, resolved]): ProgramSketch => ({
		kind: "drawn",
		sketch,
		resolved
	}))

/** The drawn sketches, each resolved as the generator resolves it. */
export const drawnSketchGen: Gen<ProgramSketch> = resolvedGen(caseSketchGen)

/**
 * A sketch of the planted population, resolved to the planted case (generate.ts plantedCase), whose shape is fixed and
 * whose names and values alone are drawn, so what its shape holds every draw of it holds.
 */
export const plantedSketchGen: Gen<ProgramSketch> = resolvedGen(
	map(caseSketchGen, (sketch): CaseSketch => ({ ...sketch, population: "planted" }))
)

/** The case a program sketch is: the generator's resolution of a drawn one, or the built one. */
export const programCaseOf = (s: ProgramSketch): ProgramCase =>
	s.kind === "drawn" ? s.resolved : s.built

/**
 * A built case's reads over its relations, each holding the facts `facts` states of it and every other none, its
 * session, planner settings and restorage those of a drawn sketch.
 */
export const builtWithFactsGen = (
	relations: Arr.NonEmptyReadonlyArray<Stored>,
	facts: ReadonlyMap<string, ReadonlyArray<StoredFact>>,
	reads: Arr.NonEmptyReadonlyArray<ProgramRead>
): Gen<ProgramSketch> =>
	map(caseSketchGen, (sketch): ProgramSketch => ({
		kind: "built",
		built: {
			schema: { relations, roster, nameKinds: new Set() },
			facts: new Map(Arr.map(relations, (r) => [r.name, facts.get(r.name) ?? []] as const)),
			perturbation: sketch.perturbation,
			ambient: sketch.ambient,
			restorage: sketch.restorage,
			reads
		}
	}))

/** A built case's reads, over its relations holding no facts. */
export const builtGen = (
	relations: Arr.NonEmptyReadonlyArray<Stored>,
	reads: Arr.NonEmptyReadonlyArray<ProgramRead>
): Gen<ProgramSketch> => builtWithFactsGen(relations, new Map(), reads)

/** int4, the one field type of the built relations. */
export const int4: ScalarType = scalarOfSpec({ carrier: "int4" })

/** The case's roster: three handles, as the generator's. */
export const roster: CaseRoster = {
	kind: "roster",
	name: "User",
	handles: ["Red", "Green", "Blue"],
	id: {
		name: "id",
		kind: "handle",
		type: scalarOfSpec({
			carrier: "code",
			roster: { closed: "User", handles: ["Red", "Green", "Blue"] }
		})
	}
}

/** An int4 field. */
export const intField = (name: string): ProgramField => ({ name, kind: "int4", type: int4 })

/** R(k int4, v int4), keyed by k: the built cases' stored relation. */
export const rKey = intField("k")
export const rValue = intField("v")

export const R: Stored = {
	kind: "stored",
	name: "R",
	fields: [rKey, rValue],
	primaryKey: [rKey],
	candidates: []
}

/** A variable of a field. */
export const varOf = (id: number, field: ProgramField): Var => ({ id, field })

/** One int4 literal. */
export const intLiteral = (n: bigint): TypedLiteral => ({ kind: "int", value: n })

/** A rule of `matches` delivering `head`, filtered by nothing. */
export const ruleOf = (
	matches: Arr.NonEmptyReadonlyArray<Match<never>>,
	head: ReadonlyArray<HeadItem>,
	where: Rule<never>["where"]
): Rule<never> => ({
	matches,
	where,
	between: [],
	inSets: [],
	allens: [],
	pointIns: [],
	connectives: [],
	negations: [],
	head
})

/** A head item delivering a variable under its own field's name. */
export const headVar = (x: Var): HeadItem => ({ kind: "var", name: x.field.name, var: x })

/** A set of one rule, delivered as a set. */
export const rootOf = (rule: Rule<never>): Root => ({
	heading: Arr.map(rule.head, (h) => ({
		name: h.name,
		type: h.kind === "var" ? h.var.field.type : h.type
	})),
	arms: [rule],
	bound: { kind: "set" },
	stage: { kind: "unnamed" },
	attachments: [],
	delivery: { kind: "set" }
})

/** A query read of `root`, binding `params` and reading the relation parameters `relations`. */
export const queryRead = (
	root: Root,
	params: ReadonlyArray<Param>,
	relations: Extract<ProgramRead, { readonly kind: "query" }>["relations"]
): ProgramRead => ({ kind: "query", query: root, params, relations, probe: { kind: "none" } })
