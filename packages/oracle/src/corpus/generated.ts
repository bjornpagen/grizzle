import { Array as Arr } from "effect"
import { type Choices, choices } from "#oracle/choice.ts"

/**
 * Generated schemas, the fuzzing corpus: a program of v1's public API drawn from a seed's choice stream, so a seed is
 * its program and a failing seed replays. Each program is a schema of base relations (each of one to five fields,
 * keyed by its first one or two), an inclusion of one relation's key in another's fields now and then, a role
 * reading and writing all of it, and per relation a read of all its rows, a read by a parameter, a join of two
 * relations on a key where they share a field type, and an insert; each a program of one login.
 */

/** A field type a generated relation draws from, as v1's API spells it, and whether it may be a key's. */
const fieldTypes = [
	{ spelling: "Name", key: true },
	{ spelling: "g.int4", key: true },
	{ spelling: "g.int8", key: true },
	{ spelling: "g.natural", key: true },
	{ spelling: "g.bool", key: false },
	{ spelling: "Text", key: false }
] as const

type FieldType = (typeof fieldTypes)[number]

interface Field {
	readonly name: string
	readonly type: FieldType
}

interface Relation {
	readonly name: string
	readonly fields: readonly [Field, ...ReadonlyArray<Field>]
	readonly key: number
}

/**
 * How many base relations a generated schema holds at most, and fields a relation: enough for joins and inclusions
 * among several relations, few enough that a program compiles in seconds.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit relations; fields per relation
 * @scope one generated program
 */
const mostRelations = 4
const mostFields = 5

/** The field types a key may hold: every type but a boolean and a free text. */
const keyTypes: readonly [FieldType, ...ReadonlyArray<FieldType>] = [
	fieldTypes[0],
	fieldTypes[1],
	fieldTypes[2],
	fieldTypes[3]
]
const allTypes: readonly [FieldType, ...ReadonlyArray<FieldType>] = fieldTypes

const relationOf = (index: number, stream: Choices): Relation => {
	const count = 1 + stream.below(mostFields)
	const key = Math.min(count, 1 + stream.below(2))
	const fields = Array.from({ length: count }, (_unused, at): Field => ({
		name: `f${String(index)}_${String(at)}`,
		type: stream.pick(at < key ? keyTypes : allTypes)
	}))
	const first: Field = fields[0] ?? { name: `f${String(index)}_0`, type: fieldTypes[0] }
	return { name: `R${String(index)}`, fields: [first, ...fields.slice(1)], key }
}

/** A relation's fields as a destructuring and a match object, each its own name. */
const namesOf = (relation: Relation): string =>
	Arr.join(
		Arr.map(relation.fields, (f) => f.name),
		", "
	)

/** The text of the program a seed draws. */
export const generatedProgramText = (seed: number): string => {
	const stream = choices(seed)
	const count = 1 + stream.below(mostRelations)
	const relations = Array.from({ length: count }, (_unused, index) => relationOf(index, stream))
	const declarations = Arr.map(relations, (relation) => {
		const fields = Arr.join(
			Arr.map(relation.fields, (f) => `${f.name}: ${f.type.spelling}`),
			", "
		)
		const key = Arr.join(
			Arr.map(relation.fields.slice(0, relation.key), (f) => `"${f.name}"`),
			", "
		)
		return `export const ${relation.name} = g.relation("${relation.name}", { ${fields} }, [${key}])`
	})
	const reads = Arr.flatMap(relations, (relation) => {
		const all = `export const all${relation.name} = g.query(Fuzz).rule((r) => {
	const { ${namesOf(relation)} } = g.v(${relation.name}, "x")
	return r.match(${relation.name}, { ${namesOf(relation)} }).find({ ${namesOf(relation)} })
})`
		const lead = relation.fields[0]
		const byKey = `export const by${relation.name} = g.query(Fuzz).rule((r) => {
	const { ${namesOf(relation)} } = g.v(${relation.name}, "x")
	return r
		.match(${relation.name}, { ${namesOf(relation)} })
		.where(g.Logic.eq(${lead.name}, g.param("p", ${lead.type.spelling})))
		.find({ ${namesOf(relation)} })
})`
		return [all, byKey]
	})
	const joins: ReadonlyArray<{ readonly name: string; readonly text: string }> = Arr.flatMap(
		relations,
		(left) =>
			Arr.flatMap(relations, (right) => {
				const lead = right.fields[0]
				const shared = Arr.findFirst(left.fields, (f) => f.type.spelling === lead.type.spelling)
				if (left.name === right.name || shared._tag === "None" || !stream.chance(1, 2)) {
					return []
				}
				const leftNames = namesOf(left)
				const rightOthers = Arr.map(right.fields.slice(1), (f) => `${f.name}: ${f.name}`)
				const name = `join${left.name}${right.name}`
				return [
					{
						name,
						text: `export const ${name} = g.query(Fuzz).rule((r) => {
	const { ${leftNames} } = g.v(${left.name}, "l")
	const { ${Arr.join(
		Arr.map(right.fields.slice(1), (f) => f.name),
		", "
	)} } = g.v(${right.name}, "r")
	return r
		.match(${left.name}, { ${leftNames} })
		.match(${right.name}, { ${Arr.join([`${lead.name}: ${shared.value.name}`, ...rightOthers], ", ")} })
		.find({ ${Arr.join([...Arr.map(left.fields, (f) => f.name), ...Arr.map(right.fields.slice(1), (f) => f.name)], ", ")} })
})`
					}
				]
			})
	)
	const inserts = Arr.map(
		relations,
		(relation) =>
			`export const insert${relation.name} = g.ChangeSet.empty(Fuzz).insert(${relation.name}, [])`
	)
	const programs = [
		...Arr.flatMap(relations, (relation) => [
			`all${relation.name}: g.answered(all${relation.name})`,
			`by${relation.name}: g.answered(by${relation.name})`,
			`insert${relation.name}`
		]),
		...Arr.map(joins, (join) => `${join.name}: g.answered(${join.name})`)
	]
	return `import * as g from "@bjornpagen/grizzle"
import { Effect } from "effect"

const Name = g.str.regex("^[a-z][a-z0-9_]{0,15}$")
const Text = g.str.regex("^.{0,40}$", "su")

${Arr.join(declarations, "\n")}

export const Fuzz = g.schema("Fuzz", [${Arr.join(
		Arr.map(relations, (r) => r.name),
		", "
	)}], [])

export const Writer = g.role(Fuzz, "writer", g.wholeEntriesOf(Fuzz), {
	writes: { ${Arr.join(
		Arr.map(relations, (r) => `${r.name}: "insert"`),
		", "
	)} },
	contexts: [],
	scope: {}
})

${Arr.join(reads, "\n\n")}

${Arr.join(
	Arr.map(joins, (join) => join.text),
	"\n\n"
)}

${Arr.join(inserts, "\n")}

export const App = g.login(Fuzz, "app", [Writer], {
	connections: 4,
	sla: { millis: 60_000 },
	workload: [g.workload(Writer, { ${Arr.join(programs, ", ")} })]
})

export default g.defineConfig({
	installations: () => Promise.resolve({ schemas: [Fuzz], logins: [App] }),
	migrations: "migrations",
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	connection: Effect.die("the oracle's database tier gives each database's connection")
})
`
}
