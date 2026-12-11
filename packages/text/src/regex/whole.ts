import { codePointAt, codePointUnits } from "@bjornpagen/grizzle-text/text"
import { defect } from "#text/base/invariant.ts"
import * as Result from "#text/base/result.ts"
import { type CharSet, domain } from "#text/regex/charset.ts"
import type { DfaBounded, DfaLimits } from "#text/regex/dfa.ts"
import { regexDfaLimits } from "#text/regex/limits.ts"
import { type CountOp, type Nfa, type NfaEdge, scopesOf } from "#text/regex/nfa.ts"
import { type CharPartition, partitionOf, partitionWork } from "#text/regex/partition.ts"
import { cell, entry } from "#text/regex/table.ts"

/**
 * A pattern's whole search automaton as membership runs it, a deterministic counter automaton: built in full where the
 * matcher is made, within the text analysis's bounds (limits.ts regexDfaLimits), every stage of its construction
 * charged to them as it runs, so a pattern past them is refused with what the construction spent where it stopped
 * (dfa.ts DfaBounded), and no text a matcher reads makes it build, allocate or forget anything.
 *
 * Its states are the subset construction's (subset.ts), the NFA's search language with its start re-entered at every
 * position, `^` only before the first code point, `$` only after the last, and the accept state absorbing; but a
 * subset holds each counter of a counted repetition (nfa.ts CountOp) relative to one register of its repetition, the
 * least iterations any of its configurations has counted (Term), so the subsets a flat count walks through, `a{0,5000}`
 * or a word minimum's `(\s+\S+){4999,}`, are one subset whatever the count, its register the count so far. A
 * repetition entered afresh where the subset holds it counted already keeps its iterations as they are (an absolute
 * term), so the subsets of counts that overlap, as nested and ambiguous counts make them, are distinct, and a pattern
 * whose overlaps multiply passes the bounds and is refused.
 *
 * A subset's transitions read its registers only through the guards of its counters' operations, each comparing one
 * register plus an offset with its repetition's least count or its copies, and a step moves an offset by one at most
 * (an iteration consumes a code point, or counts only once it has), so the registers' values fall into finitely many
 * classes, cut at each bound less each offset and one either side (Abstract classLows), within each of which every
 * transition is the same: the automaton's states are a subset and a class of each of its registers (a node), each node
 * one row of a table by atom, each cell its target subset and how its registers move: by a constant, or to a value.
 *
 * A text of n code points costs n steps, each the binary search of its code point's segment of the alphabet, one lookup
 * of its cell, its registers moved and classed: linear in the text whatever the counts. A code point no admitted text
 * holds, a NUL or a lone surrogate, lies in no segment, and its text belongs to no language, since no PostgreSQL text
 * value spells it.
 *
 * A pattern is admitted where either of two constructions completes within the bounds (Counting), the concrete one
 * first: the subset construction's own, each counter as counted, which holds a pattern whose counts it copies at least
 * as few states as the counted one would, and then the counted one, which holds a flat count at a handful.
 *
 * The construction charges, against regexDfaLimits maxWork, the alphabet's partition (the segments each set holds,
 * counted before any is cut), every configuration a closure visits as it visits it and one for each of its counters,
 * each set edge's target the atoms its set holds, each subset's dense table of its registers' classes, each transition's source subset
 * for each atom it is read on, and each node's row of the table (its atoms); and against maxStates, each node. So the
 * matcher's memory and the time to make or refuse it are bounded by the limits whatever the pattern: both constructions
 * are charged to one meter (Meter), so a pattern the concrete one refuses past the work is refused so, with what it
 * spent, the counted one never begun; the NFA's edges are charged before they are read, each set by its ranges, and
 * each transition's target nodes, every class its registers may reach, before they are found or made.
 */

/**
 * A counter's value in a configuration: its iterations relative to its repetition's register (`rel`), or as counted
 * (absolute), and whether the iteration under way consumed a code point (`flag`, a repetition that counts consuming
 * iterations, nfa.ts NfaRepeat consuming).
 */
interface Term {
	readonly rel: boolean
	readonly n: number
	readonly flag: 0 | 1
}

/** A configuration of the automaton: an NFA state and the counters of the repetitions around it, outermost first. */
interface Config {
	readonly state: number
	readonly terms: ReadonlyArray<Term>
}

