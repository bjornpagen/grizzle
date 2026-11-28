import { Array as Arr, Effect, Predicate } from "effect"
import type { PgConnection, SqlError } from "#test/support/pg.ts"

/**
 * One table of a fill: its name, as printed, and each column's SQL over the row's index `g`, by printed column name. No
 * column fills rows of defaults only.
 */
export interface VolumeTable {
	readonly table: string
	readonly columns: ReadonlyArray<readonly [column: string, sql: string]>
}

/**
 * A volume fill: its tables filled over one series of `rows` indices from `first`, in chunks, each chunk one transaction
 * that inserts the same slice of the series into every table, in order, so rows of the tables that belong together by
 * their index commit together. A row whose key another already holds is refused, or skipped where `conflicts` says so.
 */
export interface VolumeFill {
	readonly tables: Arr.NonEmptyReadonlyArray<VolumeTable>
	readonly first: number
	readonly rows: number
	readonly conflicts: "refused" | "skipped"
}

/**
 * The WAL this backend has written, in bytes, as its statistics stand at their last flush. A backend flushes its
 * statistics when a transaction ends, at most once a second, unless pg_stat_force_next_flush asked it to: then the
 * transaction that asked flushes at its own end. So a count read right after that call's transaction holds every
 * statement before it.
 */
const backendWal =
	"SELECT wal_bytes::int8 FROM pg_catalog.pg_stat_get_backend_wal(pg_catalog.pg_backend_pid())"

/** The one int8 cell a statement of one row and one column answers. */
const int8Cell = (
	session: PgConnection,
	sql: string,
	params: ReadonlyArray<unknown>
): Effect.Effect<bigint, SqlError> =>
	Effect.flatMap(session.queryValues(sql, params), (rows) => {
		const cell = rows[0]?.[0]
		return Predicate.isBigInt(cell) && rows.length === 1
			? Effect.succeed(cell)
			: Effect.die(new Error(`${sql} answered no one int8 cell`))
	})

/** This backend's WAL count, its statistics flushed first (backendWal). */
const flushedWal = (session: PgConnection): Effect.Effect<number, SqlError> =>
	Effect.andThen(
		session.query("SELECT pg_catalog.pg_stat_force_next_flush()", []),
		Effect.map(int8Cell(session, backendWal, []), Number)
	)

/** One table's rows from index `from` to `to`, both included, as one INSERT. */
export const insertOf = (
	table: VolumeTable,
	conflicts: VolumeFill["conflicts"],
	from: number,
	to: number
): string => {
	const columns = Arr.isReadonlyArrayNonEmpty(table.columns)
		? ` (${Arr.join(
				Arr.map(table.columns, ([column]) => column),
				", "
			)})`
		: ""
	const values = Arr.join(
		Arr.map(table.columns, ([, sql]) => sql),
		", "
	)
	const skipped = conflicts === "skipped" ? " ON CONFLICT DO NOTHING" : ""
	return `INSERT INTO ${table.table}${columns} SELECT ${values} FROM pg_catalog.generate_series(${from}, ${to}) AS s(g)${skipped}`
}

/**
 * One chunk a fill committed: the fill's place among the fills, the indices of its first and last rows, the rows it
 * inserted (fewer than its indices where keys already held skipped some), and the WAL its transaction wrote, none where
 * it inserted no row: such a transaction takes no XID and writes nothing.
 */
interface VolumeChunk {
	readonly fill: number
	readonly from: number
	readonly to: number
	readonly inserted: number
	readonly wal: number
}

/** What the fills have committed so far: their chunks in order, and this backend's WAL count after the last. */
interface Filled {
	readonly chunks: ReadonlyArray<VolumeChunk>
	readonly written: number
}

/**
 * The slice `from` to `to` of every table of `fill`, in one transaction, and the rows its INSERTs inserted. Its COMMIT
 * judges every deferred law the slice touches, as the whole fill's would, so a chunk that would split one fails there,
 * typed, and commits nothing.
 */
const chunk = (
	session: PgConnection,
	fill: VolumeFill,
	from: number,
	to: number
): Effect.Effect<number, SqlError> =>
	Effect.gen(function* () {
		yield* session.query("BEGIN", [])
		const [inserted, committed] = yield* Effect.onError(
			Effect.all([
				Effect.map(
					Effect.forEach(fill.tables, (table) =>
						session.query(insertOf(table, fill.conflicts, from, to), [])
					),
					(results) => Arr.reduce(results, 0, (rows, result) => rows + result.rowCount)
				),
				session.query("COMMIT", [])
			]),
			() => Effect.ignore(session.query("ROLLBACK", []))
		)
		if (committed.command !== "COMMIT") {
			return yield* Effect.die(
				new Error(
					`a chunk's COMMIT answered ${committed.command}, though none of its statements failed`
				)
			)
		}
		return inserted
	})

/**
 * Fills fill `at` of the fills from index `from` in chunks, after `filled`. A chunk of `size` indices runs, and the
 * next one's size is the indices the cluster's WAL segment holds at the WAL each index of it wrote: `segment` × `size`
 * over the bytes the chunk wrote, this backend's own as its statistics count them once flushed (flushedWal), and never
 * less than one index. So no chunk's transaction holds its XID past about one segment of WAL, whatever the other files
 * of the cluster write meanwhile, and no number of rows is anyone's choice: the first chunk is one index, and each later
 * one is sized by the last chunk that wrote. A chunk whose INSERTs inserted no row, every key of its slice already held,
 * wrote nothing and measures nothing, so the size it ran at stands. One that inserted rows and counted no WAL is a defect
 * of the count, and dies.
 */
const fillFrom = (
	session: PgConnection,
	segment: number,
	fill: VolumeFill,
	at: number,
	from: number,
	size: number,
	filled: Filled
): Effect.Effect<Filled, SqlError> =>
	from >= fill.first + fill.rows
		? Effect.succeed(filled)
		: Effect.gen(function* () {
				const rows = Math.min(size, fill.first + fill.rows - from)
				const inserted = yield* chunk(session, fill, from, from + rows - 1)
				const written = yield* flushedWal(session)
				const wal = written - filled.written
				if (wal < 0 || (wal === 0 && inserted > 0)) {
					return yield* Effect.die(
						new Error(
							`a chunk of ${rows} indices of fill ${at} inserted ${inserted} rows and counted ${wal} bytes of WAL`
						)
					)
				}
				return yield* fillFrom(
					session,
					segment,
					fill,
					at,
					from + rows,
					wal === 0 ? size : Math.max(1, Math.floor((segment * rows) / wal)),
					{
						chunks: [...filled.chunks, { fill: at, from, to: from + rows - 1, inserted, wal }],
						written
					}
				)
			})
