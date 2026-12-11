import { textColumn } from "#compiler/core/decoder.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { bareEnv, carrierSql, defineField } from "#compiler/scalar/registry.ts"
import type { Uuid } from "#compiler/scalar/values/uuid.ts"

/**
 * The uuid descriptor: PostgreSQL uuid, a JavaScript string in its canonical lowercase hyphenated spelling
 * (scalar/values/uuid.ts), whose host type, domain and language are Uuid. Its column is a text column over Uuid: every
 * cell is uuid_out's canonical text, so the text is the value, read without a check (decode is conversion only). It is
 * a domain's base, never a stored value's type alone: an id is some system's, so no column and no variant arm's field
 * is a bare uuid (scalar/minted.ts unnamedIdRefusal), and a domain over uuid says whose id it holds.
 */
export const uuidDescriptor = defineField(
	{},
	carrierSql.uuid,
	{ kind: "uuid" },
	{ column: textColumn<Uuid>() },
	SourceLoc("uuid", []),
	bareEnv
)
