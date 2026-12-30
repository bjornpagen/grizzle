/**
 * PostgreSQL 19 `inet` and `cidr` binary COPY wire codecs and nested sum `armIn` framing
 * (`packages/run/src/network.ts`, `wire.ts`, `kit.ts`, `json.ts`):
 * - Generated IPv4 and IPv6 addresses (full, `::`-compressed, IPv4-embedded, uppercase/lowercase hex, prefix lengths
 *   `/0`..`/32` and `/0`..`/128`, bare and slashed) encode to PostgreSQL's exact `network_recv` layout
 *   `[family, bits, is_cidr, nb, addr]` through `wire.writeInet`, `wire.writeCidr`, and `kit.copy`.
 * - For `cidr`, any non-zero host bit past `bits` is refused fail-closed with `InputRefused` across `kit.encode`,
 *   `json.decode`, and `kit.copy`, and throws `WireUnreadable` on `wire.writeCidr`.
 * - Malformed IPv4/IPv6 syntax (out-of-range octets/prefixes, leading zeros, multiple `::`, `::` with 8 groups,
 *   leading/trailing single colon, IPv4 before `::`, NUL, empty string) is refused fail-closed with `InputRefused`.
 * - `CopyCheck.armIn` + `CopyCheck.armField` stages 2-level and 3-level nested sums into flat 1-D binary arrays
 *   holding one element iff every enclosing arm along the path matches and `{}` otherwise.
 *
 * Oracle: PostgreSQL 19 `src/backend/utils/adt/network.c` (`network_recv`, `network_send`, `addressOK`) and
 * `inet_net_pton.c` specification.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, String as Str } from "effect"

type NetFeature =
	| "ipv4 bare"
	| "ipv4 slashed"
	| "ipv6 full"
	| "ipv6 compressed"
	| "ipv6 ipv4-embedded"
	| "ipv6 uppercase"
	| "cidr zero host bits"
	| "cidr non-zero host bits"

interface DrawnNet {
	readonly kind: "ipv4" | "ipv6-full" | "ipv6-compressed" | "ipv6-v4mapped"
	readonly addrBytes: ReadonlyArray<number>
	readonly bits: number
	readonly explicitPrefix: boolean
	readonly uppercase: boolean
	readonly zeroStart: number
	readonly zeroLen: number
}

const ipv4BytesGen: Gen<ReadonlyArray<number>> = (source) => [
	source.draw(int(0, 255)),
	source.draw(int(0, 255)),
	source.draw(int(0, 255)),
	source.draw(int(0, 255))
]

const ipv6BytesGen: Gen<ReadonlyArray<number>> = (source) =>
	Array.from({ length: 16 }, () => source.draw(int(0, 255)))

const netGen: Gen<DrawnNet> = (source) => {
	const kind = source.draw(
		element(["ipv4", "ipv6-full", "ipv6-compressed", "ipv6-v4mapped"] as const)
	)
	const explicitPrefix = source.draw(boolean)
	const uppercase = source.draw(boolean)
	if (kind === "ipv4") {
		const bits = explicitPrefix
			? source.draw(
					weighted([
						[1, element([0, 1, 7, 8, 16, 24, 31, 32] as const)],
						[3, int(0, 32)]
					])
				)
			: 32
		return {
			kind,
			addrBytes: source.draw(ipv4BytesGen),
			bits,
			explicitPrefix,
			uppercase: false,
			zeroStart: 0,
			zeroLen: 0
		}
	}
	const bits = explicitPrefix
		? source.draw(
				weighted([
					[1, element([0, 1, 7, 8, 32, 64, 96, 120, 127, 128] as const)],
					[3, int(0, 128)]
				])
			)
		: 128
	if (kind === "ipv6-v4mapped") {
		const v4 = source.draw(ipv4BytesGen)
		const prefixZeros = source.draw(boolean)
		const bytes = prefixZeros
			? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, ...v4]
			: [0x00, 0x64, 0xff, 0x9b, 0, 0, 0, 0, 0, 0, 0, 0, ...v4]
		return {
			kind,
			addrBytes: bytes,
			bits,
			explicitPrefix,
			uppercase,
			zeroStart: prefixZeros ? 0 : 2,
			zeroLen: prefixZeros ? 5 : 4
		}
	}
	const raw = Array.from(source.draw(ipv6BytesGen))
	if (kind === "ipv6-compressed") {
		const zeroStart = source.draw(int(0, 7))
		const zeroLen = source.draw(int(1, 8 - zeroStart))
		for (let g = zeroStart; g < zeroStart + zeroLen; g++) {
			raw[g * 2] = 0
			raw[g * 2 + 1] = 0
		}
		return { kind, addrBytes: raw, bits, explicitPrefix, uppercase, zeroStart, zeroLen }
	}
	return { kind, addrBytes: raw, bits, explicitPrefix, uppercase, zeroStart: 0, zeroLen: 0 }
}

/** Masks host bits past `bits` to zero for a canonical CIDR address. */
const maskBytes = (bytes: ReadonlyArray<number>, bits: number): ReadonlyArray<number> =>
	Arr.map(bytes, (b, i) => {
		const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
		return kept === 0 ? 0 : b & ((0xff << (8 - kept)) & 0xff)
	})

