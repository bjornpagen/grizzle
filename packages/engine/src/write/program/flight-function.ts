/**
 * A write's flight as one function (design A1): the body of the PL/pgSQL function that runs a served write's statements
 * in their order, inside one call, where an application sent each statement apart. The function runs as the
 * installation's writer role (SECURITY DEFINER), so no login writes a table: a login calls its flights and nothing else.
 *
 * Its input is one composite argument, `__in`, one attribute a distinct placeholder of the flight's statements: a slot
 * (lower/conservative/types.ts WriteParamSlot) at the type its statements cast it to, each statement that reads it
 * reading the same attribute, so a value the host encodes once reaches every statement that reads it. Each statement's
 * text is its print (sql/print.ts printStatementCut) with each placeholder spelled as a read of its attribute,
 * `"__in"."s<n>"`, which PL/pgSQL passes as a parameter of the statement's plan, where a statement sent alone spells it
 * `$n::type`: the text with placeholders spelled `$n::type` again is the statement's emitted text, byte for byte
 * (`spelledAgain`), so the function runs the statements the compile proved.
 *
 * The body first sets every setting a statement sets for a later one to read to its text over nothing (`performed`),
 * then runs each statement where its rows' needs hold (ir/needs.ts), as an application sent it there: an input's
 * holding is read off the attribute that carries it, its column array's cardinality or its count, never off a flag the
 * caller states, and an input no attribute carries holds for the body, so a statement it guards runs (`holdsFact`). A
 * statement whose rows never exist is not in the body. A single statement runs whole wherever any of its parts' needs
 * hold, or a riding read-back's arms are its own: a part whose needs fail reads only inputs that hold no fact, and every
 * setting it reads is set, so it writes and returns nothing.
 *
 * Its output is the rows of every statement that returns rows, each row one text of the function's result (RETURNS
 * SETOF text): one record text (`ROW(...)::text`), its first cell the statement's index among the flight's statements,
 * then the row's cells, each its type's output text as PostgreSQL's output function writes it, which a row sent alone
 * carries on the wire (runtime/write/record.ts reads it back). A
 * statement's targets are replaced in place, so no level is added to it and the advice its plan was bound with names
 * the same relations; a statement that deduplicates its rows or orders them itself is a defect (`distinctRows`,
 * `unordered`), since records would deduplicate or order on their texts.
 *
 * Before any statement it refuses a NULL input (`nullRefused`), where it takes one, then takes the installation's fence of
 * its flights ACCESS SHARE, NOWAIT (physical/ddl/flights.ts): a call beside a migrate or a retire, which take it ACCESS
 * EXCLUSIVE, is refused at once (55P03), and runs nothing.
 *
 * The body starts each statement on a line of its own, its text as printed, and `lines` maps the line each statement
 * starts at to its index: the line PostgreSQL's CONTEXT names when the statement fails ("PL/pgSQL function ... line N
 * at ..."), the body passed to PostgreSQL as it is, its first line `BEGIN`.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { either, always, type NeededInput, type Needs } from "#compiler/ir/needs.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import type { NothingRecorded } from "#compiler/runtime/write/flight.ts"
import { sentWhere } from "#compiler/runtime/write/steps.ts"
import type {
	Dml,
	Expr,
	ObjectName,
	OperandBody,
	OperandSelect,
	Select,
	SelectBody,
	SelectCore,
	SetArm,
	SetCore,
	SetOperand,
	SetOperation,
	SetSetOperation,
	SqlStatement,
	Target
} from "#compiler/sql/ast.ts"
import { composite, lit, target, types } from "#compiler/sql/build.ts"
import { type CutPrint, printStatement, printStatementCut } from "#compiler/sql/print.ts"
import { type Reach, ReachOf } from "#compiler/sql/reach.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { partedOf } from "#compiler/write/program/single.ts"

/** The name of a flight function's one argument, the composite of its inputs. */
const flightInputName = "__in"

/**
 * One attribute of a flight function's input: its name, the type its statements cast it to as the AST states it, which
 * the input type's attribute is (physical/ddl/flights.ts) and the call that fills it casts its value to
 * (runtime/write/flight-call.ts), one type printed once (printType), and the slot it holds.
 */
export interface FlightInput {
	readonly attribute: string
	readonly ref: TypeRef
	readonly slot: WriteParamSlot
}

