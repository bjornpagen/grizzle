/**
 * The stages of a write's relation inputs: every call delivers its inputs by copying their rows into temporary tables,
 * never by binding them as arrays. Each input of the write is copied once a call, into its stage, right before the first
 * statement that reads it, and every statement that reads it reads that stage (sql/ast.ts ArraysSource `input`): a
 * statement's placeholders are its scalars alone, its input arrays' placeholders gone, each other numbered again in
 * order.
 *
 * An input is a declared relation parameter, a member slot or a stratum's host-filled rows (core/certificate.ts
 * InputKey). Its stage holds the fields of it any statement of the write reads, ordered by name (core/order.ts
 * compareStrings), every reader of a field reading it as one type, each value held as its pg_catalog base (sql/ast.ts
 * StageKind, ir/physical.ts sessionTypeRef): the stage holds no installation's type, so migrate's ALTER and DROP of a
 * domain or a variant's row, and an uninstall, never wait on an idle session's stage. A staged read delivers each value
 * at its column's type (sql/ast.ts StagedRead): its column, its base cast back to a set's bits domain, or a variant's
 * attributes, a column each, built back into its row; and the stage's COPY checks each value by the domain its readers
 * check it by (sql/ast.ts StageCheck). Each field the stage holds is filled by the array its first reader's placeholder
 * carried (lower/conservative/types.ts StageFill), whose encoder writes the field's columns of the call's rows. The kinds
 * of its columns are its heading, H (sql/print.ts printStageHeading). Inputs of one heading are ranked by their identity
 * (ir/products.ts inputId), in the same order, k from 0, so two inputs of one write never share a stage, and the stage
 * of (H, k) is named by both and the format that lays it out: `grizzle_s_<base32 SHA-256 of format, k and H>`, as
 * core/prepared.ts names a statement, shorter than PostgreSQL's NAMEDATALEN. One session runs one call at a time, so the
 * writes a login serves share their stages: a session holds one stage per (H, k) its writes reach, and a COPY into it
 * admits its rows by its own copy's checks. A COPY targets a stage alone, a temporary table of the session's own, never
 * a stored relation: StageCopy names nothing else.
 *
 * A read-back's statement is its own program's and keeps its arrays.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { InputKey } from "#compiler/core/certificate.ts"
import { artifactFormat } from "#compiler/core/format-version.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { codecOf as rosterCodecOf, variantLayout } from "#compiler/ir/codes.ts"
import { type PhysicalNames, sessionTypeRef, variantAttributeType } from "#compiler/ir/physical.ts"
import { inputId } from "#compiler/ir/products.ts"
import { baseOf, isFloatType, type ScalarType } from "#compiler/ir/scalar.ts"
import type {
	ArrayPart,
	RelationColumn,
	StageFill,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type {
	ArrayCheck,
	ArrayColumn,
	ArraysSource,
	ColumnArrays,
	ColumnDefinition,
	FromSource,
	StageCheck,
	StageCopy,
	StagedArray,
	StagedRead,
	StageKind,
	StageType
} from "#compiler/sql/ast.ts"
import { sameTypeRef, types } from "#compiler/sql/build.ts"
import { printStageHeading, printType, stageColumn } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import {
	type OwnPlaced,
	type PlacedStatement,
	respecified,
	rewritten,
	type StagedInput
} from "#compiler/write/program/artifact.ts"
import { renumbering, renumberedForm } from "#compiler/write/program/slot-carriers.ts"

/**
 * One array of an input: the input (core/certificate.ts InputKey), its columns and which of their arrays it is, and
 * what fills it in the input's stage (StageFill).
 */
interface InputArray {
	readonly input: InputKey
	readonly columns: ReadonlyArray<RelationColumn>
	readonly part: ArrayPart
	readonly fill: StageFill
}

/**
 * The input array a statement's placeholder $`number` carries (`params[number - 1]`): a relation input's, or the
 * relation parameter's an admission admits (write/program/admission.ts), which reads the parameter's stage as every
 * other statement does, a copy into the stage admitting each value by the domain the admission checks it by.
 */