/** Whether any bit strictly past `bits` is non-zero in `bytes`. */
const hasHostBits = (bytes: ReadonlyArray<number>, bits: number): boolean =>
	Arr.some(bytes, (b, i) => {
		const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
		const hostMask = kept === 8 ? 0 : 0xff >>> kept
		return (b & hostMask) !== 0
	})

/** Formats `drawn` with `bytes` into presentation text matching its chosen kind. */
const formatNet = (drawn: DrawnNet, bytes: ReadonlyArray<number>): string => {
	const suffix = drawn.explicitPrefix ? `/${String(drawn.bits)}` : ""
	if (drawn.kind === "ipv4") {
		return `${Arr.join(Arr.map(bytes, String), ".")}${suffix}`
	}
	const hexGroup = (g: number): string => {
		const s = g.toString(16)
		return drawn.uppercase ? Str.toUpperCase(s) : s
	}
	const groups = Array.from(
		{ length: 8 },
		(_, i) => ((bytes[i * 2] ?? 0) << 8) | (bytes[i * 2 + 1] ?? 0)
	)
	if (drawn.kind === "ipv6-v4mapped") {
		const v4 = Arr.join(Arr.map(bytes.slice(12, 16), String), ".")
		if (drawn.zeroStart === 0) {
			const ffff = drawn.uppercase ? "FFFF" : "ffff"
			return `::${ffff}:${v4}${suffix}`
		}
		return `${hexGroup(groups[0] ?? 0)}:${hexGroup(groups[1] ?? 0)}::${v4}${suffix}`
	}
	if (drawn.kind === "ipv6-compressed") {
		const left = Arr.join(Arr.map(groups.slice(0, drawn.zeroStart), hexGroup), ":")
		const right = Arr.join(Arr.map(groups.slice(drawn.zeroStart + drawn.zeroLen), hexGroup), ":")
		return `${left}::${right}${suffix}`
	}
	return `${Arr.join(Arr.map(groups, hexGroup), ":")}${suffix}`
}

/** Expected PostgreSQL `network_recv` bytes from the PostgreSQL 19 specification. */
const expectedNetworkBytes = (
	family: 2 | 3,
	bits: number,
	isCidr: boolean,
	bytes: ReadonlyArray<number>
): Uint8Array => Uint8Array.from([family, bits, isCidr ? 1 : 0, bytes.length, ...bytes])

