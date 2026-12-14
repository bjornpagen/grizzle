||| An installation's identity, its history, and its interface generations (SPINE 16.1, 16.1a b).
|||
||| Identity. An installation is named by the key its author declares (grizzle.config.ts's `installations` record key),
||| never by a layer: not v1's `layers[0]` and not Next's top layer. Both derive identity from a layer, so adding a layer
||| above the root, or reordering roots, names a new internals schema `__grizzle_<name>` with an empty history beside the
||| old one: the history forks and the next migrate installs fresh over live data. The declared key names the internals
||| schema, the history folder and the apply-lock namespace; the history holds the key and its first folder; every
||| append reads both, and the history's head, under the history's lock and is refused unless all three agree
||| (`checkAppend`). A layer change with the key and history equal is an ordinary diff in the same history.
|||
||| Generations. An installation publishes its exports at a numbered interface generation and keeps at most two live:
||| `Settled g`, or `Transition prev next` with `next = S prev`. A consumer's import names a generation and is admitted
||| only while the window holds it (`admit`). An interface change opens the next generation from `Settled` only: while a
||| transition is open, a proposed interface that changes an export's interface or definition again is refused
||| (`propose`), so no consumer is ever asked to follow a third generation. The window closes only by retirement
||| (Migrate.Retire), which needs a discharge read from recorded facts.
module Grizzle.Migrate.Generation

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Json

%default total

------------------------------------------------------------------------------------------------------------------------
-- The declared key

||| An installation's declared key: `[a-z][a-z0-9]*`, not `pg` or `grizzle`, at most 53 bytes so `__grizzle_<key>`
||| fits PostgreSQL's 63-byte names. Made only by `installationKey`.
export
data InstallationKey : Type where
  MkInstallationKey : String -> InstallationKey

export
installationKeyText : InstallationKey -> String
installationKeyText (MkInstallationKey s) = s

export
Eq InstallationKey where
  MkInstallationKey a == MkInstallationKey b = a == b

export
Ord InstallationKey where
  compare (MkInstallationKey a) (MkInstallationKey b) = compare a b

||| Why a text is not an installation key.
public export
data KeyFault = KeyEmpty | KeyNotLowerFirst Char | KeyNotLowerOrDigit Char | KeyTooLong Nat | KeyReserved String

lowerOrDigit : Char -> Bool
lowerOrDigit c = orB (andB (c >= 'a') (c <= 'z')) (andB (c >= '0') (c <= '9'))

public export
data KeyCheck = IsKey InstallationKey | NotKey String KeyFault

export
installationKey : String -> KeyCheck
installationKey s = case unpack s of
  [] => NotKey s KeyEmpty
  (c :: cs) =>
    if not (andB (c >= 'a') (c <= 'z')) then NotKey s (KeyNotLowerFirst c)
    else case findFirst (not . lowerOrDigit) cs of
      Found b => NotKey s (KeyNotLowerOrDigit b)
      Missing =>
        if length s > 53 then NotKey s (KeyTooLong (length s))
        else if orB (s == "pg") (s == "grizzle") then NotKey s (KeyReserved s)
        else IsKey (MkInstallationKey s)

||| The internals schema the key names: `__grizzle_<key>`.
export
internalsOf : InstallationKey -> String
internalsOf k = "__grizzle_" ++ installationKeyText k

------------------------------------------------------------------------------------------------------------------------
-- The history and an append

||| An applied migration folder, by its name and the digest of the snapshot it leaves.
public export
record Applied where
  constructor MkApplied
  folder : String
  snapshot : Digest

||| An installation's history as read under its lock: none in this database yet, or the key it holds, its first folder,
||| its head (the last folder applied) and every folder it has applied.
public export
data HistoryRead = NoHistory | HistoryAt InstallationKey Applied Applied (List String)

||| What a migrate run appends: the first folder of a fresh installation, the baseline of a converted one, or a folder
||| over the head it was generated from (its predecessor, read from the committed snapshot).
public export
data AppendOf : Type where
  First : InstallationKey -> Applied -> AppendOf
  ||| A converted installation's Next-native baseline: the history's first row holds the v1 head the one-shot conversion
  ||| (outside Next) hands over, by folder and fingerprint, and its second the baseline built from the desired
  ||| catalog, whose predecessor that head is; the conversion's predecessor digest (the head, the v1 manifest digest and the
  ||| frozen catalog, grants and row counts) is bound beside the head. Next reads no v1 file: these are three values.
  Adopt : InstallationKey -> (v1Head : Applied) -> (predecessor : Digest) -> (baseline : Applied) -> AppendOf
  After : InstallationKey -> (first, predecessor : Applied) -> Applied -> AppendOf

