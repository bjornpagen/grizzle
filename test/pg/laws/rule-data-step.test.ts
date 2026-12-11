/**
 * A migration's data step is judged at its statement (deploy/diff/diff.ts checkedAtOnce, physical/ddl/rules.ts
 * addCapture): a migration's Structure transaction sets its constraints immediate before every data step it holds, a
 * reviewer's UPDATE among them, and the runner follows each statement past the slot with a checkpoint (adapter/migrate
 * apply.ts fileSteps), so a rule over a query whose relation the step writes refuses the step where it breaks the rule,
 * at the checkpoint right after that statement, reported as the statement's, by the rule's own SQLSTATE and law; the
 * judge reads the step's rows because each capture appends its rows to the transaction's, and the judge, fired nested
 * inside a capture, defers itself to that checkpoint. Had a capture set its sides to its own rows alone, the judge read
 * no row of the step, and only the Validate file's full violation check refused it.
 *
 * A step a reviewer writes before the slot runs deferred, and the slot's SET CONSTRAINTS ALL IMMEDIATE runs the judge
 * over every capture since the step's, each later capture's row linked behind the one before it, so a breaking step
 * followed by a lawful write is refused there, in the Structure file all the same.
 *
 * Over a mutable P and Small, a check over a query of P's rows, a second version adds a column to P with a placeholder,
 * its Structure file holding a reviewer's UPDATE of a stored row's v, at the slot or before it beside a later lawful
 * UPDATE: one Small keeps applies; one it breaks is refused in the Structure file with check_violation and Small's law.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { dataStepGen, runDataStep } from "#test/pg/laws/rule-data-step.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A migration's data step that breaks a rule over a query is refused at its statement, and one that keeps it applies. */
export const aMigrationsDataStepThatBreaksARuleOverAQueryIsRefusedAtItsStatement = property.exhaust(
	finite(dataStepGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a data step that keeps the rule applied",
			"a data step that breaks the rule refused at it",
			"a data step before the slot that breaks the rule refused at the slot beside a later write"
		],
		check:
			({ substrate }, c) =>
			(d) =>
				Effect.provideServiceEffect(
					runDataStep(d, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "the migration's outcome over the data step's value and place: applied under 10, refused in the Structure file by check_violation and Small's law at 99, at the data step's statement at the slot and at the slot's SET CONSTRAINTS ALL IMMEDIATE before it"
		},
		box: "a data step of a reviewed migration writing v 5 or 99 into a stored row of a mutable relation under a check over a query of it, at the Structure file's data-step slot or before it beside a later lawful write",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t\tappendedTo(\n\t\t\t\t\t\t\t\tsettingName(settings, judgeSuffixes.side("d", own.tag, side.side)),\n\t\t\t\t\t\t\t\tdeltaArrayType(schema, side.delta),\n\t\t\t\t\t\t\t\tvariable(side.delta.name)\n\t\t\t\t\t\t\t)\n',
				replacement:
					'\t\t\t\t\t\t\tsetTo(\n\t\t\t\t\t\t\t\tsettingName(settings, judgeSuffixes.side("d", own.tag, side.side)),\n\t\t\t\t\t\t\t\tcast(variable(side.delta.name), types.text)\n\t\t\t\t\t\t\t)\n',
				why: "Each capture sets its sides to its own statement's rows, where it appends them, so the judge the data-step slot's SET CONSTRAINTS ALL IMMEDIATE runs reads the later write's rows alone, and the breaking step written before it runs on, refused only by the Validate file's full violation check."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					'\t\t\t\t\t\treturn sent([checkpoint], { kind: "statement", index: step.after })\n',
				replacement: "\t\t\t\t\t\treturn sent([checkpoint], lawsChecked)\n",
				why: "A checkpoint's refusal is the file's deferred laws', never the statement's it follows: the step at the slot that breaks Small is reported as refused at COMMIT, not at its statement."
			}
		]
	}
)
