# Neon review: the CLI: generate, migrate apply and drift (call 2 of 6)

Call `cli.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/grizzle/src/cli/generate.ts (lines 1395 to 1527; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`packages/grizzle/src/cli/generate.ts` — `commitSchemaDraft` (lines 1459–1487): non-exhaustive `if` cascade with unchecked fallthrough to `"drafted"`**
   > **Status:** fixed f63e5008 — commitSchemaDraft is one exhaustive switch (draft.kind) of four cases and no default, the lint's switch-exhaustiveness-check and noImplicitReturns refusing a kind without its case.

   - **Why it matters:** Violates exhaustive tag dispatch (SKILL.md Move 6). `commitSchemaDraft` checks `"unchanged"`, `"rederived"`, and `"custom"` with separate `if` guards and falls through into the `"drafted"` path without checking `draft.kind === "drafted"` or proving exhaustiveness with `never`. If a new variant is added to `StagedDraft` that also carries `folder` and `manifest`, `commitSchemaDraft` compiles with no error, runs `commitFolder` and `commitSnapshotFiles`, and silently emits `{ kind: "drafted", ... }` in `Written` / `SchemaGenerateReport`. Even a new variant without those fields only fails with an incidental property error on `draft.folder` or `draft.manifest` rather than an exhaustiveness error on `draft.kind`.
   - **Concrete change:** Replace the `if` cascade, unchecked fallthrough, and four intermediate `const <arm>: Written = ...` bindings with an exhaustive `switch (draft.kind)` ending in a `never` check:
     ```ts
     const commitSchemaDraft = Effect.fn("commitSchemaDraft")(function* (
     	draft: StagedDraft
     ): Effect.fn.Return<Written, CliError, FileSystem.FileSystem | Path.Path> {
     	const { schema } = draft
     	switch (draft.kind) {
     		case "unchanged":
     			return { kind: "unchanged" } satisfies Written
     		case "rederived":
     			return {
     				kind: "rederived",
     				snapshotPaths: yield* commitSnapshotFiles(schema.declared, draft.staging, draft.manifest)
     			} satisfies Written
     		case "custom": {
     			const path = yield* commitFolder(schema.declared, draft.staging, draft.folder.name)
     			return { kind: "custom", folder: draft.folder, path } satisfies Written
     		}
     		case "drafted": {
     			const path = yield* commitFolder(schema.declared, draft.staging, draft.folder.name)
     			const snapshotPaths = yield* commitSnapshotFiles(
     				schema.declared,
     				draft.staging,
     				draft.manifest
     			)
     			return { kind: "drafted", folder: draft.folder, path, snapshotPaths } satisfies Written
     		}
     		default: {
     			const exhaustive: never = draft
     			return exhaustive
     		}
     	}
     })
     ```
   - **Deletes & prevents:** Deletes three scattered `if` branches, the implicit fallthrough arm, and four throwaway typed locals; makes adding a `StagedDraft` variant without handling it in `commitSchemaDraft` (or silently mislabeling it as `"drafted"`) a compile error.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). The status cascade in commitSchemaDraft (packages/grizzle/src/cli/generate.ts:1459) ends in an implicit 'drafted' fallthrough instead of an exhaustive match, so a new draft state silently reports as drafted. Replace it with an exhaustive switch over the draft outcome. At `packages/grizzle/src/cli/generate.ts:1459`.

2. **`packages/grizzle/src/cli/generate.ts` — `abandonedSchemas` (lines 1401–1429) and `generateMigrations` (lines 1494–1526): config-wide directory scan repeated per schema inside `draftFor`**
   > **Status:** fixed 7c48f96b — the migrations directory is listed once as a command starts (files.ts listMigrations) and abandonedSchemas reads that listing once per generate; check, committedInstallations and readSchemaTree read the same listing, so no command lists or stats it twice.

   - **Why it matters:** `abandonedSchemas` is file-private, is not called by `generateMigrations`, `commitDraft`, or `commitSchemaDraft`, and takes only `config: LoadedConfig`—its result is an invariant of the migrations directory and `config.schemas`, not of any single schema `s`. Because `generateMigrations` loops over `schemas` calling `draftFor(config, s, options)` without hoisting or memoizing `abandonedSchemas(config)`, every schema undergoing a first draft re-checks `fs.exists(config.migrations)`, re-reads `visibleEntries(fs, config.migrations)`, rebuilds `new Set(Arr.map(config.schemas, (s) => s.ident))`, and re-stats every unconfigured entry. That puts multi-schema first drafts (including post-purge regeneration across all schemas in a config) at $O(S \cdot D)$ filesystem operations instead of $O(D)$ (a cost above its first-principles bound), bills repository-wide I/O inside each schema's `{ name: "schema", of: [s.declared] }` phase, and violates SKILL.md Move 2 (parse boundary state once, share the immutable result downstream) by allowing schemas in one run to observe different filesystem snapshots.
   - **Concrete change:** Memoize `abandonedSchemas(config)` lazily once per `generateMigrations` call via `Effect.cached` and pass the cached `Effect.Effect<ReadonlyArray<AbandonedSchema>, CliError>` into `draftFor`:
     ```ts
     export const generateMigrations = Effect.fn("generate")(function* (
     	config: LoadedConfig,
     	options: GenerateOptions
     ): Effect.fn.Return<
     	ReadonlyArray<SchemaGenerateReport>,
     	CliError,
     	FileSystem.FileSystem | Path.Path
     > {
     	const schemas = yield* Effect.fromResult(selectSchemas(config, options))
     	return yield* Effect.scoped(
     		Effect.gen(function* () {
     			const abandoned = yield* Effect.cached(abandonedSchemas(config))
     			const drafts: Array<StagedDraft> = []
     			for (const s of schemas) {
     				const draft = yield* phasedEffect(
     					options.phases,
     					{ name: "schema", of: [s.declared] },
     					draftFor(config, s, options, abandoned)
     				)
     				drafts.push(draft)
     			}
     			const reports: Array<SchemaGenerateReport> = []
     			for (const d of drafts) {
     				const report = yield* phasedEffect(
     					options.phases,
     					{ name: "write", of: [d.schema.declared] },
     					commitDraft(d)
     				)
     				reports.push(report)
     			}
     			return reports
     		})
     	)
     })
     ```
     Inside `draftFor`, replace direct `abandonedSchemas(config)` calls with `yield* abandoned`.
   - **Deletes & prevents:** Deletes per-schema re-scans of `config.migrations` and repeated `configured` set construction while keeping incremental runs (zero first-draft schemas) at zero syscalls; eliminates $O(S \cdot D)$ scaling and mid-run divergence between schemas in the same `generateMigrations` invocation.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). abandonedSchemas (packages/grizzle/src/cli/generate.ts:1401) is recomputed for every schema that takes the empty-snapshot path (packages/grizzle/src/cli/generate.ts:1357), but its input does not depend on the schema. Compute it once per generateMigrations call and pass it down. At `packages/grizzle/src/cli/generate.ts:1401`.
