/**
 * The schema description's shape as data: every node of desc.ts, member by member, each array a set or a
 * sequence. The one statement of the format the reader checks against (wire.ts decodeInput) and the writer
 * normalizes by (wire.ts encodeInput, sortDesc), so the two cannot disagree on a member or on which arrays are sets.
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/test/core): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
 */

import {
	aggregateFns,
	appsModes,
	armPolarities,
	borders,
	cardinalities,
	changeOps,
	compareOps,
	computeFns,
	conflictEnds,
	contentions,
	descFormat,
	descVersion,
	directions,
	disclosures,
	expectedStatuses,
	firstInserts,
	languages,
	lockScopes,
	matchFlags,
	maxGrowths,
	methods,
	monoids,
	pageForms,
	patternFlags,
	programModes,
	refusalStatuses,
	resolutions,
	searchConfigurations,
	spawnOfs,
	successStatuses,
	visibilities,
	volatilities
} from "#schema/desc.ts"

export type Shape =
	| { readonly t: "string" }
	| { readonly t: "int" }
	| { readonly t: "bool" }
	| { readonly t: "enum"; readonly values: ReadonlyArray<string | number> }
	| { readonly t: "record"; readonly members: Readonly<Record<string, Shape>> }
	| { readonly t: "sum"; readonly arms: Readonly<Record<string, Readonly<Record<string, Shape>>>> }
	| { readonly t: "branch"; readonly key: string; readonly whenPresent: Shape; readonly whenAbsent: Shape }
	| { readonly t: "array"; readonly order: "set" | "seq"; readonly nonEmpty: boolean; readonly of: Shape }
	| { readonly t: "ref"; readonly name: ShapeName }

/** The knots' names: each recursive node of the description (Grizzle.Desc.Wire.Knot), its shape in `shapes`. */
export type ShapeName = "type" | "numericPrecision" | "byteBound" | "byteContent" | "enumSubset" | "pattern" | "attribute" | "value" | "expr" | "binding" | "argument" | "rowsArgument" | "caseArm" | "source" | "relationExpr" | "rule" | "atom" | "projected" | "head" | "ordering" | "count" | "spawn" | "armSpawns"

const str: Shape = { t: "string" }
const int: Shape = { t: "int" }
const bool: Shape = { t: "bool" }
const oneOf = (values: ReadonlyArray<string | number>): Shape => ({ t: "enum", values })
const rec = (members: Readonly<Record<string, Shape>>): Shape => ({ t: "record", members })
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: "sum", arms })
const branch = (key: string, whenPresent: Shape, whenAbsent: Shape): Shape => ({ t: "branch", key, whenPresent, whenAbsent })
const set = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: false, of })
const set1 = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: true, of })
const seq = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: false, of })
const seq1 = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: true, of })
const ref = (name: ShapeName): Shape => ({ t: "ref", name })

const claimArmShape: Shape = rec({ attributes: set1(str), name: str })

const claimsShapeShape: Shape = sum({
	product: {},
	sum: { arms: seq1(claimArmShape) }
})

const tokenAtShape: Shape = sum({
	payload: {},
	claim: { claim: str }
})

const claimsSourceShape: Shape = sum({
	token: { at: tokenAtShape },
	attested: {}
})

const claimsShape: Shape = rec({ attributes: set1(ref("attribute")), name: str, shape: claimsShapeShape, source: claimsSourceShape })

const termShape: Shape = sum({
	attribute: { attribute: str },
	overlap: { attribute: str },
	pred: { attribute: str },
	sumField: { attribute: str, field: str, tag: str }
})

const sideShape: Shape = rec({ relation: str, terms: seq1(termShape), where: set(ref("expr")) })

const positionOrderShape: Shape = sum({
	unordered: {},
	by: { attribute: str }
})

const sequenceWritingShape: Shape = sum({
	caller: {},
	position: { order: positionOrderShape }
})

const slotsShape: Shape = rec({ count: str, owner: str })

const foreignRootTargetShape: Shape = sum({
	program: { program: str },
	principal: { principal: str }
})

