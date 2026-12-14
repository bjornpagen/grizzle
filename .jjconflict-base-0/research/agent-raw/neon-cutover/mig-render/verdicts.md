# Verdicts: mig-render
Status: exhausted (Neon v2 used up its budget on thinking and gave no answer) | Cost: $0.00

Neon answers used: none. Every question was answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | phases/files.ts::planFiles groups the plan's steps into files by slot, in the order slotFiles fixes, keeping each step's order. render/sql.ts spells each drafted statement once, and that one spelling becomes both the file's text and its record (spellFile; "spelled once for its file and its record"). meta.json's record is therefore the rendered text's own. migrate reads each file's standing against that record (folder.ts recordedStanding) and runs the file as written. |
| 2 | Holds | Identifiers are printed by quoteIdent. Literals and expressions go through the SQL printer (sql/print.ts), never spliced. The comment lines carry quoted identifiers, law and roster ids, and, in a loss marker, the abandoned schema's directory name as the CLI listed it. That directory name is the one raw text, and only whoever names the migrations directory's entries controls it. The commented loss statement must be decided by the reviewer before `grizzle check` and migrate admit the folder (lossDecisions). |
| 3 | Holds | generate never rewrites a committed folder. It drafts a new folder named by the second after the chain's last one (cli timestamp), stages it in a hidden scratch entry, and renames it into place, a rename that cannot replace a non-empty directory. A reviewer's edits in a committed folder are read only. migrate judges them by standing (asWritten, advised or unrecorded), and once a file is applied, by its digest. |
| 4 | Holds | The ledger keys a folder by its name and also checks both meta fingerprints (`moved`), the meta.json digest, and every file's SHA-256 (plan.ts appliedEdits). Two folders that share a name but differ in content are refused as edited or moved. Fingerprints are domain-separated SHA-256 over the canonical text (core/fingerprint.ts). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |
