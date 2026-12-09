/**
 * What a login serving records costs (schema/budget/served-records.ts): flat records, and records of an array of
 * options two levels deep, each written 10 and 20 times over one schema, each unit its records, their level, their
 * read,
 * a reader role and a login serving the read, each program checked alone by one checker. A login judges its roles and
 * workloads by one verdict each, so the records' types, whose relations carry their parent's and their attachments',
 * are never instantiated again through a mapped copy of the login's lists.
 *
 * Properties: every program typechecks with no diagnostic, and each unit the larger program adds costs at most its
 * shape's budget. Oracle: the compiler's own counts (test/support/types/batch/measured.ts), against each shape's
 * budget, its slope measured plus half the least a kill adds (served-records.ts addedAtMost). Beside it, the growth
 * gate: every shape's units in one level, one role and one login, at 2, 4 and 6 units, grow no faster than linearly,
 * exactly (test/support/growth.ts incrementsDoNotGrow), so no unit costs more for the units before it.
 */
import { costGate, growthGate } from "#test/support/types/batch/measured.ts"
import { servedRecords, servedGrowth } from "#test/types/schema/budget/served-records.dictionary.ts"
import { servedCost, servedShapeName } from "#test/types/schema/budget/served-records.ts"

/** Each shape's added unit costs at most its budget. */
export const cost = costGate(servedRecords, {
	box: "every shape of records a login serves",
	name: servedShapeName,
	measure: servedCost,
	oracle: {
		kind: "universal",
		name: "the compiler's own counts, against each shape's budget"
	},
	kills: [
		{
			file: "packages/engine/src/program/workload/login.ts",
			original: "\t\tRolesOver<Base, Roles[number]> &",
			replacement: "\t\t{ readonly [K in keyof Roles]: RolesOver<Base, Roles[K]> } &",
			why: "A login judges its roles by a mapped copy of their list, each member's verdict at its place, as before the verdict: the roles' array is related to that copy, its methods' generic signatures instantiated through every level of records whose attachments nest: a unit of flat records costs 12,105 instantiations against its budget of 10,294, and one of records of an array of options 35,296 against 32,189."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original:
				"\t: [Need] extends [never]\n\t\t? never\n\t\t: HeldFields<Need, EntriesIn<HeadEntries<H>, Need>>",
			replacement: "\t: HeldFields<Need, EntriesIn<HeadEntries<H>, Need>>",
			why: "A key whose fields are inputs or fixed, which needs nothing, reads the head's entries anyway: each query's rule over P at a parameter reads its head's terms for a key it holds by the parameter, so a unit of flat records costs 10,368 instantiations against its budget of 10,294."
		},
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original: "\t: true extends LevelMatch<LevelsOf<S>, IX>\n\t\t? true\n\t\t: false\n",
			replacement:
				"\t: true extends LevelMatch<LevelsOf<S>, IX>\n\t\t? true\n\t\t: [IX] extends [Invariant<EmptyLevel>]\n\t\t\t? true\n\t\t\t: false\n",
			why: "The empty level is admitted in IsLevelOf's refusal branch, a level of every level, so every test of a level that is not one, a login's of each workload over a role, a role's of each records level it does not hold, tests the empty level too: a unit of flat records costs 10,321 instantiations against its budget of 10,294."
		}
	]
})

/**
 * Each shape's units in one level, one role and one login typecheck at 2, 4 and 6 units with no diagnostic, each step
 * adding types and instantiations, its instantiations growing no faster than linearly.
 */
export const growth = growthGate(servedGrowth, {
	box: "every shape's units of records in one level, one role and one login",
	kills: [
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original: "\t\t\t\t\t? ClashOf<R, UnderName<Declared<Relations>, NameOf<R>>>\n",
			replacement:
				"\t\t\t\t\t? ClashOf<R, Listed<Relations[number]> extends infer X ? (X extends unknown ? (NameOf<X> extends NameOf<R> ? X : never) : never) : never>\n",
			why: "A level's relations are checked against each other pairwise, each element's clashes found by a walk of every relation of the list (ClashesOf) where it reads the one name it declares off the list's record, so a unit costs more for the units before it: flat records in one level, role and login instantiate 91,370 at 2 units, 103,278 at 4 and 115,300 at 6, the second step adding more than the first; the property fails."
		}
	]
})
