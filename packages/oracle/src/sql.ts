/**
 * The catalog and state reads tier 2 runs on each database through psql, as text: every line a fact, sorted, so two
 * installations compare line by line. The schemas read are every one but PostgreSQL's own.
 */

export const ownSchemas = `n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'oracle_before') and n.nspname not like 'pg_temp_%' and n.nspname not like 'pg_toast_temp_%'`

/** An ACL's entries as one text, sorted, so the same privileges granted in another order read alike. */
const acl = (column: string): string =>
	`coalesce((select string_agg(x::text, ',' order by x::text collate "C") from unnest(${column}) x), '-')`

/**
 * Whether PostgreSQL can validate no check of the domain `domain` (an expression over the constraint's row): a
 * relation with storage holds the domain inside another type (a composite's attribute, an array's element, a range's
 * subtype, or a domain over one of those), where `ALTER DOMAIN … VALIDATE CONSTRAINT` answers 0A000 for good. A check
 * widened online there stays unvalidated in a migrated installation and stands validated in a fresh one, over the same
 * values (`Migrate.Gate.addsPending` asks no validation of it), so its validity is no fact two installations differ by.
 * `inside` is false of the domain itself and of a domain over it, whose columns PostgreSQL does validate.
 */
const unvalidatable = (domain: string): string =>
	`exists (with recursive holder(typ, inside) as (select ${domain}, false union select x.typ, x.inside from holder h cross join lateral (select t.oid as typ, h.inside as inside from pg_type t where t.typtype = 'd' and t.typbasetype = h.typ union all select t.typarray, true from pg_type t where t.oid = h.typ and t.typarray <> 0 union all select r.rngtypid, true from pg_range r where r.rngsubtype = h.typ union all select r.rngmultitypid, true from pg_range r where r.rngtypid = h.typ union all select c.reltype, true from pg_attribute a join pg_class c on c.oid = a.attrelid where a.atttypid = h.typ and a.attnum > 0 and not a.attisdropped and c.relkind in ('c', 'v') and c.reltype <> 0) x) select from holder h join pg_attribute a on a.atttypid = h.typ and a.attnum > 0 and not a.attisdropped join pg_class c on c.oid = a.attrelid where h.inside and c.relkind in ('r', 'm', 'p', 'i'))`

/**
 * The installation's catalog, one fact a line (a definition's newlines written `\n`, so each stays one line): each
 * schema with its owner and grants; each relation with its kind, persistence, row security, options, owner and grants
 * (a view's definition beside it); each live column at its position with its type, collation, nullability, identity,
 * generation, default and grants; each constraint, index, trigger (and whether it fires), policy (its mode, command,
 * roles and expressions) and function or procedure (its definition, owner and grants) as PostgreSQL prints it; each type
 * and domain with its owner and grants, each enum's labels in order; each default privilege; each role but the
 * cluster's owner with its attributes and settings, and each membership. A check PostgreSQL has not validated reads
 * as unvalidated, but for a domain's check it cannot validate (`unvalidatable`), which reads as a validated one does.
 */
