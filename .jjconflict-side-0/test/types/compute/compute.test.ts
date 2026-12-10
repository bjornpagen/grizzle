/**
 * The scalar type/engine agreement (test/support/agreement/compute.ts): every drawn term, predicate, aggregate, host
 * value and member read typechecks exactly when the engine builds and compiles it; a refusal the types name by a
 * Refusal names the engine's reason, every other refusal is structural; and an admitted case's term type, SQL type,
 * head and parameters equal the engine's, each asserted exactly. Each case is a block of one program a batch checks
 * disarmed. Oracle: the engine's construction and compilation of each case. The witnesses reach every construct
 * admitted and, where the catalogue can refuse it, refused, every Refusal the scalar catalogue names and every
 * inference the program asserts; the kept cases, a box of their own, reach by construction what a drawn case may miss.
 */
import { ReplayToken, property } from "@bjornpagen/testing/property"
import {
	computeAimed,
	computeKeptRequired,
	computeProgram,
	computeReached,
	computeSituations
} from "#test/support/agreement/compute.ts"
import { agreement, boxAgreement } from "#test/support/types/batch/agreement.ts"
import { computeKept } from "#test/types/compute/compute.dictionary.ts"

/**
 * Over drawn cases, the types admit exactly what the engine compiles, name its refusal, and infer its types. Its space
 * is aimed (computeAimed): a steered case whose turn aims at a pending situation is the case constructed to reach it,
 * so the steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/types/compute/compute.test.ts's compute property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 150, the runner's default it ran at, which cost no more than the pre-conversion suite's rotating
 *   count of 400 (budgets/r2/compute.*.txt, ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure, 2026-11-16); steered,
 *   one case per situation: each steered case reaches the situation its turn aims at by construction (compute.ts
 *   computeAims, a case for every required situation, derived from the tables that give each construct, note and
 *   verdict its case), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so no situation is pending after as many steered cases as there are situations, where 1200
 *   were measured, a search that needed 1050 and once 750, its aims drawn toward a situation rather than at it
 */
