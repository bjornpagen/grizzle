import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { type ReadonlyTupleMap, TupleMap, TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Situations } from "@bjornpagen/testing/features"
import {
	array,
	constant,
	followed,
	type Gen,
	int,
	map,
	oneOf,
	steered,
	type Steered
} from "@bjornpagen/testing/gen"
import { type PctSchedule, pctSchedule } from "@bjornpagen/testing/interleave"
import { multisetOf } from "@bjornpagen/testing/matcher"
import {
	type Case,
	type ExploreStated,
	type Kill,
	type Property,
	type RequiredSituations
} from "@bjornpagen/testing/property"
import { swarm, swarmChoice } from "@bjornpagen/testing/swarm"
import {
	Array as Arr,
	Effect,
	Option,
	Order,
	pipe,
	Record as Rec,
	Result,
	type Scope,
	String as Str
} from "effect"
import type { LayerError, OpenError } from "#adapter/public/errors.ts"
import type { DbOf } from "#adapter/types/db.ts"
import type { TransientTag } from "#compiler/core/errors.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { codecOf, codeOf } from "#compiler/ir/codes.ts"
import type { Family } from "#compiler/ir/family.ts"
import type { NativeColumn } from "#compiler/ir/law.ts"
import { rosterOf } from "#compiler/ir/scalar.ts"
import type { CallError, WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { login, role, wholeEntriesOf, wholeWritesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { type WriteAnswer as CallAnswer, writeAnswerOf } from "#test/support/calls.ts"
import * as P from "#test/support/fixtures/api/platform.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import {
	sameIdentity,
	type ValueIdentity,
	valueIdentityOrder
} from "#test/support/kernel/identity.ts"
import {
	installationNamesOf,
	installationOf,
	type Names,
	namesOf
} from "#test/support/kernel/naming.ts"
import type { SqlError } from "#test/support/pg.ts"
import { loadOrder, type PlatformFacts } from "#test/support/platform/generate.ts"
import {
	type Decision,
	type DirectStatement,
	decideSet,
	decideStatements,
	type HostLaw,
	type LawFamily,
	lawsById,
	type PlatformOp,
	platformLaws,
	type RelationName,
	type PlatformRow,
	rowsIn,
	type State,
	rangeValue,
	stateOf,
	keyAtoms
} from "#test/support/platform/laws.ts"
import type { RangeV } from "#test/support/platform/model.ts"
import { type DirectActor, type GrizzleActor, openActors } from "#test/support/schedules/actors.ts"
import {
	allowed,
	every,
	type ExploreEnv,
	exploreInterleavings,
	type Footprint,
	type Interleaving,
	interleaveStep,
	opStep,
	refusedJudgment,
	relationsFootprint,
	type Strategy,
	type Txn,
	type TxnResult
} from "#test/support/schedules/interleave.ts"
import { type Rig, rigIn, rigTemplate } from "#test/support/schedules/rig.ts"
import { type PsqlProcessError, reportedOwnerOf } from "#test/support/substrate/errors.ts"
import {
	Substrate,
	type SubstrateCase,
	type TemplateNeed
} from "#test/support/substrate/substrate.ts"
import { untilAnswered } from "#test/support/transient.ts"

import { openServed } from "#adapter/db/served.ts"
import { bounded } from "#test/support/deadline.ts"
import { lawsNamed } from "#test/support/refused.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
/**
 * The platform's concurrency races: the application's writes of the usage-billing platform, raced by grizzle writers
 * and direct psql writers over one installation, every transaction READ COMMITTED, every run of the one concurrency
 * driver judged by the host billing model (and model.ts) as its oracle.
 *
 * The installation is the platform with two full roles, each writing every stored relation: `app`, which the grizzle
 * writers open through the login `server`, and `direct`, which the psql writers take on through a login of its own
 * the rig installs (schedules/rig.ts DirectWorlds). It
 * installs once per test; each case opens its own writers, closed when it ends, one per transaction of its race:
 * grizzle writers `g` to `l`, each a Db of `app` whose one session the driver watches, or psql writers `a` to `f`.
 *
 * A race is an initial platform state and one to six transactions, each one write of the application on its own writer,
 * every writer of a race of one kind (Writers), since nothing orders a direct writer against a served call:
 *
 * - a grizzle writer applies the write's program through its Db: one of the fixture's ChangeSets with its parameters
 *   (recordUsage, refund, setCap, setCaps, changeRate, revokeKey, and the settlements payInvoice, disputeInvoice
 *   and voidInvoice, whose members share the sub-query reading the invoice's state), or, for a write the application
 *   computes from a read, the read and then the ChangeSet, two transactions. grizzle makes one attempt per call; the
 *   writer runs the call again after a transient refusal, and only after one, as the application does;
 * - a direct writer runs the same write as plain SQL in one READ COMMITTED transaction: first a hold of the rows it
 *   updates in place (directSql), then a DELETE of each exact fact, then its puts and an INSERT per relation in load
 *   order, ending with COMMIT, or with SET CONSTRAINTS ALL IMMEDIATE and then COMMIT, so its laws are checked at a
 *   statement of its own rather than by COMMIT.
 *
 * Each write states its meaning on the host: the operations its program applies to a state (Op), a function of
 * the state where its program reads (a settlement applies only to an invoice in the state it reads), and a direct
 * writer's statements. The driver runs every order of a race of few moves and a PCT schedule otherwise. Each run is
 * read back as the owner and judged:
 *
 * - every direct abort is a deadlock (40P01), and each call a grizzle writer ran again a transient refusal whose reason is
 *   a concurrent transaction's work (concurrentReason). Which session PostgreSQL makes the deadlock victim is
 *   the driver's branch, judged like any other;
 * - some serial order of the committed transactions, respecting real time (one that finished before another began
 *   comes first), explains each: applied by the model at its place, each decides what it decided, accepted or
 *   unchanged, and the state after the last is the committed state, relation by relation as sets of facts;
 * - every refusal is explained by a serial order of its own: the committed transactions with the refusal placed, in
 *   real time, where the model refuses it by the law it named, one the model's state after it breaks. A refusal
 *   commits nothing, so no order need place two of them;
 * - every grizzle write converges: run again after each transient refusal, it answers accepted, unchanged or
 *   refused, and one that never answers hangs its case (runGrizzle);
 * - the race's own specification holds of the explained order, stated in billing terms (each race's judge);
 * - the first accepted grizzle write the model says the committed state already reflects is applied again by two
 *   grizzle writers at once, and both are unchanged and leave the state as it was: a write's keys make its retry
 *   idempotent.
 *
 * The platform with the races' worlds, under a schema name: the full role `app` the grizzle writers open, in the login
 * `server`, and the full role `direct` the psql writers take on, which the rig installs in a login of its own, each
 * writing every stored relation. The Dbs, their ChangeSets and reads are the platform's own.
 */
/**
 * The grizzle writers' workload: the empty ChangeSet a writer's first call applies, the fixture's quote, and the
 * platform's writes, each call's facts by op and relation (P.platformWrites).
 */
const racesPrograms = {
	noop: ChangeSet.empty(P.Platform),
	quote: P.quote,
	...P.platformWrites
} as const

const racesAt = (name: string) => {
	const base = P.platformAt(name).Platform
	const app = role(base, "app", wholeEntriesOf(base), {
		writes: wholeWritesOf(base),
		contexts: [],
		scope: {}
	})
	const direct = role(base, "direct", wholeEntriesOf(base), {
		writes: wholeWritesOf(base),
		contexts: [],
		scope: {}
	})
	return {
		schema: base,
		app,
		direct,
		server: login(base, "server", [app], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(app, racesPrograms)]
		})
	}
}
type RacesWorlds = ReturnType<typeof racesAt>
export type RacesDb = DbOf<RacesWorlds["app"], typeof racesPrograms>

/** The platform's stored relations, by name. */
const platformRelations = {
	Month: P.Month,
	Day: P.Day,
	Org: P.Org,
	ParentOrg: P.ParentOrg,
	Workspace: P.Workspace,
	WorkspaceLimit: P.WorkspaceLimit,
	ApiKey: P.ApiKey,
	Revocation: P.Revocation,
	ApiKeyActive: P.ApiKeyActive,
	Provider: P.Provider,
	Model: P.Model,
	Route: P.Route,
	ProviderPrice: P.ProviderPrice,
	RateCard: P.RateCard,
	RateTier: P.RateTier,
	CreditGrant: P.CreditGrant,
	Subscription: P.Subscription,
	Segment: P.Segment,
	UsageEvent: P.UsageEvent,
	EventCharge: P.EventCharge,
	UsageCharge: P.UsageCharge,
	ProviderCost: P.ProviderCost,
	CreditDebit: P.CreditDebit,
	Invoice: P.Invoice,
	InvoiceLine: P.InvoiceLine,
	UsageLine: P.UsageLine,
	PlanLine: P.PlanLine,
	Allocation: P.Allocation,
	Payment: P.Payment,
	Voiding: P.Voiding,
	Dispute: P.Dispute,
	Refund: P.Refund
} as const satisfies Readonly<
	Record<
		RelationName,
		{
			readonly fields: Readonly<Record<string, object>>
			readonly primaryKey: ReadonlyArray<string>
		}
	>
