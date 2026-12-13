import { everyProperty } from "#compiler/core/canonical.ts"
/**
 * The installation's lock protocol (item 197): the digest of its lock order (core/certificate.ts LockOrder), every lock
 * kind's rank and whether it escalates (protocolDigest), installed as the body of one function in the internals schema that
 * no statement calls, `__lock_protocol()` (core/identity.ts identity.lockProtocol). Two clients compiled at snapshots of
 * one protocol take every lock alike; a migration that moves the protocol, even one whose schema change installs no SQL
 * of its own (a unit's borrows from keyed to bulk), replaces this function, a CREATE OR REPLACE, which the folder
 * classifier reads as breaking (deploy/ledger/compat.ts `replace`), so the snapshot guard admits no client of the old
 * protocol past it, and no two protocols run at once. The drift check holds the installed body to the snapshot's, so a
 * hand edit that drops the function, or its replacement from a folder, is drift.
 */
import type { LockOrder } from "#compiler/core/certificate.ts"
import { ownedDigest } from "#compiler/core/fingerprint.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokeExecute } from "#compiler/physical/ddl/definer.ts"
import { enforcement } from "#compiler/physical/obligations/graph.ts"
import type { FunctionName, InlinedFunction } from "#compiler/sql/ast.ts"
import { lit, types } from "#compiler/sql/build.ts"

/** The function whose body is the protocol's digest, `digest`, as lowercase hex text (see the module's header). */
const protocolFunction = (name: FunctionName, digest: string): InlinedFunction => ({
	kind: "createFunction",
	language: "sql",
	name,
	params: [],
	returns: "text",
	volatility: "IMMUTABLE",
	parallel: "SAFE",
	security: "INVOKER",
	body: lit.text(digest, types.text)
})

/**
 * The protocol's digest: of the order's ranked kinds and its escalable ones, which every lock a call takes is placed and
 * moded by. Not of its classes: a kind's class is append-only in the installation's history (analysis/isolation/borrows.ts
 * lockClasses), so it never changes while the kind is ranked, and a class is minted or left a hole only by a kind added
 * or removed, which moves `ranked`; a fresh installation and a migrated one of one schema, whose class histories may
 * differ in their holes, hold one protocol and one body.
 */
const protocolDigest = (order: LockOrder): string =>
	ownedDigest("lock-protocol", { ranked: order.ranked, escalable: order.escalable }, everyProperty)

/** Installs the installation's lock protocol (see the module's header), in Setup, after the internals schema. */
export const addLockProtocol = (b: InstallBuilder): void => {
	const named = identity.lockProtocol()
	b.name(named)
	const name: FunctionName = { schema: b.schema, name: identifierOf(named), args: [] }
	b.add(
		{
			kind: "lockProtocol",
			ident: b.qualified("function", named),
			ddl: [
				protocolFunction(name, protocolDigest(b.order)),
				revokeExecute(name, [])
			],
			reasons: [enforcement(`the lock protocol of schema ${b.owned.name}`)],
			phase: "setup"
		},
		[b.schemaNode]
	)
}