const constraintRuleShape: Shape = sum({
	key: { side: sideShape },
	inclusion: { from: sideShape, to: sideShape },
	tuple: { predicate: ref("expr"), relation: str },
	denial: { violations: ref("relationExpr") },
	firstWriterWinsKey: { relation: str },
	denseSequence: { attribute: str, relation: str, writing: sequenceWritingShape },
	sequence: { member: sideShape, slots: slotsShape, writing: sequenceWritingShape },
	hierarchy: { member: sideShape, root: seq1(str), slots: slotsShape, writing: sequenceWritingShape },
	fold: { end: sideShape, family: str, monoid: oneOf(monoids), step: sideShape },
	counted: { member: sideShape, slots: slotsShape },
	erasableLink: { columns: seq1(str), lockGroup: str, relation: str },
	eraseGuard: { blocker: sideShape, lockGroup: str },
	actionBudget: { lockScope: oneOf(lockScopes), maxGrowth: oneOf(maxGrowths), maxHeapFetches: int, maxIndexSeeks: int, maxMaterializations: int, maxStatements: int, maxTrips: int, maxUnboundedPasses: int, program: str },
	noForeignRoot: { target: foreignRootTargetShape }
})

const constraintShape: Shape = rec({ disclosure: oneOf(disclosures), name: str, rule: constraintRuleShape })

const cspShape: Shape = rec({ baseUri: set(str), baseUriSettings: set(str), connect: set(str), connectSettings: set(str), frame: set(str), frameSettings: set(str), resource: set(str), resourceSettings: set(str) })

const mcpResourceShape: Shape = sum({
	text: { name: str, text: str },
	app: { border: oneOf(borders), csp: cspShape, html: str, name: str }
})

const sqlToolShape: Shape = rec({ audit: str, budget: int, login: str })

const confirmOptionShape: Shape = rec({ title: str, value: str })

const confirmFieldShape: Shape = sum({
	boolean: { description: str, name: str, title: str },
	text: { description: str, name: str, title: str },
	choice: { description: str, name: str, options: seq1(confirmOptionShape), title: str }
})

const confirmShape: Shape = sum({
	none: {},
	elicit: { fields: seq(confirmFieldShape), message: str }
})

const toolUiShape: Shape = sum({
	none: {},
	app: { resource: str, visibility: oneOf(visibilities) },
	viewless: { visibility: oneOf(visibilities) }
})

const toolShape: Shape = rec({ confirm: confirmShape, program: str, title: str, ui: toolUiShape })

const validatorTargetShape: Shape = sum({
	row: {},
	body: { body: str }
})

const routeCacheShape: Shape = sum({
	noStore: {},
	noCache: {},
	privateMaxAge: { seconds: int },
	immutable: {},
	validator: { ifNoneMatchParam: str, matchedField: str, stampField: str, target: validatorTargetShape }
})

const ifMatchShape: Shape = sum({
	none: {},
	param: { name: str }
})

const pathSegmentShape: Shape = sum({
	literal: { text: str },
	param: { name: str }
})

const queryPresenceShape: Shape = sum({
	required: {},
	defaulted: { value: str }
})

const queryParamShape: Shape = rec({ name: str, param: str, presence: queryPresenceShape })

const routeShape: Shape = rec({ cache: routeCacheShape, ifMatch: ifMatchShape, method: oneOf(methods), path: seq1(pathSegmentShape), program: str, query: set(queryParamShape), status: oneOf(successStatuses) })

const endpointShape: Shape = sum({
	mcp: { apps: oneOf(appsModes), description: str, name: str, resources: set(mcpResourceShape), sqlTools: set(sqlToolShape), title: str, tools: set(toolShape) },
	http: { loginRole: str, name: str, principal: str, routes: set1(routeShape) }
})

const enumValuesShape: Shape = sum({
	ordered: { values: seq(str) },
	unordered: { values: set(str) }
})

const enumerationShape: Shape = rec({ name: str, values: enumValuesShape })

const edgeShape: Shape = rec({ from: str, name: str, spawns: seq(ref("spawn")), to: str })

const clockEntryShape: Shape = rec({ param: str, resolution: oneOf(resolutions) })

const conflictShape: Shape = rec({ arm: str, end: oneOf(conflictEnds) })

const commitShape: Shape = sum({
	nothing: {},
	through: { clock: set(clockEntryShape), conflicts: set(conflictShape), updateProgram: str }
})

const flowTypeShape: Shape = sum({
	type: { type: ref("type") },
	values: { values: seq1(str) }
})

const flowAttributeShape: Shape = rec({ name: str, type: flowTypeShape })