/**
 * What a served write reaches as PostgreSQL runs it (sql/reach.ts Reach), by the role each part runs as: the writer's
 * (`writer`), the statements its flight function's body runs, every one whose needs ever hold, which the writer's grants
 * are folded over (physical/ddl/writer.ts); and the caller's (`caller`), the type of each attribute of the function's
 * argument, which a call casts its values into before the function runs, and each read-back's statement, which its own
 * program runs (physical/ddl/roles.ts, the role's grants).
 */
export interface FlightReach {
	readonly writer: Reach
	readonly caller: Reach
}

/** A line of a flight function's body a statement starts at, and the statement's index among the flight's statements. */
export interface FlightLine {
	readonly line: number
	readonly statement: number
}

/**
 * A flight function's body (see the header): its input's attributes, in order, its PL/pgSQL text, each statement's
 * line, and the index of each statement whose rows it returns.
 */
export interface FlightBody {
	readonly inputs: ReadonlyArray<FlightInput>
	readonly text: string
	readonly lines: ReadonlyArray<FlightLine>
	readonly returning: ReadonlyArray<number>
	readonly reach: FlightReach
}

/**
 * The flight's distinct slots, each one attribute of its input, by its slot alone: two statements that read one slot read
 * one attribute, whatever type each casts it to, so no caller can state one value to a statement's check and another to
 * the write it guards. The attribute takes the type the first statement that reads it casts it to; every read casts it
 * to its own statement's type, as the statement sent alone cast its placeholder.
 */
class Inputs {
	readonly #bySlot = new Map<string, FlightInput>()
	/** What the caller reaches (FlightReach `caller`), the type of every attribute among it. */
	readonly #caller: ReachOf

	constructor(caller: ReachOf) {
		this.#caller = caller
	}

	/** The attribute of `slot`, a new one of `ref`, where no statement read it before. */
	of(slot: WriteParamSlot, ref: TypeRef): FlightInput {
		const key = canonicalTextOf(slot)
		const known = this.#bySlot.get(key)
		if (known !== undefined) {
			return known
		}
		const input = Object.freeze({ attribute: `s${String(this.#bySlot.size + 1)}`, ref, slot })
		this.#bySlot.set(key, input)
		this.#caller.type(ref)
		return input
	}

