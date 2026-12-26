/**
 * A program runs only on its own login's sessions, held by the type checker (packages/run/src/session.ts QueryDb,
 * program.ts's logins on every program and login on every role): two logins' layers stand side by side in one layer with
 * no re-tagging, a call requires the session of its caller's login, a principal of one login's role does not run a
 * program its login does not serve, though the two roles share a name, and a program several logins serve runs under its
 * caller's. The bug: one untyped QueryDb, so an app of eight logins re-tagged each login's session by hand, and a
 * program run on the wrong login's session failed only at its prologue's SET ROLE (metis G1).
 */

import * as R from "@bjornpagen/grizzle-run"
import { type Effect, Layer } from "effect"

declare const shop: R.Login<"l_shop", unknown>
declare const blog: R.Login<"l_blog", unknown>
declare const shopAuthor: R.Role<"l_shop", "author", { readonly sub: string }, false>
declare const blogAuthor: R.Role<"l_blog", "author", { readonly sub: string }, false>
declare const shopTitles: R.Read<
	{ readonly standard: string },
	ReadonlyArray<string>,
	"l_shop",
	"author"
>
declare const sharedTitles: R.Read<
	{ readonly standard: string },
	ReadonlyArray<string>,
	"l_blog" | "l_shop",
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

/** Two logins' sessions in one layer, each under its own login's key. */
export const both: Layer.Layer<
	R.QueryDb<"l_shop"> | R.CopyDb<"l_shop"> | R.QueryDb<"l_blog"> | R.CopyDb<"l_blog">
> = Layer.mergeAll(layerOf(shop), layerOf(blog))

/** The control: a shop program as a shop principal needs the shop login's session. */
export const needsShop: Effect.Effect<
	ReadonlyArray<string>,
	R.ReadError,
	R.QueryDb<"l_shop"> | R.Deadline
> = R.read(shopTitles, { standard: "S.1" }, R.principal(shopAuthor, { sub: "u" }))

/** A program both logins serve runs under its caller's login: a blog principal needs the blog login's session. */
export const sharedByBlog: Effect.Effect<
	ReadonlyArray<string>,
	R.ReadError,
	R.QueryDb<"l_blog"> | R.Deadline
> = R.read(sharedTitles, { standard: "S.1" }, R.principal(blogAuthor, { sub: "u" }))

/** The control of a login's layer: the shop layer answers the shop login's session a shop program needs. */
export const shopLayer: Layer.Layer<R.QueryDb<"l_shop">> = layerOf(shop)

// @ts-expect-error bug B38 (control shopLayer): another login's layer stands for this login's sessions, a program then refused only at its prologue's SET ROLE
export const blogAsShop: Layer.Layer<R.QueryDb<"l_shop">> = layerOf(blog)

export const otherLoginsRole = R.read(
	shopTitles,
	{ standard: "S.1" },
	// @ts-expect-error bug B38 (control sharedByBlog): another login's role of the same name runs the program, its database role not the program's
	R.principal(blogAuthor, { sub: "u" })
)
