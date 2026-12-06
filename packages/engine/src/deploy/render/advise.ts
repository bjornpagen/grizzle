/**
 * A migration's files bound for the plan advice their transactions run under (CARRY THE PLAN, design point 6): every
 * data step a transactional file drafts, a statement that reads stored rows and a law's violation check, bound against
 * the target installation (sql/bind.ts) under the one advice scope of its file's transaction, each read whole and joined
 * by a hash (`whole`), since a migration runs each step once over every row it reads, a read at the values it fixes
 * sought where an index of the installation serves it (physical/indexes/coverage.ts servingOf), since index planning plans
 * a data step no index, landing, of the created indexes that serve it alike, on one holding every column it reads
 * (coverage.ts hostOrder, StepReading `resolve`), else read whole beside its filter; the file's advice the join of its
 * steps' plans (sql/advice.ts transactionAdvice), which meta.json records beside the file's lock demand and the runner
 * sets as its transaction's first statement. A step seeks only through an index that stands where it runs, the
 * previous installation's not yet dropped or one a statement of the migration before the step creates
 * (deploy/locks/demand.ts StandingIndexes), or one a later CREATE INDEX builds, which the drafter moves before it (indexesBeforeReaders); one a later statement of
 * another kind makes, a key's ADD CONSTRAINT, it reads whole (boundSteps). So each index a step reads through stands
 * where the step runs, or the draft is an internal compiler error: advice naming an index the database does not hold
 * yet plans by none of it. No step reads
 * through an index a swap builds under a temporary (diff/plan.ts Swap, `stepReads`): its name names the previous
 * installation's index, of the previous definition, until Publish swaps the target's in, so a read whose request lands
 * on one is read whole, a read sought lands among the indexes but the swapped ones (StepReading `resolve`), and a read
 * that names one is an internal compiler error too. A statement that
 * validates a foreign key over stored rows, its validating ADD or its VALIDATE CONSTRAINT, runs PostgreSQL's one query of
 * the validation (ri_triggers.c RI_Initial_Check), which the file's advice plans too (`validationPlan`): each side read
 * whole and the referenced one hashed, an anti-join linear in the rows of both in every statistics state, where the
 * planner's own choice over a table counted empty is a nested loop that reads the referenced table again for each
 * referencing row. A no-transaction file runs each statement alone and drafts no step that reads stored rows. The runner's own
 * statements, the ledger's rows, are cost-chosen, their target the ledger's own unaliased name, which no scope mints;
 * a reviewer's value of a set-aside field and a consumer's custom migration are no statement grizzle binds.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { Advice } from "#compiler/core/advice.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { Draft, MigrationPlan, Step, Swap } from "#compiler/deploy/diff/plan.ts"
import type { StandingIndexes } from "#compiler/deploy/locks/demand.ts"
import { type DraftFile, planFiles } from "#compiler/deploy/phases/files.ts"
import { violationCheck } from "#compiler/physical/ddl/recheck.ts"
import { resolverOf } from "#compiler/physical/indexes/coverage.ts"
import type { IndexResolver } from "#compiler/physical/indexes/ref.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { noAdvice, transactionAdvice } from "#compiler/sql/advice.ts"
import {
	type AlterTableAction,
	constraintValidation,
	type NameKey,
	nameKey,
	type ObjectName,
	type PlBlock,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import { bindBlock, type BoundReads, bindStatement } from "#compiler/sql/bind.ts"
import { AdviceScope, validationAliases } from "#compiler/sql/naming.ts"
import { type PlanScan, type ReadPlan, scannedItems } from "#compiler/sql/plan.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/**
 * A draft as its file writes it: a data step bound (see the header) with the plan its advice is printed of, a statement
 * that reads stored rows (`step`) or a law's violation check as the DO block it runs (`violation`); every other draft
 * as the diff drafts it.
 */
export type BoundDraft =
	| Exclude<Draft, { readonly kind: "violation" }>
	| {
			readonly kind: "step"
			readonly statement: SqlStatement
			readonly plan: ReadPlan<AccessIndexRequest>
	  }
	| {
			readonly kind: "violation"
			readonly law: LawId
			readonly block: PlBlock
			readonly plan: ReadPlan<AccessIndexRequest>
	  }

/**
 * A drafted file and what it writes: `file` as the diff drafts it, which the lock model counts and the decision record
 * names; its drafts as it writes them (BoundDraft); and the advice its transaction runs under, none for a file of no
 * data step and for a no-transaction file.
 */