export const catalogSql = `select replace(line, E'\\n', '\\n') from (
select 'schema ' || n.nspname || ' owner=' || pg_get_userbyid(n.nspowner) || ' acl=' || ${acl("n.nspacl")} as line from pg_namespace n where ${ownSchemas}
union all select 'relation ' || n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' persistence=' || c.relpersistence::text || ' rls=' || c.relrowsecurity::text || ' forcerls=' || c.relforcerowsecurity::text || ' options=' || coalesce(array_to_string(c.reloptions, ','), '-') || ' owner=' || pg_get_userbyid(c.relowner) || ' acl=' || ${acl("c.relacl")} || case when c.relkind in ('v', 'm') then ' view=' || pg_get_viewdef(c.oid) else '' end from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas}
union all select 'column ' || n.nspname || '.' || c.relname || ' ' || a.attnum || ' ' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' collation=' || coalesce((select co.collname from pg_collation co where co.oid = a.attcollation), '-') || case when a.attnotnull then ' not null' else '' end || ' identity=' || a.attidentity::text || ' generated=' || a.attgenerated::text || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') || ' acl=' || ${acl("a.attacl")} from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where ${ownSchemas} and a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p', 'v', 'm', 'c', 'f')
union all select 'dropped ' || n.nspname || '.' || c.relname || ' ' || a.attnum from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and a.attnum > 0 and a.attisdropped
union all select 'constraint ' || n.nspname || '.' || co.conname || ' on ' || coalesce(c.relname, '-') || ' type ' || coalesce(format_type(nullif(co.contypid, 0), null), '-') || ' ' || case when co.convalidated then pg_get_constraintdef(co.oid) when co.contypid <> 0 and ${unvalidatable("co.contypid")} then regexp_replace(pg_get_constraintdef(co.oid), ' NOT VALID$', '') else pg_get_constraintdef(co.oid) || ' not valid' end from pg_constraint co join pg_namespace n on n.oid = co.connamespace left join pg_class c on c.oid = co.conrelid where ${ownSchemas}
union all select 'index ' || pg_get_indexdef(i.indexrelid) || case when i.indisvalid then '' else ' invalid' end || case when i.indisready then '' else ' unready' end from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas}
union all select 'trigger ' || pg_get_triggerdef(t.oid) || ' enabled=' || t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and not t.tgisinternal
union all select 'policy ' || n.nspname || '.' || c.relname || ' ' || p.polname || ' permissive=' || p.polpermissive::text || ' ' || p.polcmd::text || ' to=' || coalesce((select string_agg(case when r = 0 then 'public' else pg_get_userbyid(r) end, ',' order by 1) from unnest(p.polroles) r), '-') || ' using ' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ' check ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-') from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas}
union all select 'function ' || case when p.prokind = 'a' then 'aggregate ' || p.oid::regprocedure::text else pg_get_functiondef(p.oid) end || ' owner=' || pg_get_userbyid(p.proowner) || ' acl=' || ${acl("p.proacl")} from pg_proc p join pg_namespace n on n.oid = p.pronamespace where ${ownSchemas}
union all select 'type ' || n.nspname || '.' || t.typname || ' ' || t.typtype::text || ' ' || format_type(t.typbasetype, t.typtypmod) || ' notnull=' || t.typnotnull::text || ' default=' || coalesce(t.typdefault, '-') || ' owner=' || pg_get_userbyid(t.typowner) || ' acl=' || ${acl("t.typacl")} || coalesce(' labels=' || (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid), '') from pg_type t join pg_namespace n on n.oid = t.typnamespace where ${ownSchemas} and t.typtype in ('d', 'e', 'c', 'r', 'm') and not exists (select from pg_class c where c.oid = t.typrelid and c.relkind <> 'c')
union all select 'default privileges ' || pg_get_userbyid(d.defaclrole) || ' in ' || coalesce(n.nspname, '-') || ' on ' || d.defaclobjtype::text || ' ' || ${acl("d.defaclacl")} from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
union all select 'role ' || r.rolname || ' login=' || r.rolcanlogin::text || ' inherit=' || r.rolinherit::text || ' super=' || r.rolsuper::text || ' createdb=' || r.rolcreatedb::text || ' createrole=' || r.rolcreaterole::text || ' bypassrls=' || r.rolbypassrls::text || ' replication=' || r.rolreplication::text || ' connlimit=' || r.rolconnlimit || ' settings=' || coalesce((select string_agg(x, ',' order by x collate "C") from pg_db_role_setting s, unnest(s.setconfig) x where s.setrole = r.oid), '-') from pg_roles r where r.rolname not like 'pg\\_%' and r.rolname <> current_user
union all select 'member ' || r.rolname || ' in ' || g.rolname || ' inherit=' || m.inherit_option || ' set=' || m.set_option || ' admin=' || m.admin_option from pg_auth_members m join pg_roles r on r.oid = m.member join pg_roles g on g.oid = m.roleid where r.rolname not like 'pg\\_%' and g.rolname not like 'pg\\_%'
) facts order by line collate "C"`

/**
 * The types whose values the database stamps (its clock, its transaction ids, its WAL positions), and ranges of them,
 * read through any domain over them: a database's state digest reads such a column as the word `<stamped>`, so two databases
 * installed at different timestamps digest alike, and every other column as its text.
 */
const stampedTypes = `'timestamptz'::regtype, 'timestamp'::regtype, 'tstzrange'::regtype, 'tsrange'::regtype, 'tstzmultirange'::regtype, 'xid'::regtype, 'xid8'::regtype, 'pg_lsn'::regtype`

/**
 * The window, in microseconds since the epoch, inside which a 64-bit integer column's value is read as a clock's
 * stamp: v1 holds its transaction-time timestamps as such integers (a domain over bigint), which no type names, so a
 * value within the run's own hours is read as stamped. A drawn number never falls there: the draws' numbers are small,
 * int4's edges or the safe integer's, all far outside the present's microseconds.
 */
interface StampWindow {
	readonly lo: bigint
	readonly hi: bigint
}