>

/**
 * A relation's fields its caller writes, in declaration order: every field but those grizzle draws or accumulates for
 * a counted family, which carry a writing of their own. They are a fact's fields, the columns a direct writer states
 * for its facts beside the drawn ones, and those a read-back compares with the model.
 */
const writtenFields = (relation: {
	readonly fields: Readonly<Record<string, object>>
}): ReadonlyArray<string> =>
	Arr.flatMap(Rec.toEntries(relation.fields), ([name, field]) => ("writing" in field ? [] : [name]))

const fieldsOf: Readonly<Record<RelationName, ReadonlyArray<string>>> = Rec.map(
	platformRelations,
	writtenFields
)

/** Each stored relation's primary key: the conflict target of a direct writer's put. */
const primaryKeyOf: Readonly<Record<RelationName, ReadonlyArray<string>>> = Rec.map(
	platformRelations,
	(r) => r.primaryKey
)

/** What a grizzle call answered, as the oracle reads it. */
export type Answer =
	| { readonly kind: "accepted" | "unchanged" }
	| { readonly kind: "refused"; readonly laws: Arr.NonEmptyReadonlyArray<LawId> }
	| { readonly kind: "outsideWorld"; readonly relation: string }

/** The platform's installed names: an outcome's law read back to its LawId. */
const platformNames = installationNamesOf(installationOf(P.Platform, { kind: "declared" }))

export const answerOf = (outcome: CallAnswer<WriteOutcome<unknown, string>>): Answer => {
	switch (outcome._tag) {
		case "refused":
			return {
				kind: outcome._tag,
				laws: Arr.map(lawsNamed(outcome.refused), (law) => platformNames.reported(law))
			}
		case "outsideWorld":
			return { kind: outcome._tag, relation: outcome.relation }
		case "accepted":
		case "unchanged":
			return { kind: outcome._tag }
	}
}

/** A ChangeSet applied with its parameters, and what it applies to a state. */
interface Program {
	readonly apply: (db: RacesDb) => Effect.Effect<Answer, CallError>
	readonly ops: (s: State) => ReadonlyArray<PlatformOp>
}

/**
 * What a grizzle writer runs: a program, or a read and then the program the application computes from it, whose
 * operations are then known; the writer's retry after a transient refusal reads again.
 */
type GrizzleWrite =
	| ({ readonly kind: "program" } & Program)
	| {
			readonly kind: "read"
			readonly read: (db: RacesDb) => Effect.Effect<Computed, CallError>
	  }

interface Computed {
	readonly apply: (db: RacesDb) => Effect.Effect<Answer, CallError>
	readonly ops: ReadonlyArray<PlatformOp>
}

export const program = (apply: Program["apply"], ops: Program["ops"]): GrizzleWrite => ({
	kind: "program",
	apply,
	ops
})

/** A program whose operations do not depend on the state. */
export const stated = (apply: Program["apply"], ops: ReadonlyArray<PlatformOp>): GrizzleWrite =>
	program(apply, () => ops)

/** One write of the application, as a grizzle writer and as a direct writer make it. */
/** The application's program kinds a race writes (world.ts), each a feature and a report's name. */
export type WriteKind =
	| "usage"
	| "usage again"
	| "quoted usage"
	| "rate split"
	| "second split"
	| "card retired"
	| "cap put"
	| "cap put again"
	| "caps given"
	| "expiry"
	| "refund"
	| "pay"
	| "dispute"
	| "void"
	| "revoke"

export interface Write {
	/** The program kind, for features and reports. */
	readonly kind: WriteKind
	readonly label: string
	readonly grizzle: GrizzleWrite
	/**
	 * Deletions first, then puts and insertions in load order. A fact changed at its key is its put: an owner keeps its
	 * families, so a direct writer never deletes and re-inserts it.
	 */
	readonly direct: ReadonlyArray<DirectStatement>
}

/** A relation's place in the load order. */
const loadRank = (relation: RelationName): number => loadOrder.indexOf(relation)

/** The direct statements of operations: deletions first, then puts and insertions in load order. */
export const statementsOf = (ops: ReadonlyArray<PlatformOp>): ReadonlyArray<DirectStatement> => {
	const of = (kinds: ReadonlyArray<PlatformOp["kind"]>) =>
		Arr.map(
			Arr.sort(
				Arr.filter(ops, (o) => kinds.includes(o.kind) && o.facts.length > 0),
				Order.mapInput(Order.Number, (o: PlatformOp) => loadRank(o.relation))
			),
			(o): DirectStatement => ({ kind: o.kind, relation: o.relation, facts: o.facts })
		)
	return [...of(["delete"]), ...of(["put", "insert"])]
}

/**
 * Who runs a transaction: a grizzle writer, or a direct writer whose laws are checked by COMMIT or by SET CONSTRAINTS
 * ALL IMMEDIATE before it.
 */
type WriterSpec =
	| { readonly kind: "grizzle" }
	| { readonly kind: "direct"; readonly checked: Checked }
type Checked = "at COMMIT" | "before COMMIT"

interface RaceTxn {
	readonly write: Write
	readonly writer: WriterSpec
}

/**
 * What a transaction did, as the oracle judges it: committed (a grizzle write accepted, or a direct COMMIT), unchanged,
 * refused by a law, or aborted by PostgreSQL as a deadlock's victim, 40P01 (a direct transaction; a grizzle writer runs
 * again).
 */
type Observed =
	| { readonly kind: "accepted" }
	| { readonly kind: "unchanged" }
	| {
			/**
			 * The laws a refusal names: one, or every law one native object discharges together, as a family's axis
			 * foreign key does the containments merged into it; at least one of them is violated.
			 */
			readonly kind: "refused"
			readonly laws: Arr.NonEmptyReadonlyArray<HostLaw>
	  }
	| { readonly kind: "aborted" }

/** One transaction of a run, as it ran. */
interface Ran {
	readonly id: number
	readonly writer: WriterSpec["kind"]
	readonly observed: Observed
	readonly start: number
	readonly end: number
	/**
	 * What the model applies at its place: a grizzle write's operations (a computed write's as its last attempt applied
	 * them), or a direct writer's statements.
	 */
	readonly decide: (s: State) => Decision
	/** A grizzle write's operations at a state, for reports and judges; none for a direct writer. */
	readonly ops: (s: State) => ReadonlyArray<PlatformOp>
}

/**
 * A run the model explained: its transactions, the serial order of the committed ones with the state before each place
 * and after the last, and each refusal with the state its own serial order refuses it at.
 */
export interface ExplainedRun {
	readonly ran: ReadonlyArray<Ran>
	readonly order: ReadonlyArray<number>
	/** states[k] is the state before the k-th of the order; the last is the committed state. */
	readonly states: ReadonlyArray<State>
	readonly refusals: ReadonlyMap<number, State>
}

export const committedOf = (e: ExplainedRun): State =>
	defined(e.states[e.states.length - 1], "the committed state")

const stateBefore = (e: ExplainedRun, place: number): State =>
	defined(e.states[place], `the state before ${place}`)

export const ranOf = (e: ExplainedRun, id: number): Ran => defined(e.ran[id], `transaction #${id}`)

/**
 * The state a transaction that did not abort was explained at: a committed one's place in the order, a refusal's in its
 * own order.
 */
export const beforeOf = (e: ExplainedRun, id: number): State => {
	const refusedJudgment = e.refusals.get(id)
	if (refusedJudgment !== undefined) {
		return refusedJudgment
	}
	const place = e.order.indexOf(id)
	if (place < 0) {
		throw new Error(`#${id} aborted and is in no serial order`)
	}
	return stateBefore(e, place)
}

/** The transactions that did not abort, by id. */
export const explainedIds = (e: ExplainedRun): ReadonlyArray<number> =>
	Arr.map(
		Arr.filter(e.ran, (r) => r.observed.kind !== "aborted"),
		(r) => r.id
	)

/**
 * A race: the initial state, its transactions, and its specification on every explained run, which names why the run departs
 * from it (or none) and what the run reached.
 */
export interface Race<P extends string> {
	readonly initial: PlatformFacts
	readonly txns: ReadonlyArray<RaceTxn>
	readonly judge: (e: ExplainedRun) => {
		readonly departure: string | undefined
		readonly reached: ReadonlyArray<RaceFeature<P>>
	}
}

/**
 * What a race case notes: the strategy; each program kind raced; each outcome by writer kind; the family of each law
 * that refused (the law family hit); each abort's SQLSTATE and each retry's reason; how a direct writer's laws were
 * checked; two transactions that overlapped in real time, a deadlock PostgreSQL broke, a lock wait; exact repeats run;
 * and what the race's own specification reached.
 */
export type RaceFeature<P extends string> =
	| "every interleaving"
	| "pct"
	| `write: ${WriteKind}`
	| `${WriterSpec["kind"]} ${Observed["kind"]}`
	| `law family hit: ${LawFamily}`
	| `retried after ${TransientTag}`
	| `direct checked ${Checked}`
	| "overlapping"
	| "deadlock"
	| "blocked"
	| "exact repeats"
	| `planted: ${P}`

