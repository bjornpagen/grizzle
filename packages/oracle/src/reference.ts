import type { Consumer } from "#oracle/corpus.ts"

/**
 * The reference: main's frozen TypeScript compiler, at the commit `next` branched from, every tier's verdict read
 * against it. It moves to F, the feature-frozen pin, when F is named, and only by a commit that says so.
 */
export const referenceCommit = "79640e5b4c4451853a5715d0f8ec1f7b800b8b71"

/**
 * The stores the oracle lays commits out of: the machine's local hubs (~/.local/var/hub/<name>.git), which hold every
 * commit pushed to each consumer's main, so no consumer's checkout is ever read.
 */
export const hubOf = (home: string, name: Consumer["consumer"]): string =>
	`${home}/.local/var/hub/${name}.git`
