import { isNonEmpty, type NonEmptyReadonlyArray } from "#text/base/nonempty.ts"
import * as Result from "#text/base/result.ts"

/** The prefix of every defect's message, each line's of a defect met at several places (Defect). */
const defectPrefix = "grizzle internal invariant: "

/** A defect a compile met: what broke, and where it was met, its outermost place first (a login, a role, a program). */
export interface MetDefect {
	readonly at: ReadonlyArray<string>
	readonly what: string
}

/** A met defect's line: its places, then what broke; what broke alone where it was met at no place. */
const metText = (met: MetDefect): string =>
	met.at.length === 0 ? met.what : `${met.at.join(", ")}: ${met.what}`

/**
 * A defect of the compiler, never a property of its input: every invariant it met broken (`met`, in the order met, each
 * at the places it was met), beside the refusals of its input met with them (`beside`, each refusal's message). An
 * invariant's break (defined, invariant, defect) is one, met at no place; a compile that goes on past a defect of one
 * item to the next (DefectLog) throws every one it met as one, where each stopped the run that met it, which showed one
 * defect per run and named no login, role or program of it. It is the one Error a defect throws, so the log catches
 * defects alone, never another Error.
 */
export class Defect extends Error {
	readonly met: NonEmptyReadonlyArray<MetDefect>
	readonly beside: ReadonlyArray<string>
	constructor(met: NonEmptyReadonlyArray<MetDefect>, beside: ReadonlyArray<string>) {
		super(
			[
				...met.map((m) => `${defectPrefix}${metText(m)}`),
				...(beside.length === 0 ? [] : ["and beside them, refused:", ...beside])
			].join("\n")
		)
		this.met = met
		this.beside = beside
	}
}

/** The break of the invariant `what`, met at no place. */
const broken = (what: string): Defect => new Defect([{ at: [], what }], [])

/**
 * Internal invariants: a value the surrounding code has already established is there, such as the frame on a
 * nonempty stack or the entry of an id the traversal has checked against its table, which a read of an array or a map
 * types as possibly absent: the value, which no such read holds as null, with its absence ruled out.
 *
 * A violation is a defect of the compiler, never a property of its input, so it throws an Error rather than returning
 * a CompileError, as reading the missing value would have thrown.
 */
export const defined = <A>(value: A, invariant: string): NonNullable<A> => {
	if (value === undefined || value === null) {
		throw broken(invariant)
	}
	return value
}

/**
 * A condition the surrounding code has already established, such as a value of a closed shape the code built itself.
 * It narrows like any assertion: after `invariant(isKey(value), ...)`, value is a key.
 */
export const invariant: (condition: boolean, what: string) => asserts condition = (
	condition,
	what
) => {
	if (!condition) {
		throw broken(what)
	}
}

/**
 * An invariant's break, thrown where it is found: `defect(what)` ends the code that found it, and an effect dies of one
 * as `Effect.sync(() => defect(what))`. No caller holds the Error, so none can build it and drop it: SUBMITKEY's up-cast
 * refusal (ir/expr.ts builtExpr) built its defect with no `throw`, and no up-cast was ever refused (lane REDS-PHYS,
 * 2026-11-26).
 */
export const defect: (what: string) => never = (what) => {
	throw broken(what)
}

/**
 * The defects a compile meets as it runs its items (`kept`), each at the place it met it, so a defect of one item ends
 * that item alone and the compile goes on to the next; `body`'s answer once it ran every item (defectsKept). Each
 * defect and refusal is kept once, by its text: a compile that runs an item again (program/isolation/borrows.ts
 * regroupedChanges, which compiles again every member it kept none of) meets its defect again, the same one.
 */
export class DefectLog {
	readonly #met: Array<MetDefect> = []
	readonly #beside: Array<string> = []
	readonly #seen = new Set<string>()

	/**
	 * `run`'s value, or the defect it died of, each invariant of it kept at `at` before its own places, beside the
	 * refusals met with them (Defect). Anything else `run` throws is no defect, and is thrown on.
	 */
	kept<A>(at: string, run: () => A): Result.Result<A, Defect> {
		const ran = Result.catchSignal(Defect, run)
		if (Result.isErr(ran)) {
			for (const m of ran.error.met) {
				const placed = { at: [at, ...m.at], what: m.what }
				if (this.#first(`${defectPrefix}${metText(placed)}`)) {
					this.#met.push(placed)
				}
			}
			for (const refusal of ran.error.beside) {
				if (this.#first(refusal)) {
					this.#beside.push(refusal)
				}
			}
		}
		return ran
	}

	/** Whether the log meets `text` first now, which it then holds as met. */
	#first(text: string): boolean {
		const first = !this.#seen.has(text)
		this.#seen.add(text)
		return first
	}

	/**
	 * Every defect kept, in the order met, thrown as one (Defect) beside every refusal met with them, an inner log's and
	 * `beside`; nothing where none was.
	 */
	settle(beside: ReadonlyArray<string>): void {
		const met = this.#met
		if (isNonEmpty(met)) {
			throw new Defect(met, [...this.#beside, ...beside])
		}
	}
}

/**
 * `body`'s answer, run over a log of its own (DefectLog), which it keeps every item's defect in: every defect kept
 * thrown as one once `body` answers (Defect), beside the refusals `refused` reads of its answer, however it answers.
 */
export const defectsKept = <A>(
	body: (log: DefectLog) => A,
	refused: (answer: A) => ReadonlyArray<string>
): A => {
	const log = new DefectLog()
	const answer = body(log)
	log.settle(refused(answer))
	return answer
}
