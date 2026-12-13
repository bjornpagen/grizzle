/**
 * A refusal's cause renders the sentence its site wrote: each arm of a closed cause (core/causes.ts TermFault, TermGap, BuilderFault, DeclarationFault, ApproximateGap, CheckFault, CheckGap, LoweringFault,
 * the LoweringGap arms of pages and the catalog, AnalysisFault, AnalysisGap, NavigationFault, SchemaFault, SchemaGap,
 * and the Malformation arms that hold their facts themselves),
 * built from its facts, renders through its one renderer the sentence the refusal site wrote in words before the cause
 * held its facts, byte for byte, so a refusal that moved from prose to facts says what it said. The arms are complete by
 * their types (refusal-texts.fixtures.ts), so an arm added to a cause is a compile error there until it is listed, and
 * this property then holds it to a sentence beside its facts.
 *
 * Oracle: the sentences the sites wrote, as main rendered them from the same facts (refusal-texts.fixtures.ts).
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { malformationText, unsupportedCapabilityText } from "#compiler/core/causes.ts"
import { refusalArmWords } from "#test/unit/core/refusal-texts.dictionary.ts"
import { armKey, type RefusalCause, refusalTexts } from "#test/unit/core/refusal-texts.fixtures.ts"

/** A cause's sentence, as its renderer states it. */
const rendered = (reason: RefusalCause): string =>
	reason.kind === "malformation"
		? malformationText(reason.what)
		: unsupportedCapabilityText(reason.capability)

/** Each arm of a closed cause renders, from each of its facts, the sentence its site wrote. */
export const eachArmOfAClosedCauseRendersFromItsFactsTheSentenceItsSiteWrote = property.exhaust(
	refusalArmWords,
	{
		box: "every arm of TermFault, TermGap, BuilderFault, DeclarationFault, ApproximateGap, CheckFault, CheckGap, LoweringFault, LoweringGap's page and catalog arms, AnalysisFault, AnalysisGap, NavigationFault, SchemaFault, SchemaGap and Malformation's own",
		needs: {},
		situations: [],
		check: () => (arm) =>
			Effect.sync(() => {
				const key = `${arm.family}:${arm.kind}`
				const texts = Arr.filter(refusalTexts, (t) => armKey(t.reason) === key)
				assert.ok(texts.length > 0, `the arm ${key} has its facts beside its site's sentence`)
				for (const text of texts) {
					assert.equal(
						rendered(text.reason),
						text.sentence,
						`the arm ${key} renders its site's sentence`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the sentences the refusal sites wrote, as main rendered them from the same facts"
		},
		show: (arm) => `${arm.family} ${arm.kind}`,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a text term for \${w.fn}\``,
				replacement: `return \`a text term of \${w.fn}\``,
				why: "A want renders another sentence than its site wrote: a refusal of a text term reads differently."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`\${f.count} key terms for \${f.relation}.\${f.read}, one per key field\${f.read === "row" ? " but the last" : ""}\``,
				replacement: `return \`\${f.count} key terms for \${f.relation}.\${f.read}, one per key field\``,
				why: 'A row read\'s key terms lose "but the last".'
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: 'bound.kind === "unbounded" ? none : bounded(bound.bytes)',
				replacement: 'bound.kind === "bounded" ? none : bounded(0)',
				why: "An allocation names the wrong bound: every query allocation's sentence swaps its two branches."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`\${f.count} operand\${f.count === "one" ? "" : "s"} for \${f.fn}\``,
				replacement: `return \`\${f.count} operand for \${f.fn}\``,
				why: "A builder's count of operands loses its plural: two operands read as two operand."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a closed id's subset of handles of \${f.closed}, each once in its order, short of every handle\``,
				replacement: `return \`a closed id's subset of handles of \${f.closed}, each once in its order\``,
				why: 'A closed id\'s subset loses "short of every handle": the order refusal reads as a looser rule.'
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`approximateNearest: a vector field \${g.relation}.\${g.field}\``,
				replacement: `return \`approximateNearest: a vector field \${g.field}.\${g.relation}\``,
				why: "An approximate search's refusal names its vector field backwards: relation and field swap."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `? \`relation parameter \${f.param} as one kind: its ChangeSet binds it to a query\``,
				replacement: `? \`parameter \${f.param} as one kind: its ChangeSet binds it to a query\``,
				why: 'A parameter bound by its ChangeSet loses "relation": the refusal names a scalar kind where a relation parameter stands.'
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a bind map reading variables some match binds; \${o.unbound.join(", ")} \${one ? "is" : "are"} bound by no match before a bind map reads \${one ? "it" : "them"}\``,
				replacement: `return \`a bind map reading variables some match binds; \${o.unbound.join(", ")} \${one ? "are" : "is"} bound by no match before a bind map reads \${one ? "it" : "them"}\``,
				why: 'A bind map\'s unbound variables lose their number: one variable reads "are bound", several "is bound".'
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a \${f.carrier} range on the \${f.side} of \${f.op}\``,
				replacement: `return \`a \${f.carrier} range on the left of \${f.op}\``,
				why: "A range operator's right operand is refused as its left: the side drops out of the sentence."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a navigation: \${navigationFaultText(m.fault)}\``,
				replacement: "return navigationFaultText(m.fault)",
				why: 'A navigation\'s refusal loses its opening "a navigation:": the sentence no longer says what it refuses.'
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `return \`a fold's step side names its accumulators in (before, after) pairs; it names \${f.named}\``,
				replacement: `return \`a fold's step side names its accumulators in (after, before) pairs; it names \${f.named}\``,
				why: "A fold's accumulator pairs are named backwards: the refusal states the wrong order of before and after."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: "return multiplicityNeeds[g.need]",
				replacement: "return g.need",
				why: "A multiplicity certificate's refusal says its need's name, not its sentence."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: `const slotFinText = (fin: SlotFin): string => \`fin(\${fin.owner}, \${JSON.stringify(fin.count)})\``,
				replacement: `const slotFinText = (fin: SlotFin): string => \`fin(\${fin.owner}, \${fin.count})\``,
				why: "A slot's fin loses its count's quotes: the refusal spells fin(C, n) where the schema wrote fin(C, \"n\")."
			},
			{
				file: "packages/engine/src/core/causes.ts",
				original: 'slots: "has no drawn count"',
				replacement: 'slots: "has a drawn count"',
				why: "A slot owner that is no ordinary relation is told the opposite of why."
			}
		]
	}
)
