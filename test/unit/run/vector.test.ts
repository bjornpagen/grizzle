/**
 * pgvector `WVector` wire, encoder, COPY binary and JSON codecs (`packages/run/src/{wire,kit,json}.ts`):
 * - Both `ReadonlyArray<number>` and `Float32Array` inputs encode to exact pgvector text (`[x1,x2,...]`, no spaces,
 *   `-0` canonicalized to `0`, IEEE-754 binary32 precision) and pgvector binary (`vector_recv`/`vector_send`:
 *   2-byte big-endian `dim`, 2-byte big-endian `unused = 0`, `dim` big-endian float32s), and round-trip through
 *   `wire.vector`, `wire.readVectorBinary`, `kit.encode`, `kit.copy`, `kit.keyPart.vector`, `json.of.vector` and
 *   `json.decode`.
 * - Non-finite components (`NaN`, `±Infinity`), binary32 overflow/underflow, dimension mismatches, out-of-range
 *   dimensions, zero-norm vectors under `NonZeroVectors` (`vectorNonZero`), byte-budget overruns, and malformed text
 *   or binary wire frames fail closed.
 *
 * Oracle: independent reference IEEE-754 binary32 canonicalization and big-endian pgvector frame layout.
 */

import { json, kit, type VectorInput, wire } from "@bjornpagen/grizzle-run"
import { jsonArray, jsonNumber, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type RoundTripFeature =
	| "readonly array input"
	| "Float32Array input"
	| "negative zero canonicalized"
	| "all-zero vector refused by NonZeroVectors"
	| "non-zero vector admitted by NonZeroVectors"
	| "high-dimensional Learning Commons vector (1536)"

const componentPool = [
	0, -0, 1, -1, 0.5, -0.25, 0.123456789, -0.987654321, 1e-5, -1e-5, 1e-38, -1e-38, 3.4028234e38,
	-3.4028234e38
] as const

interface VectorSample {
	readonly values: ReadonlyArray<number>
	readonly asTypedArray: boolean
	readonly allZero: boolean
	readonly highDim: boolean
}

const sampleGen: Gen<VectorSample> = (source) => {
	const highDim = source.draw(
		weighted([
			[1, (s) => s.draw(element([true] as const))],
			[19, (s) => s.draw(element([false] as const))]
		])
	)
	const allZero = highDim
		? false
		: source.draw(
				weighted([
					[1, (s) => s.draw(element([true] as const))],
					[4, (s) => s.draw(element([false] as const))]
				])
			)
	const values = highDim
		? Array.from({ length: 1536 }, (_, i) => (i % 2 === 0 ? 1 / (i + 1) : -1 / (i + 2)))
		: allZero
			? source.draw(array(element([0, -0] as const), { min: 1, max: 8 }))
			: source.draw(array(element(componentPool), { min: 1, max: 16 }))
	return {
		values,
		asTypedArray: source.draw(boolean),
		allZero,
		highDim
	}
}

/** Reference binary32 canonicalization matching pgvector (`-0` -> `0`, binary32 rounding). */
const canonical = (values: ReadonlyArray<number>): ReadonlyArray<number> =>
	Arr.map(values, (x) => {
		const r = Math.fround(x)
		return r === 0 ? 0 : r
	})

const isAllZero = (values: ReadonlyArray<number>): boolean => Arr.every(values, (x) => x === 0)

/** Reference pgvector binary frame: `[uint16 dim][uint16 0][float32...]`. */
const referenceBinary = (values: ReadonlyArray<number>): Uint8Array => {
	const out = new Uint8Array(4 + values.length * 4)
	const view = new DataView(out.buffer)
	view.setUint16(0, values.length)
	view.setUint16(2, 0)
	Arr.forEach(values, (x, i) => view.setFloat32(4 + i * 4, x))
	return out
}

export const aPgVectorRoundTripsAcrossTextBinaryCopyAndJsonWithFloat32Precision = property.explore(
	sampleGen,
	{
		needs: {},
		situations: [
			"readonly array input",
			"Float32Array input",
			"negative zero canonicalized",
			"all-zero vector refused by NonZeroVectors",
			"non-zero vector admitted by NonZeroVectors",
			"high-dimensional Learning Commons vector (1536)"
		] satisfies ReadonlyArray<Reached<RoundTripFeature>>,
		check: (_, c: Case<RoundTripFeature>) => (sample) =>
			Effect.sync(() => {
				const dims = sample.values.length
				const input: VectorInput = sample.asTypedArray
					? Float32Array.from(sample.values)
					: sample.values
				const expected = canonical(sample.values)
				const expectedText = `[${Arr.join(Arr.map(expected, String), ",")}]`
				const expectedBytes = referenceBinary(expected)
				const budget = 4 + dims * 4 + 64
				const zero = isAllZero(expected)

				assert.equal(wire.vectorLiteral(input), expectedText, "vectorLiteral")
				assert.equal(kit.keyPart.vector(input), expectedText, "keyPart.vector")
				assert.deepEqual(wire.vector(expectedText), expected, "wire.vector text round-trip")
				const encodedBinary = wire.writeVector(input)
				assert.deepEqual(encodedBinary, expectedBytes, "writeVector matches pgvector binary layout")
				assert.deepEqual(
					wire.readVectorBinary(encodedBinary),
					expected,
					"readVectorBinary round-trip"
				)

				const paramEncoded = kit.encode(budget, (k) => k.vector(input, dims, ["embedding"]))
				assert.deepEqual(paramEncoded, { tag: "Encoded", value: expectedText }, "kit.encode vector")

				const copied = kit.copy(
					[[input]],
					(doc) => doc,
					["embedding"],
					budget,
					(v, k, p) => [k.vector(v, dims, p)]
				)
				assert.equal(copied.tag, "Encoded", "kit.copy vector")

				type VecArm = { readonly tag: "empty" } | { readonly tag: "held"; readonly v: VectorInput }
				const armRows: ReadonlyArray<VecArm> = [{ tag: "empty" }, { tag: "held", v: input }]
				const copyArmText = kit.copy(
					[armRows],
					(doc) => doc,
					["payload"],
					budget,
					(row, k, p) => [
						k.armField(row, "held", 25, (a, c2) => c2.vectorText(a.v, dims, Arr.append(p, "v")))
					]
				)
				assert.equal(copyArmText.tag, "Encoded", "kit.copy armField vectorText")
				if (copyArmText.tag === "Encoded") {
					const chunks = Arr.fromIterable(copyArmText.value)
					const emptyTuple = chunks[1]
					const heldTuple = chunks[2]
					assert.ok(emptyTuple !== undefined && heldTuple !== undefined, "two copied tuples")
					const firstFieldPayloadOffset = 31
					const emptyArr = emptyTuple.subarray(firstFieldPayloadOffset)
					const heldArr = heldTuple.subarray(firstFieldPayloadOffset)
					assert.deepEqual(emptyArr, wire.writeArray([], 25), "inactive arm writes empty text[]")
					assert.deepEqual(
						heldArr,
						wire.writeArray([wire.writeText(expectedText)], 25),
						"active arm writes UTF-8 vector literal in text[] (OID 25)"
					)
				}

				const heldOnlyRows: ReadonlyArray<VecArm> = [{ tag: "held", v: input }]
				const copyArmNonZero = kit.copy(
					[heldOnlyRows],
					(doc) => doc,
					["payload"],
					budget,
					(row, k, p) => [
						k.armField(row, "held", 25, (a, c2) =>
							c2.vectorNonZeroText(a.v, dims, Arr.append(p, "v"))
						)
					]
				)
				assert.equal(
					copyArmNonZero.tag,
					zero ? "InputRefused" : "Encoded",
					"kit.copy armField vectorNonZeroText matches NonZeroVectors"
				)

				const jsonValue = json.of.vector(input)
				const reparsed = readJson(writeJson(jsonValue))
				assert.equal(reparsed.tag, "Read", "json vector prints and reads back")
				if (reparsed.tag === "Read") {
					const decodedJson = json.decode(budget, (j) =>
						j.vector(reparsed.value, dims, ["embedding"])
					)
					assert.deepEqual(decodedJson, { tag: "Encoded", value: expected }, "json.decode vector")

					const decodedNonZero = json.decode(budget, (j) =>
						j.vectorNonZero(reparsed.value, dims, ["embedding"])
					)
					assert.equal(
						decodedNonZero.tag,
						zero ? "InputRefused" : "Encoded",
						"json.decode vectorNonZero"
					)
				}

				const paramNonZero = kit.encode(budget, (k) => k.vectorNonZero(input, dims, ["embedding"]))
				const copyNonZero = kit.copy(
					[[input]],
					(doc) => doc,
					["embedding"],
					budget,
					(v, k, p) => [k.vectorNonZero(v, dims, p)]
				)
				if (zero) {
					assert.equal(paramNonZero.tag, "InputRefused", "kit.encode vectorNonZero refuses zero")
					assert.equal(copyNonZero.tag, "InputRefused", "kit.copy vectorNonZero refuses zero")
					c.note("all-zero vector refused by NonZeroVectors")
				} else {
					assert.deepEqual(
						paramNonZero,
						{ tag: "Encoded", value: expectedText },
						"kit.encode vectorNonZero admits non-zero"
					)
					assert.equal(copyNonZero.tag, "Encoded", "kit.copy vectorNonZero admits non-zero")
					c.note("non-zero vector admitted by NonZeroVectors")
				}

				c.note(sample.asTypedArray ? "Float32Array input" : "readonly array input")
				if (Arr.some(sample.values, (x) => Object.is(x, -0))) {
					c.note("negative zero canonicalized")
				}
				if (sample.highDim) {
					c.note("high-dimensional Learning Commons vector (1536)")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "independent binary32 canonicalization and pgvector binary frame writer"
		},
		kept: [],
		kills: []
	}
)

type RefusalFeature =
	| "dimension mismatch"
	| "non-finite component"
	| "binary32 overflow"
	| "binary32 underflow"
	| "byte budget exceeded"
	| "malformed text wire"
	| "malformed binary wire"

const badNumbers = [
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
	1e39,
	-1e39,
	1e-50,
	-1e-50
] as const

const malformedTexts = [
	"",
	"[]",
	"[1,]",
	"[,1]",
	"[1,,2]",
	"[NaN]",
	"[Infinity]",
	"[-Infinity]",
	"[0x10]",
	"1,2",
	"[1, 2]",
	"[1e39]",
	"[1e-50]"
] as const

interface RefusalSample {
	readonly dims: number
	readonly wrongLength: number
	readonly badIndex: number
	readonly badNumber: number
	readonly badText: string
	readonly badUnused: number
}

const refusalGen: Gen<RefusalSample> = (source) => {
	const dims = source.draw(int(1, 6))
	const wrongLength = source.draw(boolean) ? 0 : dims + 1
	return {
		dims,
		wrongLength,
		badIndex: source.draw(int(0, dims - 1)),
		badNumber: source.draw(element(badNumbers)),
		badText: source.draw(element(malformedTexts)),
		badUnused: source.draw(int(1, 65_535))
	}
}

export const invalidVectorInputsAndMalformedWireValuesAreRefusedClosed = property.explore(
	refusalGen,
	{
		needs: {},
		situations: [
			"dimension mismatch",
			"non-finite component",
			"binary32 overflow",
			"binary32 underflow",
			"byte budget exceeded",
			"malformed text wire",
			"malformed binary wire"
		] satisfies ReadonlyArray<Reached<RefusalFeature>>,
		check: (_, c: Case<RefusalFeature>) => (sample) =>
			Effect.sync(() => {
				const budget = 1024

				const wrongVec = Array.from({ length: sample.wrongLength }, () => 1)
				assert.equal(
					kit.encode(budget, (k) => k.vector(wrongVec, sample.dims, ["v"])).tag,
					"InputRefused",
					"encode refuses dimension mismatch"
				)
				assert.equal(
					kit.copy(
						[[wrongVec]],
						(d) => d,
						["v"],
						budget,
						(v, k, p) => [k.vector(v, sample.dims, p)]
					).tag,
					"InputRefused",
					"copy refuses dimension mismatch"
				)
				assert.equal(
					kit.copy(
						[[{ tag: "held" as const, v: wrongVec }]],
						(d) => d,
						["payload"],
						budget,
						(row, k, p) => [
							k.armField(row, "held", 25, (a, c2) =>
								c2.vectorNonZeroText(a.v, sample.dims, Arr.append(p, "v"))
							)
						]
					).tag,
					"InputRefused",
					"copy armField vectorNonZeroText refuses dimension mismatch"
				)
				assert.equal(
					json.decode(budget, (j) =>
						j.vector(jsonArray(Arr.map(wrongVec, (n) => jsonNumber(String(n)))), sample.dims, ["v"])
					).tag,
					"InputRefused",
					"json refuses dimension mismatch"
				)
				assert.equal(
					kit.encode(budget, (k) => k.vector([1], 0, ["v"])).tag,
					"InputRefused",
					"encode refuses 0 dimensions"
				)
				assert.equal(
					kit.encode(budget, (k) => k.vector([1], wire.maxVectorDimensions + 1, ["v"])).tag,
					"InputRefused",
					"encode refuses dimensions above VECTOR_MAX_DIM"
				)
				c.note("dimension mismatch")

				const corrupted = Array.from({ length: sample.dims }, (_, i) =>
					i === sample.badIndex ? sample.badNumber : 1
				)
				const encBad = kit.encode(budget, (k) => k.vector(corrupted, sample.dims, ["v"]))
				assert.equal(encBad.tag, "InputRefused", "encode refuses bad float component")
				if (encBad.tag === "InputRefused") {
					assert.deepEqual(
						encBad.fault.path,
						["v", String(sample.badIndex)],
						"refusal names the offending element path"
					)
				}
				assert.throws(() => wire.vectorLiteral(corrupted), wire.WireUnreadable)
				assert.throws(() => wire.writeVector(corrupted), wire.WireUnreadable)
				if (!Number.isFinite(sample.badNumber)) {
					c.note("non-finite component")
				} else if (Math.abs(sample.badNumber) > 1) {
					c.note("binary32 overflow")
				} else {
					c.note("binary32 underflow")
				}

				const valid = Array.from({ length: sample.dims }, () => 1)
				assert.equal(
					kit.encode(4 + sample.dims * 4 - 1, (k) => k.vector(valid, sample.dims, ["v"])).tag,
					"InputRefused",
					"encode refuses vector exceeding byte budget"
				)
				c.note("byte budget exceeded")

				assert.throws(() => wire.vector(sample.badText), wire.WireUnreadable)
				c.note("malformed text wire")

				const badHeader = referenceBinary(valid)
				new DataView(badHeader.buffer).setUint16(2, sample.badUnused)
				assert.throws(() => wire.readVectorBinary(badHeader), wire.WireUnreadable)
				assert.throws(() => wire.readVectorBinary(new Uint8Array(2)), wire.WireUnreadable)
				const badDimZero = new Uint8Array(4)
				assert.throws(() => wire.readVectorBinary(badDimZero), wire.WireUnreadable)
				const badFloat = referenceBinary(valid)
				new DataView(badFloat.buffer).setFloat32(4, Number.NaN)
				assert.throws(() => wire.readVectorBinary(badFloat), wire.WireUnreadable)
				c.note("malformed binary wire")
			}),
		oracle: {
			kind: "specification",
			name: "pgvector VECTOR_MAX_DIM, binary32 range, NonZeroVectors and binary header invariants"
		},
		kept: [],
		kills: []
	}
)