const inputArray = (params: ReadonlyArray<WriteParamSlot>, number: number): InputArray => {
	const slot = defined(
		params[number - 1],
		`placeholder $${number} of a write statement holds a slot`
	)
	switch (slot.kind) {
		case "relation":
			return {
				input: { kind: "parameter", param: slot.param },
				columns: slot.columns,
				part: slot.part,
				fill: { kind: "relation", param: slot.param, columns: slot.columns, part: slot.part }
			}
		case "member":
			return {
				input: { kind: "member", slot: slot.slot, relation: slot.relation },
				columns: slot.columns,
				part: slot.part,
				fill: {
					kind: "member",
					slot: slot.slot,
					relation: slot.relation,
					columns: slot.columns,
					part: slot.part
				}
			}
		case "nestedRows":
			return {
				input: { kind: "filled", stratum: slot.stratum, relation: slot.relation, rows: slot.rows },
				columns: slot.columns,
				part: slot.part,
				fill: {
					kind: "nestedRows",
					stratum: slot.stratum,
					relation: slot.relation,
					rows: slot.rows,
					columns: slot.columns,
					part: slot.part
				}
			}
		case "admission":
			switch (slot.admits.kind) {
				case "relation":
					return {
						input: { kind: "parameter", param: slot.admits.param },
						columns: slot.admits.columns,
						part: slot.admits.part,
						fill: slot.admits
					}
				case "scalar":
					return defect(
						`an input's array $${number} admits a relation parameter's array, never a scalar`
					)
			}
		case "scalar":
		case "pattern":
		case "seek":
		case "lock":
		case "reserve":
			return defect(
				`an input's array $${number} is a relation input's, never a ${slot.kind} placeholder`
			)
	}
}

/**
 * A statement's read of one array of an input: the input's identity, the field it reads, the field's type, its column as
 * the reader delivers it, and the refinement's domain the reader checks it by, where it is one (sql/ast.ts ArrayCheck).
 */
interface ArrayRead {
	readonly key: InputKey
	readonly fill: StageFill
	readonly input: ParamId
	readonly label: string
	readonly field: string
	readonly type: ScalarType
	readonly definition: ColumnDefinition
	readonly check: ArrayCheck
}

/** An input as a refusal names it: a relation parameter by its name, a member slot or filled rows by their relation. */
const inputLabel = (input: InputKey): string => {
	switch (input.kind) {
		case "parameter":
			return input.param
		case "member":
		case "filled":
			return input.relation
	}
}

/** The read of `column`, an array of placeholder slot `params[number - 1]`. */
const arrayRead = (params: ReadonlyArray<WriteParamSlot>, column: ArrayColumn): ArrayRead => {
	const array = inputArray(params, column.array.number)
	switch (array.part.kind) {
		case "count":
			return defect("an input's column array is a column's, never its count")
		case "column": {
			const carried = defined(array.columns[array.part.index], "the field an input's array carries")
			return {
				key: array.input,
				fill: array.fill,
				input: inputId(array.input),
				label: inputLabel(array.input),
				field: carried.name,
				type: carried.type,
				definition: column.definition,
				check: column.check
			}
		}
	}
}

/**
 * `p` with each FROM item of an input's column arrays replaced by what `visit` makes of them: the one walk of a write
 * statement's inputs.
 */
const withArrays = (p: OwnPlaced, visit: (arrays: ColumnArrays) => ArraysSource): OwnPlaced => {
	const transform = new Transform({
		...identityHooks,
		fromSource: (source): FromSource => {
			if (source.kind !== "arrays") {
				return source
			}
			switch (source.source.kind) {
				case "columns":
					return { ...source, source: visit(source.source) }
				case "input":
					return defect("a write statement's inputs are staged once")
				case "count":
				case "carried":
				case "setting":
					return source
			}
		}
	})
	return rewritten(p, {
		dml: (ast) => transform.dml(ast),
		select: (ast) => transform.setQuery(ast)
	})
}

/**
 * `p` with each FROM item of an input's column arrays replaced by its staged read (`read`), the placeholders of those
 * arrays gone from its slots and every other placeholder numbered again in order (slot-carriers.ts renumbering): a
 * placeholder of an input's array anywhere but the FROM item of its arrays is a defect, as the renumbering finds it.
 */
const readThroughStages = (
	p: OwnPlaced,
	read: (arrays: ColumnArrays) => Extract<ArraysSource, { readonly kind: "input" }>
): OwnPlaced => {
	const params = p.spec.paramSlots
	if (!params.every((s, i) => s.number === i + 1)) {
		defect("a statement's placeholder $n is its n-th slot")
	}
	const moved = new Set<number>()
	withArrays(p, (arrays) => {
		for (const column of arrays.columns) {
			moved.add(column.array.number)
		}
		return arrays
	})
	if (moved.size === 0) {
		return p
	}
	const renumbered = renumbering(params.length, moved)
	const rewrite = renumberedForm(renumbered, (source) =>
		source.kind === "arrays" && source.source.kind === "columns"
			? { ...source, source: read(source.source) }
			: undefined
	)
	return respecified(
		rewritten(p, rewrite),
		p.names,
		Object.freeze(
			params.flatMap((s) => (moved.has(s.number) ? [] : [{ ...s, number: renumbered(s.number) }]))
		)
	)
}

