/**
 * Keys of a kind, each with its changes (test/pg/cli/paged-nest.test.ts), the shape of QTI-service's `keysOfKind` and of
 * its writes' nested replies: `keysOfKind` reads every key of a kind in identifier order, a keyset page at a time, each
 * key with its latest change (the change no change names as its prior), a nested child keyed by the page's own rows;
 * `record` writes a key's change and reads the key back with its changes and its latest change nested, each child keyed
 * by the read-back's rows, inside the write's function.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Key = g.relation("Key", { kind: g.int4, identifier: g.str.bytes(64) }, (k) => [
	k.kind,
	k.identifier
])

const Change = g.relation(
	"Change",
	{ kind: g.int4, identifier: g.str.bytes(64), seq: g.int8, prior: g.int8, version: g.int8 },
	(c) => [c.kind, c.identifier, c.seq]
)

export const Keys = g.schema("Keys", [Key, Change], [])

/**
 * Every key of a kind in identifier order, paged by key, each with its latest change (seq, version): the change no
 * change of its key names as its prior.
 */
export const keysOfKind = g
	.query("keysOfKind", Keys)
	.params({ kind: g.int4 })
	.rule((r, p) => {
		const { k } = r.vars({ k: Key })
		return r
			.atom(Key, { kind: p.kind, identifier: k.identifier })
			.project({ identifier: k.identifier, kind: p.kind })
	})
	.nest(
		{
			latest: (child, key) =>
				child.rule((r) => {
					const { c } = r.vars({ c: Change })
					return r
						.atom(Change, {
							kind: key.kind,
							identifier: key.identifier,
							seq: c.seq,
							prior: c.prior,
							version: c.version
						})
						.select(
							r.antijoin(Change, { kind: key.kind, identifier: key.identifier, prior: c.seq })
						)
						.project({ seq: c.seq, version: c.version })
				})
		},
		g.many
	)
	.page((h) => [g.asc(h.identifier)], g.keyset)

/** A key's changes written, then the key read back with every change of it in seq order and its latest change. */
const recordOf = g
	.transition(Keys)
	.params({ kind: g.int4, identifier: g.str.bytes(64), changes: g.tuplesOf(Change) })
	.changes((u, p) => [
		u.insert(Change, p.changes),
		u.readBack("key", (q) =>
			q
				.rule((r) =>
					r
						.atom(Key, { kind: p.kind, identifier: p.identifier })
						.project({ identifier: p.identifier, kind: p.kind })
				)
				.nest(
					{
						changes: (child, key) =>
							child
								.rule((r) => {
									const { c } = r.vars({ c: Change })
									return r
										.atom(Change, {
											kind: key.kind,
											identifier: key.identifier,
											seq: c.seq,
											prior: c.prior,
											version: c.version
										})
										.project({ seq: c.seq, version: c.version })
								})
								.orderBy((h) => [g.asc(h.seq)]),
						latest: (child, key) =>
							child.rule((r) => {
								const { c } = r.vars({ c: Change })
								return r
									.atom(Change, {
										kind: key.kind,
										identifier: key.identifier,
										seq: c.seq,
										prior: c.prior,
										version: c.version
									})
									.select(
										r.antijoin(Change, { kind: key.kind, identifier: key.identifier, prior: c.seq })
									)
									.project({ seq: c.seq, version: c.version })
							})
					},
					g.many
				)
		)
	])

/** A caller-supplied natural bounds the ordered result, including zero and values wider than int4. */
export const firstKeys = g
	.snapshot("firstKeys", Keys)
	.params({ kind: g.int4, count: g.natural })
	.bodies((q, p) => ({
		first: q
			.rule((r) => {
				const { k } = r.vars({ k: Key })
				return r
					.atom(Key, { kind: p.kind, identifier: k.identifier })
					.project({ identifier: k.identifier })
			})
			.orderBy((h) => [g.asc(h.identifier)])
			.take(p.count)
	}))

/** Records a key's changes and answers the key with its changes. */
export const record = g.updateProgram("record", Keys, g.call, recordOf, [], [], () => [])

export const clerk = g.principal(
	"clerk",
	Keys,
	[],
	[keysOfKind, firstKeys],
	[record],
	[],
	[],
	[g.policy(Key, g.allTuples), g.policy(Change, g.allTuples)],
	[],
	[]
)

export const clerks = g.loginRole("clerks", Keys, [clerk], 8, 10_000)
