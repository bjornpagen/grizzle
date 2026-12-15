import { Array as Arr } from "effect"
import {
	type Admission,
	admissionOf,
	type Ladder,
	type Program,
	type RootKind,
	rootedOf,
	type Runs,
	type TaskKind,
	spawn,
	taskOf
} from "#program.ts"
import { QTI_SYNC } from "#workloads/qti-sync.ts"
import { TIMEBACK_DAILY } from "#workloads/timeback.ts"

/** W4's limits, each the test's input: how a view's build runs. */
export type GoldLimits = Readonly<{ lease: number; ladder: Ladder }>

/** One Gold run: its key (a schedule's day or a press of the button), its views in order, and the view that fails. */
export type Refresh = Readonly<{
	key: string
	views: number
	build: Readonly<{ _tag: "Complete" }> | Readonly<{ _tag: "Fails"; view: number }>
}>

/** One view's build: its run and its position in the chain. */
type View = Readonly<{ refresh: Refresh; view: number }>

/**
 * W4, edullm's Gold refresh, as a den program: a singleton root, admitted by its schedule or the operator's button only
 * while no Timeback or QTI task is pending (its precondition), builds one view per task, each naming the next, so a
 * failed view stops the run (a failed task spawns nothing); its finish swaps the generation in only once every view
 * was built.
 */
export const goldOf = (
	limits: GoldLimits
): Readonly<{ program: Program; admit: (refresh: Refresh) => Admission }> => {
	const runs: Runs = { lease: limits.lease, holds: [], ladder: limits.ladder }

	const Build: TaskKind<View, number, number> = {
		name: "GoldView",
		runs,
		input: (view) => ({ refresh: view.refresh.key, view: view.view }),
		output: (view) => view,
		error: (view) => view,
		reads: () => [],
		body: (view) =>
			view.refresh.build._tag === "Fails" && view.refresh.build.view === view.view
				? { _tag: "Failure", error: view.view }
				: {
						_tag: "Output",
						output: view.view,
						writes: [
							{ relation: "gold_next", key: `${view.refresh.key}:${view.view}`, value: view.view }
						]
					},
		edges: () => [
			spawn("next", Build, (view: View) =>
				view.view + 1 < view.refresh.views ? [{ refresh: view.refresh, view: view.view + 1 }] : []
			)
		]
	}

	const GoldRefresh: RootKind<Refresh, boolean, never> = {
		name: "GoldRefresh",
		trigger: { _tag: "Operator" },
		from: { _tag: "Given", heading: "GoldRefreshInput" },
		precondition: { _tag: "Idle", query: { _tag: "Pending", roots: [TIMEBACK_DAILY, QTI_SYNC] } },
		window: { _tag: "Always" },
		exclusive: { _tag: "Exclusive", key: () => "gold" },
		taskGroup: {
			name: "GoldRefresh",
			input: (refresh) => ({ key: refresh.key, views: refresh.views }),
			start: (refresh) => [taskOf(Build, { refresh, view: 0 })],
			finish: {
				runs,
				output: (swapped) => swapped,
				error: () => false,
				body: (refresh, children) => {
					const swapped =
						children.length === refresh.views &&
						Arr.every(children, (child) => child._tag === "Done")
					return {
						_tag: "Output",
						output: swapped,
						writes: swapped ? [{ relation: "gold", key: "generation", value: refresh.key }] : []
					}
				}
			}
		}
	}

	return {
		program: { name: "gold", resources: [], roots: [rootedOf(GoldRefresh)] },
		admit: (refresh) => admissionOf(GoldRefresh, refresh.key, refresh)
	}
}
