/**
 * The worlds invariants, checked inductively: rather than reaching states by walks of actions, a case draws a state
 * directly (an installation, the documents base's own, one with an editor beside, or one whose visits hold a roster's
 * handles (installsGen), a lawful reality the owner loads,
 * half the time with a document at its bound of shares, Db sessions of any roles of any logins with any claims their tokens
 * carry, those Dbs' reads spread over the logins' pooled connections, a pool of one connection per login half the
 * time, so its Dbs of every role share it, and then a direct writer with any current role of its login and any claims,
 * malformed ones among them, set for the transaction or the session; or a migration past the Dbs' snapshot, completed
 * or stopped half-applied, which leaves them stale and its drafted snapshot one an open may name; or a lead's moves,
 * which build a state one action before what it reaches: a transaction begun in the shape a pending feature needs, one
 * statement in or one delete in, a Db one apply in, a Db opened, or a derived relation a Db left stale (drive/suite.ts
 * inductiveLeads)), brings the real system to it, and
 * then performs ONE action drawn there, valid or invalid, aimed where a steered turn aims the case at a required
 * situation no case reached yet that the state offers (drive/suite.ts aimsAt, steeredOnce), what its turn aimed it at
 * resolved as it was drawn (inductive.fixtures.ts inductiveSpace).
 * The observation must be one the worlds model allows, and the state the model enters must keep every invariant and be
 * the real system's: its stored relations and every open session's probe. An action from any such state that breaks an
 * invariant is a counterexample no reachable-states search needs to find a path to.
 *
 * The setup's actions are driven and checked like any other, but they note nothing: what a case reached is its one
 * action. What a case draws of the state it builds, its reality over its installation's names and the lead's moves and
 * the action in the states the real system's answers led the model to, only its run knows, so each is drawn in turn
 * by the run's decisions its space draws after its sketch (drive/suite.ts decidedDraw). Each case runs in a database of its own: a case within its database (inductive.fixtures.ts Reach) of a fixed
 * installation clones that installation's template, and every other case installs its own.
 */
import type { Pending } from "@bjornpagen/testing/features"
import { followed, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter, Option } from "effect"
import {
	inductiveNeeds,
	inductiveSpace,
	inductiveWorld,
	installOf,
	poolSizeOf,
	reachedPlan,
	setupOf,
	situations,
	startOf
} from "#test/pg/world-model/inductive.fixtures.ts"
import { runStep } from "#test/support/worlds/drive/index.ts"
import {
	decidedDraw,
	drawAction,
	type LeadMove,
	leadOf,
	moveAction,
	runDecisionsGen,
	stage,
	unnoted
} from "#test/support/worlds/drive/suite.ts"
import type { ModelState, WorldFeature } from "#test/support/worlds/model/types.ts"

/**
 * The draws a case's run makes: its reality, its lead (drive/suite.ts inductiveLeads), the lead's first move and the
 * one after it of the leads that have one, and its one action.
 */
const INDUCTIVE_DRAWS = 5

/**
 * Every invariant holds after one action from any generated state. Its budget is its own: its required situations need
 * more steered cases than the runner's 200, 384 at it.
 */
