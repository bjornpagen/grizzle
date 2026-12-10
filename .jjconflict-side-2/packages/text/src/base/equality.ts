/**
 * The term each named term of a conjunction of equalities holds, through any chain of them: the classes the equalities
 * between two named terms join, each anchored at the first term `held` admits that a member is equated with directly,
 * in the equalities' order, else at the first member `held` admits itself. A conjunction's equalities hold together, so
 * every member of a class holds its anchor's value. `nameOf` names a term that stands for a value the equalities may
 * join (a rule's variable, a column of a source), none for any other (a parameter, a literal, a channel), which only
 * anchors. One closure serves every reader of "this term equals that value": the judge's navigation over a rule's
 * conditions (engine analysis/theory/navigate.ts) and the isolation extractor over a statement's (engine
 * program/isolation/extract.ts).
 */
export const equalityClosure = <T>(
	equalities: ReadonlyArray<readonly [T, T]>,
	nameOf: (term: T) => string | undefined,
	held: (term: T) => boolean
): ((name: string) => T | undefined) => {
	const members = equalityMembers(equalities, nameOf, held)
	return (name) => members(name)[0]
}

/**
 * Every term `held` admits that each named term's class holds, through any chain of the equalities (equalityClosure):
 * first each term a member is equated with directly that names nothing, in the equalities' order, then each member
 * `held` admits itself, in the order the equalities name it, each term once. Every one of them holds the class's one
 * value, so a reader that can use only some of them, such as a column a lookup it can prove finds, takes the first it
 * can; the first is the class's anchor (equalityClosure).
 */
export const equalityMembers = <T>(
	equalities: ReadonlyArray<readonly [T, T]>,
	nameOf: (term: T) => string | undefined,
	held: (term: T) => boolean
): ((name: string) => ReadonlyArray<T>) => {
	const parent = new Map<string, string>()
	const root = (name: string): string => {
		const up = parent.get(name)
		return up === undefined || up === name ? name : root(up)
	}
	for (const [left, right] of equalities) {
		const a = nameOf(left)
		const b = nameOf(right)
		if (a === undefined || b === undefined) {
			continue
		}
		const ra = root(a)
		const rb = root(b)
		if (ra !== rb) {
			parent.set(ra, rb)
		}
	}
	const classes = new Map<string, Array<T>>()
	const seen = new Map<string, Set<T>>()
	const add = (name: string, term: T): void => {
		const at = root(name)
		const terms = seen.getOrInsertComputed(at, () => new Set())
		if (!terms.has(term)) {
			terms.add(term)
			classes.getOrInsertComputed(at, () => []).push(term)
		}
	}
	for (const [left, right] of equalities) {
		for (const [named, term] of [
			[left, right],
			[right, left]
		] as const) {
			const name = nameOf(named)
			if (name !== undefined && nameOf(term) === undefined && held(term)) {
				add(name, term)
			}
		}
	}
	for (const [left, right] of equalities) {
		for (const side of [left, right]) {
			const name = nameOf(side)
			if (name !== undefined && held(side)) {
				add(name, side)
			}
		}
	}
	return (name) => classes.get(root(name)) ?? []
}
