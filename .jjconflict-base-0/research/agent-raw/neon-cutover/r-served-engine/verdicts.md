# Verdicts: r-served-engine
Status: stop (v2 done) | Neon answers used: v2 | Cost: $0.91

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | The slice writes and reads the served artifact, not requests: served/json.ts carries every value JSON cannot hold exactly (bigint ~n:, NaN/Infinity/-0 ~f: via core/canonical.ts floatSpecialNameOf, Numeric/Money/vector canonical payloads, '~' strings escaped '~~'). Request decoding is live/wire.ts (outside the slice): int8, numeric and money are JSON strings (bigIntegerOf, numericOf), so no float rounding. |
| 2 | Holds | ServedWriter/ServedReader round-trip each value by its tag; -0 is written as ~f:-0, never JSON 0. Result-row encoding is outside the slice (codec/read.ts, live/wire.ts), checked under r-codec. |
| 3 | Holds | A role's members are its ServedRoleForm's; each Db transaction's prologue enters held.role.installed (adapter/db/served.ts servedContext -> prologueOf), SET local to the transaction. Prepared names are SHA-256 of the text (core/prepared.ts), so two roles share a name only for one text, whose privileges PostgreSQL checks at each execution under the role then current. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| neon-A1 | servedMatchers omits patterns of role contexts and page headings | DISPROVED | other | `packages/engine/src/served/matchers.ts :: servedMatchers`: No host code judges a context's or page heading's pattern. adapter/db/claims.ts: a refined claim is judged by PostgreSQL, every statement casting it to its domain; a page anchor is written by scalarCodec(...).encode (adapter/page/window.ts boundaryOf), and codec/scalar.ts states the library evaluates no domain predicate or regex on the host, the placeholder cast to the domain. The MatcherTable is read only by loadWrite's evaluator and witness (served/matchers.ts variantPatterns), whose patterns it collects. | Drop |
| neon-A2 | rosterOf accepts a '~roster:' payload without ':' (lastIndexOf -1), naming a roster by the payload less its last character | PROVED | other | `packages/engine/src/served/json.ts :: rosterOf`: rosterOf: at = payload.lastIndexOf(':') = -1 -> name = payload.slice(0,-1), digest = payload.slice(0). '~roster:abc' revives roster 'ab' with digest 'abc' if the file holds codes of 'ab'. Reachable only by a hand-edited served file: grizzle check holds every committed file byte-equal to the compile, and every Db transaction's snapshot guard holds the fingerprint. | Record |
| neon-A3 | ServedReader.value takes a record whose '~map'/'~set'/'~a' member is no list as a plain record, and ignores keys beside the markers | PROVED | other | `packages/engine/src/served/json.ts :: ServedReader.value`: ownMember(record, mapKey) not a list falls through; with no '~' member the record is returned as is, its '~map' key a member; a record holding '~map' beside other keys revives the Map and drops them. The writer never writes these (ServedWriter.record refuses '~' keys), so only an edited file reaches it. | Record |
| neon-A4 | fileRoles does not check each role's members is a list; a role without one throws TypeError in servedDifference / loadRole | PROVED | other | `packages/engine/src/served/json.ts :: fileRoles; served/difference.ts :: roleParted`: fileRoles checks only each role is a record with a unique name; roleParted destructures members and firstParted indexes theirs[i] (TypeError on undefined); adapter/served/load.ts loadRole iterates role.members. grizzle check on a hand-edited committed file then fails with a TypeError, not 'which does not read as a served file'. | Record |

### neon-A2: rosterOf accepts a '~roster:' payload without ':' (lastIndexOf -1), naming a roster by the payload less its last character

- Severity: other
- Evidence and trigger: rosterOf: at = payload.lastIndexOf(':') = -1 -> name = payload.slice(0,-1), digest = payload.slice(0). '~roster:abc' revives roster 'ab' with digest 'abc' if the file holds codes of 'ab'. Reachable only by a hand-edited served file: grizzle check holds every committed file byte-equal to the compile, and every Db transaction's snapshot guard holds the fingerprint.
- Proposed fix: Parse a roster payload once into its name and its digest by the digest's own grammar (fixed length, alphabet) and refuse as unread otherwise; rangeOp's payload through the same split. Deletes the lastIndexOf slicing.
- Files: packages/engine/src/served/json.ts
- Witness sketch: test/unit/served: servedFile of a generated file with one '~roster:<name>:<digest>' rewritten '~roster:<name>x' refuses MalformedArtifact; red at main (it loads).

### neon-A3: ServedReader.value takes a record whose '~map'/'~set'/'~a' member is no list as a plain record, and ignores keys beside the markers

- Severity: other
- Evidence and trigger: ownMember(record, mapKey) not a list falls through; with no '~' member the record is returned as is, its '~map' key a member; a record holding '~map' beside other keys revives the Map and drops them. The writer never writes these (ServedWriter.record refuses '~' keys), so only an edited file reaches it.
- Proposed fix: Read a marker record by its exact shape (one marker key and its list, or '~a' with '~'), refusing unread on any other own key; one dispatch on the marker, no fall-through.
- Files: packages/engine/src/served/json.ts
- Witness sketch: servedFile of a file with a member {"~map": 1} or {"~set": [], "x": 1} refuses MalformedArtifact; red at main.

### neon-A4: fileRoles does not check each role's members is a list; a role without one throws TypeError in servedDifference / loadRole

- Severity: other
- Evidence and trigger: fileRoles checks only each role is a record with a unique name; roleParted destructures members and firstParted indexes theirs[i] (TypeError on undefined); adapter/served/load.ts loadRole iterates role.members. grizzle check on a hand-edited committed file then fails with a TypeError, not 'which does not read as a served file'.
- Proposed fix: fileRoles reads each role's members as a list of records under unique names (the frame every reader relies on), refusing unread; difference.ts and load.ts then read a checked frame.
- Files: packages/engine/src/served/json.ts
- Witness sketch: servedDifference(own, committed with roles[0].members deleted) returns {kind: 'unread'}; red at main (throws TypeError).
