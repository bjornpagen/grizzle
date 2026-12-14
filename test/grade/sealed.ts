import { Array as Arr, Record as Rec, String as Str } from "effect"

/**
 * The v1 installation GRADE converts, as QTI-service sealed it: PS-1280's timeback history (qti-pie T1 1e9f4c6a,
 * packages/timeback/migrations/qti, key `qti`), its two folders' files and their SHA-256 digests as HEADS.md
 * (~/.cache/qti-service/cutover3/heads/qti) states them, and its head. The rehearsal reads the sealed tree it is given
 * and refuses it unless every file's bytes hash to the digest here: the v1 catalog every case installs is that head's,
 * byte for byte, never a copy that drifted.
 */

/** One file of a v1 migration folder: its folder, its name, and the SHA-256 of its committed bytes. */
export interface SealedFile {
	readonly folder: "1_init" | "2_f"
	readonly file: string
	readonly sha256: string
}

/** The fingerprint the v1 ledger's head holds at PS-1280's verified head (HEADS.md, LIVE-HEAD.txt). */
export const v1Head = "565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb"

/** Each folder's source and target fingerprint, from its meta.json (`meta.source`, `meta.target`). */
export const v1Folders = [
	{
		folder: "1_init",
		source: "f9ad291b6fb76264456bfb9f9a7ac9ab3581ddbfc7f2181a3b6e22961ea38b1b",
		target: "d15bb02df144100c3f3bff473b473caec6e5107c664088907ec409dc511fede8",
		meta: "f41ed72a6ef9e6f868700ab272a7a5ace5a147f8ed79d70b4bbb134f9c149c4a"
	},
	{
		folder: "2_f",
		source: "d15bb02df144100c3f3bff473b473caec6e5107c664088907ec409dc511fede8",
		target: v1Head,
		meta: "fdc5cc966855703bf357cffce2f8f51479ef26c7a3a908b01188736f42942251"
	}
] as const

/** Every SQL file of the two folders, in the order v1's migrate ran them. */
export const v1Files: ReadonlyArray<SealedFile> = [
	{
		folder: "1_init",
		file: "01-setup.sql",
		sha256: "66ff11175f0f02041dbef60bc5ed9326bbf08ef5aff66e3ea168855560993fc8"
	},
	{
		folder: "1_init",
		file: "02-structure.sql",
		sha256: "c2bae9cff01b3ea03decf0ef540cebcefbc04b9d6072dbe2cee0c186fbb33a90"
	},
	{
		folder: "1_init",
		file: "03-indexes.sql",
		sha256: "81c8587f93ebcaf9a94e1fcb3d6fd7a393ff6c65213d5bef8dbfc90574dbc2eb"
	},
	{
		folder: "1_init",
		file: "04-validate.sql",
		sha256: "4195bb66b27959383d60e4e43e29d31e406e92ab01fc92763f608b5261b8e971"
	},
	{
		folder: "1_init",
		file: "05-publish.sql",
		sha256: "497c5612598084f3b70afe8318c6fefcacc66a542af7be60dd8ca76f6595be61"
	},
	{
		folder: "2_f",
		file: "01-setup.sql",
		sha256: "47fee8b4a4c8f0bcfe49b51bedd227c56de35152f03affa90588efdb8f2fd8a1"
	},
	{
		folder: "2_f",
		file: "02-structure.sql",
		sha256: "9ec0f2734fe20a91049d75b6a52cbe39379cf20caa0e385eea4259b642c93163"
	},
	{
		folder: "2_f",
		file: "03-indexes.sql",
		sha256: "cd15a308f80df35e41c494f6e54a2808f2aa7406148773a553e4b3d4c9ede9c8"
	},
	{
		folder: "2_f",
		file: "04-validate.sql",
		sha256: "b43ab4cb18996f3116089d679d7955a79c1b8d30ada3bbcea52c40b0112e0da2"
	},
	{
		folder: "2_f",
		file: "05-publish.sql",
		sha256: "4933f03e2f2d2f99ee0b6458c526e2b8b9c95c7d3490e5d92399f768743f795a"
	},
	{
		folder: "2_f",
		file: "06-publish.sql",
		sha256: "296f9fc1fb17316a8b0bdd5c504ee22166bb1292a0cd4a7f62f134e794364db6"
	}
]

/** The six level schemas the timeback history owns (OWNERSHIP.md, history A), its ledger in `qti`. */
export const v1Schemas = [
	"qti",
	"qti_traits",
	"rubrics",
	"timeback_stored",
	"timeback",
	"timeback_lists"
] as const

/** The v1 roles the SQL names by psql variable, each created as the run's prefix and this name. */
export const v1Roles = [
	"timeback_lists__loader",
	"timeback_lists__metadata",
	"timeback_lists__reader",
	"timeback_lists__scan",
	"timeback_lists__writer",
	"timeback_lists__timeback_loader_app",
	"timeback_lists__timeback_metadata_app",
	"timeback_lists__timeback_reader_app",
	"timeback_lists__timeback_scan_app",
	"timeback_lists__timeback_writer_app"
] as const

/**
 * The approved Next names of qti's six levels (QTI-V1-NAMES, approved by Bjorn): each v1 schema and the schema it
 * becomes under key qti, the production deployment's `timeback` prefix dropped in place.
 */
export const qtiNames: Readonly<Record<(typeof v1Schemas)[number], string>> = {
	qti: "qti_content",
	qti_traits: "qti_traits",
	rubrics: "qti_rubrics",
	timeback_stored: "qti_history",
	timeback: "qti_current",
	timeback_lists: "qti_lists"
}

/** A v1 relation `schema.table` under its approved Next schema. */
export const qtiRelation = (relation: string): string => {
	const [schema, table] = Str.split(".")(relation)
	const named = Arr.findFirst(Rec.toEntries(qtiNames), ([v1]) => v1 === schema)
	return `${named._tag === "Some" ? named.value[1] : schema}.${table ?? ""}`
}
