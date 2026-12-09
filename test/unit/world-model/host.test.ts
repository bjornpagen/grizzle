/**
 * evaluateRules, the worlds model's meaning of a rule set, over rules drawn over the documents base: the reference
 * evaluator, run on the checked DAG of the same rules built as an application builds them (execute/describe.ts
 * definitionOf, the executor's own translation), gives the same rows over the same reality and session. The host is the oracle
 * of the worlds suites; the reference is a second opinion that reads grizzle's own checked form, so a disagreement is
 * a defect of one of the two, never resolved by the other's word.
 *
 * The rules join on shared variables, negate conjunctions of one or two occurrences (correlated, with variables of
 * their own, reading a context), compare variables with literals, other variables and context fields by every
 * operator, read ordinary relations, the closed roster Tier and the contexts Session and Tenant, and union two rules; the session holds each context's fact or none. Values come from small pools, so facts
 * meet each other and the claims.
 *
 * A writable entry's rows are exactly the head projections of its target's facts that isMember holds in it: over the
 * documents worlds' writable entries and drawn realities and sessions, entryRows and isMember agree.
 *
 * A role relation's field set is a key wherever grizzle's logical analysis proves the read that binds it at most one
 * row (the empty key among the compiled template's analyzed root's logical keys, ir/rel.ts MetaSpec): a proof is sound,
 * a key in the relation's plain semantics (session/keys.ts semanticKey), and over the class of keys grizzle
 * commits to prove (committedEntry) it is complete, every key of that class proved. Over drawn
 * installations of the documents base, each of which the builder must build: a drawn installation it refuses fails the
 * case.
 *
 * An arm whose equalities fix one variable to two constants has no row, whatever order it states them in: the class of
 * keys grizzle commits to prove holds no union beside it, and the union's plain semantics is its other arms'.
 *
 * The draw's weights are explicit: a field's binding is a shared variable three times in eight, a literal twice, and
 * unnamed, another variable or a context field once each; a term of a kind is each bound variable of the kind twice as
 * often as a literal or the kind's context field. Features: every source, join, negation, comparison and context
 * reading the host's answer shows to matter, a union both rules feed, rows and none; a member and a non-member; a key
 * and no key.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Predicate, Record as Rec, Result } from "effect"
import { queryOver as queryBuilt, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { buildInstall } from "#test/support/worlds/execute/build.ts"
import { definitionOf } from "#test/support/worlds/execute/describe.ts"
import { carrierOf } from "#test/support/worlds/execute/host.ts"
import { pooled } from "#test/support/worlds/generate/domain.ts"
import { headingOf } from "#test/support/worlds/generate/entries.ts"
import { docsBase } from "#test/support/worlds/model/bases/docs.ts"
import { entryRows, evaluateRules, isMember, ruleFaults } from "#test/support/worlds/model/host.ts"
import { committedEntry, entryKeyed, semanticKey } from "#test/support/worlds/model/session/keys.ts"
import {
	answerOf,
	caseGen,
	checkedDag,
	described,
	docsSources,
	featuresOf,
	fieldSets,
	fieldValue,
	fixingBox,
	type FixingSituation,
	type HostFeature,
	hostRows,
	keyReason,
	keysSituations,
	keysSpace,
	referenceRows,
	rulesOfShape,
	schema,
	stateOf,
	viewSituations,
	worldGen,
	writableEntries
} from "#test/unit/world-model/host.fixtures.ts"

/**
 * The worlds model's host semantics evaluates every drawn rule set as the reference evaluates the query an application
 * builds from it.
 *
 * Every feature is aimed (host.fixtures.ts caseAt): a witness pending one draws rules, a reality and a session
 * constructed to reach it, so its steered phase takes one case per feature. Each feature stays the host's own reading
 * of the drawn case (featuresOf), a function of the rules, the reality and the session alone, which no answer of the
 * reference or of the builder decides.
 */
