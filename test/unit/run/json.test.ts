/**
 * The JSON kit's round trip (packages/run/src/json.ts): a program input written as JSON by the output writers (`of`,
 * `object`, `array`), printed and read back by grizzle-text/json, decodes under the input readers to the same value,
 * and a request whose member has the wrong JSON type is refused with that member's path.
 *
 * Oracle: a second implementation each way: the readers against the writers.
 *
 * Features: an int8 past 2^53, a negative timestamp, empty bytes, an empty array, each arm of a sum, a refused member.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { jsonNumber, readJson, writeJson, type Json } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	array,
	boolean,
	constant,
	element,
	finite,
	type Gen,
	int,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type Feature =
	| "an int8 past 2^53"
	| "a negative timestamp"
	| "empty bytes"
	| "an empty array"
	| "a paid arm"
	| "a free arm"
	| "a refused member"

type Plan = { readonly tag: "paid"; readonly cents: bigint } | { readonly tag: "free" }

interface Input {
	readonly name: string
	readonly count: bigint
	readonly active: boolean
	readonly at: bigint
	readonly blob: Uint8Array
	readonly scores: ReadonlyArray<number>
	readonly plan: Plan
	readonly broken: boolean
}

const bigGen: Gen<bigint> = (source) =>
	BigInt(source.draw(int(-2_000_000_000, 2_000_000_000))) *
	BigInt(source.draw(element([1, 1_000_000_000, 4_000_000_000] as const)))

const inputGen: Gen<Input> = (source) => ({
	name: Arr.join(
		source.draw(array(element(["a", "é", '"', "\\", " "] as const), { min: 0, max: 5 })),
		""
	),
	count: source.draw(bigGen),
	active: source.draw(boolean),
	at:
		BigInt(source.draw(int(-2_000_000_000, 2_000_000_000))) * 1_000_000n +
		BigInt(source.draw(int(0, 999_999))),
	blob: Uint8Array.from(source.draw(array(int(0, 255), { min: 0, max: 4 }))),
	scores: source.draw(array(int(-5, 5), { min: 0, max: 3 })),
	plan: source.draw(boolean)
		? { tag: "paid", cents: BigInt(source.draw(int(0, 99_999))) }
		: { tag: "free" },
	broken: source.draw(
		weighted([
			[3, constant(false)],
			[1, constant(true)]
		])
	)
})

const written = (i: Input): Json =>
	json.object([
		["name", json.of.text(i.name)],
		["count", i.broken ? "not a number" : json.of.int8(i.count)],
		["active", json.of.bool(i.active)],
		["at", json.of.timestamp(i.at)],
		["blob", json.of.bytea(i.blob)],
		["scores", json.list(Arr.map(i.scores, json.of.int4))],
		[
			"plan",
			i.plan.tag === "paid"
				? json.object([
						["tag", "paid"],
						["cents", json.of.int8(i.plan.cents)]
					])
				: json.object([["tag", "free"]])
		]
	])

const read = (text: string) => {
	const parsed = readJson(text)
	assert.equal(parsed.tag, "Read", "the printed JSON reads back")
	const value: Json = parsed.tag === "Read" ? parsed.value : false
	return json.decode(10_000, (c) =>
		c.record(value, [], (o, k) => ({
			name: k.text(k.member(o, "name", []), 100, ["name"]),
			count: k.int8(k.member(o, "count", []), ["count"]),
			active: k.bool(k.member(o, "active", []), ["active"]),
			at: k.timestamp(k.member(o, "at", []), ["at"]),
			blob: k.bytea(k.member(o, "blob", []), 100, "opaque", ["blob"]),
			scores: k.array(k.member(o, "scores", []), ["scores"], (e, kk) => kk.int4(e, ["scores"])),
			plan: k.sum(k.member(o, "plan", []), ["plan"], {
				paid: (p, kk): Plan => ({
					tag: "paid",
					cents: kk.int8(kk.member(p, "cents", ["plan"]), ["plan", "cents"])
				}),
				free: (): Plan => ({ tag: "free" })
			})
		}))
	)
}

/** An input written as JSON reads back as itself; a member of the wrong type is refused at its path. */
export const anInputWrittenAsJsonReadsBackAsItselfAMemberOfTheWrongTypeIsRefusedAtItsPath =
	property.explore(inputGen, {
		needs: {},
		situations: [
			"an int8 past 2^53",
			"a negative timestamp",
			"empty bytes",
			"an empty array",
			"a paid arm",
			"a free arm",
			"a refused member"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (i) =>
			Effect.sync(() => {
				const decoded = read(writeJson(written(i)))
				if (i.broken) {
					c.note("a refused member")
					assert.deepEqual(decoded, {
						tag: "InputRefused",
						fault: { path: ["count"], fault: "a number" }
					})
					return
				}
				assert.deepEqual(decoded, {
					tag: "Encoded",
					value: {
						name: i.name,
						count: i.count,
						active: i.active,
						at: i.at,
						blob: i.blob,
						scores: i.scores,
						plan: i.plan
					}
				})
				if (i.count > 2n ** 53n || i.count < -(2n ** 53n)) {
					c.note("an int8 past 2^53")
				}
				if (i.at < 0n) {
					c.note("a negative timestamp")
				}
				if (i.blob.length === 0) {
					c.note("empty bytes")
				}
				if (i.scores.length === 0) {
					c.note("an empty array")
				}
				c.note(i.plan.tag === "paid" ? "a paid arm" : "a free arm")
			}),
		oracle: { kind: "second-implementation", name: "the readers against the writers" },
		kept: [],
		kills: []
	})

type ArmFeature =
	| "a verified arm"
	| "an unverified arm"
	| "no arm"
	| "a refused arm's bytes uncharged"

type ArmCase =
	| { readonly tag: "Verified"; readonly sub: string; readonly email: string }
	| { readonly tag: "Unverified"; readonly sub: string }
	| { readonly tag: "None" }

const armGen: Gen<ArmCase> = (source) => {
	const sub = source.draw(element(["u1", "user_2abc"] as const))
	return source.draw(
		element([
			{
				tag: "Verified",
				sub,
				email: source.draw(element(["a@b.c", "verified.person@example.org"] as const))
			},
			{ tag: "Unverified", sub },
			{ tag: "None" }
		] as const)
	)
}

const armPayload = (a: ArmCase): Json =>
	a.tag === "Verified"
		? json.object([
				["email", a.email],
				["sub", a.sub]
			])
		: a.tag === "Unverified"
			? json.object([["sub", a.sub]])
			: json.object([["org", "o"]])

/**
 * Reads a claims sum, Verified first: a payload with both members is the Verified arm, one with `sub` alone the
 * Unverified arm.
 */
const readArms = (payload: Json, maxBytes: number) =>
	json.decode(maxBytes, (c) =>
		c.record(payload, [], (o, k) =>
			k.firstArm([
				[
					"Verified",
					(kk) => ({
						sub: kk.text(kk.member(o, "sub", []), 64, ["sub"]),
						email: kk.text(kk.member(o, "email", []), 64, ["email"])
					})
				],
				["Unverified", (kk) => ({ sub: kk.text(kk.member(o, "sub", []), 64, ["sub"]) })]
			])
		)
	)

/**
 * A claims sum reads its first arm whose every member reads, tagged by the arm's name (a union over the arms), charges no
 * refused arm's bytes, and refuses when no arm reads. The Verified arm reads `sub` before it is refused at
 * `email`: under a budget of `sub`'s bytes alone the Unverified arm still reads, so the refused arm's bytes were not
 * charged.
 */
export const aClaimsSumReadsItsFirstArmWhoseEveryMemberReads = property.exhaust(finite(armGen), {
	box: "each arm (Verified with each of two emails, Unverified, none) over each of two subjects",
	needs: {},
	situations: [
		"a verified arm",
		"an unverified arm",
		"no arm",
		"a refused arm's bytes uncharged"
	] satisfies ReadonlyArray<Reached<ArmFeature>>,
	check: (_, c: Case<ArmFeature>) => (a) =>
		Effect.sync(() => {
			const decoded = readArms(armPayload(a), 10_000)
			if (a.tag === "None") {
				c.note("no arm")
				assert.deepEqual(decoded, {
					tag: "InputRefused",
					fault: { path: [], fault: "the claims of one of its arms (Verified, Unverified)" }
				})
				return
			}
			if (a.tag === "Verified") {
				c.note("a verified arm")
				assert.deepEqual(decoded, {
					tag: "Encoded",
					value: { tag: "Verified", email: a.email, sub: a.sub }
				})
				return
			}
			c.note("an unverified arm")
			assert.deepEqual(decoded, { tag: "Encoded", value: { tag: "Unverified", sub: a.sub } })
			c.note("a refused arm's bytes uncharged")
			assert.deepEqual(readArms(armPayload(a), new TextEncoder().encode(a.sub).length), {
				tag: "Encoded",
				value: { tag: "Unverified", sub: a.sub }
			})
		}),
	oracle: { kind: "second-implementation", name: "each arm's members, written by hand per case" },
	kept: [],
	kills: []
})

const badBase64s = ["!!!not-base64", "abc", "Zg="] as const
const protoTags = ["toString", "constructor", "__proto__", "valueOf"] as const
const badHexCells = ["\\xZZ", "\\x0", "\\x123g"] as const
const overflowNums = ["1e400", "-1e400"] as const
const nonFiniteFloats = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const

/**
 * Untrusted JSON and cursor inputs fail closed with `InputRefused` / `WireUnreadable` instead of uncaught
 * `SyntaxError`/`TypeError`, JSON floats refuse overflow and print valid RFC 8259 JSON, and `-0` canonicalizes to `0`
 * across binary and text codecs.
 */
export const untrustedInputsNeverCrashCodecsAndFloatsStayRfc8259AndCanonical = property.exhaust(
	finite((source) => ({
		badB64: source.draw(element(badBase64s)),
		protoTag: source.draw(element(protoTags)),
		badHex: source.draw(element(badHexCells)),
		overflow: source.draw(element(overflowNums)),
		special: source.draw(element(nonFiniteFloats))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ badB64, protoTag, badHex, overflow, special }) =>
				Effect.sync(() => {
					const b64Refused = json.decode(4096, (c) => c.bytea(badB64, 64, "opaque", ["blob"]))
					assert.deepEqual(b64Refused, {
						tag: "InputRefused",
						fault: { path: ["blob"], fault: "base64 in its one spelling" }
					})
					const armPayloadObj = json.object([
						["digest", badB64],
						["sub", "u1"]
					])
					const armFallback = json.decode(4096, (c) =>
						c.record(armPayloadObj, [], (o, k) =>
							k.firstArm([
								[
									"WithDigest",
									(kk) => ({ digest: kk.sha256(kk.member(o, "digest", []), ["digest"]) })
								],
								["Fallback", (kk) => ({ sub: kk.text(kk.member(o, "sub", []), 64, ["sub"]) })]
							])
						)
					)
					assert.deepEqual(armFallback, {
						tag: "Encoded",
						value: { tag: "Fallback", sub: "u1" }
					})

					const sumObj = json.object([["tag", protoTag]])
					const sumRefused = json.decode(4096, (c) =>
						c.sum(sumObj, ["plan"], {
							free: () => ({ tag: "free" as const })
						})
					)
					assert.deepEqual(sumRefused, {
						tag: "InputRefused",
						fault: { path: ["plan", "tag"], fault: "one of free" }
					})

					assert.throws(() => wire.bytea(badHex), wire.WireUnreadable)
					const badCursor = kit.cursor([badHex])
					const cursorRefused = kit.encode(4096, (c) =>
						c.after({ tag: "After", cursor: badCursor }, 0, 1, (cell, k, path) =>
							kit.keyPart.bytea(k.bytea(wire.bytea(cell), 64, "opaque", path))
						)
					)
					assert.equal(cursorRefused.tag, "InputRefused", "crafted bytea cursor is InputRefused")

					assert.equal(
						json.decode(4096, (c) => c.float4(jsonNumber(overflow), ["f4"])).tag,
						"InputRefused",
						"float4 refuses JSON overflow"
					)
					assert.equal(
						json.decode(4096, (c) => c.float8(jsonNumber(overflow), ["f8"])).tag,
						"InputRefused",
						"float8 refuses JSON overflow"
					)

					const printedF4 = writeJson(json.of.float4(special))
					const printedF8 = writeJson(json.of.float8(special))
					assert.equal(readJson(printedF4).tag, "Read", "float4 special prints valid RFC 8259 JSON")
					assert.equal(readJson(printedF8).tag, "Read", "float8 special prints valid RFC 8259 JSON")
					assert.equal(writeJson(json.of.float4(-0)), "0", "float4 -0 prints 0")
					assert.equal(writeJson(json.of.float8(-0)), "0", "float8 -0 prints 0")

					assert.deepEqual(
						wire.writeFloat4(-0),
						wire.writeFloat4(0),
						"writeFloat4 canonicalizes -0"
					)
					assert.deepEqual(
						wire.writeFloat8(-0),
						wire.writeFloat8(0),
						"writeFloat8 canonicalizes -0"
					)
					const dupCopy = kit.copy(
						[[-0, 0]],
						(doc) => doc,
						["vals"],
						4096,
						(v, c, p) => [c.float8(v, p)]
					)
					assert.equal(
						dupCopy.tag,
						"InputRefused",
						"COPY deduplication treats -0 and 0 as the same float8 row"
					)
				}),
		oracle: {
			kind: "specification",
			name: "fail-closed codec boundary (base64, sum own-property, bytea hex cursor, float overflow, RFC 8259 JSON, -0 canonicalization)"
		},
		box: "malformed base64, Object.prototype sum tags, malformed bytea hex cursors, float overflow, non-finite floats, and -0",
		kept: [],
		kills: [
			{
				file: "packages/run/src/json.ts",
				original: "return Option.match(Rec.get(arms, tag), {",
				replacement: "return Option.match(Option.fromUndefinedOr(arms[tag]), {",
				why: "Prototype tag lookup invokes Object.prototype methods instead of refusing InputRefused."
			},
			{
				file: "packages/run/src/json.ts",
				original:
					'let bytes: Uint8Array\n\ttry {\n\t\tbytes = Uint8Array.fromBase64(text)\n\t} catch (thrown) {\n\t\tif (thrown instanceof SyntaxError) {\n\t\t\treturn refuse(path, "base64 in its one spelling")\n\t\t}\n\t\tthrow thrown\n\t}',
				replacement: "const bytes = Uint8Array.fromBase64(text)",
				why: "Uncaught SyntaxError from fromBase64 turns malformed JSON base64 into an HTTP 500 crash."
			},
			{
				file: "packages/run/src/wire.ts",
				original:
					'try {\n\t\treturn Uint8Array.fromHex(Str.slice(2)(cell))\n\t} catch (thrown) {\n\t\tif (thrown instanceof SyntaxError) {\n\t\t\tthrow unreadable("bytea is in hex output, \\\\x and even hex digits")\n\t\t}\n\t\tthrow thrown\n\t}',
				replacement: "return Uint8Array.fromHex(Str.slice(2)(cell))",
				why: "Uncaught SyntaxError from fromHex turns a crafted bytea pagination cursor into an HTTP 500 crash."
			},
			{
				file: "packages/run/src/json.ts",
				original:
					'float8: (json, path) => {\n\t\t\tconst value = Number(numberText(json, path))\n\t\t\treturn Number.isFinite(value) ? v.float8(value, path) : refuse(path, "a finite float8")\n\t\t},',
				replacement: "float8: (json, path) => v.float8(Number(numberText(json, path)), path),",
				why: "JSON float overflow (1e400 -> Infinity) bypasses float8 validation instead of refusing InputRefused."
			},
			{
				file: "packages/run/src/wire.ts",
				original: "fixed(8, (v) => v.setFloat64(0, value === 0 ? 0 : value))",
				replacement: "fixed(8, (v) => v.setFloat64(0, value))",
				why: "Preserving -0 in writeFloat8 breaks COPY row deduplication parity with PG float8 equality (-0 = 0)."
			}
		]
	}
)
