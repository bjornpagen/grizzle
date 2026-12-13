/**
 * A loaded member's load file projected (lane BULK-H, load/served.ts ServedLoad): the installation's compile of its load
 * (load/compile.ts CompiledLoad) printed as its runner sends it, beside what its login's served compile projected of
 * its write for each set of its fill contexts (its per-call served write, the values its declaration bound and the array
 * members a document supplies facts for) and of its one role (its contexts, its classifier) and its snapshot (its
 * codes, its planned relations): each form its stages' COPYs and the calls of its installed open and apply, named
 * (Prepared), its apply handed the entries of the server's lock table its transaction holds beside its borrows
 * (`loadReserve`).
 *
 * @module
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { type HeldName, identifierOf, identity } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { Sla } from "#compiler/core/sla.ts"
import { ownerEntry } from "#compiler/deploy/ledger/ledger.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import { applyVariables } from "#compiler/load/body.ts"
import { type CompiledLoad, type CompiledLoadForm, unitsOf } from "#compiler/load/compile.ts"
import type { ControlText, ServedLoad, ServedLoadForm } from "#compiler/load/served.ts"
import { variantKey } from "#compiler/physical/ddl/load-apply.ts"
import { loginStartupDifference } from "#compiler/physical/ddl/startup.ts"
import type { PlannedGraph } from "#compiler/physical/planned/graph.ts"
import type { ServedWrite } from "#compiler/runtime/write/flight.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import type { ServedContext, ServedPrologue, ServedRefusals } from "#compiler/served/forms.ts"
import type { HeldContext, Variants } from "#compiler/served/variants.ts"
import type { EmittedText, Expr, SqlStatement, TransactionControl } from "#compiler/sql/ast.ts"
import { costChosen, emitText, stageCopy } from "#compiler/sql/emit.ts"
import {
	call,
	col,
	lit,
	param,
	provedSelect,
	qualifiedCall,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import type { ParamValue } from "#compiler/types/core/phantom.ts"
import { borrowedUnits } from "#compiler/write/borrow/apply.ts"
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
 * relations its writes load under, the installation's planned relations, and its per-call write of each
 * set of its fill contexts (LoadWriteServed), split as its installed load's forms are.
 */
export interface LoadFileInput {
	readonly installed: CompiledLoad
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
	f: (a: A, b: B, contexts: ReadonlyArray<HeldContext>) => C,
	contexts: ReadonlyArray<HeldContext>
): Variants<C> => {
	if (a.kind === "change" && b.kind === "change") {
		return { kind: "change", change: f(a.change, b.change, contexts) }
	}
	if (a.kind === "split" && b.kind === "split" && a.context === b.context) {
		return {
			kind: "split",
			context: a.context,
			holding: variantsZip(a.holding, b.holding, f, [...contexts, { context: a.context, holding: true }]),
			lacking: variantsZip(a.lacking, b.lacking, f, [...contexts, { context: a.context, holding: false }])
		}
	}
	return defect("a load's installed forms and its served writes split over the same contexts")
}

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

/**
 * The calls of a form's open and apply (ServedLoadForm `open`, `apply`), installed in schema `schema` under the names
 * their member `member` and variant path `contexts` digest (physical/ddl/load-apply.ts variantKey): the open of no
 * parameter, and the apply of the input's count of documents (`$1`), the file's fingerprint (`$2`) and the reserve
 * (`$3`), its one row's columns by name.
 */
const callsOf = (
	schema: string,
	member: string,
	contexts: ReadonlyArray<HeldContext>
): { readonly open: Prepared<EmittedText>; readonly apply: Prepared<EmittedText> } => {
	const key = variantKey(contexts)
	const fn = (identifier: string) =>
		({ kind: "qualified", schema, name: identifier, volatility: "VOLATILE" }) as const
	const applied = "a"
	return {
		open: preparedOf(
			provedSelect("oneRow", [target(qualifiedCall(fn(identifierOf(identity.loadOpen(member, key))), []))], [], [])
		),
		apply: preparedOf(
			provedSelect(
				"oneRow",
				[applyVariables.end, applyVariables.at, applyVariables.refusals].map((column) =>
					targetAs(col(applied, column), column)
				),
				[
					{
						kind: "function",
						call: qualifiedCall(fn(identifierOf(identity.loadApply(member, key))), [
							param(1, types.integer),
							param(2, types.text),
							param(3, types.bigint)
						]),
						alias: applied,
						columns: { kind: "named", names: [], ordinality: false },
						lateral: false,
						rows: "set"
					}
				],
				[]
			)
		)
	}
}

/** A form of an installed load (CompiledLoad `variants`). */
type InstalledForm = CompiledLoad["variants"] extends Variants<infer F> ? F : never

/**
 * The load file of `input` (the module's doc): every form of its installed load beside its served write, each its stages'
 * COPYs and the calls of its open and apply (`callsOf`) with its reserve (`loadReserve`), and the claims of the entry
 * (deploy/ledger/ledger.ts ownerEntry).
 */
export const servedLoadOf = (input: LoadFileInput): Result.Result<ServedLoad, CompileError> =>
	Result.flatMap(ownerEntry(input.schema, input.planAdvice), (entry) =>
		catchRefusal((): ServedLoad => {
			const formOf = (
				form: InstalledForm,
				served: LoadWriteServed,
				contexts: ReadonlyArray<HeldContext>
			): ServedLoadForm => ({
				write: served.write,
				bound: served.bound,
				members: served.members,
				stages: form.stages.map((s) => ({
					stage: s.stage,
					input: s.input,
					copy: stageCopy(s.copy),
					keys: s.keys,
					cutKeys: s.cutKeys
				})),
				...callsOf(input.schema, input.installed.member, contexts),
				...((reserve) => ({ reserve, entries: reserve + borrowedUnits(unitsOf(form)) }))(
					loadReserve(form, input.planned)
				)
			})
			return {
				login: input.login,
				member: input.installed.member,
				fingerprint: input.fingerprint,
				schema: input.schema,
				sla: input.sla,
				claims: prepared(entry.claims),
				contexts: input.contexts,
				refusals: input.refusals,
				rosters: input.rosters,
				matchers: input.matchers,
				closed: input.closed,
				variants: variantsZip(input.installed.variants, input.writes, formOf, []),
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
