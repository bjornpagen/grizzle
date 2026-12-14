/**
 * grizzle generate holds no read's compile past it: each read member's template (its checked and analyzed DAGs, its
 * lowering, its statements' ASTs) dies with its compile, and what a generate keeps of the read until its served file is
 * written is its served form alone (engine program/served.ts ServableRows, ServablePage; program/workload/reads.ts
 * CompiledRead). Where a generate held every read's template from its compile to its served file, qti-pie's Timeback
 * installation (269 members, 141 of them paged reads binding its filters' 26 clause relations) held about 7 MB a paged
 * read, past V8's 4 GiB heap, at grizzle 88800236. (Its reads' checks, which the workload plan held for their compiles,
 * 2 MB each there, no type holds any longer: a read is checked in its compile, program/compile.ts compileQuery.)
 *
 * The bound, from first principles: what a generate holds of a read member from its compile to its served file is the
 * read's served form, whose text a served file states, two bytes a code unit on V8's heap, so the live heap grows with
 * the reads an installation serves by at most twice the characters of their served forms, as the served file states
 * them unshared (its JSON with each table entry written where every reference to it stands: U).
 *
 * Property, per case: the case's installation (generate-heap.fixtures.ts heapConfig) generated from nothing in a child
 * under --expose-gc at its pages and at twice its pages, each paged read binding every relation of the schema into its
 * statements, as a filter's clause set does (generate-heap.child.ts), the live heap read at each boundary once every
 * garbage is collected, and the served files read back (served/json.ts servedFile), U their characters written whole;
 * the reads added grow the live heap at the draft's start, every read compiled and held for its served file, by at most
 * 8 ΔU. That is the ceiling this tree meets, above the bound of 2 ΔU, and it only goes down: generate holds 3.7 ΔU there
 * (each read's plans, kept beside its served form until the installation resolves its indexes, and the installation's
 * facts of each program), where it held 13 ΔU keeping each read's rows template and 35.6 ΔU keeping every template, rows
 * and pages. Oracle: specification, the bound stated above. Kill: each read's served rows keep its template.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Predicate, Record as Rec, String as Str } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { servedFile } from "#compiler/served/json.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import { type HeapCase, type HeapRun, liveAt } from "#test/unit/cli/generate-heap.fixtures.ts"

/** The box: four logins, each over eight relations, at six to eight paged reads each and at twice as many. */
const casesGen: Gen<HeapCase> = (source) => ({
	logins: 4,
	programs: 8,
	pages: source.draw(int(6, 8))
})

/**
 * `value` as plain JSON data: each Map and Set its entries, each bigint its digits, every array and record within it
 * so, and what JSON writes no text of (a field left undefined) the empty string, a count of two characters more.
 */
const plain = (value: unknown): Json => {
	if (Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value)) {
		return value
	}
	if (Predicate.isBigInt(value)) {
		return String(value)
	}
	if (Predicate.isMap(value) || Predicate.isSet(value)) {
		return Arr.map([...value], plain)
	}
	if (Arr.isArray(value)) {
		return Arr.map(value, plain)
	}
	if (Predicate.isReadonlyObject(value)) {
		const out: Record<string, Json> = {}
		for (const key of Rec.keys(value)) {
			out[key] = plain(value[key])
		}
		return out
	}
	return ""
}

/** The characters of every served file under `dir`, read back and written whole, every shared entry where it stands. */
const servedCharacters = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		let total = 0
		for (const entry of yield* fs.readDirectory(dir, { recursive: true })) {
			if (!Str.includes("served/")(entry) || !Str.endsWith(".json")(entry)) {
				continue
			}
			const text = yield* fs.readFileString(`${dir}/${entry}`)
			const read = servedFile(trustedJson<unknown>(text))
			assert.ok(read.ok, `the served file ${entry} reads back`)
			total += jsonText(plain(read.value)).length
		}
		return total
	})

/** generate's live heap holds no read's compile past it, the reads it holds growing it by their served forms. */
export const generatesLiveHeapHoldsNoReadsCompilePastItTheReadsItHoldsGrowingItByTheirServedForms =
	property.exhaust(finite(casesGen), {
		box: "four logins over eight relations each, at six to eight paged reads a login and at twice as many",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (c) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const generated = (pages: number) =>
							Effect.gen(function* () {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-reads-heap-" })
								const ran = yield* run(
									process.execPath,
									[
										...hardenedNode,
										"--expose-gc",
										`${checkout}/test/unit/cli/generate-heap.child.ts`,
										jsonText({ ...c, pages }),
										dir
									],
									{ cwd: checkout, env: {} }
								)
								assert.equal(ran.status, 0, `the child generated:\n${ran.stderr}`)
								const heap = trustedJson<HeapRun>(ran.stdout)
								return {
									draft: liveAt(heap, "draft", "start"),
									characters: yield* servedCharacters(`${dir}/measured`)
								}
							})
						const once = yield* generated(c.pages)
						const twice = yield* generated(2 * c.pages)
						const characters = twice.characters - once.characters
						assert.ok(
							twice.draft - once.draft <= 8 * characters,
							`the draft's start: ${twice.draft - once.draft} bytes more live for ${c.logins * c.pages} paged reads more, past eight times their served forms' ${characters} characters`
						)
					})
				)
			),
		oracle: {
			kind: "specification",
			name: "a read's served form held from its compile to its served file, and nothing of its compile"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/reads.ts",
				original: "(t) => servableRows(t.compiled))\n",
				replacement: "(t) => ({ ...servableRows(t.compiled), template: t }))\n",
				why: "Each read's served rows keep its template, its DAGs, lowering and statements, so every read's compile is held until its served file is written, and the draft's start is past the bound."
			}
		]
	})
