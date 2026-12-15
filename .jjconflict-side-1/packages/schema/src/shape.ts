/**
 * The schema description's shape as data: every node of desc.ts, member by member, each array a set or a
 * sequence. The one statement of the format the reader checks against (wire.ts decodeInput) and the writer
 * normalizes by (wire.ts encodeInput, sortDesc), so the two cannot disagree on a member or on which arrays are sets.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */

import {
	aggregateFns,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	compareOps,
	computeFns,
	declKinds,
	descFormat,
	descVersion,
	patternFlags,
	scalarKinds,
	searchConfigurations
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	appsModes,
	borders,
	cardinalities,
	changeOps,
	compareOps,
	computeFns,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
	conflictEnds,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	contentions,
	descFormat,
	descVersion,
	directions,
	disclosures,
	firstInserts,
	languages,
	matchFlags,
	methods,
	monoids,
	pageForms,
	patternFlags,
	programModes,
	resolutions,
	searchConfigurations,
	spawnOfs,
	visibilities,
	volatilities
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
} from "#schema/desc.ts"

export type Shape =
	| { readonly t: "string" }
	| { readonly t: "int" }
	| { readonly t: "bool" }
	| { readonly t: "enum"; readonly values: ReadonlyArray<string | number> }
	| { readonly t: "record"; readonly members: Readonly<Record<string, Shape>> }
	| { readonly t: "sum"; readonly arms: Readonly<Record<string, Readonly<Record<string, Shape>>>> }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| {
			readonly t: "array"
			readonly order: "set" | "seq"
			readonly nonEmpty: boolean
			readonly of: Shape
	  }
	| { readonly t: "ref"; readonly name: ShapeName }

export type ShapeName = "type" | "expr" | "relationExpr" | "value" | "spawn"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly t: "array"; readonly order: "set" | "seq"; readonly nonEmpty: boolean; readonly of: Shape }
	| { readonly t: "ref"; readonly name: ShapeName }

/** The knots' names: each recursive node of the description (Grizzle.Desc.Wire.Knot), its shape in `shapes`. */
export type ShapeName = "type" | "numericPrecision" | "byteBound" | "byteContent" | "enumSubset" | "pattern" | "attribute" | "value" | "expr" | "binding" | "argument" | "rowsArgument" | "caseArm" | "source" | "relationExpr" | "rule" | "atom" | "projected" | "head" | "ordering" | "count" | "spawn" | "armSpawns"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const str: Shape = { t: "string" }
const int: Shape = { t: "int" }
const bool: Shape = { t: "bool" }
const oneOf = (values: ReadonlyArray<string | number>): Shape => ({ t: "enum", values })
const rec = (members: Readonly<Record<string, Shape>>): Shape => ({ t: "record", members })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({
	t: "sum",
	arms
})
=======
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: "sum", arms })
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: "sum", arms })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: "sum", arms })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: "sum", arms })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const set = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: false, of })
const set1 = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: true, of })
const seq = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: false, of })
const seq1 = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: true, of })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const type: Shape = { t: "ref", name: "type" }
const expr: Shape = { t: "ref", name: "expr" }
const relationExpr: Shape = { t: "ref", name: "relationExpr" }
const value: Shape = { t: "ref", name: "value" }

