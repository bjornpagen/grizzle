/**
 * The names the workload agreement's generated program reads (test/support/agreement/workloads.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export type { Effect } from "effect"
export { Result } from "effect"
export type { DbOf } from "#adapter/types/db.ts"
export { workload } from "#compiler/public/workload.ts"
export type { Workload } from "#compiler/public/workload.ts"
export { login } from "#index.ts"
export { Db } from "#adapter/public/db.ts"
export { served } from "#adapter/served/served.ts"
export type { LoginRole, ProgramsOf } from "#compiler/plan/common.ts"
export {
	Account,
	addTask,
	addTaskAbove,
	addThing,
	byName,
	Clerk,
	clerkAccount,
	clerkAccounts,
	clerkNewest,
	Kind,
	newestTasks,
	Other,
	Reader,
	Reports,
	Tally,
	Task,
	tallies,
	tasks,
	Thing,
	things,
	twins,
	Work,
	Writer,
	writerTasks
} from "#test/support/agreement/workload-schema.ts"
