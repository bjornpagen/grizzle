/**
 * The client entry imported whole, as a browser application does, and each value constructor an input holds called
 * once: Node loads and evaluates every module it re-exports and every module a constructor reaches.
 */
import * as gClient from "@bjornpagen/grizzle/client"

export const made = Object.freeze([
	gClient.Sha256.ofText("grizzle"),
	gClient.Sha256.ofBytes(Uint8Array.of(1, 2, 3)),
	gClient.Uuid.parse("01234567-89ab-cdef-0123-456789abcdef"),
	gClient.Inet.parse("10.0.0.1"),
	gClient.Cidr.parse("10.0.0.0/8")
])
