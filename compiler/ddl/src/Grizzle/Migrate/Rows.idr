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

||| What a manifest row states about its contract (`fact` 'pin', 'case' or 'verdict').
public export
data ManifestFact = Pin | PlanCase | PlanVerdict

||| `binding_manifest`: one meaning per column for every fact (`nameSpace` is the column `namespace`, an Idris keyword). The contract relies on the thing identified by
||| (owner, namespace, name, version) having content `digest`. A pin: an export (owner the exporter for an import, this
||| installation for its own published export), namespace its layer, name its relation, version its generation, digest
||| its definition's. A plan case: owner this installation, namespace the read role, name the statement's content name,
||| version the advice mode (0 off, 1 on), digest the statement's; written by migrate. A plan verdict: the same identity
||| and digest, written by `grizzle verify` only when the case passes.
public export
record ManifestRow where
  constructor MkManifestRow
  contract : Digest
  fact : ManifestFact
  owner : InstallationKey
  nameSpace : String
  name : String
  version : Nat
  digest : Digest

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
