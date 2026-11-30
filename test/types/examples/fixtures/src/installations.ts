/**
 * The README's ./src/installations.ts: its program's schema and login, the module its configuration imports when a
 * command compiles them (fixtures/readme.ts), declared by their types alone. Typechecked, never executed.
 */
import type { Blog, Web } from "#test/types/examples/fixtures/readme.ts"

export declare const schemas: readonly [typeof Blog]
export declare const logins: readonly [typeof Web]
