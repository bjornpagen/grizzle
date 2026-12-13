/**
 * @bjornpagen/grizzle/mcp, read as gMcp: a login's MCP door over HTTP. mcpHandler builds a fetch-style handler from the
 * served login a configuration lists through its door (mcp(login, declaration)) and the catalogue `grizzle generate`
 * wrote beside its served file, `mcp/<login>.json`.
 */
export { type McpConfig, type McpConfigFault, McpConfigRefused, mcpHandler } from "#mcp/handler.ts"
