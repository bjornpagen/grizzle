# Verdicts: w-family-rest
Status: exhausted (Neon v2 returned nothing: one `length` attempt, $0.00; no v3) | Cost: $0.00
Neon answers used: none. All answers and findings below are the verifier's own, read against
/home/bjorn/.cache/grizzle/N-CUTOVER (fb02f4a4): write/family/scan.ts, keyset.ts, nesting.ts, written.ts.

## Questions

| Q | Answer | Mechanism |
|---|--------|-----------|
| 1 | Holds | A relation is a member of at most one sequence (analysis/theory/fill.ts; runtime/write/nesting.ts), so nesting.ts nestingOf reaches each family once, at one position. The SQL side matches members to owners only by group equalities: scan.ts windows PARTITION BY the member's group columns (scanGroup, from family.group) and order by slot; written.ts seedOf probes each group's seed at (group fields, first-1); keyset.ts `group` hops bind each member group field to its owner field (bindings, heldAmong). No path pairs a member with an owner other than through family.group. |
| 2 | Holds | Every SQL set of rows keyed in this slice is deduplicated at the key: keysetOf/rowKeysetOf are SELECT DISTINCT or UNION; keysetWhere/rowsWhere/flaggedRows are one GROUP BY over key (and tid); mergedSources one GROUP BY over the key, each cell the first value by source tag (firstOfTags). Host-side, a nested row is held once per key (runtime/write/nesting.ts `known.get(row.keyed)` / AtKey.held), its key keyedOf, the primary key without stamped fields, which every row of a call holds alike. Appended slots are kept + row_number() - 1 per group, distinct. (Not covered here: whether each MergedSource's caller honours "at most one held row reaches a stored row", which removals.ts/copies.ts own.) |
| 3 | Holds | A keyset's columns are its access path's fields (accessFields), and every hop from it (atKeyset, keyedAt, keysetAmong) binds that same relation's fields, read back by field name (keysetColumn); `group` hops read hop.family.member only. tagged/allAndNone combine keysets of one access path. seamRows joins stored members to their group's row by every group field plus the seam slot, trees' roots excluded (seamParts `members`). |

## Findings

| # | Finding | Location | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|----------|---------|----------|------------------|-------------|
| own-1 | A group drawn from past slot 0 whose seed probe finds no stored member is dropped from the scan (seededFrom inner-joins the seed), so its appended members would be lost silently | scan.ts :: scanOf (seededFrom); written.ts :: seedOf | DISPROVED | data | The only stored-start caller, additions.ts appendScan, takes `first` = groups.kept, the stored last member's slot + 1 read by a probe of that very member (additions.ts storedKept/keptAt, ~1622-1645), in the same statement snapshot as seedOf's probe at kept - 1: the seed exists whenever first > 0. Groups at first 0 take the base arm. | Drop |
| own-2 | nestingOf's layouts are keyed by relation name, so a relation reached at two positions would take the first's layout | nesting.ts :: nestingOf (`layouts`) | DISPROVED | data | A relation is a member of at most one sequence (analysis/theory/fill.ts:721, ir/family.ts:209), the fill order admits no cycle but a tree's own, so each member relation has one position. | Drop |
| own-3 | keyedOf drops stamped (place) fields from the rows' key, so two rows of one call under one child meet at one key and one is lost or refused | nesting.ts :: keyedOf | DISPROVED | refusal | By design: a place stamps one value for every row of a call in its group (ir/instant.ts PlaceHead), so two such rows are the same key in the stored relation too; the runtime holds them as one fact or refuses a conflicting pair (runtime/write/nesting.ts AtKey.held). | Drop |

No PROVED findings; no alerts.
Noted out of slice (for w-family-additions / w-family-removals): seamUpdate relies on no other CTE of the same statement updating a seam member (PostgreSQL applies one of two updates of a row); recountUpdate's updateWithCopies excludes recounted families for that reason. Whether every MergedSource's arm reaches each stored row from at most one held row is the callers' (removals.ts mergedWrite, copies.ts copyWrites) to hold.
