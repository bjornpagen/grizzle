/**
 * The codemod's edits of one module's text, by the original text's offsets: a range replaced by new text (`overwrite`,
 * `remove`), or text inserted at an offset (`appendLeft`), joined to what stands before it. A replacement takes the
 * edits it covers with it, but text inserted at its start, which belongs to the text before. `slice` reads a range of
 * the original as its edits leave it, so a rewrite can build from what its parts became. Edits never cut a
 * replacement: a range that starts or ends strictly inside one is a defect of the caller, refused.
 */

import { Order } from "effect"

interface Replacement {
	readonly start: number
	readonly end: number
	readonly text: string
}

export interface Edits {
	readonly overwrite: (start: number, end: number, text: string) => void
	readonly remove: (start: number, end: number) => void
	readonly appendLeft: (at: number, text: string) => void
	readonly slice: (start: number, end: number) => string
	readonly toString: () => string
	readonly hasChanged: () => boolean
}

export const editsOf = (original: string): Edits => {
	let replaced: Array<Replacement> = []
	const inserted = new Map<number, Array<string>>()
	const inside = (at: number): Replacement | undefined =>
		replaced.find((r) => r.start < at && at < r.end)
	const refuseCut = (at: number, what: string): void => {
		const r = inside(at)
		if (r !== undefined) {
			throw new RangeError(
				`${what} at ${String(at)} cuts the replacement of ${String(r.start)}..${String(r.end)}`
			)
		}
	}
	const overwrite = (start: number, end: number, text: string): void => {
		refuseCut(start, "a replacement")
		refuseCut(end, "a replacement")
		replaced = [
			...replaced.filter((r) => r.end <= start || r.start >= end),
			{ start, end, text }
		].toSorted((a, b) => a.start - b.start)
		for (const at of inserted.keys()) {
			if (start < at && at <= end) {
				inserted.delete(at)
			}
		}
	}
	const slice = (start: number, end: number): string => {
		refuseCut(start, "a slice")
		refuseCut(end, "a slice")
		const points = [
			...[...inserted.keys()].filter((at) => start < at && at <= end),
			...replaced.filter((r) => start <= r.start && r.start < end).map((r) => r.start)
		].toSorted(Order.Number)
		let out = ""
		let cursor = start
		for (const at of new Set(points)) {
			if (at < cursor) {
				continue
			}
			out += original.slice(cursor, at)
			cursor = at
			if (at > start) {
				out += (inserted.get(at) ?? []).join("")
			}
			const r = replaced.find((x) => x.start === at)
			if (r !== undefined) {
				out += r.text
				cursor = r.end
			}
		}
		return out + original.slice(cursor, end)
	}
	return {
		overwrite,
		remove: (start, end) => overwrite(start, end, ""),
		appendLeft: (at, text) => {
			refuseCut(at, "an insertion")
			inserted.set(at, [...(inserted.get(at) ?? []), text])
		},
		slice,
		toString: () => (inserted.get(0) ?? []).join("") + slice(0, original.length),
		hasChanged: () => replaced.length > 0 || inserted.size > 0
	}
}
