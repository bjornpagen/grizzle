/** What the properties of compile.test.ts read: its spaces, models and helpers. */

import type * as Engine from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { type Aimed, aimed, constant, element, type Gen, map } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { atDeclaredName } from "#test/support/kernel/naming.ts"
import { type Built, buildInstall } from "#test/support/worlds/execute/build.ts"
import { namesOfBuilt } from "#test/support/worlds/execute/names.ts"
import { additionsOf } from "#test/support/worlds/features.ts"
import { actionGen } from "#test/support/worlds/generate/action.ts"
import { contextsRead } from "#test/support/worlds/generate/entries.ts"
import { defaultScope } from "#test/support/worlds/generate/enumerate.ts"
import { installGen } from "#test/support/worlds/generate/install.ts"
import { realityGen } from "#test/support/worlds/generate/reality.ts"
import {
	everyActionWorth,
	type Weights,
	weightsGen,
	zeroWeights
} from "#test/support/worlds/generate/weights.ts"
import { liveFactsGen } from "#test/support/worlds/invalid/tokens.ts"
import { docsBase, docsInstall } from "#test/support/worlds/model/bases/docs.ts"
import { hostSchemaOf } from "#test/support/worlds/model/host.ts"
import { initialState } from "#test/support/worlds/model/step.ts"
import type {
	Action,
	AdditionFeature,
	Allowed,
	DbSessionState,
	InstalledNames,
	InstallSpec,
	ModelState,
	RoleSpec
} from "#test/support/worlds/model/types.ts"

export type CompileFeature = "compiled" | "compile-refused" | AdditionFeature

/** The additions the suite requires. */
const additions: Arr.NonEmptyReadonlyArray<AdditionFeature> = ["addition:entry", "addition:whole"]

export const situations: Arr.NonEmptyReadonlyArray<CompileFeature> = [
	"compiled",
	"compile-refused",
	...additions
]

/** What a case writes under: a drawn installation, or the situation it aims at. */
type CompileSketch =
	| Readonly<{ kind: "drawn"; install: InstallSpec }>
	| Readonly<{ kind: "aimed"; aim: CompileFeature }>

/** The sketch of a case writing under a drawn installation of the documents base. */
const drawnSketchGen: Gen<CompileSketch> = map(installGen(docsBase), (install): CompileSketch => ({
	kind: "drawn",
	install
}))

/**
 * A case: its installation as built and named, a lawful reality loaded into the model, one Db session of one of its
 * roles (a writing one where the installation holds any), the model's state with that session, and one apply drawn for
 * it.
 */
export interface CompileCase {
	readonly install: InstallSpec
	readonly built: Built
	readonly names: InstalledNames
	readonly role: RoleSpec
	readonly session: DbSessionState
	readonly state: ModelState
	readonly action: Action
}

/**
 * A case of a sketch of `sketches`: the sketch, then its reality, its role, its session's facts, its weights and its
 * action, drawn in that order over its installation as built and named. What the reality and the facts are values of
 * is the built installation's names, so the space builds it, as the check would.
 */
const caseOf =
	(sketches: Gen<CompileSketch>): Gen<CompileCase> =>
	(source) => {
		const sketch = source.draw(sketches)
		const install = installOf(sketch)
		const built = Effect.runSync(Effect.orDie(buildInstall(install, install.base.name)))
		const names = Effect.runSync(namesOfBuilt(install, built, atDeclaredName))
		const host = hostSchemaOf(install.base, names)
		const loaded = initialState(install, names, source.draw(realityGen(install.base, host)))
		const writers = Arr.filter(install.roles, (r) => r.write.length > 0)
		const role = source.draw(
			element(Arr.isReadonlyArrayNonEmpty(writers) ? writers : install.roles)
		)
		const login = defined(
			Option.getOrUndefined(Arr.findFirst(install.logins, (l) => l.roles.includes(role.name))),
			`a login holding ${role.name}`
		)
		const session: DbSessionState = {
			kind: "db",
			login: login.name,
			role: role.name,
			facts: source.draw(liveFactsGen(loaded, contextsRead(install.base, role))),
			claims: "admitted",
			connection: 0,
			snapshot: { version: loaded.version, install, names, host },
			guard: "held"
		}
		const state: ModelState = { ...loaded, sessions: [session] }
		const weights = appliesOnly(source.draw(weightsGen))
		return {
			install,
			built,
			names,
			role,
			session,
			state,
			action: source.draw(actionGen(state, aimedWeights(sketch, weights)))
		}
	}

/**
 * A case of a drawn installation; and where a witness's turn aims at a situation no witness reached yet, one whose
 * action is aimed at that situation.
 */
export const caseSpace: Aimed<CompileCase, CompileFeature> = aimed(caseOf(drawnSketchGen), {
	compiled: caseOf(constant<CompileSketch>({ kind: "aimed", aim: "compiled" })),
	"compile-refused": caseOf(constant<CompileSketch>({ kind: "aimed", aim: "compile-refused" })),
	"addition:entry": caseOf(constant<CompileSketch>({ kind: "aimed", aim: "addition:entry" })),
	"addition:whole": caseOf(constant<CompileSketch>({ kind: "aimed", aim: "addition:whole" }))
})

/**
 * The installation a case writes under: an aimed case's, the documents base's README-shaped worlds (docsInstall), whose
 * admin writes every relation whole and whose member writes its notes through a query entry; the drawn one otherwise.
 */
const installOf = (sketch: CompileSketch): InstallSpec => {
	switch (sketch.kind) {
		case "drawn":
			return sketch.install
		case "aimed":
			return docsInstall
	}
}

/** The weights a case's action is drawn under: `weights`, aimed for an aimed case at the situation it aims at. */
const aimedWeights = (sketch: CompileSketch, weights: Weights): Weights => {
	switch (sketch.kind) {
		case "drawn":
			return weights
		case "aimed":
			return {
				...weights,
				aims: {
					kind: "every",
					features: [sketch.aim],
					read: compileFeatures,
					worth: everyActionWorth,
					scope: defaultScope
				}
			}
	}
}

/**
 * What an apply notes of an outcome the model allows it, as the property notes it: `compiled` and its additions
 * (features.ts additionsOf) where the model admits it past its compile, `compile-refused` where it refuses it there.
 */
const compileFeatures =
	(state: ModelState, action: Action) =>
	({ observation }: Allowed): ReadonlyArray<CompileFeature> => {
		if (action.kind !== "apply") {
			return []
		}
		return observation.kind === "compile-refused"
			? ["compile-refused"]
			: ["compiled", ...additionsOf(state, action)]
	}

/** A compile's refusal; none when it compiles. */
export const refusalOf = <A, E>(compiled: Engine.Result<A, E>): E | undefined =>
	compiled.ok ? undefined : compiled.error

/** A run's weights cut to applies: every other kind off, its validity shares as drawn. */
const appliesOnly = (weights: Weights): Weights => ({
	...weights,
	actions: { ...zeroWeights.actions, apply: 1 },
	kinds: ["apply"]
})
