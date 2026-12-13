/**
 * A loaded member's load file projected (lane BULK-H, load/served.ts ServedLoad): the installation's compile of its load
 * (load/compile.ts InstalledLoad) printed as its runner sends it, beside what its login's served compile projected of
 * its write for each set of its fill contexts (its per-call served write, the values its declaration bound and the array
 * members a document supplies facts for) and of its one role (its contexts, its classifier) and its snapshot (its
 * codes, its lock order, its planned relations): every statement printed under its login's fence and named where a
 * runner sends it more than once a session (Prepared), its borrow over the installation's lock order, holding one lock
 * of the server's table per unit beside what its transaction holds of its relations (`loadReserve`).
 *
 * @module
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { BorrowLock, LockOrder } from "#compiler/core/certificate.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { Sla } from "#compiler/core/sla.ts"
import { fenceQuery, ownerEntry } from "#compiler/deploy/ledger/ledger.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import type { CompiledLoadForm, InstalledLoad, LoadStatementText } from "#compiler/load/compile.ts"
import type { ControlText, ServedLoad, ServedLoadForm, ServedLoadStatement } from "#compiler/load/served.ts"
import { ownerApplySetting } from "#compiler/core/identity.ts"
import { loginStartupDifference } from "#compiler/physical/ddl/startup.ts"
import type { PlannedGraph } from "#compiler/physical/planned/graph.ts"
import type { ServedWrite } from "#compiler/runtime/write/flight.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import type { ServedContext, ServedPrologue, ServedRefusals } from "#compiler/served/forms.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { EmittedText, Expr, SqlStatement, TransactionControl } from "#compiler/sql/ast.ts"
import {
	addedCommands,
	carrierCommands,
	costChosen,
	emitText,
	stageTexts
} from "#compiler/sql/emit.ts"
import { call, lit, param, provedSelect, targetAs, types } from "#compiler/sql/build.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import type { ParamValue } from "#compiler/types/core/phantom.ts"
import { applyBorrow } from "#compiler/write/borrow/apply.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"

/** A loaded member's per-call write of one set of its fill contexts, as its login's served compile projected it. */
export interface LoadWriteServed {
	readonly write: ServedWrite
	readonly bound: ReadonlyMap<string, ParamValue>
	readonly members: ReadonlyArray<ArrayMember>
}

/**
 * What a load file is projected from beside its installed load (`servedLoadOf`): its login's name, its snapshot's
 * fingerprint, its base's schema, the
 * login's SLA, the installation's PlanAdvice, its one role's contexts and classifier, the codes, matchers and closed
 * relations its writes load under, the installation's lock order and planned relations, and its per-call write of each
 * set of its fill contexts (LoadWriteServed), split as its installed load's forms are.
 */
export interface LoadFileInput {
	readonly installed: InstalledLoad
	readonly login: string
	readonly fingerprint: SchemaFingerprint
	readonly schema: string
	readonly sla: Sla
	readonly planAdvice: PlanAdvice
	readonly contexts: ReadonlyArray<ServedContext>
	readonly refusals: ServedRefusals
	readonly rosters: ReadonlyMap<HeldName, RosterCodes>
	readonly matchers: ServedMatchers
	readonly closed: ReadonlyMap<string, ClosedRows>
	readonly order: LockOrder
	readonly planned: PlannedGraph
	readonly writes: Variants<LoadWriteServed>
	/** The login's served prologue and the installed role of the member's world, which a replay enters as a call does. */
	readonly prologue: ServedPrologue
	readonly worldRole: string
}

/** `a` and `b`, two split trees of one shape, their changes paired by `f`; trees of two shapes are an internal error. */
const variantsZip = <A, B, C>(
	a: Variants<A>,
	b: Variants<B>,
	f: (a: A, b: B) => C
): Variants<C> => {
	if (a.kind === "change" && b.kind === "change") {
		return { kind: "change", change: f(a.change, b.change) }
	}
	if (a.kind === "split" && b.kind === "split" && a.context === b.context) {
		return {
			kind: "split",
			context: a.context,
			holding: variantsZip(a.holding, b.holding, f),
			lacking: variantsZip(a.lacking, b.lacking, f)
		}
	}
	return defect("a load's installed forms and its served writes split over the same contexts")
}

