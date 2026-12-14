import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { hostInputs, type InputFailure, valuesFailure, wireTransport } from "#adapter/apply/run.ts"
import { fromEngine } from "#adapter/engine.ts"
import type { CallInputRefused } from "#adapter/errors/failures.ts"
import { type LoadedChange, type LoadedLogin, loadServed } from "#adapter/served/load.ts"
import type { WrittenCounts } from "#compiler/core/counts.ts"
import type { OutputText, Param } from "#compiler/core/wire.ts"
import type { AnyLogin, AnyRole, AnySchema } from "#compiler/public/schema.ts"
import { interpretRows } from "#compiler/runtime/write/outcome.ts"
import { servedFile } from "#compiler/served/json.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { sentParam } from "#test/support/arrays.ts"
import { templateNeedBudget } from "#test/support/budgets.ts"
import {
	appliedGenerated,
	freshCatalog,
	type Generated,
	generatedDraft,
	type Installed,
	noPlaceholders,
	templateGenerated
} from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { type Names, namesOf } from "#test/support/kernel/naming.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import type { DirectBegin, ScheduleOutcome } from "#test/support/schedules/types.ts"
import { installTemplate, type SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { outputText, paramInputText } from "#test/support/wire.ts"

/**
 * A shape as the oracle installs it (shapes.ts, drawn.ts): its schema, its roles by name, and the login over them, whose
 * workloads hold the members a race calls.
 */
export interface Shape {
	readonly schema: AnySchema
	readonly roles: Readonly<Record<string, AnyRole>>
	readonly login: AnyLogin
}

/**
 * A shape installed as `grizzle generate` drafts and serves it: the installation, its names, each role's ChangeSets as
 * its served file loads them, and the BEGIN of a write, READ COMMITTED, as the served file states it.
 */
export interface InstalledShape {
	readonly installed: Installed
	readonly names: Names
	readonly shape: Shape
	readonly changes: ReadonlyMap<string, ReadonlyMap<string, LoadedChange>>
	readonly writeBegin: LoadedLogin["controls"]["begin"]["write"]["text"]
}

/**
 * What a call passes its member, as the loaded member takes it (adapter/served/load.ts ChangeCall): its parameters, or
 * each call's facts beside them where the member's ChangeSet holds array members.
 */
export type CallInput =
	| { readonly kind: "params"; readonly params: ParamMap }
	| { readonly kind: "facts"; readonly facts: unknown; readonly params: ParamMap }

/**
 * A call a race makes in a session of its own: a ChangeSet member of a role with its input, which the oracle binds and
 * sends statement by statement as the served write's one flight states them, READ COMMITTED.
 */
type ChangeCall = {
	readonly session: string
	readonly role: string
	readonly member: string
	readonly input: CallInput
}

/**
 * Each role's ChangeSets in `loaded`, by role and member, and a write's BEGIN text.
 */
const servedOf = (loaded: LoadedLogin) => ({
	writeBegin: loaded.controls.begin.write.text,
	changes: new Map(
		Arr.map(loaded.roles, (r) => [
			r.name,
			new Map(
				Arr.flatMap(r.members, (member) =>
					member.kind === "change" && member.variants.kind === "change"
						? [[member.name, member.variants.change] as const]
						: []
				)
			)
		])
	)
})

/**
 * The installation of `build(name)` as `grizzle generate` drafts and serves it, all but its install: its draft under
 * `name` (install-migrate.ts generatedDraft), the shape built under
 * `name`, and its login's served file of the draft, loaded.
 */
const shapePlan = (build: (name: string) => Shape, name: string) =>
	Effect.gen(function* () {
		const shape = build(name)
		const drafted = yield* shapeDraft(shape, name)
		const file = yield* fromEngine(
			servedFile(
				defined(
					drafted.served.get(shape.login.name),
					`the served file of login ${shape.login.name}`
				)
			)
		)
		const login = yield* Effect.fromResult(loadServed(file, shape.login.name, { kind: "stems" }))
		return { drafted, shape, served: servedOf(login) }
	})

/** `shape`, built under `name`, drafted as `grizzle generate` drafts its first migration (generatedDraft). */
const shapeDraft = (shape: Shape, name: string) =>
	generatedDraft(
		{ schema: shape.schema, logins: [shape.login], declarations: noDeclarations },
		{ key: parsedKey(name), previous: fromEmpty, step: 0 },
		noPlaceholders
	)

/**
 * `shape` as `generated` installed and served it under a substrate a case provides itself (install-migrate.ts
 * installGenerated, installGeneratedThrough), where no template's clone holds it: the installation, its names, each
 * role's ChangeSets as its login's served file loads them, and a write's BEGIN.
 */
export const installedShapeOf = (shape: Shape, generated: Generated) =>
	Effect.gen(function* () {
		const file = yield* fromEngine(
			servedFile(
				defined(
					generated.served.get(shape.login.name),
					`the served file of login ${shape.login.name}`
				)
			)
		)
		const login = yield* Effect.fromResult(loadServed(file, shape.login.name, { kind: "stems" }))
		return {
			installed: generated.installed,
			names: namesOf(generated.installed),
			shape,
			...servedOf(login)
		} satisfies InstalledShape
	})

/** What a shape's plan (shapePlan) reads once its draft is installed as `installed`. */
const shapeOf = (
	plan: Effect.Success<ReturnType<typeof shapePlan>>,
	installed: Installed
): InstalledShape => ({
	installed,
	names: namesOf(installed),
	shape: plan.shape,
	...plan.served
})

/**
 * A shape's installation as `grizzle generate` drafts and serves it, as a template (substrate.ts installTemplate):
 * `build(name)`'s draft, its certificates and its login's served file planned once per worker under the template's
 * name (shapePlan), and installed once per member (install-migrate.ts appliedGenerated); each case's InstalledShape the
 * installation in its clone, every login logging in with the password its template derived. `name` tells it from the
 * other templates its declaring module states.
 */
export const shapeTemplate = (
	declaredIn: ImportMeta,
	name: string,
	build: (name: string) => Shape
): SubstrateTemplate<InstalledShape> =>
	installTemplate({
		budget: templateNeedBudget,
		declaredIn,
		name,
		content: { shape: name },
		plan: (names) =>
			Effect.map(shapePlan(build, names.schema), (plan) => ({
				names,
				plan
			})),
		install: ({ names, plan }) =>
			Effect.asVoid(
				appliedGenerated(
					[plan.drafted],
					parsedKey(names.schema),
					ordinarySession,
					freshCatalog((fresh) =>
						Effect.map(shapeDraft(build(fresh), fresh), (again) => again.plan)
					)
				)
			),
		bind: ({ names, plan }, binding) =>
			shapeOf(plan, templateGenerated(names, [plan.drafted], ordinarySession, binding).installed)
	})

/** A SQL text literal of `text`: in quotes, its quotes doubled. */
const quoted = (text: string): string => `'${Str.replaceAll("'", "''")(text)}'`

/** A placeholder, captured, which splitting a statement's text by it keeps between the texts around it. */
const placeholder = regex("(\\$[0-9]+)")

/**
 * `sql` with each placeholder replaced by its value's literal, in one pass over `sql`, so no value's literal is read
 * again as a placeholder and $12 is never read as $1: a text as itself, quoted, and a binary array as its array
 * literal's text (test/support/wire.ts paramInputText), quoted, which the placeholder's own cast reads as the array its
 * Bind would receive.
 */
const inlined = (sql: string, params: ReadonlyArray<Param>): string =>
	Arr.join(
		Arr.map(Str.split(placeholder)(sql), (part, i) =>
			i % 2 === 0
				? part
				: quoted(
						paramInputText(defined(params[Number(Str.slice(1)(part)) - 1], `the value of ${part}`))
					)
		),
		""
	)

/**
 * A call a race sends (`raceCall`): its statements, in the order its served write's one flight sends them, and the
 * counts of each relation the call wrote, read from their answers as the runtime reads them (runtime/write/outcome.ts
 * interpretRows), so an insert that answers its count (write/program/counted.ts) is read as that count, never as its
 * answer's rows.
 */
interface RaceCall {
	readonly statements: Arr.NonEmptyReadonlyArray<string>
	/** The counts its statements' answers state, given every statement's answer in order, each rows: a call that
	 * succeeded. Any other answers are a defect of the caller. */
	readonly counts: (answers: ReadonlyArray<ScheduleOutcome>) => WrittenCounts<string>
}

/**
 * `call` as a race sends it (`RaceCall`): each statement its binding does not skip, its one execution, every
 * placeholder inlined, the admission's among them (write/program/admission.ts), an entry no query reads, whose
 * parameters are the race's own. A call the host refuses before any SQL, or one that binds no statement, sends nothing
 * a race could interleave, so no schedule of it tests the write path: drawing one is a defect of the race's space,
 * reported as itself, never raced as a stand-in statement whose serial run agrees with any interleaving.
 */
export const raceCall = (
	s: InstalledShape,
	call: ChangeCall
): Effect.Effect<RaceCall, InputFailure | CallInputRefused> =>
	Effect.gen(function* () {
		const change = defined(
			s.changes.get(call.role)?.get(call.member),
			`member ${call.member} of role ${call.role}`
		)
		const host =
			change.call.kind === "params" && call.input.kind === "params"
				? yield* Effect.fromResult(change.call.call(call.input.params))
				: change.call.kind === "facts" && call.input.kind === "facts"
					? yield* Effect.fromResult(change.call.call(call.input.facts, call.input.params))
					: yield* Effect.die(
							new Error(
								`${call.member} takes ${change.call.kind}, and the race passes ${call.input.kind}`
							)
						)
		const inputs = yield* hostInputs(change.entry, host, wireTransport)
		if (inputs.kind !== "bound") {
			return yield* Effect.die(
				new Error(
					`${call.role}'s ${call.member} is refused by the host before any SQL (${Formatter.format(inputs.refused)}): a race of it sends nothing to interleave`
				)
			)
		}
		/** Each statement sent, its one execution's text, with its index in the flight. */
		const sent: Array<{ readonly sql: string; readonly index: number }> = []
		for (const { statement, execution } of inputs.bound.sent) {
			const executed = execution()
			if (!executed.ok) {
				return yield* Effect.fail(valuesFailure(executed.error))
			}
			sent.push({
				sql: inlined(executed.value.text.sql, Arr.map(executed.value.params, sentParam)),
				index: statement.index
			})
		}
		const [first, ...rest] = sent
		if (first === undefined) {
			return yield* Effect.die(
				new Error(
					`${call.role}'s ${call.member} binds no statement: a race of it sends nothing to interleave`
				)
			)
		}
		const flight = change.entry.program
		return {
			statements: [first.sql, ...Arr.map(rest, (one) => one.sql)],
			counts: (answers) => {
				if (answers.length !== sent.length) {
					return defect(
						`${call.member}'s counts read from ${answers.length} answers of its ${sent.length} statements`
					)
				}
				const rows = new Map<number, Array<ReadonlyArray<OutputText>>>()
				for (const [one, answer] of Arr.zip(sent, answers)) {
					if (answer._tag !== "Ok") {
						return defect(
							`${call.member}'s counts read from a statement that answered ${answer._tag}`
						)
					}
					const at = rows.get(one.index) ?? []
					for (const row of answer.rows) {
						at.push(
							Arr.map(row, (cell) =>
								outputText(defined(cell ?? undefined, "a write's answered cell, every one a text"))
							)
						)
					}
					rows.set(one.index, at)
				}
				return interpretRows(flight.outcome, flight.statements, (i) => rows.get(i) ?? []).counts
			}
		}
	})

/** The statements of `call` a race interleaves (`raceCall`). */
export const callStatements = (
	s: InstalledShape,
	call: ChangeCall
): Effect.Effect<Arr.NonEmptyReadonlyArray<string>, InputFailure | CallInputRefused> =>
	Effect.map(raceCall(s, call), (c) => c.statements)

/**
 * The BEGIN of a served write's call in `s`, READ COMMITTED, as the served file states it (schedules/types.ts
 * DirectAction `BeginAs`).
 */
export const writeBegin = (s: InstalledShape): DirectBegin => ({
	_tag: "BeginAs",
	sql: s.writeBegin
})
