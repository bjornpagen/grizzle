/**
 * The names an MCP door reserves among its login's programs (program/workload/mcp.ts): the tool it reads its resources
 * by, and the program its admission read is served as. No program of a door's login takes either, so the door's
 * catalogue (live/catalogue.ts) and its handler (packages/grizzle mcp) tell each apart from the login's tools by its name.
 */

/** The name of the tool a door reads its resources by. */
export const readResourceTool = "read_resource"

/** The name of the program a door's admission read is served as. */
export const admissionProgram = "admission"
