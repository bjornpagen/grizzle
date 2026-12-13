/**
 * A migration that drops, retypes or tightens a domain another client's temporary table is typed by is refused on
 * PostgreSQL 19 at its drop of the domain, and the refusal names that client's temporary object, never drift: no
 * grizzle session holds an object of its own (the rule judge's deltas live in the installation's log, whose row types
 * hold each field by its session type, never a domain: ir/physical.ts sessionTypeRef, physical/ddl/deltas.ts), so only
 * another client's session can.
 *
 * A case installs the notes, `Note(k, n)`, `n` of the domain Words over integer at least 0, and the marks, each
 * mutable inside the unit of their key, with Marked, each note of a negative key at a mark of its key, which the rule
 * judge holds; the owner's direct session stands a temporary table of the notes' `n`, typed by Words; then the case
 * migrates to a version that changes Words, with Marked gone: its least value raised to 1, its base widened to bigint
 * (converted by the reviewer's cast), or the field `n` dropped with it (declared).
 *
 * Oracle: PostgreSQL itself. The migration is refused 2BP01 at its drop of Words, the temporary table depending on it,
 * and the refusal names another session's temporary object (adapter/migrate/errors.ts).
 *
 * The box, exhausted: each change.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	domainCases,
	type SessionDomainFeature,
	sessionDomainCase
} from "#test/pg/migrate/session-domains.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A migration that drops, retypes or tightens a domain another client's temporary table holds is refused naming it. */
export const aMigrationThatChangesADomainAnotherClientsTemporaryTableHoldsIsRefusedNamingIt =
	property.exhaust(finite(domainCases), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a migration that tightened a domain another client's temporary table holds, refused naming it",
			"a migration that retyped a domain another client's temporary table holds, refused naming it",
			"a migration that dropped a domain another client's temporary table holds, refused naming it"
		] satisfies ReadonlyArray<Reached<SessionDomainFeature>>,
		check:
			({ substrate }, c: Case<SessionDomainFeature>) =>
			(k) =>
				Effect.provideServiceEffect(
					sessionDomainCase(k, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's refusal of the migration's drop of the domain, another client's temporary table depending on it, and the refusal's naming of that object"
		},
		box: "each change of Words (its least value raised, its base widened, the field dropped with it), another client's temporary table of Words standing",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\tArr.some(Str.split("\\n")(failure.detail.text), namesTemporary)\n',
				replacement: '\tArr.some(Str.split("\\n")(failure.detail.text), () => false)\n',
				why: "A drop another client's temporary table refuses is reported as drift, pointing the operator at grizzle drift, which finds nothing, where the cause is a live session."
			}
		]
	})
