/**
 * The stages of a write's relation inputs: where a call delivers its inputs by copying their rows into temporary
 * tables rather than binding them as arrays (runtime/write/parted.ts InputTransport), each input of the write is copied
 * once, into its stage, and every statement that reads it reads that stage (sql/ast.ts ArraysSource `input`), each
 * statement printed once with both its fills (sql/print.ts inputHole).
 *
 * An input is a declared relation parameter, a member slot or a stratum's host-filled rows (core/certificate.ts
 * InputKey). Its stage holds the fields of it any statement of the write reads, ordered by name (core/order.ts
 * compareStrings),
 * each typed as its Bind array's element is received (sql/ast.ts StageColumn), every reader of a field reading it as
 * one type: its heading, H, the stage's columns as its CREATE TABLE lists them (sql/print.ts printStageColumns). Inputs
 * of one heading are ranked by their identity (ir/products.ts inputId), in the same order, k from 0, so two inputs of one write never
 * share a stage, and the stage of (H, k) is named by both and the format that lays it out:
 * `grizzle_s_<base32 SHA-256 of format, k and H>`, as core/prepared.ts names a statement, shorter than PostgreSQL's
 * NAMEDATALEN. One session runs one call at a time, so the writes a login serves share their stages: a session holds
 * one stage per (H, k) its writes reach.
 *
 * A read-back's statement is its own program's and keeps its arrays.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { InputKey } from "#compiler/core/certificate.ts"
import { artifactFormat } from "#compiler/core/format-version.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { inputId } from "#compiler/ir/products.ts"
import type {
	ArrayPart,
	RelationColumn,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type {
	ArrayCheck,
	ArrayColumn,
	ArraysSource,
	ColumnArrays,
	FromSource,
	Stage,
	StageColumn,
	StagedArray
} from "#compiler/sql/ast.ts"
import { printStageColumns, stageColumn } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import {
	type OwnPlaced,
	type PlacedStatement,
	rewritten
} from "#compiler/write/program/artifact.ts"

/** One array of an input: the input (core/certificate.ts InputKey), its columns and which of their arrays it is. */
interface InputArray {
	readonly input: InputKey
	readonly columns: ReadonlyArray<RelationColumn>
	readonly part: ArrayPart
}

/**
 * The input array a statement's placeholder $`number` carries (`params[number - 1]`): a relation input's, or the
 * relation parameter's an admission admits (write/program/admission.ts), which reads the parameter's stage as every
 * other statement does, a copy into the stage admitting each value as the admission's Bind does.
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
				part: slot.part
			}
		case "member":
			return {
				input: { kind: "member", slot: slot.slot, relation: slot.relation },
				columns: slot.columns,
				part: slot.part
			}
		case "nestedRows":
			return {
				input: { kind: "filled", stratum: slot.stratum, relation: slot.relation, rows: slot.rows },
				columns: slot.columns,
				part: slot.part
			}
		case "admission":
			switch (slot.admits.kind) {
				case "relation":
					return {
						input: { kind: "parameter", param: slot.admits.param },
						columns: slot.admits.columns,
						part: slot.admits.part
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
 * A statement's read of one array of an input: the input's identity, the field it reads, the field's column as the
 * reader delivers it, its base type and collation, and the refinement's domain the reader checks it by, where it is one
 * (sql/ast.ts ArrayCheck).
 */
interface ArrayRead {
	readonly input: ParamId
	readonly field: string
	readonly base: StageColumn
	readonly check: ArrayCheck
}

