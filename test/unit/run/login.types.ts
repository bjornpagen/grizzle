/**
 * A program runs only on its own login's sessions, held by the type checker (packages/run/src/session.ts QueryDb,
 * program.ts's login on every program and role): two logins' layers stand side by side in one context with no
 * re-tagging, a program of one login does not run on another's layer, and a principal of one login's role does not run
 * another login's program, though the two roles share a name; a program several logins serve runs under its caller's. The bug: one untyped QueryDb, so an app of eight logins
 * re-tagged each login's session by hand, and a program run on the wrong login's session failed only at its prologue's
 * SET ROLE (metis G1).
 */

import * as R from "@bjornpagen/grizzle-run"
import { Effect, Layer } from "effect"

declare const shop: R.Login<"l_shop", unknown>
declare const blog: R.Login<"l_blog", unknown>
declare const shopAuthor: R.Role<"l_shop", "author", { readonly sub: string }>
declare const blogAuthor: R.Role<"l_blog", "author", { readonly sub: string }>
declare const shopTitles: R.Read<
	{ readonly standard: string },
	ReadonlyArray<string>,
	"l_shop",
	"author"
>

const socket: R.Reach = { tag: "Socket", directory: "/run/postgresql", port: 5432, database: "app" }

const layerOf = <L extends string>(login: R.Login<L, unknown>) =>
	R.NodeDb.layer({
		login,
		reach: socket,
		credential: { tag: "Peer" },
		host: { tag: "LongLived" },
		deploymentId: "d"
	})

/** The control: a shop program as a shop principal, on two logins' layers merged. */
export const both = R.read(
	shopTitles,
	{ standard: "S.1" },
	R.principal(shopAuthor, { sub: "u" })
).pipe(R.Deadline.within("1 second"), Effect.provide(Layer.mergeAll(layerOf(shop), layerOf(blog))))

/** The control of a call's requirement: a shop program needs the shop login's QueryDb, and only it. */
export const needsShop: Effect.Effect<
	ReadonlyArray<string>,
	R.ReadError,
	R.QueryDb<"l_shop"> | R.Deadline
> = R.read(shopTitles, { standard: "S.1" }, R.principal(shopAuthor, { sub: "u" }))

declare const sharedTitles: R.Read<
	{ readonly standard: string },
	ReadonlyArray<string>,
	"l_blog" | "l_shop",
	"author"
>

/** A program both logins serve runs under its caller's login: a blog principal on the blog layer alone. */
export const sharedByBlog = R.read(
	sharedTitles,
	{ standard: "S.1" },
	R.principal(blogAuthor, { sub: "u" })
).pipe(R.Deadline.within("1 second"), Effect.provide(layerOf(blog)))

export const refused = Object.freeze({
	otherLoginsLayer: R.read(
		shopTitles,
		{ standard: "S.1" },
		R.principal(shopAuthor, { sub: "u" })
	).pipe(
		R.Deadline.within("1 second"),
		Effect.provide(layerOf(blog)),
		// @ts-expect-error bug B38 (control needsShop): a program run on another login's sessions, refused only at its prologue's SET ROLE
		(e): Effect.Effect<ReadonlyArray<string>, R.ReadError> => e
	),
	otherLoginsRole: R.read(
		shopTitles,
		{ standard: "S.1" },
		// @ts-expect-error bug B38 (control both): another login's role of the same name runs the program, its database role not the program's
		R.principal(blogAuthor, { sub: "u" })
	)
})
