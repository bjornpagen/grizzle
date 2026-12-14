/** The grizzle tier's installation (grizzle.config.ts, key `items`): world.ts's schema and its login. */
import { Items, Server } from "#test/grizzle/world.ts"

export const schema = Items
export const logins = [Server] as const
