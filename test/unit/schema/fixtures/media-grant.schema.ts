/**
 * metis's media grant flow (packages/media-grant-flow/src/flow.ts, den's `MediaGrant`), ported to the typed flow API:
 * the Window root den enters on its schedule, once per member (`alphatest`), derives its input from the schedule's key,
 * and starts Hand, which puts AlphaTest's grants of the current and the next window. The handler stays app code.
 *
 * v1's cron was a string computed from the epoch's weekday; the description states its fields: minute 0, hour 0 UTC, on
 * the epoch's weekday (Thursday, 4). v1's window `at` was an epoch-millisecond int8; a scheduled root's key is den's
 * (at: timestamp, member: text), so the input's `at` is the timestamp.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Grants = g.relation("MediaGrantNote", { window: g.int8 }, (n) => [n.window])

export const Media = g.schema("Media", [Grants], [])

/** A scheduled window's input: its key itself. */
export const windowOf = g
	.query("windowOf", Media)
	.params({ at: g.timestamp, member: g.str.any })
	.rule((r, p) => r.project({ at: p.at, member: p.member }))

export const MediaGrantWriter = g.principal(
	"mediaGrantWriter",
	Media,
	[],
	[windowOf],
	[],
	[],
	[],
	[],
	[],
	[]
)

/** A grant's put, as AlphaTest answered it. */
const grantPut = den.tagged({
	Written: { expiresAt: g.str.any, serving: g.str.any },
	Held: { expiresAt: g.str.any, serving: g.str.any },
	Conflict: { expiresAt: g.str.any }
})

const window = den.payload({ at: den.flat(g.timestamp), member: den.flat(g.str.any) })

/** Hand: the grants of the window `at` falls in and the next one, put to AlphaTest. */
export const Hand = den.task("Hand", {
	input: window,
	output: den.payload({ current: grantPut, next: grantPut }),
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing
})

/** Each grant window, on its schedule. */
export const Window = den.root("Window", {
	entry: den.scheduled(
		{
			minute: den.at(0),
			hour: den.at(0),
			dayOfMonth: den.every,
			month: den.every,
			dayOfWeek: den.at(4)
		},
		["alphatest"],
		windowOf
	),
	input: window,
	start: (input) => [Hand.of({ at: input.at, member: input.member })],
	finish: {
		reads: [],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.once,
		commit: den.commitsNothing
	},
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const MediaGrant = den.flow("MediaGrant", Media, {
	writer: MediaGrantWriter,
	tasks: [Hand],
	groups: [],
	roots: [Window],
	edges: [],
	resources: [],
	pauseHandles: []
})
