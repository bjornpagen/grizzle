/**
 * A login's served classifier classifies every refusal its writes can raise exactly as its installation's full
 * classifier does. A served file holds each role's refusals cut to what its writes can raise (adapter/served/project.ts),
 * so the cut must lose nothing a statement of the role can meet: a refusal misread by the cut is an ExecutionFailure
 * where the installation names a law, or a law where it names another.
 *
 * Over generated public schemas (test/support/oracle/public), each extended by a drawn law level (laws.ts: a roster
 * with holes, a code key, a set, checked domains that may share one domain, a generated column, a table CHECK), and
 * logins drawn over them (test/support/served-login.ts), each login compiled as `grizzle generate` compiles it under the
 * level's codes, for every role that writes:
 *
 * - cut: the role's refusals as its served file holds them, the file read back from the JSON value its text parses to,
 *   rebuilt as a layer rebuilds them (adapter/witness/index.ts servedWitness), under the codes the file holds;
 * - full: every refusal of the role's installation (adapter/served/refusals.ts installationWitness);
 * - Differential (R1): every refusal the role's writes can raise, as test/support/served-reach.ts computes it from the
 *   compiled program and the installation, never through program/schema.ts raisableOf, reported as PostgreSQL reports
 *   it at a statement writing some of the role's written relations: a table constraint's or rule trigger's violation;
 *   a domain's CHECK, at a statement writing a column it types; an unstored declared domain's CHECK; the CHECK of the
 *   domain a context claim is cast to, at a statement writing through the query entry that reads the context, where
 *   that domain types only stored columns of relations the role does not write; a write statement's refusal of a law,
 *   its DETAIL's key decoded through the refused relation's heading; a roster domain's CHECK, which is grizzle's
 *   defect; a generated column's NOT NULL; a concurrent change at a written relation; a fact outside a query entry the
 *   role writes through. The cut's outcome is the full classifier's, the same value as the runtime reads it
 *   (test/support/served.ts runtimeDifference), the host asked the same of the same columns; a feature is noted only
 *   where that outcome is a law outcome.
 * - Narrowing (R2): a domain shared with a relation the role does not write is classified alike at a statement writing
 *   some of its columns, its uses narrowed to the written tables as the full classifier narrows them by the statement.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { resolveCase } from "#test/support/oracle/public/generate.ts"
import { aimedLogin, drawnSchema, loginSketchGen } from "#test/support/served-login.ts"
import {
	domainClaim,
	differential,
	entryWrite,
	type Feature
} from "#test/unit/served/refusals.fixtures.ts"

/** Every situation the classifier's search reaches. */
const situations = [
	"a table constraint classified alike",
	"a domain shared with a relation the role does not write, narrowed alike",
	"a law refusal decoded alike",
	"a roster domain's refusal classified alike",
	"a concurrent change classified alike",
	"a fact outside a written query entry classified alike",
	"a statement writing some of the role's written relations",
	"a write reading a context field whose declared domain types only unwritten stored columns",
	"a roster with a hole",
	"a generated column",
	"a table CHECK",
	"domains sharing one domain",
	"a code key"
] as const satisfies ReadonlyArray<Reached<Feature>>

/**
 * A served login's classifier classifies every refusal a role's writes can raise exactly as its installation's full
 * classifier does.
 *
 * Budget: its suite's count before the conversion (unit/served/refusals: 60 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a); a steered case for each situation, its turn aiming a pending one a drawn login seldom meets at the
 * role constructed to meet it (served-login.ts aimedLogin): a write through the query entry, or one casting a context
 * claim to a checked declared domain that types only unwritten columns.
 */
export const aServedLoginsClassifierClassifiesEveryRefusalARolesWritesCanRaiseExactlyAsItsInstallationsFullClassifierDoes =
	property.explore(
		steeredAtList(loginSketchGen("drawn"), [
			[domainClaim, loginSketchGen("domain claim")],
			[entryWrite, loginSketchGen("entry write")]
		]),
		{
			needs: {},
			situations,
			check:
				(_, notes: Case<Feature>) =>
				([sketch, level, login]) =>
					Effect.suspend(() => {
						const drawn = drawnSchema(notes.draw(resolveCase(sketch)), level)
						return differential(
							drawn,
							level,
							aimedLogin(drawn, login, notes.draw),
							notes.draw,
							notes.note
						)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the installation's full classifier (adapter/served/refusals.ts installationWitness), over the refusals test/support/served-reach.ts computes"
			},
			budget: { floor: 15, steered: situations.length },
			kept: [
				{
					token: ReplayToken(
						"test/unit/served/refusals.test.ts#aServedLoginsClassifierClassifiesEveryRefusalARolesWritesCanRaiseExactlyAsItsInstallationsFullClassifierDoes:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
					),
					reason:
						"a set operation every arm of which its own conditions prove empty died on the binder's refusal (bind.ts Body, 608be870's); it is an empty read, its first arm read `WHERE false` beside its placeholders (sql/bind.ts emptied, pruned)",
					since: "2026-11-30"
				}
			],
			kills: [
				{
					file: "packages/engine/src/program/schema.ts",
					original: "\t\t\tconst uses = c.uses.filter((u) => tables.has(u.table))",
					replacement: "\t\t\tconst uses = c.uses.filter((u) => !tables.has(u.table))",
					why: "A domain constraint's uses are narrowed to the tables the role does not write (program/schema.ts raisableConstraint): a shared domain's refusal names the other relations' laws, and a domain typing written columns alone is dropped, so the cut reads its refusal as no law."
				},
				{
					file: "packages/engine/src/program/schema.ts",
					original:
						"\treturn [\n\t\t...domainChain(t).map((domain) => names.domain(domain).name),\n\t\t...(text === undefined ? [] : [names.textDomain(text).name])\n\t]",
					replacement: "\treturn [...(text === undefined ? [] : [names.textDomain(text).name])]",
					why: "A cast value's domain chain is left out of the domains it meets (program/schema.ts castDomains): a context claim of a checked domain whose domain types only unwritten columns is no law of the cut."
				},
				{
					file: "packages/grizzle/src/adapter/served/project.ts",
					original: "\t\t\t\t...(writes.length === 0 ? [] : claims),\n",
					replacement: "",
					why: "The cut leaves a context's claims out of the domains a write casts to (adapter/served/project.ts refusalsOf), so the claim's domain is no law of the cut."
				}
			]
		}
	)
