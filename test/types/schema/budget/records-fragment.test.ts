/**
 * What a fragment holding records costs (schema/budget/records-fragment.ts): flat records, records of an array of
 * options two levels deep, and records of a document scan (pantry's documentScanOf's shape: an array of nodes, each
 * with
 * an option chain three deep and arrays of arrays under one name twice), each written 10 and 20 times over one schema,
 * each unit a query, its records and a fragment holding the records' relations and their own laws, each program
 * checked alone by one checker. The records hold their
 * relations and laws as unions of the members alone, read once their query is known (types/schema/records.ts
 * RecordsHeld), each relation one type for one child, so the fragment's statements, read back by name, are related
 * member by member and never through the recursion over the attachment tree that built them.
 *
 * Properties: every program typechecks with no diagnostic, and each unit the larger program adds costs at most its
 * shape's budget. Oracle: the compiler's own counts (test/support/types/batch/measured.ts), against each shape's
 * budget, its slope measured plus half the least a kill adds (records-fragment.ts addedAtMost). Beside it, the growth
 * gate: every shape's units in one fragment, at 2, 4 and 6 units, grow no faster than linearly, exactly
 * (test/support/growth.ts incrementsDoNotGrow), so no unit costs more for the units before it.
 */
import { costGate, growthGate } from "#test/support/types/batch/measured.ts"
import {
	recordsFragments,
	fragmentGrowth
} from "#test/types/schema/budget/records-fragment.dictionary.ts"
import { fragmentCost, fragmentShapeName } from "#test/types/schema/budget/records-fragment.ts"

/** Each shape's added unit costs at most its budget. */
export const cost = costGate(recordsFragments, {
	box: "every shape of records a fragment holds beside their laws",
	name: fragmentShapeName,
	measure: fragmentCost,
	oracle: {
		kind: "universal",
		name: "the compiler's own counts, against each shape's budget"
	},
	kills: [
		{
			file: "packages/engine/src/types/schema/records.ts",
			original: "type Boxed<X> = readonly [X]",
			replacement: "type Boxed<X> = X",
			why: "Records hold their relations and laws as the unions the recursions over the attachment tree built, each carrying its alias and arguments, the query's attachment phantom among them, which holds each attached query whole; reading the fragment's statements back relates them through the alias's variance, the recursion instantiated over markers, and into the queries: a unit of records of a document scan costs 113,217 instantiations against its budget of 100,144."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original:
				"\t: [Need] extends [never]\n\t\t? never\n\t\t: HeldFields<Need, EntriesIn<HeadEntries<H>, Need>>",
			replacement: "\t: HeldFields<Need, EntriesIn<HeadEntries<H>, Need>>",
			why: "A key whose fields are inputs or fixed, which needs nothing, reads the head's entries anyway: each query's rule over P at a parameter reads its head's terms for a key it holds by the parameter, so a unit of flat records in a fragment costs 4,964 instantiations against its budget of 4,913."
		}
	]
})

/**
 * Each shape's units in one fragment typecheck at 2, 4 and 6 units with no diagnostic, each step adding types and
 * instantiations, its instantiations growing no faster than linearly.
 */
export const growth = growthGate(fragmentGrowth, {
	box: "every shape's units of records in one fragment",
	kills: [
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original: "\t\t\t\t\t? ClashOf<R, UnderName<Declared<Relations>, NameOf<R>>>\n",
			replacement:
				"\t\t\t\t\t? ClashOf<R, Listed<Relations[number]> extends infer X ? (X extends unknown ? (NameOf<X> extends NameOf<R> ? X : never) : never) : never>\n",
			why: "A level's relations are checked against each other pairwise, each element's clashes found by a walk of every relation of the list (ClashesOf) where it reads the one name it declares off the list's record, so a unit costs more for the units before it: flat records in one fragment instantiate 90,838 at 2 units, 100,654 at 4 and 110,676 at 6, the second step adding more than the first; the property fails."
		}
	]
})
