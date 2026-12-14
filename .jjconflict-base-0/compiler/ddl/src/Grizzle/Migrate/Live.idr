||| The still-live readers of a migration (Bjorn's acceptance, 14 Dec): a reader generation whose binding is still
||| leased keeps running its old queries against the publisher while the migration commits, so every one of its reads
||| must still resolve against the publisher's NEXT published catalog, or the migration is refused, typed, before any
||| SQL is produced.
|||
||| A live reader is its root, the contract of its leased binding, and the reads its checker resolved when it was
||| generated (Check.Published `ResolvedRead`, never hand-declared). Each read is re-resolved by the checker's own
||| `resolveRead` against the next catalog of its publisher, so the evidence per live binding is a fresh ResolvedRead,
||| its erased ResolvesPublished minted by the checker alone. A read that no longer resolves (its relation gone or
||| private, an attribute gone or retyped, its key unused, its recipient gone) refuses the plan with the checker's own
||| refusals. Once the old reader is released (its lease gone, so it is no longer in the live set) the same change
||| passes.
module Grizzle.Migrate.Live

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Desc.Interface
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Published

%default total

||| A reader generation whose binding is still leased: its installation, its binding's contract and its resolved reads.
public export
record LiveReader where
  constructor MkLiveReader
  root     : RootName
  contract : Digest
  reads    : List ResolvedRead

||| One live binding's evidence: the read as it was resolved, and the same occurrence resolved again against the
||| publisher's next catalog (its proof minted by the checker).
public export
record LiveBinding where
  constructor MkLiveBinding
  reader   : RootName
  contract : Digest
  was      : ResolvedRead
  now      : ResolvedRead

||| A live binding the next catalogs break: the reader, its contract, the read, and the checker's refusals.
public export
record LiveBroken where
  constructor MkLiveBroken
  reader   : RootName
  contract : Digest
  read     : ResolvedRead
  refusals : NonEmpty Refusal

||| Evidence that every live reader's every read resolves against the next catalogs: exactly one binding per read, in
||| order. Built only by `checkLive`.
export
data LiveEvidence : (next : List TargetCatalog) -> (live : List LiveReader) -> Type where
  MkLiveEvidence : (bindings : List LiveBinding) -> LiveEvidence next live

||| The bindings a live check holds.
export
liveBindings : LiveEvidence next live -> List LiveBinding
liveBindings (MkLiveEvidence bs) = bs

-- The next catalog of a publisher: the one checked catalog, or none when the publisher publishes nothing next.
catalogOf : List TargetCatalog -> RootName -> TargetCatalog
catalogOf cs p = case filter (\c => catalogPublisher c == p) cs of
  (c :: _) => c
  [] => targetCatalog p []

-- One live read re-resolved, at the live reader's position (the request's live list, its read).
recheck : List TargetCatalog -> (Nat, LiveReader) -> (Nat, ResolvedRead) -> Either LiveBroken LiveBinding
recheck cs (i, l) (j, r) =
  case resolveRead [AtKey "live", AtIndex i, AtKey "reads", AtIndex j] (catalogOf cs r.occurrence.publisher) r.occurrence of
    Accepted now => Right (MkLiveBinding l.root l.contract r now)
    Declined rs => Left (MkLiveBroken l.root l.contract r rs)

indexed' : Nat -> List a -> List (Nat, a)
indexed' _ [] = []
indexed' i (x :: xs) = (i, x) :: indexed' (S i) xs

||| Every live reader's every read re-resolved against the next catalogs: the evidence, or every broken live binding.
export
checkLive : (next : List TargetCatalog) -> (live : List LiveReader) -> Either (NonEmpty LiveBroken) (LiveEvidence next live)
checkLive cs live =
  let results = concatMap (\il => map (recheck cs il) (indexed' 0 (snd il).reads)) (indexed' 0 live)
      broken = concatMap (\x => case x of { Left b => [b]; Right _ => [] }) results
      held = concatMap (\x => case x of { Right b => [b]; Left _ => [] }) results in
  case broken of
    (b :: bs) => Left (MkNonEmpty b bs)
    [] => Right (MkLiveEvidence held)