const attribute = rec({ name: str, type })
const check = sum({ none: {}, check: { predicate: expr } })
const binding = rec({ attribute: str, value: expr })
const argument = rec({ name: str, value: expr })
const side = rec({
	relation: str,
	terms: seq1(sum({ attribute: { attribute: str }, overlap: { attribute: str } })),
	where: set(expr)
})
const slots = rec({ owner: str, count: str })
const count = sum({ literal: { count: int }, param: { name: str } })
const ordering = rec({ attribute: str, direction: oneOf(["asc", "desc"]) })
const source = sum({
	relation: { name: str },
	query: { name: str, bind: set(argument) },
	relationParam: { name: str },
	self: {},
	call: { function: str, args: set(argument) }
})
const atom = rec({ source, bindings: set(binding) })
const head = sum({
	term: { value: expr },
	count: {},
	aggregate: { fn: oneOf(aggregateFns), arg: expr }
})
const rule = rec({
	atoms: seq(atom),
	selection: set(expr),
	projection: set1(rec({ name: str, head }))
})
const param = rec({
	name: str,
	type: sum({ scalar: { type }, relation: { heading: set1(attribute) }, pattern: {} })
})
const policyTuples = sum({ all: {}, where: { predicate: expr } })
const flowType = sum({ type: { type }, values: { values: seq1(str) } })
const flowAttribute = rec({ name: str, type: flowType })
const payload = rec({
	attributes: set(
		sum({
			flat: { name: str, type: flowType },
			sequence: {
				name: str,
				element: sum({ value: { type: flowType }, tuple: { attributes: set1(flowAttribute) } })
			},
			tagged: { name: str, arms: seq1(rec({ tag: str, attributes: set(flowAttribute) })) }
		})
	)
})
const errorPayload = sum({ never: {}, payload: { payload } })
const again = sum({ untilSettled: {}, once: {} })
const commit = sum({
	nothing: {},
	through: {
		updateProgram: str,
		clock: set(rec({ param: str, resolution: oneOf(["millis", "micros"]) }))
	}
})
const finish = rec({
	reads: set(str),
	output: payload,
	error: errorPayload,
	uses: seq(str),
	retry: again,
	waits: again,
	commit
})
const cronField = sum({ every: {}, at: { values: set1(int) } })
const spawnShape: Shape = { t: "ref", name: "spawn" }
const visibility = oneOf(["model", "app", "both"])

/** The recursive nodes, by name. */
export const shapes: Readonly<Record<ShapeName, Shape>> = {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	pred: { attribute: str }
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
	counted: { member: sideShape, slots: slotsShape }
})

const constraintShape: Shape = rec({ disclosure: oneOf(disclosures), name: str, rule: constraintRuleShape })

const cspShape: Shape = rec({ baseUri: set(str), connect: set(str), frame: set(str), resource: set(str) })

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

const pathSegmentShape: Shape = sum({
	literal: { text: str },
	param: { name: str }
})

const routeShape: Shape = rec({ method: oneOf(methods), path: seq1(pathSegmentShape), program: str })

const endpointShape: Shape = sum({
	mcp: { apps: oneOf(appsModes), description: str, name: str, resources: set(mcpResourceShape), sqlTools: set(sqlToolShape), title: str, tools: set1(toolShape) },
	http: { loginRole: str, name: str, principal: str, routes: set1(routeShape) }
})

const enumValuesShape: Shape = sum({
	ordered: { values: seq1(str) },
	unordered: { values: set1(str) }
})

const enumerationShape: Shape = rec({ name: str, values: enumValuesShape })

const edgeShape: Shape = rec({ from: str, name: str, spawns: seq(ref("spawn")), to: str })

