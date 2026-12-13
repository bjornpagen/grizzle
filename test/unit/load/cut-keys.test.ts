/**
 * A document's cut keys (load/ingest.ts documentCutKeys) are one CutKey for each key of a unit its rows write, spelled from the
 * rows as their stage's binary COPY holds them: one key read from two stages at different column places is one CutKey,
 * two keys differing in any field's bytes (an empty value and a NULL among them) are two, and a unit's name keeps one
 * unit's key from another's.
 *
 * Each case, two stages' rows of a unit key of two fields, each field a drawn byte string or NULL, the key's columns at
 * the stage's front in one and behind a filler column in the other, each stage a drawn number of rows of drawn keys.
 *
 * Oracle: the specification: CutKeys equal exactly where the unit and every field's bytes (or NULL) are equal.
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, bytes, int, oneOf } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Effect, Option } from "effect"
import { encodedRows, type StagedDocument } from "#compiler/codec/binary.ts"
import type { StagedColumn } from "#compiler/core/wire.ts"
import { type CutKey, documentCutKeys } from "#compiler/load/ingest.ts"

/** A field's value: its bytes, or NULL. */
type Field = { readonly kind: "bytes"; readonly bytes: Uint8Array } | { readonly kind: "null" }

/** A unit key of two fields. */
type Key = readonly [Field, Field]

const fieldGen: Gen<Field> = oneOf<Field>([
	(source) => ({ kind: "bytes", bytes: bytes({ min: 0, max: 3 })(source) }),
	() => ({ kind: "null" })
])

const keyGen: Gen<Key> = (source) => [fieldGen(source), fieldGen(source)]

/** The canonical identity of a unit's key, as the test states it. */
const identity = (unit: string, key: Key): string =>
	`${unit}|${Arr.join(
		Arr.map(key, (f) => (f.kind === "null" ? "null" : `[${Arr.join(Arr.map([...f.bytes], String), ",")}]`)),
		"|"
	)}`

/** A stage's rows of `keys`, behind a filler column where `behind`, written as its COPY holds them. */
const rowsOf = (keys: ReadonlyArray<Key>, behind: boolean): StagedDocument => {
	const fieldAt = (at: number, value: (key: Key) => Field): Field => {
		const key = keys[at]
		return key === undefined ? { kind: "null" } : value(key)
	}
	const column = (value: (key: Key) => Field): StagedColumn => ({
		length: (at) => {
			const f = fieldAt(at, value)
			return f.kind === "null" ? -1 : f.bytes.length
		},
		write: (at, out) => {
			const f = fieldAt(at, value)
			if (f.kind === "bytes") {
				out.raw(f.bytes)
			}
			return Result.ok(undefined)
		}
	})
	const filler = column(() => ({ kind: "bytes", bytes: new Uint8Array([9, 9]) }))
	const fields = [column((k) => k[0]), column((k) => k[1])]
	return { document: 0, count: keys.length, columns: behind ? [filler, ...fields] : fields }
}

const caseGen: Gen<{ readonly front: ReadonlyArray<Key>; readonly back: ReadonlyArray<Key> }> = (source) => {
	const front = array(keyGen, { min: 1, max: 4 })(source)
	const back = array(
		(s): Key => (int(0, 1)(s) === 1 ? (front[int(0, front.length - 1)(s)] ?? keyGen(s)) : keyGen(s)),
		{ min: 1, max: 4 }
	)(source)
	return { front, back }
}

/** One unit key read from any stage is one CutKey; any field's bytes, NULL or the unit tell two apart. */
export const aCutKeyIsOneUnitKeyWhicheverStageHoldsIt = property.explore(caseGen, {
	needs: {},
	situations: [],
	check: () => (drawn) =>
		Effect.sync(() => {
			const read = (rows: StagedDocument, at: number, unit: string): ReadonlyArray<CutKey> => {
				const encoded = encodedRows(rows)
				return encoded.ok
					? documentCutKeys(encoded.value, [{ kind: "unit", unit, columns: [at, at + 1] }])
					: assert.fail("the stand-in rows encode")
			}
			const front = read(rowsOf(drawn.front, false), 0, "Unit")
			const back = read(rowsOf(drawn.back, true), 1, "Unit")
			const other = read(rowsOf(drawn.front, false), 0, "Other")
			const named = new Map<string, string>()
			Arr.forEach(Arr.zip(Arr.dedupe(Arr.map(drawn.front, (k) => identity("Unit", k))), front), ([i, k]) =>
				named.set(k, i)
			)
			assert.equal(front.length, Arr.dedupe(Arr.map(drawn.front, (k) => identity("Unit", k))).length, "each key once")
			for (const [key, k] of Arr.zip(drawn.back, Arr.map(drawn.back, (k) => identity("Unit", k)))) {
				const shared = Arr.some(drawn.front, (f) => identity("Unit", f) === k)
				const spelled = Arr.findFirst(back, (b) => named.get(b) === k)
				assert.equal(
					Option.isSome(spelled),
					shared,
					`a key ${identity("Unit", key)} read behind a filler is the front's CutKey exactly where its fields are equal`
				)
			}
			assert.ok(
				Arr.every(other, (k) => !front.includes(k)),
				"another unit's key of the same fields is another CutKey"
			)
		}),
	oracle: {
		kind: "specification",
		name: "load/ingest.ts documentCutKeys: CutKeys equal exactly where the unit and every field's bytes or NULL are equal"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/load/ingest.ts",
			original: "\t\t\t\tconst span = defined(spans[ordinalFields + column], \"a cut key's stage column\")\n",
			replacement: "\t\t\t\tconst span = defined(spans[ordinalFields], \"a cut key's stage column\")\n",
			why: "Every field of a cut key is read at the stage's first column: a key behind a filler is spelled from the filler, so two documents writing one key from two stages are not skipped together."
		},
		{
			file: "packages/engine/src/load/ingest.ts",
			original: "\t\t\t\tconst field = [String(span.length), value]\n",
			replacement: "\t\t\t\tconst field = [value]\n",
			why: "A field's length dropped from its spelling: a NULL field and an empty one spell alike, and a field's bytes run into the next's, so two different keys are one CutKey and a document that shares no key with a refused one is skipped."
		}
	]
})
