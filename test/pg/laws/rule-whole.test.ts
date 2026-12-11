/**
 * A rule over a query is judged whole over the units a transaction founded only where every relation it reads sits in
 * one sealed declared unit (analysis/theory/unit.ts wholeRule): every row of a unit is inserted by the transaction that
 * founds it (physical/ddl/seal.ts), so the judge reads its violation query, the one the migration that adds it runs,
 * over rows that transaction wrote; every other rule is judged by its probes of the rows a write touches. On
 * PostgreSQL 19, over three judges of each unit shape (rule-whole.fixtures.ts): nodes, expressions and tags keyed by
 * their document's place first, one, two or three fields of it, declared in the key's order or reversed, under a
 * containment of a join into a table, a check over a join, a key over a projection of it, a check over an aggregate of
 * each node's children, a check over a negation of a query that negates in turn, and three containments between
 * selected sides of the stored relations. The sealed judge's relations sit in the sealed unit of their document, each
 * derived relation a law reads stored and founded with it, each law over one alone its table's native constraint, and
 * the containment into a recursion over the parent links seeded from the roots, which no probe reads, it alone states;
 * the immutable judge's are closed in no unit, and the probed judge's mutable and keyed apart, both judging every rule
 * by its probes.
 *
 * - **whole over sealed units**: a schedule of direct SQL transactions at SERIALIZABLE over three documents, each a
 *   unit, run on the sealed judge and the probed judge of a drawn shape in lockstep: each transaction inserts only at
 *   documents no earlier one wrote at, which it founds, row by row or whole, so the seal refuses none, beside a data
 *   step's removals of single rows or of a document whole at any document, with the judge run inside a founding
 *   transaction that then writes on. A transaction that removes a row is the sealed judge's data step, inside the
 *   bracket a migration's runner sends (data-step.ts dataStepOf), judged at its end alone by the bracket's checks, the
 *   judge and the re-check; on the probed judge, its relations mutable, a served write. At each judge and at each
 *   transaction's end each judge refuses exactly when the checks of every law of both, their violation queries over
 *   their definitions lowered by the oracle baseline, find a rule it states broken, naming one; and the sealed judge
 *   refuses exactly where its probed twin does, wherever Reached, which the sealed judge alone states, holds.
 * - **probes elsewhere**: a schedule of single-row inserts and deletes, a document written whole and one dropped whole,
 *   over two documents, run on the immutable judge and the probed judge of a drawn shape in lockstep, a removal the
 *   immutable judge's data step: each judge refuses exactly when the checks find a rule broken, naming one, the
 *   aggregate's and the nested negation's among them; each rule's check over every row, the judge of the transaction
 *   that writes every row, which the migration that adds the rule runs (deploy/snapshot/violation.ts lawChecks), finds
 *   a row exactly when its whole check does; and the two refuse alike.
 * - **narrowed region**: Marks joins Tag and Node at Node's key, Tag contained in Node there, so the region of the
 *   sealed judge's upkeep of Marks reads a document a transaction founded only where it wrote a tag there
 *   (analysis/theory/unit.ts proofsOf): a transaction that founds documents whole beside a few tags reads Tag once per
 *   tag, never once per document.
 * - **locality**: hundreds of documents stored, analyzed or not, beside one a transaction founds whole: each statement
 *   of the sealed judge, each stored relation's upkeep and each rule's, reads the same rows when as many documents
 *   again are stored, the written document's alone; and with tens of documents founded, then four times as many, each
 *   node it runs once per unit reads that unit alone, so its work grows with the units written, not with their square,
 *   since the unit is bound once, by the outermost rule that binds it (analysis/theory/unit.ts Restriction).
 * - **commuting units**: thousands of documents stored and committed, then two transactions at SERIALIZABLE each
 *   founding a document of its own, one left of every stored one and one right of them, both open before either
 *   commits: neither judge holds a SIRead lock on all of Node, Expr or an index of theirs, and both commit, each judge
 *   read per unit of its region.
 */