const payloadElementShape: Shape = sum({
	value: { type: flowTypeShape },
	tuple: { attributes: set1(flowAttributeShape) }
})

const taggedArmShape: Shape = rec({ attributes: set(flowAttributeShape), tag: str })

const payloadAttributeShape: Shape = sum({
	flat: { name: str, type: flowTypeShape },
	sequence: { element: payloadElementShape, name: str },
	tagged: { arms: seq1(taggedArmShape), name: str }
})

const payloadShape: Shape = rec({ attributes: set(payloadAttributeShape) })

const errorPayloadShape: Shape = sum({
	never: {},
	payload: { payload: payloadShape }
})

const againShape: Shape = sum({
	untilSettled: {},
	once: {}
})

const finishShape: Shape = rec({ commit: commitShape, error: errorPayloadShape, output: payloadShape, reads: set(str), retry: againShape, uses: seq(str), waits: againShape })

const taskGroupShape: Shape = rec({ finish: finishShape, input: payloadShape, name: str, start: seq(ref("spawn")) })

const flowResourceShape: Shape = rec({ name: str, seats: int })

const exclusiveShape: Shape = sum({
	shared: {},
	exclusive: { contended: oneOf(contentions), key: ref("expr") }
})

const preconditionShape: Shape = sum({
	none: {},
	idle: { flows: set1(str) }
})

const rootSourceShape: Shape = sum({
	given: {},
	derived: { key: set1(flowAttributeShape), query: str }
})

const cronFieldShape: Shape = sum({
	every: {},
	at: { values: set1(int) }
})

const cronShape: Shape = rec({ dayOfMonth: cronFieldShape, dayOfWeek: cronFieldShape, hour: cronFieldShape, minute: cronFieldShape, month: cronFieldShape })

const triggerShape: Shape = sum({
	schedule: { cron: cronShape, members: set1(str) },
	commanded: {}
})

const windowShape: Shape = sum({
	always: {},
	utcHours: { closes: int, opens: int }
})

const rootShape: Shape = rec({ exclusive: exclusiveShape, finish: finishShape, input: payloadShape, name: str, precondition: preconditionShape, source: rootSourceShape, start: seq(ref("spawn")), trigger: triggerShape, window: windowShape })

const keyedRowShape: Shape = rec({ key: set1(ref("binding")), relation: str })

const dueShape: Shape = sum({
	spawned: {},
	after: { millis: int },
	at: { attribute: str }
})

const flowRowsShape: Shape = rec({ param: str, sequence: str, tuple: set1(ref("argument")) })

const flowReadShape: Shape = rec({ bind: set(ref("argument")), name: str, query: str, rows: set(flowRowsShape) })

const taskShape: Shape = rec({ awaits: set(keyedRowShape), commit: commitShape, due: dueShape, error: errorPayloadShape, founded: set(keyedRowShape), input: payloadShape, name: str, output: payloadShape, reads: set(flowReadShape), retry: againShape, uses: seq(str), waits: againShape })

const flowShape: Shape = rec({ edges: set(edgeShape), groups: set(taskGroupShape), name: str, pauseHandles: set(str), resources: set(flowResourceShape), roots: set(rootShape), tasks: set(taskShape), writer: str })

const fnReturnsShape: Shape = sum({
	scalar: { type: ref("type") },
	relation: { heading: seq1(ref("attribute")), rows: int }
})

const fnShape: Shape = rec({ args: seq(ref("attribute")), body: str, language: oneOf(languages), name: str, returns: fnReturnsShape, volatility: oneOf(volatilities) })

const lockingShape: Shape = sum({
	keyed: {},
	bulk: { by: seq1(str) }
})

const retentionShape: Shape = sum({
	kept: {},
	erasable: { by: str, identity: str }
})

const lockGroupShape: Shape = rec({ firstInsert: oneOf(firstInserts), key: seq1(ref("attribute")), locking: lockingShape, name: str, retention: retentionShape })

const loginRoleShape: Shape = rec({ connections: int, name: str, principals: set1(str), slaMillis: int })

const policyTuplesShape: Shape = sum({
	admitsWrites: { predicate: ref("expr") },
	all: {},
	where: { predicate: ref("expr") }
})

const policyShape: Shape = rec({ principal: str, relation: str, rows: policyTuplesShape })

const releaseShape: Shape = sum({
	guarded: { relation: str },
	interactive: { relation: str }
})