export const inductive = property.explore(
	steered((steering: Option.Option<Pending<WorldFeature>>) =>
		followed(inductiveSpace.under(steering), () => runDecisionsGen(INDUCTIVE_DRAWS))
	),
	{
		needs: inductiveNeeds,
		situations,
		oracle: {
			kind: "second-implementation",
			name: "the worlds model (test/support/worlds/model) over a drawn state: the one action's allowed observations, the stored relations, every open session's probe and every invariant"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/world-model/inductive.test.ts#inductive:fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff.3:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the case held its worker's owner, its substrate's admin and six sessions of its pools when its world's stored read asked for a ninth connection, past the worker's guessed budget of 8, a pool at its 4-CPU allowance and two sessions widened by its substrate's two, and the case died ConnectionBudgetExhausted (S-HOSTLAW's run, floor seed 0x0d0e1df5, case 3; main 7c0c7d80; test/support/substrate/connections.ts workerConnections)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/world-model/inductive.test.ts#inductive:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.1.1.0.2.0.0.0.0.0.0.dbmv7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3lpb7z.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4hirl5.0.0.0.0.0.0.0.0.1.abcbje.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.t8rd09.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1vu6jy5.1.14wn2bv.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.7sr5d1.1.5d0vcs.0.19o793x.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a Db of the documents base's job role, which writes Org, a closed relation, then a completed migration that drops its role, and the box's apply for a session whose role the live installation lacks: a delete of Org, which grizzle refuses when it compiles (a delete of a closed relation), where the model's compile took every op through a relation the role writes and allowed only the dropped login's 42501 (S-MODEL's gate, main 526eb2dd; model/session/writes.ts writtenOps)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/world-model/inductive.test.ts#inductive:-:1.2.0.0.0.0.0.0.0.0.0.1.0.2.1.0.0.0.0.0.1.0.0.0.0.1.0.o4gb36.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2gwmu7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3mw2ex.0.0.0.0.0.0.0.0.0.6lgus5.0.0.0.0.0.0.0.0.0.0.1.bt0yf8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.cktpr1.1.bpt5lt.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"S-MODEL's gatej at main 136f6aa6 (its shrink's smallest failing case at the stop; red on main at every commit back to 5c3bb1b5): a tamper setting the default of visit.tier, a closed id's column, which the executor spelled by hand as its roster's first handle's text, SET DEFAULT 'Free', where the column holds the handle's smallint code, so the server refused it (22P02, invalid input syntax for type smallint) and the case died (execute/catalog.ts defaultOf, now a host value spelled by direct.ts columnLiteral, TAMPER-DEFAULT-LITERAL)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\t\t\treturn "ENABLE ROW LEVEL SECURITY"',
				replacement: '\t\t\treturn "DISABLE ROW LEVEL SECURITY"',
				why: "Every table's ENABLE ROW LEVEL SECURITY is printed as DISABLE (sql/print.ts printAlterTableAction), so no relation's row security keeps a world to its own facts; the installed-catalog check finds it at the installation."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: '\t\t\ttargetAs(localSetting(claimsSettingName, 3), "c3")',
				replacement:
					'\t\t\ttargetAs(call("set_config", [lit.text(claimsSettingName, types.text), param(3, types.text), lit.bool(false)]), "c3")',
				why: "A Db's claims set for the session, not the transaction, so a pooled connection holds them between transactions; the driver's probe fails."
			},
			{
				file: "test/support/worlds/model/session/apply.ts",
				original:
					"\t\t\t\t({ op, written }) => written === undefined || !writtenOps(base, written).includes(op.kind)\n",
				replacement: "\t\t\t\t({ written }) => written === undefined\n",
				why: "The model's compile takes every op through a relation the role writes, a put or a delete of a closed one among them, and leaves grizzle's refusal of a closed relation's change to the SQL phase: the kept delete of Org through the job role's Db is a ModelMismatch, compile-refused observed where the model allows only 42501."
			},
			{
				file: "test/support/worlds/execute/catalog.ts",
				original: `SET DEFAULT \${printExpr(value)}`,
				replacement: `SET DEFAULT \${quoteString(String(defaultValue(catalog.base, domain)))}`,
				why: "A column default the executor spells as its value's text, not its column's literal, as defaultOf did before TAMPER-DEFAULT-LITERAL: the kept tamper of visit.tier sets the default 'Free' on a smallint code column, the server refuses it (22P02) and the case dies."
			}
		],
		show: Formatter.format,
		budget: { floor: 16, steered: 640 },
		check:
			(resources, c: Case<WorldFeature>) =>
			([sketch, decisions]) =>
				Effect.scoped(
					Effect.gen(function* () {
						const { ic, realities, action: aimed, pending } = startOf(sketch)
						const draw = decidedDraw(decisions)
						const setup = setupOf(ic.plan)
						const poolSize = poolSizeOf(ic)
						const world = yield* inductiveWorld(resources, ic, poolSize)
						const staged = yield* stage(world, installOf(ic), draw, realities)
						const planned = yield* Effect.reduce(
							setup,
							(): ModelState => staged.start,
							(state, action, index) =>
								Effect.map(runStep(world, state, action, index, unnoted), (stepped) => stepped.next)
						)
						reachedPlan(planned, ic.plan)
						const moves: ReadonlyArray<LeadMove> =
							ic.plan.after.kind === "led"
								? leadOf(situations, ic.weights, planned, pending, draw)
								: []
						const reached = yield* Effect.reduce(
							moves,
							(): ModelState => planned,
							(state, move, index) =>
								Effect.map(
									runStep(
										world,
										state,
										moveAction(draw, state, move),
										setup.length + index,
										unnoted
									),
									(stepped) => stepped.next
								)
						)
						const action = drawAction(draw, reached, aimed)
						yield* runStep(world, reached, action, setup.length + moves.length, c)
					})
				)
	}
)
