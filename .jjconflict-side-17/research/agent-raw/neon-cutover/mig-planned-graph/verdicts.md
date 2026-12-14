# Verdicts: mig-planned-graph

Status: exhausted (Neon v2 and v3 returned no answer; reviewed and verified by NCUT-b03 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | the graph bounds pg_stat_statements entries per call (its header): it drives no migration's drop or change and no grant (grants come from physical/ddl/roles.ts, ordering from the obligations graph, privileges objects depending directly on each constant they grant). A missed edge would undercount the entry bound, a budget, not a dropped object; none found (fb02f4a4 moved its `joined` into sql/reach.ts joinedReach unchanged). |
| 2 | Holds | entries are keyed by user per pg_stat_statements; the walk starts from a role's own served statements (program/planned.ts), and objects are named by printed qualified names. |
| 3 | Holds | nodes are printed `"schema"."name"`, schema-qualified, so same-named objects of two schemas stay apart; grizzle installs no overloaded function name in one schema (constants, probes, stamps and declared functions are each uniquely named), so the arity-free name collapses nothing. |

## Findings

None: every question holds (above).