||| Why an append is refused. Each names both sides.
public export
data AppendRefusal : Type where
  ForeignHistory : (recorded, declared : InstallationKey) -> AppendRefusal
  OtherHistory : (recorded, committed : String) -> AppendRefusal
  HeadMoved : (recorded, predecessor : Applied) -> AppendRefusal
  FreshOverHistory : InstallationKey -> Applied -> AppendRefusal
  NoHistoryToFollow : InstallationKey -> Applied -> AppendRefusal
  AlreadyApplied : Applied -> AppendRefusal

sameApplied : Applied -> Applied -> Bool
sameApplied a b = andB (a.folder == b.folder) (a.snapshot == b.snapshot)

||| An append the history admits: made only by `checkAppend`, from the history as read under its lock.
export
data Appendable : HistoryRead -> AppendOf -> Type where
  MkAppendable : Appendable l a

public export
data AppendCheck : HistoryRead -> AppendOf -> Type where
  Appends : Appendable l a -> AppendCheck l a
  AppendRefused : AppendRefusal -> AppendCheck l a

||| The identity and history check before any append: a fresh append only to no history; a following append only to
||| the history of its own key, whose first folder is its history's, whose head is its predecessor, and which does not
||| holds no folder of the appended one's name (a replay of any applied folder is refused, never applied twice).
export
checkAppend : (l : HistoryRead) -> (a : AppendOf) -> AppendCheck l a
checkAppend NoHistory (First _ _) = Appends MkAppendable
checkAppend (HistoryAt k _ h _) (First _ _) = AppendRefused (FreshOverHistory k h)
checkAppend NoHistory (Adopt _ _ _ _) = Appends MkAppendable
checkAppend (HistoryAt k _ h _) (Adopt _ _ _ _) = AppendRefused (FreshOverHistory k h)
checkAppend NoHistory (After k _ p _) = AppendRefused (NoHistoryToFollow k p)
checkAppend (HistoryAt rk rf rh folders) (After k f p new) =
  if not (rk == k) then AppendRefused (ForeignHistory rk k)
  else if not (rf.folder == f.folder) then AppendRefused (OtherHistory rf.folder f.folder)
  else if any (== new.folder) folders then AppendRefused (AlreadyApplied new)
  else if not (sameApplied rh p) then AppendRefused (HeadMoved rh p)
  else Appends MkAppendable

------------------------------------------------------------------------------------------------------------------------
-- Interface generations

||| A role an export is released to: a login role of a consumer installation.
public export
record ConsumerRole where
  constructor MkConsumerRole
  installation : InstallationKey
  loginRole : String

export
Eq ConsumerRole where
  a == b = andB (a.installation == b.installation) (a.loginRole == b.loginRole)

||| One export, exactly C-DESC's Desc v4 `ExportInterface` {advice, definitionDigest, heading, imports, keys, layer,
||| monotone, name, roles}, held verbatim (`entry`) so generate copies it and never translates; its name, roles and
||| definition digest are read out for admission. Two entries are the same export interface exactly when their texts
||| are equal.
public export
record ExportEntry where
  constructor MkExportEntry
  name : String
  roles : List ConsumerRole
  definitionDigest : Digest
  entry : Json

||| An installation's interface at one generation, C-DESC's `Interface` {exports, generation, installation}: generation
||| at least 1, exports in increasing name order.
public export
record InterfaceGen where
  constructor MkInterfaceGen
  installation : InstallationKey
  number : Nat
  exports : List ExportEntry