const writerFeatures = ["grizzle", "direct", "at COMMIT", "before COMMIT"] as const
const writerKinds = ["grizzle", "direct"] as const
const checks = ["at COMMIT", "before COMMIT"] as const

/**
 * A race's writers, all of one kind: grizzle writers, or direct writers with how each transaction's laws are checked,
 * by its place in the race. Every platform race's writes share a law pairwise, and a direct writer takes no borrow, so
 * nothing orders it against a served call beyond the locks PostgreSQL itself takes (docs/errors-and-concurrency.md
 * "READ COMMITTED writes", Direct SQL): in a race of both kinds the oracle would predict an order the engine does not promise, as where a
 * direct append to a counted family takes the slot a served call drew from its snapshot.
 */
export type Writers =
	| { readonly kind: "grizzle" }
	| { readonly kind: "direct"; readonly checked: ReadonlyArray<Checked> }

/** A race's sessions, one of each kind for every transaction it may run. */
const grizzleSessions = ["g", "h", "i", "j", "k", "l"] as const
const directSessions = ["a", "b", "c", "d", "e", "f"] as const
type GrizzleSession = (typeof grizzleSessions)[number]
type DirectSession = (typeof directSessions)[number]

/** The writers of `writes`, each the race's kind, a direct one checked as its place in the race draws. */
export const raceTxns = (writers: Writers, writes: ReadonlyArray<Write>): ReadonlyArray<RaceTxn> =>
	Arr.map(writes, (write, i): RaceTxn => ({
		write,
		writer:
			writers.kind === "grizzle"
				? writers
				: {
						kind: "direct",
						checked: defined(writers.checked[i], `how transaction ${i}'s laws are checked`)
					}
	}))

/**
 * The most transactions a race runs, cap's largest, two cap changes and four requests: one per session of its kind, so
 * every transaction has a session of its own.
 */
const maxTxns = grizzleSessions.length

/**
 * A race's writers: its writer swarm, then their kind under it, drawn once for the race, and for direct writers how
 * the laws of each transaction a race may run are checked.
 */
export const writersGen: Gen<Writers> = (source) => {
	const writers = source.draw(swarm(writerFeatures))
	return source.draw(swarmChoice(writers, writerKinds)) === "grizzle"
		? { kind: "grizzle" }
		: {
				kind: "direct",
				checked: source.draw(array(swarmChoice(writers, checks), { min: maxTxns, max: maxTxns }))
			}
}

/**
 * How a race's transactions are ordered when it makes too many moves to explore every order: its PCT schedule over
 * the race's sessions, with up to two change points among its moves, and, one race in two that has a direct
 * transaction, the first direct transaction run first and dropped below every other after one of its statements, so it
 * holds its transaction open while the other writers run. PCT places its change points over every move, so its
 * schedules alone hold a direct transaction open across another writer's write too rarely to count on; one race in two
 * draws the preemption itself. Its space draws it after the race, over the race's placed transactions (placedTxns)
 * and the moves they make (placedMovesOf).
 */
const raceSchedule = (placed: ReadonlyArray<Placed>, moves: number): Gen<PctSchedule<string>> => {
	const pct = pctSchedule(
		nonEmpty(
			Arr.map(placed, (p) => p.session),
			"a race's transactions"
		),
		3,
		moves
	)
	const direct = Arr.findFirst(placed, (p) => p.kind === "direct")
	return (source) => {
		const drawn = source.draw(pct)
		if (Option.isNone(direct)) {
			return drawn
		}
		const first = direct.value
		const preempt = source.draw(
			oneOf<Option.Option<number>>([
				constant(Option.none()),
				map(int(1, placedSteps(first)), Option.some)
			])
		)
		return Option.match(preempt, {
			onNone: () => drawn,
			onSome: (after) => ({
				priorities: [first.session, ...Arr.filter(drawn.priorities, (x) => x !== first.session)],
				changes: [after, ...drawn.changes]
			})
		})
	}
}

interface RaceInstall {
	readonly rig: Rig<RacesWorlds>
	readonly names: Names
	readonly laws: ReadonlyMap<LawId, HostLaw>
}

/** The platform races' schema and logins installed once per member (schedules/rig.ts rigTemplate): every race's template. */
const racesRig = rigTemplate(import.meta, "platform races", racesAt)

/** A case's race installation: its rig over its clone (rigIn), with the installation's names and laws. */
const racesIn = (taken: SubstrateCase<Generated>) =>
	Effect.map(rigIn(taken, racesAt), (rig): RaceInstall => {
		const names = namesOf(rig.installed)
		return { rig, names, laws: lawsById(names) }
	})

/** A race's writers, one per placed transaction on its session: a grizzle writer's Db and actor, or a psql actor. */
interface Connected {
	readonly dbs: Partial<Record<GrizzleSession, RacesDb>>
	readonly direct: Partial<Record<DirectSession, DirectActor>>
	readonly grizzle: Partial<Record<GrizzleSession, GrizzleActor>>
}

/**
 * A Db of `app` opened through its own DbLayer of the served login `server`, as an application opens it, and its actor:
 * the one session of the login that no writer opened before it holds (the rig's servedWriter).
 */
const openApp = (
	i: RaceInstall,
	name: GrizzleSession
): Effect.Effect<
	{ readonly db: RacesDb; readonly actor: GrizzleActor },
	LayerError | OpenError,
	Substrate | Scope.Scope
> =>
	i.rig.servedWriter(
		name,
		(context) => openServed(i.rig.served.roles.app, {}).pipe(Effect.provideContext(context)),
		(db) => writeAnswerOf(db.workload.noop.once()).pipe(bounded)
	)

/** Opens the writers of a race's placed transactions (Connected): a grizzle writer by openApp, a direct one by psql. */
const connect = (
	i: RaceInstall,
	placed: ReadonlyArray<Placed>
): Effect.Effect<
	Connected,
	LayerError | OpenError | SqlError | PsqlProcessError,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const dbs: Partial<Record<GrizzleSession, RacesDb>> = {}
		const grizzle: Partial<Record<GrizzleSession, GrizzleActor>> = {}
		const direct: Partial<Record<DirectSession, DirectActor>> = {}
		for (const p of placed) {
			if (p.kind === "grizzle") {
				const app = yield* openApp(i, p.session)
				dbs[p.session] = app.db
				grizzle[p.session] = app.actor
			} else {
				const opened = yield* openActors(s, {
					[p.session]: { kind: "psql", as: i.rig.installed.world(i.rig.worlds.direct) }
				})
				direct[p.session] = defined(opened[p.session], `the direct actor ${p.session}`)
			}
		}
		return { dbs, direct, grizzle }
	})

/** A host value as the text PostgreSQL's input and output functions spell it: a range as its half-open range. */
const valueText = (v: unknown): string => {
	if (typeof v === "string") {
		return v
	}
	if (typeof v === "bigint" || typeof v === "number" || typeof v === "boolean") {
		return String(v)
	}
	const s = rangeValue(v)
	return `[${s.start},${s.end})`
}

/**
 * A host value of a relation's field as its column spells it: a closed id as its handle's code under the
 * installation's codebook, the smallint the column stores under its roster's domain; any other value as valueText
 * spells it.
 */
const fieldText = (names: Names, relation: RelationName, field: string, v: unknown): string => {
	const type = Option.map(
		Arr.findFirst(names.model.theory.relations[relation]?.fields ?? [], (f) => f.name === field),
		(f) => f.type
	)
	return Option.isSome(type) && type.value.carrier === "code" && typeof v === "string"
		? String(
				codeOf(
					codecOf(
						names.installation.names.codes,
						defined(rosterOf(type.value), "a closed id's roster")
					),
					v
				)
			)
		: valueText(v)
}

/** A field's literal of unknown type, which PostgreSQL resolves to the column's type. */
const literal = (names: Names, relation: RelationName, field: string, v: unknown): string =>
	`'${pipe(fieldText(names, relation, field, v), Str.replaceAll("'", "''"))}'`

const tableOf = (names: Names, relation: RelationName): string =>
	`${quoteIdent(names.schema)}.${quoteIdent(names.tableIdent({ name: relation }))}`

const columnOf = (names: Names, relation: RelationName, field: string): string =>
	quoteIdent(names.columnIdent({ name: relation }, field))

/** A stored relation by its name in the installation's law model. */
const relationNamed = (name: string): RelationName => {
	const found = Arr.findFirst(loadOrder, (r) => r === name)
	if (Option.isNone(found)) {
		throw new Error(`the platform stores no relation ${name}`)
	}
	return found.value
}

/**
 * A counted family as a direct writer fills it, read off the installation's law model: its member and owner, each
 * group field of the member with the owner's key field it names, the member's slot ‹i› and successor ‹s›, the
 * owner's count, and each sum plane's step field, the member's before and after, the owner's end and the identity. Every
 * column is quoted.
 */
interface DirectFamily {
	readonly label: string
	readonly member: RelationName
	readonly owner: RelationName
	readonly group: ReadonlyArray<{ readonly member: string; readonly owner: string }>
	readonly index: string
	readonly next: string
	readonly count: string
	readonly planes: ReadonlyArray<{
		readonly step: string
		readonly before: string
		readonly after: string
		readonly end: string
		readonly identity: bigint
	}>
}

