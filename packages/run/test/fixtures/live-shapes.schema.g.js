/**
 * Six live reads of metis's den watch shapes (live-shapes.install.sql), as a generated module would serve them over the
 * web fixture's login: holds, one relation; pending, Step ▷ Result; running, Finish ▷ Result projected to its scope;
 * requested, Root ⋈ Scope ▷ Admitted ▷ Skipped; exclusives, Exclusive ▷ Released; pausedAll, Paused ▷ Resumed. Each
 * names every relation its read depends on (LiveDependency): Keyed where the changed row's columns are a key of the
 * read, Whole where they are not (running's Result, keyed by a step its answer projects away).
 */
import { kit, wire } from "@bjornpagen/grizzle-run"

const encoded = (value) => ({ tag: "Encoded", value })
const statement = (name, text, params, columns) =>
	Object.freeze({
		name,
		text,
		advice: "",
		params,
		columns: columns.map((c) => ({ name: c, type: "text" }))
	})

const textKey = (texts) => wire.recordLiteral(texts)

const watchOf = (
	name,
	key,
	columns,
	select,
	order,
	dependencies,
	keyOf = textKey,
	keyColumn = (k) => `w.${k}`
) => {
	const keyType = `den.k${key.length}`
	const keyRow = `ROW(${key.map(keyColumn).join(", ")})::${keyType}`
	return Object.freeze({
		tag: "Watch",
		name,
		roles: Object.freeze(["author"]),
		snapshot: Object.freeze({
			statement: statement(`s_live_${name}`, `${select} ORDER BY ${order}`, [], columns),
			encode: () => encoded([])
		}),
		decode: (cells) =>
			Object.freeze(Object.fromEntries(columns.map((c, i) => [c, wire.text(cells[i] ?? "")]))),
		keyOf: (row) => keyOf(key.map((k) => row[k])),
		live: Object.freeze({
			dependencies: Object.freeze(dependencies),
			keyOf,
			refresh: Object.freeze({
				statement: statement(
					`s_live_${name}_refresh`,
					`SELECT * FROM (${select}) AS w WHERE ${keyRow} = ANY ($1::${keyType}[]) ORDER BY ${order}`,
					[`${keyType}[]`],
					columns
				),
				encode: (call) => encoded([wire.arrayLiteral(call.keys)])
			})
		})
	})
}

const keyed = (relation, columns) =>
	Object.freeze({ tag: "Keyed", relation, columns: Object.freeze(columns) })
const whole = (relation) => Object.freeze({ tag: "Whole", relation })

export const holds = watchOf(
	"holds",
	["resource", "seat"],
	["resource", "seat"],
	`SELECT l.resource, l.seat FROM den."Live" AS l`,
	"resource, seat",
	[keyed("den.Live", ["resource", "seat"])]
)

export const pending = watchOf(
	"pending",
	["root", "step"],
	["root", "step", "kind"],
	`SELECT s.root, s.step, s.kind FROM den."Step" AS s WHERE NOT EXISTS (SELECT FROM den."Result" AS r WHERE r.root = s.root AND r.step = s.step)`,
	"root, step",
	[keyed("den.Step", ["root", "step"]), keyed("den.Result", ["root", "step"])]
)

export const running = watchOf(
	"running",
	["scope"],
	["scope"],
	`SELECT DISTINCT f.scope FROM den."Finish" AS f WHERE NOT EXISTS (SELECT FROM den."Result" AS r WHERE r.root = f.root AND r.step = f.step)`,
	"scope",
	[keyed("den.Finish", ["scope"]), whole("den.Result")]
)

export const requested = watchOf(
	"requested",
	["scope"],
	["scope"],
	`SELECT c.scope FROM den."Root" AS o JOIN den."Scope" AS c ON c.root = o.root AND c.scope = o.root WHERE NOT EXISTS (SELECT FROM den."Admitted" AS a WHERE a.root = c.root AND a.scope = c.scope) AND NOT EXISTS (SELECT FROM den."Skipped" AS k WHERE k.root = c.root AND k.scope = c.scope)`,
	"scope",
	[
		keyed("den.Root", ["root"]),
		keyed("den.Scope", ["scope"]),
		keyed("den.Admitted", ["scope"]),
		keyed("den.Skipped", ["scope"])
	]
)

export const exclusives = watchOf(
	"exclusives",
	["kind", "key", "turn"],
	["kind", "key", "turn", "scope"],
	`SELECT e.kind, e.key, e.turn, e.scope FROM den."Exclusive" AS e WHERE NOT EXISTS (SELECT FROM den."Released" AS r WHERE r.kind = e.kind AND r.key = e.key AND r.turn = e.turn)`,
	"kind, key, turn",
	[keyed("den.Exclusive", ["kind", "key", "turn"]), keyed("den.Released", ["kind", "key", "turn"])]
)

export const pausedAll = watchOf(
	"pausedAll",
	["target", "turn"],
	["target", "turn"],
	`SELECT p.target, p.turn FROM den."Paused" AS p WHERE NOT EXISTS (SELECT FROM den."Resumed" AS r WHERE r.target = p.target AND r.turn = p.turn)`,
	"target, turn",
	[keyed("den.Paused", ["target", "turn"]), keyed("den.Resumed", ["target", "turn"])]
)

/**
 * Attempts keyed by an item and a timestamptz: a change's key texts (timestamptz_out under UTC, "2026-12-13 10:00:00+00")
 * read by the timestamp reader and key part, as a generated keyOf composes them; the read selects the instant at UTC,
 * its text the key part's, so a read row and a change key alike.
 */
export const attempts = watchOf(
	"attempts",
	["item", "at"],
	["item", "at", "note"],
	`SELECT a.item, to_char(a.at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') AS at, a.note FROM den."Attempt" AS a`,
	"item, at",
	[keyed("den.Attempt", ["item", "at"])],
	(texts) =>
		wire.recordLiteral([
			wire.text(texts[0] ?? ""),
			kit.keyPart.timestamp(wire.timestamp(texts[1] ?? ""))
		]),
	(k) => `w.${k}`
)

/** A watch of a relation the publication does not hold: its subscription is refused. */
export const unpublished = watchOf(
	"unpublished",
	["k"],
	["k"],
	`SELECT u.k FROM den."Unpublished" AS u`,
	"k",
	[keyed("den.Unpublished", ["k"])]
)