||| At most two live generations: one settled, or a previous and its successor of the same installation.
public export
data Window : Type where
  Settled : (current : InterfaceGen) -> Window
  Transition : (prev, next : InterfaceGen) -> (0 succ : next.number = S prev.number)
            -> (0 same : prev.installation = next.installation) -> Window

export
windowInstallation : Window -> InstallationKey
windowInstallation (Settled g) = g.installation
windowInstallation (Transition p _ _ _) = p.installation

||| The live generations: one settled, or the previous then the next.
export
liveGens : Window -> List InterfaceGen
liveGens (Settled g) = [g]
liveGens (Transition p n _ _) = [p, n]

export
liveNumbers : Window -> List Nat
liveNumbers w = map (.number) (liveGens w)

||| A consumer's import as its binding states it: the owner installation it declares, the export, the generation and
||| the consumer role it reads as.
public export
record ImportRef where
  constructor MkImportRef
  owner : InstallationKey
  exportName : String
  generation : Nat
  role : ConsumerRole

||| An import admitted: its owner is the window's installation, its generation is live, the generation holds the export
||| and releases it to the role. Made only by `admit`.
export
data Admitted : Window -> ImportRef -> Type where
  MkAdmitted : Admitted w i

||| Each outcome typed apart (CONTRACT-1 review points 3-4): another owner's equally shaped export, a generation not
||| live, an export the generation does not hold, and a role the export is not released to are four refusals.
public export
data Admission : Window -> ImportRef -> Type where
  Admits : Admitted w i -> Admission w i
  WrongOwner : (declared, window : InstallationKey) -> Admission w i
  NotLive : (live : List Nat) -> Admission w i
  NoSuchExport : String -> Admission w i
  NotReleased : ConsumerRole -> (released : List ConsumerRole) -> Admission w i

||| Admit an import against the owner's window.
export
admit : (w : Window) -> (i : ImportRef) -> Admission w i
admit w i =
  if not (i.owner == windowInstallation w) then WrongOwner i.owner (windowInstallation w)
  else case findFirst (\g => g.number == i.generation) (liveGens w) of
    Missing => NotLive (liveNumbers w)
    Found g => case findFirst (\e => e.name == i.exportName) g.exports of
      Missing => NoSuchExport i.exportName
      Found e => if any (== i.role) e.roles then Admits MkAdmitted else NotReleased i.role e.roles

sameEntry : ExportEntry -> ExportEntry -> Bool
sameEntry a b = printJson a.entry == printJson b.entry

||| The exports a proposed interface changes against a generation, by name: removed, added, or any member changed.
export
changedExports : (old, new : List ExportEntry) -> List String
changedExports old new =
  map (.name) (filter (\o => not (any (sameEntry o) new)) old)
  ++ map (.name) (filter (\n => not (any (\o => o.name == n.name) old)) new)

||| What proposing an interface does to a window.
public export
data Proposed : Window -> Type where
  ||| The interface is the window's newest generation's: nothing moves.
  Unchanged : Proposed w
  ||| From `Settled g`: `g` stays live as the previous generation and the interface opens `S g`.
  Opens : (w' : Window) -> (changed : NonEmpty String) -> Proposed (Settled g)
  ||| A transition is open and the interface changes its next generation again: refused until the previous retires.
  TransitionOpen : (prev, next : Nat) -> (changed : NonEmpty String) -> Proposed (Transition p n s i)

||| Propose an interface against the window. Every change of an export opens the next generation: an export's definition
||| changes inside a generation only with REWRITE's equivalence under the migration's row mapping (SPINE 16.1a c,
||| ExportKept), which leaves its entry as it was here.
export
propose : (w : Window) -> (proposed : List ExportEntry) -> Proposed w
propose (Settled g) proposed = case neFromList (changedExports g.exports proposed) of
  EmptyList => Unchanged
  HasElements c => Opens (Transition g (MkInterfaceGen g.installation (S g.number) proposed) Refl Refl) c
propose (Transition p n _ _) proposed = case neFromList (changedExports n.exports proposed) of
  EmptyList => Unchanged
  HasElements c => TransitionOpen p.number n.number c