import { finite } from "@bjornpagen/testing/gen"
import { family, type Kill, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import {
	commuteGen,
	commuteTemplates,
	judgeTemplates,
	localityGen,
	narrowedGen,
	probedFeatures,
	probedSpace,
	runCommute,
	runEquivalence,
	runLocality,
	runNarrowed,
	sealedFeatures,
	sealedSpace,
	shapeKeys,
	storedTemplates
} from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A containment the rule judge holds plans its judge's statements, in either equivalence: every containment between
 * the stored relations is the judge's in each judge.
 */
const judgedContainmentKill: Kill = {
	file: "packages/engine/src/laws/model/plan.ts",
	original: "\t\t\t\treturn judgedPlan(law, discharge.rule, discharge.holder, pins)",
	replacement: "\t\t\t\treturn done([])",
	why: "A containment the rule judge holds installs nothing and the judge holds nothing of it, so a transaction that breaks Expressed or Parented commits, which the checks of its law find broken."
}

/**
 * The sealed judge refuses exactly the transactions whose state a check of a law it states finds broken, its rules
 * over more than one of its relations judged whole, as its probed twin does wherever both state the rules broken.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRuleOverASealedUnitIsJudgedWholeOverTheUnitsATransactionFoundedAsItsChecksAndItsProbedTwinJudgeIt =
	property.explore(sealedSpace, {
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: sealedFeatures,
		check: (judges, c) => (schedule) =>
			Effect.gen(function* () {
				const sealed = yield* judges[`sealed ${schedule.shape}`]
				const probed = yield* judges[`probed ${schedule.shape}`]
				yield* runEquivalence(
					{
						judge: "sealed",
						installed: sealed.value,
						session: yield* sealed.substrate.session({ ...ownerSession(), label: "sealed judge" })
					},
					{
						judge: "probed",
						installed: probed.value,
						session: yield* probed.substrate.session({ ...ownerSession(), label: "probed judge" })
					},
					schedule,
					c
				)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "every law's whole violation query over its definitions, lowered by the oracle baseline, of both judges, and the probed judge of the same rules: the sealed judge refuses exactly the states one finds broken, naming a rule it finds broken, and where the probed judge refuses, wherever Reached holds"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/laws/rule-whole.test.ts#aRuleOverASealedUnitIsJudgedWholeOverTheUnitsATransactionFoundedAsItsChecksAndItsProbedTwinJudgeIt:ffffff.b:0.0.0"
				),
				reason:
					"A founding transaction judged mid-way (SET CONSTRAINTS ALL IMMEDIATE), then writing on at the same document: the founded form, its upkeep an INSERT alone run where this run's deltas held a row of each holder its rules required, left the stored rows of the first run in place and derived none from the rows the later writes joined to them, so the sealed judge, reading its stored relations stale, refused where its probed twin and the checks find nothing broken (lane F-DELTA at e1910595); now a run marks the founding rows it read, and a later run keeps them by the unit form",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/laws/rule-whole.test.ts#aRuleOverASealedUnitIsJudgedWholeOverTheUnitsATransactionFoundedAsItsChecksAndItsProbedTwinJudgeIt:-:0.3.1.4.1.1.1.4.0.0.1.0.0.0.0.1.0.0.1.0"
				),
				reason:
					"A data step that removes a document whole, under the recursion over its roots: red at lane F-DELTA's e1910595, where the sealed judge read Reach's rows of the removed nodes after the bracket's re-check; green once the sealed upkeeps keep Reach by the unit form at every later run",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/laws/rule-whole.test.ts#aRuleOverASealedUnitIsJudgedWholeOverTheUnitsATransactionFoundedAsItsChecksAndItsProbedTwinJudgeIt:ffffff.4:1.0.0"
				),
				reason:
					"A data step that removes a root's two children, leaving a node of kind 2 its own only child: the sealed judge rightly refused under Fanout's native check over its stored relation, but the checks read only the rules the rule judge holds, and Fanout's and Leafed's checks are native constraints in both judges, so they found nothing broken and called the refusal a disagreement (lane F-B-FANOUT at 5b9d35f5); now they read every law that states a rule, whichever strategy holds it (violation.ts definedChecks)",
				since: "2026-12-11"
			}
		],
		kills: [
			judgedContainmentKill,
			{
				file: "packages/engine/src/physical/ddl/seal.ts",
				original: "\t\t\t\t\t\t\t\t\t{ column: judgedColumn, value: plVar(runParam) }\n",
				replacement: "\t\t\t\t\t\t\t\t\t{ column: judgedColumn, value: marks.unjudged }\n",
				why: "A judge run marks the keys it read unjudged again, so a run after an earlier one in a founding transaction finds them fresh and keeps them by the founded form, its INSERT alone over the later writes' deltas: the stored rows the first run derived stay, a fact the later writes withdrew among them, and the sealed judge reads them stale (the founded form before this change)."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					"\tconst implied = held.filter((h) =>\n\t\th.selection.every((conjunct) => implies(where(h.beside), conjunct))\n\t)",
				replacement: "\tconst implied = held",
				why: "A containment from a selection of its source proves an occurrence beside one that reads rows outside the selection, so Expressed, which holds the nodes of kind 1 or 2 in Expr, proves Typed's expressions read where they replace one alone, beside nodes of every kind: an expression written, after the judge ran, at a node of kind 0 its document's founding wrote before it, the node's parent no expression's, is never upkept into Typed, and a transaction that breaks Rooted commits."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original:
					"\t\t\t\t\t...rechecks.map(\n\t\t\t\t\t\t(recheck) => emitText(calledAlone(recheck), emptyNameMap, costChosen).text\n\t\t\t\t\t)\n",
				replacement: "",
				why: "A data step's bracket runs no re-check, which pays for the judge's premise that no served write removes a closed relation's rows: an occurrence's region reads none of a sealed relation's removed rows (analysis/theory/unit.ts regionOf), nor a row it gains where a witness proves it, so a data step that removes an expression under its node commits, Expressed broken, and so does one that removes a document's root."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: `\t\t\t\tbind: Object.fromEntries(unit.map((v, j) => [\`unit\${j}\`, varRef(v.id)] as const))`,
				replacement: `\t\t\t\tbind: Object.fromEntries(unit.map((v, j) => [\`unit\${j}\`, varRef(unit[(j + 1) % unit.length]?.id ?? v.id)] as const))`,
				why: "A rule read per unit takes each field of its unit key at the next field's channel, so a unit of two or three place fields reads its doc at its sub, which no row of the document holds: the step reads nothing for the unit, and a transaction that founds a document breaking a rule over a key of several place fields commits."
			}
		]
	})

/**
 * The immutable judge and the probed judge refuse exactly the transactions whose state a rule's whole check finds
 * broken, each rule judged by its probes, and each rule's check over every row finds a row exactly where its whole check
 * does.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRuleOutsideASealedUnitIsJudgedByItsProbesAsItsWholeCheckJudgesIt = property.explore(
	probedSpace,
	{
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: probedFeatures,
		check: (judges, c) => (schedule) =>
			Effect.gen(function* () {
				const immutable = yield* judges[`immutable ${schedule.shape}`]
				const probed = yield* judges[`probed ${schedule.shape}`]
				yield* runEquivalence(
					{
						judge: "immutable",
						installed: immutable.value,
						session: yield* immutable.substrate.session({
							...ownerSession(),
							label: "immutable judge"
						})
					},
					{
						judge: "probed",
						installed: probed.value,
						session: yield* probed.substrate.session({ ...ownerSession(), label: "probed judge" })
					},
					schedule,
					c
				)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "every rule's whole violation query, lowered by the oracle baseline: each judge refuses exactly the states one finds broken, naming a rule it finds broken, the two refuse alike, and each rule's check over every row finds a row exactly where its whole check does"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\treturn side === "removed"\n\t\t\t\t? { kind: "empty" }',
				replacement:
					'\t\t\treturn side === "removed" || side === "added"\n\t\t\t\t? { kind: "empty" }',
				why: "A rule's check over every row reads none of the rows the transaction that writes every row adds, so it finds nothing in a state its whole check finds broken, and a migration installs a rule the stored rows break."
			},
			judgedContainmentKill
		]
	}
)

/** The kills of the locality, each family member's: any shape's judge reads the units written alone. */
const localityKills: ReadonlyArray<Kill> = [
	{
		file: "packages/engine/src/analysis/theory/unit.ts",
		original: '\t\t? unitStep(restrictedBody(r, "bound", cx), r.unit, cx.region)\n',
		replacement: '\t\t? restrictedBody(r, "bound", cx)\n',
		why: "No rule of a statement of the judge matches the region of the units a transaction founded, so the judge reads every unit stored, and a write of one document reads every document."
	},
	{
		file: "packages/engine/src/analysis/theory/unit.ts",
		original: "\t\treturn r.unit === undefined ? text : channelled(text, r.unit)\n",
		replacement: "\t\treturn text\n",
		why: "A recursion is read whole rather than per unit, its seeds and steps at no channel, so Reach's upkeep walks every document's nodes for a write of one."
	},
	{
		file: "packages/engine/src/analysis/theory/unit.ts",
		original: '\t\t? unitStep(restrictedBody(r, "bound", cx), r.unit, cx.region)\n',
		replacement: "\t\t? unitStep(restrictedBody(r, mode, cx), r.unit, cx.region)\n",
		why: "A rule read per unit binds no unit for the rules its imports and negations read, so each matches the region again inside the step, once per written unit, or beside it: a node run once per unit reads every written unit's rows at each run, and the statement's work grows with the square of the units written."
	}
]

/**
 * Each statement of the sealed judge reads the rows of the units a transaction founded alone, however many units stand
 * beside them, with statistics or none, and its work grows with the units written, not with their square.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSealedJudgesStatementReadsTheUnitsATransactionFoundedAloneBesideAnyNumberOfStoredUnits =
	family(
		Rec.fromEntries(
			Arr.map(shapeKeys, (shape) => {
				const templates = storedTemplates(shape)
				return [
					shape,
					property.exhaust(finite(localityGen(shape)), {
						box: "30 to 60 documents founded, with no statistics or analyzed",
						needs: {
							stored: Substrate.rolledBack(templates.stored),
							more: Substrate.rolledBack(templates.more)
						},
						situations: ["measured with no statistics", "measured analyzed"],
						check: (needs, c) => (drawn) =>
							Effect.gen(function* () {
								const stored = yield* needs.stored
								const more = yield* needs.more
								yield* runLocality(
									{ installed: stored.value, connection: stored.connection },
									{ installed: more.value, connection: more.connection },
									drawn,
									c
								)
							}),
						oracle: {
							kind: "universal",
							name: "bound: a statement of the judge reads fewer rows than the documents stored beside the founded one, however many stand beside it, and each node it runs more than once reads fewer rows a run than the documents founded"
						},
						kept: [],
						kills: localityKills
					})
				] as const
			})
		)
	)

/**
 * Two transactions each founding a unit of its own beside thousands stored both commit at SERIALIZABLE, and neither's
 * judge locks all of a relation the other writes: each statement of the judge is read per unit of the region its
 * transaction wrote (analysis/theory/unit.ts unitStep), so it reads its own unit's rows and the two share no page a
 * judge reads and the other writes. metis's concurrent pantry imports, each of its own package, failed each other with
 * 40001 (2026-11-21), each import's judge reading every package.
 */
export const twoTransactionsEachFoundingAUnitOfItsOwnBothCommitAndNeithersJudgeLocksARelationTheOtherWrites =
	property.exhaust(finite(commuteGen), {
		box: "each commute case's shape over its stored documents",
		needs: Substrate.oneOf(commuteTemplates, Substrate.fresh),
		situations: ["two units written at once, both committed"],
		check: (templates, c) => (drawn) =>
			Effect.gen(function* () {
				const w = yield* templates[drawn.shape]
				const first = yield* w.substrate.session({ ...ownerSession(), label: "first unit" })
				const second = yield* w.substrate.session({ ...ownerSession(), label: "second unit" })
				yield* runCommute(w.value, first, second, drawn, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's SSI and its pg_locks: no SIRead lock of either judge on all of Node, Expr or an index of theirs, and both transactions committed"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t? unitStep(restrictedBody(r, "bound", cx), r.unit, cx.region)\n',
				replacement: '\t\t? restrictedBody(r, "bound", cx)\n',
				why: "No rule of a statement of the judge is read per unit of the region the transaction founded, so each judge reads every document stored, the other transaction's rows' pages among them, and the two transactions read what each other writes: PostgreSQL refuses one with 40001."
			}
		]
	})

/**
 * The sealed judge's upkeep of a join of a contained relation and the keyed relation it is contained in reads the
 * contained relation once per unit it gained rows at, never once per unit the keyed one gained rows at.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aJoinOfAContainedRelationIsUpkeptOncePerUnitItGainedNeverOncePerUnitItsContainerGained =
	property.explore(narrowedGen, {
		needs: Substrate.oneOf(judgeTemplates, Substrate.rolledBack),
		situations: ["documents written whole beside a few tags"],
		check: (judges, c) => (drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* judges[`sealed ${drawn.shape}`]
				yield* runNarrowed(value, connection, drawn, c)
			}),
		oracle: {
			kind: "universal",
			name: "bound: each scan of Tag in a statement of the judge runs at most once per tag the transaction wrote, beside three nodes a document"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					'\t\t\tif (side === "removed" ? closed || withdrawn.has(place) : proofs.has(place)) {',
				replacement: '\t\t\tif (side === "removed" ? closed || withdrawn.has(place) : false) {',
				why: "Marks's region reads every node a transaction wrote, so its upkeep reads Tag once per document founded, where it read it once per tag."
			},
			{
				file: "test/support/judge.ts",
				original:
					"\t\tconst plans: Array<JudgePlan<S | GuardStatement | ProducerStatement>> = []\n",
				replacement:
					'\t\tyield* values("SET CONSTRAINTS ALL IMMEDIATE", [])\n\t\tconst plans: Array<JudgePlan<S | GuardStatement | ProducerStatement>> = []\n',
				why: "The judge's statements explained after the judge has run, as every property explained them after SET CONSTRAINTS ALL IMMEDIATE until e8de84026 made the judge consume the rows it reads: its claim emptied the log, so every statement's arguments hold no row and the bound held over none whatever Marks's region read; the measurement is refused, no judged statement reading a delta row."
			}
		]
	})
