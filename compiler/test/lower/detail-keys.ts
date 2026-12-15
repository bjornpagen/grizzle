/**
 * Reads one DETAIL text (argv[2]) as packages/run's kit.detailKeys does and prints the keys as JSON, for pg19-qti.sh's
 * round trip against PostgreSQL's own reading of the same array.
 */
import { kit } from "@bjornpagen/grizzle-run"
import { jsonText } from "@bjornpagen/grizzle-text/utf8"

console.log(jsonText(kit.detailKeys(process.argv[2] ?? "")))
