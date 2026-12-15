import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { checkInvariants, type Noticed } from "#invariants.fixtures.ts"
import { scenarioGen } from "#scenarios.ts"

/**
 * den's invariants over generated programs: pending tasks move, one result each, task groups finish once after their children,
 * seats are exact, exclusive runs never overlap, preconditions hold, re-runs change nothing, stale drains, nothing is
 * fire-and-forget, windows hold census ticks and a re-rung wake is delivered. Each kill breaks one decision of the
 * model or the platform the way a real slip would, and some invariant catches it.
 */
export const generatedProgramsPreserveDenInvariants = property.explore(
	scenarioGen((shape) => shape, []),
	{
		needs: {},
		situations: [
			"claimed",
			"reclaimed",
			"retried",
			"waited",
			"exhausted",
			"failed",
			"stale",
			"late-accepted",
			"late-lost",
			"rerun-commit",
			"full",
			"behind",
			"early",
			"closed",
			"paused",
			"read",
			"finished",
			"held",
			"blocked",
			"retired",
			"readmitted-retired",
			"continued",
			"rang",
			"relayed",
			"timer",
			"handover",
			"replayed",
			"redelivered",
			"deduplicated",
			"refused-declaration"
		] satisfies ReadonlyArray<Reached<Noticed>>,
		check: (_, c: Case<Noticed>) => (scenario) => checkInvariants(scenario, c),
		oracle: {
			kind: "specification",
			name: "den's invariants (properties.ts), checked over the trace a simulated run commits"
		},
		budget: { floor: 500, steered: 400 },
		kept: [],
		kills: [
			{
				file: "packages/den-model/src/simulator.ts",
				original:
					"\t\tArr.forEach(commands.standings.eligibleAt(world.state, world.now), (row) =>\n",
				replacement:
					'\t\tArr.forEach(Arr.filter(commands.standings.eligibleAt(world.state, world.now), (row) => row.phase._tag === "Due"), (row) =>\n',
				why: "The census rings only tasks due by their own tick and forgets a claim whose lease ran out: a holder that died after its claim leaves its task held, and nothing rings it again (no-stall)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: "\t\t\treturn spent >= ladder.attempts\n",
				replacement: "\t\t\treturn false\n",
				why: "The ladder never ends a task: one that retries every time retries for ever (no-stall)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: '\t\t\treturn isLanded(row.phase.ending, attempt, reported) ? "rerun" : "lost"\n',
				replacement: '\t\t\treturn "open"\n',
				why: "The commit is fenced on its claim alone and blind to a result already there: a task a commit already ended takes a second result from a holder whose answer was lost (one-result)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original:
					'\t\t\t\t\t\tcase "lost":\n\t\t\t\t\t\t\treturn decided(tx, at, command, "lost")\n',
				replacement:
					'\t\t\t\t\t\tcase "lost":\n\t\t\t\t\t\t\tif (reported._tag === "Output") { Arr.forEach(reported.writes, (write) => tx.emit(plain({ _tag: "Wrote", writer: { _tag: "Task", task: row.id }, write, at }))) }\n\t\t\t\t\t\t\treturn decided(tx, at, command, "lost")\n',
				why: "A lost commit still lands its writes, as a loader transaction outside the fence would (one-result)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: "\tif (HashSet.has(state.retired, text)) {\n",
				replacement: "\tif (false) {\n",
				why: "Retired keys recur: a root admitted again under one starts a new graph under the same derived keys, whose claims count from 0 again, and a holder of the retired graph passes for the new graph's claim of the same number, the hole grizzle's RETIRE closes (one-result)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original:
					'\t\tcase "TaskGroup":\n\t\t\treturn state.taskGroups.pipe(\n\t\t\t\tHashMap.get(child.text),\n\t\t\t\tOption.exists((row) => row.ending !== "Running")\n\t\t\t)\n',
				replacement: '\t\tcase "TaskGroup":\n\t\t\treturn true\n',
				why: "A task group counts only its tasks as children, so it finishes while a child task group still runs (task-group-once)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original:
					'\tArr.isReadonlyArrayEmpty(taskGroup.finishes)\n\t\t? Option.some({ _tag: "FinishTask", taskGroup: taskGroup.id })\n\t\t: Option.none()\n',
				replacement:
					'\tOption.some({ _tag: "EdgeTask", by: { _tag: "FinishTask", taskGroup: taskGroup.id }, edge: "again", ordinal: taskGroup.finishes.length })\n',
				why: "A task group's finish is no key contention: each time the task group is seen complete it gets another finish (task-group-once)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: "const leaseLapsed = (until: number, at: number): boolean => until <= at\n",
				replacement:
					"const leaseLapsed = (until: number, at: number): boolean => until <= at + 1\n",
				why: "A claim's lease counts as run out one tick before its end, so its seats are free while its holder may still run up to its deadline: another claim takes the seat from a live holder (seats)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: '\t\t\t\t\t\t\t"Finish",\n\t\t\t\t\t\t\tat\n\t\t\t\t\t\t)\n',
				replacement:
					'\t\t\t\t\t\t\t"Finish",\n\t\t\t\t\t\t\tat\n\t\t\t\t\t\t)\n\t\t\t\t\t\tunseatTaskGroup(tx, taskGroup, at)\n',
				why: "A task group gives back its exclusivity seat once its finish is spawned, not once it finishes: the next run of its key is admitted while the finish, which moves the cursor, still runs (exclusive)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original:
					"\t\t\t\t\tOption.isNone(endingOf(row)) && Arr.contains(query.roots, row.rooted.kind)\n",
				replacement:
					'\t\t\t\t\trow.phase._tag === "Due" && Arr.contains(query.roots, row.rooted.kind)\n',
				why: "A Pending read counts only the tasks due and forgets those a claim holds: a precondition admits its root while a task it names runs (precondition)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: 'if (query._tag === "Rows") {',
				replacement: 'if (query._tag === "Rows" || query._tag === "Row") {',
				why: "A keyed read ignores its key and returns its whole relation: a task reads every row as its own (reads)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: "\t\t\t\tconst ordinal = item.ordinal\n",
				replacement: "\t\t\t\tconst ordinal = item.ordinal + HashMap.size(tx.state().tasks)\n",
				why: "A child's ordinal is the model's count of tasks, not its position in its edge's output: its identity is not derived, so a commit made again lands its children again under new keys (rerun)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original:
					"const serves = (caller: number, current: number): boolean => caller === current\n",
				replacement: "const serves = (caller: number, current: number): boolean => true\n",
				why: "The model serves every deployment: an old deployment keeps claiming and committing after a new one is current (stale-drains)."
			},
			{
				file: "packages/den-model/src/simulator.ts",
				original: '\t\tnote("stale")\n\t\texit(worker)\n\t}\n',
				replacement:
					'\t\tnote("stale")\n\t\texit(worker)\n\t\tsend({ task: worker.message.task, attempt: 0, cause: { _tag: "Continuation", worker: worker.id }, deployment: worker.deployment, deliverAt: 0 }, noFaults)\n\t}\n',
				why: "A worker answered stale rings on before it exits, pinned to its own deployment: the old deployment keeps waking itself and never drains (stale-drains)."
			},
			{
				file: "packages/den-model/src/simulator.ts",
				original:
					'const keyOf = (send: Send): string => Arr.join([causeText(send.cause), taskText(send.task)], ":")\n',
				replacement:
					'const keyOf = (send: Send): string => Arr.join([taskText(send.task), String(send.attempt)], ":")\n',
				why: "Every ring is keyed by its task and attempt, not its cause: a delivery that ends without claiming spent the key, and every later ring of that attempt, the census's included, is dropped as a duplicate for the transport's whole window, so the task waits on it (rewake, no-stall)."
			},
			{
				file: "packages/den-model/src/commands.ts",
				original: 'Option.exists((taskGroup) => taskGroup.ending !== "Running")',
				replacement: "Option.exists((taskGroup) => complete(taskGroup, state))",
				why: "A root is retired once every child of its task group ended, before its finish ran: the finish runs with no graph to join it, fire-and-forget (owned)."
			},
			{
				file: "packages/den-model/src/search.ts",
				original:
					"\tArr.every(windowsOf(program), (window) => window.closes - window.opens >= census)\n",
				replacement:
					"\tArr.every(windowsOf(program), (window) => window.closes - window.opens >= census - 1)\n",
				why: "The declaration check of a window is off by one: a window open one tick shorter than the census's period is admitted, and some of its spans fall between two ticks (window-tick)."
			}
		]
	}
)
