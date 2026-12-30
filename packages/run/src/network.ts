/**
 * PostgreSQL 19 `inet` and `cidr` presentation parsing and `network_recv` / `network_send` binary framing
 * (PostgreSQL `src/backend/utils/adt/network.c` and `inet_net_pton.c`):
 * `[family: uint8 (2 = IPv4 | 3 = IPv6), bits: uint8 (0..32 | 0..128), is_cidr: uint8 (0 | 1), nb: uint8 (4 | 16), addr: nb bytes big-endian]`.
 */
import { Number as Num, Option, String as Str } from "effect"

/** PostgreSQL `PGSQL_AF_INET` address family tag (`AF_INET + 0`). */
const afInet = 2 as const

/** PostgreSQL `PGSQL_AF_INET6` address family tag (`AF_INET + 1`). */
const afInet6 = 3 as const

/** PostgreSQL wire address family for `inet` and `cidr`. */
type NetworkFamily = typeof afInet | typeof afInet6

/** A validated PostgreSQL `inet` or `cidr` value ready for `network_recv` binary encoding. */
export interface NetworkAddress {
	readonly text: string
	readonly family: NetworkFamily
	readonly bits: number
	readonly isCidr: boolean
	readonly addr: Uint8Array
}

/** The outcome of parsing a presentation `inet` or `cidr` string. */
type NetworkRead =
	| { readonly tag: "Read"; readonly value: NetworkAddress }
	| { readonly tag: "Refused"; readonly fault: string }

const isDigitCode = Num.between({ minimum: 0x30, maximum: 0x39 })
const isLowerHexCode = Num.between({ minimum: 0x61, maximum: 0x66 })
const isUpperHexCode = Num.between({ minimum: 0x41, maximum: 0x46 })

/** An unsigned decimal integer in `0..max` with no leading zeros other than `"0"`. */
const parseDecimal = (text: string, max: number): Option.Option<number> => {
	if (text.length === 0 || text.length > 3) {
		return Option.none()
	}
	if (text.length > 1 && Str.startsWith("0")(text)) {
		return Option.none()
	}
	let value = 0
	for (let i = 0; i < text.length; i++) {
		const codeOpt = Str.charCodeAt(i)(text)
		if (Option.isNone(codeOpt) || !isDigitCode(codeOpt.value)) {
			return Option.none()
		}
		value = value * 10 + (codeOpt.value - 0x30)
	}
	return value <= max ? Option.some(value) : Option.none()
}

/** A dotted-quad IPv4 address (`a.b.c.d`) as four network-order bytes. */
const parseIpv4 = (text: string): Option.Option<Uint8Array> => {
	const parts = Str.split(text, ".")
	if (parts.length !== 4) {
		return Option.none()
	}
	const out = new Uint8Array(4)
	for (let i = 0; i < 4; i++) {
		const part = parts[i]
		if (part === undefined) {
			return Option.none()
		}
		const octet = parseDecimal(part, 255)
		if (Option.isNone(octet)) {
			return Option.none()
		}
		out[i] = octet.value
	}
	return Option.some(out)
}

/** One IPv6 16-bit hex group of 1..4 ASCII hex digits. */
const parseHexGroup = (text: string): Option.Option<number> => {
	if (text.length === 0 || text.length > 4) {
		return Option.none()
	}
	let value = 0
	for (let i = 0; i < text.length; i++) {
		const codeOpt = Str.charCodeAt(i)(text)
		if (Option.isNone(codeOpt)) {
			return Option.none()
		}
		const code = codeOpt.value
		let nibble: number
		if (isDigitCode(code)) {
			nibble = code - 0x30
		} else if (isLowerHexCode(code)) {
			nibble = code - 0x61 + 10
		} else if (isUpperHexCode(code)) {
			nibble = code - 0x41 + 10
		} else {
			return Option.none()
		}
		value = (value << 4) | nibble
	}
	return Option.some(value)
}

/** Parses colon-separated IPv6 segments into 16-bit groups, optionally allowing a trailing dotted-quad IPv4. */
const parseIpv6Half = (
	text: string,
	allowTrailingIpv4: boolean
): Option.Option<ReadonlyArray<number>> => {
	if (text.length === 0) {
		return Option.some([])
	}
	const parts = Str.split(text, ":")
	const groups: Array<number> = []
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i]
		if (part === undefined) {
			return Option.none()
		}
		if (allowTrailingIpv4 && i === parts.length - 1 && Str.includes(".")(part)) {
			const v4 = parseIpv4(part)
			if (Option.isNone(v4)) {
				return Option.none()
			}
			groups.push(((v4.value[0] ?? 0) << 8) | (v4.value[1] ?? 0))
			groups.push(((v4.value[2] ?? 0) << 8) | (v4.value[3] ?? 0))
		} else {
			const g = parseHexGroup(part)
			if (Option.isNone(g)) {
				return Option.none()
			}
			groups.push(g.value)
		}
	}
	return Option.some(groups)
}

