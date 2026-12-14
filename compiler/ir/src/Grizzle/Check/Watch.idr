||| A watch: a declared read whose value is answered as a stream of its changes within one
||| installation (Bjorn: live reads stay within one installation; across installations nothing is replicated). Owner
||| N-TEMPORAL. Design: research N-TEMPORAL/watch.
|||
||| A watch names a query; the checker derives its FOOTPRINT, the base relations whose writes can change its value: every
||| relation its plan reads, a derived relation standing for the relations its body reads, at every depth. The closed
||| set of an installation's watches decides which relations carry a change relation (watchedRelations): a relation no
||| watch reads gets none and its writes append nothing.
|||
||| Refused, at the watch:
||| - a read over the transaction time (WatchReadsClock): time passing is no change a write makes;
||| - a read calling a declared function (WatchCallsFunction): what a function body reads is not in its plan.
module Grizzle.Check.Watch

import Data.List
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Derived
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build

%default total

||| The relations whose writes can change a watch's value: none (it reads only rows no write changes, so its value
||| changes only at a migration), or its base relations, each once.
public export
data Footprint : CheckedSchema -> Type where
  ClosedRowsOnly : Footprint s
  Bases : NonEmpty (Decl s DeclRelation) -> Footprint s

||| A checked watch, minted only by checkWatch: its declaration (the catalogue's: its query and its freshness, a
||| positive count of milliseconds the hub's period follows), the read it delivers and its footprint.
export
record WatchProgram (s : CheckedSchema) where
  constructor MkWatchProgram
  theDecl : Decl s DeclWatch
  theRead : ReadIR
  theFootprint : Footprint s

export watchDecl : WatchProgram s -> Decl s DeclWatch
watchDecl = theDecl
export watchRead : WatchProgram s -> ReadIR
watchRead = theRead
export watchFootprint : WatchProgram s -> Footprint s
watchFootprint = theFootprint

--------------------------------------------------------------------------------
-- What a plan reads
--------------------------------------------------------------------------------

-- What a term reads that no write changes: the transaction time, or a declared function's body.
data Foreign = ReadsClock | CallsFunction String

mutual
  exprForeign : Expr ctx tp -> List Foreign
  exprForeign (ECol _ _) = []
  exprForeign (EParam _ _) = []
  exprForeign (EClaim _) = []
  exprForeign (ELit _ _) = []
  exprForeign ETransactionTime = [ReadsClock]
  exprForeign (EApply _ as) = argsForeign as
  exprForeign (ECall f _ as) = CallsFunction f :: namedForeign as
  exprForeign (EAnd x xs) = exprForeign x ++ listForeign xs
  exprForeign (EOr x xs) = exprForeign x ++ listForeign xs
  exprForeign (ENot x) = exprForeign x
  exprForeign (ECond c a b) = exprForeign c ++ exprForeign a ++ exprForeign b
  exprForeign (EIn x _ _) = exprForeign x
  exprForeign (ESumTag _ x) = exprForeign x
  exprForeign (ESumField x _ _ _) = exprForeign x
  exprForeign (ESumMake _ _ as) = namedForeign as
  exprForeign (ECases x a as) = exprForeign x ++ armForeign a ++ armsForeign as

  argsForeign : Args ctx ts -> List Foreign
  argsForeign ArgNil = []
  argsForeign (ArgCons x xs) = exprForeign x ++ argsForeign xs

  namedForeign : NamedArgs ctx -> List Foreign
  namedForeign NamedNil = []
  namedForeign (NamedCons _ _ x xs) = exprForeign x ++ namedForeign xs

  listForeign : List (Expr ctx tp) -> List Foreign
  listForeign [] = []
  listForeign (x :: xs) = exprForeign x ++ listForeign xs

  armForeign : CaseArm ctx tp -> List Foreign
  armForeign (MkCaseArm _ x) = exprForeign x

  armsForeign : List (CaseArm ctx tp) -> List Foreign
  armsForeign [] = []
  armsForeign (a :: as) = armForeign a ++ armsForeign as

projForeign : Proj ctx fs -> List Foreign
projForeign ProjNil = []
projForeign (ProjCons x xs) = exprForeign x ++ projForeign xs

groupingForeign : Grouping ctx fs -> List Foreign
groupingForeign GroupNil = []
groupingForeign (GroupKey x rest) = exprForeign x ++ groupingForeign rest
groupingForeign (GroupAgg _ (MkAnyExpr _ x) rest) = exprForeign x ++ groupingForeign rest

orderForeign : OrderBy ctx -> List Foreign
orderForeign (MkOrderBy k ks) = concatMap key (k :: ks)
  where
    key : OrderKey ctx -> List Foreign
    key (MkOrderKey (MkAnyExpr _ x) _) = exprForeign x

limitForeign : Limit cenv -> List Foreign
limitForeign Unlimited = []
limitForeign (LimitTo x) = exprForeign x

atomsForeign : Atoms renv cenv out -> List Foreign
atomsForeign AtomsNil = []
atomsForeign (AtomsSnoc rest (AtomCall f _ as)) = CallsFunction f :: namedForeign as ++ atomsForeign rest
atomsForeign (AtomsSnoc rest _) = atomsForeign rest

doutForeign : DOut k cenv l r h -> List Foreign
doutForeign SemiOut = []
doutForeign AntiOut = []
doutForeign (InnerOut _ p) = projForeign p
doutForeign (OneOut _ p) = projForeign p

mutual
  relForeign : Rel renv cenv h -> List Foreign
  relForeign (Join _ atoms sel p _ _) = atomsForeign atoms ++ listForeign sel ++ projForeign p
  relForeign (GroupBy _ input g _) = relForeign input ++ groupingForeign g
  relForeign (OrderLimit _ input o lim _) = relForeign input ++ orderForeign o ++ limitForeign lim
  relForeign (FacetUnion a b rest _) = relForeign a ++ relForeign b ++ armsRelForeign rest
  relForeign (Fix base arm _) = relForeign base ++ relForeign arm
  relForeign (Let bound body _) = relForeign bound ++ relForeign body
  relForeign (DJoin _ left right out _) = relForeign left ++ relForeign right ++ doutForeign out

  armsRelForeign : List (Rel renv cenv h) -> List Foreign
  armsRelForeign [] = []
  armsRelForeign (x :: xs) = relForeign x ++ armsRelForeign xs

-- One node of the plan: the relations it reads and what it reads that no write changes.
data NodeReads = MkNodeReads (List QualName) (List Foreign)

-- Every node of the read's plan, through the builder's one traversal of a read's relations.
planReads : ReadIR -> Outcome (List NodeReads)
planReads r = mapOutcome snd (traverseProgramRels visit (ReadLogical r))
  where
    visit : Visit NodeReads
    visit rel = Done (rel, [MkNodeReads (relationsRead rel) (relForeign rel)])

--------------------------------------------------------------------------------
-- The footprint
--------------------------------------------------------------------------------

-- The base relations a relation stands for: itself if base, else, for a derived relation, the base relations of every
-- relation its body reads. `fuel` is the catalogue's relation count: a derived relation's reads are checked acyclic
-- (Check.Schema.Derived's view order), so no chain is longer.
basesOf : (s : CheckedSchema) -> (fuel : Nat) -> Decl s DeclRelation -> Outcome (List (Decl s DeclRelation))
basesOf s Z r = Internal (MkIce ("Check.Watch: the derived relations under " ++ qualText (declName r) ++ " do not end"))
basesOf s (S fuel) r = case definition r of
  BaseInsertOnly _ => Done [r]
  BaseMutable _ _ => Done [r]
  DerivedBody d => andThen (named (derivedReads d.body)) (\rs => mapOutcome concat (traverseOutcome (basesOf s fuel) rs))
  where
    named : List String -> Outcome (List (Decl s DeclRelation))
    named [] = Done []
    named (n :: ns) = case lookupDecl s DeclRelation n of
      Found d => mapOutcome (d ::) (named ns)
      Missing => Internal (MkIce ("Check.Watch: a derived relation reads " ++ n ++ ", no relation of the catalogue"))

    traverseOutcome : (a -> Outcome b) -> List a -> Outcome (List b)
    traverseOutcome _ [] = Done []
    traverseOutcome g (x :: xs) = andThen (g x) (\y => mapOutcome (y ::) (traverseOutcome g xs))

-- Each relation once, in first-read order.
distinctDecls : List (Decl s DeclRelation) -> List (Decl s DeclRelation)
distinctDecls = go []
  where
    seen : List (Decl s DeclRelation) -> Decl s DeclRelation -> Bool
    seen [] _ = False
    seen (x :: xs) d = case decEqDecl x d of
      Yes _ => True
      No _ => seen xs d
    go : List (Decl s DeclRelation) -> List (Decl s DeclRelation) -> List (Decl s DeclRelation)
    go acc [] = reverse acc
    go acc (d :: ds) = if seen acc d then go acc ds else go (d :: acc) ds

footprintOf : List (Decl s DeclRelation) -> Footprint s
footprintOf ds = case distinctDecls ds of
  [] => ClosedRowsOnly
  (d :: rest) => Bases (MkNonEmpty d rest)

--------------------------------------------------------------------------------
-- The check
--------------------------------------------------------------------------------

refuseForeign : Decl s DeclWatch -> Foreign -> Refusal
refuseForeign w ReadsClock = MkRefusal (InDescription (declAt w)) (WatchReadsClock (declName w))
refuseForeign w (CallsFunction f) = MkRefusal (InDescription (declAt w)) (WatchCallsFunction (declName w) f)

||| A watch of `read` (the checked read of its declaration's query), decided: its footprint, or refused at the watch.
export
checkWatch : (s : CheckedSchema) -> Decl s DeclWatch -> ReadIR -> Outcome (WatchProgram s)
checkWatch s w read = andThen (planReads read) (\nodes =>
  case concatMap (\(MkNodeReads _ fs) => map (refuseForeign w) fs) nodes of
    (x :: xs) => Refused (MkNonEmpty x xs)
    [] => andThen (named (concatMap (\(MkNodeReads qs _) => qs) nodes)) (\rs =>
            mapOutcome (\bs => MkWatchProgram w read (footprintOf (concat bs)))
              (all (basesOf s (S (length (declarations s DeclRelation)))) rs)))
  where
    named : List QualName -> Outcome (List (Decl s DeclRelation))
    named [] = Done []
    named (q :: qs) = case relationEntry s q of
      Found d => mapOutcome (d ::) (named qs)
      Missing => Internal (MkIce ("Check.Watch: a read's plan reads " ++ qualText q ++ ", no relation of the catalogue"))

    all : (a -> Outcome b) -> List a -> Outcome (List b)
    all _ [] = Done []
    all g (x :: xs) = andThen (g x) (\y => mapOutcome (y ::) (all g xs))

||| The relations that carry a change relation: every base relation of every watch's footprint, each once. A relation
||| outside it has no change relation and its writes append nothing.
export
watchedRelations : List (WatchProgram s) -> List (Decl s DeclRelation)
watchedRelations ws = distinctDecls (concatMap bases ws)
  where
    bases : WatchProgram s -> List (Decl s DeclRelation)
    bases w = case watchFootprint w of
      ClosedRowsOnly => []
      Bases ds => neToList ds
