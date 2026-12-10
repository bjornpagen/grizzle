# Verdicts: mig-role-reach

Status: exhausted (Neon v2 and v3 returned no answer; reviewed and verified by NCUT-b03 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | servedReaches walks every ChangeSet variant's ServableWrite.reach (carrier fills, read-backs, admission included) and every read's statements (readReachOf, pageStatements); sql/reach.ts ReachOf collects every functionRef/objectName/typeRef the Transform visits, ContextColumn.judged now among them (fb02f4a4). No grizzle statement names a domain inside a text literal (pg_input_is_valid is used only on pg_catalog.jsonb). |
| 2 | Holds | domain CHECK constants are reached through the reach's types (InstallBuilder.domainsNamed) and each domain's base chain; CHECK, generated, default and index expressions of written tables through evaluatedOn; policies and views as roots; triggers and judges are SECURITY DEFINER; closed constants, zone names and library functions are granted to every role; declared functions cannot stand in a check, domain or generated field (Refused) and are granted by RoleCall. Residual seen, not proven: a copy-closure member's own table expressions (copyGrants relations are not in roleExecutes' `written`), which today call only constants every role already holds. |
| 3 | Holds | addLogin joins only the RoleReach rows of its own login and role (c.login === login.name && c.role === role), and RoleCall likewise; whole views are granted only to roles holding the relation whole. |

## Findings

None: every question holds (above).