const clockEntryShape: Shape = rec({ param: str, resolution: oneOf(resolutions) })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
const commitShape: Shape = sum({
	nothing: {},
	through: { clock: set(clockEntryShape), updateProgram: str }
=======
const conflictShape: Shape = rec({ arm: str, end: oneOf(conflictEnds) })

const commitShape: Shape = sum({
	nothing: {},
	through: { clock: set(clockEntryShape), conflicts: set(conflictShape), updateProgram: str }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

const psqlLoginShape: Shape = rec({ connections: int, name: str, principals: set1(str) })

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

const expectedShape: Shape = rec({ arm: str, constraint: str })

const outcomeArmShape: Shape = rec({ arm: str, body: ref("relationExpr") })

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const updateProgramShape: Shape = rec({ expected: set(expectedShape), gates: set(ref("expr")), mode: oneOf(programModes), name: str, outcome: seq(outcomeArmShape), params: set(paramShape), reads: set(readBackShape), scans: set(str), strata: seq1(stratumShape) })
=======
const updateProgramShape: Shape = rec({ expected: set(expectedShape), gates: set(ref("expr")), mode: oneOf(programModes), name: str, outcome: seq(outcomeArmShape), params: set(paramShape), reads: set(readBackShape), strata: seq1(stratumShape) })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const updateProgramShape: Shape = rec({ expected: set(expectedShape), gates: set(ref("expr")), mode: oneOf(programModes), name: str, outcome: seq(outcomeArmShape), params: set(paramShape), reads: set(readBackShape), strata: seq1(stratumShape) })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const updateProgramShape: Shape = rec({ expected: set(expectedShape), gates: set(ref("expr")), mode: oneOf(programModes), name: str, outcome: seq(outcomeArmShape), params: set(paramShape), reads: set(readBackShape), strata: seq1(stratumShape) })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const watchShape: Shape = rec({ freshnessMillis: int, name: str, query: str })

const schemaShape: Shape = rec({ bases: set(str), claims: set(claimsShape), constraints: set(constraintShape), endpoints: set(endpointShape), enumerations: set(enumerationShape), flows: set(flowShape), functions: set(fnShape), lockGroups: set(lockGroupShape), loginRoles: set(loginRoleShape), name: str, policies: set(policyShape), principals: set(principalShape), psqlLogins: set(psqlLoginShape), publications: set(publicationShape), queries: set(queryShape), refinements: set(refinementShape), relations: set(relationShape), snapshots: set(snapshotShape), sums: set(sumTypeShape), updatePrograms: set(updateProgramShape), watches: set(watchShape) })

const semanticDescShape: Shape = rec({ root: str, schemas: seq1(schemaShape) })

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	value: sum({
		text: { text: str },
		integer: { integer: str },
		decimal: { decimal: str },
		boolean: { boolean: bool },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		typed: { type, text: str }
	}),
	type: sum({
		...Object.fromEntries(scalarKinds.map((k) => [k, {}])),
		numeric: { precision: sum({ any: {}, integral: {}, fixed: { precision: int, scale: int } }) },
		text: {
			patterns: set(rec({ source: str, flags: set(oneOf(patternFlags)) })),
			bytes: sum({ unbounded: {}, atMost: { bytes: int } })
		},
		bytea: {
			bytes: sum({ unbounded: {}, atMost: { bytes: int } }),
			content: sum({ opaque: {}, utf8: {} })
		},
		range: { endpoint: type },
		vector: { dimensions: int },
		search: { configuration: oneOf(searchConfigurations) },
		refinement: { name: str },
		sum: { name: str },
		enum: { name: str, only: sum({ every: {}, some: { values: set1(str) } }) },
		set: { enumeration: str }
=======
		typed: { text: str, type: ref("type") }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		typed: { text: str, type: ref("type") }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		typed: { text: str, type: ref("type") }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		typed: { text: str, type: ref("type") }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	expr: sum({
		attribute: { atom: int, attribute: str },
		outer: { attribute: str },
		param: { name: str },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		claim: { claims: str, attribute: str },
=======
		claim: { attribute: str, claims: str },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		claim: { attribute: str, claims: str },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		claim: { attribute: str, claims: str },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		claim: { attribute: str, claims: str },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		value: {},
		field: { attribute: str },
		row: { attribute: str },
		input: { attribute: str },
		output: { attribute: str },
		element: {},
		elementAttribute: { attribute: str },
		transactionTime: {},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		literal: { value },
		compute: { fn: oneOf(computeFns), args: seq(expr) },
		compare: { op: oneOf(compareOps), left: expr, right: expr },
		and: { args: set1(expr) },
		or: { args: set1(expr) },
		not: { arg: expr },
		cond: { pred: expr, whenTrue: expr, whenFalse: expr },
		between: { arg: expr, low: expr, high: expr },
		in: { arg: expr, values: set1(value) },
		cast: { to: type, arg: expr },
		semijoin: { source, bindings: set(binding) },
		antijoin: { source, bindings: set(binding) },
		call: { function: str, args: set(argument) },
		constantAt: { relation: str, attribute: str, key: seq1(expr) },
		constantHas: { relation: str, key: seq1(expr) },
		sumTag: { arg: expr },
		sumAttribute: { arg: expr, tag: str, attribute: str },
		sumMake: { sum: str, tag: str, attributes: set(argument) },
		cases: { subject: expr, arms: set1(rec({ tag: str, value: expr })) }
	}),
	spawn: sum({
		one: { target: str, input: set(argument) },
		each: { of: oneOf(["input", "output"]), sequence: str, target: str, input: set(argument) },
		byArm: { attribute: str, arms: set1(rec({ tag: str, spawns: seq(spawnShape) })) }
	}),
	relationExpr: sum({
		rules: { arms: set1(rule) },
		values: { heading: set1(attribute), tuples: set(seq(value)) },
		recursive: { heading: set1(attribute), base: set1(rule), inductive: set1(rule) },
		nest: {
			input: relationExpr,
			name: str,
			cardinality: oneOf(["many", "one"]),
			child: relationExpr
		},
		order: { input: relationExpr, by: seq1(ordering) },
		take: { input: relationExpr, count },
		nearest: { input: relationExpr, by: str, count },
		page: {
			input: relationExpr,
			by: seq1(ordering),
			form: oneOf(["keyset", "bidirectional", "positioned"])
		}
	})
}

const relation = rec({
	name: str,
	key: seq1(str),
	definition: sum({
		base: {
			writeMode: sum({ insertOnly: {}, mutable: { lockGroup: str } }),
			attributes: set1(
				rec({
					name: str,
					type,
					writing: sum({
						caller: {},
						transactionTime: {},
						computed: { expr },
						position: { order: sum({ unordered: {}, by: { attribute: str } }) }
					})
				})
			)
		},
		derived: { heading: set1(attribute), body: relationExpr }
	})
})

const constraint = rec({
	name: str,
	disclosure: oneOf(["hidden", "disclosed"]),
	rule: sum({
		key: { side },
		inclusion: { from: side, to: side },
		tuple: { relation: str, predicate: expr },
		denial: { violations: relationExpr },
		firstWriterWinsKey: { relation: str },
		denseSequence: { relation: str, attribute: str },
		sequence: { member: side, slots },
		hierarchy: { member: side, slots, root: seq1(str) }
	})
})

const schema = rec({
	name: str,
	bases: set(str),
	refinements: set(rec({ name: str, base: type, check })),
	enumerations: set(
		rec({
			name: str,
			values: sum({ ordered: { values: seq1(str) }, unordered: { values: set1(str) } })
		})
	),
	sums: set(rec({ name: str, arms: seq1(rec({ tag: str, attributes: set(attribute), check })) })),
	relations: set(relation),
	constraints: set(constraint),
	lockGroups: set(
		rec({
			name: str,
			key: seq1(attribute),
			firstInsert: oneOf(["writeOnce", "any"]),
			locking: oneOf(["keyed", "bulk"])
		})
	),
	functions: set(
		rec({
			name: str,
			args: seq(attribute),
			returns: sum({
				scalar: { type },
				relation: { heading: seq1(attribute), rows: int }
			}),
			language: oneOf(["sql", "plpgsql"]),
			volatility: oneOf(["immutable", "stable", "volatile"]),
			body: str
		})
	),
	claims: set(
		rec({
			name: str,
			attributes: set1(attribute),
			source: sum({ token: { at: sum({ payload: {}, claim: { claim: str } }) }, attested: {} })
		})
	),
	policies: set(
		rec({
			principal: str,
			relation: str,
			rule: sum({
				read: { attributes: set1(str), using: policyTuples },
				insert: { check: policyTuples },
				update: { attributes: set1(str), using: policyTuples, check: policyTuples },
				delete: { using: policyTuples }
			})
		})
	),
	queries: set(
		rec({ name: str, cardinality: oneOf(["many", "one"]), params: set(param), body: relationExpr })
	),
	updatePrograms: set(
		rec({
			name: str,
			mode: oneOf(["call", "load"]),
			params: set(param),
			changes: set1(
				rec({
					op: oneOf(["insert", "put", "update", "delete"]),
					relation: str,
					tuples: sum({ param: { name: str }, expr: { body: relationExpr } }),
					guards: set(expr)
				})
			),
			reads: set(rec({ name: str, body: relationExpr })),
			expected: set(rec({ arm: str, constraint: str }))
		})
	),
	principals: set(
		rec({
			name: str,
			claims: set(str),
			reads: set(str),
			updates: set(str),
			releases: set(rec({ relation: str, kind: oneOf(["guarded", "interactive"]) })),
			hiddenReads: set(str)
		})
	),
	loginRoles: set(rec({ name: str, principals: set1(str), connections: int, slaMillis: int })),
	endpoints: set(
		sum({
			mcp: {
				name: str,
				title: str,
				loginRole: str,
				principal: str,
				description: str,
				apps: oneOf(["reads", "readsAndWrites"]),
				tools: set1(
					rec({
						program: str,
						title: str,
						confirm: sum({
							none: {},
							elicit: {
								message: str,
								fields: seq(
									sum({
										boolean: { name: str, title: str, description: str },
										text: { name: str, title: str, description: str },
										choice: {
											name: str,
											title: str,
											description: str,
											options: seq1(rec({ value: str, title: str }))
										}
									})
								)
							}
						}),
						ui: sum({ none: {}, app: { resource: str, visibility }, viewless: { visibility } })
					})
				),
				resources: set(
					sum({
						text: { name: str, text: str },
						app: {
							name: str,
							html: str,
							csp: rec({
								connect: set(str),
								resource: set(str),
								frame: set(str),
								baseUri: set(str)
							}),
							border: oneOf(["prefers", "none"])
						}
					})
				)
			},
			http: {
				name: str,
				loginRole: str,
				principal: str,
				routes: set1(rec({ method: oneOf(["GET", "POST"]), path: str, program: str }))
			}
		})
	),
	flows: set(
		rec({
			name: str,
			writer: str,
			tasks: set(
				rec({
					name: str,
					input: payload,
					output: payload,
					error: errorPayload,
					reads: set(rec({ name: str, query: str, bind: set(argument) })),
					awaits: set(rec({ relation: str, key: set1(binding) })),
					uses: seq(str),
					retry: again,
					waits: again,
					due: sum({ spawned: {}, after: { millis: int }, at: { attribute: str } }),
					commit
				})
			),
			groups: set(rec({ name: str, input: payload, start: seq(spawnShape), finish })),
			roots: set(
				rec({
					name: str,
					trigger: sum({
						schedule: {
							cron: rec({
								minute: cronField,
								hour: cronField,
								dayOfMonth: cronField,
								month: cronField,
								dayOfWeek: cronField
							}),
							members: set1(str)
						},
						operator: {},
						app: {}
					}),
					source: sum({ given: {}, derived: { key: set1(flowAttribute), query: str } }),
					input: payload,
					start: seq(spawnShape),
					finish,
					exclusive: sum({
						shared: {},
						exclusive: { key: expr, contended: oneOf(["skip", "wait"]) }
					}),
					window: sum({ always: {}, utcHours: { opens: int, closes: int } }),
					precondition: sum({ none: {}, idle: { flows: set1(str) } })
				})
			),
			edges: set(rec({ name: str, from: str, to: str, spawns: seq(spawnShape) })),
			resources: set(rec({ name: str, seats: int })),
			pauseHandles: set(str)
		})
	)
})

export const descShape: Shape = rec({ root: str, schemas: seq1(schema) })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

export const descShape: Shape = semanticDescShape
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const compileInputShape: Shape = rec({
	format: oneOf([descFormat]),
	version: oneOf([descVersion]),
	description: descShape,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	spans: rec({
		files: set(str),
		spans: seq(rec({ node: int, file: int, line: int, column: int }))
	}),
	emit: rec({ exports: set(rec({ kind: oneOf(declKinds), name: str, module: str, export: str })) })
=======
	spans: rec({ files: set(str), spans: seq(nodeSpanShape) }),
	emit: emitMapShape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	spans: rec({ files: set(str), spans: seq(nodeSpanShape) }),
	emit: emitMapShape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	spans: rec({ files: set(str), spans: seq(nodeSpanShape) }),
	emit: emitMapShape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	spans: rec({ files: set(str), spans: seq(nodeSpanShape) }),
	emit: emitMapShape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})
