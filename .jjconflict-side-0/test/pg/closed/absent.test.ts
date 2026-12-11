/**
 * A closed read at a key its relation may lack is total, on PostgreSQL 19: each `C.at` stands at a key proved held, by
 * the relation's rows or inside a guard of `C.has` over its terms, so the rule that reads it is two-valued and its
 * author states, as a guard's otherwise, what holds where the key is absent.
 *
 * The documented domain: `C.has` of a key no row holds is false; `C.row` of a prefix the relation completes nowhere is
 * the empty set; `Logic.when(C.has(k…), () => term, otherwise)` is the term where the relation holds the key and its
 * otherwise where it does not, and `Logic.whenHolds(C.has(k…), () => φ, otherwise)` the same of a predicate; a closed
 * read at a key the relation holds at every value its terms can be reads that row. A row check holds where its
 * predicate is true, a selection keeps the rows it is true of, and a generated field stores its term.
 *
 * Each case draws a world: rosters Kind and Flag of one to three and one to eight handles, so a set over Flag is padded
 * by seven bits down to none; Pick, keyed by a kind, whose payload is a flag, an integer, a numeric(3, 1), a text, a
 * domain over an integer and a refined text, holding a drawn subset of the kinds; FlagRel, a set of (from, to) flags,
 * whose row of a flag is its completions, empty for a flag it completes nowhere; FlagW, a flag's integer weight,
 * holding a drawn subset of the flags; Allowed, a set of (kind, flag) pairs; and Slot, keyed by a kind and a flag,
 * whose payload is a flag, holding every pair. A flag is the row's own; the picked one,
 * `Logic.when(Pick.has(kind), () => Pick.at("flag", kind), last)`, the last flag where Pick lacks the kind; the slotted
 * one, Slot.at("slot", kind, flag) bare, which Slot holds at every closed id the row's fields can be, so FlagRel.row of
 * it is the double lookup; or, inside a guard, Pick.at("flag", kind) bare. A read is a Pick payload field, guarded by
 * its own `Logic.when` with a literal no world draws or bare inside a guard; a flag; or FlagRel.row, a weight
 * `Logic.when(FlagW.has(f), () => FlagW.at("w", f), 9)`, `Bit.singleton` or the union of the own flag's FlagRel.row
 * with a singleton, each at a flag. A presence is `C.has` of Pick at the row's kind, of FlagW or Allowed at a flag, or
 * of FlagRel at two flags. Its positions:
 *
 * - two row checks, each a drawn predicate: a read equal to the row's field of its type or to a literal,
 *   `Bit.subset(FlagRel.row(f), flags)` and its converse, a flag's membership in a set,
 *   `Bit.subset(Bit.singleton(f), set)` of a flag in the row's flags or a FlagRel.row, the downstream membership of the
 *   own flag in FlagRel.row of the flag its kind picks, a presence or its negation, the kind equal or unequal to a
 *   handle, AND, OR and NOT of them, and the guard `Logic.whenHolds(Pick.has(kind), () => φ, otherwise)`, φ a leaf
 *   reading Pick bare at the kind and otherwise a drawn boolean;
 * - a containment of a selection's (kind, flag) into Allowed, under a drawn predicate: a table CHECK whose guard is
 *   the selection;
 * - a key over a selection's integer, under a drawn predicate: a law column `CASE WHEN φ THEN n END`, which grizzle's
 *   writer probes by a query that lowers the selection again, and which no borrow reads: a write's borrow never looks
 *   the relation it writes up at a key its probe binds (analysis/isolation/borrows.ts memberBorrows looksUpWritten).
 *   Each drawn row is written at every kind, so a row the selection keeps and one it leaves out share their integer;
 * - a generated field of each read, each its own relation: a closed id at the picked and at the slotted flag; an
 *   integer, a numeric, a text, a domain and a refined text read by Pick under its guard; a set read by FlagRel.row at
 *   the own, the picked and the slotted flag; a weight at the own and at the picked flag; the singleton of the own and
 *   of the picked flag; and the union of the own flag's FlagRel.row with the picked flag's singleton. A guarded read
 *   stores its payload where the key is held and its literal where it is absent;
 * - a fold, the sum of an ordered family's integers under a drawn selection of its members. On the host, grizzle's
 *   writer fills it: an owner with every row nested as its members, a stored owner one member put at a time at its
 *   end, and a refill past the first owner's deleted first member; each owner's total must be the sum over the members
 *   the selection makes true, a guard's otherwise deciding a member whose kind Pick lacks. On the server, each stored
 *   member's after set to its other branch (its before where the selection is true, its stepped value where it is
 *   false) must be refused by the fold's CHECK, 23514, wherever its integer is not 0. Coverage requires a member
 *   stepped by a selection that is one set read, true at the empty set of a flag completed nowhere, which the host's
 *   fill reads as the domain does; the generator constructs it for a case whose turn aims at it (emptySetFoldGen).
 *
 * Each drawn row is written into each relation by grizzle's writer through the full world's served workload, one
 * insert per call: into a generated relation through the one insert of them all whose call holds the row in that
 * relation alone, and into each other relation through its own. The oracle is the documented domain restated over the
 * world's rows, two-valued: every read has a value. A lawful row is accepted; an unlawful one is `invariant-rejected`
 * naming its relation's one law; and every stored generated value is the read's, a set its exact bits.
 *
 * The planted bugs: a C.row of a prefix completed nowhere read as NULL refuses a subset check and a generated set the
 * domain stores empty; a C.has read as NULL or true at an absent key, on the host or in PostgreSQL, takes a guard's
 * branch where its otherwise holds, refuses a negated presence the domain holds and steps a fold's member its
 * selection makes false; a guard whose otherwise is dropped or swapped decides every row Pick lacks the kind of
 * otherwise; a host evaluator that cannot evaluate a guard at an absent key refuses a fold write; a fold CHECK that
 * steps where `NOT φ` fails, not where φ holds, refuses the host's fill of such a member; a singleton whose bit is set
 * at its code plus one, or counted from the right, stores another set and decides a membership otherwise; and a
 * membership in a closed row that reads the key set at the code before the row's prefix decides the downstream
 * membership by another key's bit.
 *
 * The world's Flag has one to eight handles, so a set over it is a whole byte (eight flags) or padded, and a singleton
 * meets the first and the last code.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	absentCase,
	caseGen,
	emptySetFoldGen,
	type Feature,
	situations
} from "#test/pg/closed/absent.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A closed read is total: every rule reading one is two-valued, a guard's otherwise holding where the key is absent.
 *
 * Its pre-conversion budget: runs 24, coverage cases 64 (test/pg/closed/absent.test.ts at d8eed1786).
 */
