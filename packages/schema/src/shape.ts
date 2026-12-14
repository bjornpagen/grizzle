/**
 * The schema description's shape as data: every node of desc.ts, member by member, each array a set or a
 * sequence. The one statement of the format the reader checks against (wire.ts decodeInput) and the writer
 * normalizes by (wire.ts encodeInput, sortDesc), so the two cannot disagree on a member or on which arrays are sets.
 */

import {
	aggregateFns,
	cardinalities,
	compareOps,
	computeFns,
	declKinds,
	descFormat,
	descVersion,
	matchFlags,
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

export type ShapeName = "type" | "expr" | "relationExpr" | "value" | "spawn"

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
const check = sum({ none: {}, check: { predicate: expr } })
const binding = rec({ attribute: str, value: expr })
const argument = rec({ name: str, value: expr })
const side = rec({
	relation: str,
	terms: seq1(
		sum({ attribute: { attribute: str }, overlap: { attribute: str }, pred: { attribute: str } })
	),
	where: set(expr)
})
const slots = rec({ owner: str, count: str })
const count = sum({ literal: { count: int }, param: { name: str } })
const ordering = rec({ attribute: str, direction: oneOf(["asc", "desc"]) })
const source = sum({
	relation: { name: str },
	query: {
		name: str,
		bind: set(argument),
		rows: set(rec({ name: str, value: relationExpr }))
	},
	relationParam: { name: str },
	let: { name: str },
	added: { relation: str },
	self: {},
	call: { function: str, args: set(argument) },
	rest: { text: expr, prefix: expr },
	split: { text: expr, separator: str },
	splitLast: { text: expr, separator: str },
	tokens: { text: expr },
	series: { low: expr, high: expr }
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
	type: sum({ scalar: { type }, relation: { heading: set1(attribute) } })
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
		set: { enumeration: str },
		pattern: { flags: set(oneOf(matchFlags)) }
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
			cardinality: oneOf(cardinalities),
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
	definition: sum({
		base: {
			key: seq1(str),
			writeMode: sum({
				insertOnly: { clock: sum({ own: {}, group: { lockGroup: str } }) },
				mutable: { lockGroup: str }
			}),
			attributes: set1(
				rec({
					name: str,
					type,
					writing: sum({
						caller: {},
						transactionTime: {},
						stamp: {},
						computed: { expr },
						position: {},
						accumulated: { start: value }
					})
				})
			)
		},
		derived: {
			key: sum({ inferred: {}, declared: { attributes: seq1(str) } }),
			heading: set1(attribute),
			body: relationExpr,
			gates: set(expr)
		},
		imported: {
			key: seq1(str),
			source: rec({ definition: str, installation: str, publicationSchema: str, publication: str }),
			heading: set1(attribute)
		}
	})
})

const sequenceWriting = sum({
	caller: {},
	position: { order: sum({ unordered: {}, by: { attribute: str } }) }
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
		denseSequence: { relation: str, attribute: str, writing: sequenceWriting },
		sequence: { member: side, slots, writing: sequenceWriting },
		hierarchy: { member: side, slots, root: seq1(str), writing: sequenceWriting },
		fold: { family: str, monoid: oneOf(["count", "sum", "max"]), step: side, end: side },
		counted: { member: side, slots }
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
	sums: set(
		rec({ name: str, tags: str, arms: set1(rec({ tag: str, attributes: set(attribute), check })) })
	),
	relations: set(relation),
	constraints: set(constraint),
	lockGroups: set(
		rec({
			name: str,
			key: seq1(attribute),
			firstInsert: oneOf(["writeOnce", "any"]),
			locking: oneOf(["keyed", "bulk"]),
			retention: sum({ kept: {}, erasable: { identity: str, by: str } })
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
		rec({
			name: str,
			cardinality: oneOf(cardinalities),
			params: set(param),
			body: relationExpr,
			gates: set(expr),
			scans: set(str),
			premise: sum({ held: { relation: str }, none: {} })
		})
	),
	snapshots: set(
		rec({
			name: str,
			params: set(param),
			bodies: set1(rec({ name: str, cardinality: oneOf(cardinalities), body: relationExpr }))
		})
	),
	updatePrograms: set(
		rec({
			name: str,
			mode: oneOf(["call", "load"]),
			params: set(param),
			strata: seq1(
				rec({
					lets: seq(rec({ name: str, body: relationExpr })),
					changes: set1(
						rec({
							op: oneOf(["insert", "put", "update", "delete"]),
							relation: str,
							branches: set1(
								rec({
									tuples: sum({
										param: { name: str },
										let: { name: str },
										expr: { body: relationExpr }
									}),
									guards: set(expr)
								})
							)
						})
					)
				})
			),
			reads: set(rec({ name: str, body: relationExpr })),
			expected: set(rec({ arm: str, constraint: str })),
			gates: set(expr),
			scans: set(str)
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
	psqlLogins: set(rec({ name: str, principals: set1(str), connections: int })),
	publications: set(
		rec({
			name: str,
			relation: str,
			attributes: set1(str),
			recipients: set1(rec({ installation: str, principal: str }))
		})
	),
	watches: set(rec({ name: str, query: str, freshnessMillis: int })),
	endpoints: set(
		sum({
			mcp: {
				name: str,
				title: str,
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
				sqlTools: set(rec({ login: str, budget: int, audit: str })),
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
				routes: set1(
					rec({
						method: oneOf(["GET", "POST"]),
						path: seq1(sum({ literal: { text: str }, param: { name: str } })),
						program: str
					})
				)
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

export const compileInputShape: Shape = rec({
	format: oneOf([descFormat]),
	version: oneOf([descVersion]),
	description: descShape,
	spans: rec({
		files: set(str),
		spans: seq(rec({ node: int, file: int, line: int, column: int }))
	}),
	emit: rec({ exports: set(rec({ kind: oneOf(declKinds), name: str, module: str, export: str })) })
})
