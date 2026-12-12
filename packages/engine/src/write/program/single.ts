import { appendAll, maxOf } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	concatNonEmpty,
	extendNonEmpty,
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { always, type Needs } from "#compiler/ir/needs.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { type PartRows, shiftedPart, taggedParts } from "#compiler/lower/parts.ts"
import type {
	CutText,
	CutTextHole,
	Parted,
	PartedUnit,
	PlaceholderTextHole
} from "#compiler/runtime/write/parted.ts"
import type {
	Cte,
	Dml,
	OperandBody,
	Select,
	SetArm,
	SqlStatement,
	Target,
	UnprintedSql
} from "#compiler/sql/ast.ts"
import { ctesOfWith } from "#compiler/sql/ast.ts"
import {
	col,
	cteRef,
	lit,
	provedCore,
	select,
	target,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import {
	internal,
	namedBody,
	NameCursor,
	type NameMap,
	type NameSupplyStart
} from "#compiler/sql/naming.ts"
import { inPlaceSites, printedOnce } from "#compiler/sql/print-once.ts"
import {
	type CutPrint,
	type PlaceholderHole,
	printCut,
	printStatementCut
} from "#compiler/sql/print.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import type { FamilyWriteSql } from "#compiler/write/family/written.ts"
import type {
	DeleteResult,
	InsertResult,
	ModifyingStatement
} from "#compiler/write/insert/statement.ts"
import type { PutStatement } from "#compiler/write/put/statement.ts"

/** A sub-query several parts of a single statement read, a CTE under `name`. */
export interface SharedPart {
	readonly name: string
	readonly columns: ReadonlyArray<string>
	readonly query: Select
	readonly params: ReadonlyArray<WriteParamSlot>
	/** The generated names its query and its CTE's own name and columns define. */
	readonly nameMap: NameMap
}

/** One action's write statement as a part of a single statement, with the width of its rows. */
export interface WritePart {
	readonly statement:
		| ModifyingStatement<InsertResult>
		| ModifyingStatement<DeleteResult>
		| PutStatement
	readonly width: number
}

/**
 * A sent statement of a read-back riding a single statement, a part of it: its executable query, whose WITH, recursive
 * or not, stays its own inside the part, its placeholders, every one a declared parameter's, the generated names it
 * defines, all past every name the statement's writes and deltas define, and the width of its rows, a numbered part's
 * row number among them (lower/parts.ts TaggedPart).
 */
export interface ReadBackPart {
	readonly query: Select
	readonly params: ReadonlyArray<WriteParamSlot>
	readonly nameMap: NameMap
	readonly width: number
}

/** What rides a single statement: the CTEs holding the deltas its riding read-backs read or its carriers hold, over its
 * writes' RETURNING (write/readback/deltas.ts deltaCte), with the names they define and the writes, by their index among
 * the statement's, whose RETURNING they read, and each riding read-back's sent statements, in order, then each carried
 * side's fill, a part of no row (write/readback/deltas.ts carriedStash). */
export interface Riding {
	readonly deltas: ReadonlyArray<Cte>
	readonly read: ReadonlyArray<number>
	readonly nameMap: NameMap
	readonly parts: ReadonlyArray<ReadBackPart>
}

/**
 * A single statement's units (runtime/write/parted.ts), by role, each as many of its WITH's CTEs and of its body's
 * arms as it holds, in the order its WITH and its arms hold them: `leading`, the units sent with every part ahead of
 * them, each of CTEs alone and no arm, so delivering no row, the admission's entry (write/program/admission.ts) then
 * the shared sub-queries; `parts`, each write action's part, its CTEs and its one arm, sent where its needs hold, one at
 * least; and `riding`, the riding read-backs' deltas and statements and their arms, one at least, sent with every part,
 * a unit where any rides and none else.
 */
export interface SingleUnits {
	readonly leading: ReadonlyArray<LeadingUnit>
	readonly parts: NonEmptyReadonlyArray<PartUnit>
	readonly riding: ReadonlyArray<RidingUnit>
}

/** A unit of a single statement sent with every part, ahead of them, of CTEs alone (SingleUnits `leading`), each by
 * the name its statement's builder gave it. */
export interface LeadingUnit {
	readonly kind: "leading"
	readonly ctes: NonEmptyReadonlyArray<string>
}

/** A write action's part of a single statement: its CTEs, by name, and its one arm, sent where its needs hold. */
export interface PartUnit {
	readonly kind: "part"
	readonly needs: Needs
	readonly ctes: NonEmptyReadonlyArray<string>
}

/** The riding read-backs of a single statement: their deltas' CTEs and their statements', by name, and their arms, one
 * at least, sent with every part. */
export interface RidingUnit {
	readonly kind: "riding"
	readonly ctes: NonEmptyReadonlyArray<string>
	readonly arms: number
}

/** A unit of a single statement, of any role (SingleUnits). */
type UnitShape = LeadingUnit | PartUnit | RidingUnit

/** A single statement's units in the order its WITH and its arms hold them. */
const unitsInOrder = (units: SingleUnits): NonEmptyReadonlyArray<UnitShape> =>
	concatNonEmpty<UnitShape>(units.leading, extendNonEmpty<UnitShape>(units.parts, units.riding))

export interface SingleStatement {
	readonly ast: Select
	/** The generated names its text holds, which the flight binds it under once, as it settles (artifact.ts
	 * settledArtifact), its units cut from the bound query (`partedOf`). */
	readonly names: NameMap
	readonly params: ReadonlyArray<WriteParamSlot>
	/** The widest part's columns, which every row carries after its tag. */
	readonly width: number
	/** Its units, by role (SingleUnits). */
	readonly units: SingleUnits
}

/** Fresh names at `cursor`: one relation, then `count` columns, the cursor moved past them. */
export const freshNames = (
	cursor: NameCursor,
	count: number
): {
	readonly relation: string
	readonly columns: ReadonlyArray<string>
	readonly nameMap: NameMap
} => {
	const { value, nameMap } = cursor.named((supply) => ({
		relation: supply.relation(internal("single statement part")),
		columns: Array.from({ length: count }, () => supply.column(internal("single statement column")))
	}))
	return { relation: value.relation, columns: value.columns, nameMap }
}

/**
 * A single statement whose writes' parts are named and whose riders are not yet (`openSingleStatement`): where the
 * names past its writes' parts start, which the deltas and read-backs riding it name from, and the statement with them
 * riding it.
 */
export interface OpenSingleStatement {
	readonly end: NameSupplyStart
	readonly finish: (riding: Riding) => SingleStatement
}

/**
 * The parts of the riders `riders` as CTEs of the statement they ride, each its query whole as one CTE: its placeholders
 * numbered past `params`', which it extends, and its names and then each part's own CTE's past every name `nameMap`
 * holds from `start`, which it extends; each with the name and columns its arm reads. One builder for every statement a
 * read-back rides, a single statement (`openSingleStatement`) and a family statement (`ridingFamilyStatement`).
 */
const ridingCtes = <R extends { readonly part: ReadBackPart }>(
	riders: ReadonlyArray<R>,
	params: Array<WriteParamSlot>,
	nameMap: Array<NameMap[number]>,
	start: NameSupplyStart
): ReadonlyArray<{
	readonly rider: R
	readonly name: string
	readonly columns: ReadonlyArray<string>
	readonly cte: Cte
}> => {
	const shifted = riders.map((rider) => {
		const { part } = rider
		const shift = shiftedPart(part.query, part.params, params.length)
		appendAll(params, shift.params)
		appendAll(nameMap, part.nameMap)
		return { rider, query: shift.query, width: part.width }
	})
	const names = new NameCursor(start)
	names.pass(nameMap)
	return shifted.map((part) => {
		const out = freshNames(names, part.width)
		appendAll(nameMap, out.nameMap)
		return {
			rider: part.rider,
			name: out.relation,
			columns: out.columns,
			cte: {
				name: out.relation,
				materialized: "planner",
				use: "read",
				query: namedBody(part.query, out.columns)
			}
		}
	})
}

/** The single statement of the shared sub-queries `shares` and the write parts `writes`, whose generated names start at
 * `start`, past every part's, opened: its writes' parts named, its riders named past them as it finishes. It is a
 * stratum's write actions as one statement, the single-statement realization.
 * Where one snapshot suffices, the stratum's statements are writes of distinct relations whose members all read the
 * stratum's starting state, so they need not be sequential: each is a part of one statement, its CTEs siblings of the
 * others' under one WITH, every member read at the statement's snapshot, which is that starting state. Each part is
 * built as a statement of its own whose generated names start past every name an earlier part used, so no name is
 * defined twice, and whose placeholders number from $1; the statement renumbers each part's placeholders past the
 * earlier parts' and concatenates their encoders. A sub-query several parts read is one CTE of the statement, read by
 * each part in place of the carrier the sequential realization fills, and PostgreSQL evaluates a CTE that several
 * references read once.
 *
 * Each part's outer SELECT becomes a CTE of its own, and the statement's rows are each part's rows behind its tag, its
 * index among the parts, padded with empty texts to the widest part:
 *
 *   WITH "r40"("c90", ...) AS MATERIALIZED (<shared sub-query>),
 *        <part 0's CTEs>, "r50"("c100", "c101") AS (<part 0's outer SELECT>),
 *        <part 1's CTEs>, "r60"("c110", "c111", "c112") AS (<part 1's outer SELECT>)
 *   SELECT 0, "r50"."c100", "r50"."c101", ''::text FROM "r50"
 *   UNION ALL SELECT 1, "r60"."c110", "r60"."c111", "r60"."c112" FROM "r60"
 *
 * The outcome reads each part's rows as its write step's (`writeRows`). Every data-modifying CTE runs to completion
 * whether or not the outer SELECT reads it, and PostgreSQL checks the immediate foreign keys at the end of the
 * statement, after every part. The parts stand in the schedule's order, every relation an immediate key names before
 * the relations that name it.
 *
 * A read-back rides the statement (`riding`) where the statement writes every delta it reads and nothing at or after
 * it changes what it reads (write/schedule/plan.ts placeReadBacks). Its deltas are CTEs over the writes' RETURNING,
 * after the writes' parts, and each of its sent statements is a part after them, its own query whole as one CTE, its
 * rows behind its tag after the writes' tags, padded as theirs are; the runtime reads them as that read-back's
 * statements' rows. No arm orders its rows: an ordered part's rows carry their row number in the part's order, which
 * the runtime reads them back in (lower/parts.ts TaggedPart). A side carried out of the statement for a read-back after
 * the last stratum is a delta CTE too, and its carrier's fill a part after the read-backs' that delivers no row
 * (write/carriers/carriers.ts ridingStash), whose arm PostgreSQL reads to its end all the same. A write whose RETURNING a
 * delta reads is sent whatever its needs. */
export const openSingleStatement = (
	shares: ReadonlyArray<SharedPart>,
	writes: NonEmptyReadonlyArray<WritePart>,
	start: NameSupplyStart
): OpenSingleStatement => {
	const shareCtes: Array<Cte> = []
	const ownParams: Array<WriteParamSlot> = []
	const ownNames: Array<NameMap[number]> = []
	const names = new NameCursor(start)
	for (const part of shares) {
		const shift = shiftedPart(part.query, part.params, ownParams.length)
		shareCtes.push({
			name: part.name,
			materialized: "MATERIALIZED",
			use: "read",
			query: namedBody(shift.query, part.columns)
		})
		appendAll(ownParams, shift.params)
		appendAll(ownNames, part.nameMap)
	}
	const outs = mapNonEmpty(writes, (part) => {
		const statement = part.statement
		/** The statement's WITH, renumbered as its body is: transformSelect keeps a WITH it is given. */
		const { query: body, params: partParams } = shiftedPart(
			statement.ast,
			statement.params,
			ownParams.length
		)
		appendAll(ownParams, partParams)
		appendAll(ownNames, statement.sql.nameMap)
		const out = freshNames(names, part.width)
		appendAll(ownNames, out.nameMap)
		const own: Cte = {
			name: out.relation,
			materialized: "planner",
			use: "read",
			query: namedBody({ ...body, with: { kind: "none" } }, out.columns)
		}
		return {
			name: out.relation,
			columns: out.columns,
			ctes: appendNonEmpty(ctesOfWith(body.with), own),
			needs: statement.needs
		}
	})
	const end = names.at
	const finish = (riding: Riding): SingleStatement => {
		const params: Array<WriteParamSlot> = [...ownParams]
		const nameMap: Array<NameMap[number]> = [...ownNames, ...riding.nameMap]
		const rides = ridingCtes(
			riding.parts.map((part) => ({ part })),
			params,
			nameMap,
			end
		)
		const rideCtes = [...riding.deltas, ...rides.map((r) => r.cte)]
		const ctes = concatNonEmpty(
			shareCtes,
			extendNonEmpty(
				flatMapNonEmpty(outs, (o) => o.ctes),
				rideCtes
			)
		)
		const { body, width } = taggedParts(extendNonEmpty<PartRows>(outs, rides))
		const ast: Select = { ...select(body), with: { kind: "ctes", recursive: false, ctes } }
		const read = new Set(riding.read)
		const units: SingleUnits = {
			leading: isNonEmpty(shareCtes)
				? [{ kind: "leading", ctes: mapNonEmpty(shareCtes, (c) => c.name) }]
				: [],
			parts: mapNonEmpty(outs, (o, at): PartUnit => ({
				kind: "part",
				needs: read.has(at) ? always : o.needs,
				ctes: mapNonEmpty(o.ctes, (c) => c.name)
			})),
			riding: isNonEmpty(rideCtes)
				? [{ kind: "riding", ctes: mapNonEmpty(rideCtes, (c) => c.name), arms: rides.length }]
				: []
		}
		return { ast, names: nameMap, params, width, units }
	}
	return { end, finish }
}

/**
 * A single statement as it is printed (sql/print-once.ts printedOnce), every CTE PostgreSQL would inline printed in
 * place, and its units with the CTEs each still prints: a CTE printed in place leaves its unit's CTEs, and its text goes
 * where its one reference stands, which is in its own unit, since a part reads only its own CTEs and the shared ones,
 * which are MATERIALIZED, and a riding read-back reads only its own and the writes' RETURNING, which write.
 */
/** How many of a single statement's arms a unit holds: a leading unit none, a part one, the riding unit its riders'. */
const unitArms = (unit: UnitShape): number => {
	switch (unit.kind) {
		case "leading":
			return 0
		case "part":
			return 1
		case "riding":
			return unit.arms
	}
}

/**
 * Where each CTE of a single statement's query `ast` stands among its units (`units`, in order), by the name its
 * builder gave it, and each arm, by position; a defect where a CTE printed in place in `query` (sql/print-once.ts
 * inPlaceSites), `ast` or its bound form, whose CTEs `built` names by the builder's names, is read in a unit other than
 * its own: a part reads only its own CTEs and the shared ones, which are MATERIALIZED, and a riding read-back only its
 * own and the writes' RETURNING, which write, so a CTE printed in place goes where its one reference stands.
 */
const unitsInPlace = (
	query: Select,
	built: (name: string) => string,
	unitOfCte: ReadonlyMap<string, number>,
	unitOfArm: ReadonlyArray<number>
): void => {
	const ctes = ctesOfWith(query.with)
	const arms = query.body.kind === "setOp" ? query.body.arms : [query.body]
	for (const [name, site] of inPlaceSites(query)) {
		const reader =
			site.kind === "cte"
				? unitOfCte.get(built(defined(ctes[site.at], "a reading CTE").name))
				: unitOfArm[arms.findIndex((arm) => readsCte(arm, name))]
		if (reader !== unitOfCte.get(built(name))) {
			defect(`a single statement's CTE ${name}, printed in place, is read in another unit`)
		}
	}
}

/** Whether a single statement's arm reads the CTE `name`. */
const readsCte = (arm: OperandBody, name: string): boolean => {
	let reads = false
	visitSelect(
		{
			kind: "select",
			with: { kind: "none" },
			body: arm,
			orderBy: [],
			limit: { kind: "all" },
			offset: { kind: "none" },
			fence: "none"
		},
		{
			...inertVisitor,
			fromItem: (item) => {
				reads ||= item.kind === "cte" && item.name === name
			}
		}
	)
	return reads
}

/**
 * A single statement's text by its units (runtime/write/parted.ts Parted), cut from `bound`, its query `ast` as it was
 * bound (sql/bind.ts), placeholders `params` and all, after every rewrite of its forms (write/program/slot-carriers.ts),
 * printed once again (sql/print.ts commandsOf): a CTE the binding left one reference to, a held key's membership no
 * longer stated (sql/bind.ts impliedMembership), is printed in place, in its unit, as in the whole. A unit holds its
 * CTEs by the names the statement's builder gave them (UnitShape `ctes`); binding renames every CTE, and binds the
 * query printed once (sql/print-once.ts printedOnce) keeping its CTEs' order, so the bound CTE at each position is the
 * one `ast` printed once keeps there. So its units sent together are the whole text byte for byte: each unit's CTEs and
 * arms as the printer prints them in the whole, cut at its placeholders as the printer prints them (sql/print.ts
 * printCut), never read again from the text. A unit's placeholders are a block of the statement's, after the blocks of
 * the units before it: each part was built as a statement of its own, its placeholders numbered past the earlier
 * parts' (`openSingleStatement`), and a rewrite numbers the placeholders it keeps again in order.
 */
export const partedOf = <Slot>(
	ast: Select,
	bound: Select,
	params: ReadonlyArray<Slot>,
	units: SingleUnits
): Parted<Slot> => {
	const inOrder = unitsInOrder(units)
	const once = printedOnce(ast)
	const armsOf = (q: SqlStatement) =>
		q.kind === "select" ? (q.body.kind === "setOp" ? q.body.arms.length : 1) : 0
	const kept = once.kind === "select" ? ctesOfWith(once.with).map((c) => c.name) : []
	if (
		bound.with.kind === "none" ||
		bound.with.ctes.length !== kept.length ||
		armsOf(bound) !== armsOf(once)
	) {
		defect("a single statement bound keeps each CTE and each arm it keeps printed once")
	}
	const builtNames = new Map(
		bound.with.ctes.map((c, at) => [c.name, defined(kept[at], "a kept CTE")] as const)
	)
	const built = (name: string): string => defined(builtNames.get(name), "a bound CTE's own name")
	const unitOfCte = new Map(
		inOrder.flatMap((unit, at) => unit.ctes.map((name) => [name, at] as const))
	)
	const unitOfArm = inOrder.flatMap((unit, at) => Array.from({ length: unitArms(unit) }, () => at))
	unitsInPlace(ast, (name) => name, unitOfCte, unitOfArm)
	unitsInPlace(bound, built, unitOfCte, unitOfArm)
	const printed = printedOnce(bound)
	if (printed.kind !== "select" || printed.with.kind === "none") {
		defect(
			"a single statement bound and printed once is a SELECT under a WITH: its units' arms read CTEs"
		)
	}
	const ctes = printed.with.ctes
	const body = printed.body
	const arms = body.kind === "setOp" ? body.arms : [body]
	let arm = 0
	let placed = 0
	/**
	 * A unit's CTEs' text and its arms' texts, each with its placeholders cut out: they are one block of the statement's,
	 * after the blocks of the units before it, read by its CTEs and its arms alike, since a CTE a part reads once is
	 * printed in its arm (sql/print-once.ts).
	 */
	const unitTexts = (
		at: number,
		armCount: number
	): {
		readonly ctes: CutText
		readonly arms: ReadonlyArray<CutText>
		readonly params: ReadonlyArray<Slot>
	} => {
		const cores = arms.slice(arm, arm + armCount).map((a) => {
			if (a.kind !== "core") {
				defect("a single statement's arm is a core")
			}
			return a
		})
		arm += armCount
		const cut = printCut(
			ctes.filter((c) => unitOfCte.get(built(c.name)) === at),
			cores
		)
		const from = placed
		const holes = cutTexts([cut.ctes, ...cut.arms], from)
		placed = from + holes.count
		const [cteCut, ...armCuts] = holes.texts
		return {
			ctes: defined(cteCut, "a unit's CTEs' text"),
			arms: armCuts,
			params: params.slice(from, placed)
		}
	}
	const parted = mapNonEmpty(inOrder, (unit, at): PartedUnit<Slot> => {
		switch (unit.kind) {
			case "leading":
			case "riding": {
				const texts = unitTexts(at, unitArms(unit))
				return { kind: "always", ctes: texts.ctes, arms: texts.arms, params: texts.params }
			}
			case "part": {
				const texts = unitTexts(at, 1)
				return {
					kind: "part",
					needs: unit.needs,
					ctes: texts.ctes,
					arm: defined(texts.arms[0], "a part's one arm"),
					params: texts.params
				}
			}
		}
	})
	if (arm !== arms.length || placed !== params.length) {
		defect("a single statement's units hold its every CTE, arm and placeholder")
	}
	return { units: parted }
}

/**
 * A whole statement's text as the one part of a statement sent whole (runtime/write/parted.ts Parted), sent where
 * `needs`, its step's (runtime/write/steps.ts sentWhere), hold, so its form is sent where its step is and nowhere else:
 * no CTE of its own, its arm `bound` printed once, cut at its placeholders and its input holes, `params` all of them,
 * so the part assembles into the statement's text byte for byte.
 */
export const wholeOf = <Slot>(
	bound: Dml,
	params: ReadonlyArray<Slot>,
	needs: Needs
): Parted<Slot> => {
	const cut = cutTexts([printStatementCut(bound)], 0)
	const [arm] = cut.texts
	if (cut.count !== params.length || arm === undefined || cut.texts.length !== 1) {
		return defect("a whole statement's one text reads its every placeholder")
	}
	return { units: [{ kind: "part", needs, ctes: { head: "", holes: [] }, arm, params }] }
}

/**
 * The texts of a unit, its CTEs' and its arms', cut at their placeholders (sql/print.ts CutPrint), which follow the
 * statement's first `from`, as holes (CutText): each its placeholder's index among the unit's, and how many the unit
 * holds, its placeholders, read by any of its texts, being the next block of the statement's.
 */
const cutTexts = (
	texts: ReadonlyArray<CutPrint>,
	from: number
): { readonly texts: ReadonlyArray<CutText>; readonly count: number } => {
	const numbers = new Set<number>()
	const placeholderHole = (hole: PlaceholderHole): PlaceholderTextHole => {
		if (hole.number <= from) {
			defect(`a placeholder $${hole.number} of a single statement's unit after $${from}`)
		}
		numbers.add(hole.number)
		return { kind: "placeholder", hole: hole.number - from - 1, type: hole.type, after: hole.after }
	}
	const cutText = (text: CutPrint): CutText => ({
		head: text.head,
		holes: text.holes.map((hole): CutTextHole => {
			switch (hole.kind) {
				case "placeholder":
					return placeholderHole(hole)
				case "input":
					return {
						kind: "input",
						stage: hole.stage,
						staged: hole.staged,
						bound: { head: hole.bound.head, holes: hole.bound.holes.map(placeholderHole) },
						after: hole.after
					}
			}
		})
	})
	const cut = texts.map(cutText)
	const count = maxOf([...numbers], from) - from
	if (numbers.size !== count) {
		defect(`the placeholders of a single statement's unit after $${from} are a block`)
	}
	return { texts: cut, count }
}

/**
 * The family statement `family` with read-backs riding it or sides carried out of it (write/program/compile.ts
 * placeFamily): `deltas`, each added side a rider reads or a carrier holds, CTEs over the statement's inserts' RETURNING,
 * named by `deltaNames`, after its own CTEs; then each rider's statement, a carried side's fill among them, whole as one
 * CTE, its placeholders numbered past the statement's and every earlier rider's, its
 * names past `cursor`; and its rows behind `tag`, an arm after the family's, every arm padded with empty texts to the
 * widest, the family's tags and its riders' integers alike, as a single statement's riders ride it
 * (`openSingleStatement`).
 */
export const ridingFamilyStatement = (
	family: FamilyWriteSql,
	deltas: ReadonlyArray<Cte>,
	deltaNames: NameMap,
	riders: ReadonlyArray<{ readonly part: ReadBackPart; readonly tag: number }>,
	cursor: NameSupplyStart
): {
	readonly ast: Select
	readonly sql: UnprintedSql
	readonly params: ReadonlyArray<WriteParamSlot>
	readonly width: number
} => {
	const width = maxOf([family.width, ...riders.map((r) => r.part.width)], 0)
	const params: Array<WriteParamSlot> = [...family.params]
	const nameMap: Array<NameMap[number]> = [...family.sql.nameMap, ...deltaNames]
	const pad = (count: number): ReadonlyArray<Target> =>
		Array.from({ length: count }, () => target(lit.text("", types.text)))
	const ctes = ridingCtes(riders, params, nameMap, cursor)
	const arms = ctes.map((own): SetArm =>
		provedCore(
			"keyed",
			[
				target(lit.int(own.rider.tag, types.integer)),
				...own.columns.map((c) => target(col(own.name, c))),
				...pad(width - own.columns.length)
			],
			[cteRef(own.name)],
			[]
		)
	)
	/** The family's own arm, padded to the riders' width. */
	const padded = (arm: SetArm): SetArm => {
		if (arm.kind !== "core") {
			return arm
		}
		return arm.distinct === false
			? { ...arm, targets: [...arm.targets, ...pad(width - family.width)] }
			: { ...arm, targets: extendNonEmpty(arm.targets, pad(width - family.width)) }
	}
	const ast: Select = {
		...select(unionAll("disjoint", extendNonEmpty(mapNonEmpty(family.arms, padded), arms))),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: extendNonEmpty(family.ctes, [...deltas, ...ctes.map((r) => r.cte)])
		}
	}
	return { ast, sql: { nameMap }, params, width }
}