export interface AdvisedFile {
	readonly file: DraftFile
	readonly drafts: ReadonlyArray<BoundDraft>
	readonly advice: Advice
}

/**
 * What a migration's data steps read: the target installation; the indexes its swaps build under a temporary
 * (diff/plan.ts Swap), by the names they swap into, each of which names the previous installation's index, of the
 * previous definition, until Publish swaps the new one in, so a step that ran a read through it would read the old
 * definition under the target's name; and the index each read a step seeks through resolves to, among the
 * installation's indexes but the swapped ones, every resolution of a step's read this one. A step's read is sought where
 * its request's own landing is an index that stands where the step runs and no swapped one (`stepReads`), its binding
 * asking before it knows the columns the read reads, with which it may land on another index serving it alike
 * (physical/indexes/coverage.ts hostOrder, resolverOf), of the same standing: a created one it lands on so, which stands
 * wherever the request's own landing does, since a created index of the installation but a swapped one stood before
 * the migration or a CREATE INDEX of it builds, which the drafter orders before the step (indexesBeforeReaders); among
 * keys it keeps the request's own landing, since a key need not stand wherever another does: one the migration adds by
 * a plain ADD CONSTRAINT, of no CREATE INDEX the drafter could order before the step, stands only once that runs, a key
 * a conversion took away added again in structure.constraints, after Structure's data steps, and a range key in
 * publish.attach, after Validate's (deploy/diff/diff.ts ownConstraint), and a read that landed on one before it stands
 * would name an index the database does not hold yet, which `advisedFiles` refuses as an internal compiler error. So a
 * read keeps its own landing even where another key that holds every column it reads stands, a B-tree key's index
 * built by a CREATE INDEX before the step, at a heap fetch for each row it reads: landing among the indexes that stand
 * at the step's place in the plan would spare it (test/unit/deploy/step-keys.test.ts).
 */
export interface StepReading {
	readonly installation: Installation
	readonly swapped: ReadonlySet<NameKey>
	readonly resolve: IndexResolver
}

/** The reading of a migration's data steps over `installation`, its plan's swaps `swaps`. */
export const stepReading = (
	installation: Installation,
	swaps: ReadonlyArray<Swap>
): StepReading => {
	const swapped = new Set(swaps.map((s) => nameKey({ schema: s.schema, name: s.of })))
	const read = installation.indexSet.indexes.filter((i) => !swapped.has(nameKey(i.ref.name)))
	const created = new Set(
		read.filter((i) => i.standing.kind === "created").map((i) => nameKey(i.ref.name))
	)
	const landing = resolverOf(
		{ indexes: read, relations: installation.indexSet.relations },
		(relation) => installation.checked.installedAs(relation)
	)
	return {
		installation,
		swapped,
		resolve: (request, needs) => {
			const covering = landing(request, needs)
			return created.has(nameKey(covering.name)) ? covering : landing(request, undefined)
		}
	}
}

/**
 * The reads of a data step bound over `reading` (see the header): sought where an index of the target serves them
 * whose name holds the target's definition throughout the migration, every one but a swapped one, and which `readable`
 * holds where the step runs; read whole beside their filters otherwise, as a step reads every row it reads.
 */
const stepReads = (
	{ installation, swapped }: StepReading,
	readable: (index: ObjectName) => boolean
): BoundReads => ({
	kind: "whole",
	serves: (request) => {
		const index = installation.serving(request)
		return index !== undefined && !swapped.has(nameKey(index.name)) && readable(index.name)
	}
})

/** Every index read a plan's reads make, each its request and the columns it reads, in its order. */
const requestsOf = (
	plan: ReadPlan<AccessIndexRequest>
): ReadonlyArray<Extract<PlanScan<AccessIndexRequest>, { readonly kind: "index" }>> =>
	plan.levels.flatMap((level) =>
		scannedItems(level).flatMap((item) => (item.scan.kind === "index" ? [item.scan] : []))
	)

/** A draft bound once (boundSteps): as its file writes it, and the plans its binding handed on, in their order. */
interface BoundStep {
	readonly bound: BoundDraft
	readonly plans: ReadonlyArray<ReadPlan<AccessIndexRequest>>
}

/** Each draft of a plan bound once (boundSteps), by the draft. */
export type BoundSteps = ReadonlyMap<Draft, BoundStep>