export const compute = agreement(
	computeAimed,
	{
		situations: computeSituations,
		budget: { floor: 38, steered: computeSituations.length },
		notes: computeReached,
		program: computeProgram,
		oracle: {
			kind: "second-implementation",
			name: "the engine's construction and compilation of each case"
		},
		kept: [
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.1.3.0.0.0.0"
				),
				reason:
					"a cast of Cell's id into its own type, Type.cast(cell.id, Cell.fields.id, idKey), the id the tests' Id domain over uuid since 74d2ff677: the program names the domain's host type through Cell.fields.id, where the case died drawing it, no field of Cell named as the Id domain's (NEGZERO2's replay at main)",
				since: "2026-11-20"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:1i.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.3.0.0.0.4.0.0.0.0.0"
				),
				reason:
					'steered phase at 0x60b58fe0, case 36, shrunk: Logic.le(0, Type.literal(Cell.fields.id, toId("2.50"))), two faults in one case, the literal first and a uuid its field refuses, where the engine stops at the typed literal it builds first and the types name the literal first: a case carries one fault (besideOperand); minted again on main after the cut by the kill it holds, the comparison drawn opposite as any other operand; minted again unsteered once every situation had a case of its own, the situation its turn aimed at, le, now drawn by its aim: its tape a swarm of le, literal first and typed operand at full weight, the literal 0 first and the operand beside it drawn over the id of Cell as a typed literal, "2.50", which besideOperand keeps as the field; besideOperand gone, the typed literal drawn as written, the case\'s verdict FirstTerm, which TypeScript states of le over toId\'s result, an Id of whatever toId is passed, where the engine refuses the uuid first: a call over a constant its mint makes a value of its field is judged over the field (mintedHosts)',
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.1.0.1.1.1.1.0.0.1.1.1.0.0.0.0.1.0.1.1.0.1.1.0.0.0.0.1.1.0.1.1.1.1.1.0.0.1.1.1.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.q.7.0.1.0.1.1.0.2.0.0.0.1.1"
				),
				reason:
					"rotating seed 0xeac02319, case 1617, shrunk: Logic.when(Text.matches(cell.body, lexicalForm(Cell.fields.small)), (g) => Text.concat(g, r.param(\"p0\", Cell.fields.body)), Type.base(cell.body)), a match against a Pattern, which refines its subject to text of the subject's and the pattern's languages, a text of no domain, so the engine refuses the branch's concatenation beside a Body parameter, where the types gave the branch's subject Body and admitted it",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.1.1.1.1.1.1.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.1.0.0.0.4.c.4.0.0.0.1.0.1.3.0.0"
				),
				reason:
					"GATE-GREEN's replay at main, shrunk: Text.matches(Type.literal(Cell.fields.text, 0), Type.literal(Cell.fields.text, \"2.50\")), two faults in one case, a subject constant its field refuses and a constant pattern, where the engine stops at the subject's constant it builds first and the types name the pattern by its Refusal: a case carries one fault (patternBeside), the pattern kept as the field it was drawn over, Text.matches(Type.literal(Cell.fields.text, 0), cell.text); patternBeside gone, the pattern drawn as written, the case's verdict the pattern's Refusal, which TypeScript states by the pattern alone whatever the subject, Type.literal's never (Stated never)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.1.0.0.1.0.0.1.0.5.1.0.0.0.1.1.0.0.0.0.2"
				),
				reason:
					"RED-E's replay at main (FOUND.md RED-E (4)), shrunk: Bit.disjoint(Num.neg(cell.dec), \"x\"), a string opposite a numeric term, which the engine refuses as no decimal before it refuses a disjointness over a numeric, where the types refuse the disjointness structurally: the string stood at no field, read as written, so the engine's refusal was expected the engine's decision the types admit; a value opposite a term is read at the first field of the type the engine builds it at (termField), cell.dec's, where it stands in as a decimal and the engine refuses the disjointness as the types do",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.3.0.0.1.5.f.0.0.0.3.1.0.3"
				),
				reason:
					"rotating seed 0x20fb927a, case 2161, shrunk: Num.floor(Num.add(cell.cents, -1n)), a value its domain refuses opposite cell.cents inside a call the engine refuses for its operand's type, an exact integer where floor takes a numeric, which the engine builds before it judges any value, where the types refuse the value at the call that reads it and Num.floor states no refusal over a refused call's result: the value's refusal is the case's whatever the engine names first, an operation's operands checked as calls of their own (Checking), as a range guard's bound's was",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.3.0.4.0.0.5.f.0.1.0.0.1.1.0.0.0.1.e"
				),
				reason:
					"the full suite at ba3abb8b (seed 0xf577f057, case 316), shrunk: Logic.eq(Num.add(cell.small, cell.id), true), two faults in one case, operands of two types inside the first operand and a boolean compared opposite it, where the engine stops at the addition it builds first and the types refuse the boolean at its own position, whatever the first operand is: a position's Refusal is the case's, which TypeScript states by the boolean alone whatever the first operand's type (Stated never)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.4.2.1.0.0.0.1.e.0"
				),
				reason:
					"S-TYPECLI's fuzz at main 166897fe (seed 0xe6eb41e9, case 3458): Logic.in(0, [true]), two faults in one call, a literal first and a boolean listed, where TypeScript reports a call's first failing argument alone, the literal's by FirstTerm, and the agreement expected the boolean's Refusal, which every position stated whatever the call's earlier arguments held: a call's verdict is its first failing argument's, a literal first's FirstTerm ahead of what it states of its later arguments (checkedCall)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.1.1.0.1.0.1.0.1.0.0.0.0.1.0.1.0.0.0.1.1.1.1.1.0.0.1.0.1.1.1.0.1.0.0.1.1.1.1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.1.1.0.1.0.0.0.0.n.0.0.0.0.0.1.0.0.0.0.0.1.0.0.2.0.0"
				),
				reason:
					"S-TYPECLI's gate at main c8b9f8a7 (seed 0x42e6054d, case 1107), shrunk: Logic.cond(Logic.le(cell.id, Type.literal(Cell.fields.id, toId(\"2.50\"))), Num.add(cell.small, cell.small), cell.small), two faults in two calls, a uuid constant of no uuid's form and an exact branch beside a plain one, where the engine stops at the constant and TypeScript judges Type.literal and the cond each at its own site, the cond over Type.literal's declared type: the cond's Refusal is the case's whatever the constant, which toId makes a value of Cell's id of whatever it is passed (mintedHosts)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:7.0.1.1.1.0.1.1.1.0.0.0.1.1.1.1.1.1.1.1.0.1.1.0.1.1.1.1.1.1.1.1.1.0.0.1.1.1.1.1.1.1.1.1.1.1.1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.0.0.0.0.11.8.0.0.0.0.1.0.0.0.2.0.0.0"
				),
				reason:
					"S-TYPECLI's gate at main c8b9f8a7 (seed 0x45e3be87, case 86), shrunk: Logic.when(Num.isFinite(r.param(\"p0\", Cell.fields.small)), (g) => Num.add(g, 0), r.param(\"p0\", Cell.fields.small)), a when's branch's call judged as a case of its own, its guarded parameter at no subject, which the engine builds as no term and refuses as a literal first, where TypeScript reads a term first and refuses the guard alone: a branch's call over its subject is judged inside its when, under the guard's subject, none where TypeScript types the guard never (branchVerdict)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.1.1.1.1.1.1.1.1.1.1.1.1.1.1.0.1.1.0.1.0.0.1.1.1.1.1.0.1.1.1.1.1.1.0.0.1.1.1.0.1.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.0.0.0.0.10.7.0.0.0.0.0.0.0.2.0.0.0"
				),
				reason:
					'S-TYPECLI\'s gate at main c8b9f8a7 (seed 0x93b89d2b, case 608), shrunk: Logic.when(Text.matches(r.param("p0", Cell.fields.text), lexicalForm(Cell.fields.small)), (g) => Text.concat(g, "2.50"), r.param("p0", Cell.fields.text)), admitted by the types, where the branch\'s call over its guarded parameter, judged as a case of its own, was expected FirstTerm: a branch\'s call over its subject is judged inside its when, as the engine builds it over the guard\'s subject (branchVerdict)',
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:17.0.0.0.0.0.0.0.0.1.1.0.1.0.1.1.0.1.0.1.1.1.1.1.1.1.0.1.0.1.0.0.1.0.0.1.1.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.1.0.0.0.0.0.k.0.0.0.1.0.3.2.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"S-TYPECLI's fuzz at main 1ded65a0 (rotating seed 0xddc5a2d1, case 2875), shrunk: Logic.cond(Logic.eq(cell.small, 0), cell.cents, toCents(0n)) in a find, a domain's literal as the otherwise beside a term of its domain, where the types read the cond's values as cell.cents's and the literal's own, Marked<bigint, S> | (0n & HostMark<S>), which Equals tells from the engine's head, cell.cents's Infer: a value opposite a term delivers the term's column's values (ValuesOf)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.1.0.0.0.4.0.1.0.0.h.2.0.0"
				),
				reason:
					"S-TYPECLI's gate at main 6beb9431 (rotating seed 0x909fcd1a, case 706), shrunk: Logic.gt(0, Type.literal(Cell.fields.day, \"2.50\")), two faults in one case, a literal first and a constant of no host of its field, where the engine names the literal first and the types the constant alone, Type.literal's never, beside which gt states no FirstTerm: a case carries one fault (besideOperand), the constant kept as the field it was drawn over, Logic.gt(0, cell.day); besideOperand gone, the constant drawn as written, the case's verdict the engine's refusal of it, which TypeScript refuses at Type.literal in no Refusal's words, its type never, over which gt states nothing: where TypeScript reports refusals in no Refusal's words alone, its first is the case's (verdictOf); the engine since refusing the constant in its own words as it builds Type.literal, before gt, the case's verdict is those words either way, and it holds a constant of no host of its field as no parameter (mintedHosts), verdictOf's report held by the kept quotient beside a literal first (computeKeptCases)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.1.1.0.0.0.1.1.0.1.0.1.1.0.0.0.0.0.0.1.0.1.0.1.1.1.0.1.1.0.1.0.1.0.0.1.0.0.1.1.0.1.1.1.1.1.0.1.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.n.5.1.3.1.0.1.1.0.0.1.0.1.0.1.0.0"
				),
				reason:
					"S-TYPECLI's gate at 6beb9431 with ValuesOf fixed (rotating seed 0x95263bb5, case 446), shrunk: Logic.when(Text.matches(cell.text, Text.pattern(0)), (g) => Type.cast(g, Cell.fields.id, idKey), cell.id), a pattern source of no string, which the engine refuses as it builds the pattern, and a cast of the branch's text into a uuid PostgreSQL has none of, where TypeScript refuses the source by its type alone, types Text.pattern a Pattern all the same and judges the branch, naming the cast's Refusal: a pattern the engine builds none of flows on as a Pattern (patternChecked)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.0.1.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.4.5.0.4.0.0.5.0.0.1.e.0"
				),
				reason:
					"the full suite at 180ba376 (rotating seed 0x7a75c28e, case 410), as S-TYPECLI's sweep had at 124ab58e, shrunk: Logic.in(Type.literal(Cell.fields.divisor, toDivisor(0)), [true]), a divisor constant its domain refuses first and a boolean listed, where TypeScript refuses the constant at Type.literal by its domain's Refusal, its type never, over which in checks no values, and the agreement expected the boolean's Refusal, which it stated whatever the call's first operand: a call over an argument TypeScript types never states only what it states of its arguments alone (checkedCall)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.1.0.0.0.4.2.1.0.0.0.1.0.0.c.1.1.0"
				),
				reason:
					"G-SERVE's rotating stream (seed 0x68c34b37, case 2404), shrunk, red at main b4b02361: Logic.between(0, Type.literal(Cell.fields.id, toId(\"2.50\")), Type.literal(Cell.fields.text, 0)), a literal first beside a minted uuid of no uuid's form and a text constant of no text, where the engine refuses the uuid first and TypeScript refuses the text constant at Type.literal, its type never, over which between states no FirstTerm: a call over an argument TypeScript types never states only what it states of its arguments alone (checkedCall), and the case's verdict is the engine's, in its own words (verdictOf)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:13.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.3.4.0.4.0.3.0.3"
				),
				reason:
					"S-TYPECLI's gate at main 0e46b019 (rotating seed 0x194ffafb, case 2768), shrunk, red at bare main alike: Type.cast(Type.literal(Cell.fields.epoch, toEpochDay(-1n)), Cell.fields.cents, centsKey), a constant of int8 cast into Cents, which declares nonnegative, where the engine judges the constant against the domain before any SQL (DomainLiteral) and TypeScript admitted the cast, typing -1n a Cents with its declared facts: Type.cast refuses a constant it hands its target's domain as it is that the types see lack a declared fact (KeepsValue, a3d291b1)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/types/compute/compute.test.ts#compute:-:0.0.0.0.0.0.0.1.1.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.5.1.0.1.3.f"
				),
				reason:
					"S-TYPECLI's fuzz at main 661b031c, a kill of verdictOf applied (rotating seed 0x3de1d704, case 2891), red unkilled alike: Num.div(cell.money, Num.add(cell.money, cell.money)), money over exact money, which the engine widens into exact money and divides by no operator, money / money its one quotient of money (cash_div_cash), where the types took exact money opposite money as every arithmetic does (Meets) and named the divisor's nonzero Refusal, and admitted the quotient of a divisor proved nonzero: no exact money stands on either side of a quotient (DividendSql, Divisor)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/types/compute/compute.ts",
				original:
					'type Divisor<X, S extends SqlTag> = Exclude<Operand<X, S>, { readonly sql: "exact money" }>\n',
				replacement: "type Divisor<X, S extends SqlTag> = Operand<X, S>\n",
				why: "A quotient takes exact money opposite money, as every arithmetic does (Meets), so the types name the divisor's nonzero Refusal where the engine widens money into exact money and finds no quotient over the two: the kept Num.div(cell.money, Num.add(cell.money, cell.money)) fails."
			},
			{
				file: "packages/engine/src/types/compute/compute.ts",
				original:
					"\t\t\tDomainAdmits<Every<[Casts<A, X, S, D, F>, KeepsValue<S, F, T>]>, DeclaredOf<D>, LX>,\n",
				replacement: "\t\t\tunknown,\n",
				why: "Type.cast states no domain refusal of a constant it hands its target's domain as it is, so it types a value the domain refuses as the domain's, its declared facts claimed, where the engine judges the constant before any SQL (DomainLiteral): the kept Type.cast(Type.literal(Cell.fields.epoch, toEpochDay(-1n)), Cell.fields.cents, centsKey) fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original:
					"\t\t\t\t\treadsSubject(t.body) ? this.#branch(guard.flow, t.otherwise) : this.#top\n",
				replacement: "\t\t\t\t\tthis.#top\n",
				why: "A when's branch is checked outside its guard's subject, so its call over its guarded parameter is judged as a case of its own and states FirstTerm, the parameter built at no subject as no term, where TypeScript reads the guard's subject first: the kept Logic.when(Text.matches(...), (g) => Text.concat(g, \"2.50\"), ...) fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: 'const mintedHosts: ReadonlySet<FieldName> = new Set<FieldName>(["id"])\n',
				replacement: "const mintedHosts: ReadonlySet<FieldName> = new Set<FieldName>()\n",
				why: 'A constant of no host of its field is never at Type.literal whatever its mint, so a call over a uuid constant of no uuid\'s form states nothing of its own, where toId mints an Id of whatever it is passed and TypeScript judges every call over it: the kept Logic.le(0, Type.literal(Cell.fields.id, toId("2.50"))) is expected the engine\'s words alone, where TypeScript names the literal first, and the kept Logic.cond(Logic.le(cell.id, Type.literal(Cell.fields.id, toId("2.50"))), Num.add(cell.small, cell.small), cell.small) the same, where TypeScript names the cond\'s Refusal; both fail.'
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\treturn { typed: refused, never: refused }\n",
				replacement: "\treturn { typed: refused, never: [] }\n",
				why: "A boolean compared opposite a first operand TypeScript types never states no Refusal, so a case that faults inside its first operand is expected the engine's first reason, in its own words, where TypeScript names the boolean by its Refusal whatever the first operand's type: the kept Logic.eq(Num.add(cell.small, cell.id), true) fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original:
					"\t\t\tArr.findFirst(Rec.keys(refusalNotes), (named) => named === reason.refusal),\n",
				replacement:
					"\t\t\tArr.findFirst(Rec.keys(refusalNotes), (named) => named === reason.refusal && named !== booleanRefusal),\n",
				why: "The agreement's reading of the engine's refusals (claimOf) no longer knows the boolean literal's Refusal the types name, so a comparison of a term with a boolean, Logic.eq(cell.flag, true), is expected refused structurally in the engine's words where the types name it: the aimed case fails."
			},
			{
				file: "packages/engine/src/types/compute/scalar.ts",
				original: "export type NoLiteralPattern<B> = [LiteralValueOf<B>] extends [never]\n",
				replacement: "export type NoLiteralPattern<B> = [B] extends [B]\n",
				why: "A constant admitted as Text.matches's pattern again, Type.literal(Cell.fields.text, \"2.50\"), which the engine refuses, any text being no pattern; the agreement's program fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: '\t[idName]: "id",\n',
				replacement: "",
				why: "The Id domain is no domain of a field of Cell, so a case that reads Cell's id dies drawing its program, no host type to name it by: the kept cast of the id fails."
			},
			{
				file: "packages/engine/src/types/compute/scalar.ts",
				original:
					'export type FirstTerm<A> = A extends FirstValue\n\t? Refusal<"a term first: a literal takes its place opposite a term, never first">',
				replacement: "export type FirstTerm<A> = A extends FirstValue\n\t? unknown",
				why: "A literal is admitted as an operation's first operand (types/compute/scalar.ts FirstTerm answers unknown for a JavaScript value); the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/compute/compute.ts",
				original: '\t? Term<PlainHost["text"], PA, OA, "text", V, FA, Unbranded<L>>\n',
				replacement: '\t? Term<X, PA, OA, "text", V, FA, L>\n',
				why: "A match against a Pattern passes its branch the subject as it is, Body where the subject is a Body, as the engine never does: the engine refines it to text of no domain, so the types admit a concatenation of it beside a Body parameter, which the engine refuses; the kept when over cell.body fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original:
					'\t\to.kind === "guarded" ? subject : o.kind === "term" ? termField(o.term, subject) : fieldOf(o)\n',
				replacement: '\t\to.kind === "guarded" ? subject : fieldOf(o)\n',
				why: 'A value opposite a term stands at no field and is read as written: the string of the kept Bit.disjoint(Num.neg(cell.dec), "x"), which the engine refuses as no decimal, is expected the engine\'s decision the types admit, where the types refuse the disjointness of a numeric structurally, and the property fails.'
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\t\t\t\tconst args = Arr.map(t.args, (a) => this.#operand(a, scope))\n",
				replacement:
					"\t\t\t\tconst args = Arr.map(t.args, (a): Checked<Operand> => ({ flow: Option.some(a), reports: [] }))\n",
				why: "An operation's operands are checked as no calls of their own, the operation judged over them as written: the kept Num.floor(Num.add(cell.cents, -1n)) is expected the engine's refusal of floor over an exact integer, which it names first, where the types refuse -1n at Num.add for cell.cents's domain and Num.floor states no refusal over a refused call's result, and the property fails."
			},
			{
				file: "packages/engine/src/types/compute/compute.ts",
				original: "type ValuesOf<A, V> = A extends TermBase ? ValueOfTerm<A> : V\n",
				replacement:
					"type ValuesOf<A, V> = A extends TermBase ? ValueOfTerm<A> : A extends V ? A : V\n",
				why: "A cond's or a when's JavaScript otherwise delivers its own narrow type beside the branch's values where it is one of them, so a domain's literal opposite a term of its domain heads the find with a union of the marked bigint and the marked 0n, which Equals tells from the engine's head: the kept Logic.cond(Logic.eq(cell.small, 0), cell.cents, toCents(0n)) fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\t\t\tflow: mintedHosts.has(o.field)\n",
				replacement: "\t\t\tflow: true\n",
				why: 'A constant of no host of its field flows on as a parameter of its field whatever its mint, so a call over it is judged where TypeScript judges none, over a never: the kept Logic.gt(0, Type.literal(Cell.fields.day, "2.50")) is expected FirstTerm, gt over a day parameter, where TypeScript refuses the constant alone, and fails.'
			},
			{
				file: "test/support/agreement/compute.ts",
				original: '\t\t\t\tflow: Option.some<Operand>({ kind: "literal", lit: litAt(\'"x"\') }),\n',
				replacement: "\t\t\t\tflow: Option.none(),\n",
				why: "A pattern source the engine builds no pattern of leaves Text.pattern's type never, so a when over it checks its branch under no subject and states nothing of a call over it, where TypeScript types Text.pattern a Pattern whatever its source and judges the branch: the kept Logic.when(Text.matches(cell.text, Text.pattern(0)), (g) => Type.cast(g, Cell.fields.id, idKey), cell.id) is expected the engine's words alone, where TypeScript names the cast's Refusal, and fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original:
					"\tif (domainTyped.has(o.field) && literalRefused(AsTyped, o.field, o.lit.value)) {\n",
				replacement: "\tif (false) {\n",
				why: "A constant its domain refuses is no refusal of its own at Type.literal, its type the constant's, so a call over it is judged as the engine judges it, which reaches the domain's refusal only once it has built every call over the constant: the kept Logic.in(Type.literal(Cell.fields.divisor, toDivisor(0)), [true]) is expected the boolean's Refusal, which in states of its values, where TypeScript refuses the divisor at Type.literal by its domain's Refusal and checks no values over its never, and fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\t\t\t\treports: [refusedBy(made.failure)]\n",
				replacement:
					'\t\t\t\treports: [{ kind: "refused", claim: { kind: "prose", why: "the host: no pattern" } }]\n',
				why: "Text.pattern's refusal of a source it builds no pattern of is stated in words other than the engine's, so TypeScript reports the engine's verdict in none of its words and its first Refusal, a later call's, is no longer the case's: the kept Logic.when(Text.matches(cell.text, Text.pattern(0)), (g) => Type.cast(g, Cell.fields.id, idKey), cell.id) is expected the engine's words alone, where TypeScript names the cast's Refusal, and fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\t\tOption.filter((first) => met || judgedOnceBuilt.has(namedBy(first))),\n",
				replacement: "\t\tOption.filter((first) => judgedOnceBuilt.has(namedBy(first))),\n",
				why: "The engine's verdict in its own words stands beside a Refusal TypeScript reports after it, though a directive names a Refusal wherever TypeScript prints one: the kept Logic.le(0, Type.literal(Cell.fields.id, toId(\"2.50\"))), which the engine refuses as no uuid as it builds the constant and TypeScript refuses there in those words and at le by FirstTerm, is expected the engine's words alone, and fails."
			},
			{
				file: "test/support/agreement/compute.ts",
				original: "\t\tOption.filter((first) => met || judgedOnceBuilt.has(namedBy(first))),\n",
				replacement: "\t\tOption.filter(() => met),\n",
				why: "TypeScript's first Refusal stands for the case only where TypeScript reports the engine's own words too, never for a value its domain refuses, which the engine judges once it has built the case: the kept Logic.in(Type.literal(Cell.fields.divisor, toDivisor(0)), [true]) is expected the boolean's Refusal, which the engine names as it builds in, where TypeScript refuses the divisor at Type.literal by its domain's Refusal and checks no values over its never, and fails."
			}
		]
	},
	property.batched
)

