/** What the properties of generate.test.ts read: its spaces, models and helpers. */

import type { CallCounter } from "@bjornpagen/testing/calls"
import { element, type Gen, int, type Space } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order, Record } from "effect"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { valueText } from "#test/support/laws/model.ts"
import { installedNames } from "#test/support/worlds/execute/names.ts"
import { knownNonEmpty, pool } from "#test/support/worlds/generate/domain.ts"
import {
	defaultScope,
	enumerateActions,
	enumerateRealities,
	stateValues
} from "#test/support/worlds/generate/enumerate.ts"
import { docsBase, docsInstall } from "#test/support/worlds/model/bases/docs.ts"
import { createdIndexes } from "#test/support/worlds/model/session/compiled.ts"
import { initialState, settle, step } from "#test/support/worlds/model/step.ts"
import {
	type Action,
	type ActionKind,
	type BaseSpec,
	type HostState,
	type InstalledNames,
	type InstallSpec,
	installSpec,
	type ModelState
} from "#test/support/worlds/model/types.ts"

/**
 * The names the compiler gives a base's relations and laws: those of an installation of the base whose one role holds
 * its first relation whole, all the host law model reads of a model state's names.
 */
const baseNames = (base: BaseSpec): InstalledNames => {
	const [first] = base.relations
	return installedNames(
		installSpec({
			base,
			roles: [
				{
					name: "alpha",
					entries: { [first.name]: { kind: "whole", relation: first.name } },
					write: []
				}
			],
			logins: [{ name: "web", roles: ["alpha"] }]
		})
	)
}

/** Every uuid and text value of the pools: the values a renaming may move. */
const symmetricValues = (base: BaseSpec): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(
			[
				...Arr.flatMap(base.relations, (r) => r.fields),
				...Arr.flatMap(base.contexts, (x) => x.fields)
			],
			(f) =>
				f.domain.kind === "uuid" || f.domain.kind === "text"
					? Arr.map(pool(base, f.domain), valueText)
					: []
		)
	)

/** Every value a state holds, as text: what the box's symmetry keeps apart (enumerate.ts stateValues). */
const heldValues = (state: ModelState): ReadonlySet<string> =>
	new Set(Arr.map(stateValues(state), valueText))

/** A text as an atom: its length, a colon, the text. */
const atom = (text: string): string => `${text.length}:${text}`

const byKey = Order.mapInput(Order.String, (entry: readonly [string, unknown]) => entry[0])

/**
 * An action's canonical form with every uuid or text value the state does not hold renamed to one placeholder: equal
 * forms are one action up to renaming. Every value is a tag and a length-framed atom, a record's fields sorted by name
 * and an array's members kept in order, so the form is injective over an action's plain data, bigints included (a
 * migration's capacity bound).
 */
export const canonicalAction = (state: ModelState, action: Action): string => {
	const movable = symmetricValues(state.install.base)
	const held = heldValues(state)
	const form = (v: unknown): string => {
		switch (typeof v) {
			case "string":
				return movable.has(v) && !held.has(v) ? "u" : `s${atom(v)}`
			case "number":
				return `n${atom(String(v))}`
			case "bigint":
				return `i${atom(String(v))}`
			case "boolean":
				return v ? "t" : "f"
			case "undefined":
				return "z"
			case "object":
				if (v === null) {
					return "0"
				}
				return Arr.isArray(v)
					? `a${atom(Arr.join(Arr.map(v, form), ""))}`
					: `o${atom(
							Arr.join(
								Arr.map(Arr.sort(Record.toEntries(v), byKey), ([k, x]) => `${atom(k)}${form(x)}`),
								""
							)
						)}`
			case "symbol":
			case "function":
				throw new Error(`an action holds a ${typeof v}, which is no plain data`)
		}
	}
	return form(action)
}

/**
 * The box the generators are tried over: the docs installation's names, as its base's compilation gives them, and every
 * reality of the box over its host schema.
 */
type Box = Readonly<{
	names: InstalledNames
	realities: Arr.NonEmptyReadonlyArray<HostState>
}>

/** The box, built once per process, at the first case its space draws (walks). */
const boxes = new WeakMap<InstallSpec, Box>()