/**
 * The owner-apply marker an apply sets first (ServedLoad `mark`): its one setting set local to the transaction, under
 * which the installation's guards, captures and judge stand aside for the installation's owner, so an apply issues no
 * DDL and holds no table ACCESS EXCLUSIVE, its reads beside it unblocked.
 */
const markOf = (): SqlStatement => settingOf(ownerApplySetting.name, ownerApplySetting.value)

/** The setting `name` set to `value` local to the transaction, one statement (`set_config(name, value, true)`). */
const settingOf = (name: string, value: string): SqlStatement =>
	settingsOf([{ parameter: name, value: lit.text(value, types.text) }])

/** Each setting set local to the transaction, in order, one statement (`set_config(parameter, value, true)` each). */
const settingsOf = (
	settings: NonEmptyReadonlyArray<{ readonly parameter: string; readonly value: Expr }>
): SqlStatement =>
	provedSelect(
		"oneRow",
		settings.map((s, i) =>
			targetAs(
				call("set_config", [lit.text(s.parameter, types.text), s.value, lit.bool(true)]),
				`c${i + 1}`
			)
		),
		[],
		[]
	)

/**
 * A replay's entry into the login's session (ServedLoadCall `enter`): the login's role, its one parameter, `$1`, which
 * the runner names in its installation's role space as a served session names its role (the login's stem `loginRole`,
 * core/identity.ts roleInSpace), so no role's text is in the file; then every setting a login's session starts under at
 * another value than the owner's (physical/ddl/startup.ts loginStartupDifference), row security on among them, each
 * local to the transaction, so the replayed call meets what its served session would.
 */
const enterOf = (): SqlStatement =>
	settingsOf([
		{ parameter: "role", value: param(1, types.text) },
		...loginStartupDifference.map((s) => ({ parameter: s.parameter, value: lit.text(s.value, types.text) }))
	])

/** A statement a load sends per apply, which PostgreSQL plans, named (core/prepared.ts) so a session plans it once. */
const preparedOf = (statement: SqlStatement): Prepared<EmittedText> => {
	const emitted = emitText(statement, emptyNameMap, costChosen)
	return prepared({ text: emitted.text, types: emitted.types })
}

/** A transaction control a load sends, one-shot (load/served.ts ControlText): never planned. */
const control = (statement: TransactionControl): ControlText =>
	controlText(emitText(statement, emptyNameMap, costChosen).text)

const controlText = nominal<EmittedText, ControlText>()

/** A statement a runner may send more than once a session, named (core/prepared.ts). */
const named = (statement: LoadStatementText) =>
	prepared({ text: statement.text, types: statement.types })

/**
 * The entries of the server's lock table an apply of `form` holds beside its borrow's locks: each installed relation its
 * statements reach (CompiledLoadForm `reached`), its indexes, and the TOAST relations of one it writes, as the
 * installation plans them (`planned`); each stage; each of the session's tables beside them, an added table's or a
 * carrier's, none indexed (sql/print.ts printAddedColumns, printCarrierColumns), at most three: itself, its TOAST
 * relation and that relation's index; and the server's own locks of a transaction (write/borrow/function.ts
 * transactionLocks).
 */
export const loadReserve = (form: CompiledLoadForm, planned: PlannedGraph): number =>
	form.reached.reduce((sum, { relation, written }) => {
		const locks = planned.relations[relation]
		return locks === undefined
			? defect(`${relation}, a relation a load reaches, planned by its installation`)
			: sum + 1 + locks.indexes + (written ? locks.toast : 0)
	}, 0) +
	form.stages.length +
	(form.tables.length + form.carriers.length) * 3 +
	transactionLocks

/** The units a form's flight borrows (CompiledLoadForm `locks`): those it borrows exclusive, its written, and the rest. */
const unitsOf = (
	form: CompiledLoadForm
): { readonly written: ReadonlyArray<BorrowLock>; readonly read: ReadonlyArray<BorrowLock> } => ({
	written: form.locks.borrows.flatMap((b) => (b.mode === "exclusive" ? [b.lock] : [])),
	read: form.locks.borrows.flatMap((b) => (b.mode === "exclusive" ? [] : [b.lock]))
})