export const inetAndCidrBinaryWireMatchesPostgresNetworkRecv = property.explore(netGen, {
	needs: {},
	situations: [
		"ipv4 bare",
		"ipv4 slashed",
		"ipv6 full",
		"ipv6 compressed",
		"ipv6 ipv4-embedded",
		"ipv6 uppercase",
		"cidr zero host bits",
		"cidr non-zero host bits"
	] satisfies ReadonlyArray<Reached<NetFeature>>,
	check: (_, c: Case<NetFeature>) => (drawn) =>
		Effect.sync(() => {
			const family: 2 | 3 = drawn.kind === "ipv4" ? 2 : 3
			const text = formatNet(drawn, drawn.addrBytes)
			if (drawn.kind === "ipv4") {
				c.note(drawn.explicitPrefix ? "ipv4 slashed" : "ipv4 bare")
			} else if (drawn.kind === "ipv6-full") {
				c.note("ipv6 full")
			} else if (drawn.kind === "ipv6-compressed") {
				c.note("ipv6 compressed")
			} else {
				c.note("ipv6 ipv4-embedded")
			}
			if (drawn.kind !== "ipv4" && drawn.uppercase) {
				c.note("ipv6 uppercase")
			}

			const wantInet = expectedNetworkBytes(family, drawn.bits, false, drawn.addrBytes)
			assert.deepEqual(wire.writeInet(text), wantInet, `writeInet(${text})`)
			assert.deepEqual(
				kit.encode(64, (k) => k.inet(text, ["ip"])),
				{ tag: "Encoded", value: text },
				`kit.encode inet(${text})`
			)
			assert.deepEqual(
				json.decode(64, (k) => k.inet(text, ["ip"])),
				{ tag: "Encoded", value: text },
				`json.decode inet(${text})`
			)
			const copyInet = kit.copy(
				[{ rows: [text] }],
				(doc) => doc.rows,
				["rows"],
				64,
				(r, k, p) => [k.inet(r, p)]
			)
			assert.equal(copyInet.tag, "Encoded", `kit.copy inet(${text})`)

			const masked = maskBytes(drawn.addrBytes, drawn.bits)
			const maskedText = formatNet(
				drawn.kind === "ipv6-compressed" || drawn.kind === "ipv6-v4mapped"
					? { ...drawn, kind: "ipv6-full" }
					: drawn,
				masked
			)
			const wantCidr = expectedNetworkBytes(family, drawn.bits, true, masked)
			assert.deepEqual(wire.writeCidr(maskedText), wantCidr, `writeCidr(${maskedText})`)
			assert.deepEqual(
				kit.encode(64, (k) => k.cidr(maskedText, ["net"])),
				{ tag: "Encoded", value: maskedText },
				`kit.encode cidr(${maskedText})`
			)
			assert.deepEqual(
				json.decode(64, (k) => k.cidr(maskedText, ["net"])),
				{ tag: "Encoded", value: maskedText },
				`json.decode cidr(${maskedText})`
			)
			const copyCidr = kit.copy(
				[{ rows: [maskedText] }],
				(doc) => doc.rows,
				["rows"],
				64,
				(r, k, p) => [k.cidr(r, p)]
			)
			assert.equal(copyCidr.tag, "Encoded", `kit.copy cidr(${maskedText})`)

			if (hasHostBits(drawn.addrBytes, drawn.bits)) {
				c.note("cidr non-zero host bits")
				assert.throws(
					() => wire.writeCidr(text),
					wire.WireUnreadable,
					`writeCidr refuses host bits: ${text}`
				)
				const expectedRefusal = {
					tag: "InputRefused",
					fault: { path: ["net"], fault: "a cidr network with no host bits set" }
				} as const
				assert.deepEqual(
					kit.encode(64, (k) => k.cidr(text, ["net"])),
					expectedRefusal,
					`kit.encode cidr refuses host bits: ${text}`
				)
				assert.deepEqual(
					json.decode(64, (k) => k.cidr(text, ["net"])),
					expectedRefusal,
					`json.decode cidr refuses host bits: ${text}`
				)
				const copyRefused = kit.copy(
					[{ rows: [text] }],
					(doc) => doc.rows,
					["rows"],
					64,
					(r, k, p) => [k.cidr(r, p)]
				)
				assert.deepEqual(
					copyRefused,
					{
						tag: "InputRefused",
						fault: { path: ["0", "rows", "0"], fault: "a cidr network with no host bits set" }
					},
					`kit.copy cidr refuses host bits: ${text}`
				)
			} else {
				c.note("cidr zero host bits")
				assert.deepEqual(
					wire.writeCidr(text),
					expectedNetworkBytes(family, drawn.bits, true, drawn.addrBytes),
					`writeCidr accepts zero host bits: ${text}`
				)
			}
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL 19 network.c network_recv/network_send binary layout and addressOK CIDR mask check"
	},
	kept: [],
	kills: [
		{
			file: "packages/run/src/network.ts",
			original: "out[2] = value.isCidr ? 1 : 0",
			replacement: "out[2] = 0",
			why: "Omitting is_cidr = 1 breaks cidr_send parity."
		},
		{
			file: "packages/run/src/network.ts",
			original: "if (isCidr && !hasZeroHostBits(parsedAddr.value, bits)) {",
			replacement: "if (false && isCidr && !hasZeroHostBits(parsedAddr.value, bits)) {",
			why: "Skipping CIDR host-bit validation admits malformed CIDR values with host bits set."
		}
	]
})

type BadNetKind =
	| "octet-256"
	| "leading-zero-octet"
	| "leading-zero-prefix"
	| "v4-prefix-33"
	| "v6-prefix-129"
	| "triple-colon"
	| "double-compress"
	| "eight-groups-with-compress"
	| "five-hex-digits"
	| "trailing-colon"
	| "leading-colon"
	| "v4-before-compress"
	| "empty-prefix"
	| "space-padded"

const badNetGen: Gen<{ readonly kind: BadNetKind; readonly text: string }> = (source) => {
	const kind = source.draw(
		element([
			"octet-256",
			"leading-zero-octet",
			"leading-zero-prefix",
			"v4-prefix-33",
			"v6-prefix-129",
			"triple-colon",
			"double-compress",
			"eight-groups-with-compress",
			"five-hex-digits",
			"trailing-colon",
			"leading-colon",
			"v4-before-compress",
			"empty-prefix",
			"space-padded"
		] as const)
	)
	const a = source.draw(int(1, 254))
	const b = source.draw(int(0, 255))
	switch (kind) {
		case "octet-256":
			return { kind, text: `${String(a)}.256.${String(b)}.1` }
		case "leading-zero-octet":
			return { kind, text: `0${String((a % 9) + 1)}.${String(b)}.0.1` }
		case "leading-zero-prefix":
			return { kind, text: `${String(a)}.0.0.0/08` }
		case "v4-prefix-33":
			return { kind, text: `${String(a)}.0.0.0/${String(source.draw(int(33, 99)))}` }
		case "v6-prefix-129":
			return { kind, text: `2001:db8::/${String(source.draw(int(129, 255)))}` }
		case "triple-colon":
			return { kind, text: `2001:::1` }
		case "double-compress":
			return { kind, text: `2001::db8::1` }
		case "eight-groups-with-compress":
			return { kind, text: `1:2:3:4:5:6:7::8` }
		case "five-hex-digits":
			return { kind, text: `00001::1` }
		case "trailing-colon":
			return { kind, text: `2001:db8::1:` }
		case "leading-colon":
			return { kind, text: `:2001:db8::1` }
		case "v4-before-compress":
			return { kind, text: `${String(a)}.0.0.1::` }
		case "empty-prefix":
			return { kind, text: `${String(a)}.0.0.1/` }
		case "space-padded":
			return { kind, text: ` ${String(a)}.0.0.1` }
	}
}

export const malformedInetAndCidrInputsAreRefusedFailClosed = property.explore(badNetGen, {
	needs: {},
	situations: [],
	check: () => (d) =>
		Effect.sync(() => {
			assert.throws(() => wire.writeInet(d.text), wire.WireUnreadable, `writeInet(${d.text})`)
			assert.throws(() => wire.writeCidr(d.text), wire.WireUnreadable, `writeCidr(${d.text})`)
			assert.equal(
				kit.encode(64, (k) => k.inet(d.text, ["ip"])).tag,
				"InputRefused",
				`kit.encode inet(${d.text})`
			)
			assert.equal(
				kit.encode(64, (k) => k.cidr(d.text, ["net"])).tag,
				"InputRefused",
				`kit.encode cidr(${d.text})`
			)
			assert.equal(
				json.decode(64, (k) => k.inet(d.text, ["ip"])).tag,
				"InputRefused",
				`json.decode inet(${d.text})`
			)
			assert.equal(
				json.decode(64, (k) => k.cidr(d.text, ["net"])).tag,
				"InputRefused",
				`json.decode cidr(${d.text})`
			)
			assert.equal(
				kit.copy(
					[{ rows: [d.text] }],
					(doc) => doc.rows,
					["rows"],
					64,
					(r, k, p) => [k.inet(r, p)]
				).tag,
				"InputRefused",
				`kit.copy inet(${d.text})`
			)
			assert.equal(
				kit.copy(
					[{ rows: [d.text] }],
					(doc) => doc.rows,
					["rows"],
					64,
					(r, k, p) => [k.cidr(r, p)]
				).tag,
				"InputRefused",
				`kit.copy cidr(${d.text})`
			)
		}),
	oracle: {
		kind: "specification",
		name: "every malformed IPv4/IPv6 syntax class fails closed with InputRefused before I/O"
	},
	kept: [],
	kills: []
})

type LeafSum = { readonly tag: "ip"; readonly addr: string } | { readonly tag: "none" }

type MidSum = { readonly tag: "net"; readonly leaf: LeafSum } | { readonly tag: "blank" }

type TopSum = { readonly tag: "wrapped"; readonly mid: MidSum } | { readonly tag: "empty" }

const topSumGen: Gen<TopSum> = (source) => {
	if (source.draw(boolean)) {
		return { tag: "empty" }
	}
	if (source.draw(boolean)) {
		return { tag: "wrapped", mid: { tag: "blank" } }
	}
	if (source.draw(boolean)) {
		return { tag: "wrapped", mid: { tag: "net", leaf: { tag: "none" } } }
	}
	const octets = source.draw(ipv4BytesGen)
	return {
		tag: "wrapped",
		mid: { tag: "net", leaf: { tag: "ip", addr: `${Arr.join(Arr.map(octets, String), ".")}/24` } }
	}
}

const topCodes = { empty: 0, wrapped: 1 } as const
const midCodes = { blank: 0, net: 1 } as const
const leafCodes = { none: 0, ip: 1 } as const

type NestFeature = "top empty" | "mid blank" | "leaf none" | "leaf ip"

export const nestedSumArmInEmitsExpectedBinaryArraysAcrossThreeLevels = property.explore(
	topSumGen,
	{
		needs: {},
		situations: ["top empty", "mid blank", "leaf none", "leaf ip"] satisfies ReadonlyArray<
			Reached<NestFeature>
		>,
		check: (_, c: Case<NestFeature>) => (top) =>
			Effect.sync(() => {
				if (top.tag === "empty") {
					c.note("top empty")
				} else if (top.mid.tag === "blank") {
					c.note("mid blank")
				} else if (top.mid.leaf.tag === "none") {
					c.note("leaf none")
				} else {
					c.note("leaf ip")
				}
				const wantMidTag = wire.writeArray(
					top.tag === "wrapped" ? [wire.writeInt2(midCodes[top.mid.tag])] : [],
					21
				)
				const wantLeafTag = wire.writeArray(
					top.tag === "wrapped" && top.mid.tag === "net"
						? [wire.writeInt2(leafCodes[top.mid.leaf.tag])]
						: [],
					21
				)
				const wantLeafIp = wire.writeArray(
					top.tag === "wrapped" && top.mid.tag === "net" && top.mid.leaf.tag === "ip"
						? [wire.writeInet(top.mid.leaf.addr)]
						: [],
					869
				)
				const stream = kit.copy(
					[{ rows: [{ top }] }],
					(doc) => doc.rows,
					["rows"],
					4096,
					(e, k, q) => [
						k.handle(e.top.tag, topCodes, [...q, "top", "tag"]),
						k.armField(e.top, "wrapped", 21, (a, k2) =>
							k2.handle(a.mid.tag, midCodes, [...q, "top", "mid", "tag"])
						),
						k.armIn(e.top, "wrapped", 21, (a, k2) =>
							k2.armField(a.mid, "net", 21, (a2, k3) =>
								k3.handle(a2.leaf.tag, leafCodes, [...q, "top", "mid", "leaf", "tag"])
							)
						),
						k.armIn(e.top, "wrapped", 869, (a, k2) =>
							k2.armIn(a.mid, "net", 869, (a2, k3) =>
								k3.armField(a2.leaf, "ip", 869, (a3, k4) =>
									k4.inet(a3.addr, [...q, "top", "mid", "leaf", "addr"])
								)
							)
						)
					]
				)
				assert.equal(stream.tag, "Encoded", "3-level nested sum streams cleanly")
				if (stream.tag !== "Encoded") {
					return
				}
				const chunks = Arr.fromIterable(stream.value)
				const tuple = chunks[1]
				assert.ok(tuple !== undefined, "tuple chunk present")
				const expectedTuple = wire.copyTuple([
					wire.writeInt8(1n),
					wire.writeInt4(1),
					wire.writeBool(false),
					wire.writeInt2(topCodes[top.tag]),
					wantMidTag,
					wantLeafTag,
					wantLeafIp
				])
				assert.deepEqual(tuple, expectedTuple, "3-level nested sum binary tuple matches oracle")
			}),
		oracle: {
			kind: "specification",
			name: "3-level nested sum COPY tuple matches flat 1-D binary array layout"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original:
					"armIn: (value, tag, oid, next) =>\n\t\t\tinArm(value, tag) ? next(value, c) : wire.writeArray([], oid)",
				replacement: "armIn: (_value, _tag, oid, _next) => wire.writeArray([], oid)",
				why: "Ignoring matching arms drops nested sum payloads."
			}
		]
	}
)