/**
 * Each draft of `plan` bound once as `reading` reads it (see the header), under the one advice scope of its file, the
 * file's drafts in their order (deploy/phases/files.ts planFiles): what both the drafter's rule for the indexes
 * (indexesBeforeReaders) and the files' advice (advisedFiles) read, where each bound every data step again, the rule
 * under a scope of the step's own. A move of the rule takes an index's build alone, never a data step, and no draft but
 * a data step mints from its file's scope, so each data step stands in the file of the same slots, after the same data
 * steps, in the plan the rule returns.
 *
 * A step reads through an index only where the index will stand when it runs: one `standing` holds as the drafts before
 * the step have run, the previous installation's not yet dropped and every one a statement before it creates, or one a
 * CREATE INDEX after it builds, which the rule moves before it. An index nothing creates before the step but a later
 * statement of another kind, a key's ADD CONSTRAINT whose columns the steps between them set, the step reads whole, as a
 * migration reads every row it reads (see the header).
 */
export const boundSteps = (
	plan: MigrationPlan,
	reading: StepReading,
	standing: StandingIndexes
): BoundSteps => {
	const files = planFiles(plan)
	/** Each index a CREATE INDEX of the plan builds, by schema and name, with how many of its builds are yet to run. */
	const pending = new Map<NameKey, number>()
	for (const file of files) {
		for (const draft of file.drafts) {
			const index = createdIndex(draft)
			if (index !== undefined) {
				pending.set(nameKey(index), (pending.get(nameKey(index)) ?? 0) + 1)
			}
		}
	}
	const readable = (index: ObjectName): boolean =>
		standing.stands(index) || (pending.get(nameKey(index)) ?? 0) > 0
	const out = new Map<Draft, BoundStep>()
	for (const file of files) {
		const scope = new AdviceScope()
		for (const draft of file.drafts) {
			const plans: Array<ReadPlan<AccessIndexRequest>> = []
			const bound = boundDraft(draft, scope, reading, readable, (p) => plans.push(p))
			out.set(draft, { bound, plans })
			standing.ran(draft)
			const index = createdIndex(draft)
			if (index !== undefined) {
				pending.set(nameKey(index), defined(pending.get(nameKey(index)), "a build counted") - 1)
			}
		}
	}
	return out
}

/**
 * The indexes a draft's data step reads through, as its reading resolves its reads bound whole, each with the columns
 * it reads (StepReading `resolve`, see the header), as `bound` bound it: none for a draft of no data step.
 */
const readThrough = (
	draft: Draft,
	reading: StepReading,
	bound: BoundSteps
): ReadonlyArray<ObjectName> =>
	(bound.get(draft)?.plans ?? [])
		.flatMap(requestsOf)
		.map((r) => reading.resolve(r.index, r.needs).name)

/** The index `draft` creates, by schema and name: its CREATE INDEX's, of a table of its schema; none for any other. */
const createdIndex = (draft: Draft): ObjectName | undefined =>
	draft.kind === "statement" && draft.statement.kind === "createIndex"
		? { schema: draft.statement.table.schema, name: draft.statement.name }
		: undefined

/** Whether `draft` is the DROP INDEX IF EXISTS of `index`, a concurrent build's, which makes its rerun safe. */
const dropsIndexIfExists = (draft: Draft, index: ObjectName): boolean =>
	draft.kind === "statement" &&
	draft.statement.kind === "dropIndex" &&
	draft.statement.ifExists &&
	draft.statement.name.name === index.name &&
	draft.statement.name.schema === index.schema

/**
 * The drafter's rule for a data step's indexes: each index a data step reads through is created before the step, its
 * build moved from its later slot to just before the first step that reads through it, a plain CREATE INDEX there,
 * where a transaction holds it (a concurrent build runs in no transaction block), and a concurrent build's DROP INDEX
 * IF EXISTS before it, which makes a rerun of its no-transaction file safe, gone with it, since a transaction's build
 * rolls back whole (deploy/diff/diff.ts buildConcurrently); every other index stays where the diff drafted it, after
 * the data steps, which then write no entry of it as they run, the cheaper order for a bulk write. So no step's advice
 * names an index that does not stand where it runs (advisedFiles).
 *
 * One walk of the steps in their order, each step's moves read off the builds that stand after it (`builds`, each
 * index's in order, by schema and name): a step is written where the walk meets it unless a move took it earlier, so a
 * read through an index finds its build in one lookup, where each read searched the steps after its reader.
 */
