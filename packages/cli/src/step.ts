/**
 * A migration's data steps, `grizzle migrate new <config> <name> --step <key>=<module>`: each module's default export
 * is one call of a write program of the installation `<key>`, `{ program, principal, input }`: the program's value from
 * that installation's generated module, a principal of one of its roles (`principal(role, claims)`), and the program's
 * input. The call's own encoder encodes the input here, so a malformed row is refused before the engine is asked
 * (GZ0933); the engine resolves the program, refuses a call of no row, and prints the call into the folder's one
 * transaction as the principal (the engine protocol's DataStep). A step states no SQL: it is a call of a declared
 * program, under that program's own keyed locks and checks.
 */

import { registerHooks } from "node:module"
import type { DataStep } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Effect, Path, Predicate } from "effect"
import { type CliError, cliError, StepRefused, StepUnloaded } from "#cli/errors.ts"

/** One `--step` as the command line wrote it: the installation's key and the module, from the project root. */
export interface StepArgument {
	readonly root: string
	readonly module: string
}

/**
 * Imports the step module `url` by the one fixed specifier `grizzle:step`, which a resolve hook, registered for this
 * import alone and removed after it, maps to the file (as project.ts imports the configuration).
 */
const importStep = (url: string): Promise<unknown> => {
	const hook = registerHooks({
		resolve: (specifier, context, nextResolve) =>
			specifier === "grizzle:step" && context.parentURL === import.meta.url
				? nextResolve(url, context)
				: nextResolve(specifier, context)
	})
	return import("grizzle:step").finally(() => hook.deregister())
}

/** A value's member `key`, when the value is an object holding it. */
const member = (value: unknown, key: string): unknown =>
	Predicate.isObject(value) ? Reflect.get(value, key) : undefined

/** A generated call's encoder: what it answers for an input is read as the runtime reads it (program.ts Encoded). */
const isEncoder = (value: unknown): value is (input: unknown) => unknown =>
	Predicate.isFunction(value)

/**
 * The step module's call, as the engine takes it: its input encoded by the call's own encoder, each parameter in its
 * type's text input form (a string as itself, bytes as `\x` and their hex, bytea's).
 */
export const stepOf = (file: string, namespace: unknown): Effect.Effect<DataStep, CliError> =>
	Effect.gen(function* () {
		const unloaded = (detail: string) => cliError(new StepUnloaded({ file, detail }))
		const exported = member(namespace, "default")
		const program = member(exported, "program")
		const principal = member(exported, "principal")
		const name = member(program, "name")
		const role = member(principal, "role")
		const claims = member(principal, "claims")
		if (member(program, "tag") !== "Write" || !Predicate.isString(name)) {
			return yield* unloaded(
				"its default export's program is no write program of a generated module"
			)
		}
		if (!Predicate.isString(role) || !Predicate.isString(claims)) {
			return yield* unloaded(
				"its default export's principal is no principal(role, claims) of a generated module"
			)
		}
		const encode = member(member(member(program, "calls"), role), "encode")
		if (!isEncoder(encode)) {
			return yield* unloaded(`the principal's role ${role} does not call the program ${name}`)
		}
		const encoded: unknown = yield* Effect.try({
			try: () => encode(member(exported, "input")),
			catch: (cause) =>
				unloaded(
					`the program ${name}'s encoder failed: ${Error.isError(cause) ? cause.message : String(cause)}`
				)
		})
		if (member(encoded, "tag") === "InputRefused") {
			const fault = member(encoded, "fault")
			const path = member(fault, "path")
			const why = member(fault, "fault")
			return yield* cliError(
				new StepRefused({
					file,
					path: Arr.isArray(path) ? Arr.map(path, String) : [],
					fault: Predicate.isString(why) ? why : String(why)
				})
			)
		}
		const params = member(encoded, "value")
		if (member(encoded, "tag") !== "Encoded" || !Arr.isArray(params)) {
			return yield* unloaded(`the program ${name}'s encoder answered no parameters`)
		}
		const args: Array<string> = []
		for (const param of params) {
			if (Predicate.isString(param)) {
				args.push(param)
			} else if (param instanceof Uint8Array) {
				args.push(`\\x${param.toHex()}`)
			} else {
				return yield* unloaded(`the program ${name}'s encoder answered no parameters`)
			}
		}
		return { program: name, principal: role, claims, args }
	})

/** Loads one `--step` module (its path from the project root `root`) and encodes its call. */
export const loadStep = (
	root: string,
	module: string
): Effect.Effect<DataStep, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const file = path.resolve(root, module)
		const url = yield* path
			.toFileUrl(file)
			.pipe(Effect.mapError((e) => cliError(new StepUnloaded({ file: module, detail: e.message }))))
		const namespace = yield* Effect.tryPromise({
			try: () => importStep(url.href),
			catch: (cause) =>
				cliError(
					new StepUnloaded({
						file: module,
						detail: Error.isError(cause) ? cause.message : String(cause)
					})
				)
		})
		return yield* stepOf(module, namespace)
	})
