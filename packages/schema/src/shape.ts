/**
 * The schema description's shape as data: every node of desc.ts, member by member, each array a set or a
 * sequence. The one statement of the format the reader checks against (wire.ts decodeInput) and the writer
 * normalizes by (wire.ts encodeInput, sortDesc), so the two cannot disagree on a member or on which arrays are sets.
 */

import {
	aggregateFns,
	compareOps,
	callerPatternFlags,
	computeFns,
	declKinds,
	descFormat,
	descVersion,
	patternFlags,
	scalarKinds,
	searchConfigurations
} from "#schema/desc.ts"

export type Shape =
	| { readonly t: "string" }
	| { readonly t: "int" }
	| { readonly t: "bool" }
	| { readonly t: "enum"; readonly values: ReadonlyArray<string | number> }
	| { readonly t: "record"; readonly members: Readonly<Record<string, Shape>> }
	| { readonly t: "sum"; readonly arms: Readonly<Record<string, Readonly<Record<string, Shape>>>> }
	| {
			readonly t: "array"
			readonly order: "set" | "seq"
			readonly nonEmpty: boolean
			readonly of: Shape
	  }
	| { readonly t: "ref"; readonly name: ShapeName }

export type ShapeName = "type" | "expr" | "relationExpr" | "value" | "spawn" | "joinOrder"

const str: Shape = { t: "string" }
const int: Shape = { t: "int" }
const bool: Shape = { t: "bool" }
const oneOf = (values: ReadonlyArray<string | number>): Shape => ({ t: "enum", values })
const rec = (members: Readonly<Record<string, Shape>>): Shape => ({ t: "record", members })
const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({
	t: "sum",
	arms
})
const set = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: false, of })
const set1 = (of: Shape): Shape => ({ t: "array", order: "set", nonEmpty: true, of })
const seq = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: false, of })
const seq1 = (of: Shape): Shape => ({ t: "array", order: "seq", nonEmpty: true, of })
const type: Shape = { t: "ref", name: "type" }
const expr: Shape = { t: "ref", name: "expr" }
const relationExpr: Shape = { t: "ref", name: "relationExpr" }
const value: Shape = { t: "ref", name: "value" }

const attribute = rec({ name: str, type })
const consumerRole = rec({ installation: str, principal: str })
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
	import: { name: str },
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
	type: sum({
		scalar: { type },
		relation: {
			heading: set1(
				rec({
					name: str,
					column: sum({ value: { type }, pattern: { flags: set(oneOf(callerPatternFlags)) } })
				})
			)
		},
		pattern: { flags: set(oneOf(callerPatternFlags)) }
	})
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
const joinOrder: Shape = { t: "ref", name: "joinOrder" }
const adviceTarget = rec({
	alias: str,
	plan: sum({ outermost: {}, subplan: { name: str } })
})
const innerSide = sum({ rel: { target: adviceTarget }, set: { targets: set1(adviceTarget) } })
const qualName = rec({ schema: str, name: str })
const adviceItem = sum({
	joinOrder: { items: seq1(joinOrder) },
	joinMethod: {
		method: oneOf([
			"hashJoin",
			"nestedLoopPlain",
			"nestedLoopMaterialize",
			"nestedLoopMemoize",
			"mergeJoinPlain",
			"mergeJoinMaterialize"
		]),
		inner: innerSide
	},
	indexScan: { target: adviceTarget, index: qualName },
	indexOnlyScan: { target: adviceTarget, index: qualName },
	seqScan: { target: adviceTarget },
	tidScan: { target: adviceTarget },
	semijoinUnique: { inner: innerSide },
	semijoinNonUnique: { inner: innerSide },
	noGather: { target: adviceTarget }
})
const visibility = oneOf(["model", "app", "both"])

/** The recursive nodes, by name. */
export const shapes: Readonly<Record<ShapeName, Shape>> = {
	joinOrder: sum({
		rel: { target: adviceTarget },
		fixed: { items: seq1(joinOrder) },
		free: { targets: set1(adviceTarget) }
	}),
	value: sum({
		text: { text: str },
		integer: { integer: str },
		decimal: { decimal: str },
		boolean: { boolean: bool },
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
	}),
	expr: sum({
		attribute: { atom: int, attribute: str },
		outer: { attribute: str },
		param: { name: str },
		claim: { claims: str, attribute: str },
		value: {},
		field: { attribute: str },
		row: { attribute: str },
		input: { attribute: str },
		output: { attribute: str },
		element: {},
		elementAttribute: { attribute: str },
		transactionTime: {},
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
			writeMode: sum({ insertOnly: {}, mutable: {} }),
			lockGroup: sum({ none: {}, group: { name: str } }),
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
			source: sum({
				token: { at: sum({ payload: {}, claim: { claim: str } }) },
				attested: {},
				membership: { organization: str, roles: set1(rec({ key: str, value: str })) }
			})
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
			expected: set(
				rec({
					arm: str,
					target: sum({ constraint: { name: str }, primaryKey: { relation: str } })
				})
			)
		})
	),
	principals: set(
		rec({
			name: str,
			claims: set(str),
			reads: set(str),
			updates: set(str),
			releases: set(rec({ relation: str, kind: oneOf(["guarded", "interactive"]) })),
			hiddenReads: set(str),
			gates: set(rec({ program: str, gate: str }))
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
				resource: rec({ uri: str, scopes: set1(str) }),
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
	),
	gates: set(rec({ name: str, predicate: expr })),
	exports: set(rec({ name: str, relation: str, roles: set1(consumerRole) })),
	imports: set(rec({ name: str, installation: str, export: str, heading: set1(attribute) }))
})

export const descShape: Shape = rec({ root: str, schemas: seq1(schema) })

const generation = rec({
	number: int,
	exports: set(
		rec({
			layer: str,
			name: str,
			heading: set1(attribute),
			keys: set(set1(str)),
			roles: set1(consumerRole),
			definition: str,
			monotone: bool,
			imports: set(rec({ installation: str, export: str })),
			advice: seq(adviceItem)
		})
	)
})

export const compileInputShape: Shape = rec({
	format: oneOf([descFormat]),
	version: oneOf([descVersion]),
	installation: str,
	description: descShape,
	spans: rec({
		files: set(str),
		spans: seq(rec({ node: int, file: int, line: int, column: int }))
	}),
	emit: rec({ exports: set(rec({ kind: oneOf(declKinds), name: str, module: str, export: str })) }),
	interfaces: set(
		rec({
			format: oneOf(["grizzle.interface"]),
			version: oneOf([1]),
			installation: str,
			window: sum({
				settled: { current: generation },
				transition: { prev: generation, next: generation }
			})
		})
	)
})
