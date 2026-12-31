/**
 * `grizzle grant-offer <config> <consumer-root> <consumer-installer>`: grants each declared external offer role
 * `o__<publisher>__<consumer-root>` of `<config>`'s committed installations to `<consumer-installer>` with
 * `INHERIT TRUE, SET FALSE`, connecting strictly as the publisher's installer via PostgreSQL's environment
 * (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE`, `PGSSLROOTCERT`) or explicit
 * `AdminConnectionConfig`. No superuser is required because the publisher's installer created each offer role
 * and holds `ADMIN OPTION` on it in PostgreSQL 16+/19.
 */

import { adminConnection } from "@bjornpagen/grizzle-run"
import { jsonString } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Console,
	Effect,
	type FileSystem,
	Option,
	Order,
	type Path,
	Predicate,
	String as Str
} from "effect"
import { utility } from "#cli/apply.ts"
import { isConsumerRootName, isPgRoleName } from "#cli/command.ts"
import {
	adminConnectionError,
	ArgumentsMalformed,
	type CliError,
	cliError,
	DatabaseFault,
	Diverged,
	OfferNotDeclared
} from "#cli/errors.ts"
import { type Installation, installationsOf, textOrder } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

/** One declared external offer role found in a publisher installation's latest committed snapshot. */
export interface DeclaredOffer {
	readonly publisher: string
	readonly consumer: string
	readonly offerRole: string
	readonly folder: string
}

/** One granted offer role reported by `grizzle grant-offer`. */
export interface GrantedOffer {
	readonly publisher: string
	readonly consumer: string
	readonly offerRole: string
	readonly grantee: string
}

/** Quotes a PostgreSQL identifier by wrapping it in double quotes and doubling any embedded double quotes. */
export const escapeIdentifier = (identifier: string): string =>
	`"${Str.replaceAll('"', '""')(identifier)}"`

/** The cluster offer role name emitted by `Grizzle.Ddl.Published` for `(publisher, consumer)`. */
export const offerRoleName = (publisher: string, consumer: string): string =>
	`o__${publisher}__${consumer}`

/** Builds the idempotent PostgreSQL 16+/19 membership grant for an offer role with `INHERIT TRUE, SET FALSE`. */
export const grantOfferSql = (offerRole: string, grantee: string): string =>
	`GRANT ${escapeIdentifier(offerRole)} TO ${escapeIdentifier(grantee)} WITH INHERIT TRUE, SET FALSE`

/** Formats the crisp status line printed to stdout for one granted offer role. */
export const formatGrantedOfferLine = (grant: GrantedOffer): string =>
	`granted ${grant.offerRole} to ${grant.grantee} (INHERIT TRUE, SET FALSE)`

const memberAt = (v: unknown, key: string): unknown =>
	Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : undefined

const declaredOfferOrder: Order.Order<DeclaredOffer> = Order.combineAll([
	Order.mapInput(textOrder, (o: DeclaredOffer) => o.publisher),
	Order.mapInput(textOrder, (o: DeclaredOffer) => o.consumer)
])

/**
 * Extracts every external offer role `o__<publisher>__<consumer>` declared in a publisher installation's latest
 * committed `snapshot.json` (`objects` entries of `{ key: { class: "role", parts: ["o__<publisher>__<consumer>"] } }`),
 * failing closed with `Diverged` (`GZ0917`) if `objects` is not an array.
 */
export const declaredOffersInSnapshot = (
	publisher: string,
	folder: string,
	snapshotPath: string,
	snapshotValue: unknown
): Effect.Effect<ReadonlyArray<DeclaredOffer>, CliError> => {
	const objects = memberAt(snapshotValue, "objects")
	if (!Arr.isArray(objects)) {
		return new Diverged({
			at: snapshotPath,
			detail: "committed snapshot objects is not an array"
		}).pipe(cliError, Effect.fail)
	}
	const prefix = `o__${publisher}__`
	const seen = new Set<string>()
	const offers: Array<DeclaredOffer> = []
	for (const obj of objects) {
		const key = memberAt(obj, "key")
		const parts = memberAt(key, "parts")
		if (
			memberAt(key, "class") !== "role" ||
			!Arr.isArray(parts) ||
			parts.length !== 1 ||
			typeof parts[0] !== "string"
		) {
			continue
		}
		const roleName = parts[0]
		if (!Str.startsWith(prefix)(roleName) || seen.has(roleName)) {
			continue
		}
		const consumer = Str.slice(prefix.length)(roleName)
		if (!isConsumerRootName(consumer)) {
			continue
		}
		seen.add(roleName)
		offers.push({ publisher, consumer, offerRole: roleName, folder })
	}
	return Effect.succeed(Arr.sort(offers, declaredOfferOrder))
}

