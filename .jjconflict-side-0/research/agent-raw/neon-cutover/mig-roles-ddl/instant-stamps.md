# Can an instant (clock) stamp function, called directly, stamp another unit's key? (NC-HEAD-GRANT, 2026-12-10)

Yes, by reading the code at main 07a5d10d (physical/ddl/stamps.ts stampFunction): the function is SECURITY DEFINER,
takes the key arrays (`__children_*`) and the clock reading (`__clock` bigint) from its caller, checks nothing about
them, and upserts `at = greatest(__clock, h + 1)` (the same transaction's stamp kept). A role holding EXECUTE (every
role that may INSERT into any clock relation of the scope) can, in its own transaction:

- stamp any key, another learner's included, advancing that key's head by one per transaction: harmless on its own
  (instants are not dense; a lawful writer's next instant is still greatest(now, h + 1), and one microsecond per
  transaction never runs ahead of real time);
- pass any `__clock`, e.g. near the top of the reading range: the key's head jumps there, and every later lawful
  stamp at that key is greatest(clock, h + 1), far in the future or out of timestamptz's range, so that learner's
  clocked writes carry wrong instants or are refused for good. That is the harmful half, same class as own-2.

Places (own-1, own-2): fixed by construction in NC-HEAD-GRANT's change: a place is derived from its group's stored
places under the head's lock (coalesce(max) + 1, the call's own transaction's kept while its row stands), so a direct
stamp stores nothing a later insert reads, no group's head is ever deleted, and no role holds any privilege on a head
table. Clocks are not derivable that way (a deleted row leaves its scope's head where it was), so the clock half needs
its own construction; see the lane's report.
