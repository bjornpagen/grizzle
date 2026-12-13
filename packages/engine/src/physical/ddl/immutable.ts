import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { type Identity, identifierOf, identity } from "#compiler/core/identity.ts"
import type { RelationInfo } from "#compiler/ir/law.ts"
import type { DeployPhase, PhysicalKind, PhysicalReason } from "#compiler/ir/products.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { acts, definerTrigger, triggerRefusal, yieldAfter, yieldsIn } from "#compiler/physical/ddl/definer.ts"
import { enforcement, type Node, type ObjectSpec } from "#compiler/physical/obligations/graph.ts"
import type {
	CreateImmutableGuardTrigger,
	EmittedText,
	Expr,
	GuardBracket,
	GuardFiring,
	GuardScope,
	ObjectName,
	PlFunction,
	PlStatement,
	Revoke,
	SwapCaptures
} from "#compiler/sql/ast.ts"
import { transitionEvents } from "#compiler/sql/ast.ts"
import { calledAlone, eq, imageDiffers, lit, objectName, types } from "#compiler/sql/build.ts"
import { costChosen, emitText } from "#compiler/sql/emit.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"

/**
 * What a guard bracket lifts (guardBracket), one of two: a data step's, a custom migration's and a draft's Structure's,
 * the closed relations' row guards alone, never a TRUNCATE guard, so a data step removes a row by a DELETE, which the
 * judge captures and the re-check reads, never by a TRUNCATE; or a test's reset, which empties its tables by TRUNCATE to
 * give each a new file, every guard of them.
 */
export type GuardLift = "dataStep" | "reset"

/** The guards each lift lifts, by what they fire on (sql/ast.ts CreateImmutableGuardTrigger). */
const liftedBy: { readonly [L in GuardLift]: NonEmptyReadonlyArray<GuardFiring> } = {
	dataStep: ["rows"],
	reset: ["rows", "truncate"]
}

/** The identity of every guarded table's guard trigger firing on `on`, the one name of its kind every such table's takes. */
const guardIdentity = (on: GuardFiring): Identity<"immutableTrigger" | "truncateTrigger"> =>
	on === "rows" ? identity.immutableTrigger() : identity.truncateTrigger()

/** The name of a guard trigger by what it fires on (guardIdentity). */
const guardTriggerName = (on: GuardFiring): string => identifierOf(guardIdentity(on))

/** The name of every immutable relation's table's guard trigger of its rows. */
export const immutableTriggerName: string = guardTriggerName("rows")

/** The name of the guard trigger of a TRUNCATE every table a law or an upkeep reads carries (addTruncateGuards). */
export const truncateTriggerName: string = guardTriggerName("truncate")

/**
 * The bracket that lifts the guards `lift` names (GuardLift) in `scope` around an action in its one transaction, the one removal
 * path of a closed relation's rows: `unguard` before the action, which finds every guard trigger in scope by the
 * guards' own names, records it in the transaction and drops it, and `reguard` after it, which creates each
 * again as the closed rule created it (sql/ast.ts GuardBracket, sql/catalog.ts guardBracketBlock), so no committed
 * state, nor any other transaction, sees a table without its guard, and an action that fails rolls the dropping back
 * with it. It is SQL over the catalog alone, its scope the tables or schemas it names: a draft's data steps bracket the
 * tables the previous installation guards the rows of that the target keeps (deploy/diff/diff.ts unguard), a custom
 * migration's the installation's schemas (dataStepBracket), each lifting the row guards alone (`dataStep`), and a
 * test's reset the tables it empties, its TRUNCATE guards too (`reset`).
 *
 * Dropped, never disabled: PostgreSQL counts a disabled trigger among a table's BEFORE ROW UPDATE triggers (trigger.c
 * SetTriggerFlags reads no tgenabled), and an UPDATE of a table that holds one computes every stored generated column of
 * every row it writes, whatever it assigns (nodeModifyTable.c ExecInitGenerated, so the anchor a backfill assigns,
 * sql/generation.ts, saves nothing), and copies the table's key columns' bitmap into its query's memory once a row
 * (trigger.c ExecBRUpdateTriggers, execMain.c ExecUpdateLockMode), so a backfill's UPDATE holds memory that grows with
 * its rows (test/pg/migrate/generated-fill-memory). Measured on 19.0, an UPDATE of a table of 49 stored generated
 * columns at 1,000, 2,000, 4,000 and 8,000 rows: ExecutorState 262144, 262144, 262144 and 524288 bytes with a BEFORE ROW
 * UPDATE trigger enabled or disabled, 131072 at every size with none.
 *
 * DROP TRIGGER takes ACCESS EXCLUSIVE on its table, where ALTER TABLE ... DISABLE TRIGGER took SHARE ROW EXCLUSIVE, so a
 * bracket holds every guarded table of its scope locked against reads too until its transaction commits. A served Db
 * is fenced from the installation while a migration runs (its prologue's snapshot guard), so only a direct SQL reader
 * waits, for the migration's one transaction.
 */
