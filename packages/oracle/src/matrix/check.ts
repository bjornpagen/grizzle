import { Array as Arr, Option, String as Str } from "effect"
import { consumers, prefixOf, type Requirement } from "#oracle/matrix/types.ts"

/**
 * What a test reference resolves against, as a run of the repository's properties finds it: whether a path from the
 * repository's root is one its runner config's `include` takes, and, for each referenced file that exists, the
 * property ids it exports as the runner discovers them (an export that is a Property, `<export>`, or a Family, whose
 * members a reference names `<export>/<member>`; the runner refuses a test module exporting anything else). A member's
 * reference is held by its family's export: the check reads a module's exports, not a family's members.
 */
interface TestFiles {
	readonly included: (path: string) => boolean
	readonly properties: ReadonlyMap<string, ReadonlySet<string>>
}

/** Whether a glob has the one form `includedBy` reads: a directory, any depth under it, a file name's suffix. */
export const readableGlob = (glob: string): boolean =>
	Option.match(Str.indexOf("/**/*")(glob), {
		onNone: () => false,
		onSome: (at) =>
			!Str.includes("*")(Str.slice(0, at)(glob)) && !Str.includes("*")(Str.slice(at + 5)(glob))
	})

/** The directory a readable glob ranges under, with its trailing `/`. */
export const globDirectory = (glob: string): string =>
	Option.match(Str.indexOf("/**/*")(glob), {
		onNone: () => glob,
		onSome: (at) => Str.slice(0, at + 1)(glob)
	})

/**
 * Whether a path from the repository's root is one a run's `include` takes, each glob of the one form test.config.ts
 * writes: a directory, any depth under it, and a file name ending in a suffix (`test/`, two stars, `/*.test.ts`). A
 * glob of any other form takes nothing, and the matrix's test holds every glob of the config to that form, so a form
 * this cannot read fails there rather than passing a reference.
 */
export const includedBy =
	(globs: ReadonlyArray<string>) =>
	(path: string): boolean =>
		Arr.some(globs, (glob) => {
			if (!readableGlob(glob)) {
				return false
			}
			const directory = globDirectory(glob)
			const suffix = Str.slice(directory.length + 4)(glob)
			const segments = Str.split(path, "/")
			const name = Option.getOrElse(Arr.last(segments), () => "")
			return (
				Str.startsWith(directory)(path) &&
				Str.endsWith(suffix)(name) &&
				!Arr.some(segments, (segment) => segment === ".." || segment === "." || segment === "")
			)
		})

/** A test reference's file and property id: `test/<path>.test.ts#<export>` or `…#<export>/<member>`. */
const referenceOf = (reference: string): { readonly file: string; readonly name: string } => {
	const at = Str.indexOf("#")(reference)
	return Option.match(at, {
		onNone: () => ({ file: reference, name: "" }),
		onSome: (i) => ({ file: Str.slice(0, i)(reference), name: Str.slice(i + 1)(reference) })
	})
}

/**
 * Every fault of the matrix, one line each: an id twice; an id without its consumer's prefix; a refused row's code
 * that is no refusal code; a test reference (a tested or refused row's) with no
 * `#<id>`, outside the run's include, naming a file that does not exist, or an id the file's properties do not hold.
 */
export const matrixFaults = (
	requirements: ReadonlyArray<Requirement>,
	files: TestFiles
): ReadonlyArray<string> => {
	const seen = new Set<string>()
	const faults: Array<string> = []
	for (const row of requirements) {
		if (seen.has(row.id)) {
			faults.push(`${row.id}: the id is given twice`)
		}
		seen.add(row.id)
		if (!Str.startsWith(prefixOf(row.consumer))(row.id)) {
			faults.push(`${row.id}: a ${row.consumer} requirement's id starts ${prefixOf(row.consumer)}`)
		}
		const tests = row.coverage.kind === "open" ? [] : row.coverage.tests
		if (row.coverage.kind === "refused" && !refusalCode(row.coverage.code)) {
			faults.push(`${row.id}: ${row.coverage.code} is no refusal code (GZ and four digits)`)
		}
		if (row.coverage.kind === "refused" && !Str.startsWith("$.")(row.coverage.at)) {
			faults.push(`${row.id}: ${row.coverage.at} is no description node's path ($.…)`)
		}
		for (const reference of tests) {
			const { file, name } = referenceOf(reference)
			const properties = files.properties.get(file)
			if (name === "") {
				faults.push(`${row.id}: ${reference} names no property (<test file>#<export>)`)
			} else if (!files.included(file)) {
				faults.push(`${row.id}: ${reference} is outside what a run of the properties includes`)
			} else if (properties === undefined) {
				faults.push(`${row.id}: ${reference} names a file that does not exist`)
			} else if (!properties.has(name) && !properties.has(familyOf(name))) {
				faults.push(`${row.id}: ${reference} names no property its file exports`)
			}
		}
	}
	return faults
}

/** A reference's export: its id up to a family member's `/`. */
const familyOf = (name: string): string =>
	Option.match(Str.indexOf("/")(name), { onNone: () => name, onSome: (i) => Str.slice(0, i)(name) })

/** Whether a text is a refusal code: `GZ` and four decimal digits. */
const refusalCode = (code: string): boolean =>
	code.length === 6 &&
	Str.startsWith("GZ")(code) &&
	Arr.every(Str.split(Str.slice(2)(code), ""), (c) => c >= "0" && c <= "9")

/** Every test file the matrix references, once. */
export const referencedFiles = (requirements: ReadonlyArray<Requirement>): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.flatMap(requirements, (row) =>
			row.coverage.kind === "open"
				? []
				: Arr.map(row.coverage.tests, (reference) => referenceOf(reference).file)
		)
	)

/**
 * What blocks a cutover, a line each: every requirement not yet held by tests (open, or still refused by the engine),
 * and every consumer of no recorded requirement. A recorded gap is useful during development; at a cutover it blocks.
 */
export const coverageGaps = (rows: ReadonlyArray<Requirement>): ReadonlyArray<string> => {
	const seen = new Set<Requirement["consumer"]>()
	const gaps: Array<string> = []
	for (const row of rows) {
		seen.add(row.consumer)
		if (row.coverage.kind === "open") {
			gaps.push(`${row.id} [${row.owner}] ${row.coverage.status}`)
		}
		if (row.coverage.kind === "refused") {
			gaps.push(`${row.id} [${row.owner}] refused ${row.coverage.code} at ${row.coverage.at}`)
		}
	}
	for (const consumer of consumers) {
		if (!seen.has(consumer)) {
			gaps.push(`${consumer} has no recorded requirements`)
		}
	}
	return gaps
}
