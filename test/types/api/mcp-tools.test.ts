/**
 * An MCP door's tools at the type level (test/types/api/mcp-tools.ts): over every tools record a door's declaration
 * states, held in a const variable, mcp(login, declaration) typechecks exactly when the run time reads the
 * declaration, and is refused under ToolsExact's refusal where it states a member or a tool beyond the login's, by its
 * type alone where it lacks one. Each call is a cell of the box; a batch's cells are one program, checked disarmed.
 * Oracle: readMcpDeclaration's read of the same declaration at run time.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { mcpToolsBox } from "#test/types/api/mcp-tools.dictionary.ts"
import { mcpToolsProgram } from "#test/types/api/mcp-tools.ts"

/** Over every tools record a const declaration states, the types admit exactly what the run time reads. */
export const mcpToolsOfAConstDeclaration = boxAgreement(finite(word(mcpToolsBox)), {
	box: "a const declaration's tools: as stated, a read stating an effect, a write stating a stray member, a tool naming no program, a write stating no effect, a write stating no confirmation, a write confirmed by its person's form, a tool stating no view, a program with no tool, an effect neither additive nor final",
	situations: [],
	notes: () => [],
	program: mcpToolsProgram,
	oracle: {
		kind: "second-implementation",
		name: "readMcpDeclaration's read of the same declaration at run time"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/db/mcp.ts",
			original: "\treadonly tools: Tools & ToolsExact<Tools, ToolsOf<Ws>> & MembersTyped<Tools>",
			replacement: "\treadonly tools: Tools & MembersTyped<Tools>",
			why: "A const declaration's excess members pass: a read's effect, a write's stray member and a tool naming no program typecheck, their directives unused; the program fails."
		}
	]
})
