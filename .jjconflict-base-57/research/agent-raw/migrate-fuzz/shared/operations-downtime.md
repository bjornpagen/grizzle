**Migrations are downtime.** Each migration file takes the ledger's exclusive lock, which waits for the transactions in
flight. From the first file until the last commits, and while a stopped run leaves a folder unfinished, every `Db` call
fails at once with a `stale` `CallError` (`StaleSnapshot`, reason `Migrating`) before any statement runs. After the migration, a `Db` opened at the old snapshot fails with `stale` (reason `Migrated`),
and keeps failing: deploy the code that carries the new served files and open new `Db`s with them. A migration that
drops a role, a login, the decoder login or the function owner ends, right before its DROP ROLE, every session that
holds a temporary object of it, and waits for each to exit: grizzle's own transactions make none, since a write's
carriers travel in its transaction's settings, but `PUBLIC`'s `TEMPORARY` on the database, which grizzle leaves as
PostgreSQL gives it, lets any session of the role make one, which stands until its session ends, and PostgreSQL
refuses to drop a role while one does (2BP01). Such a
session belongs to the installation that is ending; its pool opens a new connection at the next lease, and every other
session, of the same login among them, runs on. A migration whose
Structure holds a data step (a backfill, a fill, a reviewer's UPDATE) drops the immutability guard of every immutable
relation's table before its data steps and creates it again after them, in the same transaction, so a direct SQL reader
of any such table also waits for the migration to commit: DROP TRIGGER takes ACCESS EXCLUSIVE. Only dropped, never
disabled, does the guard leave the steps' UPDATEs as fast as the table without it: PostgreSQL counts a disabled
BEFORE ROW UPDATE trigger as one, which makes an UPDATE compute every stored generated column of every row it writes
and hold memory that grows with its rows. Without the guard a data step may delete or rewrite an immutable relation's
rows, which the rule judge is compiled never to see from any other writer: it reads no row a write removes of an
immutable relation, and no row a write adds to one where a contained relation pins its key
([Rules over queries](schema.md#rules-over-queries)). So the data step pays for it, once, in its own transaction: right after
its data steps and before the guards stand again, every stored derived relation whose definition reads an immutable
relation is made its definition's rows again by one MERGE of its table, and every rule over a query that reads an
immutable relation is checked over every row, where a step you write can move them: the data step at a placeholder,
or a custom migration's file. The steps grizzle drafts, a fill and the backfill, write columns it knows, so after
them only the rules whose checks read one of those columns are checked, and only the stored relations that read one
and stand from before the migration refilled; a draft whose steps meet no such read re-checks nothing, and a rule
re-checked there is checked in Validate no more. A data step that deletes or rewrites immutable rows against a rule is
refused before it commits, 23000 with the law as its constraint, and rolled back with its transaction; a stored
relation over immutable rows equals its definition after it. A custom migration's transactional file does the same
after its statements, through the function `__recheck` each level holds where it has such a rule or stored relation.
A migration with no data step re-checks nothing. The re-check reads each table as a rule's first migration reads it,
