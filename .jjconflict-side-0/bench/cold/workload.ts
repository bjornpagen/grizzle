import { login } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { type WorkNamed, workReads, workWorlds } from "#test/support/fixtures/api/work.ts"

/**
 * The cold bench's login over the Work fixture named `installed`: `server`, holding Work's reader and writer, whose
 * workload serves the reader the four reads the database series measures. `grizzle generate` would commit its served
 * file; the bench compiles it in process with the same compile (bench/cold/run.ts), and the probe serves it as an
 * application does, by its type alone (ColdLogin).
 */
export const coldLogin = (installed: WorkNamed<string>) => {
	const { reader, writer } = workWorlds(installed)
	const reads = workReads(installed)
	return login(installed, "server", [reader, writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(reader, {
				automaticTasksFor: reads.automaticTasksFor,
				automaticBudgetFor: reads.automaticBudgetFor,
				taskCards: reads.taskCards,
				largestPerAccount: reads.largestPerAccount
			})
		]
	})
}

/** The cold bench's login, as the probe serves its file: a type alone, no schema module evaluated. */
type ColdLogin = ReturnType<typeof coldLogin>

/**
 * The type of a configuration that lists the cold bench's login alone, as an application's served module reads its
 * configuration's (`import type config`): the probe serves its file by servedLogin<ColdConfig, "server">.
 */
export type ColdConfig = {
	readonly installations: {
		readonly cold: () => Promise<{ readonly logins: readonly [ColdLogin] }>
	}
}
