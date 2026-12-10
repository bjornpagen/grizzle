import { dictionary } from "@bjornpagen/testing/dictionary"
import { attempts } from "#test/pg/served/sealed-claims.fixtures.ts"

/** Every attempt of a sealed session's SQL on its claims, the lawful insert among them. */
export const claimAttempts = dictionary(attempts)