const directFamilies = (names: Names): ReadonlyArray<DirectFamily> =>
	Arr.map(names.model.families, (f: Family): DirectFamily => {
		const label = `fin(${f.id.owner}, ${f.id.count})`
		const member = relationNamed(f.member.name)
		const owner = relationNamed(f.owner.name)
		const field = (relation: RelationName, name: string): string =>
			quoteIdent(names.columnIdent({ name: relation }, name))
		const lawColumn = (c: NativeColumn, what: string): string => {
			if (c.kind !== "law") {
				throw new Error(
					`${label}'s ${what} is a field: a direct writer fills a counted family's law columns`
				)
			}
			return quoteIdent(c.column)
		}
		return {
			label,
			member,
			owner,
			group: Arr.map(f.group, (g) => ({ member: g.member.name, owner: g.owner.name })),
			index: lawColumn(f.shape.index, "index"),
			next: quoteIdent(f.next),
			count: field(owner, f.count.name),
			planes: Arr.flatMap(f.folds, (fold) => {
				const step = fold.step
				if (fold.monoid !== "sum" || step.kind !== "value" || fold.where.length > 0) {
					throw new Error(
						`${label} has a ${fold.monoid} fold: a direct writer fills sum folds over every member`
					)
				}
				return Arr.map(fold.planes, (plane) => {
					if (plane.identity.kind !== "int") {
						throw new Error(`${label}'s sum starts at a ${plane.identity.kind}, not an integer`)
					}
					return {
						step: step.field.name,
						before: lawColumn(plane.before, "before"),
						after: lawColumn(plane.after, "after"),
						end: field(owner, plane.end.name),
						identity: plane.identity.value
					}
				})
			})
		}
	})

/** An integer a family draws, as SQL. */
const drawnText = (n: bigint): string => `${n}::bigint`

/** An integer field of a fact: the step value a sum folds. */
const stepOf = (row: PlatformRow, field: string): bigint => {
	const v = row[field]
	if (typeof v === "bigint") {
		return v
	}
	if (typeof v === "number" && Number.isSafeInteger(v)) {
		return BigInt(v)
	}
	throw new Error(`${field} is no integer: ${String(v)}`)
}

/** One SQL statement a direct writer runs, with the relations it reads or writes, its step's footprint. */
interface DirectSql {
	readonly text: string
	readonly relations: ReadonlyArray<RelationName>
}

/**
 * A direct transaction as the SQL its writer runs, at READ COMMITTED: its hold, then its statements, one SQL statement
 * each. A direct writer writes what grizzle's filler writes for its facts (rows-first.md §2): an owner it inserts states
 * its count and its ends, and a member its slot ‹i›, its successor ‹s› (the slot after it below the count, its own at
 * the last) and each sum's before and after. Where the transaction inserts the owner too, the group's members are the
 * transaction's own, slotted in their keys' order; where the owner is stored, the member's statement appends to it,
 * advancing the owner's count and ends in place (its checks judge them there), slotting the members after the stored
 * ones by what that update returns and setting the successor of the stored member before them to the first of them. An
 * owner that is not stored leaves the update nothing to return, and the members then name a count no owner holds, which
 * its owner axis refuses. An owner put takes its written fields in place and keeps its families. A member is never
 * deleted or put: that edits its family, which only the planner does.
 *
 * The hold, the transaction's first statement, takes every row its statements update in place, FOR NO KEY UPDATE, the
 * lock those updates take: each stored owner its insertions append to, at the appended members' groups, and each row
 * its puts write, at their keys, one row at a time in load order and then key order. PostgreSQL reads a READ COMMITTED
 * statement at a snapshot taken as it starts, and an UPDATE that waits on a row's lock reads that one row again once it
 * holds it: an append's statement that waited on its owner would slot its members by the count a concurrent appender
 * committed and look for the member before them at the snapshot from before it did, and miss it. So concurrent
 * appenders serialize on the owner's row, and every statement after the hold reads at a snapshot taken once its rows
 * are held, as a served call's statements read after its borrow, though the hold borrows no unit
 * (docs/errors-and-concurrency.md "READ COMMITTED writes", Direct SQL). A row no transaction has stored yet is held by none, and a transaction
 * that updates nothing in place, a load among them, holds nothing.
 */
