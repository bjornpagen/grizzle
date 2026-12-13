import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How the drafts that remove an installation's live source and add it again are migrated: in one apply, the case the
 * runner's reading of the replication right branches on (adapter/migrate/live.ts grantReplicationRight), or each in an
 * apply of its own.
 */
export const applies = dictionary(["one apply", "two applies"] as const)
