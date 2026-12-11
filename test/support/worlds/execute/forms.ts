import { Array as Arr, Effect } from "effect"
import type { CompiledWrite } from "#compiler/write/program/compile.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import type { BuiltRole } from "#test/support/worlds/execute/build.ts"
import type { WriteForm } from "#test/support/worlds/model/session/forms.ts"

/**
 * The forms of an action's write as grizzle planned it (model/session/forms.ts WriteForm): `planned`, an apply whose
 * ChangeSet compiled, its plan's forms; `none` for every other action and an apply refused before it compiled.
 */
export type PlannedForms =
	| { readonly kind: "none" }
	| { readonly kind: "planned"; readonly forms: ReadonlyArray<WriteForm> }

export const noForms: PlannedForms = { kind: "none" }

/** The forms of a compiled write's plan: each put's target, each write step's insertion or deletion, and its read-backs. */
export const formsOfPlan = (write: CompiledWrite): ReadonlyArray<WriteForm> => {
	const steps = Arr.flatMap(
		write.plan.steps,
		(step): ReadonlyArray<CompiledWrite["plan"]["steps"][number]> =>
			step.kind === "single" ? [step, ...step.writes] : [step]
	)
	const readBacks = Arr.some(
		write.plan.steps,
		(step) =>
			step.kind === "readBack" ||
			((step.kind === "single" || step.kind === "family") &&
				step.riding.kind === "riding" &&
				Arr.isReadonlyArrayNonEmpty(step.riding.readBacks))
	)
	return Arr.dedupe([
		...Arr.map(write.choices, (choice): WriteForm => choice.target),
		...Arr.flatMap(steps, (step): ReadonlyArray<WriteForm> => {
			if (step.kind !== "write") {
				return []
			}
			switch (step.op) {
				case "insert":
					return ["insert"]
				case "exactDelete":
					return ["exactDelete"]
				case "anchoredDelete":
					return ["anchoredDelete"]
				case "displace":
				case "putInsert":
				case "upsert":
				case "updateFrom":
				case "replace":
					return []
			}
		}),
		...(readBacks ? (["readBack"] as const) : [])
	])
}

/** Each role's artifacts, compiled once per role value (execute/build.ts builds each once per installation). */
const artifactsOf = new WeakMap<BuiltRole, ReturnType<typeof testArtifacts>>()

/**
 * The forms grizzle plans a role's ChangeSet `changes` in (`formsOfPlan`), compiled through the role's world as its
 * installation compiles it; a ChangeSet the served compile admitted and this one refuses is a defect of the harness.
 */
export const plannedForms = (role: BuiltRole, changes: unknown): Effect.Effect<PlannedForms> =>
	Effect.suspend(() => {
		const artifacts = artifactsOf.getOrInsertComputed(role, () => testArtifacts(role, testCompile))
		if (!artifacts.ok) {
			return Effect.die(new Error("the role's artifacts compile", { cause: artifacts.error }))
		}
		const world = artifacts.value.world
		if (world.kind !== "role") {
			return Effect.die(new Error("a role's artifacts hold its world"))
		}
		const compiled = compileWrite(world.checked, descOf(changes), writeOver(artifacts.value))
		return compiled.ok
			? Effect.succeed<PlannedForms>({ kind: "planned", forms: formsOfPlan(compiled.value) })
			: Effect.die(
					new Error("a ChangeSet the served compile admitted compiles in process", {
						cause: compiled.error
					})
				)
	})