export const indexesBeforeReaders = (
	plan: MigrationPlan,
	installation: Installation,
	bound: BoundSteps
): MigrationPlan => {
	const { steps } = plan
	const reading = stepReading(installation, plan.swaps)
	/** Each index's builds, by schema then name, at their places in the plan, in order. */
	const builds = new Map<string, Map<string, Array<number>>>()
	steps.forEach((step, at) => {
		const index = createdIndex(step.draft)
		if (index !== undefined) {
			const bySchema = builds.getOrInsertComputed(index.schema, () => new Map())
			bySchema.getOrInsertComputed(index.name, () => []).push(at)
		}
	})
	/** The places of the steps a move took earlier, or removed with it. */
	const moved = new Set<number>()
	/** The first build of `index` after the place `at` that no move took. */
	const buildAfter = (index: ObjectName, at: number): number | undefined =>
		builds
			.get(index.schema)
			?.get(index.name)
			?.find((place) => place > at && !moved.has(place))
	/** The step before `place` as the steps stand once the moves so far are made, none of them a moved step's. */
	const standingBefore = (place: number): number => {
		let before = place - 1
		while (moved.has(before)) {
			before--
		}
		return before
	}
	const out: Array<Step> = []
	steps.forEach((reader, at) => {
		if (moved.has(at)) {
			return
		}
		for (const index of readThrough(reader.draft, reading, bound)) {
			const later = buildAfter(index, at)
			if (later === undefined) {
				continue
			}
			const before = standingBefore(later)
			if (
				before > at &&
				dropsIndexIfExists(defined(steps[before], "a step of the plan").draft, index)
			) {
				moved.add(before)
			}
			moved.add(later)
			const draft = defined(steps[later], "the step that creates the index").draft
			out.push({
				slot: reader.slot,
				draft:
					draft.kind === "statement" && draft.statement.kind === "createIndex"
						? { kind: "statement", statement: { ...draft.statement, concurrently: false } }
						: draft
			})
		}
		out.push(reader)
	})
	return { ...plan, steps: out }
}

/**
 * The files of a migration, in their order, bound (see the header) over `reading`, each step's indexes held to
 * `standing`, which learns every draft as it runs, and none a swapped name, which holds the previous definition while
 * the steps run.
 */
export const advisedFiles = (
	files: ReadonlyArray<DraftFile>,
	reading: StepReading,
	standing: StandingIndexes,
	bound: BoundSteps
): ReadonlyArray<AdvisedFile> => {
	return files.map((file) => {
		const scope = new AdviceScope()
		const plans: Array<ReadPlan<AccessIndexRequest>> = []
		/** A step's plan, every index it reads through standing where the step runs. */
		const planned = (plan: ReadPlan<AccessIndexRequest>): void => {
			for (const read of requestsOf(plan)) {
				const request = read.index
				const index = reading.resolve(request, read.needs).name
				if (reading.swapped.has(nameKey(index))) {
					defect(
						`a data step of ${file.name} reads ${request.relation} through ${index.schema}.${index.name}, which holds the previous installation's definition until Publish swaps the target's in: a data step reads no swapped index`
					)
				}
				if (!standing.stands(index)) {
					defect(
						`a data step of ${file.name} reads ${request.relation} through ${index.schema}.${index.name}, which stands only once a later statement of the migration creates it: the drafter orders an index before the first data step that reads through it`
					)
				}
			}
			if (!file.transaction && plan.levels.length > 0) {
				defect(`the no-transaction file ${file.name} drafts a step that reads stored rows`)
			}
			if (plan !== validationPlan || !plans.includes(plan)) {
				plans.push(plan)
			}
		}
		const drafts = file.drafts.map((draft): BoundDraft => {
			const step = bound.get(draft)
			/** A draft `bound` lacks is a build the rule rewrote (indexesBeforeReaders), which reads no stored row, so it
			 * seeks no index. */
			const written =
				step === undefined ? boundDraft(draft, scope, reading, () => false, planned) : step.bound
			for (const plan of step?.plans ?? []) {
				planned(plan)
			}
			standing.ran(draft)
			return written
		})
		return {
			file,
			drafts,
			advice: file.transaction ? transactionAdvice(plans, reading.resolve) : noAdvice
		}
	})
}

/**
 * Whether a drafted statement is a data step, one that reads or writes stored rows (sql/bind.ts binds its reads): a
 * query, a DML statement or a stored table's fill. Every other is DDL, an installed routine among them, bound once
 * already where its installation was compiled (physical/install/compile.ts), or a lock or a role's statement.
 */