export const guardBracket = (
	scope: GuardScope,
	lift: GuardLift
): { readonly unguard: GuardBracket; readonly reguard: GuardBracket } => {
	const guards = mapNonEmpty(liftedBy[lift], (on) => ({ name: guardTriggerName(on), on }))
	return {
		unguard: { kind: "guardBracket", side: "unguard", scope, guards },
		reguard: { kind: "guardBracket", side: "reguard", scope, guards }
	}
}

/**
 * The capture swap of `scope` (sql/ast.ts SwapCaptures): every rule capture there that names a twin, each event's
 * trigger by its name, traded for its twin, and back again where it runs a second time. A data step's bracket runs it
 * before its statements and after them, so while they run the transaction holds every holder of a stored relation's
 * unit ACCESS EXCLUSIVE, which no other transaction writes beside it, and their captures log no lock id: the judge's
 * borrow of those units (physical/ddl/rules.ts judgeBorrows) takes none, however many unit keys the step writes, so a
 * data step holds a bounded number of the server's lock table's entries, and its upkeep stays incremental.
 */
export const captureSwap = (scope: GuardScope): SwapCaptures => ({
	kind: "swapCaptures",
	scope,
	captures: mapNonEmpty(transitionEvents, (event) => ({
		name: identifierOf(identity.captureTrigger(event)),
		event
	}))
})

/** The bracket of `scope` lifting the guards `lift` names (guardBracket) as the texts a session sends: `before` the
 * action, `after` it. */
export const guardBracketTexts = (
	scope: GuardScope,
	lift: GuardLift
): { readonly before: EmittedText; readonly after: EmittedText } => {
	const { unguard, reguard } = guardBracket(scope, lift)
	return {
		before: emitText(unguard, emptyNameMap, costChosen).text,
		after: emitText(reguard, emptyNameMap, costChosen).text
	}
}

/**
 * A data step's bracket as the runner sends it around each run of statements a person wrote (adapter/migrate/apply.ts
 * fileSteps: a custom migration's file, and a reviewer's statements a draft brackets nowhere), over the installation's
 * schemas `schemas`: `before` its statements, every guard of the schemas lifted (guardBracket) and every capture
 * swapped for its twin (captureSwap), so a statement that writes a table the rule judge holds is captured into the
 * judge's settings and judged at its COMMIT; `checks` after them, the re-check of each level `rechecks` names
 * (physical/ddl/recheck.ts), each after SET CONSTRAINTS ALL IMMEDIATE, so the judge keeps every stored table the step's
 * writes reach before the re-check reads them and a rule the step breaks is refused in the step's own transaction,
 * naming its law; then `after`, each capture and guard created again, the bracket's own as `before` is. No schema,
 * before the installation's first migration, holds no guard to lift, and an installation with no rule or stored
 * relation over a closed relation no re-check.
 */
/**
 * SET CONSTRAINTS ALL IMMEDIATE, sent alone between statements: a checkpoint, at which every deferred check of the
 * transaction runs, the rule judge's over every row written so far among them, which keeps every stored relation over
 * them (physical/ddl/rules.ts judgeRun). A data step's bracket sends one before its re-checks, and the runner one after
 * each statement at a draft's data-step slot (adapter/migrate/apply.ts fileSteps).
 */
export const checkpoint: EmittedText = emitText(
	{ kind: "setConstraintsImmediate", constraints: "all" },
	emptyNameMap,
	costChosen
).text

