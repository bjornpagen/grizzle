||| The row types of an installation's four private tables in `__grizzle_<key>` (names locked by Bjorn, 14 Dec):
||| installation, migration_history, binding_manifest and binding_lease. Frozen here, types first, for CUTOVER-CONVERT
||| and GRADE; Migrate.Generation and Migrate.Retire decide over them, and C-DDL prints their tables. No column is
||| nullable and no row means "maybe": each sum type's arms carry their own fields, spelled in SQL as a
||| discriminator column and CHECKs (pg19-generations-internals.sql is the PostgreSQL 19 proof of the spelling).
module Grizzle.Migrate.Rows

import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Migrate.Generation

%default total

||| Whether the installation serves, or is fenced for a breaking migration's first change.
public export
data InstallationState = Serving | Migrating

||| The live interface generations: one settled, or a previous and its successor (`generations int[]` of 1 or 2
||| consecutive numbers).
public export
data LiveGenerations = SettledAt Nat | TransitionFrom Nat

||| Where the installation's den roots are recorded: no den flow, or the schema layer holding `flow_root`.
public export
data DenLayer = NoDen | DenAt String

||| How the history began: a fresh install, or the Next-native baseline of a converted installation over the v1 head the
||| one-shot conversion hands over and the predecessor digest it computed under the fence (SHA-256 of the head, the v1
||| manifest manifest digest and the frozen catalog, grants and row counts). History row 0 holds the head, with the predecessor as
||| its contract; row 1 the baseline.
public export
data Origin : Type where
  Fresh : Origin
  Converted : (v1Head : Applied) -> (predecessor : Digest) -> Origin

||| `installation`: one row, the declared key and the facts every binding check reads under its lock.
public export
record InstallationRow where
  constructor MkInstallationRow
  key : InstallationKey
  firstFolder : String
  state : InstallationState
  contract : Digest
  rollback : List Digest
  generations : LiveGenerations
  den : DenLayer

||| `migration_history`: one row per applied folder, in order. A contract is recorded exactly when a row holds it.
public export
record HistoryRow where
  constructor MkHistoryRow
  ordinal : Nat
  folder : String
  snapshot : Digest
  contract : Digest

||| The plan-advice mode a plan case is verified under (`generation` 0 or 1 in a case or verdict row).
public export
data CaseMode = ModeOff | ModeOn

||| What a manifest row states about its contract (`fact` 'pin', 'case' or 'verdict').
public export
data ManifestFact : Type where
  ||| An import (owner the exporter) or a published export (owner this installation) at a generation, by the digest of
  ||| its definition.
  Pin : (owner : InstallationKey) -> (layer, relation : String) -> (generation : Nat) -> (definition : Digest) -> ManifestFact
  ||| An expected plan case of the contract, written by migrate: the read role, the statement's content name, the mode,
  ||| the digest of the statement's text and advice.
  PlanCase : (role, statement : String) -> CaseMode -> (statementDigest : Digest) -> ManifestFact
  ||| A passing verdict of that case, written by `grizzle verify` only when it passes: the same key and digest.
  PlanVerdict : (role, statement : String) -> CaseMode -> (statementDigest : Digest) -> ManifestFact

||| `binding_manifest`: what a contract binds.
public export
record ManifestRow where
  constructor MkManifestRow
  contract : Digest
  fact : ManifestFact

||| `binding_lease`: a program image's lease of its contract; live until `leasedUntilMillis` (epoch milliseconds).
public export
record LeaseRow where
  constructor MkLeaseRow
  contract : Digest
  fingerprint : String
  leasedUntilMillis : Integer

||| QTI's conversion: PS-1280's timeback installation at v1 head 2_f, fingerprint 565d1915 (qti-pie T1 1e9f4c6a,
||| grizzle 2248ec04; heads drop ~/.cache/qti-service/cutover3/heads/qti/HEADS.md). The key `qti` is that history
||| alone; metis and analytics are fresh installs.
public export
qtiV1HeadFolder : String
qtiV1HeadFolder = "2_f"

public export
qtiV1HeadFingerprint : String
qtiV1HeadFingerprint = "565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb"