const readsRows = (statement: SqlStatement): boolean => {
	switch (statement.kind) {
		case "select":
		case "insert":
		case "update":
		case "delete":
		case "merge":
		case "fillStored":
			return true
		case "adoptRole":
		case "alterDefaultPrivileges":
		case "alterDomain":
		case "alterRole":
		case "alterRowType":
		case "alterTable":
		case "begin":
		case "comment":
		case "commit":
		case "createConstant":
		case "createConstraintTrigger":
		case "createJudgeLog":
		case "createDeclaredFunction":
		case "createDomain":
		case "createExtension":
		case "createFunction":
		case "createImmutableGuardTrigger":
		case "createIndex":
		case "createLiveSecret":
		case "createPolicy":
		case "createPublication":
		case "createRole":
		case "createRowType":
		case "createSchema":
		case "createStoredTable":
		case "createTable":
		case "createTransitionTrigger":
		case "createView":
		case "drop":
		case "dropFunction":
		case "dropIndex":
		case "dropPolicy":
		case "dropPublication":
		case "dropTrigger":
		case "endHolders":
		case "grant":
		case "grantColumns":
		case "grantRole":
		case "guardBracket":
		case "handOverFunction":
		case "lockTable":
		case "packConstant":
		case "rename":
		case "renameColumn":
		case "renameConstraint":
		case "replaceConstant":
		case "revoke":
		case "revokeRole":
		case "rollback":
		case "setConstraintsImmediate":
		case "stubConstant":
			return false
	}
}

/**
 * The plan of the query PostgreSQL validates a foreign key by (ri_triggers.c RI_Initial_Check: `SELECT fk.… FROM ONLY
 * <referencing> fk LEFT OUTER JOIN ONLY <referenced> pk ON (pk.… = fk.…) WHERE pk.… IS NULL AND (fk.… IS NOT NULL …)`,
 * an anti-join): the referencing side driving, read whole, and the referenced side read whole and hashed, so the
 * validation reads each row of each once, whatever the tables' statistics. One plan for every validation, its targets
 * the query's own aliases (sql/naming.ts validationAliases), which name no other query's relations.
 */
const validationPlan: ReadPlan<AccessIndexRequest> = {
	levels: [
		{
			kind: "joins",
			name: { kind: "top" },
			problem: {
				kind: "tree",
				tree: {
					first: {
						kind: "item",
						item: { alias: validationAliases.referencing, scan: { kind: "seq" } }
					},
					joined: [
						{
							member: {
								kind: "item",
								item: { alias: validationAliases.referenced, scan: { kind: "seq" } }
							},
							join: "hash"
						}
					]
				},
				range: [validationAliases.referencing, validationAliases.referenced]
			},
			appended: []
		}
	],
	instances: []
}

/** Whether an ALTER TABLE's `actions` validate a foreign key over the rows its tables hold by PostgreSQL's anti-join
 * (sql/ast.ts ConstraintValidation `antiJoin`): a validating ADD of one, or its VALIDATE CONSTRAINT. */
const validatesByAntiJoin = (actions: ReadonlyArray<AlterTableAction>): boolean =>
	actions.some((a) =>
		a.kind === "addConstraint"
			? !a.notValid && constraintValidation(a.constraint) === "antiJoin"
			: a.kind === "validateConstraint" && a.validation === "antiJoin"
	)

/** The actions of a draft's ALTER TABLE, a statement's or an alteration's; none of any other draft. */
const alterationActions = (draft: Draft): ReadonlyArray<AlterTableAction> =>
	draft.kind === "alteration"
		? draft.actions
		: draft.kind === "statement" && draft.statement.kind === "alterTable"
			? draft.statement.actions
			: []

/** `draft` as its file writes it, bound under `scope` over `reading`, each plan handed to `planned`. */
const boundDraft = (
	draft: Draft,
	scope: AdviceScope,
	reading: StepReading,
	readable: (index: ObjectName) => boolean,
	planned: (plan: ReadPlan<AccessIndexRequest>) => void
): BoundDraft => {
	if (validatesByAntiJoin(alterationActions(draft))) {
		planned(validationPlan)
	}
	switch (draft.kind) {
		case "statement": {
			if (!readsRows(draft.statement)) {
				return draft
			}
			const bound = bindStatement(
				draft.statement,
				scope,
				reading.installation.catalog,
				stepReads(reading, readable)
			)
			planned(bound.plan)
			return { kind: "step", statement: bound.statement, plan: bound.plan }
		}
		case "violation": {
			const bound = bindBlock(
				violationCheck(draft.law, draft.query),
				scope,
				reading.installation.catalog,
				stepReads(reading, readable)
			)
			planned(bound.plan)
			return { kind: "violation", law: draft.law, block: bound.block, plan: bound.plan }
		}
		case "alteration":
		case "fill":
		case "zones":
		case "loss":
		case "confirm":
			return draft
	}
}
