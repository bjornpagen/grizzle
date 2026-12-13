import { Array as Arr, Effect, FileSystem, Order } from "effect"

/**
 * How two output directories differ, by each file's path under its directory: files only one side wrote, and files
 * both wrote whose bytes differ, each list in code point order. Identical when all three are empty.
 */
export interface TreeDiff {
	readonly onlyReference: ReadonlyArray<string>
	readonly onlyCandidate: ReadonlyArray<string>
	readonly differ: ReadonlyArray<string>
}

export const identical = (diff: TreeDiff): boolean =>
	diff.onlyReference.length === 0 && diff.onlyCandidate.length === 0 && diff.differ.length === 0

/** Every regular file under `dir`, by its path under it, in code point order; none when the directory is absent. */
export const filesOf = Effect.fn("filesOf")(function* (dir: string) {
	const fs = yield* FileSystem.FileSystem
	if (!(yield* fs.exists(dir))) {
		const none: ReadonlyArray<string> = []
		return none
	}
	const paths = yield* fs.readDirectory(dir, { recursive: true })
	const files = yield* Effect.filter(paths, (path) =>
		Effect.map(fs.stat(`${dir}/${path}`), (info) => info.type === "File")
	)
	return Arr.sort(files, Order.String)
})

/** Whether two byte strings are equal. */
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => {
	if (a.length !== b.length) {
		return false
	}
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) {
			return false
		}
	}
	return true
}

/** How the directory `candidate` differs from `reference`, file by file and byte by byte. */
export const compareTrees = Effect.fn("compareTrees")(function* (
	reference: string,
	candidate: string
) {
	const fs = yield* FileSystem.FileSystem
	const left = yield* filesOf(reference)
	const right = yield* filesOf(candidate)
	const both = Arr.intersection(left, right)
	const differ = yield* Effect.filter(both, (path) =>
		Effect.map(
			Effect.all([fs.readFile(`${reference}/${path}`), fs.readFile(`${candidate}/${path}`)]),
			([a, b]) => !sameBytes(a, b)
		)
	)
	const diff: TreeDiff = {
		onlyReference: Arr.difference(left, right),
		onlyCandidate: Arr.difference(right, left),
		differ: Arr.sort(differ, Order.String)
	}
	return diff
})
