# ALERT w-adapter-apply#own-1 [data]

**Title:** A call drawn in shares returns a read-back over only its last share's delta: every share's family statement overwrites the carried delta's carrier.

**Location:** packages/grizzle/src/adapter/apply/run.ts :: drawnCall (and runWriteShares); engine write/program/decide.ts :: shareDrawOf; write/carriers/carriers.ts :: carrierStash (set_config overwrite); write/program/compile.ts :: ridingFamily (carried stash).

**Trigger:** a drawable write (members insert, one stratum, no relation parameter) whose family additions statement makes a delta side (a stamped owner's added side) that a read-back placed after the last stratum carries (write/schedule/plan.ts placeReadBacks `after`: the read-back also reads state the family statement writes, e.g. the owner itself), applied with facts past writeBatching.bytes (1 MiB). drawnCall only refuses sharing for a *riding* read-back; a *sent* read-back is allowed. Each share sends the family statement again (sendsAlone skips familyWrite), and its carriedStash is `set_config(carrier, array_agg(...), true)`, which replaces the previous share's rows, so the closing read-back reads the last share's delta alone.

**Evidence (run at fb02f4a4, workspace NCUT-b08):** probe test (Owner(g,h,s place,x,body str.bytes(512),ms drawn) keyed (g,h,s), M1 ordered at ms; ChangeSet insert(Owner,[]).read("written", d.added(Owner) joined to Owner state)), served and called with 4000 owners of 400-byte bodies: outcome accepted, the table holds 4000 Owner rows, the read-back `written` returned 1652 rows ("AssertionError: read-back rows 1652 vs stored [["4000"]]"). The same probe with 100 owners (one share, whole bind) returns all 100.

**Severity:** data — a committed write returns a wrong read-back value (rows silently missing) to the caller.

**Witness sketch:** the probe above as a pg property (test/pg/write/streamed or carried-reads): a shared call (facts > 1 MiB) whose read-back after the last stratum reads a delta carried out of a family statement; assert the read-back holds every added row. Red at main.

**Fix (hard cutover):** decide sharing at compile: shareDrawOf returns `unshared` for a write whose plan carries any delta side or has any riding read-back (WritePlan `carried` non-empty / riders), so the adapter's runtime riding check in drawnCall is deleted and no shared draw can coexist with a per-statement carrier.