/** How a step moves the register of a repetition its target subset holds: by `n` from its own, or to `n`. */
interface Move {
	readonly repeat: number
	readonly kind: "add" | "set"
	readonly n: number
}

/** A subset of configurations, its counters relative to its registers, and the classes of its registers' values. */
interface Abstract {
	readonly id: number
	/** The configurations' numbers, ascending. */
	readonly configs: ReadonlyArray<number>
	/** Whether it is the initial subset, whose closure at the end of the text reads the start. */
	readonly initial: boolean
	/** Whether it is the sink a match reached. */
	readonly done: boolean
	/** The repetitions it holds a register of, ascending. */
	readonly registers: ReadonlyArray<number>
	/** For each register, the least value of each class of its values, ascending, the first 0. */
	readonly classLows: ReadonlyArray<ReadonlyArray<number>>
	/** Its nodes by their classes' mixed-radix number (radixOf). */
	readonly nodes: Map<number, number>
}

/** A cell of the table: the target subset and how each of its registers moves, in the order of its registers. */
interface Cell {
	readonly to: number
	readonly moves: ReadonlyArray<Move>
}

/**
 * How a construction holds a counted repetition's counters: each as the iterations it counted, the subset
 * construction's own configurations, whose subsets number a flat count's copies; or relative to its repetition's
 * register, a flat count's subsets one whatever the count, its register's classes the price of each.
 */
type Counting = "concrete" | "counted"

/**
 * The work a matcher's making has charged (`work`), across every construction it attempts (WholeMatcher.of), so the
 * making costs at most maxWork whatever attempts it makes: a construction refused past the bound leaves none for the
 * next.
 */
interface Meter {
	work: number
}

/** The construction stopped past a bound: the bound and what it spent. */
class Passed extends Error {
	readonly bounded: DfaBounded

	constructor(bounded: DfaBounded) {
		super(`the construction passes ${bounded.limit}`)
		this.bounded = bounded
	}
}

