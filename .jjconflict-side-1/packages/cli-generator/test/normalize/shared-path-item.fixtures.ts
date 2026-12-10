/** What the property of shared-path-item.test.ts reads: documents whose paths share one path item, and their operations. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	array,
	boolean,
	constant,
	type FiniteSpace,
	finite,
	type Gen,
	oneOf
} from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { operationOfScope } from "#model/diagnostic.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { documentAt, normalizedAt, token } from "#test/support/normalizing.ts"

/**
 * One operation-level parameter of the shared item's `get`: a query parameter, refused (STY-40, a `matrix` style the
 * query location does not define, which normalize refuses outside schema validation) or read, required or not.
 */
type ParameterSketch = Readonly<{ refused: boolean; required: boolean }>

/**
 * A document of `line` whose paths each reference one path item, `#/components/pathItems/Shared`, its `get` declaring
 * `parameters`, beside a path item written in place under `/z` that declares the same.
 */
type SharedSketch = Readonly<{
	line: SpecLine
	paths: ReadonlyArray<string>
	inPlace: boolean
	parameters: ReadonlyArray<ParameterSketch>
}>

/** The features the property reaches. */
export type SharedFeature =
	| "three uses of one path item"
	| "a refused parameter of a shared operation"
	| "a shared operation refused for its required parameter"
	| "a path item in place beside the shared one"

const parameter: Gen<ParameterSketch> = (source) => ({
	refused: boolean(source),
	required: boolean(source)
})

/** Path items reach components from 3.1 on: every line, path list, in-place choice and parameter list once. */
export const sharedSpace: FiniteSpace<SharedSketch> = finite((source) => ({
	line: oneOf([constant<SpecLine>("3.1"), constant<SpecLine>("3.2")])(source),
	paths: oneOf([constant(["/a", "/b"]), constant(["/a", "/b", "/c"])])(source),
	inPlace: boolean(source),
	parameters: array(parameter, { min: 0, max: 2 })(source)
}))

const itemJson = (sketch: SharedSketch): Json => ({
	get: {
		parameters: Arr.map(sketch.parameters, (each, index) => ({
			in: "query",
			name: `p${index}`,
			required: each.required,
			schema: { type: "string" },
			...(each.refused ? { style: "matrix" } : {})
		})),
		responses: { "200": { description: "ok" } }
	}
})

const documentOf = (sketch: SharedSketch): Json =>
	documentAt(sketch.line, {
		components: { pathItems: { Shared: itemJson(sketch) } },
		paths: {
			...Rec.fromEntries(
				Arr.map(sketch.paths, (path): readonly [string, Json] => [
					path,
					{ $ref: "#/components/pathItems/Shared" }
				])
			),
			...(sketch.inPlace ? { "/z": itemJson(sketch) } : {})
		}
	})

/** An operation by its path and origin pointer; a diagnostic by its code, pointer and the operation it names. */
type SharedModel = Readonly<{
	operations: ReadonlyArray<readonly [path: string, origin: string]>
	diagnostics: ReadonlyArray<readonly [code: string, pointer: string, operation: string]>
}>

const byText = Order.String

/**
 * Each path's `GET` is its own operation: its origin is its use site, `/paths/<path>/get`, and it is refused (OPR-08,
 * at that use site) when a required parameter is refused. Each refused parameter is refused (STY-40) at the parameter
 * where it stands, the shared item's or the one in place, once for each operation that reads it, naming that operation.
 */
export const expectedOf = (sketch: SharedSketch): SharedModel => {
	const uses = Arr.map(sketch.paths, (path) => [path, "/components/pathItems/Shared/get"] as const)
	const all = [...uses, ...(sketch.inPlace ? [["/z", "/paths/~1z/get"] as const] : [])]
	const refusedRequired = Arr.some(sketch.parameters, (each) => each.refused && each.required)
	return {
		operations: refusedRequired
			? []
			: Arr.map(all, ([path]) => [path, `/paths/${token(path)}/get`] as const),
		diagnostics: Arr.sort(
			Arr.flatMap(all, ([path, at]) => [
				...Arr.flatMap(sketch.parameters, (each, index) =>
					each.refused
						? [["STY-40/style-location", `${at}/parameters/${index}`, path] as const]
						: []
				),
				...(refusedRequired
					? [["OPR-08/required-parameter-refused", `/paths/${token(path)}/get`, path] as const]
					: [])
			]),
			Order.Tuple([byText, byText, byText])
		)
	}
}

/** The operations normalize assembles and its STY-40 and OPR-08 diagnostics. */
export const actualOf = (sketch: SharedSketch) =>
	Effect.gen(function* () {
		const { api, diagnostics } = yield* normalizedAt(sketch.line, documentOf(sketch), {})
		const model: SharedModel = {
			operations: Arr.map(
				api.operations,
				(operation) => [String(operation.key.path), String(operation.origin.pointer)] as const
			),
			diagnostics: Arr.sort(
				Arr.flatMap(diagnostics, (each) =>
					each.code === "STY-40/style-location" || each.code === "OPR-08/required-parameter-refused"
						? [
								[
									each.code,
									String(each.pointer),
									Option.match(operationOfScope(each.scope), {
										onNone: () => "",
										onSome: ({ path }) => path
									})
								] as const
							]
						: []
				),
				Order.Tuple([byText, byText, byText])
			)
		}
		return model
	})

/** The features a sketch reaches. */
export const sharedFeatures = (sketch: SharedSketch): ReadonlyArray<SharedFeature> => {
	const facts: ReadonlyArray<readonly [boolean, SharedFeature]> = [
		[sketch.paths.length === 3, "three uses of one path item"],
		[
			Arr.some(sketch.parameters, (each) => each.refused),
			"a refused parameter of a shared operation"
		],
		[
			Arr.some(sketch.parameters, (each) => each.refused && each.required),
			"a shared operation refused for its required parameter"
		],
		[sketch.inPlace, "a path item in place beside the shared one"]
	]
	return Arr.flatMap(facts, ([reached, feature]) => (reached ? [feature] : []))
}