/**
 * A field of an input as the write's statements read it: its type and its column as every reader delivers it, what
 * fills it (its first reader's array), and the refinement's domain a reader checks it by, where one does. Every reader
 * delivers one column; every reader that checks it checks it by one domain, whose base the column is.
 */
interface FieldRead {
	readonly type: ScalarType
	readonly definition: ColumnDefinition
	readonly fill: StageFill
	check: ArrayCheck
}

/** An input's fields as its statements read them, by name, and the input as a refusal names it. */
interface InputFields {
	readonly key: InputKey
	readonly label: string
	readonly fields: Map<string, FieldRead>
}

/**
 * A field as the stage holds it: the kind of each column it fills, in order, its staged read over those columns' names,
 * and its check over their indexes among them (sql/ast.ts StageCheck), where its copy checks it.
 */
interface StagedField {
	readonly kinds: NonEmptyReadonlyArray<StageKind>
	/** The indexes among `kinds` of the columns a variant's arm holds (sql/ast.ts StageCopy `armed`), NULL outside it. */
	readonly armed: ReadonlyArray<number>
	readonly read: (columns: NonEmptyReadonlyArray<string>) => StagedRead
	readonly check: ((columns: NonEmptyReadonlyArray<number>) => StageCheck) | "none"
}

/** The stage type a value held as `held` is a column of (sql/ast.ts StageType): a pg_catalog builtin or a vector. */
export const stageTypeOf = (names: PhysicalNames, held: TypeRef): StageType => {
	if (held.array) {
		return defect("a stage column holds an element, never an array")
	}
	switch (held.kind) {
		case "builtin":
			return { kind: "catalog", type: { ...held, array: false } }
		case "named":
			return held.schema === names.vectorSchema && held.name === "vector"
				? {
						kind: "vector",
						schema: held.schema,
						dims: defined(held.typmod[0], "a vector's dimensions")
					}
				: defect(`a stage column holds a pg_catalog type or a vector, never ${printType(held)}`)
	}
}

/**
 * `read` as the stage holds it (StagedField): its value at its pg_catalog base (ir/physical.ts sessionTypeRef), cast
 * back to the column its readers deliver where that is an installation's domain, a set's bits domain, which its copy
 * checks as that cast does; its refinement's domain checked where a reader checks it, which checks the base's too; a
 * variant's attributes a column each (variantField).
 */
const stagedField = (names: PhysicalNames, read: FieldRead): StagedField => {
	if (baseOf(read.type).carrier === "variant") {
		return variantField(names, read)
	}
	const held = sessionTypeRef(names, read.type)
	const delivered = read.definition.type
	const cast = !sameTypeRef(held, delivered)
	const domain = read.check.kind === "domain" ? read.check.domain : cast ? delivered : undefined
	return {
		kinds: [{ type: stageTypeOf(names, held), collation: read.definition.collation }],
		armed: [],
		read: ([column]) =>
			cast ? { kind: "cast", column, type: delivered } : { kind: "column", column },
		check: domain === undefined ? "none" : ([column]) => ({ kind: "domain", column, domain })
	}
}

/**
 * A variant field as the stage holds it (StagedField): its composite's attributes (ir/codes.ts variantLayout), a column
 * each, of the type its composite holds it at (ir/physical.ts variantAttributeType): the tag's code an int2, each arm's
 * fields, a float's zero sign a bool beside it, every attribute of an arm the value is not NULL; read back as the row
 * its readers deliver, `ROW(…)::<the variant's row>`, and checked by its refinement's domain where a reader checks
 * it; a variant's row itself, a composite, checks nothing a cast to it would refuse.
 */
const variantField = (names: PhysicalNames, read: FieldRead): StagedField => {
	const base = baseOf(read.type)
	if (base.carrier !== "variant") {
		return defect("a variant field's base is a variant")
	}
	const roster = rosterCodecOf(names.codes, base.variant.roster)
	const kinds: Array<StageKind> = [
		{ type: stageTypeOf(names, types.smallint), collation: "default" }
	]
	for (const arm of variantLayout(base.variant.arms, roster.names, (f) => isFloatType(f.type))) {
		for (const place of arm.fields) {
			const held = variantAttributeType(names, place.field.type)
			kinds.push({ type: stageTypeOf(names, held.type), collation: held.collation })
			if (place.kind === "float") {
				kinds.push({ type: stageTypeOf(names, types.boolean), collation: "default" })
			}
		}
	}
	const delivered = read.definition.type
	const check = read.check
	return {
		kinds: isNonEmpty(kinds) ? kinds : defect("a variant holds its tag"),
		armed: kinds.slice(1).map((_, i) => i + 1),
		read: (columns) => ({ kind: "row", columns, type: delivered }),
		check:
			check.kind === "domain" ? (columns) => ({ kind: "row", columns, type: check.domain }) : "none"
	}
}

