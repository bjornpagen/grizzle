/**
 * A built document as the engine prints it (generated.ts McpDocument): bytes' padded base64 beside their SHA-256, for
 * the edge's hand-written modules.
 */

import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import type { McpDocument } from "#edge/generated.ts"

/** Bytes as the engine prints a document of them. */
export const documentOfBytes = (bytes: Uint8Array): McpDocument => ({
	base64: bytes.toBase64(),
	sha256: sha256(bytes).toHex()
})

/** A text's UTF-8 bytes as a document. */
export const documentOf = (text: string): McpDocument =>
	documentOfBytes(new TextEncoder().encode(text))