	get all(): ReadonlyArray<FlightInput> {
		return [...this.#bySlot.values()]
	}
}

/** A read of `input` in a statement of the body: its attribute of the function's argument, cast to its type, the type the
 * statement cast its placeholder to. */
const inputRead = (input: FlightInput): string =>
	`${quoteIdent(flightInputName)}.${quoteIdent(input.attribute)}::${printType(input.ref)}`

/** `cut` with each placeholder spelled `$n::type`, as the statement is sent alone. */
const spelledAgain = (cut: CutPrint): string =>
	cut.placeholders.reduce((out, p) => `${out}$${String(p.number)}::${p.type}${p.after}`, cut.head)

/**
 * The type each placeholder of `statement` is cast to, by its number, as the AST holds it: a value's, and a relation
 * input's array's, the array of its element's domain where a refinement checks it, else of its column's type, or the
 * bigint of its count (sql/print.ts printArrays).
 */
const placeholderTypes = (statement: Dml): ReadonlyMap<number, TypeRef> => {
	const out = new Map<number, TypeRef>()
	new Transform({
		...identityHooks,
		expr: (e: Expr) => {
			if (e.kind === "param") {
				out.set(e.slot.number, e.type)
			}
			return e
		},
		fromSource: (source) => {
			if (source.kind === "arrays") {
				switch (source.source.kind) {
					case "columns":
						for (const c of source.source.columns) {
							const element = c.check.kind === "domain" ? c.check.domain : c.definition.type
							out.set(
								c.array.number,
								element.array
									? element
									: defined(arrayOf(element), "a relation input's column of a type with an array")
							)
						}
						break
					case "count":
						out.set(source.source.count.number, types.bigint)
						break
					case "carried":
					case "setting":
						break
				}
			}
			return source
		}
	}).dml(statement)
	return out
}

/** `cut` with each placeholder spelled as a read of its input, the statement's slots `slots` ($n is slots[n - 1]) and
 * its placeholders' types `refs`. */
const spelledAsInputs = (
	cut: CutPrint,
	slots: ReadonlyArray<WriteParamSlot>,
	refs: ReadonlyMap<number, TypeRef>,
	inputs: Inputs
): string =>
	cut.placeholders.reduce((out, p) => {
		const slot =
			slots[p.number - 1] ??
			defect(`placeholder $${String(p.number)} of a flight statement holds a slot`)
		const ref = defined(refs.get(p.number), `the type of placeholder $${String(p.number)}`)
		if (printType(ref) !== p.type) {
			defect(
				`placeholder $${String(p.number)} of a flight statement is cast to ${p.type}, its AST's type ${printType(ref)}`
			)
		}
		return `${out}${inputRead(inputs.of(slot, ref))}${p.after}`
	}, cut.head)

/** The rows of a statement as its function returns them: one record text, its statement's index its first cell, then its
 * targets' cells. */
const recordTargets = (targets: ReadonlyArray<Target>, index: number): readonly [Target] =>
	targets.length === 0
		? defect("a statement whose rows a flight returns delivers a column")
		: [
				target(
					composite([lit.int(index, types.integer), ...targets.map((t) => t.expr)], types.text)
				)
			]

/** A set core delivering its rows as records. */
const recordSetCore = (core: SetCore, index: number): SetCore =>
	core.distinct === false
		? { ...core, targets: recordTargets(core.targets, index) }
		: distinctRows()

/** Any core delivering its rows as records. */
const recordCore = (core: SelectCore, index: number): SelectCore =>
	core.distinct === false
		? { ...core, targets: recordTargets(core.targets, index) }
		: distinctRows()

/**
 * The defect of a statement whose rows a flight returns that deduplicates them (DISTINCT, or a set operation but UNION
 * ALL): its rows as records would deduplicate on their texts, where it deduplicates on its columns' equality, two
 * values equal under = and spelled apart (1.0 and 1.00) two rows of records.
 */
const distinctRows = (): never =>
	defect("a flight statement whose rows it returns deduplicates them")

/** The arms of a set operation, each delivering its rows as records, by `record`. */
const recordArms = <A>(
	arms: readonly [A, A, ...Array<A>],
	record: (arm: A) => A
): readonly [A, A, ...Array<A>] => {
	const [first, second, ...rest] = arms
	return [record(first), record(second), ...rest.map(record)]
}

/** An operand delivering its rows as records. */
const recordOperand = (operand: SetOperand, index: number): SetOperand =>
	operand.kind === "select" ? recordOperandSelect(operand, index) : recordCore(operand, index)

/** A set arm delivering its rows as records. */
const recordSetArm = (arm: SetArm, index: number): SetArm =>
	arm.kind === "select" ? recordSelect(arm, index) : recordSetCore(arm, index)

/** A set operation delivering its rows as records, each arm of it. */
const recordSetOp = (op: SetOperation, index: number): SetOperation => {
	if (op.op !== "UNION ALL") {
		return distinctRows()
	}
	switch (op.rows) {
		case "disjoint":
		case "certified":
			return { ...op, arms: recordArms(op.arms, (arm) => recordSetArm(arm, index)) }
		case "oneRow":
		case "operand":
			return { ...op, arms: recordArms(op.arms, (arm) => recordOperand(arm, index)) }
	}
}

/** A set operation whose rows are a set, delivering its rows as records. */
const recordSetSetOp = (op: SetSetOperation, index: number): SetSetOperation => {
	if (op.op !== "UNION ALL") {
		return distinctRows()
	}
	switch (op.rows) {
		case "disjoint":
		case "certified":
			return { ...op, arms: recordArms(op.arms, (arm) => recordSetArm(arm, index)) }
		case "oneRow":
			return { ...op, arms: recordArms(op.arms, (arm) => recordOperand(arm, index)) }
	}
}

/** A query's body delivering its rows as records. */
const recordBody = (body: SelectBody, index: number): SelectBody => {
	switch (body.kind) {
		case "core":
			return recordSetCore(body, index)
		case "setOp":
			return recordSetSetOp(body, index)
		case "select":
			return recordSelect(body, index)
	}
}

/** An operand's body delivering its rows as records. */
const recordOperandBody = (body: OperandBody, index: number): OperandBody => {
	switch (body.kind) {
		case "core":
			return recordCore(body, index)
		case "setOp":
			return recordSetOp(body, index)
		case "select":
			return recordOperandSelect(body, index)
	}
}

/** The defect of a query that orders its rows by targets its records no longer name. */
const unordered = (orderBy: ReadonlyArray<unknown>): void => {
	if (orderBy.length > 0) {
		defect("a flight statement whose rows it returns orders them itself")
	}
}

/** A query delivering its rows as records. */
const recordSelect = (select: Select, index: number): Select => {
	unordered(select.orderBy)
	return { ...select, body: recordBody(select.body, index) }
}

/** An operand query delivering its rows as records. */
const recordOperandSelect = (select: OperandSelect, index: number): OperandSelect => {
	unordered(select.orderBy)
	return { ...select, body: recordOperandBody(select.body, index) }
}

/**
 * `statement` returning its rows as its function returns them (see the header), or none where it returns no rows: a
 * data-modifying statement without RETURNING.
 */
const recordRows = (statement: Dml, index: number): Dml | undefined => {
	switch (statement.kind) {
		case "select":
			return recordSelect(statement, index)
		case "insert":
		case "update":
		case "delete":
		case "merge":
			return statement.returning.length === 0
				? undefined
				: { ...statement, returning: recordTargets(statement.returning, index) }
	}
}

/** Whether `statement` is a query or a write of rows, every statement a flight runs. */
const isDml = (statement: SqlStatement): statement is Dml =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"

/** Where a statement of the flight runs: where its rows' needs hold, a single statement's any part's (see the header). */
const statementNeeds = (statement: ArtifactStatement): Needs => {
	switch (statement.kind) {
		case "whole":
			return statement.step.kind === "readBack"
				? defect("a read-back's statement runs in its own program, never in a write's flight")
				: sentWhere(statement.step)
		case "parted": {
			const parted = partedOf(
				statement.ast,
				statement.bound,
				statement.spec.paramSlots,
				statement.units
			)
			return parted.units.some((unit) => unit.kind === "always" && unit.arms.length > 0)
				? always
				: either(parted.units.flatMap((unit) => (unit.kind === "part" ? [unit.needs] : [])))
		}
	}
}

/** Whether `slot` carries a part of `input`: its relation parameter's or its member slot's. */
const carries = (slot: WriteParamSlot, input: NeededInput): boolean => {
	switch (input.kind) {
		case "declared":
			return slot.kind === "relation" && slot.param === input.param
		case "member":
			return slot.kind === "member" && slot.slot === input.slot
	}
}

/**
 * Whether `input` holds a fact in a call, read off an attribute that carries a part of it: its column array's
 * cardinality or its count. None where no attribute carries it (a member whose facts reach its statements through a
 * carrier or nested rows alone): its statements then run whatever it holds, which is sound, since rows that need an
 * input holding no fact are none (ir/needs.ts). The holding is read from the values the statements themselves read,
 * never from a flag a caller states, so no call can skip a statement whose input holds a fact.
 */
const holdsFact = (input: NeededInput, inputs: ReadonlyArray<FlightInput>): string | undefined => {
	const holder = inputs.find((i) => carries(i.slot, input))
	if (holder === undefined || (holder.slot.kind !== "relation" && holder.slot.kind !== "member")) {
		return undefined
	}
	const read = `${quoteIdent(flightInputName)}.${quoteIdent(holder.attribute)}`
	return holder.slot.part.kind === "count"
		? `${read} OPERATOR(pg_catalog.>) 0`
		: `pg_catalog.cardinality(${read}) OPERATOR(pg_catalog.>) 0`
}

/** The condition `needs` states, none where they always hold. */
const needsCondition = (needs: Needs, inputs: ReadonlyArray<FlightInput>): string | undefined => {
	const alternatives: Array<string> = []
	for (const alternative of needs) {
		const reads = alternative.flatMap((input) => {
			const read = holdsFact(input, inputs)
			return read === undefined ? [] : [read]
		})
		if (reads.length === 0) {
			return undefined
		}
		alternatives.push(`(${reads.join(" AND ")})`)
	}
	return alternatives.join(" OR ")
}

/** A body's text as it is written, a piece at a time, each piece on lines of its own, and the line the next piece
 * starts at: a statement's text takes as many lines as it prints on. */
class BodyText {
	readonly #pieces: Array<string> = []
	#lines = 0

