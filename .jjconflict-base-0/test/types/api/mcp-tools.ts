import { nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { readMcpDeclaration } from "#compiler/program/workload/mcp.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, workload } from "#compiler/public/workload.ts"
import { Id } from "#test/support/ids.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The MCP-tools program: the box of tools records a door's declaration states, each declaration held in a `const`
 * variable before mcp(login, declaration) takes it, so no fresh literal's excess-member check stands in for the door's
 * own (types/db/mcp.ts ToolsOf, ToolsExact). The oracle is the run time: readMcpDeclaration reads the same declaration,
 * and a call typechecks exactly when it admits it. A refused record is refused under ToolsExact's refusal where it
 * states a member or a tool beyond the login's (a read's effect, a write's stray member, a tool naming no program), or
 * by its type alone where it lacks one (a write's effect, a program's tool) or states a value no effect is.
 */

const Account = relation("Account", { id: Id, name: str.regex("^[a-z]{1,32}$") }, ["id"])
const Note = relation("Note", { id: Id, text: str.regex("^[a-z]{1,32}$") }, ["id"])
const Work = schema("Work", [Account, Note], [])
const Agent = role(Work, "agent", wholeEntriesOf(Work), {
	writes: { Note: "insert" },
	contexts: [],
	scope: {}
})
const accounts = query(Work).rule((r) => {
	const { id, name } = v(Account, "account")
	return r.match(Account, { id, name }).find({ id, name })
})
const addNote = ChangeSet.empty(Work).insert(Note, [])
const tools = workload(Work, { accounts: answered(accounts), addNote })
const agent = login(Work, "agent_app", [Agent], {
	connections: 4,
	sla: { millis: 600_000 },
	workload: [tools]
})

/** How a cell's record is refused: by ToolsExact's refusal, or by its type alone, as the reason says. */
type Refusal = { readonly kind: "exact" } | { readonly kind: "typed"; readonly why: string }

const exact: Refusal = { kind: "exact" }

/** Each tools record a cell states: its spelling, its value, and how the types refuse it where the run time does. */
const cells = {
	stated: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "additive", confirm: { kind: "none" } } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "additive",
				confirm: { kind: "none" }
			}
		}),
		refusal: exact
	},
	readEffect: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" }, effect: "final", confirm: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final", confirm: { kind: "none" } } }',
		value: () => ({
			accounts: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "final",
				confirm: { kind: "none" }
			},
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "final",
				confirm: { kind: "none" }
			}
		}),
		refusal: exact
	},
	writeStray: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final", confirm: { kind: "none" }, note: "N" } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "final",
				confirm: { kind: "none" },
				note: "N"
			}
		}),
		refusal: exact
	},
	extraTool: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final", confirm: { kind: "none" } }, nothing: { title: "A", description: "D", ui: { kind: "none" } } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "final",
				confirm: { kind: "none" }
			},
			nothing: { title: "A", description: "D", ui: { kind: "none" } }
		}),
		refusal: exact
	},
	writeNoEffect: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, confirm: { kind: "none" } } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: { title: "A", description: "D", ui: { kind: "none" }, confirm: { kind: "none" } }
		}),
		refusal: { kind: "typed", why: "a write's tool states its effect" }
	},
	writeNoConfirm: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final" } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final" }
		}),
		refusal: { kind: "typed", why: "a write's tool states its confirmation" }
	},
	elicited: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "final", confirm: { kind: "elicit", message: "M", fields: [{ kind: "choice", name: "go", title: "G", description: "D", options: [{ value: "yes", title: "Y" }] }] } } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "final",
				confirm: {
					kind: "elicit",
					message: "M",
					fields: [
						{
							kind: "choice",
							name: "go",
							title: "G",
							description: "D",
							options: [{ value: "yes", title: "Y" }]
						}
					]
				}
			}
		}),
		refusal: exact
	},
	missingView: {
		text: '{ accounts: { title: "A", description: "D" }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "additive", confirm: { kind: "none" } } }',
		value: () => ({
			accounts: { title: "A", description: "D" },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "additive",
				confirm: { kind: "none" }
			}
		}),
		refusal: { kind: "typed", why: "every tool states its view" }
	},
	missingTool: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } } }',
		value: () => ({ accounts: { title: "A", description: "D", ui: { kind: "none" } } }),
		refusal: { kind: "typed", why: "a tool for every program" }
	},
	otherEffect: {
		text: '{ accounts: { title: "A", description: "D", ui: { kind: "none" } }, addNote: { title: "A", description: "D", ui: { kind: "none" }, effect: "maybe", confirm: { kind: "none" } } }',
		value: () => ({
			accounts: { title: "A", description: "D", ui: { kind: "none" } },
			addNote: {
				title: "A",
				description: "D",
				ui: { kind: "none" },
				effect: "maybe",
				confirm: { kind: "none" }
			}
		}),
		refusal: { kind: "typed", why: "an effect is additive or final" }
	}
} as const satisfies Readonly<
	Record<
		string,
		{ readonly text: string; readonly value: () => unknown; readonly refusal: Refusal }
	>