/** Minimal installation shape needed by `resolveOffersForConsumer`: its root and committed folders. */
export interface OfferInstallation {
	readonly root: string
	readonly folders: Installation["folders"]
}

/**
 * Resolves every committed installation in `installations` that declares an external offer role for `consumer` in its
 * latest committed `snapshot.json`; fails closed with `OfferNotDeclared` (`GZ0943`) if none does.
 */
export const resolveOffersForConsumer = (
	configFile: string,
	installations: Arr.NonEmptyReadonlyArray<OfferInstallation>,
	consumer: string
): Effect.Effect<Arr.NonEmptyReadonlyArray<DeclaredOffer>, CliError> =>
	Effect.gen(function* () {
		const allOffers: Array<DeclaredOffer> = []
		for (const inst of installations) {
			const head = Arr.last(inst.folders)
			if (Option.isNone(head)) {
				continue
			}
			const found = yield* declaredOffersInSnapshot(
				inst.root,
				head.value.folder,
				head.value.snapshot,
				head.value.value
			)
			for (const offer of found) {
				allOffers.push(offer)
			}
		}
		const matched = Arr.sort(
			Arr.filter(allOffers, (o) => o.consumer === consumer),
			declaredOfferOrder
		)
		if (!Arr.isReadonlyArrayNonEmpty(matched)) {
			return yield* cliError(
				new OfferNotDeclared({
					configFile,
					consumer,
					publishers: Arr.map(installations, (i) => i.root),
					offeredConsumers: Arr.sort(Arr.dedupe(Arr.map(allOffers, (o) => o.consumer)), textOrder)
				})
			)
		}
		return matched
	})

/**
 * `grizzle grant-offer <config> <consumer-root> <consumer-installer>`: verifies `<consumer-root>` is a declared
 * external offer recipient in `<config>`'s latest committed snapshots, connects as the publisher's installer (no
 * superuser required), executes `GRANT "o__<publisher>__<consumer>" TO "<grantee>" WITH INHERIT TRUE, SET FALSE`
 * idempotently in one transaction, and prints one status line per granted offer role.
 */
export const grantOffer = (
	project: Project,
	consumer: string,
	grantee: string
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<GrantedOffer>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		if (!isConsumerRootName(consumer)) {
			return yield* cliError(
				new ArgumentsMalformed({
					detail: `grizzle grant-offer ${jsonString(consumer)}: consumer root must be a valid Grizzle installation root identifier`
				})
			)
		}
		if (!isPgRoleName(grantee)) {
			return yield* cliError(
				new ArgumentsMalformed({
					detail: `grizzle grant-offer ${jsonString(grantee)}: consumer installer must be a valid non-empty PostgreSQL role identifier`
				})
			)
		}
		const installations = yield* installationsOf(project)
		const offers = yield* resolveOffersForConsumer(project.configFile, installations, consumer)
		const granted = yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				adminConnectionError(u, "connecting")
			)
			const rollback = Effect.ignore(utility(db, "rolling back offer grant", "ROLLBACK"))
			yield* utility(db, "beginning offer grant", "BEGIN ISOLATION LEVEL READ COMMITTED")
			const out = yield* Effect.forEach(offers, (offer) =>
				Effect.as(
					utility(
						db,
						`${offer.publisher}: granting offer role ${offer.offerRole} to ${grantee}`,
						grantOfferSql(offer.offerRole, grantee)
					),
					{
						publisher: offer.publisher,
						consumer: offer.consumer,
						offerRole: offer.offerRole,
						grantee
					} satisfies GrantedOffer
				)
			).pipe(Effect.tapError(() => rollback))
			const committed = yield* utility(db, "committing offer grant", "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `committing offer grant: COMMIT answered ${committed.command}`
					})
				)
			}
			return out
		}).pipe(Effect.scoped)
		for (const g of granted) {
			yield* Console.log(formatGrantedOfferLine(g))
		}
		return granted
	})