const directSql = (
	names: Names,
	statements: ReadonlyArray<DirectStatement>
): ReadonlyArray<DirectSql> => {
	const families = directFamilies(names)
	const groupOf = (f: DirectFamily, member: PlatformRow): ValueIdentity =>
		keyAtoms(
			member,
			Arr.map(f.group, (g) => g.member)
		)
	const ownerKeyOf = (f: DirectFamily, owner: PlatformRow): ValueIdentity =>
		keyAtoms(
			owner,
			Arr.map(f.group, (g) => g.owner)
		)
	const inserted = (relation: RelationName): ReadonlyArray<PlatformRow> =>
		Arr.flatMap(statements, (s) => (s.kind === "insert" && s.relation === relation ? s.facts : []))
	/** Each family's members the transaction inserts into an owner it inserts, by group, in member-key order. */
	const own = new Map(
		Arr.map(
			families,
			(f): readonly [DirectFamily, ReadonlyTupleMap<ValueIdentity, ReadonlyArray<PlatformRow>>] => {
				const owners = new TupleSet<ValueIdentity>()
				for (const o of inserted(f.owner)) {
					owners.add(ownerKeyOf(f, o))
				}
				const groups = new TupleMap<ValueIdentity, Array<PlatformRow>>()
				for (const m of inserted(f.member)) {
					const g = groupOf(f, m)
					if (!owners.has(g)) {
						continue
					}
					const members = groups.get(g) ?? []
					groups.set(g, members)
					members.push(m)
				}
				const byKey = Order.mapInput(valueIdentityOrder, (m: PlatformRow) =>
					keyAtoms(m, primaryKeyOf[f.member])
				)
				const sorted = new TupleMap<ValueIdentity, ReadonlyArray<PlatformRow>>()
				for (const [g, ms] of groups) {
					sorted.set(g, Arr.sort(ms, byKey))
				}
				return [f, sorted]
			}
		)
	)
	const ownGroup = (f: DirectFamily, g: ValueIdentity): ReadonlyArray<PlatformRow> | undefined =>
		own.get(f)?.get(g)
	const table = (relation: RelationName): string => tableOf(names, relation)
	const column = (relation: RelationName, field: string): string => columnOf(names, relation, field)
	const sumOf = (rows: ReadonlyArray<PlatformRow>, field: string): bigint =>
		Arr.reduce(rows, 0n, (sum, r) => sum + stepOf(r, field))
	const ownedBy = (relation: RelationName): ReadonlyArray<DirectFamily> =>
		Arr.filter(families, (f) => f.owner === relation)
	/** An owner's drawn columns: its count and its ends, per family it owns. */
	const ownerColumns = (relation: RelationName): ReadonlyArray<string> =>
		Arr.flatMap(ownedBy(relation), (f) => [f.count, ...Arr.map(f.planes, (p) => p.end)])
	/**
	 * An owner's count and ends as an insert states them: over the transaction's own members of it, or, `fresh`, over
	 * none, as a put that inserts it starts its families empty.
	 */
	const ownerValues = (
		relation: RelationName,
		row: PlatformRow,
		fresh: boolean
	): ReadonlyArray<string> =>
		Arr.flatMap(ownedBy(relation), (f) => {
			const members = fresh ? [] : (ownGroup(f, ownerKeyOf(f, row)) ?? [])
			return [
				drawnText(BigInt(members.length)),
				...Arr.map(f.planes, (p) => drawnText(p.identity + sumOf(members, p.step)))
			]
		})
	const memberFamilies = (relation: RelationName): ReadonlyArray<DirectFamily> =>
		Arr.filter(families, (f) => f.member === relation)
	const memberColumns = (relation: RelationName) =>
		Arr.flatMap(memberFamilies(relation), (f) => [
			f.index,
			f.next,
			...Arr.flatMap(f.planes, (p) => [p.before, p.after])
		])
	const insertSql = (relation: RelationName, facts: ReadonlyArray<PlatformRow>): string => {
		/** One update per stored owner the statement appends to, by family and group. */
		const appends: Array<{
			readonly f: DirectFamily
			readonly group: ValueIdentity
			readonly alias: string
		}> = []
		const appendTo = (f: DirectFamily, group: ValueIdentity): string => {
			const found = Arr.findFirst(appends, (a) => a.f === f && sameIdentity(a.group, group))
			if (Option.isSome(found)) {
				return found.value.alias
			}
			const alias = quoteIdent(`append_${appends.length}`)
			appends.push({ f, group, alias })
			return alias
		}
		const appended = (f: DirectFamily, group: ValueIdentity): ReadonlyArray<PlatformRow> =>
			Arr.filter(facts, (m) => sameIdentity(groupOf(f, m), group))
		const memberValues = (row: PlatformRow): ReadonlyArray<string> =>
			Arr.flatMap(memberFamilies(relation), (f) => {
				const group = groupOf(f, row)
				const mine = ownGroup(f, group)
				const members = mine ?? appended(f, group)
				const slot = members.indexOf(row)
				const k = BigInt(members.length)
				const before = (p: DirectFamily["planes"][number]) => sumOf(members.slice(0, slot), p.step)
				if (mine !== undefined) {
					return [
						drawnText(BigInt(slot)),
						drawnText(BigInt(slot + 1 < members.length ? slot + 1 : slot)),
						...Arr.flatMap(f.planes, (p) => [
							drawnText(p.identity + before(p)),
							drawnText(p.identity + before(p) + stepOf(row, p.step))
						])
					]
				}
				const alias = appendTo(f, group)
				const count = `COALESCE((SELECT n FROM ${alias}), ${drawnText(k)})`
				const last = slot === members.length - 1
				return [
					`${count} - ${drawnText(k - BigInt(slot))}`,
					`${count} - ${drawnText(k - BigInt(slot) - (last ? 0n : 1n))}`,
					...Arr.flatMap(f.planes, (p, plane) => {
						const total = sumOf(members, p.step)
						const end = `COALESCE((SELECT e${plane} FROM ${alias}), ${drawnText(p.identity + total)})`
						const at = total - before(p)
						return [`${end} - ${drawnText(at)}`, `${end} - ${drawnText(at - stepOf(row, p.step))}`]
					})
				]
			})
		const rows = Arr.map(
			facts,
			(fact) =>
				`(${Arr.join(
					[
						...Arr.map(fieldsOf[relation], (f) => literal(names, relation, f, fact[f])),
						...ownerValues(relation, fact, false),
						...memberValues(fact)
					],
					", "
				)})`
		)
		const columns = [
			...Arr.map(fieldsOf[relation], (f) => column(relation, f)),
			...ownerColumns(relation),
			...memberColumns(relation)
		]
		const insert = `INSERT INTO ${table(relation)} (${Arr.join(columns, ", ")}) VALUES ${Arr.join(rows, ", ")}`
		if (!Arr.isArrayNonEmpty(appends)) {
			return insert
		}
		const updates = Arr.map(appends, ({ f, group, alias }, j) => {
			const members = appended(f, group)
			const representative = defined(members[0], `a member appended to ${f.label}`)
			const where = Arr.join(
				Arr.map(
					f.group,
					(g) =>
						`${column(f.owner, g.owner)} = ${literal(names, f.owner, g.owner, representative[g.member])}`
				),
				" AND "
			)
			const sets = [
				`${f.count} = ${f.count} + ${drawnText(BigInt(members.length))}`,
				...Arr.map(f.planes, (p) => `${p.end} = ${p.end} + ${drawnText(sumOf(members, p.step))}`)
			]
			const returning = [
				`${f.count} AS n`,
				...Arr.map(f.planes, (p, plane) => `${p.end} AS e${plane}`)
			]
			const atGroup = Arr.join(
				Arr.map(
					f.group,
					(g) =>
						`${column(f.member, g.member)} = ${literal(names, f.member, g.member, representative[g.member])}`
				),
				" AND "
			)
			const seam = `${quoteIdent(`seam_${j}`)} AS (UPDATE ${table(f.member)} SET ${f.next} = ${f.index} + 1 WHERE ${atGroup} AND ${f.index} = (SELECT n FROM ${alias}) - ${drawnText(BigInt(members.length) + 1n)})`
			return `${alias} AS (UPDATE ${table(f.owner)} SET ${Arr.join(sets, ", ")} WHERE ${where} RETURNING ${Arr.join(returning, ", ")}), ${seam}`
		})
		return `WITH ${Arr.join(updates, ", ")} ${insert}`
	}
	const unedited = (s: DirectStatement): void => {
		if (Arr.isReadonlyArrayNonEmpty(memberFamilies(s.relation))) {
			throw new Error(
				`a direct ${s.kind} of ${s.relation}, a member of ${Arr.join(
					Arr.map(memberFamilies(s.relation), (f) => f.label),
					" and "
				)}: that edits its family, which only the planner does`
			)
		}
	}
	const deleteSql = (relation: RelationName, facts: ReadonlyArray<PlatformRow>): string =>
		`DELETE FROM ${table(relation)} WHERE ${Arr.join(
			Arr.map(
				facts,
				(fact) =>
					`(${Arr.join(
						Arr.map(
							fieldsOf[relation],
							(f) => `${column(relation, f)} = ${literal(names, relation, f, fact[f])}`
						),
						" AND "
					)})`
			),
			" OR "
		)}`
	/**
	 * A put: the written fields at each key in place, and a fact no row holds the key of inserted with its families
	 * empty, each fact an UPDATE and an INSERT of one statement, which both read its starting state. Only a fact at no
	 * stored key is proposed to the INSERT: a stored owner's proposed row would carry its families empty, and PostgreSQL
	 * judges a proposed row by every CHECK before ON CONFLICT meets its key (PostgreSQL 19 nodeModifyTable.c ExecInsert), so a
	 * check over an end, an invoice's lines summing to its amount, would refuse it. Each literal takes its column's type
	 * where it is assigned or compared, an INSERT's SELECT list included.
	 */
	const putSql = (relation: RelationName, facts: ReadonlyArray<PlatformRow>): string => {
		const key = primaryKeyOf[relation]
		const payload = Arr.filter(fieldsOf[relation], (f) => !key.includes(f))
		const columns = [
			...Arr.map(fieldsOf[relation], (f) => column(relation, f)),
			...ownerColumns(relation)
		]
		const parts = Arr.flatMap(facts, (fact, i) => {
			const value = (f: string): string => literal(names, relation, f, fact[f])
			const at = Arr.join(
				Arr.map(key, (f) => `${column(relation, f)} = ${value(f)}`),
				" AND "
			)
			const update = Arr.isArrayNonEmpty(payload)
				? [
						`${quoteIdent(`put_update_${i}`)} AS (UPDATE ${table(relation)} SET ${Arr.join(
							Arr.map(payload, (f) => `${column(relation, f)} = ${value(f)}`),
							", "
						)} WHERE ${at})`
					]
				: []
			const values = [...Arr.map(fieldsOf[relation], value), ...ownerValues(relation, fact, true)]
			return [
				...update,
				`${quoteIdent(`put_insert_${i}`)} AS (INSERT INTO ${table(relation)} (${Arr.join(columns, ", ")}) SELECT ${Arr.join(
					values,
					", "
				)} WHERE NOT EXISTS (SELECT 1 FROM ${table(relation)} WHERE ${at}))`
			]
		})
		return `WITH ${Arr.join(parts, ", ")} SELECT 1`
	}
	/** A row the hold takes: its relation, its key's values, and the key's equalities, at each of its fields' values. */
	interface Held {
		readonly relation: RelationName
		readonly key: ValueIdentity
		readonly at: string
	}
	const heldAt = (
		relation: RelationName,
		key: ValueIdentity,
		fields: ReadonlyArray<readonly [string, unknown]>
	): Held => ({
		relation,
		key,
		at: Arr.join(
			Arr.map(fields, ([f, v]) => `${column(relation, f)} = ${literal(names, relation, f, v)}`),
			" AND "
		)
	})
	const held = Arr.sort(
		Arr.dedupeWith(
			Arr.flatMap(statements, (s) =>
				Arr.flatMap(s.facts, (fact): ReadonlyArray<Held> => {
					switch (s.kind) {
						case "insert":
							return Arr.flatMap(memberFamilies(s.relation), (f) => {
								const group = groupOf(f, fact)
								return ownGroup(f, group) === undefined
									? [
											heldAt(
												f.owner,
												group,
												Arr.map(f.group, (g) => [g.owner, fact[g.member]] as const)
											)
										]
									: []
							})
						case "put":
							return [
								heldAt(
									s.relation,
									keyAtoms(fact, primaryKeyOf[s.relation]),
									Arr.map(primaryKeyOf[s.relation], (k) => [k, fact[k]] as const)
								)
							]
						case "delete":
							return []
					}
				})
			),
			(a: Held, b: Held) => a.relation === b.relation && sameIdentity(a.key, b.key)
		),
		Order.combine(
			Order.mapInput(Order.Number, (h: Held) => loadRank(h.relation)),
			Order.mapInput(valueIdentityOrder, (h: Held) => h.key)
		)
	)
	const holds = Arr.map(
		held,
		(h, j) =>
			`${quoteIdent(`hold_${j}`)} AS (SELECT 1 FROM ${table(h.relation)} WHERE ${h.at} FOR NO KEY UPDATE)`
	)
	const hold: DirectSql = {
		text: `${Arr.isArrayNonEmpty(holds) ? `WITH ${Arr.join(holds, ", ")} ` : ""}SELECT ${Arr.join(
			["0", ...Arr.map(held, (_, j) => `(SELECT count(*) FROM ${quoteIdent(`hold_${j}`)})`)],
			" + "
		)}`,
		relations: Arr.map(statements, (s) => s.relation)
	}
	return [
		hold,
		...Arr.map(statements, (s): DirectSql => {
			switch (s.kind) {
				case "insert":
					return { text: insertSql(s.relation, s.facts), relations: [s.relation] }
				case "delete":
					unedited(s)
					return { text: deleteSql(s.relation, s.facts), relations: [s.relation] }
				case "put":
					unedited(s)
					return { text: putSql(s.relation, s.facts), relations: [s.relation] }
			}
		})
	]
}

