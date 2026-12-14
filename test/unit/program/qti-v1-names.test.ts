/**
 * QTI's approved V1 names render exactly (program/names.ts schemaNameOf, wholeSchemaNameOf; adapter/served/served.ts
 * roleNameOf; core/identity.ts identity.internals, liveSource, functionOwner), with no database.
 *
 * One naming rule names every installation, QTI's with no exception: a level's schema `<key>_<level>`, its whole-view
 * schema `__<key>_<level>_<digest>`, the internals `__grizzle_<key>`, a login's and a role's PostgreSQL role
 * `<key>__<name>` under the deployment's role space (production's: the stems), and the hashed roles' digest over the
 * key. Rendered from qti-pie's renamed source names (levels Content, Traits, Rubrics, History, Current, Lists; logins
 * reader_app, scan_app, writer_app, metadata_app, loader_app, each holding its role), each name is the AFTER name
 * Bjorn approved (14 December 2026, option a), the key standing in it once, or, in a hashed role, digested.
 *
 * Oracle: the approved list itself (~/.cache/grizzle/install-key-notes/ps1280-renames.txt), restated in the fixtures.
 */
import { finite, element } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { approvedNameCase, approvedWhats } from "#test/unit/program/qti-v1-names.fixtures.ts"

/** Each of QTI's approved V1 names renders as approved, the key qti in it once or, in a hashed role, digested. */
export const eachOfQtisApprovedV1NamesRendersAsApprovedTheKeyInItOnceOrDigested = property.exhaust(
	finite((source): string => source.draw(element(approvedWhats))),
	{
		needs: {},
		situations: approvedWhats,
		check: (_, c: Case<string>) => (what) => {
			c.note(what)
			return approvedNameCase(what)
		},
		oracle: {
			kind: "specification",
			name: "QTI v1 names approved 14 December 2026 (ps1280-renames.txt, AFTER column)"
		},
		box: "every approved name of the installation qti, in the list's order",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: `			readable(\`\${key}_\${joined(segments)}\`)`,
				replacement: `			readable(\`\${key}__\${joined(segments)}\`)`,
				why: "A level's schema joins the key with __, so qti_content renders qti__content; the property fails at the schema of level Content."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: `		mint("liveSource", [key], [liveSegment], \`live source of installation \${key}\`, hashed),`,
				replacement: `		mint("liveSource", [], [liveSegment], \`live source of installation \${key}\`, hashed),`,
				why: "The decoder login's digest is over no key, so every installation's decoder login is one role; the property fails at the decoder login of the live source."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: `		mint("wholeSchema", [level], nameSegments(level), \`whole views of schema \${level}\`, hashed),`,
				replacement: `		mint("wholeSchema", [level], ["whole", ...nameSegments(level)], \`whole views of schema \${level}\`, hashed),`,
				why: "The whole-view schema's stem leads with a word before the level's schema, so the key no longer leads it; the property fails at the whole-view schema of level Content."
			}
		]
	}
)
