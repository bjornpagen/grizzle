/** The grizzle tier's installations (grizzle.config.ts): world.ts's schema and its login. */
import { Items, Server } from "#test/grizzle/world.ts"

export const schemas = [Items] as const
export const logins = [Server] as const
