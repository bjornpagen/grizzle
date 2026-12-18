/** H14 counted families identify the two foreign keys by their complete set of law IDs.
 * The physical columns come from PostgreSQL. No column name pattern identifies a helper.
 */
import { type Json, jsonNull, isArray, isObject } from "#text/json.ts"

const field = (v: Json, key: string) => (isObject(v) ? (v.members.get(key) ?? jsonNull) : jsonNull)
const text = (v: Json, key: string) => {
	const t = field(v, key)
	return typeof t === "string" ? t : undefined
}
const items = (v: Json) => (isArray(v) ? v.items : undefined)

interface V1Step {
	readonly parents: ReadonlyArray<string>
	readonly step: string
	readonly total: string
}

export interface V1Family {
	readonly schema: string
	readonly member: string
	readonly owner: string
	readonly count: string
	readonly keys: ReadonlyArray<string>
	readonly sums: ReadonlyArray<V1Step>
	readonly heads: ReadonlyArray<string>
	readonly links: ReadonlyArray<string>
}

const projection = (v: Json) => {
	const terms = items(field(v, "terms"))
	if (terms === undefined || items(field(field(v, "selection"), "conjuncts"))?.length !== 0) {
		return undefined
	}
	const names: Array<string> = []
	for (const term of terms) {
		const name = text(term, "field")
		if (text(term, "kind") !== "field" || name === undefined) {
			return undefined
		}
		names.push(name)
	}
	return names
}

const foreignKeys = (constraints: Json, table: string, laws: ReadonlySet<string>) => {
	const at = field(constraints, table)
	const names: Array<string> = []
	if (isObject(at)) {
		for (const [name, spec] of at.members) {
			const ids = items(field(spec, "laws"))
			if (
				text(spec, "kind") === "foreignKey" &&
				ids?.length === laws.size &&
				new Set(ids).size === laws.size &&
				ids.every((id) => typeof id === "string" && laws.has(id))
			) {
				names.push(name)
			}
		}
	}
	return names
}

const counted = (
	schema: string,
	tables: ReadonlyMap<string, string>,
	constraints: Json,
	laws: ReadonlyArray<Json>,
	law: Json
): V1Family | undefined => {
	const spec = field(law, "described")
	if (text(spec, "kind") !== "family" || text(spec, "order") !== "counted") {
		return undefined
	}
	const slots = field(spec, "slots")
	const count = text(slots, "count")
	const o = text(slots, "owner")
	const m = text(field(spec, "member"), "relation")
	const id = text(law, "law")
	const keys = projection(field(spec, "member"))
	if (
		o === undefined ||
		m === undefined ||
		count === undefined ||
		id === undefined ||
		keys === undefined ||
		keys.length === 0
	) {
		return undefined
	}
	const owner = tables.get(o)
	const member = tables.get(m)
	if (owner === undefined || member === undefined) {
		return undefined
	}
	const ids = new Set([id])
	const sums: Array<V1Step> = []
	for (const other of laws) {
		const fold = field(other, "described")
		const family = field(fold, "family")
		if (text(family, "owner") !== o || text(family, "count") !== count) {
			continue
		}
		const fid = text(other, "law")
		const input = field(fold, "step")
		const end = field(fold, "end")
		const steps = projection(input)
		const totals = projection(end)
		const step = steps?.[keys.length]
		const total = totals?.[keys.length]
		if (
			fid === undefined ||
			ids.has(fid) ||
			text(fold, "kind") !== "fold" ||
			text(fold, "monoid") !== "sum" ||
			text(input, "relation") !== m ||
			text(end, "relation") !== o ||
			steps?.length !== keys.length + 1 ||
			totals?.length !== keys.length + 1 ||
			step === undefined ||
			total === undefined ||
			!keys.every((k, i) => steps[i] === k)
		) {
			return undefined
		}
		ids.add(fid)
		sums.push({ parents: totals.slice(0, keys.length), step, total })
	}
	return {
		schema,
		member,
		owner,
		count,
		keys,
		sums,
		heads: foreignKeys(constraints, owner, ids),
		links: foreignKeys(constraints, member, ids)
	}
}

/** Unsupported projections and orders confer no evidence. Their plain columns still fail the columns check. */
export const countedFamilies = (
	snapshot: Json,
	levels: ReadonlyArray<Json>,
	tables: ReadonlyArray<{
		readonly schema: string
		readonly table: string
		readonly relation: string
	}>
): ReadonlyArray<V1Family> => {
	const constraints = field(field(snapshot, "constraintToLaw"), "tables")
	const families: Array<V1Family> = []
	for (const level of levels) {
		const schema = text(level, "schema")
		const laws = items(field(level, "laws"))
		if (schema === undefined || laws === undefined) {
			continue
		}
		const physical = new Map<string, string>()
		for (const t of tables) {
			if (t.schema === schema) {
				physical.set(t.relation, t.table)
			}
		}
		for (const law of laws) {
			const family = counted(schema, physical, constraints, laws, law)
			if (family !== undefined) {
				families.push(family)
			}
		}
	}
	return families
}
