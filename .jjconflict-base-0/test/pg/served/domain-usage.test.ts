/**
 * A role that holds USAGE on no domain runs every served statement over values of the installation's domains, on
 * PostgreSQL 19: a write that stands up a carrier of a domain's, a closed id's and a set's fields and casts its values
 * into their domains as it writes them, and a read by a refined and a closed id parameter beside the session's claim of
 * a closed id, judged by its domain. PostgreSQL checks a type's USAGE only where a statement creates an object of it,
 * and a role creates none: a carrier travels in its transaction's settings (write/carriers), so the installation
 * grants USAGE on no domain and revokes PUBLIC's (physical/ddl/roles.ts publicRevokes).
 *
 * Oracle: PostgreSQL itself: the writer holds USAGE on no domain of the installation (has_type_privilege), and every
 * call succeeds, the read finding the note the write put.
 *
 * The box, exhausted: the write, and the read after it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	calls,
	type DomainUsageFeature,
	domainUsageCase
} from "#test/pg/served/domain-usage.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A role holding USAGE on no domain runs every served statement over values of the installation's domains. */
export const aRoleHoldingUsageOnNoDomainRunsEveryServedStatementOverValuesOfTheInstallationsDomains =
	property.exhaust(finite(calls), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a write of every kind of domain by a role holding USAGE on no domain",
			"a read by refined and closed id parameters by a role holding USAGE on no domain"
		] satisfies ReadonlyArray<Reached<DomainUsageFeature>>,
		check:
			({ substrate }, c: Case<DomainUsageFeature>) =>
			(call) =>
				Effect.provideServiceEffect(
					domainUsageCase(call, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's privileges: has_type_privilege of every domain, and its acceptance of every served statement"
		},
		box: "the write of the notes through their carrier, and the read by refined and closed id parameters after it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "objects.domains.map((d) =>",
				replacement: "objects.domains.slice(0, 0).map((d) =>",
				why: "The installation revokes nothing of PUBLIC on its domains (physical/ddl/roles.ts publicRevokes), so PUBLIC's USAGE on every type, which PostgreSQL grants each domain it creates, stands, and the writer holds USAGE on the installation's domains through it."
			}
		]
	})