/**
 * The facts loaded as a direct writer writes them: what every table holds once the rig's reset (Rig replace) has
 * emptied the installation and inserted them, as the owner, in one transaction.
 */
const loadSql = (names: Names, facts: State): ReadonlyArray<string> =>
	Arr.map(
		directSql(
			names,
			Arr.flatMap(loadOrder, (r): ReadonlyArray<DirectStatement> => {
				const rows = rowsIn(facts, r)
				return rows.length === 0 ? [] : [{ kind: "insert", relation: r, facts: rows }]
			})
		),
		(s) => s.text
	)

/**
 * A relation's rows as text tuples, the written fields in declaration order, a closed id as its code: the form a
 * read-back and the model compare in.
 */
const textRows = (
	names: Names,
	relation: RelationName,
	rows: ReadonlyArray<PlatformRow>
): ReadonlyArray<string> =>
	Arr.map(rows, (row) =>
		Arr.join(
			Arr.map(fieldsOf[relation], (f) => fieldText(names, relation, f, row[f])),
			"|"
		)
	)

/** The committed state as read back as the owner: each relation a race writes, in load order, its rows in `textRows`'s
 * form. */
type CommittedRows = ReadonlyMap<RelationName, ReadonlyArray<string>>

const committedRows = (
	i: RaceInstall,
	env: ExploreEnv,
	written: ReadonlySet<RelationName>
): Effect.Effect<CommittedRows, SqlError> =>
	Effect.gen(function* () {
		const rows = new Map<RelationName, ReadonlyArray<string>>()
		for (const relation of loadOrder) {
			if (!written.has(relation)) {
				continue
			}
			const fields = fieldsOf[relation]
			const read = yield* env.observer.queryValues(
				`SELECT ${Arr.join(
					Arr.map(fields, (f) => `${columnOf(i.names, relation, f)}::text`),
					", "
				)} FROM ${tableOf(i.names, relation)}`,
				[]
			)
			rows.set(
				relation,
				Arr.map(read, (row) =>
					Arr.join(
						Arr.map(row, (v) => String(v)),
						"|"
					)
				)
			)
		}
		return rows
	})

/** Where committed rows differ from the model's state, relation by relation, or undefined where they agree. */
const differenceFrom = (
	names: Names,
	committed: CommittedRows,
	model: State
): string | undefined => {
	for (const [relation, got] of committed) {
		const verdict = multisetOf(textRows(names, relation, rowsIn(model, relation))).explain(got)
		if (!verdict.matched) {
			return `${relation} committed differs from the model, ${verdict.why}`
		}
	}
	return undefined
}

/** Where the committed state, read back as the owner, differs from the model's state (`differenceFrom`). */
const committedDifference = (
	i: RaceInstall,
	env: ExploreEnv,
	written: ReadonlySet<RelationName>,
	model: State
): Effect.Effect<string | undefined, SqlError> =>
	Effect.map(committedRows(i, env, written), (rows) => differenceFrom(i.names, rows, model))

/** The relations a set of relations reaches through the laws: closed under every law whose relations it meets. */
const reach = (relations: Iterable<RelationName>): ReadonlySet<RelationName> => {
	const out = new Set(relations)
	for (let grew = true; grew;) {
		const joining = Arr.filter(
			platformLaws,
			(law) =>
				Arr.some(law.relations, (r) => out.has(r)) && Arr.some(law.relations, (r) => !out.has(r))
		)
		for (const r of Arr.flatMap(joining, (law) => law.relations)) {
			out.add(r)
		}
		grew = joining.length > 0
	}
	return out
}

const footprintOf = (relations: Iterable<RelationName>): Footprint =>
	relationsFootprint(reach(relations))

/**
 * The call a grizzle writer makes, and the operations it applies at a state: a program's, read at the state, or a
 * computed write's, known.
 */
interface Call {
	readonly call: (db: RacesDb) => Effect.Effect<Answer, CallError>
	readonly ops: (s: State) => ReadonlyArray<PlatformOp>
}

/**
 * What a grizzle writer's write did: each call refused as transient (its reason), and how the last call ended: answered
 * by the call it made, or failed with a CallError of another kind.
 */
interface GrizzleRan {
	readonly transients: ReadonlyArray<TransientTag>
	readonly last:
		| ({ readonly kind: "answered"; readonly answer: Answer } & Call)
		| { readonly kind: "failed"; readonly error: string }
}

/**
 * A grizzle write run as the application runs it: read when it reads, then applied, and the whole again after each
 * transient refusal, until a call answers (untilAnswered). No count of attempts bounds it, nor stands in for what does:
 * each refusal's reason proves a concurrent transaction's work (core/errors.ts TransientReason), a deadlock another
 * backend in its cycle, a put target conflict or an unseen occupant another transaction's commit, which the next
 * attempt's snapshot reads (an unseen occupant's proof is by exhaustion, adapter/outcomes unseenOccupantRefusal). The
 * race's other transactions are finitely many, so a write that never answers is a hang, which the case's own bound
 * (CaseHung) reports.
 */
const runGrizzle = (form: GrizzleWrite, db: RacesDb): Effect.Effect<GrizzleRan> =>
	Effect.gen(function* () {
		const transients: Array<TransientTag> = []
		const made: Effect.Effect<Call, CallError> =
			form.kind === "program"
				? Effect.succeed({ call: form.apply, ops: form.ops })
				: Effect.map(form.read(db), (c): Call => ({ call: c.apply, ops: () => c.ops }))
		const ran = yield* Effect.result(
			untilAnswered(
				Effect.flatMap(made, (call) =>
					Effect.map(call.call(db), (answer) => ({ made: call, answer }))
				),
				(t) => {
					transients.push(t.reason._tag)
				}
			)
		)
		return Result.isSuccess(ran)
			? {
					transients,
					last: { kind: "answered", answer: ran.success.answer, ...ran.success.made }
				}
			: {
					transients,
					last: { kind: "failed", error: `${ran.failure._tag}: ${ran.failure.message}` }
				}
	})

/** A race's transactions on their sessions, in order: grizzle writers on g to l, direct writers on a to f. */
type Placed =
	| {
			readonly id: number
			readonly write: Write
			readonly kind: "grizzle"
			readonly session: GrizzleSession
	  }
	| {
			readonly id: number
			readonly write: Write
			readonly kind: "direct"
			readonly session: DirectSession
			readonly checked: Checked
	  }

const placedTxns = <P extends string>(race: Race<P>): ReadonlyArray<Placed> => {
	let grizzles = 0
	let directs = 0
	return Arr.map(race.txns, (txn, id): Placed =>
		txn.writer.kind === "grizzle"
			? {
					id,
					write: txn.write,
					kind: "grizzle",
					session: defined(grizzleSessions[grizzles++], "a free grizzle writer")
				}
			: {
					id,
					write: txn.write,
					kind: "direct",
					session: defined(directSessions[directs++], "a free direct writer"),
					checked: txn.writer.checked
				}
	)
}

const relationsOf = (w: Write): ReadonlyArray<RelationName> => Arr.map(w.direct, (s) => s.relation)

/**
 * The steps a placed transaction's explorer transaction takes (txnsOf), read of the race alone: a grizzle write's one
 * apply; a direct one's SQL (directSql), its hold and then one statement each, and its SET CONSTRAINTS where it checks
 * before COMMIT.
 */
const placedSteps = (p: Placed): number =>
	p.kind === "grizzle" ? 1 : 1 + p.write.direct.length + (p.checked === "before COMMIT" ? 1 : 0)

/**
 * How many moves a race's placed transactions make when every one runs to its end (schedules interleave.ts movesOf of
 * txnsOf's transactions): each one's steps (placedSteps), and a direct one's COMMIT, a move of its own, its BEGIN
 * running with its first step.
 */
const placedMovesOf = (placed: ReadonlyArray<Placed>): number =>
	Arr.reduce(placed, 0, (sum, p) => sum + placedSteps(p) + (p.kind === "direct" ? 1 : 0))

const txnsOf = (
	i: RaceInstall,
	c: Connected,
	placed: ReadonlyArray<Placed>,
	seen: Map<number, GrizzleRan>
): ReadonlyArray<Txn> =>
	Arr.map(placed, (p): Txn => {
		const footprint = footprintOf(relationsOf(p.write))
		if (p.kind === "grizzle") {
			return {
				kind: "grizzle",
				session: p.session,
				steps: [
					opStep(
						`grizzle ${p.write.label}`,
						Effect.flatMap(
							runGrizzle(p.write.grizzle, defined(c.dbs[p.session], `the Db of ${p.session}`)),
							(r) =>
								Effect.sync(() => {
									seen.set(p.id, r)
								})
						),
						footprint
					)
				],
				after: undefined
			}
		}
		return {
			kind: "direct",
			begin: beginReadCommittedAction,
			session: p.session,
			steps: [
				...Arr.map(directSql(i.names, p.write.direct), (s) =>
					interleaveStep(s.text, footprintOf(s.relations))
				),
				...(p.checked === "before COMMIT"
					? [interleaveStep("SET CONSTRAINTS ALL IMMEDIATE", footprint)]
					: [])
			],
			end: "commit",
			after: undefined
		}
	})

