"""Round neon-cutover brief v2: the questions each slice answers (one property per question)."""

Q = {
    "c-pool": [
        "Can one pooled connection or session be leased to two callers at the same time?",
        "Can a connection return to the pool still inside a transaction, or holding a previous caller's role, session settings or claims?",
        "Can an interrupted or failed caller leak a connection or a permit, so the pool's connection budget shrinks for good?",
        "Can one flight (a write's statements) be sent to the server twice?",
        "When the server closes a connection (idle timeout, restart, termination), is the dead connection ever handed to a caller as live?",
    ],
    "w-insert": [
        "Can an insert silently skip a row the ChangeSet states (for example on a uniqueness conflict) and report the write as done?",
        "Can an insert store a row twice, or overwrite an existing row it should conflict with?",
        "Can a uniqueness conflict be reported against the wrong unique key or the wrong row?",
        "Can a stamp (the transaction's instant) differ between rows of one write, or from the database clock?",
        "Can an input row be bound to another row's values when a write inserts many rows into one relation?",
    ],
}

Q.update({
    # ---------------- migrate ----------------
    "mig-diff-1": [
        "When a relation already holds rows, can any change this part of the diff emits (a field added, retyped, renamed or removed; a key or unique changed; a relation split, merged or renamed) drop or rewrite those rows instead of carrying them?",
        "Can a step that adds or tightens a constraint (NOT NULL, CHECK, UNIQUE, a foreign key, a law) be ordered before the step that fills or carries the column it constrains?",
        "Can the diff decide two snapshots are equal (emit nothing) where the stored objects differ, or decide they differ where they are equal and emit a destructive recreate?",
        "Can a dependent object (a view, function, trigger, index, grant) be dropped and not recreated, or recreated against the old definition of what it depends on?",
    ],
    "mig-diff-2": [
        "When a relation already holds rows, can any change this part of the diff emits (a field added, retyped, renamed or removed; a key or unique changed; a relation split, merged or renamed) drop or rewrite those rows instead of carrying them?",
        "Can a step that adds or tightens a constraint (NOT NULL, CHECK, UNIQUE, a foreign key, a law) be ordered before the step that fills or carries the column it constrains?",
        "Can the diff decide two snapshots are equal (emit nothing) where the stored objects differ, or decide they differ where they are equal and emit a destructive recreate?",
        "Can a dependent object (a view, function, trigger, index, grant) be dropped and not recreated, or recreated against the old definition of what it depends on?",
    ],
    "mig-declared": [
        "Can a declared rename be applied as a drop and a create, losing the renamed object's rows?",
        "Can a data step run before the schema state it assumes exists, or after an object it reads was dropped?",
        "Can an object set aside be dropped while something installed still depends on it, or kept while a later step recreates it under the same name?",
        "Can the privileges diff leave a role holding a grant the new schema no longer gives it, or lacking one it now needs?",
    ],
    "mig-backfill": [
        "Can a backfill compute a different value for an existing row than the write path would store for the same row (a generated field, a copy, a count, a derived fact)?",
        "Can a backfill miss existing rows, or update a row twice, for example in a family, a nested relation or a relation keyed by several fields?",
        "Can a backfill run before a value it reads has itself been backfilled, or after a constraint on its column has been added?",
        "Can a backfill over a large table hold locks or memory beyond what one pass over the rows requires (for example a per-row query or an unbounded statement)?",
    ],
    "mig-render": [
        "Can the rendered SQL files of a migration state different steps, or a different order, than the planned migration?",
        "Can a name, literal or comment rendered into SQL break quoting and change a statement's meaning?",
        "Can a reviewer's edit inside a rendered folder (markers, a data step, an advised block) be lost or silently overwritten by a later generate?",
        "Can two migrations with different content get the same folder identity or fingerprint?",
    ],
    "mig-snapshot-build": [
        "Can a stored fact of the schema (a key, unique, check, family, domain, grant, derived column, generated field) be missing from or wrong in the snapshot built for it?",
        "Can two schemas that install different objects build equal snapshots, or one schema build two different snapshots on two runs?",
        "Can a fact the snapshot records about a relation's storage (its columns' types, order, collation, nullability) differ from what the installed DDL creates?",
    ],
    "mig-snapshot-read": [
        "Can a recorded snapshot be read back as a different snapshot than the one written (a field lost, defaulted or reinterpreted)?",
        "Can the check of new constraints against existing rows pass where existing rows violate them?",
        "Can the check of new constraints against existing rows refuse where no existing row violates them?",
        "Can a violation report name the wrong relation, key or row, or leak values of a relation the reader may not see?",
    ],
    "mig-ledger": [
        "Can a migration be recorded as applied when its statements did not all commit, or be applied twice?",
        "Can two migrate runs against one database at the same time both apply the same migration, or interleave two migrations?",
        "Can a migration folder edited after it was applied, or a folder removed or reordered, go unnoticed by the ledger?",
        "Can the decision of what to apply next skip a pending migration or apply one out of order?",
    ],
    "mig-apply": [
        "Can a failure in the middle of a migration (an error, a lost connection, a lock timeout) leave the database with part of a migration committed and the ledger saying otherwise?",
        "Can the apply lock be lost or not taken, so two runners apply concurrently?",
        "Can a migration's statements run under a lock that blocks served traffic for longer than the step needs, or wait without a bound?",
        "Can the runner report success when a statement failed, or failure when everything committed?",
        "Can the runner connect as a role, or with session settings, other than the ones the migration expects?",
    ],
    "mig-input-errors": [
        "Can a malformed, truncated or tampered migration folder be admitted and applied?",
        "Can a migrate failure be reported with the wrong cause, or a failure be reported as success?",
        "Can uninstall drop objects or rows outside the installation it names (another schema, another installation, shared roles)?",
    ],
    "mig-drift": [
        "Can a real difference between the installed catalog and the expected one pass undetected (a dropped or changed constraint, function body, trigger, index, column type, owner or grant)?",
        "Can an installed catalog equal to the expected one be reported as drifted (false drift that blocks a deploy)?",
        "Can objects outside the installation (another schema, an extension, PostgreSQL's own) be counted as drift, or extra objects inside it be missed?",
    ],
    "mig-admission-roles": [
        "Can an installed role or login with more privilege than declared (SUPERUSER, CREATEROLE, BYPASSRLS, REPLICATION, extra membership, ownership, extra grants) be admitted?",
        "Can a correctly installed role or login be refused at admission?",
        "Can admission read the catalog in a way another role can influence (search_path, a shadowing object, a role name collision)?",
    ],
    "mig-sign-in": [
        "Can a login's password or SCRAM verifier appear in logs, error messages, the statement text PostgreSQL records, or the catalog in clear?",
        "Can the verifier's or a login name's text break out of its quoting in the COPY or DO block and run other SQL?",
        "Can a served session act as a role, or with claims, other than the login that signed in (claims set before the role, settings surviving a reset, a role switch that can be undone by the client)?",
        "Can sign-in fail for a lawful login (an encoding, a special character, a long name) or leave the login half-created?",
    ],
    "mig-roles-ddl": [
        "Can a role be granted SELECT, INSERT, UPDATE or DELETE on a relation (or columns) its served statements do not need, in particular another role's rows?",
        "Can a role lack a grant (relation, column, sequence, function EXECUTE, type or schema USAGE) that one of its served statements needs, so the statement fails with a permission error?",
        "Can PUBLIC keep a default privilege (EXECUTE on functions, USAGE on types or schemas) that lets any login reach what the installation means to restrict?",
        "Can grants derived for one installation or schema apply to objects of another?",
    ],
    "mig-role-reach": [
        "Can a served statement of a role (a read, a write's statements, a carrier's fill, a read-back, an admission check) name a relation, type or function that is missing from the role's reach?",
        "Can a function a statement reaches only indirectly (a domain's CHECK, a generated column, a trigger, a cast) be missing from the reach, so the role lacks EXECUTE?",
        "Can a role's reach include objects that only another role's statements name?",
    ],
    "mig-planned-graph": [
        "Can the graph miss an edge from a served statement to an object it uses, so a migration drops or changes that object while the statement still uses it?",
        "Can the graph attribute a statement's object to the wrong role or installation?",
        "Can two distinct objects collapse into one node (same name in different schemas, overloaded functions)?",
    ],
    "mig-install": [
        "Can a SECURITY DEFINER function be called by a role with arguments that make it read or write rows that role may not, or run with a search_path that a role can shadow?",
        "Can an object be owned by a role that served logins can become, so a login could alter or drop it?",
        "Can the table DDL create columns whose types, constraints or defaults differ from what the runtime writes and reads?",
        "Can startup or install objects be created in a way that fails on a database that already holds the installation's rows?",
    ],
    "mig-lock-demand": [
        "Can a step's declared lock be weaker than the lock PostgreSQL actually takes for its statement (ALTER TABLE forms, index builds, constraint validation, triggers, TOAST)?",
        "Can two steps, or a step and a served write, take the same locks in opposite orders and deadlock?",
        "Can a step hold an ACCESS EXCLUSIVE lock on a table served traffic needs for a time proportional to the table's rows where a weaker or shorter form exists?",
    ],
    "mig-domains": [
        "Can a domain's or column's CHECK admit a value the runtime refuses, or refuse a value the runtime admits (text normal form, NUL, length in bytes or characters, numeric scale and precision, ranges, closed values)?",
        "Can a literal printed into DDL (a text, a numeric, an instant, a closed value) change value or break quoting?",
        "Can a constant or closed-content table installed for a domain be read, changed or bypassed by a served role?",
    ],
    # ---------------- write ----------------
    "w-frontend-1": [
        "Can a lawful ChangeSet be compiled into statements that write rows other than the ones it states (a missed member, a doubled row, a wrong key)?",
        "Can a lawful ChangeSet be refused by this compile (a member combination, a nested family, a put and a delete of related rows)?",
        "Can two members of one ChangeSet that touch the same row be compiled so one silently overrides the other?",
    ],
    "w-frontend-2": [
        "Can a lawful ChangeSet be compiled into statements that write rows other than the ones it states (a missed member, a doubled row, a wrong key)?",
        "Can a lawful ChangeSet be refused by this compile (a member combination, a nested family, a put and a delete of related rows)?",
        "Can two members of one ChangeSet that touch the same row be compiled so one silently overrides the other?",
    ],
    "w-frontend-rest": [
        "Can a scheduled statement read a stored fact before the statement of the same write that changes it, where it must read the changed value (or the reverse)?",
        "Can a refill of a derived fact read rows the same write has not yet written, and store a stale value?",
        "Can rows of one write be stamped with different instants, or an instant other than the database clock's for that transaction?",
    ],
    "w-schedule": [
        "Can a step read a carried parameter (a carrier) before the step that fills it?",
        "Can a step read rows its own stratum or a later stratum writes, where it must see them, or see them where it must not?",
        "Can a step write a relation that an earlier step's query in the same flight still reads, changing what that query returns?",
    ],
    "w-program": [
        "Can the choice between a write's variants (single statement, the general program, insert-only) pick one that writes different rows than the ChangeSet states?",
        "Can a lawful ChangeSet be refused by the program decision or admission?",
        "Can the served artifact of a write program differ from the program that was compiled (a step, parameter or carrier lost or reordered)?",
    ],
    "w-borrow": [
        "Can a write read or write rows of a unit whose advisory lock it does not hold?",
        "Can two writes take unit locks in orders that deadlock?",
        "Can a lawful write be refused by the borrow check although its locks cover every row it reads and writes?",
        "Can a lock be taken in a shared mode where the write changes the unit's rows and needs it exclusive?",
    ],
    "w-isolation-extract-1": [
        "Can a statement's read or write of stored rows be missing from the facts extracted for it (a sub-query, a trigger's effect, a carrier, a read-back, a law's probe)?",
        "Can a read or write be attributed to the wrong unit or relation, so the lock taken for it covers other rows?",
        "Can the extraction treat a read as unaffected by concurrent writes where READ COMMITTED lets another transaction change its result?",
    ],
    "w-isolation-extract-2": [
        "Can a statement's read or write of stored rows be missing from the facts extracted for it (a sub-query, a trigger's effect, a carrier, a read-back, a law's probe)?",
        "Can a read or write be attributed to the wrong unit or relation, so the lock taken for it covers other rows?",
        "Can the extraction treat a read as unaffected by concurrent writes where READ COMMITTED lets another transaction change its result?",
    ],
    "w-isolation-borrows-1": [
        "Can two concurrent lawful writes both pass this analysis and together commit rows that break a law (a uniqueness, a count, a containment, a derived fact)?",
        "Can a write be refused although no concurrent write can conflict with it?",
        "Can a key computed for a site (the unit a lock is taken under) differ from the unit the rows actually belong to?",
    ],
    "w-isolation-borrows-2": [
        "Can two concurrent lawful writes both pass this analysis and together commit rows that break a law (a uniqueness, a count, a containment, a derived fact)?",
        "Can a seal be decided (a relation or unit treated as unchanging) where a concurrent write can still change it?",
        "Can a write be refused although no concurrent write can conflict with it?",
    ],
    "w-put-delete": [
        "Can a put change rows other than the ones its key names, or change a field it does not state?",
        "Can a put lose a concurrent committed write's change (a lost update) under READ COMMITTED?",
        "Can a delete remove rows outside its unit or anchor, or leave dependent rows (members, copies, references) behind?",
        "Can a put or delete whose row does not exist be reported as done?",
    ],
    "w-family-additions": [
        "Can an added family member copy an owner's field as it was before a put of the owner in the same write?",
        "Can an added member get a position, ordinal or count that collides with or skips an existing member's?",
        "Can additions to two owners in one write be applied to the wrong owner?",
    ],
    "w-family-removals": [
        "Can removing members leave a gap, a duplicate position or a stale count in the family?",
        "Can a removal remove the wrong member, or a member of another owner?",
        "Can a removal and an addition in one write to the same family leave members out of order or with wrong copies?",
    ],
    "w-family-rest": [
        "Can a nested family's members be matched to the wrong owner when several owners are written at once?",
        "Can a member written twice in one write be stored or counted twice?",
        "Can a family's key set read members of another family or owner?",
    ],
    "w-changeset-entry": [
        "Can a precheck pass a write the database then refuses, or refuse a write the database would admit?",
        "Can a read-back return rows other than the ones the write stored (another member's, the pre-write state)?",
        "Can a refusal name the wrong cause, law or row?",
        "Can a ChangeSet value change meaning between how the caller states it and how the compiler reads it (a member's level, a defined or absent value, an unmatched row)?",
    ],
    "w-runtime-bind": [
        "Can a value bind to the wrong parameter, row or member when a write has many rows or members?",
        "Can a value change in encoding when bound (text, numeric, bytes, arrays, records, instants)?",
        "Can rows bound as arrays (one array per column) misalign, so one row's fields come from different input rows?",
    ],
    "w-runtime-fill": [
        "Can a generated value computed on the host differ from what the database's own definition of it gives for the same row?",
        "Can a drawn value (a minted position or ordinal) collide with an existing row or another row of the same write?",
        "Can normalizing a ChangeSet merge, drop or reorder members so a different write runs?",
    ],
    "w-runtime-outcome": [
        "Can a write the database refused be reported to the caller as committed, or a committed write as refused?",
        "Can a law refusal be attributed to the wrong law, relation or row?",
        "Can an outcome or refusal carry values from rows the caller's role may not read?",
    ],
    "w-runtime-flight": [
        "Can a statement of a write run after an earlier statement of the same transaction failed, and its effect be committed?",
        "Can a write's second flight act on stale results of its first flight?",
        "Can a partial result (some rows of a statement's answer) be taken as the whole result?",
    ],
    "w-adapter-apply": [
        "Can a write commit partially (some statements' effects without others)?",
        "Can a write commit after an error was raised, or be rolled back and reported committed?",
        "Can the result returned to the caller differ from what was committed (a read-back from another transaction, a stale share)?",
    ],
    "w-rules-ddl-1": [
        "Can a write that breaks a law commit, because the constraint, trigger or commit-time judge compiled for the law does not fire on that write's shape?",
        "Can a law be checked against fewer rows than the write can affect (only the inserted rows, not the updated or deleted ones; one side of a containment only)?",
        "Can a lawful write be refused by a compiled check (a deferred check seeing an intermediate state, a probe reading the wrong side)?",
    ],
    "w-rules-ddl-2": [
        "Can a write that breaks a law commit, because the constraint, trigger or commit-time judge compiled for the law does not fire on that write's shape?",
        "Can a law be checked against fewer rows than the write can affect (only the inserted rows, not the updated or deleted ones; one side of a containment only)?",
        "Can a lawful write be refused by a compiled check (a deferred check seeing an intermediate state, a probe reading the wrong side)?",
    ],
    "w-ddl-stored": [
        "Can a served role update or delete rows of a closed (insert-only) relation, or update an immutable field?",
        "Can a role forge a stamp, a session context value or a claim that a trigger or function trusts?",
        "Can a recheck or delta trigger miss a change (a statement form, TRUNCATE, a cascade) and leave a stored derived fact stale?",
    ],
    "w-laws-model-1": [
        "Can a write shape that can break a law be planned with no check at all?",
        "Can a law's check probe fewer rows than the write can affect, or the wrong side of the law?",
        "Can a check be proved unnecessary at compile time from a fact that does not hold for stored rows?",
    ],
    "w-laws-model-2": [
        "Can a write shape that can break a law be planned with no check at all?",
        "Can a unique or restated law be checked against a different key or set of rows than the law states?",
        "Can a check be proved unnecessary at compile time from a fact that does not hold for stored rows?",
    ],
    "w-adapter-witness": [
        "Can a constraint error raised for one law be classified as another law's refusal?",
        "Can a transient error (a lost connection, a statement timeout, a deadlock, a serialization error) be classified as a law refusal, or a refusal as success?",
        "Can the classification read an error's detail in a way that breaks on real values (quotes, non-ASCII, very long text)?",
    ],
    # ---------------- read ----------------
    "r-served-engine": [
        "Can a request value be read as a different value than the caller sent (text, numbers, instants, bytes, nested forms)?",
        "Can a response encode a stored value differently from what is stored (precision, normal form, escaping)?",
        "Can a request for one role's statement reach another role's statement or rows?",
    ],
    "r-served-adapter": [
        "Can a served statement run as a role other than its own?",
        "Can a served file that does not match the installed database be loaded and run?",
        "Can a refusal or an explain output return data or statement text the caller's role may not see?",
    ],
    "r-reader-page": [
        "Can consecutive pages skip a row or return a row twice?",
        "Can a read's parameter bind to the wrong slot, or a stream deliver rows of another read?",
        "Can a stream or page leave its connection or cursor open after the caller stops reading or fails?",
    ],
    "r-page-lower": [
        "Can the seek predicate after a page's cursor disagree with the canonical order (ties, several columns, mixed directions), so pages skip or repeat rows?",
        "Can the page's cursor be built from values that do not round-trip exactly (text, numeric, instants)?",
        "Can a page's limit or window count rows other than the ones it returns?",
    ],
    "r-codec": [
        "Can a value (bytes, numeric, text, instants, ranges, nested records, arrays) decode to a different value than PostgreSQL sent?",
        "Can a malformed or truncated frame be accepted as a value?",
        "Can a record set's rows or columns be paired with the wrong fields?",
    ],
    "r-bind-1": [
        "Can moving a conjunct into a read (a seek, a probe) or out of its level change which rows the statement returns?",
        "Can an equality be treated as implied (and its column bound by it) where it does not hold for some rows?",
        "Can a read be bound by a value of an enclosing level that is not yet fixed where the read runs?",
    ],
    "r-bind-2": [
        "Can moving a conjunct into a read (a seek, a probe) or out of its level change which rows the statement returns?",
        "Can an equality be treated as implied (and its column bound by it) where it does not hold for some rows?",
        "Can a fenced derived table receive a pushed conjunct that changes its rows (for example under aggregation, a limit or a set operation)?",
    ],
    "r-bind-3": [
        "Can moving a conjunct into a read (a seek, a probe) or out of its level change which rows the statement returns?",
        "Can a probe printed as a LATERAL sub-select with LIMIT 1 return one row where the read has several matching rows that matter?",
        "Can a range bound (<, <=, >, >=) be applied to the wrong column or with the wrong inclusiveness?",
    ],
    "r-bind-4": [
        "Can a write target read by tuple id be moved by another transaction between the probe that found it and the write?",
        "Can moving a conjunct into a read (a seek, a probe) or out of its level change which rows the statement returns?",
        "Can an alias minted for the plan advice name a different item than the one the binding proved?",
    ],
    "r-advice": [
        "Can plan advice name an alias, index or join order that the printed statement does not hold, so PostgreSQL plans otherwise or errors?",
        "Can the print-once or pull-up rewrites change the statement's meaning (a CTE inlined where it is read twice with a volatile value, a sub-query flattened past a limit or aggregate)?",
        "Can a prepared statement's proven plan be invalid for a parameter value the statement accepts?",
    ],
    "r-print": [
        "Can printing change a statement's meaning through quoting, escaping, operator precedence or casts?",
        "Can a value or name reach the printed text without escaping?",
        "Can folding a pass-through projection change the columns or rows a statement returns?",
    ],
    "r-decode-order": [
        "Can results leave in an order other than the result key ascending under C.UTF-8 and numeric order (text with non-ASCII, numerics of different scales, ties)?",
        "Can decoding a result row change or drop a value (text, numeric, instants, nested records)?",
        "Can a canonical form used for comparison or identity differ from PostgreSQL's equality?",
    ],
    "r-runtime-lower": [
        "Can a column be read from the wrong slot of a result row?",
        "Can a union arm's row be decoded with another arm's shape?",
        "Can a nested record or attachment be assembled under the wrong parent row?",
    ],
    "r-optimize": [
        "Can a rewrite (existence, elimination, pruning, closed-content folding, propagation) change the rows a read returns for some stored data?",
        "Can a rewrite rely on a fact (a key, a containment, closed content) that stored rows may violate during a migration or a concurrent write?",
        "Can a rewrite remove a read whose rows decide emptiness of the result?",
    ],
    "r-http-client": [
        "Can a request reach a route, statement or role it is not authorized for?",
        "Can a request body be parsed into a different value than sent, or an oversized or malformed body crash or hang the server?",
        "Can an error response leak internal details (SQL, stack, another role's data)?",
        "Can the client pair a response with the wrong request, or retry a write?",
    ],
    # ---------------- connection ----------------
    "c-session": [
        "Can a pipelined batch keep running statements after one fails, and their effects commit?",
        "Can a session be reused while still in a transaction, an aborted transaction or a failed pipeline?",
        "Can a statement's result be matched to another statement of the pipeline?",
        "Can a timeout or cancel leave the session reusable while a statement still runs on the server?",
    ],
    "c-batch": [
        "Can a failure in one statement of a batch leave later statements' effects committed?",
        "Can results be paired with the wrong statements of a batch?",
        "Can a timeout or interruption mid-batch leave the session reusable in an unknown state?",
    ],
    "c-config-db": [
        "Can TLS be silently weakened or disabled (a missing setting, a fallback, an environment value)?",
        "Can credentials appear in logs, errors or URLs passed on?",
        "Can a database handle carry its claims or role into a session other than its own?",
    ],
    "c-errors": [
        "Can an error that means the transaction committed (or may have, such as a lost connection during COMMIT) be reported as not committed, inviting a retry that writes twice?",
        "Can a deadlock, serialization failure, lock timeout or connection loss be reported as a law refusal or as a caller error?",
        "Can an error message or detail passed to the caller contain values of rows the caller's role may not read?",
    ],
    # ---------------- text ----------------
    "t-utf8": [
        "Can malformed UTF-8 (overlong forms, encoded surrogates, values past U+10FFFF, truncated sequences, sequences split across chunk boundaries) be accepted?",
        "Can valid UTF-8 be decoded to a different string?",
        "Can base64 or framed input decode to different bytes than encoded (padding, alphabet, trailing data)?",
    ],
    "t-text-nfc": [
        "Can any text input path (a host value, a claim, a literal, a name, JSON) store a text that holds NUL, a lone surrogate, or is not NFC?",
        "Can a storable text be refused?",
        "Can a text's byte or character bound be measured differently from PostgreSQL's (UTF-8 bytes, code points, NFC)?",
    ],
    "t-numeric": [
        "Can a numeric, money, float or integer value be rounded, truncated or overflow differently from PostgreSQL?",
        "Can two forms of one number (trailing zeros, exponent, negative zero, scale) be treated as different values, or two different values as one?",
        "Can a value outside a column's precision or range be admitted on the host and then fail or change in the database?",
    ],
    "t-values-rest": [
        "Can a value admitted at the boundary (uuid, inet or cidr, bytes, digests, ranges, records, vectors) differ from what PostgreSQL stores?",
        "Can two distinct values share one identity (and collide as keys), or one value get two identities?",
        "Can a malformed value be admitted?",
    ],
})

Q["mig-format"] = [
    "Can an artifact of one format version be read as another version's, or a crossing between formats drop or alter a recorded fact?",
    "Can two artifacts with different content share a fingerprint, seal or certificate?",
    "Can a seal installed in the database be satisfied by a different installation's content?",
]
