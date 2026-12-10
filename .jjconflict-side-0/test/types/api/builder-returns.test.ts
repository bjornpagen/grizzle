/**
 * A generic builder's type as a caller reads it (test/types/api/builder-returns.ts): over every generic builder of the
 * schema barrel, ReturnType<typeof builder> is no `any`, so a caller's type of a built value is the builder's own. Each
 * builder is a cell of the box; a batch's cells are one program. Oracle: the builder's own value type, which `any` is
 * not.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { builderReturnsBox } from "#test/types/api/builder-returns.dictionary.ts"
import { builderReturnsProgram } from "#test/types/api/builder-returns.ts"

/** Every generic builder of the schema barrel returns its own type to a caller's ReturnType, never `any`. */
export const builderReturns = boxAgreement(finite(word(builderReturnsBox)), {
	box: "every generic builder of public/schema.ts whose result at its type params' bounds holds its result at arguments typed any, its members among them (relation.generated, closed.relation, closed.ordered, schema.extend, unit.sealed, context.*)",
	situations: [],
	notes: () => [],
	program: builderReturnsProgram,
	oracle: { kind: "specification", name: "each builder's own value type, no any" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\t): Relation<Name, Fields, PrimaryKey> =>",
			replacement: "\t): Relation<Name, Fields, readonly [...PrimaryKey]> =>",
			why: "relation's result spreads its key, its old signature: readonly [...PrimaryKey] with PrimaryKey bounded by a nonempty tuple is a list of no length at an argument typed any, which its bound does not hold, so ReturnType<typeof relation> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\t): Relation<Name, Simplify<Written & G>, PrimaryKey> =>",
			replacement: "\t): Relation<Name, Simplify<Written & G>, readonly [...PrimaryKey]> =>",
			why: "relation.generated's result spreads its key, its old signature, so ReturnType<typeof relation.generated> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "): ClosedRelation<Name, Fields, KeyFields> =>",
			replacement: "): ClosedRelation<Name, Fields, readonly [...KeyFields]> =>",
			why: "closed.relation's result spreads its key, its old signature, so ReturnType<typeof closed.relation> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				'\t\tconst N extends ([K] extends ["closedRelation"]\n\t\t\t? string\n\t\t\t: CountOf<OC, unknown, CountFieldIn<OC>>)',
			replacement:
				'\t\tconst N extends ([K] extends ["closedRelation"]\n\t\t\t? string\n\t\t\t: CountFieldIn<OC>)',
			why: "fin's count, its old bound: the owner's drawn fields, none where the owner's type states no heading, so ReturnType<typeof fin> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "const N extends CountOf<C, AnyClosedRelation, NaturalFieldOf<C>>>(",
			replacement: "const N extends NaturalFieldOf<C>>(",
			why: "slots's count, its old bound: NaturalFieldOf<C>, none at an owner typed any or at AnyClosedRelation, so ReturnType<typeof slots> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				"\t\tconst Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>\n\t>(\n\t\tname: Name & LevelName<Name>,",
			replacement:
				"\t\tconst Statements extends ReadonlyArray<Statement>\n\t>(\n\t\tname: Name & LevelName<Name>,",
			why: "schema's statements, their old bound: Statement, whose law names are none, where the laws at an argument typed any are any, so ReturnType<typeof schema> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				"\t\tconst Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>,\n\t\tLeast extends AnySchema = never",
			replacement:
				"\t\tconst Statements extends ReadonlyArray<Statement>,\n\t\tLeast extends AnySchema = never",
			why: "schema.extend's statements, their old bound: Statement, so ReturnType<typeof schema.extend> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				"\t\tconst Relations extends ReadonlyArray<AnyRelation | AnyClosed | AnyVariant>,\n\t\tconst Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>",
			replacement:
				"\t\tconst Relations extends ReadonlyArray<AnyRelation | AnyClosed | AnyVariant>,\n\t\tconst Statements extends ReadonlyArray<Statement>",
			why: "fragment's statements, their old bound: Statement, so ReturnType<typeof fragment> is any and its cell fails."
		},
		{
			file: "packages/engine/src/types/derived/derived.ts",
			original:
				"type ArmsRefusalsIn<Arms> = 0 extends 1 & Arms\n\t? never\n\t: Arms extends UnionArms",
			replacement: "type ArmsRefusalsIn<Arms> = Arms extends UnionArms",
			why: "arms typed any read as every arm's refusal, as they were, where derived's bound reads none: RuleReadOf at derived's bound is true and at an argument typed any every arm's refusal, so ReturnType<typeof derived> is any and its cell fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				"\t<R extends AnyRelation>(target: R, ...extra: readonly []): Mutable<R> =>\n\t\tmutableBuilder",
			replacement:
				"\t<R extends AnyRelation>(target: R, ...extra: ReadonlyArray<never>): Mutable<R> =>\n\t\tmutableBuilder",
			why: "mutable's extra argument is a rest of never, which erases R, so ReturnType<typeof mutable> is any and its cell fails."
		},
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original: "type DerivedListed<R> = 0 extends 1 & R ? never : Extract<R, AnyDerived>",
			replacement: "type DerivedListed<R> = Extract<R, AnyDerived>",
			why: "relations typed any read as a derived relation over no level of the base, as they did, where schema.extend's bound reads none: the level at its bounds states `refused` false and at arguments typed any the derived definition's refusal, so ReturnType<typeof schema.extend> is any and its cell fails."
		}
	]
})