const scopeThroughShape: Shape = sum({
	claim: {},
	mapping: { relation: str, source: str, target: str }
})

const scopeShape: Shape = rec({ attribute: str, claims: str, refinement: str, through: scopeThroughShape })

const principalShape: Shape = rec({ claims: set(str), hiddenReads: set(str), name: str, opens: set(str), reads: set(str), releases: set(releaseShape), requests: set(str), scopes: set(scopeShape), updates: set(str) })

const psqlLoginShape: Shape = rec({ connections: int, name: str, principals: set1(str), statementTimeoutMillis: int })

const recipientShape: Shape = rec({ installation: str, principal: str })

const publicationShape: Shape = rec({ attributes: set1(str), name: str, recipients: set1(recipientShape), relation: str })

const paramTypeShape: Shape = sum({
	scalar: { type: ref("type") },
	relation: { heading: set1(ref("attribute")) }
})

const paramShape: Shape = rec({ name: str, type: paramTypeShape })

const premiseShape: Shape = sum({
	held: { relation: str },
	none: {}
})

const queryShape: Shape = rec({ body: ref("relationExpr"), cardinality: oneOf(cardinalities), gates: set(ref("expr")), name: str, params: set(paramShape), premise: premiseShape, scans: set(str) })

const checkShape: Shape = sum({
	none: {},
	check: { predicate: ref("expr") }
})

const refinementShape: Shape = rec({ base: ref("type"), check: checkShape, name: str })

const writingShape: Shape = sum({
	caller: {},
	transactionTime: {},
	stamp: {},
	computed: { expr: ref("expr") },
	position: {},
	accumulated: { start: ref("value") }
})

const baseAttributeShape: Shape = rec({ name: str, type: ref("type"), writing: writingShape })

const clockShape: Shape = sum({
	own: {},
	group: { lockGroup: str }
})

const writeModeShape: Shape = sum({
	insertOnly: { clock: clockShape },
	mutable: { lockGroup: str }
})

const derivedKeyShape: Shape = sum({
	inferred: {},
	declared: { attributes: seq1(str) }
})

const importPinShape: Shape = sum({
	sameBundle: {},
	pinnedDigest: { digest: str }
})

const importSourceShape: Shape = rec({ definition: importPinShape, installation: str, publication: str, publicationSchema: str })

const definitionShape: Shape = sum({
	base: { attributes: set1(baseAttributeShape), key: seq1(str), writeMode: writeModeShape },
	derived: { body: ref("relationExpr"), gates: set(ref("expr")), heading: set1(ref("attribute")), key: derivedKeyShape },
	imported: { heading: set1(ref("attribute")), key: seq1(str), source: importSourceShape }
})

const relationShape: Shape = rec({ definition: definitionShape, name: str })

const snapshotBodyShape: Shape = rec({ body: ref("relationExpr"), cardinality: oneOf(cardinalities), name: str, scans: set(str) })

const snapshotShape: Shape = rec({ bodies: set1(snapshotBodyShape), name: str, params: set(paramShape) })

const sumArmShape: Shape = rec({ attributes: set(ref("attribute")), check: checkShape, tag: str })

const sumTypeShape: Shape = rec({ arms: set1(sumArmShape), name: str, tags: str })

const expectedShape: Shape = rec({ arm: str, constraint: str, status: oneOf(expectedStatuses) })

const outcomeArmKindShape: Shape = sum({
	committed: {},
	refused: { polarity: oneOf(armPolarities), status: oneOf(refusalStatuses) },
	unchanged: { polarity: oneOf(armPolarities) }
})

const outcomeArmShape: Shape = rec({ arm: str, body: ref("relationExpr"), form: outcomeArmKindShape })

const readBackShape: Shape = rec({ body: ref("relationExpr"), name: str })

const tuplesShape: Shape = sum({
	param: { name: str },
	let: { name: str },
	expr: { body: ref("relationExpr") }
})

const branchShape: Shape = rec({ guards: set(ref("expr")), tuples: tuplesShape })

const changeTargetShape: Shape = sum({
	relation: { name: str },
	request: { root: str },
	requestSequence: { field: str, root: str }
})

const changeShape: Shape = rec({ branches: set1(branchShape), op: oneOf(changeOps), target: changeTargetShape })

const letShape: Shape = rec({ body: ref("relationExpr"), name: str })