/**
 * The statements of a flight with every array input of the write's own statements read through its stage (see the
 * header), and each input's copy into it.
 */
export const stagedFlight = (
	flight: ReadonlyArray<PlacedStatement>,
	names: PhysicalNames
): {
	readonly flight: ReadonlyArray<PlacedStatement>
	readonly stages: ReadonlyArray<StagedInput>
} => {
	const inputs = new Map<ParamId, InputFields>()
	for (const p of flight) {
		if (p.kind === "own") {
			withArrays(p, (arrays) => {
				for (const column of arrays.columns) {
					const read = arrayRead(p.spec.paramSlots, column)
					const { fields } = inputs.getOrInsertComputed(read.input, (): InputFields => ({
						key: read.key,
						label: read.label,
						fields: new Map()
					}))
					const known = fields.getOrInsert(read.field, {
						type: read.type,
						definition: read.definition,
						fill: read.fill,
						check: read.check
					})
					if (
						!sameTypeRef(known.definition.type, read.definition.type) ||
						known.definition.collation !== read.definition.collation
					) {
						defect(`every read of field ${read.field} of an input delivers it as one column`)
					}
					if (read.check.kind === "domain") {
						if (
							known.check.kind === "domain" &&
							!sameTypeRef(known.check.domain, read.check.domain)
						) {
							defect(
								`every read of field ${read.field} of an input that checks it checks one domain`
							)
						}
						known.check = read.check
					}
				}
				return arrays
			})
		}
	}
	const ranks = new Map<string, number>()
	/** Each input's copy into its stage, each field's staged read, and what fills each field (StageFill). */
	const copies = new Map(
		[...inputs.keys()].toSorted(compareStrings).map((input) => {
			const { key, label, fields } = defined(inputs.get(input), "a read input's fields")
			const reads = [...fields.entries()].toSorted(([a], [b]) => compareStrings(a, b))
			const columns: Array<StageKind> = []
			const checks: Array<StageCheck> = []
			const armed: Array<number> = []
			const at = new Map<string, StagedRead>()
			for (const [field, read] of reads) {
				const staged = stagedField(names, read)
				const placed = mapNonEmpty(staged.kinds, (kind) => {
					columns.push(kind)
					return columns.length - 1
				})
				at.set(field, staged.read(mapNonEmpty(placed, stageColumn)))
				for (const i of staged.armed) {
					armed.push(defined(placed[i], "an armed column's place"))
				}
				if (staged.check !== "none") {
					checks.push(staged.check(placed))
				}
			}
			const heading = printStageHeading(
				isNonEmpty(columns) ? columns : defect("a copy fills a column")
			)
			const k = ranks.get(heading) ?? 0
			ranks.set(heading, k + 1)
			const copy: StageCopy = {
				stage: `grizzle_s_${sha256Base32(wellFormed(`${artifactFormat}\n${k}\n${heading}`))}`,
				columns: isNonEmpty(columns) ? columns : defect("a copy fills a column"),
				checks,
				armed
			}
			const fills = reads.map(([, read]) => read.fill)
			return [input, { copy, at, key, label, fills }] as const
		})
	)
	return {
		flight: flight.map((p): PlacedStatement => {
			switch (p.kind) {
				case "readBack":
					return p
				case "own":
					return readThroughStages(p, (arrays) => {
						const columns = mapNonEmpty(arrays.columns, (array) => {
							const read = arrayRead(p.spec.paramSlots, array)
							const copy = defined(copies.get(read.input), "an input's copy")
							return {
								stage: copy.copy.stage,
								key: copy.key,
								staged: {
									definition: array.definition,
									field: read.field,
									read: defined(copy.at.get(read.field), "the staged read of a read field")
								} satisfies StagedArray
							}
						})
						const [first] = columns
						if (columns.some((c) => c.stage !== first.stage)) {
							defect("every array of one FROM item of an input reads that input's stage")
						}
						return {
							kind: "input",
							input: first.key,
							stage: first.stage,
							scan: "stage",
							arrays: { columns: mapNonEmpty(columns, (c) => c.staged), ordinal: arrays.ordinal }
						}
					})
			}
		}),
		stages: [...copies.values()].map((s): StagedInput => ({
			copy: s.copy,
			of: s.key,
			fields: ((fields) => (isNonEmpty(fields) ? fields : defect("a copy fills a column")))(
				[...s.at.entries()].map(([field, read]) => ({ field, read }))
			),
			input: s.label,
			fills: isNonEmpty(s.fills) ? s.fills : defect("a copy fills a column")
		}))
	}
}
