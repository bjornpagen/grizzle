/**
 * The JSON kit's round trip (packages/run/src/json.ts): a program input written as JSON by the output writers (`of`,
 * `object`, `array`), printed and read back by grizzle-text/json, decodes under the input readers to the same value,
 * and a request whose member has the wrong JSON type is refused with that member's path.
 *
 * Oracle: a second implementation each way: the readers against the writers.
 *
 * Features: an int8 past 2^53, a negative timestamp, empty bytes, an empty array, each arm of a sum, a refused member.
 */

import { json } from "@bjornpagen/grizzle-run"
import { readJson, writeJson, type Json } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { array, boolean, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			blob: k.bytea(k.member(o, "blob", []), 100, ["blob"]),
=======
			blob: k.bytea(k.member(o, "blob", []), 100, "opaque", ["blob"]),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			blob: k.bytea(k.member(o, "blob", []), 100, "opaque", ["blob"]),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			blob: k.bytea(k.member(o, "blob", []), 100, "opaque", ["blob"]),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			blob: k.bytea(k.member(o, "blob", []), 100, "opaque", ["blob"]),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
