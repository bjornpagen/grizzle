import { identifierOf, identity, liveSlotLead } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { prepared } from "#compiler/core/prepared.ts"
import type { LiveSource } from "#compiler/live/notify.ts"
import {
	alterSlotTemplate,
	createSlotTemplate,
	dropSlotTemplate,
	slotStateWords,
	startTemplate
} from "#compiler/live/replication.ts"
import { ledgerPublishedTables } from "#compiler/physical/ddl/ledger.ts"
import type { LiveGap, ServedFootprint, ServedLive } from "#compiler/served/forms.ts"
import { secretColumn } from "#compiler/sql/ast.ts"
import type { CatalogSelect } from "#compiler/sql/catalog.ts"
import {
	advisoryKey,
	arrayParam,
	catalogCall,
	asText,
	type CatalogExpr,
	caseWhen,
	cast,
	coalesce,
	crossJoin,
	eq,
	from,
	fromFunction,
	fromObject,
	literal,
	query,
	scalar,
	text
} from "#compiler/sql/catalog.ts"
import { emitCatalog, printedCatalog } from "#compiler/sql/emit.ts"

/** A prepared catalog read. */
const preparedRead = (read: CatalogSelect) => prepared(printedCatalog(read))

/**
 * A WAL position as a live source's texts carry it (live/notify.ts WalPosition): its bytes from 0/0, as decimal text.
 */
const positionText = (lsn: CatalogExpr): CatalogExpr =>
	asText(catalogCall("pg_wal_lsn_diff", [lsn, cast(text("0/0"), "pg_lsn")]))

/**
 * The name of the live source's slot in the current database (core/identity.ts liveSlotOf), `grizzle_live_<database>_<level>`,
 * the oids of the current database and of the level's schema `level`, read where both stand: what the leader makes,
 * alters, drops and streams the slot by, and what every check of it reads.
 */
const slotName = (level: Identifier<"schema">): CatalogExpr => {
	const d = from("pg_database", "d")
	const n = from("pg_namespace", "n")
	return scalar(
		query(
			[catalogCall("format", [text(`${liveSlotLead}%s_%s`), d.col("oid"), n.col("oid")])],
			[crossJoin(d.item, n.item)],
			[
				eq(d.col("datname"), catalogCall("current_database", [])),
				eq(n.col("nspname"), text(level))
			]
		)
	)
}

/**
 * The state of the live source's slot (slotName) in the current database (served/forms.ts ServedLive `check`), read
 * from pg_replication_slots, which PUBLIC reads, as every catalog view: the position it stands at where it is not
 * invalidated, its confirmed_flush_lsn (positionText), else `invalidated`; no row where none stands.
 */
const slotState = (level: Identifier<"schema">): CatalogSelect => {
	const slot = from("pg_replication_slots", "r")
	return query(
		[
			caseWhen(
				[
					{
						when: eq(coalesce([slot.col("invalidation_reason"), text("")]), text("")),
						result: positionText(slot.col("confirmed_flush_lsn"))
					}
				],
				text(slotStateWords.invalidated)
			)
		],
		[slot.item],
		[
			eq(asText(slot.col("slot_name")), slotName(level)),
			eq(slot.col("database"), catalogCall("current_database", []))
		]
	)
}

/**
 * What of a read's footprint `footprint` the installation's live source `source` does not decode (served/forms.ts
 * LiveGap): each table it reads that is no published table of the source, in code point order, then each column of a
 * published table the read routes it by that the source does not route it by, by table and column.
 */
export const readGaps = (
	source: Extract<LiveSource, { readonly kind: "source" }>,
	footprint: ServedFootprint
): ReadonlyArray<LiveGap> => {
	const tables: Array<LiveGap> = []
	const columns: Array<LiveGap> = []
	for (const table of Object.keys(footprint).toSorted(compareStrings)) {
		const published = source.tables[table]
		if (published === undefined) {
			tables.push({ kind: "table", table })
			continue
		}
		for (const column of Object.keys(footprint[table] ?? {}).toSorted(compareStrings)) {
			if (published.includes(column)) {
				continue
			}
			columns.push({ kind: "column", table, column })
		}
	}
	return [...tables, ...columns]
}

/**
 * The installation's live source as its served files hold it (served/forms.ts ServedLive), for the installation whose
 * root level's PostgreSQL schema is `root` and whose internals schema is `internals`, a source: its publication and its
 * slot's and decoder login's stem, both identity.liveSource of the root, its secret's read in the internals schema, the
 * migrations ledger's tables it publishes (physical/ddl/ledger.ts ledgerPublishedTables), its published tables, and
 * each text its leader and its listeners send, emitted now.
 */
export const servedLiveOf = (
	root: Identifier<"schema">,
	internals: Identifier<"schema">,
	source: Extract<LiveSource, { readonly kind: "source" }>
): Extract<ServedLive, { readonly kind: "source" }> => {
	const publication = identifierOf(identity.liveSource(root))
	const secret = fromObject({ schema: internals, name: identifierOf(identity.liveSecret()) }, "s")
	const payloads = fromFunction(catalogCall("unnest", [arrayParam(1, "text")]), "p", ["p"], false)
	const settings = from("pg_settings", "s")
	return {
		kind: "source",
		publication,
		ledger: ledgerPublishedTables,
		stem: publication,
		tables: source.tables,
		listen: prepared(printedCatalog({ kind: "listen", channel: publication })),
		secret: preparedRead(
			query([catalogCall("encode", [secret.col(secretColumn), text("hex")])], [secret.item], [])
		),
		lock: emitCatalog(
			query(
				[
					catalogCall("pg_advisory_lock", [
						literal(advisoryKey({ kind: "live", source: publication }), "bigint")
					])
				],
				[],
				[]
			)
		),
		senderTimeout: emitCatalog(
			query(
				[settings.col("setting")],
				[settings.item],
				[eq(settings.col("name"), text("wal_sender_timeout")), eq(settings.col("unit"), text("ms"))]
			)
		),
		createSlot: createSlotTemplate,
		alterSlot: alterSlotTemplate,
		dropSlot: dropSlotTemplate,
		start: startTemplate(publication),
		check: preparedRead(
			query(
				[
					coalesce([scalar(slotState(root)), text(slotStateWords.absent)]),
					positionText(catalogCall("pg_current_wal_lsn", [])),
					slotName(root)
				],
				[],
				[]
			)
		),
		snapshot: preparedRead(query([asText(catalogCall("pg_current_snapshot", []))], [], [])),
		fanout: preparedRead(
			query([catalogCall("pg_notify", [text(publication), payloads.col("p")])], [payloads.item], [])
		)
	}
}