export const dataStepBracket = (
	schemas: ReadonlyArray<string>,
	rechecks: ReadonlyArray<ObjectName>
): {
	readonly before: ReadonlyArray<EmittedText>
	readonly checks: ReadonlyArray<EmittedText>
	readonly after: ReadonlyArray<EmittedText>
} => {
	const lifted = isNonEmpty(schemas)
		? [guardBracketTexts({ kind: "schemas", schemas }, "dataStep")]
		: []
	const swapped = isNonEmpty(schemas)
		? [emitText(captureSwap({ kind: "schemas", schemas }), emptyNameMap, costChosen).text]
		: []
	return {
		before: [...lifted.map((b) => b.before), ...swapped],
		checks: isNonEmpty(rechecks)
			? [
					checkpoint,
					...rechecks.map(
						(recheck) => emitText(calledAlone(recheck), emptyNameMap, costChosen).text
					)
				]
			: [],
		after: [...swapped, ...lifted.map((b) => b.after)]
	}
}

/** The fields of `relation` its guard holds fixed: every field but a generated one, since a closed row never changes. */
const fixedFields = (relation: RelationInfo): ReadonlyArray<string> =>
	relation.fields.flatMap((f) => (f.writing.kind === "generated" ? [] : [f.column]))

/** `<record>."c"`, the field `c` of the trigger's row `record`. */
const fieldOf = (record: "OLD" | "NEW", c: string): Expr => ({
	kind: "field",
	record: { kind: "plSpecial", name: record },
	field: c
})

/**
 * The immutability guard of every immutable relation's table, a closed relation's: its facts are inserted, never changed
 * in place or deleted (schema/api.ts mutable), and the guard holds it against every UPDATE and every DELETE, whoever
 * runs it, and its TRUNCATE guard, every table's (addTruncateGuards), against every TRUNCATE.
 *
 * No role holds UPDATE or DELETE on an immutable relation (physical/ddl/roles.ts addWorlds), so a role's write is refused
 * by privilege, 42501. The table's owner, the migration identity, holds every privilege on it, and a direct writer that
 * runs as the owner is refused by no privilege. The guard refuses them too: one function per immutable relation,
 *
 *   CREATE OR REPLACE FUNCTION <schema>.<guard of R>() RETURNS trigger ... SECURITY DEFINER AS $$
 *   BEGIN
 *     IF TG_OP = 'DELETE' THEN
 *       RAISE EXCEPTION 'a DELETE of an immutable relation removes its row'
 *         USING ERRCODE = 'insufficient_privilege', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME,
 *         HINT = 'declare mutable(R) among the schema''s rules: a closed relation''s facts are never removed';
 *     END IF;
 *     IF pg_catalog.record_image_ne(ROW(OLD."f1", …), ROW(NEW."f1", …)) THEN
 *       RAISE EXCEPTION 'an UPDATE of an immutable relation changes its row'
 *         USING ERRCODE = 'insufficient_privilege', SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME,
 *         HINT = 'declare mutable(R) among the schema''s rules, or insert a fact that supersedes it';
 *     END IF;
 *     RETURN NEW;
 *   END $$;
 *
 * the UPDATE's test over its fixed fields, every field but its generated ones, which PostgreSQL computes from the row's
 * other fields, and none where it has no fixed field; and the
 * table's trigger (sql/ast.ts CreateImmutableGuardTrigger `rows`), `BEFORE UPDATE OR DELETE ... FOR EACH ROW`, so a
 * DELETE of a row, and an UPDATE that would change a fixed field of one, is refused before it writes anything, with the error a
 * role's write meets (core/sqlstate.ts insufficientPrivilege), and every other UPDATE, a statement that changes no fixed field, runs as before. So a closed relation loses no row but by
 * a migration's data step, which runs with the guard dropped and is judged at its COMMIT (guardBracket): a unit-local
 * rule's judge and a stored relation's upkeep read its relations under this premise (analysis/theory/unit.ts wholeRule,
 * analysis/theory/upkeep.ts): an UPDATE of a fixed field gives a row and loses none, and no served write, nor any
 * other writer of its rows, loses one. So a row a served write adds to it is a row of a new key, and a probe whose
 * occurrence of it a sibling pins at a key reads none of it (analysis/theory/query.ts Cover `fresh`), and no judge or
 * upkeep reads the rows a write removes of it.
 *
 * The comparison is the binary one, `*<>`'s, which the backfill decides a row's change by too
 * (deploy/diff/backfill.ts staged): it reads each value by its bytes, so it is defined over every type a field holds,
 * one with no equality operator among them.
 *
 * The function names the fields by name, never by number, so no catalog dependency ties it to a column: a migration
 * converts, renames and drops the table's columns under it, and replaces its body, in Validate, as it does a law
 * function's (deploy/diff/diff.ts); Structure's data steps on a table it guards run with its trigger dropped, created
 * again in the same transaction (guardBracket, diff.ts unguard), so a migration writes the rows its fields' changes call
 * for and no committed state holds a table without its guard.
 *
 * Each guard is created in Validate after its table, as a rule's capture is; a mutable relation, whose puts update it in
 * place and whose deletes remove its rows, takes none.
 */
