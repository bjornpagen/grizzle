/**
 * README.md's ./src/installations.ts, checked: test/types/examples/blocks.test.ts holds each line of its block here, in
 * order. Its "./schema.ts" is the README's program (fixtures/readme.ts), whose configuration imports this module, so
 * Blog and Web are declared by their types, an import cycle the README's own layout, its configuration a module apart
 * from its schema, never has. Typechecked, never executed.
 */
import type { Blog as BlogSchema, Web as WebLogin } from "#test/types/examples/fixtures/readme.ts"

declare const Blog: typeof BlogSchema
declare const Web: typeof WebLogin

export const schemas = [Blog] as const
export const logins = [Web] as const
