/**
 * A single statement sent by its parts (write/program/single.ts openSingleStatement): its text as units, each printed
 * by the engine where the write compiles, so a call sends exactly the parts its inputs may give rows, and no other
 * part's text, placeholder or trigger.
 *
 * A single statement is one WITH of sibling CTEs and one UNION ALL of tagged arms:
 *
 *   WITH <a unit's CTEs>,
 *   <the next unit's CTEs>,
 *   ...
 *   <a unit's arm>
 *   UNION ALL
 *   <the next unit's arm>
 *   ...
 *
 * Its units, in that order: its shared sub-queries, sent with every part (`always`, no arm); each write action's part,
 * its CTEs and its arm, sent where the part's needs hold over the call's inputs (`part`, ir/needs.ts); and its riding
 * read-backs' deltas and statements, sent always, with every part whose delta they read, whose needs are then `always`.
 * A call's text is the units it sends, assembled as the printer prints the whole (sql/print.ts withBlock, bodyBlock), so
 * the text of a call that sends every unit is the whole statement's byte for byte, and each unit's text is the whole's
 * in every call. Each arm keeps its tag, the part's index among all the statement's parts, and the whole statement's
 * width, so a call's rows read as the whole statement's do (steps.ts writeRows), a part not sent having none. A unit's
 * placeholders are its own, read by its CTEs and its arms alike (a CTE its arm reads once is printed in the arm,
 * sql/print-once.ts), and number after the placeholders of the units the call sends before it (CutText); a unit whose
 * CTEs are all printed in its arms holds no CTE text, and adds none to the WITH. A call that sends no part and no riding
 * read-back sends no statement (`sentUnits`).
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import { holds, type NeededInput, type Needs } from "#compiler/ir/needs.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"

/**
 * A unit's text with its holes cut out: `head`, then each hole with the text after it. A hole is a placeholder, the
 * index of the placeholder among its unit's own (PartedUnit `params`) and the type it is cast to there, so the text
 * numbers its placeholders after however many the units sent before it hold; or a relation input's FROM item, with its
 * two fills, printed where the write compiled (sql/print.ts inputHole): `staged`, the read of its stage, and `bound`, the
 * read of its Bind arrays, cut at their placeholders. A call sends one fill for every input hole, by its transport
 * (Transport).
 */
export interface CutText {
	readonly head: string
	readonly holes: ReadonlyArray<CutTextHole>
}

/** A placeholder of a cut text: its index among its unit's placeholders, the type it is cast to there, and the text
 * after it. */
export interface PlaceholderTextHole {
	readonly kind: "placeholder"
	readonly hole: number
	readonly type: string
	readonly after: string
}

/** A text holding placeholders and no input hole, cut at them: an input's Bind fill. */
export interface PlaceholderText {
	readonly head: string
	readonly holes: ReadonlyArray<PlaceholderTextHole>
}

/** One hole of a cut text (CutText). */
export type CutTextHole =
	| PlaceholderTextHole
	| {
			readonly kind: "input"
			readonly stage: string
			readonly staged: string
			readonly bound: PlaceholderText
			readonly after: string
	  }

/**
 * How a call delivers its relation inputs (runtime/write/transport.ts): each by its Bind arrays (`bound`), or each by
 * the stage its rows are copied into before its statements run (`staged`). One call takes one transport.
 */
export type InputTransport = "bound" | "staged"

/**
 * One unit of a single statement (see the header): its CTEs' text, its arms and its placeholders, by `Slot`, which the
 * compile, the served file and a loaded write each hold their own form of. A part is sent where its needs hold, any
 * other unit with every statement it is a unit of.
 */
export type PartedUnit<Slot> =
	| {
			readonly kind: "always"
			readonly ctes: CutText
			readonly arms: ReadonlyArray<CutText>
			readonly params: ReadonlyArray<Slot>
	  }
	| {
			readonly kind: "part"
			readonly needs: Needs
			readonly ctes: CutText
			readonly arm: CutText
			readonly params: ReadonlyArray<Slot>
	  }

/** A single statement's text by its units, in the order the whole statement holds them. */
export interface Parted<Slot> {
	readonly units: NonEmptyReadonlyArray<PartedUnit<Slot>>
}

declare const assembledTextBrand: unique symbol

/**
 * A single statement's text for the units a call sends, assembled of the texts the engine printed (`assembled`), minted
 * here alone, so the text a call sends is a served statement's and nothing a caller wrote.
 */
export type AssembledText = string & { readonly [assembledTextBrand]: true }

const mint = nominal<string, AssembledText>()

/** A write statement's text as an execution sends it: printed whole by the engine, or a single statement's assembled
 * of its printed units for the units a call sends. */
export type WriteText = EmittedText | AssembledText

/** The placeholders `cut` reads under `transport`, by their indexes among its unit's, into `read`. */
const readHoles = (cut: CutText, transport: InputTransport, read: Set<number>): void => {
	for (const hole of cut.holes) {
		switch (hole.kind) {
			case "placeholder":
				read.add(hole.hole)
				break
			case "input":
				switch (transport) {
					case "bound":
						for (const inner of hole.bound.holes) {
							read.add(inner.hole)
						}
						break
					case "staged":
						break
				}
		}
	}
}

/**
 * A unit's texts under `transport`: the placeholders they read, in index order, each numbered by its rank among them
 * after `before` placeholders of the units before it, so a unit's every placeholder, which its texts read under
 * "bound", is numbered as its index; and the stages its staged input holes read, each once, with the slots of its
 * input's arrays. The type of each placeholder its text casts first is held in `types` at its number.
 */