>

type Cell = keyof typeof cells

/** The cells of mcpToolsBox, minted as a dictionary in its door (test/types/api/mcp-tools.dictionary.ts). */
export const mcpToolsBoxItems: Arr.NonEmptyReadonlyArray<Cell> = nonEmpty(
	Rec.keys(cells),
	"a cell of the MCP-tools box"
)

/** ToolsExact's refusal (types/db/mcp.ts). */
const refusal: Refused =
	"an MCP door's tools name exactly the login's programs: a read's { title, description, ui }, a write's { title, description, effect, confirm, ui }"

/** A declaration's members but its tools, as the program and the run time state them alike. */
const membersText = `title: "T", instructions: "I", apps: "readsAndWrites", resources: { kind: "none" }, resource: { uri: "https://work.example/m/mcp", authorizationServers: ["https://clerk.work.example"], scopes: ["profile"] }, admission: answered(accounts)`

/** The run time's verdict on a cell: whether readMcpDeclaration admits its declaration. */
const admitted = (c: Cell): boolean =>
	catchCompileError(() =>
		readMcpDeclaration(agent, {
			title: "T",
			instructions: "I",
			apps: "readsAndWrites",
			resources: { kind: "none" },
			resource: {
				uri: "https://work.example/m/mcp",
				authorizationServers: ["https://clerk.work.example"],
				scopes: ["profile"]
			},
			admission: answered(accounts),
			tools: cells[c].value()
		})
	).ok

/** The directive over a cell's argument: none where the run time admits it, else its refusal's. */
const directive = (c: Cell): ReadonlyArray<string> => {
	if (admitted(c)) {
		return []
	}
	const r = cells[c].refusal
	return [
		r.kind === "exact"
			? `\t// @ts-expect-error -- refusal: ${refusal}`
			: `\t// @ts-expect-error -- refused: ${r.why}`
	]
}

/** A cell's lines: its declaration in a const variable, then mcp's call of it, under its directive. */
const cellLines = (c: Cell, index: number): ReadonlyArray<string> => [
	`// ${c}`,
	`const declaration${index} = { ${membersText}, tools: ${cells[c].text} } as const`,
	`export const c${index} = mcp(`,
	"\tagent,",
	...directive(c),
	`\tdeclaration${index}`,
	")",
	""
]

/** The program's prelude (test/support/programs/mcp-tools.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/mcp-tools.ts"))

/** The schema, role, login and reads every cell names, the batch's own. */
const header = `export const Account = relation("Account", { id: Id, name: str.regex("^[a-z]{1,32}$") }, ["id"])
export const Note = relation("Note", { id: Id, text: str.regex("^[a-z]{1,32}$") }, ["id"])
export const Work = schema("Work", [Account, Note], [])
export const Agent = role(Work, "agent", wholeEntriesOf(Work), { writes: { Note: "insert" }, contexts: [], scope: {} })
export const accounts = query(Work).rule((r) => {
	const { id, name } = v(Account, "account")
	return r.match(Account, { id, name }).find({ id, name })
})
export const addNote = ChangeSet.empty(Work).insert(Note, [])
export const tools = workload(Work, { accounts: answered(accounts), addNote })
export const agent = login(Work, "agent_app", [Agent], { connections: 4, sla: { millis: 600_000 }, workload: [tools] })
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const mcpToolsProgram = (cells: Arr.NonEmptyReadonlyArray<Cell>, entry: Entry): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/mcp-tools.ts: every tools record a const declaration states.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(header, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