/**
 * How far either side of the present a stamp of the run may lie: a run's databases live for minutes, and an hour holds
 * any of them with room to spare.
 *
 * @limitKind derived
 * @owner oracle
 * @unit microseconds
 * @scope one database's state digest
 */
const stampReach = 3_600_000_000n

/** The stamp window around a moment, in microseconds since the epoch. */
export const stampWindowAround = (now: bigint): StampWindow => ({
	lo: now - stampReach,
	hi: now + stampReach
})

/**
 * The statements, one a table, that digest every table's state: its schema-qualified name, its row count and the
 * SHA-256 of its rows' texts (each row its columns' texts in column order, tab-separated, a stamped column read as
 * `<stamped>`: a column of a clock's type, or a 64-bit integer within the stamp window; a NULL as `<null>`), sorted in
 * code point order and joined by newlines, so two tables holding the same rows digest alike whatever order their pages
 * hold them in. psql runs each with \\gexec.
 */
export const digestStatementsSql = (window: StampWindow): string =>
	`select format('select %L || '' '' || count(*) || '' '' || encode(sha256(convert_to(coalesce(string_agg(x, E''\\n'' order by x collate "C"), ''''), ''UTF8'')), ''hex'') from (select concat_ws(E''\\t'', %s) as x from only %I.%I) r', n.nspname || '.' || c.relname, (select string_agg(case when coalesce(nullif(t.typbasetype, 0), a.atttypid) in (${stampedTypes}) then quote_literal('<stamped>') when coalesce(nullif(t.typbasetype, 0), a.atttypid) = 'int8'::regtype then format('case when %I between ${String(window.lo)} and ${String(window.hi)} then %L else coalesce(%I::text, %L) end', a.attname, '<stamped>', a.attname, '<null>') else format('coalesce(%I::text, %L)', a.attname, '<null>') end, ', ' order by a.attnum) from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and c.relkind in ('r', 'p', 'm') order by n.nspname collate "C", c.relname collate "C"
\\gexec`

/**
 * The statements that copy every table of the installation, whole, into the schema `oracle_before` (each named by its
 * schema-qualified name), so a migration's bijection reads the rows each table held before it. psql runs each with
 * \\gexec.
 */
export const copyBeforeSql = `create schema oracle_before;
select format('create table oracle_before.%I as table only %I.%I', n.nspname || '.' || c.relname, n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and c.relkind in ('r', 'p')
\\gexec`

/**
 * The statements that digest, for every table copied before a migration that the migration kept, its rows then and
 * now over the columns it has kept (by name, in the copy's column order): one line each, `<table> before|after <rows>
 * <sha256>`, so a kept table's two lines agree exactly when the migration kept every row's kept values. psql runs
 * each with \\gexec, then the copy is dropped.
 */
export const bijectionSql = `with kept as (
	select b.relname as copy, n.nspname as schema_name, c.relname as table_name, string_agg(format('coalesce(%I::text, %L)', ba.attname, '<null>'), ', ' order by ba.attnum) as columns
	from pg_class b
	join pg_namespace bn on bn.oid = b.relnamespace and bn.nspname = 'oracle_before'
	join pg_namespace n on n.nspname || '.' = left(b.relname, length(n.nspname) + 1)
	join pg_class c on c.relnamespace = n.oid and n.nspname || '.' || c.relname = b.relname and c.relkind in ('r', 'p')
	join pg_attribute ba on ba.attrelid = b.oid and ba.attnum > 0 and not ba.attisdropped
	join pg_attribute ca on ca.attrelid = c.oid and ca.attname = ba.attname and not ca.attisdropped
	group by b.relname, n.nspname, c.relname
)
select format('select %L || '' before '' || count(*) || '' '' || encode(sha256(convert_to(coalesce(string_agg(x, E''\\n'' order by x collate "C"), ''''), ''UTF8'')), ''hex'') from (select concat_ws(E''\\t'', %s) as x from oracle_before.%I) r union all select %L || '' after '' || count(*) || '' '' || encode(sha256(convert_to(coalesce(string_agg(x, E''\\n'' order by x collate "C"), ''''), ''UTF8'')), ''hex'') from (select concat_ws(E''\\t'', %s) as x from only %I.%I) r', copy, columns, copy, copy, columns, schema_name, table_name) from kept order by copy collate "C"
\\gexec
select 'dropped ' || b.relname || ' ' || (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from oracle_before.%I', b.relname), false, true, '')))[1]::text from pg_class b join pg_namespace bn on bn.oid = b.relnamespace and bn.nspname = 'oracle_before' where not exists (select from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname || '.' || c.relname = b.relname and c.relkind in ('r', 'p'));
drop schema oracle_before cascade;`