/**
 * Over the kept cases, the types admit exactly what the engine compiles, name its refusal, and infer its types: a
 * digest and a byte guard in each of their situations, a byte guard no text of its subject is within, which the engine
 * decides, a translate over a map typed string, a match whose overlap the engine decides, a branch reading its subject
 * outside its parameter, a fractional otherwise beside an int4 branch, a constant pattern beside a branch's own fault,
 * refused for the pattern first, a literal first beside a quotient TypeScript refuses in no Refusal's words, refused
 * for the quotient, a literal first and a boolean listed in a branch beside a pattern the engine refuses first, refused
 * for the literal, a read of Time.wall, a domain's lexical form, refused by both, a boolean high bound beside a low
 * bound of another type, refused for the boolean, a match's branch reading its parameter beside its subject's base, the
 * facts a cast and Type.base carry of a constant and those a cast into a numeric or a domain keeps of a divisor, and
 * the closed reads, the translate, the arithmetic and the pattern the types and the engine once disagreed on.
 */
export const computeKeptCases = boxAgreement(computeKept, {
	box: "every kept scalar case",
	situations: computeKeptRequired,
	notes: computeReached,
	program: computeProgram,
	oracle: {
		kind: "second-implementation",
		name: "the engine's construction and compilation of each case"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/scalar/compute/builders.ts",
			original: '\t\ttype: read.guardTest.kind === "refines" ? baseOf(s.type) : s.type,\n',
			replacement: "\t\ttype: s.type,\n",
			why: "A refining match's branch parameter is typed as its subject where the branch is built, its domain kept, so the builder refuses the kept Logic.when(Text.matches(cell.body, lexicalForm(Cell.fields.small)), (g) => Text.concat(g, Type.base(cell.body)), ...) as Body beside text, where compilation and the types type the parameter text of no domain, and the box fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\t\tNoBooleanLiteral<Lo | Hi>,\n",
			replacement: "\t\t\tNoBooleanLiteral<Lo>,\n",
			why: "The low bound states the refusal of a boolean low bound alone, so TypeScript reports the kept Logic.between(cell.dec, cell.id, true) at its low bound in no Refusal's words, its first failing argument, where the engine refuses the boolean high bound before it reads a bound, and the box fails."
		},
		{
			file: "packages/engine/src/text/refinement.ts",
			original:
				'\t\t\tkind: "emptyText",\n\t\t\tpatterns: mapNonEmpty(patterns, (p) => patternsText([p])),\n\t\t\tcut\n',
			replacement:
				'\t\t\tkind: "prose",\n\t\t\tsentence: [patternsText(patterns), cut.kind].join(" ")\n',
			why: "A text of no admitted value is refused in words alone, no fact of its patterns' empty language: the agreement reads no decision off the engine's refusal of the kept Logic.when(Text.matches(cell.word, Text.pattern(\"^[0-9]+$\")), ...) or of the kept word cast under a guard of no bytes, which the types admit, and fails."
		},
		{
			file: "test/support/agreement/compute.ts",
			original: "\tif (empty !== undefined) {\n",
			replacement: "\tif (false) {\n",
			why: 'The agreement reads no text of no admitted value among the engine\'s decisions, so the kept Logic.when(Text.matches(cell.word, Text.pattern("^[0-9]+$")), ...) and the kept word cast under a guard of no bytes, which the engine refuses as a text of no admitted value and the types admit, are held disagreements and fail.'
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				"\t: Refusal<\"lexicalForm of a type of no domain: a domain's values are fewer than its base's lexical form names\">\n",
			replacement: "\t: unknown\n",
			why: "lexicalForm admits a domain by its type, whose lexical form the engine refuses: the kept lexicalForm(Cell.fields.cents) typechecks, where the engine refuses it, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original:
				"\treadonly [Fact in K as HasFact<S, V, FX, LX, Fact> extends true ? Fact : never]: true\n",
			replacement:
				"\treadonly [Fact in K as HasFact<S, V, FX, unknown, Fact> extends true ? Fact : never]: true\n",
			why: "A negation, a cast and Type.base carry none of a constant's value's facts, only those its type and its stated facts prove: cell.dec's 0n cast into numeric of no typmod is not finite, so the types refuse the kept Num.minScale(Type.cast(Type.literal(Cell.fields.dec, 0n), Cell.fields.num)), which the engine admits, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original:
				"\t\tconst args =\n\t\t\texact === undefined\n\t\t\t\t? operands\n\t\t\t\t: operands.map((a) => this.widenTo(a, meetingType(a.nominal, exact.nominal), at))\n",
			replacement: "\t\tconst args = operands\n",
			why: "A comparison no longer widens its plain operands into an exact operand's carrier (scalar/compute/typing.ts comparison), so exact money compared with plain money finds no overload and the engine refuses the kept comparisons the types admit; the agreement's program fails."
		},
		{
			file: "test/support/agreement/compute.ts",
			original: "\t\t\t\t\t\tfieldAt(branchOperand(t.body, t.guard.x), subject),\n",
			replacement: "\t\t\t\t\t\tundefined,\n",
			why: "A when's otherwise is read opposite no field, so a fractional number beside an int4 branch, which the engine refuses as no integer host value and the types read as any number, is held a disagreement: the kept Logic.when(Num.isFinite(cell.dec), (g) => Num.minScale(g), 0.5) fails."
		},
		{
			file: "test/support/agreement/compute.ts",
			original:
				'\t\treturn reason.what.outside.fault === "digits" ? engineDecides.digits : engineDecides.literal\n',
			replacement: "\t\treturn undefined\n",
			why: "A bare literal compared with a term that does not hold it as written is a refusal the types share: the kept guard's bounds of more digits than cell.dec's numeric(10, 2) holds are held to a refusal the types never state, which they admit, and the property fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\tfrom: Fit<Fr, string>,\n\t\tto: Fit<To, string>",
			replacement: "\t\tfrom: Fr & string,\n\t\tto: To & string",
			why: "translate types its map as `Fr & string` and `To & string` again, from which TypeScript infers nothing for a string typed string, so a translate over a map computed at run time, which the engine admits, is typed never; the kept translates over the widened value fail their type assertions and the agreement's program fails."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original:
				'\t\t\tconst holds =\n\t\t\t\tscope.kind === "parameter" ? held.includes(scope) : sameNode(scope.holds.subject, entry)',
			replacement: "\t\t\tconst holds = sameNode(scope.holds.subject, entry)",
			why: "Logic.when's lowering refines every occurrence of the guard's subject inside its branch, not only the branch's parameter (scalar/compute/typing.ts settle matches each enclosing guard by its subject's node alone), so the engine admits the kept power whose exponent reads the subject past the parameter, which the types refuse; the agreement's program fails."
		},
		{
			file: "packages/engine/src/scalar/compute/builders.ts",
			original: "\tif (fault !== undefined) {\n\t\tthrow fault\n\t}\n",
			replacement: "",
			why: "A constant pattern refused only where the match is typed, after every call around it is built: a branch's own fault is met first, so the engine refuses the kept when whose branch adds the guarded text to an int for its addition, where the types name the pattern by its Refusal; the agreement's program fails."
		},
		{
			file: "test/support/agreement/compute.ts",
			original: '\t...Rec.filter(computeApi, (exported) => typeof exported === "object"),\n',
			replacement:
				'\t...Rec.filter(computeApi, (exported) => typeof exported === "object" && exported !== computeApi.Time),\n',
			why: "The agreement's catalogue lacks a namespace the public compute module exports, Time, as its hand-written list did: the kept read of Time.wall, which the types admit, is expected refused, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t? [S] extends [F]\n\t\t? keyof Facts\n\t\t: never\n",
			replacement: "\t? never\n",
			why: "A cast into a float keeps none of its operand's facts even from that float itself, which the engine casts as nothing, no value moved: the kept cast into an int4 of a float constant cast into its own float is not proved finite, which the types refuse and the engine admits, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\t\t\t\t: keyof Facts\n\t\t: never\n",
			replacement: '\t\t\t\t\t: keyof Facts\n\t\t: Exclude<keyof Facts, "nonzero">\n',
			why: "A text's parse carries its operand's facts but nonzero, as a numeric's rounding does, finite among them, which the types hold of every text by its type, where the engine's parse has its target's facts alone: the types admit the kept least scale of a text constant parsed into numeric(10, 2), which the engine refuses as not proved finite, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t? true\n\t: [Target] extends [{ readonly base: infer B }]\n",
			replacement: "\t? false\n\t: [Target] extends [{ readonly base: infer B }]\n",
			why: "A cast into numeric(p, s) reads as one into no typmod (types/compute/compute.ts IntoTypmod answers false for it), so the types keep an integer constant's nonzero through a cast into numeric(10, 2), whose rounding the engine keeps no nonzero of: they admit the kept division by an int2 constant cast into cell.dec's type, which the engine refuses, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\t\tCarried<S, ValueOfTerm<A>, FX, LX, CastKept<S, F, T>> & DeclaredOf<D>\n",
			replacement: "\t\t\tCarried<S, ValueOfTerm<A>, FX, LX, CastKept<S, F, T>> & DeclaredOf<X>\n",
			why: "A cast has the facts its operand's domain declares instead of its target's, so a parameter cast into Divisor lacks the nonzero Divisor declares, which the engine's domain cast adds: the types refuse the kept division by it, which the engine admits, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: '\t\t\t: [S | F] extends ["numeric"]\n\t\t\t\t? keyof Facts\n',
			replacement:
				'\t\t\t: [S | F] extends ["numeric"]\n\t\t\t\t? Exclude<keyof Facts, "nonzero">\n',
			why: "A cast from numeric into numeric of no typmod drops its operand's nonzero, as a rounding would, where the engine moves no value and keeps every fact: the types refuse the kept division by a nonzero cell.dec constant cast into numeric, which the engine admits, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original:
				"\t\t\treturn this.settle(\n\t\t\t\tvalue.node,\n\t\t\t\tvalue.nominal,\n\t\t\t\tvalue.actual,\n\t\t\t\t{ bounds: value.bounds, facts },\n\t\t\t\t[]\n\t\t\t)\n",
			replacement: "\t\t\treturn value\n",
			why: "A cast into the typmod its operand is already of is read as no cast and keeps every fact of the operand (scalar/compute/typing.ts typmodCoercion returns the value as it is), where the types tell no typmod apart and keep a rounding's: the engine admits the kept division by a nonzero cell.dec constant cast into cell.dec's own numeric(10, 2), which the types refuse, and the agreement's program fails."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: "\t\t\treturn this.restate(folded, folded.nominal, folded.actual, facts)\n",
			replacement: "\t\t\treturn folded\n",
			why: "A numeric constant coerced into a typmod has the facts of the value its rounding stores (scalar/compute/typing.ts typmodCoercion returns the folded literal as it is), which the types cannot see: the engine admits the kept division by a Rate constant of 0.25 cast into numeric(10, 2), nonzero after the rounding, which the types refuse, and the agreement's program fails."
		},
		{
			file: "test/support/agreement/compute.ts",
			original:
				"\t\t\t\tnamedBy(own) === firstRefusal ? own : Option.getOrElse(Arr.head(stated.typed), () => own)\n",
			replacement: "\t\t\t\tOption.getOrElse(Arr.head(stated.typed), () => own)\n",
			why: "What a call states of its later arguments alone precedes a literal first's FirstTerm, so a call with a literal first and a boolean listed reports the boolean's Refusal, where TypeScript reports its first failing argument's alone, the literal's: the kept Logic.when(Text.matches(cell.text, Text.pattern(0)), (g) => Logic.cond(Logic.in(0, [true]), g, g), cell.text), whose verdict is the first Refusal TypeScript reports beside the pattern the engine refuses first in its own words, is expected the boolean's and fails."
		}
	]
})
