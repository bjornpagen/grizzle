import { textOf } from "#datum.ts"

/**
 * A root's key: its kind and the idempotency key its trigger gave. A second admission under the key of a live root is
 * no change, and a retired key never recurs (grizzle's RETIRE): a trigger names each run by a key of its own, such as
 * the period a schedule fired for.
 */
export type RootKey = Readonly<{ kind: string; key: string }>

/**
 * A task group's identity, derived from where it was opened, so a re-run opens it under the same key: a root's task group by its
 * root's key; a task group its parent task group's start opened, by that task group and the child's ordinal; a task group a task's edge
 * opened, by the task, the edge and the ordinal of the input among those the edge returned.
 */
export type TaskGroupId =
	| Readonly<{ _tag: "RootTaskGroup"; root: RootKey }>
	| Readonly<{ _tag: "StartTaskGroup"; taskGroup: TaskGroupId; ordinal: number }>
	| Readonly<{ _tag: "EdgeTaskGroup"; by: TaskId; edge: string; ordinal: number }>

/**
 * A task's identity, derived the same way: a task group's start child by the task group and its ordinal; a spawned task by its
 * parent task, the edge and its ordinal; a task group's finish by its task group alone, so a task group has one finish.
 */
export type TaskId =
	| Readonly<{ _tag: "StartTask"; taskGroup: TaskGroupId; ordinal: number }>
	| Readonly<{ _tag: "EdgeTask"; by: TaskId; edge: string; ordinal: number }>
	| Readonly<{ _tag: "FinishTask"; taskGroup: TaskGroupId }>

/** A root key's canonical text: `<kind>(<key>)`, the key quoted as a datum. */
export const rootText = (root: RootKey): string => `${root.kind}(${textOf(root.key)})`

/**
 * A task group's canonical text, the key the model files it under and a trace prints: the path from its root, `/` before
 * each segment. A task group a start opened is `<task group>/start[<n>]`, one an edge opened `<task>/<edge>[<n>]`.
 */
export const taskGroupText = (taskGroup: TaskGroupId): string => {
	switch (taskGroup._tag) {
		case "RootTaskGroup":
			return rootText(taskGroup.root)
		case "StartTaskGroup":
			return `${taskGroupText(taskGroup.taskGroup)}/start[${taskGroup.ordinal}]`
		case "EdgeTaskGroup":
			return `${taskText(taskGroup.by)}/${taskGroup.edge}[${taskGroup.ordinal}]`
	}
}

/**
 * A task's canonical text: `<task group>/start#<n>`, `<task>/<edge>#<n>` and `<task group>/finish`. A task's `#` and a task group's
 * `[ ]` keep the two kinds apart where one edge could name both.
 */
export const taskText = (task: TaskId): string => {
	switch (task._tag) {
		case "StartTask":
			return `${taskGroupText(task.taskGroup)}/start#${task.ordinal}`
		case "EdgeTask":
			return `${taskText(task.by)}/${task.edge}#${task.ordinal}`
		case "FinishTask":
			return `${taskGroupText(task.taskGroup)}/finish`
	}
}

/** The root a task group belongs to, the end of its chain of owners. */
export const rootOfTaskGroup = (taskGroup: TaskGroupId): RootKey => {
	switch (taskGroup._tag) {
		case "RootTaskGroup":
			return taskGroup.root
		case "StartTaskGroup":
			return rootOfTaskGroup(taskGroup.taskGroup)
		case "EdgeTaskGroup":
			return rootOfTask(taskGroup.by)
	}
}

/** The root a task belongs to. */
export const rootOfTask = (task: TaskId): RootKey => {
	switch (task._tag) {
		case "StartTask":
		case "FinishTask":
			return rootOfTaskGroup(task.taskGroup)
		case "EdgeTask":
			return rootOfTask(task.by)
	}
}