/** An IPv6 address (full, `::`-compressed, or IPv4-embedded) as 16 network-order bytes. */
const parseIpv6 = (text: string): Option.Option<Uint8Array> => {
	const halves = Str.split(text, "::")
	if (halves.length > 2) {
		return Option.none()
	}
	let groups: ReadonlyArray<number>
	if (halves.length === 1) {
		const only = halves[0]
		if (only.length === 0) {
			return Option.none()
		}
		const parsed = parseIpv6Half(only, true)
		if (Option.isNone(parsed) || parsed.value.length !== 8) {
			return Option.none()
		}
		groups = parsed.value
	} else {
		const leftText = halves[0]
		const rightText = halves[1]
		if (rightText === undefined) {
			return Option.none()
		}
		const left = parseIpv6Half(leftText, false)
		const right = parseIpv6Half(rightText, true)
		if (Option.isNone(left) || Option.isNone(right)) {
			return Option.none()
		}
		const zeroGroups = 8 - left.value.length - right.value.length
		if (zeroGroups <= 0) {
			return Option.none()
		}
		const expanded: Array<number> = [...left.value]
		for (let i = 0; i < zeroGroups; i++) {
			expanded.push(0)
		}
		for (const g of right.value) {
			expanded.push(g)
		}
		groups = expanded
	}
	const out = new Uint8Array(16)
	for (let i = 0; i < 8; i++) {
		const g = groups[i] ?? 0
		out[i * 2] = (g >>> 8) & 0xff
		out[i * 2 + 1] = g & 0xff
	}
	return Option.some(out)
}

/** Whether every host bit past `bits` in `addr` is zero (PostgreSQL `network.c` `addressOK`). */
const hasZeroHostBits = (addr: Uint8Array, bits: number): boolean => {
	const maxBits = addr.byteLength * 8
	if (bits === maxBits) {
		return true
	}
	const firstByte = Math.floor(bits / 8)
	const mask = 0xff >>> (bits % 8)
	if (((addr[firstByte] ?? 0) & mask) !== 0) {
		return false
	}
	for (let i = firstByte + 1; i < addr.byteLength; i++) {
		if ((addr[i] ?? 0) !== 0) {
			return false
		}
	}
	return true
}

/** Parses `text` as a PostgreSQL `inet` (`isCidr = false`) or `cidr` (`isCidr = true`). */
const parseNetwork = (text: string, isCidr: boolean): NetworkRead => {
	const expected = isCidr ? "a cidr network" : "an inet address"
	if (text.length === 0 || Str.includes("\u0000")(text)) {
		return { tag: "Refused", fault: expected }
	}
	const slashParts = Str.split(text, "/")
	if (slashParts.length > 2) {
		return { tag: "Refused", fault: expected }
	}
	const addrText = slashParts[0]
	if (addrText.length === 0) {
		return { tag: "Refused", fault: expected }
	}
	const isV6 = Str.includes(":")(addrText)
	const family: NetworkFamily = isV6 ? afInet6 : afInet
	const maxBits = isV6 ? 128 : 32
	const parsedAddr = isV6 ? parseIpv6(addrText) : parseIpv4(addrText)
	if (Option.isNone(parsedAddr)) {
		return { tag: "Refused", fault: expected }
	}
	let bits = maxBits
	if (slashParts.length === 2) {
		const pfxText = slashParts[1]
		if (pfxText === undefined) {
			return { tag: "Refused", fault: expected }
		}
		const parsedBits = parseDecimal(pfxText, maxBits)
		if (Option.isNone(parsedBits)) {
			return { tag: "Refused", fault: expected }
		}
		bits = parsedBits.value
	}
	if (isCidr && !hasZeroHostBits(parsedAddr.value, bits)) {
		return { tag: "Refused", fault: "a cidr network with no host bits set" }
	}
	return {
		tag: "Read",
		value: {
			text,
			family,
			bits,
			isCidr,
			addr: parsedAddr.value
		}
	}
}

/** Parses `text` as a PostgreSQL `inet` address (IPv4 or IPv6, with optional `/prefix`). */
export const parseInet = (text: string): NetworkRead => parseNetwork(text, false)

/** Parses `text` as a PostgreSQL `cidr` network (IPv4 or IPv6, with optional `/prefix` and zero host bits). */
export const parseCidr = (text: string): NetworkRead => parseNetwork(text, true)

/** Encodes a parsed `NetworkAddress` into PostgreSQL's `network_recv` / `network_send` binary bytes. */
export const encodeNetwork = (value: NetworkAddress): Uint8Array => {
	const out = new Uint8Array(4 + value.addr.byteLength)
	out[0] = value.family
	out[1] = value.bits
	out[2] = value.isCidr ? 1 : 0
	out[3] = value.addr.byteLength
	out.set(value.addr, 4)
	return out
}
