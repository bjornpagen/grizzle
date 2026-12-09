import type { ContextFactSource } from "#compiler/ir/desc.ts"

/**
 * How a role's Db takes a token, read once off the contexts the role declares, the one reading every door and the
 * OpenAPI document share: `token` for a role that declares a context of a token's claims, whose every Db opens with a
 * token its layer verifies, the HTTP door's and Db.open's alike; `tokenless` for a role that declares none, whose Db
 * opens with no token, since no fact of it is read from one. An attested context's facts are its server's, which no
 * token carries, so they decide nothing here.
 */
export type TokenReading = { readonly kind: "token" } | { readonly kind: "tokenless" }

const tokenRead: TokenReading = Object.freeze({ kind: "token" })
const tokenless: TokenReading = Object.freeze({ kind: "tokenless" })

/** How a role whose declared contexts are `contexts` takes a token (TokenReading). */
export const tokenReadingOf = (
	contexts: ReadonlyArray<{ readonly source: ContextFactSource }>
): TokenReading =>
	contexts.some((context) => context.source.kind === "token") ? tokenRead : tokenless
