/**
 * PG19 1-RTT stamp-first `If-None-Match` -> `304` validator & `If-Match` -> `428` schema
 * (test/pg/edge/cache-validator.test.ts):
 * - `Stamp`: 1-row-per-space stamp table (`spaceId -> stamp`)
 * - `Item`: heavy items table (`spaceId, itemId -> title`)
 * - `spaceScreen`: depth-0 `g.snapshot` whose `validator` body reads the 1-row PK `Stamp` and projects
 *   `{ stamp, matched: stamp == p.ifNoneMatchStamp }`, and whose `items` body carries an uncorrelated antijoin
 *   `NOT EXISTS Stamp(spaceId = p.spaceId, stamp = p.ifNoneMatchStamp)` so PostgreSQL short-circuits with
 *   `One-Time Filter: false` and 0 scans of `Item` on a 304 hit — all in 1 PostgreSQL wire round trip!
 * - `bumpStamp`: `PUT /api/spaces/:spaceId/stamp` with `.ifMatch((p) => p.expectedStamp)` requiring `If-Match`.
 * - `immutableVersion`: `GET /api/spaces/:spaceId/versions/:version` with `.cache(g.cacheImmutable)`.
 */

import * as g from "@bjornpagen/grizzle/schema"

const SpaceId = g.refinement("SpaceId", g.str.bytes(64))
const ItemId = g.refinement("ItemId", g.str.bytes(64))
const StampText = g.refinement("StampText", g.str.bytes(64))

const SpaceLock = g.lockGroup("SpaceLock", { spaceId: SpaceId }, g.anyFirstInsert, g.keyed, g.kept)

const Stamp = g.mutable(SpaceLock, "Stamp", { spaceId: SpaceId, stamp: StampText }, (s) => [
	s.spaceId
])

const Item = g.mutable(
	SpaceLock,
	"Item",
	{ spaceId: SpaceId, itemId: ItemId, title: g.str.bytes(200) },
	(i) => [i.spaceId, i.itemId]
)

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

export const CacheVal = g.schema("CacheVal", [Stamp, Item], [SpaceLock, Session])

export const spaceScreen = g
	.snapshot("spaceScreen", CacheVal)
	.params({ spaceId: SpaceId, ifNoneMatchStamp: StampText })
	.bodies((q, p) => ({
		validator: q.rule((r) => {
			const { s } = r.vars({ s: Stamp })
			return r.atom(Stamp, { spaceId: p.spaceId, stamp: s.stamp }).project({
				stamp: s.stamp,
				matched: g.cond(g.eq(s.stamp, p.ifNoneMatchStamp), g.bool.of(true), g.bool.of(false))
			})
		}),
		items: q.rule((r) => {
			const { i } = r.vars({ i: Item })
			return r
				.atom(Item, { spaceId: p.spaceId, itemId: i.itemId, title: i.title })
				.select(r.antijoin(Stamp, { spaceId: p.spaceId, stamp: p.ifNoneMatchStamp }))
				.project({ itemId: i.itemId, title: i.title })
		})
	}))

export const readVersion = g
	.query("readVersion", CacheVal)
	.params({ spaceId: SpaceId, itemId: ItemId })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { spaceId: p.spaceId, itemId: p.itemId, title: i.title })
			.project({ itemId: p.itemId, title: i.title })
	})

const bumpStampTransition = g
	.transition(CacheVal)
	.params({ spaceId: SpaceId, expectedStamp: StampText, nextStamp: StampText })
	.changes((u, p) => [
		u.put(Stamp, (r) =>
			r
				.atom(Stamp, { spaceId: p.spaceId, stamp: p.expectedStamp })
				.project({ spaceId: p.spaceId, stamp: p.nextStamp })
		)
	])

export const bumpStamp = g.updateProgram(
	"bumpStamp",
	CacheVal,
	g.call,
	bumpStampTransition,
	[],
	[],
	() => []
)

export const viewer = g.principal(
	"viewer",
	CacheVal,
	[Session],
	[spaceScreen, readVersion],
	[bumpStamp],
	[],
	[],
	[g.policy(Stamp, g.allTuples), g.policy(Item, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", CacheVal, [viewer], 4, 2_000)

export const api = g.http("api", CacheVal, app, viewer, [
	g
		.route(g.GET, spaceScreen, (p) => ["api", "spaces", p.spaceId])
		.validator((p) => p.ifNoneMatchStamp, g.bodyValidator("validator", "stamp", "matched")),
	g
		.route(g.GET, readVersion, (p) => ["api", "spaces", p.spaceId, "items", p.itemId])
		.cache(g.cacheImmutable),
	g
		.route(g.PUT, bumpStamp, (p) => ["api", "spaces", p.spaceId, "stamp"])
		.ifMatch((p) => p.expectedStamp)
])