export const aClosedReadIsTotalSoEveryRuleThatReadsOneIsTwoValuedAGuardsOtherwiseHoldingWhereItsKeyIsAbsent =
	property.explore(
		steeredAt(caseGen, {
			"a fold steps a member its selection, one set read, makes true at the empty set of a flag completed nowhere":
				emptySetFoldGen
		}),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: situations satisfies ReadonlyArray<Reached<Feature>>,
			check:
				({ substrate }, c: Case<Feature>) =>
				(value2) =>
					Effect.provideServiceEffect(
						absentCase(value2, c),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					).pipe(bounded),
			oracle: {
				kind: "specification",
				name: "the documented domain over the world's rows: C.has false at an absent key, C.row empty where nothing completes its prefix, Logic.when and Logic.whenHolds over C.has their branch where the key is held and their otherwise where it is absent, two-valued logic, a selection holding where it is true, and a generated field storing its term"
			},
			budget: { floor: 6, steered: 64 },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/expr/index.ts",
					original:
						'\t\t? closedRead(site, set, [...set.args.map(lower), lower(code)], { kind: "has" })\n',
					replacement:
						'\t\t? closedRead(site, set, [lower(code), ...set.args.map(lower)], { kind: "has" })\n',
					why: "A membership in a closed row reads the key set at the code before the row's prefix, FlagRel.has(f, g) for f in FlagRel.row(g): the required situation of a membership the reversed pair decides otherwise (a check decides a membership in a FlagRel row that the reversed pair decides otherwise) reads its other value there, and the check reading it goes red wherever that membership decides it."
				}
			]
		}
	)