/** How a direct transaction ended, as the oracle reads it, or why it cannot be read. */
const directObserved = (i: RaceInstall, result: TxnResult): Observed | string => {
	switch (result._tag) {
		case "Committed":
			return { kind: "accepted" }
		case "RolledBack":
			return "a direct transaction ending with COMMIT rolled back"
		case "Failed": {
			const failure = result.failure
			if (failure._tag !== "PgError") {
				return `a direct transaction failed without a PostgreSQL error: ${failure._tag}`
			}
			const code = failure.fields.code
			if (code === "40P01") {
				return { kind: "aborted" }
			}
			const constraint = failure.fields.constraint
			if (constraint === undefined) {
				return `a direct transaction failed with ${code} on no law: ${failure.fields.message}`
			}
			/** Every law is native: a violation names its constraint under the owner PostgreSQL reports. */
			const owner = reportedOwnerOf(failure.fields)
			if (owner === undefined) {
				return `a direct transaction was refused by ${constraint}, which PostgreSQL reported on no owner`
			}
			const laws = Arr.flatMap(i.names.lawsOfConstraint(owner, constraint), (id) => {
				const law = i.laws.get(id)
				return law === undefined ? [] : [law]
			})
			if (!Arr.isReadonlyArrayNonEmpty(laws)) {
				return `a direct transaction was refused by ${constraint}, serving no law the model holds`
			}
			return { kind: "refused", laws }
		}
	}
}

/**
 * Whether each transient reason is a concurrent transaction's work (adapter/outcomes classifyServerError): a
 * transaction rollback of class 40, a deadlock's 40P01, the shared lock table out of room for the borrow statement's
 * locks (53200, other transactions' locks holding it), or grizzle's concurrent-change code a write statement or a borrow
 * statement's guard raises (PutTargetConflict, LookupMoved), or
 * a unique or exclusion object's own 23505 or 23P01 at an object the insert's statement gates in its snapshot, an
 * occupant a concurrent transaction committed after it (UnseenOccupant). Every tag is named, so a new one is a type
 * error here until it is stated.
 */
const concurrentReason: { readonly [T in TransientTag]: boolean } = {
	Deadlock: true,
	LockTableFull: true,
	LookupMoved: true,
	PutTargetConflict: true,
	UnseenOccupant: true
}

/** How a grizzle write ended, as the oracle reads it, or why its outcome breaks the specification. */
const grizzleObserved = (i: RaceInstall, r: GrizzleRan): Observed | string => {
	for (const reason of r.transients) {
		if (!concurrentReason[reason]) {
			return `a call was refused as transient by ${reason}, no concurrent transaction's work`
		}
	}
	if (r.last.kind === "failed") {
		return `the write failed: ${r.last.error}`
	}
	const answer = r.last.answer
	if (answer.kind === "outsideWorld") {
		return `the write was outside its world at ${answer.relation}, which a full role never is`
	}
	if (answer.kind !== "refused") {
		return { kind: answer.kind }
	}
	const unheld = Arr.filter(answer.laws, (id) => !i.laws.has(id))
	if (Arr.isReadonlyArrayNonEmpty(unheld)) {
		return `the write was refused by ${Arr.join(unheld, ", ")}, laws the model does not hold`
	}
	return {
		kind: "refused",
		laws: Arr.map(answer.laws, (id) => defined(i.laws.get(id), `the model's law ${id}`))
	}
}

const matches = (observed: Observed, decision: Decision): boolean => {
	switch (observed.kind) {
		case "accepted":
			return decision.kind === "accepted"
		case "unchanged":
			return decision.kind === "unchanged"
		case "refused":
			return (
				decision.kind === "refused" && Arr.some(observed.laws, (law) => decision.laws.includes(law))
			)
		case "aborted":
			return false
	}
}

const describeDecision = (d: Decision): string =>
	d.kind === "refused"
		? `refused by one of [${Arr.join(
				Arr.map(d.laws, (l) => l.name),
				", "
			)}]`
		: d.kind

const describeObserved = (o: Observed): string =>
	o.kind === "refused"
		? `refused by ${Arr.join(
				Arr.map(o.laws, (l) => l.name),
				" and "
			)}`
		: o.kind

/** A refusal's own order's end: any state, a refusal committing nothing (`explain`). */
const endsAnywhere = (): undefined => undefined

/**
 * The serial orders that explain a run: one of the transactions that committed (accepted or unchanged), respecting real
 * time, in which the model decides each as observed and which ends at the committed state (`differs`, where a state
 * differs from it), with the states it passes; and for each refusal, a serial order of the committed transactions with
 * the refusal placed where the model refuses it by a law it named, and the state there. Several orders may decide every
 * transaction as observed and end at different states, two puts of one key accepted in either order, so the search
 * judges each complete order's end and backtracks past one that differs. A refusal commits nothing, so each is
 * explained by an order of its own, which may end anywhere. Undefined order: why none exists, with each order's first
 * mismatch.
 */
const explain = (
	initial: State,
	ran: ReadonlyArray<Ran>,
	differs: (end: State) => string | undefined
):
	| {
			readonly order: ReadonlyArray<number>
			readonly states: ReadonlyArray<State>
			readonly refusals: ReadonlyMap<number, State>
	  }
	| string => {
	const misses = new Set<string>()
	/** An order of all of `placed` in which the model decides each as observed, ending at a state `ends` admits. */
	const orderOf = (
		placed: ReadonlyArray<Ran>,
		ends: (end: State) => string | undefined
	): { readonly order: ReadonlyArray<Ran>; readonly states: ReadonlyArray<State> } | undefined => {
		const search = (
			order: ReadonlyArray<Ran>,
			states: ReadonlyArray<State>
		):
			| { readonly order: ReadonlyArray<Ran>; readonly states: ReadonlyArray<State> }
			| undefined => {
			const at = defined(states[states.length - 1], "the state at the end of the order")
			if (order.length === placed.length) {
				const difference = ends(at)
				if (difference === undefined) {
					return { order, states }
				}
				misses.add(
					`[${Arr.join(
						Arr.map(order, (r) => `#${r.id}`),
						", "
					)}] ends where the committed state does not: ${difference}`
				)
				return undefined
			}
			for (const next of placed) {
				if (order.includes(next)) {
					continue
				}
				if (Arr.some(placed, (q) => q !== next && !order.includes(q) && q.end < next.start)) {
					continue
				}
				const decision = next.decide(at)
				if (!matches(next.observed, decision)) {
					misses.add(
						`#${next.id} after [${Arr.join(
							Arr.map(order, (r) => `#${r.id}`),
							", "
						)}] was ${describeObserved(next.observed)}, the model ${describeDecision(decision)}`
					)
					continue
				}
				const found = search(
					[...order, next],
					[...states, decision.kind === "accepted" ? decision.after : at]
				)
				if (found !== undefined) {
					return found
				}
			}
			return undefined
		}
		return search([], [initial])
	}
	const committed = Arr.filter(
		ran,
		(r) => r.observed.kind === "accepted" || r.observed.kind === "unchanged"
	)
	const explained = orderOf(committed, differs)
	if (explained === undefined) {
		return `no serial order explains the committed transactions:\n  ${Arr.join([...misses], "\n  ")}`
	}
	const refusals = new Map<number, State>()
	for (const r of Arr.filter(ran, (x) => x.observed.kind === "refused")) {
		const found = orderOf([...committed, r], endsAnywhere)
		if (found === undefined) {
			return `no serial order explains the refusal of #${r.id}:\n  ${Arr.join([...misses], "\n  ")}`
		}
		refusals.set(r.id, defined(found.states[found.order.indexOf(r)], `the state before #${r.id}`))
	}
	return { order: Arr.map(explained.order, (r) => r.id), states: explained.states, refusals }
}

const noteRun = (
	e: ExplainedRun,
	run: Interleaving,
	note: (f: RaceFeature<never>) => void
): void => {
	if (run.waits.length > 0) {
		note("blocked")
	}
	if (run.deadlocks.length > 0) {
		note("deadlock")
	}
	for (const r of e.ran) {
		note(`${r.writer} ${r.observed.kind}`)
		if (r.observed.kind === "refused") {
			for (const law of r.observed.laws) {
				note(`law family hit: ${law.family}`)
			}
		}
		if (Arr.some(e.ran, (q) => q !== r && q.start < r.end && r.start < q.end)) {
			note("overlapping")
		}
	}
}

/**
 * The first accepted grizzle write the committed state already reflects, applied again by two grizzle writers at once,
 * one call on each Db of the race's first two, g and h, which every race of grizzle writers opens, since each runs at
 * least two transactions: both must be unchanged and leave the state as it was.
 */