class Placing<Slot> {
	readonly #ranks: ReadonlyMap<number, number>
	readonly #before: number
	readonly #types: Map<number, string>
	readonly #transport: InputTransport
	readonly #stages: Map<string, ReadonlyArray<Slot>>
	readonly #params: ReadonlyArray<Slot>

	constructor(
		cuts: ReadonlyArray<CutText>,
		params: ReadonlyArray<Slot>,
		before: number,
		types: Map<number, string>,
		transport: InputTransport,
		stages: Map<string, ReadonlyArray<Slot>>
	) {
		const read = new Set<number>()
		for (const cut of cuts) {
			readHoles(cut, transport, read)
		}
		if (transport === "bound" && read.size !== params.length) {
			defect("a unit's texts read every placeholder it holds")
		}
		this.#ranks = new Map([...read].toSorted((x, y) => x - y).map((hole, rank) => [hole, rank]))
		this.#before = before
		this.#types = types
		this.#transport = transport
		this.#stages = stages
		this.#params = params
	}

	/** The unit's placeholders its texts read, in number order. */
	get params(): ReadonlyArray<Slot> {
		return [...this.#ranks.keys()].map((hole) =>
			defined(this.#params[hole], "a read placeholder's slot")
		)
	}

	placed(cut: CutText): string {
		let text = cut.head
		for (const hole of cut.holes) {
			switch (hole.kind) {
				case "placeholder":
					text += `${this.#placeholder(hole)}${hole.after}`
					break
				case "input":
					switch (this.#transport) {
						case "bound":
							text += `${hole.bound.holes.reduce((out, inner) => `${out}${this.#placeholder(inner)}${inner.after}`, hole.bound.head)}${hole.after}`
							break
						case "staged":
							this.#stages.getOrInsert(
								hole.stage,
								hole.bound.holes.map((inner) =>
									defined(this.#params[inner.hole], "an input's placeholder's slot")
								)
							)
							text += `${hole.staged}${hole.after}`
					}
			}
		}
		return text
	}

	/** A placeholder spelled `$n::type`, its number its rank, its type recorded where its text casts it first. */
	#placeholder(hole: PlaceholderTextHole): string {
		const number = this.#before + defined(this.#ranks.get(hole.hole), "a read placeholder's rank")
		this.#types.getOrInsert(number, hole.type)
		return `$${number + 1}::${hole.type}`
	}
}

/**
 * The units of a call's statement and the key they are memoized by, or none where the call sends no statement: every
 * part whose needs hold where `holdsFact` says which inputs hold a fact, and every other unit, when some part or a
 * riding read-back's arm is sent. The key is the indexes of the units sent.
 */
export const sentUnits = <Slot>(
	parted: Parted<Slot>,
	holdsFact: (input: NeededInput) => boolean
):
	| { readonly key: string; readonly units: NonEmptyReadonlyArray<PartedUnit<Slot>> }
	| undefined => {
	const units: Array<PartedUnit<Slot>> = []
	const at: Array<number> = []
	let rows = false
	for (const [i, unit] of parted.units.entries()) {
		if (unit.kind === "part" && !holds(unit.needs, holdsFact)) {
			continue
		}
		units.push(unit)
		at.push(i)
		rows ||= unit.kind === "part" || unit.arms.length > 0
	}
	return rows && isNonEmpty(units) ? { key: at.join(","), units } : undefined
}

/**
 * The text of `units` under `transport`, their placeholders in order, each placeholder's type (core/prepared.ts
 * PlaceholderTypes) and the stages its staged input holes read, each with the slots of its input's arrays: their CTEs
 * after one WITH, each unit's placeholders numbered after the units' before it, and their arms joined by UNION ALL, as
 * the printer joins a WITH's CTEs and a set operation's arms (see the header). A unit's CTEs precede its arms in the
 * text, so a placeholder's type is the cast its unit's first text of it holds, as the printer records it.
 */
export const assembled = <Slot>(
	units: NonEmptyReadonlyArray<PartedUnit<Slot>>,
	transport: InputTransport
): {
	readonly text: AssembledText
	readonly params: ReadonlyArray<Slot>
	readonly types: PlaceholderTypes
	readonly stages: ReadonlyArray<{ readonly stage: string; readonly slots: ReadonlyArray<Slot> }>
} => {
	const ctes: Array<string> = []
	const arms: Array<string> = []
	const params: Array<Slot> = []
	const types = new Map<number, string>()
	const stages = new Map<string, ReadonlyArray<Slot>>()
	for (const unit of units) {
		const own = unit.kind === "part" ? [unit.arm] : unit.arms
		const placing = new Placing(
			[unit.ctes, ...own],
			unit.params,
			params.length,
			types,
			transport,
			stages
		)
		const text = placing.placed(unit.ctes)
		if (text !== "") {
			ctes.push(text)
		}
		for (const arm of own) {
			arms.push(placing.placed(arm))
		}
		appendAll(params, placing.params)
	}
	const head = ctes.length === 0 ? "" : `WITH ${ctes.join(",\n")}\n`
	return {
		text: mint(`${head}${arms.join("\nUNION ALL\n")}`),
		params,
		types: params.map((_, i) =>
			defined(types.get(i), `placeholder $${i + 1} of an assembled statement is cast`)
		),
		stages: [...stages].map(([stage, slots]) => ({ stage, slots }))
	}
}
