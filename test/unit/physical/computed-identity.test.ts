/**
 * An index of a computed key is named by the key's text (sql/requests.ts ComputedKey, core/identity.ts accessIndex), so
 * the key's text reads no schema of the installation's (sql/bind.ts withComputedKeys, sql/type-schemas.ts
 * digestedHooks): an installation's domains are its own schema's, and a key cast to one, a uuid column read through a
 * union's head of the uuid domain, printed as bound would name its index after the installation, so a migrated
 * installation and a fresh one of another name would create the same index under two names. The world model's
 * isolation-claims and privilegesTamperMigrated found it (the migration of gz_worlds_... against its fresh install:
 * catalog indexes), a view of the documents base whose entry is a union of two arms each reading a Doc's org.
 *
 * Property: over each read of the entry, the box's installation under each of two names creates an index of a key
 * computed from Doc's org, cast to its own schema's domain, and the two installations name their indexes alike.
 *
 * The box: the documents base, its role alpha's one entry View0 a union of two arms, each matching the Org of an id and
 * the Doc of that id and heading the Doc's org, read by a get or by a page ordered by the org, installed fresh under
 * worlds_one and worlds_two.
 *
 * Oracle: specification, every index's name is one in every installation, whichever schema the installation is.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { type Feature, judged, readGen } from "#test/unit/physical/computed-identity.fixtures.ts"

/** An index of a computed key is named alike in every installation, whatever schema its key's cast reads. */
export const anIndexOfAComputedKeyIsNamedAlikeInEveryInstallation = property.exhaust(
	finite(readGen),
	{
		needs: {},
		situations: [
			"a get",
			"a page by its org",
			"a key cast to the installation's domain"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c) => (read) => judged(read, (f) => c.note(f)),
		oracle: {
			kind: "specification",
			name: "the installations' index names: one set under worlds_one and worlds_two, a computed key's index among them"
		},
		box: "the documents base's View0, a union of two arms each heading a Doc's org, read by a get or a page by the org, installed under worlds_one and worlds_two",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t\t\ttext: printExpr(digested.expr(side.expr)),\n",
				replacement: "\t\t\t\t\t\t\t\ttext: side.text,\n",
				why: "The computed key's text is its expression as bound, its cast naming the installation's schema's domain, so its index is named __doc_ix_org_pg_catalog_uuid_worlds_one_domain_54_... under worlds_one and ..._worlds_two_... under worlds_two; the property fails."
			}
		]
	}
)