export const addImmutableGuards = (b: InstallBuilder): void => {
	b.name(guardIdentity("rows"))
	for (const relation of b.checked.relations.values()) {
		if (relation.mutable) {
			continue
		}
		const fixed = fixedFields(relation)
		/** The refusal of a write of the table, its message `message` and its hint `hint`. */
		const refusal = (message: string, hint: string): PlStatement =>
			triggerRefusal({
				errcode: "insufficient_privilege",
				constraint: { kind: "none" },
				message,
				hint
			})
		const named = identity.immutableGuard(relation.name)
		const fn = objectName(b.schema, b.name(named))
		const yields = yieldsIn(b)
		const ddl: readonly [PlFunction, Revoke] = definerTrigger(
			fn,
			[],
			[
				{
					kind: "if",
					branches: [
						{
							condition: eq({ kind: "plSpecial", name: "TG_OP" }, lit.text("DELETE", types.text)),
							body: [
								refusal(
									"a DELETE of an immutable relation removes its row",
									`declare mutable(${relation.name}) among the schema's rules: a closed relation's facts are never removed`
								)
							]
						}
					],
					else: []
				},
				...(isNonEmpty(fixed)
					? [
							{
								kind: "if",
								branches: [
									{
										condition: imageDiffers(
											mapNonEmpty(fixed, (c) => [fieldOf("OLD", c), fieldOf("NEW", c)] as const)
										),
										body: [
											refusal(
												"an UPDATE of an immutable relation changes its row",
												`declare mutable(${relation.name}) among the schema's rules, or insert a fact that supersedes it`
											)
										]
									}
								],
								else: []
							} as const satisfies PlStatement
						]
					: [])
			],
			yields
		)
		const reasons = [enforcement(`the immutability of relation ${relation.name}`)]
		const table = b.table(relation.name)
		const fnNode = b.add(
			{
				kind: "immutableGuard",
				ident: b.qualified("function", named),
				ddl,
				reasons,
				phase: "validate"
			},
			[table, ...yieldAfter(yields)]
		)
		b.add({ ...guardTrigger("rows", table, fn, reasons), phase: "validate" }, [fnNode, table])
	}
}

/** The guard trigger firing on `on` (guardIdentity) on the table `table`, a node of the graph's, running `fn`, as an
 * object of the graph short of its phase, which its caller states. */
const guardTrigger = (
	on: GuardFiring,
	table: Node<DeployPhase>,
	fn: ObjectName,
	reasons: ReadonlyArray<PhysicalReason>
): Omit<ObjectSpec<DeployPhase>, "phase"> => {
	const ident = table.ident
	if (ident.kind !== "table") {
		return defect(`physical: a guard on ${table.text}, which is no table`)
	}
	const trigger: CreateImmutableGuardTrigger = {
		kind: "createImmutableGuardTrigger",
		name: guardTriggerName(on),
		table: objectName(identifierOf(ident.schema), identifierOf(ident.name)),
		function: fn,
		on
	}
	return {
		kind: "immutableTrigger",
		ident: { kind: "trigger", schema: ident.schema, relation: ident.name, name: guardIdentity(on) },
		ddl: [trigger],
		reasons
	}
}