/**
 * The box, built at the first case a process draws, never when the module loads: enumerating the box's realities takes
 * seconds (1.9 s on cassowary for its 2,826 realities, against 0.4 s for the docs installation's names), and the
 * runner's parent imports every test module and draws none of its cases.
 */
const theBox = (): Box =>
	boxes.getOrInsertComputed(docsInstall, () => {
		const docs = initialState(docsInstall, baseNames(docsBase), new Map())
		return {
			names: docs.names,
			realities: knownNonEmpty(
				enumerateRealities(docsBase, docs.host, defaultScope),
				"the box's realities"
			)
		}
	})

/** How many steps a case takes from the reality it draws. */
const stepsGen: Gen<number> = int(0, 3)

/** A state a case reaches, and the kinds of the steps it took to it, its walk as a case prints. */
export type Walk = Readonly<{ state: ModelState; taken: ReadonlyArray<ActionKind> }>

/**
 * The states the properties are tried in: the docs installation over a reality of the box, then up to three steps,
 * each of a kind the box offers in the state, an action of that kind and an outcome of it, each drawn, ending early in
 * a state the box offers nothing in. Every draw is the space's, so the space is the whole of what a case is: thousands
 * of walks (2,826 realities before any step), each step's choices read off the state it reached.
 */
export const walks: Space<Walk> = (source) => {
	const steps = source.draw(stepsGen)
	const at = theBox()
	let state = initialState(docsInstall, at.names, source.draw(element(at.realities)))
	const taken: Array<ActionKind> = []
	for (let walked = 0; walked < steps; walked += 1) {
		const offered = enumerateActions(state, defaultScope)
		const [firstKind, ...moreKinds] = [...new Set(Arr.map(offered, (x) => x.kind))]
		if (firstKind === undefined) {
			break
		}
		const kind = source.draw(element([firstKind, ...moreKinds]))
		const ofKind = knownNonEmpty(
			Arr.filter(offered, (x) => x.kind === kind),
			"the box's actions of a kind"
		)
		state = settle(
			source.draw(element(step(state, source.draw(element(ofKind))))),
			installedNames
		).next
		taken.push(kind)
	}
	return { state, taken }
}

/** How a walk prints: the kinds of its steps. */
export const showWalk = (walk: Walk): string =>
	walk.taken.length === 0
		? "a reality of the box"
		: `a reality of the box, then ${Arr.join(walk.taken, ", ")}`

/** What a state's migrations reach: an installation of the box, a roster's migration and a new law's. */
export type MigrationFeature =
	| "an installation of the box"
	| "a roster migration"
	| "a law migration"

/** A migrate action. */
type Migrate = Extract<Action, { readonly kind: "migrate" }>

/** The migrations among `actions`. */
export const migrationsOf = (actions: ReadonlyArray<Action>): ReadonlyArray<Migrate> =>
	Arr.filter(actions, (a): a is Migrate => a.kind === "migrate")

/**
 * What a migration from `state` reaches: a roster's migration, onto the base with one roster's handles changed; a new
 * law's, onto the base with one more law; or an installation of the base, of the box or planted.
 */
export const migrationFeature = (state: ModelState, migration: Migrate): MigrationFeature => {
	const was = state.install.base
	const now = migration.to.base
	if (now.closed !== was.closed) {
		return "a roster migration"
	}
	if (now.laws.length > was.laws.length) {
		return "a law migration"
	}
	return "an installation of the box"
}

/**
 * The function an installation's compile is counted by: its first version drafted as `grizzle generate` drafts one
 * (execute/catalog.ts plannedVersion), which the worlds model drafts once an installation object, at the first read of
 * what grizzle compiles of it (model/session/compiled.ts compiledOf).
 */
const drafts = {
	file: "test/support/worlds/execute/catalog.ts",
	name: "plannedVersion"
} as const satisfies CountedFunction

/**
 * How many installations the worlds model drafts reading what grizzle compiles of each of `installs`, the indexes it
 * creates (model/session/compiled.ts createdIndexes), counted by `drafts` (V8's call counts, test/support/kernel/calls.ts).
 */
export const draftsReading = (
	installs: ReadonlyArray<InstallSpec>
): Effect.Effect<number, never, CallCounter> =>
	Effect.map(
		callCounts(
			Effect.sync(() => Arr.map(installs, createdIndexes)),
			{ drafts }
		),
		([, counts]) => counts.drafts
	)