/** A form of an installed load (InstalledLoad `variants`). */
type InstalledForm = InstalledLoad["variants"] extends Variants<infer F> ? F : never

/**
 * The load file of `input` (the module's doc): every form of its installed load beside its served write, under its
 * login's fence (deploy/ledger/ledger.ts fenceQuery), its owner's entry (ownerEntry) and its owner-apply marker
 * (`markOf`).
 */
export const servedLoadOf = (input: LoadFileInput): Result.Result<ServedLoad, CompileError> =>
	Result.flatMap(ownerEntry(input.schema, input.planAdvice), (entry) =>
		catchRefusal((): ServedLoad => {
			const fence = fenceQuery(input.schema)
			const formOf = (form: InstalledForm, served: LoadWriteServed): ServedLoadForm => {
				const reserve = loadReserve(form, input.planned)
				const borrow = applyBorrow(
					input.schema,
					input.order,
					unitsOf(form),
					lit.int(reserve, types.bigint)
				)
				const emitted = emitText(borrow.statement, emptyNameMap, costChosen)
				const stages = form.stages.map((s) => ({
					stage: s.stage,
					input: s.input,
					texts: stageTexts(s.copy, fence),
					keys: s.keys,
					cutKeys: s.cutKeys
				}))
				/** Each session table of the form by its name, as the commands that make it: a stage's CREATE (one simple
				 * Query, its fence among it), an added table's commands (sql/emit.ts addedCommands), a carrier table's
				 * (sql/emit.ts carrierCommands). */
				const made = new Map<string, NonEmptyReadonlyArray<EmittedText>>([
					...stages.map((s) => [s.stage, [s.texts.create]] as const),
					...form.tables.map((t) => [t.name, addedCommands(t)] as const),
					...form.carriers.map((t) => [t.name, carrierCommands(t)] as const)
				])
				/** A statement of the form, named, with the session tables it names as the commands that make them. */
				const statementOf = (statement: LoadStatementText): ServedLoadStatement => ({
					text: named(statement),
					tables: statement.tables.map((name) =>
						defined(made.get(name), `the session table ${name}, which a load's statement names, among its form's`)
					)
				})
				return {
					write: served.write,
					bound: served.bound,
					members: served.members,
					stages,
					guards: form.guards.map((g) => ({ ...statementOf(g), answers: g.answers })),
					strata: form.strata.map((stratum) => {
						const [first, ...rest] = stratum
						return [statementOf(first), ...rest.map(statementOf)] as const
					}),
					refills: form.refills.map((r) => ({
						statements: [statementOf(r.statements[0]), statementOf(r.statements[1])] as const,
						measure: statementOf(r.measure)
					})),
					checks: form.checks.map((c) => ({ ...statementOf(c), answers: c.answers })),
					borrow: {
						text: prepared({ text: emitted.text, types: emitted.types }),
						entries: reserve + borrow.borrows
					},
					cut:
						form.cut.kind === "none"
							? { kind: "none" }
							: { kind: "query", ...statementOf(form.cut.query) },
					truncate: statementOf(form.truncate),
					advice: form.advice
				}
			}
			return {
				login: input.login,
				member: input.installed.member,
				fingerprint: input.fingerprint,
				schema: input.schema,
				sla: input.sla,
				admit: prepared(entry.admit),
				advise:
					entry.advise.kind === "absent"
						? { kind: "absent" }
						: { kind: "pinned", text: prepared(entry.advise.statement) },
				claims: prepared(entry.claims),
				contexts: input.contexts,
				refusals: input.refusals,
				rosters: input.rosters,
				matchers: input.matchers,
				closed: input.closed,
				variants: variantsZip(input.installed.variants, input.writes, formOf),
				mark: preparedOf(markOf()),
				savepoint: control({ kind: "savepoint" }),
				rollback: control({ kind: "rollbackToSavepoint" }),
				call: {
					enter: preparedOf(enterOf()),
					loginRole: input.installed.role,
					worldRole: input.worldRole,
					prologue: input.prologue,
					immediate: control({ kind: "setConstraintsImmediate", constraints: "all" })
				}
			}
		})
	)