export const theWorldsModelsHostSemanticsEvaluatesEveryDrawnRuleSetAsTheReferenceEvaluatesTheQueryAnApplicationBuildsFromIt =
	property.explore(caseGen, {
		needs: {},
		check: (_, c: Case<HostFeature>) => (drawnCase) =>
			Effect.gen(function* () {
				const rules = rulesOfShape(drawnCase.shape)
				const what = described(rules)
				assert.deepEqual(
					ruleFaults(docsBase, rules),
					[],
					`the drawn rules are well formed: ${what}`
				)
				const built = yield* Effect.result(definitionOf(docsBase, docsSources, rules, schema, what))
				if (Result.isFailure(built)) {
					return assert.fail(`the builder refuses the rules, ${built.failure.message}: ${what}`)
				}
				const query = built.success
				const { reality, session } = drawnCase
				const rows = evaluateRules(docsBase, rules, reality, session)
				const columns = Arr.sort(Rec.keys(rules[0].head), Order.String)
				assert.deepEqual(
					answerOf(columns, hostRows(rows)),
					answerOf(columns, referenceRows(checkedDag(query, schema), reality, session)),
					`the host and the reference agree: ${what}`
				)
				c.noteAll(featuresOf(rules, reality, session, rows.length))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference evaluator over the checked DAG of the query an application builds from the rules"
		},
		budget: { floor: 50 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original: "\t\t...(expr.deps.params.length > 0 || expr.deps.nodes.length > 0",
				replacement: "\t\t...(expr.deps.params.length > 0 || expr.deps.nodes.length <= 0",
				why: "Operator mutant (comparison) at packages/engine/src/ir/expr.ts:1115 in entryProblems: `>` becomes `<=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * The worlds model's host semantics holds in a writable entry exactly the target facts whose head projections are its
 * rows.
 *
 * Both situations are aimed: a witness pending one reads a world whose tenant's documents hold one of the tenant's
 * organization and one of another (host.fixtures.ts worldGen), a member and a non-member of the member's Doc.
 */
export const theWorldsModelsHostSemanticsHoldsInAWritableEntryExactlyTheTargetFactsWhoseHeadProjectionsAreItsRows =
	property.explore(worldGen, {
		needs: {},
		check:
			(_, c: Case<"a member" | "a non-member">) =>
			({ reality, session }) =>
				Effect.sync(() => {
					const state = stateOf(reality)
					for (const entry of writableEntries) {
						const facts = reality.get(entry.target) ?? []
						const members = Arr.filter(facts, (f) =>
							isMember(state, entry.role, entry.name, session, f)
						)
						const projected = Arr.map(members, (f) =>
							Rec.fromEntries(
								Arr.map(
									Rec.toEntries(entry.head),
									([h, { field }]) => [h, fieldValue(f, field)] as const
								)
							)
						)
						const columns = Arr.sort(Rec.keys(entry.head), Order.String)
						assert.deepEqual(
							answerOf(columns, hostRows(projected)),
							answerOf(columns, hostRows(entryRows(state, entry.role, entry.name, session))),
							`${entry.role}.${entry.name} holds the projections of its members`
						)
						c.noteAll([
							...(members.length > 0 ? ["a member" as const] : []),
							...(members.length < facts.length ? ["a non-member" as const] : [])
						])
					}
				}),
		oracle: {
			kind: "specification",
			name: "a writable entry's rows are the head projections of the target facts isMember holds"
		},
		budget: { floor: 25 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'\t\t\tconversion.startsWith("pg_")\n\t\t\t\t? Result.err({ kind: "reserved", conversion })\n\t\t\t\t: Result.ok(schemaName(declared))',
				replacement:
					'\t\t\tconversion.startsWith("pg_")\n\t\t\t\t? Result.ok(schemaName(declared))\n\t\t\t\t: Result.err({ kind: "reserved", conversion })',
				why: "Operator mutant (arm-swap) in parseSchemaName: its pg_ arms swapped, so a pg_ conversion is admitted and every other schema name refused as reserved; the property fails (lane CATCH, grizzle 0baff5d6, quoted as the fault reads since lane REDFIX2)."
			}
		]
	})

/**
 * The worlds model's host semantics proves a role relation's field set a key exactly where grizzle's logical analysis
 * proves its read at most one row, within the class of keys grizzle commits to prove, and every key grizzle proves is
 * one its semantics holds.
 *
 * Two laws, split: soundness, exact everywhere, a key grizzle proves is a key of the relation's plain semantics (a
 * violation is an engine correctness red, never the model's word); completeness over the committed class, the keys of
 * primary and declared keys, dependencies through bindings and equalities, a negation as a filter and separated union
 * arms (session/keys.ts header), each proved. Beyond those separators grizzle tells a union's arms apart by an absence
 * and by a keyed row, keys it need not prove, which the semantics states too. Outside that class, a view arm its own
 * negation or its equalities empty or a union of identical arms, a semantic key grizzle does not prove is a situation
 * noted, never a failure: grizzle's proofs there are partial (reds/worlds-keys-model-gaps.txt).
 *
 * Every situation is aimed (host.fixtures.ts keysAt): an installation holding Doc whole, whose id is a key and whose
 * words is none; a view of a share beside one organization that negates the two together at the terms it matches
 * them at, which has no row, so each of its field sets is a key; a union of two arms one of which negates what the
 * other matches at the same id, keyed by the id, a proof beyond the committed class, and that union at the documents of
 * words 0, its negation fixing words to the literal the other's match fixes it to, keyed alike; a union of each document
 * where its words is 0 and where it is 1, keyed by its doc by a keyed row; and a view of one arm twice, keyed by its id
 * by derivation (under set semantics one arm), which grizzle does not prove. Each reason a semantic key holds beyond
 * the committed rules is a situation (keyReason). The rotating stream found the split: unions of arms each negating
 * its Doc (seed 0xc076db3f, case 109), of arms reading Org's plan at one id (TEST_SEED=13, case 52) and of arms one
 * negating what the other matches (case 277), each keyed by grizzle where the model, which stated the committed rules
 * alone, did not; a union beside an arm whose equalities fix its no to 1 and to 0 (seed 0x732c6201, case 122), keyed by
 * grizzle where the model read that arm's no as the first constant it is equated to; and a union of Doc where words is
 * 0 and where it is 1 (seed 0xc2585596, case 226), keyed by its doc by grizzle's keyed separation (since grizzle
 * a64458cd6) where the model, which told arms apart by constants and negations alone, did not.
 */
export const theWorldsModelsHostSemanticsProvesARoleRelationsFieldSetAKeyExactlyWhereGrizzlesLogicalAnalysisProvesItsReadAtMostOneRow =
	property.explore(keysSpace, {
		needs: {},
		check: (_, c: Case<(typeof keysSituations)[number]>) => (install) =>
			Effect.gen(function* () {
				c.noteAll(viewSituations(install))
				const built = yield* Effect.result(buildInstall(install, "worlds_keys"))
				if (Result.isFailure(built)) {
					return assert.fail(
						`the builder refuses a drawn installation, ${built.failure.message}: ${described(install)}`
					)
				}
				for (const role of install.roles) {
					const roleValue = defined(
						built.success.roles[role.name],
						`the role ${role.name} as built`
					)
					for (const [name, spec] of Rec.toEntries(role.entries)) {
						const heading = headingOf(install.base, spec)
						for (const fields of fieldSets(heading)) {
							const names = Arr.map(fields, (f) => f.name)
							const why = semanticKey(install.base, spec, names)
							const semantic = why !== undefined
							const value: unknown = Predicate.hasProperty(roleValue.relations, name)
								? roleValue.relations[name]
								: undefined
							const query = queryBuilt(roleValue).rule((r: RuleValue): FinishedValue => {
								const vars = varsOver(value, "value")
								return Arr.reduce(fields, r.match(value, vars), (matched, f) =>
									matched.where(
										r.eq(vars[f.name], carrierOf(f.domain, pooled(install.base, f.domain, 0)))
									)
								).find(vars)
							})
							/** A read the builder refuses before its analysis (a literal it will not type) is the read's own refusal. */
							const compiled = compileTemplate(query, roleValue, testCompile)
							if (!compiled.ok) {
								continue
							}
							const proved = Arr.some(
								compiled.value.analyzed.roots[0].meta.logicalKeys,
								(claim) => claim.proof.key.length === 0
							)
							const read = `read of ${role.name}.${name} by ${Arr.join(names, ", ")}`
							assert.ok(
								!proved || semantic,
								`${read}: grizzle proves a key its semantics refutes, an unsound proof (an ENGINE correctness red)`
							)
							const committed = Option.exists(committedEntry(install.base, spec), (entry) =>
								entryKeyed(entry, names)
							)
							if (committed) {
								assert.ok(
									proved,
									`${read}: a key of the class grizzle commits to prove, which it does not prove`
								)
							} else if (semantic && !proved) {
								c.note("a missed proof outside the committed class")
							} else if (proved) {
								c.note("a proof beyond the committed class")
							}
							c.note(proved ? "a key" : "no key")
							if (why !== undefined && why !== "committed") {
								c.note(keyReason[why])
							}
						}
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "grizzle's logical keys (ir/rel.ts MetaSpec.logicalKeys) of the read the model keys"
		},
		budget: { floor: 15 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/world-model/host.test.ts#theWorldsModelsHostSemanticsProvesARoleRelationsFieldSetAKeyExactlyWhereGrizzlesLogicalAnalysisProvesItsReadAtMostOneRow:-:1.0.0.0.1.0.0.1.0"
				),
				reason:
					"a union keyed by Doc's id where words is 0 and by its org where words is 1: (id, org, words) is a key though no one arm's key beside the separator is",
				since: "2026-11-05"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/host.test.ts#theWorldsModelsHostSemanticsProvesARoleRelationsFieldSetAKeyExactlyWhereGrizzlesLogicalAnalysisProvesItsReadAtMostOneRow:-:0.0.0.0.1.0.0.3.1.1.1.0.0.0.0.0.0.0.1.1.1.0.0.0.1.1.0.0.0.0.0.1.1.0.27.0.0.0.0.0.0.0.0.0.1.1.0.2.0.0.0.0.2.0.1.0.0.1.1.0.0.0.0"
				),
				reason:
					"a union of Doc where words is 0, keyed by its org (Doc's key (org, words)), and of Doc beside the tenant's organization under one id where words is 1, keyed by its owner: (org, owner, words) holds a key of each arm beside the separator words, a key no one arm states, which grizzle proves and the semantics read as none while it searched each arm's keys apart",
				since: "2026-12-02"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/host.test.ts#theWorldsModelsHostSemanticsProvesARoleRelationsFieldSetAKeyExactlyWhereGrizzlesLogicalAnalysisProvesItsReadAtMostOneRow:-:0.0.0.0.1.1.1.3.1.1.1.0.0.0.0.0.0.0.1.0.0.0.0.1.1.1.0.0.0.0.0.1.0.4.0.1j.0.0.2.0.0.0.0.0.0.0.0.0.2.1.0.1.2.1.0.0.2.0.0"
				),
				reason:
					"a union of every Visit's seq beside no 0 and of Visit where no is 1 and no is 0, an arm with no row: seq is a key, which grizzle proves by no fixed to 0 in both arms and the semantics read as none while it read the second arm's no as 1, the first constant it is equated to, alone",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/host.test.ts#theWorldsModelsHostSemanticsProvesARoleRelationsFieldSetAKeyExactlyWhereGrizzlesLogicalAnalysisProvesItsReadAtMostOneRow:-:0.5.0.0.1.1.1.3.0.0.1.1.0.0.0.1.0.0.0.1.0.0.1.0.0.0.0.0.0.0.1.0.1.5z.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"a union of Doc where words is 0 beside the roster Tier, its owner a literal, and of Doc where words is 1, its owner Doc's: doc is a key, the one document at a doc holding one word count, which grizzle proves by a keyed row (KeyedSeparation, since grizzle a64458cd6) and the semantics read as none while it told arms apart by constants and negations alone",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "test/support/worlds/model/session/keys.ts",
				original:
					'\treturn definitionOf(base, live).keyed(fields) ? "committed" : derivedKey(base, live, fields)',
				replacement:
					'\treturn entryKeyed(committedQuery(base, live), fields) ? "committed" : derivedKey(base, live, fields)',
				why: "The semantics reads a union's keys as the search lists them, each arm's keys apart beside the separators, not as tested at the read's fields: (org, owner, words) of the kept union, a key of each arm beside words, is no key to it, so grizzle's proof of it reads as unsound."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original:
					"\tArr.some(rule.negations, (negation) =>\n\t\tArr.every(negation, (n) => Arr.some(rule.matches, (o) => impliedBy(n, o)))\n\t)",
				replacement: "\trule.negations.length < 0",
				why: "The semantics reads an arm whose negation negates its own match as holding rows: grizzle keys a view of shares beside one organization that does not stand by its doc, which the semantics calls no key, an unsound proof."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original:
					"\t\tif (held !== undefined && held !== text) {\n\t\t\treturn Option.none()\n\t\t}",
				replacement: "\t\tif (held !== undefined) {\n\t\t\tcontinue\n\t\t}",
				why: "The semantics reads an arm whose equalities fix one variable to two constants as fixing it to the first, holding rows: grizzle keys the kept union of every Visit's seq beside no 0 and of Visit where no is 1 and no is 0 by seq, which the semantics calls no key, an unsound proof."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original: "\t\t\tif (deepEquals(x.head, y.head)) {\n\t\t\t\tcontinue\n\t\t\t}",
				replacement: "",
				why: "The semantics reads no two arms as deriving their heads alike: a view of one arm twice is no key by its id, so no witness reaches a key by derivation."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original: "\t\t\tif (negatesOther(x, y) || negatesOther(y, x)) {",
				replacement: "\t\t\tif (false) {",
				why: "The semantics reads no two arms as told apart by a negation: grizzle keys a union of Org's plans where a document names the organization and its zero plan where none does by the id, which the semantics calls no key, an unsound proof."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original: "\t\t\t\t\t\treturn at !== undefined && sameValue(a, term, b, at)",
				replacement:
					'\t\t\t\t\t\treturn at !== undefined && term.kind !== "literal" && sameValue(a, term, b, at)',
				why: "The semantics reads a negation fixing a literal as refusing no row: grizzle keys the union of Org's plans where a document of words 0 names the organization and its zero plan where none of words 0 does by the id (an absence of Doc's rows at words 0, AbsentSeparation since grizzle a64458cd6), which the semantics calls no key, an unsound proof."
			},
			{
				file: "test/support/worlds/model/session/keys.ts",
				original: "\t\t\tif (!keyedApart(base, x, y)) {",
				replacement: "\t\t\tif (true) {",
				why: "The semantics tells no two arms apart by a keyed row: grizzle keys the kept union of Doc where words is 0 and where it is 1 by its doc, which the semantics calls no key, an unsound proof."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					"\tObject.fromEntries(Object.entries(b).map(([column, e]) => [column, f(e)] as const))",
				replacement: "\tObject.fromEntries(Object.entries(b).map(([column]) => [column] as const))",
				why: "Operator mutant (element) at packages/engine/src/ir/desc.ts mapBindingTerms, the one map of a binding record, which ParamWalk's bindings read since lane SCALARONE: `[column, f(e)]` becomes `[column]`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * The worlds model's keys read an arm whose equalities fix one variable to two constants as having no row, whatever
 * order its equalities and its union's arms are written in.
 *
 * Over the fixing box (host.fixtures.ts fixingBox), a union of every Visit's seq beside no 0 and of Visit where its no
 * equals two constants of 0 and 1: where the two differ, the union is of no class of keys grizzle commits to prove
 * (session/keys.ts committedEntry), so no key of that class is read of it, and its plain semantics reads it without
 * the arm, its seq a key; where they agree, it is of that class, and its seq keys it exactly where both arms fix no to
 * 0. The model read such an arm's variable as the first constant it is equated to, so its seq keyed the union where the
 * arm stated no 0 first and did not where it stated no 1 first (the keys property's third kept case).
 */
export const theWorldsModelsKeysReadAnArmFixingOneVariableToTwoConstantsAsHavingNoRowWhateverOrderItIsWrittenIn =
	property.exhaust(fixingBox, {
		box: "the fixing box: a union of every Visit's seq beside no 0 and of Visit where its no equals 0 or 1 and equals 0 or 1, the two arms in either order (8 cases)",
		needs: {},
		situations: [
			"an arm fixing one variable to two constants",
			"an arm fixing one variable to one constant twice"
		] satisfies ReadonlyArray<Reached<FixingSituation>>,
		check:
			(_, c: Case<FixingSituation>) =>
			({ constants: [first, second], entry }) =>
				Effect.sync(() => {
					const what = described(entry)
					const read = committedEntry(docsBase, entry)
					const seq = semanticKey(docsBase, entry, ["seq"])
					if (first !== second) {
						assert.ok(
							Option.isNone(read),
							`an arm fixing no to ${first} and to ${second} has no row, so the union is of no committed class: ${what}`
						)
						assert.equal(
							seq,
							"committed",
							`the union's plain semantics, without the arm with no row, is keyed by seq: ${what}`
						)
						c.note("an arm fixing one variable to two constants")
						return
					}
					const reading = defined(
						Option.getOrUndefined(read),
						`an arm fixing no to ${first} alone holds rows, so the union is of the committed class: ${what}`
					)
					assert.equal(
						entryKeyed(reading, ["seq"]),
						first === 0,
						`seq keys the union exactly where both arms fix no to 0: ${what}`
					)
					assert.equal(
						seq === "committed",
						first === 0,
						`the union's plain semantics is keyed by seq exactly where both arms fix no to 0: ${what}`
					)
					c.note("an arm fixing one variable to one constant twice")
				}),
		oracle: {
			kind: "specification",
			name: "an arm whose equalities fix one variable to two constants has no row, whatever order they and its union's arms are written in"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/model/session/keys.ts",
				original:
					"\t\tif (held !== undefined && held !== text) {\n\t\t\treturn Option.none()\n\t\t}",
				replacement: "\t\tif (held !== undefined) {\n\t\t\tcontinue\n\t\t}",
				why: "An arm's fixings of one variable to two constants read as fixing it to the first: the union beside Visit where no is 1 and no is 0 reads as of the committed class, its seq no key, the arm's no read as 1."
			}
		]
	})
