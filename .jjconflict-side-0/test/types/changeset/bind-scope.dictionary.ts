import { dictionary } from "@bjornpagen/testing/dictionary"
import { bindScopeBoxItems } from "#test/types/changeset/bind-scope.ts"

/** The box: every way the parameter of a query ChangeSet.bind binds a relation parameter to meets the bindings. */
export const bindScopeBox = dictionary(bindScopeBoxItems)
