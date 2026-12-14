import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { prepared } from "#compiler/core/prepared.ts"
import type { LiveSource } from "#compiler/live/notify.ts"
import {
	alterSlotTemplate,
	armingSlotTemplate,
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
	bool,
	type CatalogExpr,
	caseWhen,
	cast,
	coalesce,
	eq,
	from,
	fromFunction,
	fromObject,
	literal,
	param,
	query,
	scalar,
	text
} from "#compiler/sql/catalog.ts"
import { costChosen, emitCatalog, emitText, printedCatalog } from "#compiler/sql/emit.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"

/** A prepared catalog read. */
const preparedRead = (read: CatalogSelect) => prepared(printedCatalog(read))

/**
 * A WAL position as a live source's texts carry it (live/notify.ts WalPosition): its bytes from 0/0, as decimal text.
 */
const positionText = (lsn: CatalogExpr): CatalogExpr =>
	asText(catalogCall("pg_wal_lsn_diff", [lsn, cast(text("0/0"), "pg_lsn")]))

/**
 * The state of the slot of `$1::name` in the current database (served/forms.ts ServedLive `check`), read from
 * pg_replication_slots, which PUBLIC reads, as every catalog view: the position it stands at where it is not
 * invalidated, its confirmed_flush_lsn (positionText), else `invalidated`; no row where none stands.
 */
const slotState = (): CatalogSelect => {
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
			eq(slot.col("slot_name"), param(1, "name")),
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
		arm: {
			begin: emitText(
				{ kind: "begin", access: "readOnly", snapshot: "transaction" },
				emptyNameMap,
				costChosen
			).text,
			slot: armingSlotTemplate,
			commit: emitText({ kind: "commit" }, emptyNameMap, costChosen).text,
			copy: preparedRead(
				query(
					[
						catalogCall("pg_copy_logical_replication_slot", [
							param(1, "name"),
							param(2, "name"),
							bool(false)
						])
					],
					[],
					[]
				)
			)
		},
		alterSlot: alterSlotTemplate,
		dropSlot: dropSlotTemplate,
		start: startTemplate(publication),
		check: preparedRead(
			query(
				[
					coalesce([scalar(slotState()), text(slotStateWords.absent)]),
					positionText(catalogCall("pg_current_wal_lsn", []))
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
