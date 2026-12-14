/**
 * Negative controls of who may call a generated module's program, type-checked by scripts/boundary.ts against the
 * golden module as a customer's code meets it: each `@ts-expect-error` line is a call the runtime's types must refuse,
 * so a change that lets it type-check fails the boundary (tsc reports the directive unused).
 *
 * - a principal of a role the program does not name (CUTOVER-3 case a: a program served on another login's role);
 * - a principal of another login of the same name space, and of another installation's login (cases a' and d);
 * - a call of one login's principal provided only another login's session;
 * - a program's value widened to admit a role it does not name.
 */
import type { Effect } from "effect"
import * as R from "@bjornpagen/grizzle/run"
import { nested, type TagItemInput, type TagItemRow, tagItem, web } from "./boundary.schema.g.ts"

/** The golden login's two roles, as a customer's server makes its principals. */
export const author: R.Principal<"web", "author"> = R.principal(web.roles.author, { org: "o", sub: "u" })
export const reader: R.Principal<"web", "reader"> = R.principal(web.roles.reader, { sub: "u" })

/** A role of another login, and one of another installation's login, each named like the golden's. */
export declare const flowAuthor: R.Role<"flow", "author", { readonly sub: string }>
export declare const metisAuthor: R.Role<"metis/web", "author", { readonly sub: string }>

/** A role's call of a program serving it type-checks, needing its own login's session. */
export const served: Effect.Effect<ReadonlyArray<unknown>, R.ReadError, R.QueryDb<"web"> | R.Deadline> = R.read(
	nested,
	{ org: "o" },
	reader
)

/** A write's role is its writer: a reader's principal is refused. */
// @ts-expect-error a principal of a role the program does not name
export const unserved = R.write(tagItem, { item: "i_a", tags: [] }, reader)

/** A principal of another login with a role of the same name is refused. */
// @ts-expect-error a principal of a login that does not serve the program
export const otherLogin = R.read(nested, { org: "o" }, R.principal(flowAuthor, { sub: "u" }))

/** A principal of another installation's login is refused. */
// @ts-expect-error a principal of another installation
export const otherInstallation = R.read(nested, { org: "o" }, R.principal(metisAuthor, { sub: "u" }))

/** A call of login web's principal needs web's session: another login's does not provide it. */
// @ts-expect-error QueryDb<"web"> is not QueryDb<"flow">
export const otherSession: Effect.Effect<ReadonlyArray<unknown>, R.ReadError, R.QueryDb<"flow"> | R.Deadline> = served

/** A program's value never widens to admit another role. */
// @ts-expect-error the program's roles are invariant
export const widened: R.Write<TagItemInput, TagItemRow, "Tag.key", "author" | "reader", "web"> = tagItem
