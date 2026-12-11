import { Array as Arr, Effect, Option, Record, String as Str } from "effect"
import {
	componentEntries,
	entriesAt,
	expression,
	expressionsOf,
	listOf,
	itemMember,
	locate,
	operationsOf,
	ownMember,
	pathItems,
	site,
	toDiagnostic,
	findingAt,
	withinOperation
} from "#check/path-items.ts"
import type { CheckFinding, Member, ItemOperation, PathItem, CheckRule } from "#check/path-items.ts"
import {
	componentNamePattern,
	isComponentName,
	isMethodToken,
	isPathTemplate
} from "#model/brands.ts"
import { advised } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { isObject, stringMember } from "#model/json-tree.ts"
import { methodMembers } from "#model/path-item.ts"
import { childPointer, formatPointer } from "#model/pointer.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { keyOf } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"

const rules = {
	"CMP-13/invalid-key": {
		advice: advised("Use only letters, digits, '.', '-' and '_' in component keys."),
		anchor: "components-object",
		element: "Component key",
		message: `A component key is outside ${componentNamePattern.source}.`,
		scope: "document",
		severity: "refusal"
	},
	"OPR-07/duplicate-id": {
		advice: advised("Give each operation its own operationId."),
		anchor: "operation-object",
		element: "operationId",
		message: "An operationId is used by more than one operation.",
		scope: "document",
		severity: "refusal"
	},
	"PTH-03/missing-parameter": {
		advice: advised("Declare a path parameter with the expression's exact name."),
		anchor: "path-templating",
		element: "Path template expression",
		message: "A path template expression has no path parameter.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-04/template-identical": {
		advice: advised("Keep one of the paths, or make their templates differ."),
		anchor: "path-templating-matching",
		element: "Path key",
		message: "Another path differs from this one only in its expression names.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-07/invalid-path-key": {
		advice: advised(
			"Write the path as an absolute path-template: percent-encode reserved characters."
		),
		anchor: "path-templating",
		element: "Path key",
		message: "The path key is outside the OpenAPI path-template grammar.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-07/repeated-expression": {
		advice: advised("Use each template expression once per path."),
		anchor: "path-templating",
		element: "Path key",
		message: "A template expression appears more than once in the path key.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-08/missing-expression": {
		advice: advised(
			"Add the parameter's name to the path as an expression, or remove the parameter."
		),
		anchor: "path-templating",
		element: "Path parameter",
		message: "A path parameter has no expression in the path key.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-11/ref-sibling-conflict": {
		advice: advised("Keep each field in one of the two Path Item Objects."),
		anchor: "path-item-ref",
		element: "Path Item $ref",
		message:
			"A Path Item $ref has a sibling field the referenced Path Item also defines; which applies is undefined.",
		scope: "document",
		severity: "refusal"
	},
	"PTH-23/method-not-allowed": {
		advice: advised(
			"Use an RFC 9110 method token other than CONNECT, which opens a tunnel and sends no request."
		),
		anchor: "path-item-object",
		element: "additionalOperations key",
		message: "The additionalOperations key is not a method token a request can be sent with.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-24/fixed-method-key": {
		advice: advised("Move the operation to its fixed Path Item field."),
		anchor: "path-item-object",
		element: "additionalOperations key",
		message: "The additionalOperations key equals a method the Path Item Object has a field for.",
		scope: "operation",
		severity: "refusal"
	},
	"PTH-28/duplicate-parameter": {
		advice: advised("List each (name, in) pair once; header names compare case-insensitively."),
		anchor: "operation-object",
		element: "Parameter",
		message: "A parameter list repeats a name and location.",
		scope: "operation",
		severity: "refusal"
	},
	"STY-44/querystring-conflict": {
		advice: advised("Use one querystring parameter and no query parameters."),
		anchor: "parameter-object",
		element: "Parameter",
		message: "A querystring parameter appears more than once or beside a query parameter.",
		scope: "operation",
		severity: "refusal"
	}
} as const satisfies Record.ReadonlyRecord<string, CheckRule>

type Code = keyof typeof rules

type Finding = CheckFinding<Code>

interface Parameter {
	readonly in: string
	readonly name: string
	readonly pointer: JsonPointer
}

const sections30 = [
	"schemas",
	"responses",
	"parameters",
	"examples",
	"requestBodies",
	"headers",
	"securitySchemes",
	"links",
	"callbacks"
] as const

const componentSections = {
	"3.0": sections30,
	"3.1": [...sections30, "pathItems"],
	"3.2": [...sections30, "pathItems", "mediaTypes"]
} as const

/** The identified parameters of a `parameters` member, each at its pointer under its owner. */
const parametersOf = (resolution: Resolution, { owner, value }: Member): readonly Parameter[] =>
	Arr.flatMap(listOf(value), (entry, index) => {
		const pointer = formatPointer([...owner, "parameters", `${index}`])

		return Option.match(locate(resolution, site(resolution, pointer), entry), {
			onNone: (): readonly Parameter[] => [],
			onSome: (located) => {
				const name = stringMember(located.node, "name")
				const location = stringMember(located.node, "in")

				return name === undefined || location === undefined ? [] : [{ in: location, name, pointer }]
			}
		})
	})

/**
 * The identified parameters of the path item's `parameters` list, then the operation's own, each empty where its owner
 * has no such member.
 */
const parameterLists = (
	resolution: Resolution,
	operation: ItemOperation
): readonly (readonly Parameter[])[] =>
	Arr.map(
		[
			itemMember(operation.item, "parameters"),
			ownMember(operation.node, operation.tokens, "parameters")
		],
		Option.match({
			onNone: (): readonly Parameter[] => [],
			onSome: (member) => parametersOf(resolution, member)
		})
	)

const keyOfParameter = (parameter: Parameter): string =>
	`${parameter.in}\u0000${parameter.in === "header" ? Str.toLowerCase(parameter.name) : parameter.name}`

/**
 * Path-item parameters first, an operation's parameter replacing the one it overrides.
 */
const effectiveParameters = (
	resolution: Resolution,
	operation: ItemOperation
): readonly Parameter[] => {
	const merged = new Map<string, Parameter>()
	for (const parameter of Arr.flatten(parameterLists(resolution, operation))) {
		merged.set(keyOfParameter(parameter), parameter)
	}

	return Arr.fromIterable(merged.values())
}

const duplicates = (
	parameters: readonly Parameter[]
): readonly (readonly [Parameter, Parameter])[] => {
	const seen = new Map<string, Parameter>()
	const pairs: (readonly [Parameter, Parameter])[] = []
	for (const parameter of parameters) {
		const first = seen.get(keyOfParameter(parameter))
		if (first === undefined) {
			seen.set(keyOfParameter(parameter), parameter)
		} else {
			pairs.push([first, parameter])
		}
	}

	return pairs
}

const normalizedTemplate = (key: string): string => Str.replaceAll(expression, "{}")(key)

/**
 * A sibling of a Path Item `$ref` that the target also defines leaves the result undefined (D-OC6,
 * DOC-16). The target may sit in any document of the set.
 */
const refSiblingFindings = (resolution: Resolution): readonly Finding[] =>
	Arr.flatMap(entriesAt(resolution.value, "paths"), ([key, value]) => {
		const use = formatPointer(["paths", key])
		const target = resolution.references.has(keyOf(site(resolution, use)))
			? locate(resolution, site(resolution, use), value)
			: Option.none()
		if (!isObject(value) || Option.isNone(target)) {
			return []
		}

		const shared = Arr.filter(
			Record.keys(value),
			(member) => member !== "$ref" && Record.has(target.value.node, member)
		)

		return Arr.isReadonlyArrayNonEmpty(shared)
			? [
					{
						...findingAt(rules, "PTH-11/ref-sibling-conflict", use),
						related: Arr.map(shared, (member) => childPointer(use, member))
					}
				]
			: []
	})

const componentFindings = (resolution: Resolution): readonly Finding[] =>
	Arr.flatMap(componentSections[resolution.line], (section) =>
		Arr.map(
			Arr.filter(componentEntries(resolution, section), ([name]) => !isComponentName(name)),
			([name]): Finding =>
				findingAt(
					rules,
					"CMP-13/invalid-key",
					childPointer(formatPointer(["components", section]), name)
				)
		)
	)

/**
 * Not `Arr.groupBy`: a set-once first-seen map. A grouped form emits per id group (ids x, y, y, x
 * give [4th, 3rd] for today's [3rd, 4th]); only checkStructure's unsorted output could see it.
 */
const duplicateIdFindings = (operations: readonly ItemOperation[]): readonly Finding[] => {
	const first = new Map<string, JsonPointer>()
	const found: Finding[] = []
	for (const operation of operations) {
		const operationId = stringMember(operation.node, "operationId")
		if (operationId === undefined) {
			continue
		}

		const pointer = childPointer(operation.pointer, "operationId")
		const earlier = first.get(operationId)
		if (earlier === undefined) {
			first.set(operationId, pointer)
		} else {
			found.push({ ...findingAt(rules, "OPR-07/duplicate-id", pointer), related: [earlier] })
		}
	}

	return found
}

const additionalKeyFindings = (operation: ItemOperation): readonly Finding[] => {
	if (!operation.additional) {
		return []
	}

	if (Arr.contains(methodMembers("3.2"), Str.toLowerCase(operation.method))) {
		return [
			withinOperation(findingAt(rules, "PTH-24/fixed-method-key", operation.pointer), operation)
		]
	}

	return isMethodToken(operation.method)
		? []
		: [withinOperation(findingAt(rules, "PTH-23/method-not-allowed", operation.pointer), operation)]
}

const templateFindings = (
	operation: ItemOperation,
	parameters: readonly Parameter[],
	twins: readonly JsonPointer[]
): readonly Finding[] => {
	const { key } = operation.item
	const at = (code: Code, pointer: JsonPointer, related: readonly JsonPointer[]): Finding => ({
		...withinOperation(findingAt(rules, code, pointer), operation),
		related
	})
	const found = Arr.map(twins, (twin) => at("PTH-04/template-identical", operation.pointer, [twin]))
	const names = expressionsOf(key)
	if (!isPathTemplate(key)) {
		return [...found, at("PTH-07/invalid-path-key", operation.pointer, [])]
	}

	const distinct = Arr.dedupe(names)
	const declared = new Map(
		Arr.map(
			Arr.filter(parameters, (parameter) => parameter.in === "path"),
			(parameter) => [parameter.name, parameter]
		)
	)

	return [
		...found,
		...(distinct.length === names.length
			? []
			: [at("PTH-07/repeated-expression", operation.pointer, [])]),
		...Arr.map(
			Arr.filter(distinct, (name) => !declared.has(name)),
			() => at("PTH-03/missing-parameter", operation.pointer, [])
		),
		...Arr.map(
			Arr.filter(Arr.fromIterable(declared.entries()), ([name]) => !Arr.contains(distinct, name)),
			([, parameter]) => at("PTH-08/missing-expression", parameter.pointer, [])
		)
	]
}

const listFindings = (resolution: Resolution, operation: ItemOperation): readonly Finding[] =>
	Arr.flatMap(parameterLists(resolution, operation), (list) =>
		Arr.map(duplicates(list), ([first, second]): Finding => ({
			...withinOperation(findingAt(rules, "PTH-28/duplicate-parameter", second.pointer), operation),
			related: [first.pointer]
		}))
	)

const querystringFindings = (
	operation: ItemOperation,
	parameters: readonly Parameter[]
): readonly Finding[] => {
	const strings = Arr.filter(parameters, (parameter) => parameter.in === "querystring")
	const queries = Arr.filter(parameters, (parameter) => parameter.in === "query")
	const conflict = strings.length > 1 || (strings.length > 0 && queries.length > 0)

	return conflict
		? [
				{
					...withinOperation(
						findingAt(rules, "STY-44/querystring-conflict", operation.pointer),
						operation
					),
					related: Arr.map([...strings, ...queries], (parameter) => parameter.pointer)
				}
			]
		: []
}

const operationFindings = (
	resolution: Resolution,
	operation: ItemOperation,
	twins: readonly JsonPointer[]
): readonly Finding[] => {
	const parameters = effectiveParameters(resolution, operation)

	return [
		...templateFindings(operation, parameters, twins),
		...listFindings(resolution, operation),
		...querystringFindings(operation, parameters),
		...additionalKeyFindings(operation)
	]
}

const findingsOf = (resolution: Resolution): readonly Finding[] => {
	const items = pathItems(resolution)
	const byTemplate = Arr.groupBy(items, (item) => normalizedTemplate(item.key))

	const operations = Arr.flatMap(items, (item) => operationsOf(resolution, item))
	const twinsOf = (item: PathItem): readonly JsonPointer[] =>
		Record.get(byTemplate, normalizedTemplate(item.key)).pipe(
			Option.getOrElse((): readonly PathItem[] => []),
			Arr.filter((other) => other.use !== item.use),
			Arr.map((other) => other.use)
		)

	return [
		...componentFindings(resolution),
		...refSiblingFindings(resolution),
		...Arr.flatMap(operations, (operation) =>
			operationFindings(resolution, operation, twinsOf(operation.item))
		),
		...duplicateIdFindings(operations)
	]
}

/**
 * The spec-text checks on document, path and operation structure (design 3.4 rows 1 to 9): the
 * rules no schema expresses. Pure over the resolved document; every finding is a refusal.
 */
export const checkStructure = Effect.fnUntraced(function* checkStructure(
	resolution: Resolution
): Effect.fn.Return<readonly Diagnostic[]> {
	return yield* Effect.forEach(findingsOf(resolution), (finding) =>
		toDiagnostic(resolution, resolution.document, rules[finding.code], finding)
	)
})
