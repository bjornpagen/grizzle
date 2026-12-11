/**
 * A login's wire as its OpenAPI document carries it (openapi.ts), read back for a client: under the document's root
 * `x-grizzle-wire`, the format it was written in (core/format-version.ts formatOf), the login's name, each role's wire
 * by name (live/document.ts DocumentRoleWire), and the table of the nodes the wire shares, `shared`, each written once
 * and referenced everywhere else as a JSON Reference into it, `{"$ref": "#/x-grizzle-wire/shared/<index>"}`
 * (core/share.ts). No wire record holds a `$ref` of its own, so a record of that one member is a reference.
 *
 * Runtime-free and browser-safe: a client reads the document once, at its boundary (documentWire), as the served
 * file's reader reads a served file (served/json.ts servedFile): its frame checked, its format this grizzle's, its table
 * and every reference into it read, then the login's wire trusted as the document `grizzle generate` wrote.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type CompileError,
	type DocumentWire,
	formatKey,
	formattedValue,
	isList,
	isPlainRecord,
	trusted
} from "#compiler/plan/client.ts"

/** The extension a document carries its wire under, at its root. */
export const wireExtension = "x-grizzle-wire"

/** The member of a JSON Reference. */
export const referenceKey = "$ref"

/** The pointer of the document's table of shared wire nodes, before an entry's index. */
const sharedPointer = `#/${wireExtension}/shared/`

/** The reference to the shared wire node at index `at` of the document's table. */
export const wireReference = (at: number): string => `${sharedPointer}${at}`

/**
 * Why a document's wire was refused, before any of it is trusted: a frame its writer never writes (`malformed`, what the
 * document fails to hold), or a format other than this grizzle's, or none (`format`, the envelope's refusal,
 * core/formatted.ts formattedValue, which names what it records and the remedy).
 */
export type DocumentRefusal =
	| { readonly kind: "malformed"; readonly expected: string }
	| { readonly kind: "format"; readonly refused: CompileError }

/** The refusal of a frame the writer never writes: what the document fails to hold. */
const malformed = (expected: string): Result.Err<DocumentRefusal> =>
	Result.err({ kind: "malformed", expected })

/**
 * The table entry a reference names, read before any entry reading it: none for a record that is no reference, and a
 * refusal for a reference whose target is no index of an entry before it, written as the writer writes an index.
 */
const referenced = (
	record: Readonly<Record<string, unknown>>,
	table: ReadonlyArray<unknown>
): Result.Result<{ readonly entry: unknown } | undefined, DocumentRefusal> => {
	const target = record[referenceKey]
	if (Object.keys(record).length !== 1 || typeof target !== "string") {
		return Result.ok(undefined)
	}
	const index = target.startsWith(sharedPointer) ? target.slice(sharedPointer.length) : ""
	const at = Number(index)
	return Number.isSafeInteger(at) && at >= 0 && at < table.length && `${at}` === index
		? Result.ok({ entry: table[at] })
		: malformed(`a reference to an entry of ${sharedPointer} before it, where it holds ${target}`)
}

/** A wire node with each reference standing for the table's entry it names (referenced). */
const resolved = (
	node: unknown,
	table: ReadonlyArray<unknown>
): Result.Result<unknown, DocumentRefusal> => {
	if (isList(node)) {
		return Result.each(node, (item) => resolved(item, table))
	}
	if (!isPlainRecord(node)) {
		return Result.ok(node)
	}
	return Result.flatMap(referenced(node, table), (reference) => {
		if (reference !== undefined) {
			return Result.ok(reference.entry)
		}
		const out: Record<string, unknown> = {}
		for (const [key, member] of Object.entries(node)) {
			const read = resolved(member, table)
			if (!read.ok) {
				return read
			}
			out[key] = read.value
		}
		return Result.ok(out)
	})
}

/**
 * The wire of a login's document (see the module's header): the document a record, its root wire a record recording
 * this grizzle's format, its table a list, read in order, each entry over the entries before it, so each shared node is
 * one object, and its login and roles read through the table. A frame the writer never writes, or another format, or
 * none, is refused before any member is trusted; the login's wire is then trusted as the document `grizzle generate`
 * wrote, whose format is the proof of its members' forms.
 */
export const documentWire = (document: unknown): Result.Result<DocumentWire, DocumentRefusal> => {
	const root = isPlainRecord(document) ? document[wireExtension] : undefined
	if (!isPlainRecord(root)) {
		return malformed(`a document holding its wire, a record, under ${wireExtension}`)
	}
	const formatted = formattedValue("openapi", root)
	if (!formatted.ok) {
		return Result.err({ kind: "format", refused: formatted.error })
	}
	const { [formatKey]: _format, shared, ...wire } = formatted.value
	if (!isList(shared)) {
		return malformed(`its wire's table of shared nodes, a list, under ${wireExtension}.shared`)
	}
	const table: Array<unknown> = []
	for (const entry of shared) {
		const read = resolved(entry, table)
		if (!read.ok) {
			return read
		}
		table.push(read.value)
	}
	return Result.map(resolved(wire, table), (read) => trusted<DocumentWire>(read))
}