/** The class a value falls in, among classes whose least values are `lows`, ascending from 0. */
const classOf = (lows: ArrayLike<number>, value: number): number => {
	let lo = 0
	let hi = lows.length - 1
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1
		if (entry(lows, mid) <= value) {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	return lo
}

/** The construction of a pattern's counter automaton, within `limits`, throwing Passed past them. */
class Construction {
	readonly nfa: Nfa
	readonly limits: DfaLimits
	readonly counting: Counting
	readonly alphabet: CharPartition
	/** Each NFA edge's set's position among the distinct sets, -1 for an edge of no set. */
	readonly #edgeSets: ReadonlyArray<ReadonlyArray<number>>
	/** Each state's chain of repetitions, outermost first (nfa.ts scopesOf). */
	readonly #chains: ReadonlyArray<ReadonlyArray<number>>
	readonly #meter: Meter
	readonly #configs: Array<Config> = []
	readonly #configNumbers = new Map<string, number>()
	readonly abstracts: Array<Abstract> = []
	readonly #abstractNumbers = new Map<string, number>()
	/** Each node's subset and its registers' classes. */
	readonly nodes: Array<{ readonly abstract: number; readonly classes: ReadonlyArray<number> }> = []
	readonly accepts: Array<boolean> = []
	readonly cells: Array<Cell> = []
	readonly #cellNumbers = new Map<string, number>()
	/** The table: each node's cell on each atom, at node × atoms + atom. */
	readonly table: Array<number> = []
	/** The start state's configuration, where the search begins at every position. */
	readonly start: number
	#mark = new Int32Array(64)
	#stamp = 0

	constructor(nfa: Nfa, limits: DfaLimits, counting: Counting, meter: Meter) {
		this.nfa = nfa
		this.limits = limits
		this.counting = counting
		this.#meter = meter
		const sets: Array<CharSet> = []
		const positions = new Map<string, number>()
		this.charge(
			nfa.edges.reduce(
				(n, edges) =>
					n + 1 + edges.reduce((m, e) => m + 1 + (e.kind === "set" ? e.set.length : 0), 0),
				0
			)
		)
		this.#edgeSets = nfa.edges.map((edges) =>
			edges.map((e) => {
				if (e.kind !== "set") {
					return -1
				}
				const key = e.set.flat().join(",")
				const known = positions.get(key)
				if (known !== undefined) {
					return known
				}
				positions.set(key, sets.length)
				sets.push(e.set)
				return sets.length - 1
			})
		)
		this.charge(partitionWork(sets, domain))
		this.alphabet = partitionOf(sets, domain)
		this.#chains = scopesOf(nfa).map((s) => s.chain)
		this.start = this.#number({ state: nfa.start, terms: [] })
	}

	/** The work the matcher's making has charged so far, every attempt's (Meter). */
	get work(): number {
		return this.#meter.work
	}

	/** Charges `visits` to the making's work, throwing Passed past maxWork. */
	charge(visits: number): void {
		this.#meter.work += visits
		if (this.#meter.work > this.limits.maxWork) {
			throw new Passed({
				kind: "bounded",
				limit: "maxWork",
				spent: { states: this.nodes.length, work: this.#meter.work }
			})
		}
	}

	#repeatAt(state: number, depth: number): number {
		return entry(entry(this.#chains, state), depth)
	}

	/** The number of a configuration, numbered where it is new. */
	#number(config: Config): number {
		const key = `${config.state}:${config.terms.map((t) => `${t.rel ? "r" : "a"}${t.n}.${t.flag}`).join(",")}`
		const known = this.#configNumbers.get(key)
		if (known !== undefined) {
			return known
		}
		const number = this.#configs.length
		this.#configs.push(config)
		this.#configNumbers.set(key, number)
		return number
	}

	config(number: number): Config {
		return entry(this.#configs, number)
	}

	/**
	 * The counters an edge's operations leave of `terms`, as nfa.ts follow moves them, or none where a guard fails:
	 * each guard reads a relative term's iterations by its register's value in `registers`. One copy of the counters, the
	 * operations applied to it in place: what following an edge costs is its counters and its operations once, its charge.
	 */
	#follow(
		terms: ReadonlyArray<Term>,
		counts: ReadonlyArray<CountOp>,
		registers: ReadonlyMap<number, number>
	): ReadonlyArray<Term> | undefined {
		const values = [...terms]
		for (const op of counts) {
			if (op.kind === "enter") {
				values.push({ rel: false, n: 0, flag: 0 })
				continue
			}
			const repeat = entry(this.nfa.repeats, op.repeat)
			const at = values.length - 1 - (op.kind === "consumed" ? op.below : 0)
			const term = entry(values, at)
			const iterations = term.rel ? (registers.get(op.repeat) ?? 0) + term.n : term.n
			switch (op.kind) {
				case "again":
					if (iterations >= repeat.copies) {
						return undefined
					}
					break
				case "consumed":
					values[at] = { rel: term.rel, n: term.n, flag: 1 }
					break
				case "counted":
					if (repeat.consuming && term.flag === 0) {
						return undefined
					}
					values[at] = { rel: term.rel, n: term.n + 1, flag: 0 }
					break
				case "loop":
					if (iterations !== repeat.copies) {
						return undefined
					}
					values[at] = { rel: term.rel, n: term.n - 1, flag: 0 }
					break
				case "leave":
					if (iterations < repeat.least) {
						return undefined
					}
					values.pop()
					break
			}
		}
		return values
	}

	/**
	 * The configurations reachable from `seeds` over ε edges and the assertions that hold at the position, each once,
	 * each charged as it is visited, and each edge it follows charged before it is followed, its counters copied and the
	 * configuration it reaches numbered by them (#follow, #number): what a visit costs grows with the edges it leaves by
	 * and the counters it carries.
	 */
	closure(
		seeds: ReadonlyArray<number>,
		atStart: boolean,
		atEnd: boolean,
		registers: ReadonlyMap<number, number>
	): Array<number> {
		this.#stamp += 1
		const stamp = this.#stamp
		const out: Array<number> = []
		const stack: Array<number> = []
		const visit = (c: number): void => {
			if (c >= this.#mark.length) {
				const grown = new Int32Array(Math.max(c + 1, this.#mark.length * 2))
				grown.set(this.#mark)
				this.#mark = grown
			}
			if (this.#mark[c] !== stamp) {
				this.#mark[c] = stamp
				stack.push(c)
			}
		}
		for (const c of seeds) {
			visit(c)
		}
		for (let c = stack.pop(); c !== undefined; c = stack.pop()) {
			const { state, terms } = this.config(c)
			this.charge(1 + terms.length)
			out.push(c)
			for (const e of entry(this.nfa.edges, state)) {
				if (!follows(e, atStart, atEnd)) {
					continue
				}
				this.charge(1 + terms.length + e.counts.length)
				const moved = this.#follow(terms, e.counts, registers)
				if (moved !== undefined) {
					visit(this.#number({ state: e.to, terms: moved }))
				}
			}
		}
		return out
	}

	/**
	 * `configs` without each configuration another of them holds every future of: one alike but for a counter of a
	 * repetition that counts consuming iterations whose iterations are fewer under the same flag and kind (subset.ts
	 * Configurations pruned). A relative and an absolute counter are not compared, since their order is the register's.
	 * Charged before it runs: each configuration keyed once for each of its counters, every counter in each key.
	 */
	#pruned(configs: ReadonlyArray<number>): ReadonlyArray<number> {
		this.charge(
			configs.reduce((n, c) => {
				const width = 1 + this.config(c).terms.length
				return n + width * width
			}, 0)
		)
		const keys = configs.map((c) => {
			const { state, terms } = this.config(c)
			const out: Array<readonly [string, number]> = []
			for (const [d, t] of terms.entries()) {
				if (entry(this.nfa.repeats, this.#repeatAt(state, d)).consuming) {
					const masked = terms.map((u, i) =>
						i === d ? `${u.rel ? "r" : "a"}*.${u.flag}` : `${u.rel ? "r" : "a"}${u.n}.${u.flag}`
					)
					out.push([`${state}|${d}|${masked.join(",")}`, t.n])
				}
			}
			return out
		})
		const fewest = new Map<string, number>()
		for (const k of keys) {
			for (const [key, n] of k) {
				fewest.set(key, Math.min(fewest.get(key) ?? n, n))
			}
		}
		return configs.filter((_, i) => entry(keys, i).every(([key, n]) => fewest.get(key) === n))
	}

	/**
	 * The subset `configs` make, its counters moved against its registers: each repetition's relative terms shifted to a
	 * least offset of 0, its register moved by that offset; a repetition held only by absolute terms made relative to
	 * a register set to their least iterations. The sink where the configurations hold the accept state.
	 */
	settle(
		configs: ReadonlyArray<number>,
		initial: boolean
	): { readonly abstract: Abstract; readonly moves: ReadonlyArray<Move> } {
		const kept = this.#pruned(configs)
		if (kept.some((c) => this.config(c).state === this.nfa.accept)) {
			return { abstract: this.#abstract([], false, true), moves: [] }
		}
		if (this.counting === "concrete") {
			return { abstract: this.#abstract(kept, initial, false), moves: [] }
		}
		const relative = new Map<number, number>()
		const absolute = new Map<number, number>()
		for (const c of kept) {
			const { state, terms } = this.config(c)
			for (const [d, t] of terms.entries()) {
				const r = this.#repeatAt(state, d)
				const into = t.rel ? relative : absolute
				into.set(r, Math.min(into.get(r) ?? t.n, t.n))
			}
		}
		const moves: Array<Move> = []
		for (const [repeat, n] of relative) {
			moves.push({ repeat, kind: "add", n })
		}
		for (const [repeat, n] of absolute) {
			if (!relative.has(repeat)) {
				moves.push({ repeat, kind: "set", n })
			}
		}
		moves.sort((a, b) => a.repeat - b.repeat)
		const by = new Map(moves.map((m) => [m.repeat, m]))
		const normalized = kept.map((c) => {
			const { state, terms } = this.config(c)
			return this.#number({
				state,
				terms: terms.map((t, d) => {
					const move = by.get(this.#repeatAt(state, d))
					return move === undefined || (!t.rel && move.kind === "add")
						? t
						: { rel: true, n: t.n - move.n, flag: t.flag }
				})
			})
		})
		return { abstract: this.#abstract(normalized, initial, false), moves }
	}

	/** The subset of the configurations numbered `configs`, numbered where it is new. */
	#abstract(configs: ReadonlyArray<number>, initial: boolean, done: boolean): Abstract {
		const sorted = Int32Array.from(new Set(configs)).sort()
		const key = done ? "done" : `${initial ? "i" : "l"}${sorted.join(",")}`
		const known = this.#abstractNumbers.get(key)
		if (known !== undefined) {
			return entry(this.abstracts, known)
		}
		const points = new Map<number, Set<number>>()
		for (const c of sorted) {
			const { state, terms } = this.config(c)
			for (const [d, t] of terms.entries()) {
				if (!t.rel) {
					continue
				}
				const r = this.#repeatAt(state, d)
				const repeat = entry(this.nfa.repeats, r)
				const at = points.get(r) ?? new Set<number>()
				for (const bound of [repeat.least, repeat.copies]) {
					for (let e = -2; e <= 1; e++) {
						const k = bound - t.n + e
						if (k > 0 && Number.isFinite(k)) {
							at.add(k)
							at.add(k + 1)
						}
					}
				}
				points.set(r, at)
			}
		}
		const registers = [...points.keys()].toSorted((a, b) => a - b)
		const classLows = registers.map((r) =>
			[0, ...(points.get(r) ?? [])]
				.toSorted((a, b) => a - b)
				.filter((v, i, xs) => i === 0 || v !== xs[i - 1])
		)
		this.charge(classLows.reduce((n, lows) => n * lows.length, 1))
		const abstract: Abstract = {
			id: this.abstracts.length,
			configs: [...sorted],
			initial,
			done,
			registers,
			classLows,
			nodes: new Map()
		}
		this.abstracts.push(abstract)
		this.#abstractNumbers.set(key, abstract.id)
		return abstract
	}

	/** The node of a subset under its registers' classes, made, charged its row and queued where it is new. */
	node(abstract: Abstract, classes: ReadonlyArray<number>, queue: Array<number>): number {
		const key = radixOf(abstract.classLows, classes)
		const known = abstract.nodes.get(key)
		if (known !== undefined) {
			return known
		}
		if (this.nodes.length >= this.limits.maxStates) {
			throw new Passed({
				kind: "bounded",
				limit: "maxStates",
				spent: { states: this.nodes.length, work: this.work }
			})
		}
		this.charge(this.alphabet.atomCount)
		const number = this.nodes.length
		this.nodes.push({ abstract: abstract.id, classes })
		abstract.nodes.set(key, number)
		queue.push(number)
		return number
	}

	/** The number of a cell, numbered where it is new. */
	cell(to: Abstract, moves: ReadonlyArray<Move>): number {
		const key = `${to.id}|${moves.map((m) => `${m.repeat}${m.kind}${m.n}`).join(",")}`
		const known = this.#cellNumbers.get(key)
		if (known !== undefined) {
			return known
		}
		this.#cellNumbers.set(key, this.cells.length)
		this.cells.push({ to: to.id, moves })
		return this.cells.length - 1
	}

	/**
	 * Each atom's targets from a node's configurations under its registers, the configurations its set edges that hold
	 * the atom lead to, grouped by identical lists, each set edge charged the atoms its set holds.
	 */
	targets(
		configs: ReadonlyArray<number>,
		registers: ReadonlyMap<number, number>
	): ReadonlyArray<{
		readonly targets: ReadonlyArray<number>
		readonly atoms: ReadonlyArray<number>
	}> {
		const perAtom: Array<Array<number>> = Array.from({ length: this.alphabet.atomCount }, () => [])
		for (const c of configs) {
			const { state, terms } = this.config(c)
			for (const [i, e] of entry(this.nfa.edges, state).entries()) {
				if (e.kind !== "set") {
					continue
				}
				this.charge(1 + terms.length + e.counts.length)
				const moved = this.#follow(terms, e.counts, registers)
				if (moved === undefined) {
					continue
				}
				const atoms = entry(this.alphabet.setAtoms, entry(entry(this.#edgeSets, state), i))
				this.charge(atoms.length)
				const to = this.#number({ state: e.to, terms: moved })
				for (const atom of atoms) {
					entry(perAtom, atom).push(to)
				}
			}
		}
		const groups = new Map<string, { targets: ReadonlyArray<number>; atoms: Array<number> }>()
		for (const [atom, targets] of perAtom.entries()) {
			const key = targets.join(",")
			const group = groups.get(key) ?? { targets, atoms: [] }
			group.atoms.push(atom)
			groups.set(key, group)
		}
		return [...groups.values()]
	}
}

/** Whether a closure follows an edge: an ε edge always, `^` only at the start, `$` only at the end (subset.ts follows). */
const follows = (e: NfaEdge, atStart: boolean, atEnd: boolean): boolean =>
	e.kind === "eps" || (e.kind === "start" && atStart) || (e.kind === "end" && atEnd)

/** The mixed-radix number of a node's classes, the first register's the lowest digit. */
const radixOf = (
	classLows: ReadonlyArray<ReadonlyArray<number>>,
	classes: ArrayLike<number>
): number => {
	let key = 0
	for (let i = classes.length - 1; i >= 0; i--) {
		key = key * entry(classLows, i).length + entry(classes, i)
	}
	return key
}

/** The registers of a node at its classes' least values, by repetition: the values its transitions are read under. */
const registersAt = (
	abstract: Abstract,
	classes: ReadonlyArray<number>
): ReadonlyMap<number, number> =>
	new Map(
		abstract.registers.map((r, i) => [r, entry(entry(abstract.classLows, i), entry(classes, i))])
	)

/**
 * The classes of a target's registers a cell's moves can reach from a node, for each register its first and last:
 * every value of the node's class moved by a constant, or the one value a register is set to.
 */
const reachedClasses = (
	from: Abstract,
	classes: ReadonlyArray<number>,
	to: Abstract,
	moves: ReadonlyArray<Move>
): ReadonlyArray<readonly [number, number]> =>
	to.registers.map((r, i) => {
		const move = moves.find((m) => m.repeat === r)
		if (move === undefined) {
			return [0, 0] as const
		}
		const lows = entry(to.classLows, i)
		if (move.kind === "set") {
			const c = classOf(lows, move.n)
			return [c, c] as const
		}
		const j = from.registers.indexOf(r)
		const own = entry(from.classLows, j)
		const c = entry(classes, j)
		const lo = entry(own, c) + move.n
		const next = own[c + 1]
		return [
			classOf(lows, Math.max(lo, 0)),
			next === undefined ? lows.length - 1 : classOf(lows, next - 1 + move.n)
		] as const
	})

/**
 * A pattern's whole search automaton, laid out for membership: for each node its subset and whether a text ending there
 * is a member; for each subset its registers' class bounds and its nodes by their classes; for each cell its target
 * subset and each target register's source (-1 where it is set) and constant; the table of each node's cell by atom.
 */
export class WholeMatcher {
	/** The automaton's nodes, each a subset and a class of each of its registers. */
	readonly states: number
	/** The alphabet's atoms, the columns of the table. */
	readonly atoms: number
	readonly #segmentLows: Int32Array
	readonly #segmentHighs: Int32Array
	readonly #segmentAtoms: Int32Array
	/** Each node's cell on each atom, at node × atoms + atom. */
	readonly #table: Int32Array
	readonly #accepts: Uint8Array
	/**
	 * Each cell's target node where its subset holds no register (-1 where it does), and its registers' entries, from
	 * #cellStart[c] to #cellStart[c + 1]: each entry's repetition, whether it moves by its constant (1) or to it (0), the
	 * constant, and its class bounds, #lows from #lowsStart for #lowsCount.
	 */
	readonly #cellNode: Int32Array
	readonly #cellStart: Int32Array
	readonly #entryRepeat: Int32Array
	readonly #entryAdds: Uint8Array
	readonly #entryConstant: Float64Array
	readonly #entryLowsStart: Int32Array
	readonly #entryLowsCount: Int32Array
	readonly #lows: Float64Array
	/** Each cell's target subset's first slot of #dense, its nodes by their classes' mixed-radix number. */
	readonly #cellBase: Int32Array
	readonly #dense: Int32Array
	readonly #initial: number
	readonly #initialRegisters: Float64Array

	private constructor(
		built: Construction,
		initial: number,
		initialValues: ReadonlyMap<number, number>
	) {
		const { alphabet, nodes, abstracts, cells, table } = built
		this.states = nodes.length
		this.atoms = alphabet.atomCount
		this.#segmentLows = Int32Array.from(alphabet.segments, ([lo]) => lo)
		this.#segmentHighs = Int32Array.from(alphabet.segments, ([, hi]) => hi)
		this.#segmentAtoms = alphabet.atomOf
		this.#table = Int32Array.from(table)
		this.#accepts = Uint8Array.from(built.accepts, (a) => (a ? 1 : 0))
		const bases: Array<number> = []
		let dense = 0
		for (const a of abstracts) {
			bases.push(dense)
			dense += a.classLows.reduce((n, lows) => n * lows.length, 1)
		}
		this.#dense = new Int32Array(dense).fill(-1)
		for (const a of abstracts) {
			for (const [key, node] of a.nodes) {
				this.#dense[entry(bases, a.id) + key] = node
			}
		}
		const lows: Array<number> = []
		const lowsAt = abstracts.map((a) =>
			a.classLows.map((own) => {
				const at = lows.length
				for (const low of own) {
					lows.push(low)
				}
				return at
			})
		)
		this.#lows = Float64Array.from(lows)
		this.#cellNode = Int32Array.from(cells, (c) => {
			const to = entry(abstracts, c.to)
			return to.registers.length === 0 ? (to.nodes.get(0) ?? -1) : -1
		})
		this.#cellBase = Int32Array.from(cells, (c) => entry(bases, c.to))
		const starts: Array<number> = [0]
		const repeats: Array<number> = []
		const adds: Array<number> = []
		const constants: Array<number> = []
		const lowsStart: Array<number> = []
		const lowsCount: Array<number> = []
		for (const c of cells) {
			const to = entry(abstracts, c.to)
			for (const [j, r] of to.registers.entries()) {
				const move = c.moves.find((m) => m.repeat === r)
				repeats.push(r)
				adds.push(move?.kind === "add" ? 1 : 0)
				constants.push(move?.n ?? 0)
				lowsStart.push(entry(entry(lowsAt, to.id), j))
				lowsCount.push(entry(to.classLows, j).length)
			}
			starts.push(repeats.length)
		}
		this.#cellStart = Int32Array.from(starts)
		this.#entryRepeat = Int32Array.from(repeats)
		this.#entryAdds = Uint8Array.from(adds)
		this.#entryConstant = Float64Array.from(constants)
		this.#entryLowsStart = Int32Array.from(lowsStart)
		this.#entryLowsCount = Int32Array.from(lowsCount)
		this.#initial = initial
		this.#initialRegisters = Float64Array.from(
			built.nfa.repeats,
			(_, r) => initialValues.get(r) ?? 0
		)
	}

	/**
	 * The matcher of an NFA's search language, or the bound its whole construction would pass, with what it spent up to
	 * there: the one way a WholeMatcher is made.
	 */
	static of(nfa: Nfa): Result.Result<WholeMatcher, DfaBounded> {
		const meter: Meter = { work: 0 }
		const concrete = WholeMatcher.#attempt(nfa, "concrete", meter)
		if (Result.isErr(concrete) && concrete.error.limit === "maxStates") {
			return WholeMatcher.#attempt(nfa, "counted", meter)
		}
		return concrete
	}

	/** The construction under one way of counting, charged to `meter`, or the bound it passed with what it spent. */
	static #attempt(
		nfa: Nfa,
		counting: Counting,
		meter: Meter
	): Result.Result<WholeMatcher, DfaBounded> {
		return Result.mapError(
			Result.catchSignal(Passed, () => WholeMatcher.#build(nfa, counting, meter)),
			(passed) => passed.bounded
		)
	}

	static #build(nfa: Nfa, counting: Counting, meter: Meter): WholeMatcher {
		const built = new Construction(nfa, regexDfaLimits, counting, meter)
		const none: ReadonlyMap<number, number> = new Map()
		const queue: Array<number> = []
		const start = built.start
		const begun = built.settle(built.closure([start], true, false, none), true)
		const initialValues = new Map(begun.moves.map((m) => [m.repeat, m.n]))
		const initial = built.node(
			begun.abstract,
			begun.abstract.registers.map((r, i) =>
				classOf(entry(begun.abstract.classLows, i), initialValues.get(r) ?? 0)
			),
			queue
		)
		const atoms = built.alphabet.atomCount
		for (let at = 0; at < queue.length; at++) {
			const id = entry(queue, at)
			const { abstract: a, classes } = entry(built.nodes, id)
			const abstract = entry(built.abstracts, a)
			if (abstract.done) {
				built.accepts[id] = true
				const stay = built.cell(abstract, [])
				for (let atom = 0; atom < atoms; atom++) {
					built.table[id * atoms + atom] = stay
				}
				continue
			}
			const registers = registersAt(abstract, classes)
			built.accepts[id] = built
				.closure(abstract.configs, abstract.initial, true, registers)
				.some((c) => built.config(c).state === nfa.accept)
			for (const group of built.targets(abstract.configs, registers)) {
				built.charge(group.atoms.length * abstract.configs.length)
				const reached = built.closure([start, ...group.targets], false, false, registers)
				const { abstract: to, moves } = built.settle(reached, false)
				const c = built.cell(to, moves)
				for (const atom of group.atoms) {
					built.table[id * atoms + atom] = c
				}
				const ranges = reachedClasses(abstract, classes, to, moves)
				built.charge(
					(1 + ranges.length) * ranges.reduce((n, [first, last]) => n * (last - first + 1), 1)
				)
				const walk = (i: number, chosen: Array<number>): void => {
					if (i === ranges.length) {
						built.node(to, [...chosen], queue)
						return
					}
					const [first, last] = entry(ranges, i)
					for (let k = first; k <= last; k++) {
						chosen.push(k)
						walk(i + 1, chosen)
						chosen.pop()
					}
				}
				walk(0, [])
			}
		}
		return new WholeMatcher(built, initial, initialValues)
	}

	/**
	 * Whether an admitted text value belongs to the pattern's language. A string that is not admitted text (it holds NUL
	 * or a lone surrogate) belongs to no language, because no PostgreSQL text value spells it.
	 */
	matches(value: string): boolean {
		let node = this.#initial
		let registers = Float64Array.from(this.#initialRegisters)
		let next = new Float64Array(registers.length)
		const atoms = this.atoms
		const table = this.#table
		const lows = this.#lows
		const cellNode = this.#cellNode
		const cellStart = this.#cellStart
		const cellBase = this.#cellBase
		const dense = this.#dense
		const entryRepeat = this.#entryRepeat
		const entryAdds = this.#entryAdds
		const entryConstant = this.#entryConstant
		const entryLowsStart = this.#entryLowsStart
		const entryLowsCount = this.#entryLowsCount
		for (let i = 0; i < value.length;) {
			const point = codePointAt(value, i)
			const atom = this.#atomOf(point)
			if (atom < 0) {
				return false
			}
			const c = table[node * atoms + atom] ?? -1
			if (c < 0) {
				defect(`a cell of node ${node} on atom ${atom}`)
			}
			const fixed = cellNode[c] ?? -1
			if (fixed >= 0) {
				node = fixed
			} else {
				const first = cellStart[c] ?? 0
				let key = 0
				for (let j = (cellStart[c + 1] ?? 0) - 1; j >= first; j--) {
					const r = entryRepeat[j] ?? 0
					const v = (entryAdds[j] === 1 ? (registers[r] ?? 0) : 0) + (entryConstant[j] ?? 0)
					next[r] = v
					const from = entryLowsStart[j] ?? 0
					const count = entryLowsCount[j] ?? 1
					let lo = 0
					let hi = count - 1
					while (lo < hi) {
						const mid = (lo + hi + 1) >> 1
						if ((lows[from + mid] ?? 0) <= v) {
							lo = mid
						} else {
							hi = mid - 1
						}
					}
					key = key * count + lo
				}
				node = dense[(cellBase[c] ?? 0) + key] ?? -1
				if (node < 0) {
					defect(`a node the construction made, at cell ${c} and classes ${key}`)
				}
				;[registers, next] = [next, registers]
			}
			i += codePointUnits(point)
		}
		return this.#accepts[node] === 1
	}

	/** The atom of a code point, by the segment that holds it; -1 for a code point no admitted text holds. */
	#atomOf(point: number): number {
		let lo = 0
		let hi = this.#segmentLows.length - 1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			if (point < cell(this.#segmentLows, mid)) {
				hi = mid - 1
			} else if (point > cell(this.#segmentHighs, mid)) {
				lo = mid + 1
			} else {
				return cell(this.#segmentAtoms, mid)
			}
		}
		return -1
	}
}
