/**
 * An index of a computed key is named by the key's text (sql/requests.ts ComputedKey, core/identity.ts accessIndex), so
 * the key's text reads no schema of the installation's (sql/bind.ts withComputedKeys, sql/type-schemas.ts
 * digestedHooks): an installation's domains are its own schema's, and a key cast to one printed as bound would name its
 * index after the installation, so a migrated installation and a fresh one of another name would create the same index
 * under two names. The world model's isolation-claims and privilegesTamperMigrated found it (the migration of
 * gz_worlds_... against its fresh install: catalog indexes), a view of the documents base whose entry is a union of two
 * arms each reading a Doc's org, its key the org cast to the installation's uuid domain. Each arm of that view is read
 * through a fence PostgreSQL pushes no qual past (sql/bind.ts restrictionsPast), so no read of the view reaches a key
 * of Doc, and the box is a law's judge, which binds its own statements' conjuncts: a containment into a derived
 * relation's computed text, whose two sides the law relabels to their common type, a text domain of the installation's.
 *
 * Property: over each map, the box's installation under each of two names creates an index of a key computed from
 * Source's text, cast to its own schema's text domain, and the two installations name their indexes alike.
 *
 * The box: Source, a text by its node, and Named, a text by its id, each words of at most 40 letters and spaces;
 * Image, each Source's node and its text's collapse or ASCII lowercase; and Named's text contained in Image's,
 * installed fresh under worlds_one and worlds_two.
 *
 * Oracle: specification, every index's name is one in every installation, whichever schema the installation is.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type Feature, judged, mapGen } from "#test/unit/physical/computed-identity.fixtures.ts"

/** An index of a computed key is named alike in every installation, whatever schema its key's cast reads. */
export const anIndexOfAComputedKeyIsNamedAlikeInEveryInstallation = property.exhaust(
	finite(mapGen),
	{
		needs: {},
		situations: [
			"the collapse of its text",
			"the ASCII lowercase of its text",
			"a key cast to the installation's domain"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c) => (map) => Effect.sync(() => judged(map, (f) => c.note(f))),
		oracle: {
			kind: "specification",
			name: "the installations' index names: one set under worlds_one and worlds_two, a computed key's index among them"
		},
		box: "Named's text contained in Image's, each Source's text's collapse or ASCII lowercase, the law's two sides relabeled to a text domain of the installation's, installed under worlds_one and worlds_two",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t\ttext: printExpr(digested.expr(side.expr)),\n",
				replacement: "\t\t\t\t\t\t\ttext: side.text,\n",
				why: "The computed key's text is its expression as bound, its cast naming the installation's schema's text domain, so its index is named __source_ix_pg_catalog_btrim_pg_catalog_replace_pg_s4pdyfp5bk under worlds_one and ..._dptr55np25 under worlds_two; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/names.ts",
				original:
					"\t\ttextDomain: (regex) => ({ schema: types, name: identifierOf(textNamed(regex)) }),\n",
				replacement:
					"\t\ttextDomain: (regex) => ({ schema: installationTypes(root), name: identifierOf(textNamed(regex)) }),\n",
				why: "A computed key's cast names its text domain in the root schema, where the installation creates none: the key casts to a schema its installation's names do not place its types in, and the property fails."
			}
		]
	}
)