const stratumShape: Shape = rec({ changes: set1(changeShape), lets: seq(letShape) })

const updateProgramShape: Shape = rec({ expected: set(expectedShape), gates: set(ref("expr")), mode: oneOf(programModes), name: str, outcome: seq(outcomeArmShape), params: set(paramShape), reads: set(readBackShape), strata: seq1(stratumShape) })

const watchShape: Shape = rec({ freshnessMillis: int, name: str, query: str })

const schemaShape: Shape = rec({ bases: set(str), claims: set(claimsShape), constraints: set(constraintShape), endpoints: set(endpointShape), enumerations: set(enumerationShape), flows: set(flowShape), functions: set(fnShape), lockGroups: set(lockGroupShape), loginRoles: set(loginRoleShape), name: str, policies: set(policyShape), principals: set(principalShape), psqlLogins: set(psqlLoginShape), publications: set(publicationShape), queries: set(queryShape), refinements: set(refinementShape), relations: set(relationShape), snapshots: set(snapshotShape), sums: set(sumTypeShape), updatePrograms: set(updateProgramShape), watches: set(watchShape) })

const semanticDescShape: Shape = rec({ root: str, schemas: seq1(schemaShape) })

const pgSchemaBindingShape: Shape = rec({ layer: str, pgSchema: str })

const mappedSemanticDescShape: Shape = rec({ pgSchemas: set1(pgSchemaBindingShape), root: str, schemas: seq1(schemaShape) })

const nodeSpanShape: Shape = rec({ column: int, file: int, line: int, node: int })

const exportShape: Shape = sum({
	schema: { export: str, module: str, name: str },
	refinement: { export: str, module: str, name: str },
	enumeration: { export: str, module: str, name: str },
	sum: { export: str, module: str, name: str },
	relation: { export: str, module: str, name: str },
	lockGroup: { export: str, module: str, name: str },
	function: { export: str, module: str, name: str },
	claims: { export: str, module: str, name: str },
	query: { export: str, module: str, name: str },
	updateProgram: { export: str, module: str, name: str },
	principal: { export: str, module: str, name: str },
	loginRole: { export: str, module: str, name: str },
	endpoint: { export: str, module: str, name: str },
	flow: { export: str, module: str, name: str },
	snapshot: { export: str, module: str, name: str }
})

const emitMapShape: Shape = rec({ exports: set(exportShape) })