	/** The line, from 1, the next piece starts at. */
	get next(): number {
		return this.#lines + 1
	}

	push(piece: string): void {
		this.#pieces.push(piece)
		this.#lines += piece.split("\n").length
	}

	get text(): string {
		return this.#pieces.join("\n")
	}
}

/**
 * The statement that sets every setting a statement of the flight sets for a later one to its text over nothing
 * (runtime/write/flight.ts NothingRecorded) as the body's first, run for its effect: a statement of the flight that
 * reads a setting whose statement a call skips, a part of a single statement the body runs whole among them, reads the
 * empty array, never a setting its transaction never set.
 */
const performed = (select: string): string =>
	select.startsWith("SELECT ")
		? `PERFORM ${select.slice("SELECT ".length)};`
		: defect("the settings' statement over nothing is one SELECT")

/**
 * The body's refusal of a call whose input is NULL, its first statement: the function is CALLED ON NULL INPUT, so a NULL
 * input runs the body, and every statement would read each attribute NULL; a composite of NULL attributes is a value,
 * `ROW(NULL, ...)`, which IS NOT DISTINCT FROM NULL is false of, and passes (null_value_not_allowed, 22004).
 */
const nullRefused = `IF ${quoteIdent(flightInputName)} IS NOT DISTINCT FROM NULL THEN RAISE EXCEPTION USING ERRCODE = 'null_value_not_allowed', MESSAGE = 'a flight is called with its input, never NULL'; END IF;`

/** A statement of the flight ready to place in the body: its index, its text, where it runs and its AST. */
interface Placed {
	readonly index: number
	readonly text: string
	readonly rows: boolean
	readonly needs: Needs
	readonly bound: Dml
}

/**
 * The body of the function that runs `statements`, a served write's statements in their order (see the header): every
 * statement but a read-back's, which its own program runs.
 */
export const flightBody = (
	statements: ReadonlyArray<ArtifactStatement>,
	settings: NothingRecorded,
	bracket: ObjectName
): FlightBody => {
	const caller = new ReachOf()
	const inputs = new Inputs(caller)
	const placed: Array<Placed> = []
	for (const statement of statements) {
		if (statement.kind === "whole" && statement.step.kind === "readBack") {
			caller.statement(statement.bound)
			continue
		}
		const index = placed.length
		const bound: Dml = isDml(statement.bound)
			? statement.bound
			: defect(`a flight statement is a query or a write of rows, never a ${statement.bound.kind}`)
		const sent = printStatementCut(bound)
		if (spelledAgain(sent) !== statement.spec.sql) {
			defect(`flight statement ${String(index)} prints again as its emitted text`)
		}
		const recorded = recordRows(bound, index)
		placed.push({
			index,
			text: spelledAsInputs(
				recorded === undefined ? sent : printStatementCut(recorded),
				statement.spec.paramSlots,
				placeholderTypes(bound),
				inputs
			),
			rows: recorded !== undefined,
			needs: statementNeeds(statement),
			bound
		})
	}
	const all = inputs.all
	const out = new BodyText()
	out.push("BEGIN")
	if (isNonEmpty(all)) {
		out.push(nullRefused)
	}
	out.push(
		`${printStatement({ kind: "lockTable", tables: [bracket], mode: "ACCESS SHARE", wait: "nowait" })};`
	)
	if (settings.kind === "set") {
		out.push(performed(settings.text))
	}
	const lines: Array<FlightLine> = []
	const writer = new ReachOf()
	for (const p of placed) {
		if (p.needs.length === 0) {
			continue
		}
		writer.dml(p.bound)
		const condition = needsCondition(p.needs, all)
		if (condition !== undefined) {
			out.push(`IF ${condition} THEN`)
		}
		lines.push({ line: out.next, statement: p.index })
		out.push(`${p.rows ? "RETURN QUERY " : ""}${p.text};`)
		if (condition !== undefined) {
			out.push("END IF;")
		}
	}
	out.push("RETURN;")
	out.push("END")
	return Object.freeze({
		inputs: Object.freeze(inputs.all),
		text: out.text,
		lines: Object.freeze(lines),
		returning: Object.freeze(placed.filter((p) => p.rows).map((p) => p.index)),
		reach: Object.freeze({ writer: writer.reach(), caller: caller.reach() })
	})
}
