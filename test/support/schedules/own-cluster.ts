/**
 * A cluster of a case's own, for a case whose subject is a server-start setting no session sets and the family's
 * members hold for every other test (pg.config.ts): its lock table, max_locks_per_transaction, which a served write's
 * escalating borrow reads to size its budget (write/borrow/function.ts) and which only a server start sets.
 *
 * It is grizzle's local cluster as pg.config.ts states it, its owner, template, extensions, preloads and network alike,
 * but one member alone (family `one`) and its lock table at `locks` a transaction (`perTransaction`, settings.ts
 * sizedSettings: max_locks_per_transaction exactly `locks` where it is past PostgreSQL's default), under a unit of its
 * own, `grizzle-v1-pg-fail-<locks>`, so its family, `postgres@grizzle-v1-pg-fail-<locks>-<digest>-0`, is no other's.
 * It is throwaway and on disk (~/.config/postgres/memory names grizzle-test-* alone), brought up in this process
 * (processSettler) as a run's worker brings up its own, and held by the case's scope alone (familyHeld): its lease, and
 * the member with it, stops once the last holder's scope closes.
 */

import {
	checkoutHere,
	familyHeld,
	familyOf,
	homesHere,
	localCluster,
	memberBroughtUp,
	processSettler
} from "@bjornpagen/testing/pg"
import { Effect } from "effect"
import { clusterNetwork } from "#pg.config.ts"
import { overTls } from "#test/support/cluster.ts"
import { pgCluster } from "#test/support/env.ts"

/** The unit a cluster of `locks` a transaction is named by, the lane's own prefix and its lock table. */
export const ownClusterUnit = (locks: number): string => `grizzle-v1-pg-fail-${locks}`

/** grizzle's local cluster, one member, its lock table at `locks` a transaction (see the header). */
const ownClusterSpec = (locks: number) =>
	localCluster({
		unit: ownClusterUnit(locks),
		network: clusterNetwork,
		owner: pgCluster.owner,
		template: pgCluster.template,
		extensions: pgCluster.extensions,
		preload: pgCluster.preload,
		ownerParameters: pgCluster.ownerParameters,
		durability: "throwaway",
		sizing: {
			...pgCluster.sizing,
			family: { kind: "one" },
			locks: { kind: "perTransaction", locks }
		}
	})

/**
 * The one member of the cluster of `locks` a transaction (ownClusterSpec), as a client reaches it (TlsMember), up for
 * the enclosing scope and stopped by its lease once the scope and every other holder have ended: its family of this
 * checkout, a run of one worker's, held by this process, the member settled and started here where a read finds it
 * absent.
 */
export const ownMember = (locks: number) =>
	Effect.gen(function* () {
		const [checkout, homes] = yield* Effect.all([checkoutHere, homesHere])
		const family = familyOf(ownClusterSpec(locks), checkout, homes, 1)
		const held = yield* familyHeld(family)
		const member = yield* memberBroughtUp(held, 0, processSettler)
		return yield* overTls(member)
	})