const exactRepeats = (
	i: RaceInstall,
	c: Connected,
	e: ExplainedRun,
	callOf: (id: number) => Call | undefined,
	written: ReadonlySet<RelationName>
): Effect.Effect<string | undefined, SqlError> =>
	Effect.gen(function* () {
		const committed = committedOf(e)
		const repeat = Arr.findFirst(
			e.ran,
			(r) =>
				r.writer === "grizzle" &&
				r.observed.kind === "accepted" &&
				r.decide(committed).kind === "unchanged"
		)
		if (Option.isNone(repeat)) {
			return undefined
		}
		const made = callOf(repeat.value.id)
		if (made === undefined) {
			return undefined
		}
		const again = yield* Effect.forEach(
			[defined(c.dbs.g, "the race's first grizzle writer"), defined(c.dbs.h, "its second")],
			(db) => Effect.result(made.call(db)),
			{ concurrency: "unbounded" }
		)
		for (const a of again) {
			if (Result.isFailure(a)) {
				return `the exact repeat of #${repeat.value.id} failed: ${a.failure._tag}: ${a.failure.message}`
			}
			if (a.success.kind !== "unchanged") {
				return `the exact repeat of #${repeat.value.id} was ${a.success.kind}, not unchanged`
			}
		}
		const changed = yield* committedDifference(i, i.rig.env, written, committed)
		return changed === undefined ? undefined : `exact repeats changed the state: ${changed}`
	})

/** The races whose interleavings are all explored: those of at most this many moves. */
const exhaustiveMoves = 5

/**
 * A race as its case runs it: resolved from its sketch, and, where its placed transactions make more moves than every
 * interleaving covers (placedMovesOf), the schedule it runs under (raceSchedule).
 */
interface RaceRun<P extends string> {
	readonly race: Race<P>
	readonly schedule: Option.Option<PctSchedule<string>>
}

/** A race drawn by `race`, then its schedule, where it has one (RaceRun). */
const raceRunGen =
	<P extends string>(race: Gen<Race<P>>): Gen<RaceRun<P>> =>
	(source) => {
		const resolved = source.draw(race)
		const placed = placedTxns(resolved)
		const moves = placedMovesOf(placed)
		return {
			race: resolved,
			schedule:
				moves <= exhaustiveMoves
					? Option.none()
					: Option.some(source.draw(raceSchedule(placed, moves)))
		}
	}

/** One race case on the installation: it opens the case's writers, explores the race, and notes what it reached. */
const runRace = <P extends string>(
	i: RaceInstall,
	{ race, schedule }: RaceRun<P>,
	c: Case<RaceFeature<P>>
) =>
	Effect.gen(function* () {
		const placed = placedTxns(race)
		const connected = yield* connect(i, placed)
		const initial = stateOf(race.initial)
		const written = new Set(Arr.flatMap(placed, (p) => relationsOf(p.write)))
		for (const t of race.txns) {
			c.note(`write: ${t.write.kind}`)
			if (t.writer.kind === "direct") {
				c.note(`direct checked ${t.writer.checked}`)
			}
		}
		const seen = new Map<number, GrizzleRan>()
		const txns = txnsOf(i, connected, placed, seen)
		const strategy: Strategy = Option.match(schedule, {
			onNone: () => every,
			onSome: (drawn): Strategy => ({ kind: "pct", schedule: drawn, nature: c })
		})
		c.note(strategy.kind === "every" ? "every interleaving" : "pct")
		const reached: Array<RaceFeature<P>> = []
		const callOf = (id: number): Call | undefined => {
			const r = seen.get(id)
			return r?.last.kind === "answered" ? r.last : undefined
		}
		const ranOfRun = (run: Interleaving): ReadonlyArray<Ran> | string => {
			const out: Array<Ran> = []
			for (const p of placed) {
				const result = run.results[p.session]
				const range = run.ranges[p.session]
				if (result === undefined || range === undefined) {
					return `${p.session} never ran`
				}
				if (p.kind === "direct") {
					const observed = directObserved(i, result)
					if (typeof observed === "string") {
						return `#${p.id} on ${p.session}: ${observed}`
					}
					const statements = p.write.direct
					out.push({
						id: p.id,
						writer: "direct",
						observed,
						start: range.start,
						end: range.end,
						decide: (s) => decideStatements(s, statements),
						ops: () => []
					})
					continue
				}
				const r = seen.get(p.id)
				if (r === undefined) {
					return `#${p.id} on ${p.session} recorded no outcome`
				}
				const observed = grizzleObserved(i, r)
				if (typeof observed === "string") {
					return `#${p.id} on ${p.session}: ${observed}`
				}
				for (const reason of r.transients) {
					reached.push(`retried after ${reason}`)
				}
				if (r.last.kind !== "answered") {
					return `#${p.id} on ${p.session} failed: ${r.last.error}`
				}
				const ops = r.last.ops
				out.push({
					id: p.id,
					writer: "grizzle",
					observed,
					start: range.start,
					end: range.end,
					decide: (s) => decideSet(s, ops(s)),
					ops
				})
			}
			return out
		}
		yield* exploreInterleavings(
			i.rig.env,
			{ direct: connected.direct, grizzle: connected.grizzle },
			{
				name: `a platform race of ${Arr.join(
					Arr.map(race.txns, (t) => t.write.label),
					", "
				)}`,
				txns,
				reset: Effect.andThen(
					Effect.sync(() => {
						seen.clear()
					}),
					i.rig.replace(loadSql(i.names, initial))
				),
				state: { _tag: "Unread" },
				model: (run) =>
					Effect.gen(function* () {
						const ran = ranOfRun(run)
						if (typeof ran === "string") {
							return refusedJudgment(ran)
						}
						const committed = yield* committedRows(i, i.rig.env, written)
						const explained = explain(initial, ran, (end) =>
							differenceFrom(i.names, committed, end)
						)
						if (typeof explained === "string") {
							return refusedJudgment(explained)
						}
						const e: ExplainedRun = { ran, ...explained }
						const judged = race.judge(e)
						if (judged.departure !== undefined) {
							return refusedJudgment(
								`${judged.departure}\n  serial order ${Arr.join(
									Arr.map(e.order, (x) => `#${x}`),
									", "
								)}`
							)
						}
						const repeated = yield* exactRepeats(i, connected, e, callOf, written)
						if (repeated !== undefined) {
							return refusedJudgment(repeated)
						}
						noteRun(e, run, (f) => {
							reached.push(f)
						})
						if (Arr.some(e.ran, (r) => r.writer === "grizzle" && r.observed.kind === "accepted")) {
							reached.push("exact repeats")
						}
						appendAll(reached, judged.reached)
						return allowed
					})
			},
			strategy
		)
		c.noteAll(reached)
	})

/** Races per property. */
const runsPerTest = 40

/**
 * A race property: its races drawn as sketches `S` from `sketch` (aimed at what its kept races reached, where it has
 * them), each resolved after its sketch to its race (a resolution draws what the sketch's swarms thin) and its schedule
 * (raceRunGen), on its own clone of the races' template (racesRig), and the features its population must reach.
 *
 * Its pre-conversion budget: runs 40, coverage cases 40 (test/schedules/platform/support.ts at 1061bc026).
 */
export const raceSuite = <S, const P extends string>(
	suite: {
		readonly sketch: Gen<S> | Steered<S, RaceFeature<P>>
		readonly resolve: (sketch: S) => Gen<Race<P>>
		readonly required: Situations<RaceFeature<P>>
		/** The bugs the suite must catch, each an engine mutant its races rule out. */
		readonly kills: ReadonlyArray<Kill>
	},
	explore: (
		space: Gen<readonly [S, RaceRun<P>]> | Steered<readonly [S, RaceRun<P>], RaceFeature<P>>,
		spec: ExploreStated<
			readonly [S, RaceRun<P>],
			RaceFeature<P>,
			{ rigged: TemplateNeed<SubstrateCase<Generated>> },
			unknown
		> &
			RequiredSituations<RaceFeature<P>>
	) => Property
): Property => {
	const runOf = (sketch: S): Gen<RaceRun<P>> => raceRunGen(suite.resolve(sketch))
	const sketches = suite.sketch
	return explore(
		typeof sketches === "function"
			? followed(sketches, runOf)
			: steered((steering) => followed(sketches.under(steering), runOf)),
		{
			needs: { rigged: Substrate.fresh(racesRig) },
			situations: suite.required,
			check:
				({ rigged }, c: Case<RaceFeature<P>>) =>
				([, run]) =>
					rigged.pipe(
						Effect.flatMap((taken) =>
							Effect.flatMap(racesIn(taken), (installed) =>
								Effect.provideService(runRace(installed, run, c), Substrate, taken.substrate)
							)
						),
						Effect.scoped
					),
			oracle: {
				kind: "second-implementation",
				name: "the host billing model applying a serial order that respects real time explains every run"
			},
			budget: { floor: Math.ceil(runsPerTest / 4), steered: runsPerTest },
			kept: [],
			kills: suite.kills
		}
	)
}

/** The features every platform race suite reaches. */
export const commonRequired: Arr.NonEmptyReadonlyArray<RaceFeature<never>> = [
	"overlapping",
	"grizzle accepted",
	"grizzle refused",
	"direct accepted",
	"exact repeats"
]

export const amountOf = (row: PlatformRow, field: string): bigint => {
	const v = row[field]
	if (typeof v === "bigint") {
		return v
	}
	if (typeof v === "number") {
		return BigInt(v)
	}
	throw new Error(`${field} is no amount: ${String(v)}`)
}

export const textOf = (row: PlatformRow, field: string): string => {
	const v = row[field]
	if (typeof v !== "string") {
		throw new Error(`${field} is no text: ${String(v)}`)
	}
	return v
}

export const rangeField = (row: PlatformRow, field: string): RangeV => rangeValue(row[field])