/** The read of `column`, an array of placeholder slot `params[number - 1]`. */
const arrayRead = (params: ReadonlyArray<WriteParamSlot>, column: ArrayColumn): ArrayRead => {
	const array = inputArray(params, column.array.number)
	switch (array.part.kind) {
		case "count":
			return defect("an input's column array is a column's, never its count")
		case "column":
			return {
				input: inputId(array.input),
				field: defined(array.columns[array.part.index], "the field an input's array carries").name,
				base: { type: column.definition.type, collation: column.definition.collation },
				check: column.check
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
 * A field of an input as the write's statements read it: its column as every reader delivers it, and the refinement's
 * domain a reader checks it by, where one does. Every reader delivers one column; every reader that checks it checks it
 * by one domain, whose base the column is.
 */
interface FieldRead {
	readonly base: StageColumn
	check: ArrayCheck
}

/** An input's fields as its statements read them, by name. */
type InputFields = Map<string, FieldRead>

/**
 * A field's stage column (sql/ast.ts StageColumn): its refinement's domain where a reader checks it by one, so a copy
 * into the stage checks each value as that reader's Bind checks each element; else its column.
 */
const stageColumnOf = (read: FieldRead): StageColumn => {
	switch (read.check.kind) {
		case "base":
			return read.base
		case "domain":
			return { type: read.check.domain, collation: "default" }
	}
}

/**
 * The statements of a flight with every array input of the write's own statements read through its stage (see the
 * header), and the stages.
 */
export const stagedFlight = (
	flight: ReadonlyArray<PlacedStatement>
): {
	readonly flight: ReadonlyArray<PlacedStatement>
	readonly stages: ReadonlyArray<Stage>
} => {
	const inputs = new Map<ParamId, InputFields>()
	for (const p of flight) {
		if (p.kind === "own") {
			withArrays(p, (arrays) => {
				for (const column of arrays.columns) {
					const read = arrayRead(p.spec.paramSlots, column)
					const fields = inputs.getOrInsertComputed(read.input, (): InputFields => new Map())
					const known = fields.getOrInsert(read.field, { base: read.base, check: read.check })
					if (printStageColumns([known.base]) !== printStageColumns([read.base])) {
						defect(`every read of field ${read.field} of an input delivers it as one column`)
					}
					if (read.check.kind === "domain") {
						if (
							known.check.kind === "domain" &&
							printStageColumns([stageColumnOf(known)]) !==
								printStageColumns([stageColumnOf({ base: read.base, check: read.check })])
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
	/** Each input's stage: its name, its columns past the ordinal, and each field's column of it, by the field's name. */
	const staged = new Map(
		[...inputs.keys()].toSorted(compareStrings).map((input) => {
			const fields = defined(inputs.get(input), "a read input's fields")
			const names = [...fields.keys()].toSorted(compareStrings)
			const reads = names.map((name) => defined(fields.get(name), "a read field's column"))
			const columns = reads.map(stageColumnOf)
			const heading = printStageColumns(columns)
			const k = ranks.get(heading) ?? 0
			ranks.set(heading, k + 1)
			const name = `grizzle_s_${sha256Base32(wellFormed(`${artifactFormat}\n${k}\n${heading}`))}`
			const at = new Map(
				names.map((field, i) => [
					field,
					{
						stageColumn: stageColumn(i),
						domain: defined(reads[i], "a read field").check.kind === "domain"
					}
				])
			)
			return [input, { name, columns, at }] as const
		})
	)
	return {
		flight: flight.map((p): PlacedStatement => {
			switch (p.kind) {
				case "readBack":
					return p
				case "own":
					return withArrays(p, (arrays) => {
						const columns = mapNonEmpty(arrays.columns, (array) => {
							const read = arrayRead(p.spec.paramSlots, array)
							const stage = defined(staged.get(read.input), "an input's stage")
							const column = defined(stage.at.get(read.field), "the stage column of a read field")
							return { stage: stage.name, staged: { array, ...column } satisfies StagedArray }
						})
						const [first] = columns
						if (columns.some((c) => c.stage !== first.stage)) {
							defect("every array of one FROM item of an input reads that input's stage")
						}
						return {
							kind: "input",
							stage: first.stage,
							arrays: { columns: mapNonEmpty(columns, (c) => c.staged), ordinal: arrays.ordinal }
						}
					})
			}
		}),
		stages: [...staged.values()].map((s) => ({ name: s.name, columns: s.columns }))
	}
}
