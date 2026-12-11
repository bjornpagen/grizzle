import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * Each way a data step meets the re-check its bracket runs after it (physical/ddl/recheck.ts): a custom migration's
 * file or a step written at a draft's data step, a placeholder's draft or one whose only data step is a fill, each breaking a rule over closed rows or none, a draft with no data
 * step, and a draft whose one data step grizzle drafts, a fill of a column no rule reads or one a rule reads; and a fill's
 * draft whose reviewer re-check is deleted. The migration's kinds of step, never cases a person chose.
 */
export const steps = dictionary([
	"a custom step deletes a parent's last child",
	"a custom step deletes a family",
	"a custom step lowers a cap under a child",
	"a custom step raises a cap",
	"a draft's step deletes a parent's last child",
	"a draft's step raises a cap",
	"a draft's step adds a toy, which its next statement reads in Toys",
	"a draft's step raises a cap beneath a stored relation it creates",
	"a draft's step raises a cap beneath stored relations it creates over one another",
	"a draft creating stored relations over one another, as drafted",
	"a draft's step raises a cap beneath a stored relation it creates over one the judge keeps",
	"a fill's draft's step deletes a parent's last child",
	"a fill's draft's step raises a cap",
	"a draft with no data step",
	"a draft's generated fill of a column no rule reads",
	"a draft's generated fill of a column a rule reads",
	"a fill's draft whose reviewer re-check is deleted"
] as const)

/**
 * What the family's tables hold where the plan laws read its re-check routines (data-step-recheck.fixtures.ts
 * recheckLawsCase): no row, as the installation leaves them, each planned with no statistics; or the family's rows,
 * each table they fill analyzed over them. The two ways PostgreSQL's planner reads a table, never cases a person chose.
 */
export const recheckRows = dictionary(["no row", "the family's rows, analyzed"] as const)
