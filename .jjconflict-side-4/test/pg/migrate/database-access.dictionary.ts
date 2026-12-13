import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * What stands of a database's access after an installation's migrate (sql/catalog.ts signInBlock): as migrate left it,
 * PUBLIC granted TEMPORARY again by hand, or a login's CONNECT or TEMPORARY revoked by hand.
 */
export const accesses = dictionary([
	"as migrate left it",
	"PUBLIC granted TEMPORARY again",
	"the login's CONNECT revoked",
	"the login's TEMPORARY revoked"
] as const)