/** The knots' shapes, by name: every reference resolves here. */
export const shapes: Readonly<Record<ShapeName, Shape>> = {
	type: sum({
		bool: {},
		int2: {},
		int4: {},
		int8: {},
		natural: {},
		float4: {},
		float8: {},
		money: {},
		date: {},
		timestamp: {},
		uuid: {},
		sha256: {},
		inet: {},
		cidr: {},
		numeric: { precision: ref("numericPrecision") },
		text: { bytes: ref("byteBound"), patterns: set(ref("pattern")) },
		range: { endpoint: ref("type") },
		vector: { dimensions: int },
		bytea: { bytes: ref("byteBound"), content: ref("byteContent") },
		search: { configuration: oneOf(searchConfigurations) },
		refinement: { name: str },
		sum: { name: str },
		enum: { name: str, only: ref("enumSubset") },
		set: { enumeration: str },
		pattern: { flags: set(oneOf(matchFlags)) },
		inferred: {}
	}),
	numericPrecision: sum({
		any: {},
		integral: {},
		fixed: { precision: int, scale: int }
	}),
	byteBound: sum({
		unbounded: {},
		atMost: { bytes: int },
		beside: { fields: seq1(ref("type")) }
	}),
	byteContent: sum({
		opaque: {},
		utf8: {}
	}),
	enumSubset: sum({
		every: {},
		some: { values: set1(str) }
	}),
	pattern: rec({ flags: set(oneOf(patternFlags)), source: str }),
	attribute: rec({ name: str, type: ref("type") }),
	value: sum({
		text: { text: str },
		integer: { integer: str },
		decimal: { decimal: str },
		boolean: { boolean: bool },
		typed: { text: str, type: ref("type") }
	}),
	expr: sum({
		attribute: { atom: int, attribute: str },
		outer: { attribute: str },
		param: { name: str },
		claim: { attribute: str, claims: str },
		value: {},
		field: { attribute: str },
		row: { attribute: str },
		input: { attribute: str },
		output: { attribute: str },
		element: {},
		elementAttribute: { attribute: str },
		transactionTime: {},
		literal: { value: ref("value") },
		compute: { args: seq(ref("expr")), fn: oneOf(computeFns) },
		compare: { left: ref("expr"), op: oneOf(compareOps), right: ref("expr") },
		and: { args: set1(ref("expr")) },
		or: { args: set1(ref("expr")) },
		not: { arg: ref("expr") },
		cond: { pred: ref("expr"), whenFalse: ref("expr"), whenTrue: ref("expr") },
		between: { arg: ref("expr"), high: ref("expr"), low: ref("expr") },
		in: { arg: ref("expr"), values: set1(ref("value")) },
		cast: { arg: ref("expr"), to: ref("type") },
		semijoin: { bindings: set(ref("binding")), source: ref("source") },
		antijoin: { bindings: set(ref("binding")), source: ref("source") },
		call: { args: set(ref("argument")), function: str },
		constantAt: { attribute: str, key: seq1(ref("expr")), relation: str },
		constantHas: { key: seq1(ref("expr")), relation: str },
		sumTag: { arg: ref("expr") },
		sumAttribute: { arg: ref("expr"), attribute: str, tag: str },
		sumMake: { attributes: set(ref("argument")), sum: str, tag: str },
		cases: { arms: set1(ref("caseArm")), subject: ref("expr") }
	}),
	binding: rec({ attribute: str, value: ref("expr") }),
	argument: rec({ name: str, value: ref("expr") }),
	rowsArgument: rec({ name: str, value: ref("relationExpr") }),
	caseArm: rec({ tag: str, value: ref("expr") }),
	source: sum({
		relation: { name: str },
		query: { bind: set(ref("argument")), name: str, rows: set(ref("rowsArgument")) },
		relationParam: { name: str },
		let: { name: str },
		self: {},
		call: { args: set(ref("argument")), function: str },
		rest: { prefix: ref("expr"), text: ref("expr") },
		series: { high: ref("expr"), low: ref("expr") },
		split: { separator: str, text: ref("expr") },
		splitLast: { separator: str, text: ref("expr") },
		tokens: { text: ref("expr") },
		added: { relation: str },
		sumArm: { cell: ref("expr"), tag: str },
		request: { root: str },
		requestSequence: { field: str, root: str }
	}),
	relationExpr: sum({
		rules: { arms: set1(ref("rule")) },
		values: { heading: set1(ref("attribute")), tuples: set(seq(ref("value"))) },
		recursive: { base: set1(ref("rule")), heading: set1(ref("attribute")), inductive: set1(ref("rule")) },
		nest: { cardinality: oneOf(cardinalities), child: ref("relationExpr"), input: ref("relationExpr"), name: str },
		order: { by: seq1(ref("ordering")), input: ref("relationExpr") },
		take: { count: ref("count"), input: ref("relationExpr") },
		nearest: { by: str, count: ref("count"), input: ref("relationExpr") },
		page: { by: seq1(ref("ordering")), form: oneOf(pageForms), input: ref("relationExpr") }
	}),
	rule: rec({ atoms: seq(ref("atom")), projection: set1(ref("projected")), selection: set(ref("expr")) }),
	atom: rec({ bindings: set(ref("binding")), source: ref("source") }),
	projected: rec({ head: ref("head"), name: str }),
	head: sum({
		term: { value: ref("expr") },
		count: {},
		countNatural: {},
		aggregate: { arg: ref("expr"), fn: oneOf(aggregateFns) }
	}),
	ordering: rec({ attribute: str, direction: oneOf(directions) }),
	count: sum({
		literal: { count: int },
		param: { name: str }
	}),
	spawn: sum({
		one: { input: set(ref("argument")), target: str },
		each: { input: set(ref("argument")), of: oneOf(spawnOfs), sequence: str, target: str },
		byArm: { arms: set1(ref("armSpawns")), attribute: str }
	}),
	armSpawns: rec({ spawns: seq(ref("spawn")), tag: str })
}

export const descShape: Shape = branch("pgSchemas", mappedSemanticDescShape, semanticDescShape)

export const compileInputShape: Shape = rec({
	format: oneOf([descFormat]),
	version: oneOf([descVersion]),
	description: descShape,
	spans: rec({ files: set(str), spans: seq(nodeSpanShape) }),
	emit: emitMapShape
})