/**
 * The kinds of table a law, a capture, a row probe, the rule judge or an upkeep reads (addTruncateGuards): a relation's,
 * a stored relation's, a sealed unit's founding table (physical/ddl/seal.ts), a head (physical/ddl/stamps.ts), and the
 * judge's marker (physical/ddl/rules.ts). The ledger's tables, the sessions' and each secret are none: grizzle's own
 * commands write them, no law reads them, and a secret emptied leaves the judge no prefix, so every judged write fails.
 */
const judgedTables: ReadonlySet<PhysicalKind> = new Set<PhysicalKind>([
	"table",
	"storedTable",
	"founding",
	"head",
	"judgeMarker"
])

/**
 * The TRUNCATE guard of every table a law, a capture, a row probe, the rule judge or an upkeep reads (`judgedTables`):
 * one function a schema,
 *
 *   CREATE OR REPLACE FUNCTION <schema>.__truncate_guard() RETURNS trigger ... SECURITY DEFINER AS $$
 *   BEGIN
 *     RAISE EXCEPTION 'a TRUNCATE of a table removes its rows past every law and stored relation over them'
 *       USING ERRCODE = 'insufficient_privilege', CONSTRAINT = '__truncate', SCHEMA = TG_TABLE_SCHEMA,
 *       TABLE = TG_TABLE_NAME,
 *       HINT = 'delete its rows: a DELETE is judged';
 *     RETURN NEW;
 *   END $$;
 *
 * and each table's trigger `BEFORE TRUNCATE ... FOR EACH STATEMENT` (sql/ast.ts CreateImmutableGuardTrigger
 * `truncate`), so a TRUNCATE is refused before it empties anything, whoever runs it, with the error a role's TRUNCATE
 * meets, since no role holds the privilege (physical/ddl/roles.ts), naming its trigger as its constraint, so a
 * migration's runner tells it from a closed relation's row guard, which a bracket lifts (adapter/migrate/apply.ts
 * aloneFailed). PostgreSQL fires no row or statement trigger of an
 * INSERT, UPDATE or DELETE on a TRUNCATE (trigger.c), so a rule's capture and row probe (physical/ddl/rules.ts) never
 * see one, and neither does a stored relation's upkeep: a TRUNCATE of a holder left its stored relation's rows of it
 * standing, one of a containment's target its sources unmet, and one of a stored relation's table its reads empty, each
 * committed. The guard is no closed relation's alone and no data step lifts it (GuardLift `dataStep`): a migration's data
 * step, the owner's, which holds TRUNCATE, empties a table by DELETE, which its captures log and its re-check reads,
 * every law over the rows judged at its COMMIT. The function stands in Setup, and each trigger is created with its
 * table, in its table's phase, after it (ObligationGraph addBeside), and a migration drafts it in the slot that creates
 * the table (deploy/diff/diff.ts tablesCreated): a table new in a migration is guarded through
 * every data step of that migration, its Structure's among them, and the trigger on a table just created waits on no
 * other transaction. The guards are added once every such table is, after the install's extensions, which make the
 * stored tables, and the rule judge, which makes its log and rows.
 */
export const addTruncateGuards = (b: InstallBuilder): void => {
	b.name(guardIdentity("truncate"))
	const named = identity.truncateGuard()
	const fn = objectName(b.schema, b.name(named))
	const ddl: readonly [PlFunction, Revoke] = definerTrigger(
		fn,
		[],
		[
			triggerRefusal({
				errcode: "insufficient_privilege",
				constraint: { kind: "constraint", name: truncateTriggerName },
				message:
					"a TRUNCATE of a table removes its rows past every law and stored relation over them",
				hint: "delete its rows: a DELETE is judged"
			})
		],
		acts
	)
	const reasons = [enforcement("every law and stored relation over a relation's rows")]
	const fnNode = b.add(
		{
			kind: "immutableGuard",
			ident: b.qualified("function", named),
			ddl,
			reasons,
			phase: "setup"
		},
		[]
	)
	for (const table of b.graph.nodes()) {
		if (judgedTables.has(table.kind)) {
			b.addBeside(table, guardTrigger("truncate", table, fn, reasons), [fnNode])
		}
	}
}
