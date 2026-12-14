/**
 * The blind hub's installation, hand-lowered as Grizzle.Watch.Hub emits it: the internals schema owned by the
 * internals role, two change tables (`ch__Web__Tag` routed by tag, `ch__Web__Item` whole), the installation's floor,
 * and the two SECURITY DEFINER functions, owned by the internals role, the hub's login holding EXECUTE on them alone.
 * `watch_poll` takes, per scan, the subscriptions and their route values as parallel arrays; it evaluates the round
 * predicate on each change table's (xid) index and joins the subscriptions to the change rows by route value.
 */
export const hubSetup = (database: string): ReadonlyArray<string> => [
	`CREATE ROLE "${database}_internals" NOLOGIN`,
	`CREATE ROLE "${database}_hub" LOGIN`,
	`CREATE SCHEMA app_internals AUTHORIZATION "${database}_internals"`,
	`REVOKE ALL ON SCHEMA app_internals FROM PUBLIC`,
	`CREATE TABLE app_internals.installation (watch_floor xid8 NOT NULL)`,
	`INSERT INTO app_internals.installation (watch_floor) VALUES (pg_current_xact_id())`,
	`CREATE TABLE app_internals."ch__Web__Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL)`,
	`CREATE INDEX "ch__Web__Tag__xid" ON app_internals."ch__Web__Tag" (__xact)`,
	`CREATE TABLE app_internals."ch__Web__Item" (__xact xid8 NOT NULL)`,
	`CREATE INDEX "ch__Web__Item__xid" ON app_internals."ch__Web__Item" (__xact)`,
	`ALTER TABLE app_internals.installation OWNER TO "${database}_internals"`,
	`ALTER TABLE app_internals."ch__Web__Tag" OWNER TO "${database}_internals"`,
	`ALTER TABLE app_internals."ch__Web__Item" OWNER TO "${database}_internals"`,
	`CREATE FUNCTION app_internals.watch_changed_since(s1 pg_snapshot, x xid8) RETURNS bool LANGUAGE sql STABLE PARALLEL SAFE
	 RETURN (x >= pg_snapshot_xmax(s1) AND x < pg_snapshot_xmax(pg_current_snapshot()) AND pg_visible_in_snapshot(x, pg_current_snapshot()))
	   OR x IN (SELECT pg_snapshot_xip(s1) EXCEPT SELECT pg_snapshot_xip(pg_current_snapshot()))`,
	`CREATE FUNCTION app_internals.watch_poll(s1 pg_snapshot, tag_ids int8[], tag_tags int8[], item_ids int8[],
	   OUT s2 pg_snapshot, OUT floor_exceeded bool, OUT matched int8[], OUT xids xid8[])
	 LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
	 BEGIN ATOMIC
	   SELECT pg_current_snapshot(),
	          pg_snapshot_xmin(s1) < (SELECT i.watch_floor FROM app_internals.installation i),
	          coalesce(array_agg(m.id ORDER BY m.id, m.x), '{}'),
	          coalesce(array_agg(m.x ORDER BY m.id, m.x), '{}')
	   FROM (
	     SELECT DISTINCT s.id, c.__xact AS x
	       FROM unnest(tag_ids, tag_tags) AS s(id, tag)
	       JOIN app_internals."ch__Web__Tag" c ON c.tag = s.tag
	      WHERE app_internals.watch_changed_since(s1, c.__xact)
	     UNION ALL
	     SELECT DISTINCT s.id, c.__xact
	       FROM unnest(item_ids) AS s(id)
	       CROSS JOIN app_internals."ch__Web__Item" c
	      WHERE app_internals.watch_changed_since(s1, c.__xact)
	   ) m;
	 END`,
	`CREATE FUNCTION app_internals.watch_gc(window_xmin xid8) RETURNS void
	 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
	 BEGIN ATOMIC
	   UPDATE app_internals.installation
	      SET watch_floor = greatest(watch_floor, least(pg_snapshot_xmin(pg_current_snapshot()), window_xmin));
	   DELETE FROM app_internals."ch__Web__Tag" WHERE __xact < (SELECT i.watch_floor FROM app_internals.installation i);
	   DELETE FROM app_internals."ch__Web__Item" WHERE __xact < (SELECT i.watch_floor FROM app_internals.installation i);
	 END`,
	`ALTER FUNCTION app_internals.watch_changed_since(pg_snapshot, xid8) OWNER TO "${database}_internals"`,
	`ALTER FUNCTION app_internals.watch_poll(pg_snapshot, int8[], int8[], int8[]) OWNER TO "${database}_internals"`,
	`ALTER FUNCTION app_internals.watch_gc(xid8) OWNER TO "${database}_internals"`,
	`REVOKE ALL ON FUNCTION app_internals.watch_changed_since(pg_snapshot, xid8) FROM PUBLIC`,
	`REVOKE ALL ON FUNCTION app_internals.watch_poll(pg_snapshot, int8[], int8[], int8[]) FROM PUBLIC`,
	`REVOKE ALL ON FUNCTION app_internals.watch_gc(xid8) FROM PUBLIC`,
	`GRANT USAGE ON SCHEMA app_internals TO "${database}_hub"`,
	`GRANT EXECUTE ON FUNCTION app_internals.watch_poll(pg_snapshot, int8[], int8[], int8[]) TO "${database}_hub"`,
	`GRANT EXECUTE ON FUNCTION app_internals.watch_gc(xid8) TO "${database}_hub"`
]

/** The hub's login of the installation in `database`. */
export const hubLogin = (database: string): string => `${database}_hub`
