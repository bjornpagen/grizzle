# Verdicts: cg-config
Status: stop | Cost: $0.97 (sum across all attempts)

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | Public library entry needs unexported brands and sets | PROVED | package.json exports '.' -> src/index.ts, which exports generate, GenerateRefused and the types GenerateConfig/GenerateInput/GenerateResult/SpecSource only. GenerateInput.document: DocumentUri (#model/brands.ts, minted by fixedDocumentUri/isDocumentUri) and documents: DocumentSet (#load/document-set.ts makeDocumentSet) have no door through the export, so no caller can build an input without internal imports; main.ts (specOf, configOf, documentSetOf) is the only builder. Holds: the published entry is uncallable. Not proved: the wishlist parts (a Stream config source, exporting checkGeneration/frontEnd/humanLine/classifyVerdict) are no rule's requirement; README states nothing imports the package. | Land |
| 2 | Operation-level boundOrigins diagnostics dropped | DISPROVED | normalize/servers.ts::boundOrigins draws its diagnostics only from context.config.acceptedOrigins (acceptedOrigin per entry), independent of the servers passed, so the root call's bound.diagnostics already hold every one and the per-table calls' discarded diagnostics are identical. Already judged the same way in round 2 (neon-r2 cg-front#2, refuted part). The redundant re-judging of acceptedOrigins per table is the parse-at-the-boundary defect proved under #7. | Drop |
| 3 | AuthorConfig.retrievalUri never reaches $ref resolution | PROVED | git grep retrievalUri at origin/main: read only in normalize/servers.ts::expandOrigins (relative server URLs, with a `retrievalUri ?? ""` sentinel). frontEnd/resolve/makeDocumentSet/report inputs use GenerateInput.document (the file: real-path URL or stdin:). So with retrievalUri set, one entry has two base URIs: relative $refs resolve against file:/stdin: (a --document https://... sibling never matches) while relative servers resolve against retrievalUri. validate takes no config, so it cannot see it either. | Land |
| 4 | configOf skips realPath, so the report's labels depend on symlinked paths | PROVED | specOf: fs.realPath(absolute) before toFileUrl; configOf: toFileUrl(path.resolve(configPath)) without realPath. report/index.ts::reportFile labels inputs[].document via model/uri.ts::documentLabel -> relativePath(entry segments, config segments); through a symlinked directory (macOS /var -> /private/var) the entry is /private/var/... and the config /var/..., so the config input's label becomes ../../../var/.../config.json instead of config.json, and generation-report.json differs by the directory the run was started from, against reportFile's JSDoc. | Land |
| 5 | verdict writes a whole generation to a temp dir, and an unreadable entry is a refused verdict | PROVED | verdictCommand makes a scoped temp dir and calls runGenerate -> generate -> writeFiles (lock, every file) to read result.diagnostics alone, though generate.ts::generation already returns them in memory. Entry read: generation maps readSpec's LoadRefusal to DocumentRefused, which verdictDiagnostics turns into stdout `refused`, exit 0; a --document member's LoadRefusal is caught in documentSetOf by loadRefused -> exit 1 with no verdict. Two load refusals of one kind end differently. | Land |
| 6 | generate --check ignores --report and prints no diagnostics | PROVED | generateCommand with flags.check calls checkGeneration (returns CheckDifference[] only, generation's diagnostics and report discarded) and returns before printDiagnostics and the --report json write: `--check --report json` is admitted and does nothing, and the run's notices and non-strict refusals are not printed. Not proved: validate's description; validate is documented (its JSDoc) as stages 1-4 over the document set without a config, by design. | Land |
| 7 | acceptedOrigins read as DocumentUri and re-judged downstream | PROVED | authorConfig reads acceptedOrigins as array(documentUri) (any URI: file:, stdin:, paths with query); normalize/servers.ts::acceptedOrigin then re-judges each entry (judge + `new URL(entry)`, notAnOrigin when pathname/search/hash) on every boundOrigins call (root and each servers table). Holds: parse at the boundary is broken. Not proved: the global allowInsecure and the split from servers.accepted (two different facts, accepting spec templates vs adding origins) are design choices no rule decides; the report's acceptedServers lists templates as documented and no doc requires it to list origins. | Land |
| 8 | security reserves the key add among scheme names; AddedScheme is a bag of optionals | PROVED | security reads `add` and treats every other key as a scheme name (Record.remove(object, "add")); AuthorSecurity's JSDoc says 'so no scheme is named add', so a document's components.securitySchemes.add can get no credential variable. addedScheme reads type: string with optional in/name/scheme/flows, so a type-inconsistent scheme passes decode and is refused later in normalize/security.ts. | Land |
| 9 | Naming overrides: querystring keys refused, skip beside names, unbranded parameter flag | PROVED | (1) parameterKeyPattern ^(?:cookie\|header\|path\|query):.+$ omits querystring, while model/entities.ts Parameter.location includes it and names/plan.ts::overrideKeysFor matches `${location}:${wireName}`, so a querystring parameter's flag cannot be renamed (CFG-1/unknown-key). (2) OperationOverride holds skip?: boolean beside command/aliases/group/fields/parameters, so {skip:true, command:'x'} is expressible. (3) ParameterOverride.flag?: string (nonEmptyText), {} admitted, folded later (names/plan.ts parameterName foldKebab), while FieldOverride.flag is a FlagName. Not proved: ConfigAlias.method mirrors the x-forge-aliases keys (design 4.4), a key name, not a command name; the empty byPointer key is reported as unmatched. Overlaps round 2 cg-front#10 (parameter keys to {location,name}), unlanded. | Land |
| 10 | Diagnostic sentinels leak the config's host path; human line omits the document | PROVED | names/plan.ts makeCollector.unmatched emits CFG-1/unmatched-override as a notice (non-strict) with section rowSections['CFG-1'] = none, and names/index.ts::toDiagnostic then sets openapi: "" and specSection: finding.document = the config's absolute file: URL; reportFile labels document and related only, so generation-report.json's notices carry the host path in specSection. author-config.ts::diagnose has the same sentinels (openapi "", specSection the config URI). fieldLabel splits the pointer and falls back to element; humanLine prints #pointer with no document, so a member's diagnostic in a --document/--ref-root run names no file. Sentinels and fieldLabel duplicate round 2 cg-front#5 (PROVED, unlanded); the report leak and the missing document are new. | Land |
| 11 | emitRefusal re-finds the operation with a die; report reads refused operations | PROVED | CliRefusal (emit/cli.ts) carries operation: Operation['key'] only, so emitRefusal re-finds the Operation in api.operations and Effect.die's on a miss; generation keeps two views (emittedApi for the domain module, api + refusedKeys for emitApi) and passes the unfiltered api to acceptedServers and nonStandardEntries, so a refused operation's own servers and non-standard markers still reach the report while commandNames excludes it. Not proved: emitScaffold reads only api.securitySchemes and webhooks (emit/readme.ts), not operations. | Land |
| 12 | generatorExitStatus re-derives what GenerateError already decided | PROVED | main.ts::generateCommand is the only src caller, always with _tag Written after generate succeeded; generation fails on any document refusal (DocumentRefused) and under strict on any refusal (StrictRefused), and CliRefusal.scope is the literal 'operation' (emit/cli.ts), so the call always returns 0. LockHeld is constructed only by test/report/report.fixtures.ts::outcomeOf. | Land |
| 13 | Report renames always empty; report input keeps optional fallbacks | PROVED | generate.ts passes renames: [] (its JSDoc: 'the names plan reports renames as notices only'); no src code fills it. GenerationReportInput makes commandNames, nonStandard, schemes, skipped optional with `?? []` in makeGenerationReport while generation always supplies them; authorSuppliedSchemes is omitted when empty unlike nonStandard/skipped. | Land |
| 14 | Verdict counts skipped operations as refused | PROVED | makeVerdict sets refused = total - generated; corpus/tools/run.ts computes total as every operation the walk finds and generated as bound --describe commands, so an operation the config skips (report.skipped, 'a recorded choice, not a refusal') is counted refused. No corpus config skips today, so no pinned verdict is wrong yet. | Land |
| 15 | Dead foldedTitle hint, one-key assertPatterns rule, optional defaults past the boundary | PROVED | foldedTitle: no src caller passes it (generate.ts readConfig passes {document}), so hintOf's missing-bin-name hint never fires (round 2 cg-front#10, PROVED, unlanded). assertPatterns: a reader `unsupported` and rule unsupported-key whose message names assertPatterns, for one key struct(..., false) would refuse as unknown-key. Defaults: allowInsecure, nonStandard.*, naming.*, security, servers stay optional and are re-defaulted downstream (servers.ts `=== true`, `?? []`; names/index.ts and names/plan.ts `?.` and `?? {}`; normalize/security.ts `?.add?.`). | Land |
| 16 | README quickstart cannot build outside a workspace; stale unsupported-body hint | PROVED | README's quickstart runs `cd acme-app && pnpm install && pnpm build` on a fresh --out dir, while its own Generated CLIs section (and docs/project.md, emit/package.ts cataloged) says the package names five deps as catalog: and must be a workspace member whose catalog holds them, so the quickstart fails as written. emitHints['unsupported-body'] says 'Text and form request bodies ... are not emitted yet', but emit/cli.ts emits text (Input.sequentialBody) and form (Input.structuredBody) and refuses only SSE and multipart the writer cannot send exactly (UnsupportedBody sites at 1163, 1220, 1229, 1321). README's body-encoding promise stands (the refusals are diagnosed). | Land |

## 1. Public library entry needs unexported brands and sets

**Evidence:** package.json exports '.' -> src/index.ts, which exports generate, GenerateRefused and the types GenerateConfig/GenerateInput/GenerateResult/SpecSource only. GenerateInput.document: DocumentUri (#model/brands.ts, minted by fixedDocumentUri/isDocumentUri) and documents: DocumentSet (#load/document-set.ts makeDocumentSet) have no door through the export, so no caller can build an input without internal imports; main.ts (specOf, configOf, documentSetOf) is the only builder. Holds: the published entry is uncallable. Not proved: the wishlist parts (a Stream config source, exporting checkGeneration/frontEnd/humanLine/classifyVerdict) are no rule's requirement; README states nothing imports the package.

**Proposed fix:** Move main.ts's input building (specOf, configOf, documentSetOf) behind the entry so generate takes the operator's raw facts (spec path or stream, config path, document pairs, ref root) and mints DocumentUri and DocumentSet itself; main.ts calls the same entry, deleting its private builders.

**Files:** packages/cli-generator/src/index.ts, packages/cli-generator/src/generate.ts, packages/cli-generator/src/main.ts

## 3. AuthorConfig.retrievalUri never reaches $ref resolution

**Evidence:** git grep retrievalUri at origin/main: read only in normalize/servers.ts::expandOrigins (relative server URLs, with a `retrievalUri ?? ""` sentinel). frontEnd/resolve/makeDocumentSet/report inputs use GenerateInput.document (the file: real-path URL or stdin:). So with retrievalUri set, one entry has two base URIs: relative $refs resolve against file:/stdin: (a --document https://... sibling never matches) while relative servers resolve against retrievalUri. validate takes no config, so it cannot see it either.

**Proposed fix:** The entry's retrieval URI is one input fact: a --retrieval-uri on generate/validate/verdict sets GenerateInput.document (the file's real-path URL when absent), which resolve, the document set and servers all read; delete AuthorConfig.retrievalUri, its reader and the `?? ""` sentinel.

**Files:** packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/main.ts, packages/cli-generator/src/generate.ts, packages/cli-generator/src/normalize/servers.ts

## 4. configOf skips realPath, so the report's labels depend on symlinked paths

**Evidence:** specOf: fs.realPath(absolute) before toFileUrl; configOf: toFileUrl(path.resolve(configPath)) without realPath. report/index.ts::reportFile labels inputs[].document via model/uri.ts::documentLabel -> relativePath(entry segments, config segments); through a symlinked directory (macOS /var -> /private/var) the entry is /private/var/... and the config /var/..., so the config input's label becomes ../../../var/.../config.json instead of config.json, and generation-report.json differs by the directory the run was started from, against reportFile's JSDoc.

**Proposed fix:** One file-document door (realPath then toFileUrl) that specOf and configOf both call, deleting configOf's own conversion.

**Files:** packages/cli-generator/src/main.ts

## 5. verdict writes a whole generation to a temp dir, and an unreadable entry is a refused verdict

**Evidence:** verdictCommand makes a scoped temp dir and calls runGenerate -> generate -> writeFiles (lock, every file) to read result.diagnostics alone, though generate.ts::generation already returns them in memory. Entry read: generation maps readSpec's LoadRefusal to DocumentRefused, which verdictDiagnostics turns into stdout `refused`, exit 0; a --document member's LoadRefusal is caught in documentSetOf by loadRefused -> exit 1 with no verdict. Two load refusals of one kind end differently.

**Proposed fix:** verdict runs the in-memory generation (generate.ts exports it) and classifies its diagnostics, deleting the temp dir, the lock and the writes; the entry's bytes are read where the set's members are (one load step before generation), so an unreadable entry and an unreadable member exit alike.

**Files:** packages/cli-generator/src/main.ts, packages/cli-generator/src/generate.ts

## 6. generate --check ignores --report and prints no diagnostics

**Evidence:** generateCommand with flags.check calls checkGeneration (returns CheckDifference[] only, generation's diagnostics and report discarded) and returns before printDiagnostics and the --report json write: `--check --report json` is admitted and does nothing, and the run's notices and non-strict refusals are not printed. Not proved: validate's description; validate is documented (its JSDoc) as stages 1-4 over the document set without a config, by design.

**Proposed fix:** checkGeneration returns the generation's diagnostics and report beside its differences and generateCommand prints both on either path, so --check differs from a write only in comparing instead of writing; one print path.

**Files:** packages/cli-generator/src/main.ts, packages/cli-generator/src/generate.ts

## 7. acceptedOrigins read as DocumentUri and re-judged downstream

**Evidence:** authorConfig reads acceptedOrigins as array(documentUri) (any URI: file:, stdin:, paths with query); normalize/servers.ts::acceptedOrigin then re-judges each entry (judge + `new URL(entry)`, notAnOrigin when pathname/search/hash) on every boundOrigins call (root and each servers table). Holds: parse at the boundary is broken. Not proved: the global allowInsecure and the split from servers.accepted (two different facts, accepting spec templates vs adding origins) are design choices no rule decides; the report's acceptedServers lists templates as documented and no doc requires it to list origins.

**Proposed fix:** Decode acceptedOrigins at the config boundary into a branded Origin (scheme://host[:port], https unless allowInsecure), with its CFG-1 refusal there; boundOrigins reads the parsed origins, deleting acceptedOrigin and its per-call diagnostics.

**Files:** packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/normalize/servers.ts

## 8. security reserves the key add among scheme names; AddedScheme is a bag of optionals

**Evidence:** security reads `add` and treats every other key as a scheme name (Record.remove(object, "add")); AuthorSecurity's JSDoc says 'so no scheme is named add', so a document's components.securitySchemes.add can get no credential variable. addedScheme reads type: string with optional in/name/scheme/flows, so a type-inconsistent scheme passes decode and is refused later in normalize/security.ts.

**Proposed fix:** The JSON shape mirrors AuthorSecurity: security.credentials.<scheme>.env beside security.add, deleting the reserved key; AddedScheme decodes into a union by type (apiKey {in,name}, http {scheme}, oauth2 {flows}, ...), so normalize's re-checks of its fields go.

**Files:** packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/normalize/security.ts, packages/cli-generator/src/names/index.ts, packages/cli-generator/src/names/plan.ts

## 9. Naming overrides: querystring keys refused, skip beside names, unbranded parameter flag

**Evidence:** (1) parameterKeyPattern ^(?:cookie|header|path|query):.+$ omits querystring, while model/entities.ts Parameter.location includes it and names/plan.ts::overrideKeysFor matches `${location}:${wireName}`, so a querystring parameter's flag cannot be renamed (CFG-1/unknown-key). (2) OperationOverride holds skip?: boolean beside command/aliases/group/fields/parameters, so {skip:true, command:'x'} is expressible. (3) ParameterOverride.flag?: string (nonEmptyText), {} admitted, folded later (names/plan.ts parameterName foldKebab), while FieldOverride.flag is a FlagName. Not proved: ConfigAlias.method mirrors the x-forge-aliases keys (design 4.4), a key name, not a command name; the empty byPointer key is reported as unmatched. Overlaps round 2 cg-front#10 (parameter keys to {location,name}), unlanded.

**Proposed fix:** Decode parameter keys into {location, name} from the entities' location roster (querystring included); OperationOverride a union Skip | Named; ParameterOverride {flag: FlagName} required, deleting the regex and the later fold check.

**Files:** packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/names/plan.ts, packages/cli-generator/src/names/index.ts

## 10. Diagnostic sentinels leak the config's host path; human line omits the document

**Evidence:** names/plan.ts makeCollector.unmatched emits CFG-1/unmatched-override as a notice (non-strict) with section rowSections['CFG-1'] = none, and names/index.ts::toDiagnostic then sets openapi: "" and specSection: finding.document = the config's absolute file: URL; reportFile labels document and related only, so generation-report.json's notices carry the host path in specSection. author-config.ts::diagnose has the same sentinels (openapi "", specSection the config URI). fieldLabel splits the pointer and falls back to element; humanLine prints #pointer with no document, so a member's diagnostic in a --document/--ref-root run names no file. Sentinels and fieldLabel duplicate round 2 cg-front#5 (PROVED, unlanded); the report leak and the missing document are new.

**Proposed fix:** Diagnostic's provenance is a union (OpenAPI section with its openapi and anchor | author config, no section), so no config URI sits in specSection; humanLine takes the entry and prints a non-entry document's label (documentLabel) before #pointer.

**Files:** packages/cli-generator/src/model/diagnostic.ts, packages/cli-generator/src/names/index.ts, packages/cli-generator/src/names/plan.ts, packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/report/index.ts, packages/cli-generator/src/report/human.ts, packages/cli-generator/src/main.ts

## 11. emitRefusal re-finds the operation with a die; report reads refused operations

**Evidence:** CliRefusal (emit/cli.ts) carries operation: Operation['key'] only, so emitRefusal re-finds the Operation in api.operations and Effect.die's on a miss; generation keeps two views (emittedApi for the domain module, api + refusedKeys for emitApi) and passes the unfiltered api to acceptedServers and nonStandardEntries, so a refused operation's own servers and non-standard markers still reach the report while commandNames excludes it. Not proved: emitScaffold reads only api.securitySchemes and webhooks (emit/readme.ts), not operations.

**Proposed fix:** emitCli returns the partition (emitted operations, refusals each carrying its Operation) and every later stage, emitApi and the report included, reads the emitted list, deleting refusedKeys, emittedApi, refusedBy, the lookup and its die.

**Files:** packages/cli-generator/src/emit/cli.ts, packages/cli-generator/src/generate.ts, packages/cli-generator/src/emit/api.ts

## 12. generatorExitStatus re-derives what GenerateError already decided

**Evidence:** main.ts::generateCommand is the only src caller, always with _tag Written after generate succeeded; generation fails on any document refusal (DocumentRefused) and under strict on any refusal (StrictRefused), and CliRefusal.scope is the literal 'operation' (emit/cli.ts), so the call always returns 0. LockHeld is constructed only by test/report/report.fixtures.ts::outcomeOf.

**Proposed fix:** A written generation exits 0 by construction: delete GeneratorOutcome, generatorExitStatus, its call and the test arm that builds LockHeld; exit status is the failure class alone.

**Files:** packages/cli-generator/src/report/index.ts, packages/cli-generator/src/main.ts, packages/cli-generator/test/report/report.fixtures.ts, packages/cli-generator/test/report/report.test.ts

## 13. Report renames always empty; report input keeps optional fallbacks

**Evidence:** generate.ts passes renames: [] (its JSDoc: 'the names plan reports renames as notices only'); no src code fills it. GenerationReportInput makes commandNames, nonStandard, schemes, skipped optional with `?? []` in makeGenerationReport while generation always supplies them; authorSuppliedSchemes is omitted when empty unlike nonStandard/skipped.

**Proposed fix:** Delete renames from GenerationReport and its input; make the four inputs required and drop the `?? []`; authorSuppliedSchemes always present, empty when none.

**Files:** packages/cli-generator/src/report/index.ts, packages/cli-generator/src/generate.ts, packages/cli-generator/test/report/report.fixtures.ts

## 14. Verdict counts skipped operations as refused

**Evidence:** makeVerdict sets refused = total - generated; corpus/tools/run.ts computes total as every operation the walk finds and generated as bound --describe commands, so an operation the config skips (report.skipped, 'a recorded choice, not a refusal') is counted refused. No corpus config skips today, so no pinned verdict is wrong yet.

**Proposed fix:** VerdictInput.operations is the partition {generated, refused, skipped} (skipped from the report), total derived as their sum and skipped stated in the verdict counts, deleting the subtraction.

**Files:** packages/cli-generator/src/report/verdict.ts, packages/cli-generator/src/model/verdict.ts, packages/cli-generator/corpus/tools/run.ts

## 15. Dead foldedTitle hint, one-key assertPatterns rule, optional defaults past the boundary

**Evidence:** foldedTitle: no src caller passes it (generate.ts readConfig passes {document}), so hintOf's missing-bin-name hint never fires (round 2 cg-front#10, PROVED, unlanded). assertPatterns: a reader `unsupported` and rule unsupported-key whose message names assertPatterns, for one key struct(..., false) would refuse as unknown-key. Defaults: allowInsecure, nonStandard.*, naming.*, security, servers stay optional and are re-defaulted downstream (servers.ts `=== true`, `?? []`; names/index.ts and names/plan.ts `?.` and `?? {}`; normalize/security.ts `?.add?.`).

**Proposed fix:** Delete foldedTitle, hintOf and AuthorConfigContext's second field; delete unsupported and the unsupported-key rule (assertPatterns becomes an unknown key); decode the documented defaults into required fields (false, [], {}) so every downstream `?? `, `?.` and `=== true` on them goes.

**Files:** packages/cli-generator/src/model/author-config.ts, packages/cli-generator/src/normalize/servers.ts, packages/cli-generator/src/normalize/security.ts, packages/cli-generator/src/normalize/parameters.ts, packages/cli-generator/src/names/index.ts, packages/cli-generator/src/names/plan.ts

## 16. README quickstart cannot build outside a workspace; stale unsupported-body hint

**Evidence:** README's quickstart runs `cd acme-app && pnpm install && pnpm build` on a fresh --out dir, while its own Generated CLIs section (and docs/project.md, emit/package.ts cataloged) says the package names five deps as catalog: and must be a workspace member whose catalog holds them, so the quickstart fails as written. emitHints['unsupported-body'] says 'Text and form request bodies ... are not emitted yet', but emit/cli.ts emits text (Input.sequentialBody) and form (Input.structuredBody) and refuses only SSE and multipart the writer cannot send exactly (UnsupportedBody sites at 1163, 1220, 1229, 1321). README's body-encoding promise stands (the refusals are diagnosed).

**Proposed fix:** The quickstart states the workspace step (the --out dir listed in pnpm-workspace.yaml with the five catalog entries) before pnpm install; the hint names what is refused: SSE request bodies and multipart bodies the writer cannot send exactly.

**Files:** packages/cli-generator/README.md, packages/cli-generator/src/generate.ts
