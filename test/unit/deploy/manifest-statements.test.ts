/**
 * Manifest admission (deploy/admission/manifest.ts manifestStatements): the drift check and the role checks read a
 * snapshot's installation statements through it, each one of the installation subset of the SQL AST, a statement only a
 * migration runs refused as MalformedArtifact. Every manifest a draft writes is one it admits, each statement as itself,
 * so the drift check reads every snapshot grizzle writes.
 *
 * - **Property:** each schema drafted fresh, manifestStatements admits its manifest: its objects are the manifest's, in
 *   install order, each with its recorded statements as the drift check replays them (snapshot/recorded.ts
 *   replayedStatement), and its statements are the ones it records whole (wholeStatements), then the PUBLIC revokes, the logins' defaults and the comments,
 *   each as the manifest records it.
 * - **Oracle:** specification: the manifest's own statements read off the snapshot, compared by canonical text
 *   (core/canonical.ts canonicalTextOf).
 * - **Space:** generated schemas (install.fixtures.ts generatedGen), aimed at runner-advice's schema (schemas.ts
 *   runnerSchema), whose stored relation's table is keyed by an ALTER TABLE that adds its primary key and sets its every
 *   other column NOT NULL (physical/derived/objects.ts).
 * - **Features:** a statement admitted as itself, and a stored table's key added with its other columns set NOT NULL.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { manifestStatements } from "#compiler/deploy/admission/manifest.ts"
import {
	createdAfter,
	replayedStatement,
	wholeStatements
} from "#compiler/deploy/snapshot/recorded.ts"
import { roleDefaultStatements } from "#compiler/ir/products.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName } from "#test/support/kernel/naming.ts"
import {
	type DeploySubject,
	draftChain,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { runnerSchema } from "#test/support/unit/deploy/schemas.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

type AdmissionFeature =
	| "a statement admitted as itself"
	| "a stored table's key added with its other columns set NOT NULL"

/** runner-advice's schema with its stored relation. */
const storedSpace: Space<DeploySubject> = () => runnerSchema(true)

/** A generated schema, as a draft reads it. */
const generatedSpace: Space<DeploySubject> = (source) => generatedGen(source)

/** Generated schemas, aimed at each situation at runner-advice's schema, whose stored relation's keyed ALTER TABLE sets
 * its columns NOT NULL. */
const admissionSpace = aimed(generatedSpace, {
	"a statement admitted as itself": storedSpace,
	"a stored table's key added with its other columns set NOT NULL": storedSpace
})

/** Manifest admission admits every manifest a draft writes, each statement as itself. Its rotating stream runs 40 cases, its count when it was written; its space is aimed at each of its situations (admissionSpace), so its steered phase is one case per situation, derived. */
export const manifestAdmissionAdmitsEveryManifestADraftWritesEachStatementAsItself =
	property.explore(admissionSpace, {
		needs: {},
		budget: { floor: 10 },
		check: (_, c: Case<AdmissionFeature>) => (desc) =>
			Effect.sync(() => {
				const [drafted] = draftChain(
					[
						{
							desc,
							options: {
								schema: atName("manifest_statements"),
								logins: [],
								extensions: [],
								codes: firstCodes
							},
							declared: noDeclarations
						}
					],
					fromEmpty
				)
				const snapshot = defined(drafted, "a draft").snapshot
				const { manifest } = snapshot
				const admitted = manifestStatements(snapshot)
				const after = createdAfter(manifest)
				const objects = Arr.map(manifest.objects, (o) => ({
					ident: o.ident,
					statements: Arr.map(o.ddl, replayedStatement),
					after: defined(after.get(o.ident), o.ident)
				}))
				assert.equal(
					canonicalTextOf(admitted.objects),
					canonicalTextOf(objects),
					"each object admitted with its replayed statements, in install order"
				)
				assert.equal(
					canonicalTextOf(admitted.statements),
					canonicalTextOf([
						...Arr.flatMap(manifest.objects, (o) => wholeStatements(o.ddl)),
						...manifest.publicRevokes,
						...roleDefaultStatements(manifest.roleDefaults),
						...manifest.comments
					]),
					"the objects' statements recorded whole, then the PUBLIC revokes, the logins' defaults and the comments"
				)
				for (const s of admitted.statements) {
					c.note("a statement admitted as itself")
					if (s.kind === "alterTable" && Arr.some(s.actions, (a) => a.kind === "setNotNull")) {
						c.note("a stored table's key added with its other columns set NOT NULL")
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the manifest's own statements read off the snapshot, each object's replayed, compared by canonical text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/admission/manifest.ts",
				original: "\t\t\t...snapshot.manifest.comments\n",
				replacement: "",
				why: "The installed comments left out of the statements admission reads, so a role check and a drift replay read an installation without its COMMENTs."
			}
		]
	})
