||| A watch: a declared read whose value is answered as a stream of its changes within one
||| installation (Bjorn: live reads stay within one installation; across installations nothing is replicated). Owner
||| N-TEMPORAL. Design: research N-TEMPORAL/watch.
|||
||| A watch names a query; the checker derives its FOOTPRINT, never declared: every scan of a base relation by its plan,
||| each with its ROUTE, the columns its region binds by equality to a parameter, a literal or a claim (a scan binding
||| none is whole); a derived relation's scan stands for whole scans of the base relations its body reads, at every
||| depth. The closed set of an installation's watches decides which relations carry a change relation and its columns
||| (watchedRelations): every column some scan binds, so a change routes to exactly the subscriptions whose values it
||| holds; a relation no watch scans gets none and its writes append nothing.
|||
||| Refused, at the watch:
||| - a scan of an imported relation: its publisher's changes cannot trigger this installation's watches;
||| - a read over the transaction time (WatchReadsClock), in its plan or a derived body under it: time passing is no
|||   change a write makes;
||| - a call to a declared function that is not immutable (WatchCallsFunction), in its plan or a derived body under it:
|||   a stable or volatile body may read relations or the clock its plan does not show.
module Grizzle.Check.Watch

import Data.List
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Name
import Grizzle.Check.Schema.Derived
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Program
import Grizzle.Logical.Build

%default total

--------------------------------------------------------------------------------
-- What a plan reads
--------------------------------------------------------------------------------

-- Reads whose changes this installation's writes cannot account for.
data Foreign = AtClock | Calls String | ImportedRows

mutual
  exprForeign : Expr {r} ctx tp -> List Foreign
  exprForeign (ECol _ _) = []
  exprForeign (EParam _ _) = []
  exprForeign (EClaim _) = []
  exprForeign (ELit _ _) = []
  exprForeign ETransactionTime = [AtClock]
  exprForeign (EStamp _ _ _) = [AtClock]
  exprForeign (EApply _ as) = argsForeign as
  exprForeign (ECall f _ as) = Calls f :: namedForeign as
  exprForeign (EAnd x y ys) = exprForeign x ++ exprForeign y ++ listForeign ys
  exprForeign (EOr x y ys) = exprForeign x ++ exprForeign y ++ listForeign ys
  exprForeign (ENot x) = exprForeign x
  exprForeign (ECond c a b) = exprForeign c ++ exprForeign a ++ exprForeign b
  exprForeign (EIn x _ _) = exprForeign x
  exprForeign (ESumTag _ x) = exprForeign x
  exprForeign (ESumField x _ _ _) = exprForeign x
  exprForeign (ESumMake _ _ as) = namedForeign as
  exprForeign (ECases x a as) = exprForeign x ++ armForeign a ++ armsForeign as

  argsForeign : Args {r} ctx ts -> List Foreign
  argsForeign ArgNil = []
  argsForeign (ArgCons x xs) = exprForeign x ++ argsForeign xs

  namedForeign : NamedArgs {r} ctx -> List Foreign
  namedForeign NamedNil = []
  namedForeign (NamedCons _ _ x xs) = exprForeign x ++ namedForeign xs

  listForeign : List (Expr {r} ctx tp) -> List Foreign
  listForeign [] = []
  listForeign (x :: xs) = exprForeign x ++ listForeign xs

  armForeign : CaseArm {r} ctx tp -> List Foreign
  armForeign (MkCaseArm _ x) = exprForeign x

  armsForeign : List (CaseArm {r} ctx tp) -> List Foreign
  armsForeign [] = []
  armsForeign (a :: as) = armForeign a ++ armsForeign as

projForeign : Proj {r} ctx fs -> List Foreign
projForeign ProjNil = []
projForeign (ProjCons x xs) = exprForeign x ++ projForeign xs

groupingForeign : Grouping {r} ctx fs -> List Foreign
groupingForeign GroupNil = []
groupingForeign (GroupKey x rest) = exprForeign x ++ groupingForeign rest
groupingForeign (GroupAgg _ x _ rest) = exprForeign x ++ groupingForeign rest

orderForeign : OrderBy {r} ctx -> List Foreign
orderForeign (MkOrderBy k ks) = concatMap key (k :: ks)
  where
    key : OrderKey {r} ctx -> List Foreign
    key (MkOrderKey x _) = exprForeign x

limitForeign : Limit {r} cenv -> List Foreign
limitForeign Unlimited = []
limitForeign (LimitTo x) = exprForeign x

atomsForeign : Atoms {r} renv cenv out -> List Foreign
atomsForeign AtomsNil = []
atomsForeign (AtomsSnoc rest (AtomCall f _ as)) = Calls f :: namedForeign as ++ atomsForeign rest
atomsForeign (AtomsSnoc rest _) = atomsForeign rest
-- a builtin is a function of its arguments alone (immutable): what it reads that no write changes is its arguments'
atomsForeign (AtomsBuiltin rest b hd) = builtinForeign b ++ atomsForeign rest
  where
    builtinForeign : Builtin ctx h -> List Foreign
    builtinForeign (BRest t s) = exprForeign t ++ exprForeign s
    builtinForeign (BSplit t _) = exprForeign t
    builtinForeign (BSplitLast t _) = exprForeign t
    builtinForeign (BTokens t) = exprForeign t
    builtinForeign (BSeries l h) = exprForeign l ++ exprForeign h
    builtinForeign (BSumArm _ c _ _) = exprForeign c

doutForeign : DOut {r} k cenv l rh h -> List Foreign
doutForeign SemiOut = []
doutForeign AntiOut = []
doutForeign (InnerOut _ p) = projForeign p
doutForeign (MarkOut _ p) = projForeign p

mutual
  relForeign : Rel {r} renv cenv h -> List Foreign
  relForeign (Join _ atoms sel p _ _) = atomsForeign atoms ++ listForeign sel ++ projForeign p
  relForeign (GroupBy _ input g _) = relForeign input ++ groupingForeign g
  relForeign (OrderLimit input spec _) = relForeign input ++ orderForeign (specOrder spec) ++ limitForeign (specLimit spec)
  relForeign (FacetUnion a b rest _) = relForeign a ++ relForeign b ++ armsRelForeign rest
  relForeign (Fix base arm _) = relForeign base ++ relForeign arm
  relForeign (Let bound body _) = relForeign bound ++ relForeign body
  relForeign (DJoin _ left right out _) = relForeign left ++ relForeign right ++ doutForeign out

  armsRelForeign : List (Rel {r} renv cenv h) -> List Foreign
  armsRelForeign [] = []
  armsRelForeign (x :: xs) = relForeign x ++ armsRelForeign xs

--------------------------------------------------------------------------------
-- Scans and their routes
--------------------------------------------------------------------------------

||| What a scan's column is bound to by equality in its region: a parameter of the read, a literal (at its type),
||| or a claim of the watcher. A subscription routes a change row to itself where the row's column holds the
||| value the subscription binds.
public export
data Binding : (0 r : Roster) -> Type where
  ToParam : String -> Binding r
  ToConst : ScalarTy r -> Literal -> Binding r
  ToClaim : String -> String -> Binding r

eqBinding : Binding r -> Binding r -> Bool
eqBinding (ToParam a) (ToParam b) = a == b
eqBinding (ToConst t a) (ToConst u b) = t == u && a == b
eqBinding (ToClaim a f) (ToClaim b g) = a == b && f == g
eqBinding (ToParam _) _ = False
eqBinding (ToConst _ _) _ = False
eqBinding (ToClaim _ _) _ = False

||| Which changes of a scanned relation can change the watch: every change (no column of the scan is bound), or those
||| whose bound columns hold each subscription's values.
public export
data ScanRoute : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  Whole : ScanRoute s r
  Bound : NonEmpty (Column s r, Binding (rosterOf (envOf s))) -> ScanRoute s r

||| One scan of a base relation by the watch's plan, with its route. A derived relation's scan stands for whole scans of
||| the base relations under it (its columns are no base relation's).
public export
record Scan (s : CheckedSchema) where
  constructor MkScan
  relation : Decl (envOf s) KRelation
  route : ScanRoute s relation

-- The binding a term of a region states, where it is no column of the region.
bindingOf : (ViewTerm r) -> List (Binding r)
bindingOf (ViewParam n _) = [ToParam n]
bindingOf (ViewConst _ t v) = [ToConst t v]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
bindingOf (ViewClaim c) = [ToClaim (identNameText (claimClaims c)) (identNameText (claimField c))]
=======
bindingOf (ViewClaim c) = [ToClaim (userNameText (claimClaims c)) (userNameText (claimField c))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
bindingOf (ViewClaim c) = [ToClaim (userNameText (claimClaims c)) (userNameText (claimField c))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
bindingOf (ViewSlot _ _) = []
bindingOf (ViewOuter _ _) = []
bindingOf (ViewApp _ _ _ _) = []
bindingOf (ViewOpaque _) = []

-- The bindings of atom `i`'s columns among a region's equalities, by column position.
atomBindings : Nat -> List ((ViewTerm r), (ViewTerm r)) -> List (Nat, (Binding r))
atomBindings i = concatMap one
  where
    side : (ViewTerm r) -> (ViewTerm r) -> List (Nat, (Binding r))
    side (ViewSlot a c) other = if a == i then map (\b => (c, b)) (bindingOf other) else []
    side _ _ = []
    one : ((ViewTerm r), (ViewTerm r)) -> List (Nat, (Binding r))
    one (x, y) = side x y ++ side y x

-- Each relation atom of a region with its bindings.
regionScans : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> List (QualName, List (Nat, (Binding r)))
regionScans atoms sel p =
  let rv = regionView atoms sel p in
  concatMap (\(i, va) => case va.identity of
                OfRelation q => [(q, atomBindings i rv.equalities)]
                OfDerived q => [(q, atomBindings i rv.equalities)]
                _ => []) (zip (iota (length rv.viewAtoms)) rv.viewAtoms)
  where
    iota : Nat -> List Nat
    iota n = go 0 n
      where
        go : Nat -> Nat -> List Nat
        go _ Z = []
        go k (S m) = k :: go (S k) m

mutual
  relScans : Rel {r} renv cenv h -> List (QualName, List (Nat, (Binding r)))
  relScans (Join _ atoms sel p _ _) = regionScans atoms sel p
  relScans (GroupBy _ input _ _) = relScans input
  relScans (OrderLimit input _ _) = relScans input
  relScans (FacetUnion a b rest _) = relScans a ++ relScans b ++ armsScans rest
  relScans (Fix base arm _) = relScans base ++ relScans arm
  relScans (Let bound body _) = relScans bound ++ relScans body
  relScans (DJoin _ left right _ _) = relScans left ++ relScans right

  armsScans : List (Rel {r} renv cenv h) -> List (QualName, List (Nat, (Binding r)))
  armsScans [] = []
  armsScans (x :: xs) = relScans x ++ armsScans xs

-- One node of the plan: its scans and what it reads that no write changes.
data NodeReads : (0 r : Roster) -> Type where
  MkNodeReads : List (QualName, List (Nat, Binding r)) -> List Foreign -> NodeReads r

-- Every node of the read's plan, through the builder's one traversal of a read's relations.
planReads : ReadIR r -> Outcome (List (NodeReads r))
planReads rd = mapOutcome snd (traverseProgramRels visit (ReadLogical rd))
  where
    visit : VisitAll r (NodeReads r)
    visit rel = Done (rel, [MkNodeReads (relScans rel) (relForeign rel)])

--------------------------------------------------------------------------------
-- The footprint
--------------------------------------------------------------------------------

-- What a relation stands for: a base relation itself; a derived one, the base relations of every relation its body
-- reads, with what its body reads that no write changes. `fuel` is the catalogue's relation count: derived reads are
-- acyclic (Check.Schema.Derived's view order), so no chain is longer.
data Under : CheckedSchema -> Type where
  MkUnder : List (Decl (envOf s) KRelation) -> List Foreign -> Under s

basesOf : (s : CheckedSchema) -> (fuel : Nat) -> Decl (envOf s) KRelation -> Outcome (Under s)
basesOf s Z r = Internal (MkIce InCheckWatch (FuelRanOut FuelDerivedDepth))
basesOf s (S fuel) r = case definition s r of
  BaseInsertOnly _ => Done (MkUnder [r] [])
  BaseMutable _ _ => Done (MkUnder [r] [])
  ImportedFrom _ => Done (MkUnder [] [ImportedRows])
  DerivedBody _ =>
    let reads = derivedReadsOf s r in
    mapOutcome (\us => MkUnder (concatMap (\(MkUnder bs _) => bs) us)
                                 (concatMap foreignRead reads ++ concatMap (\(MkUnder _ fs) => fs) us))
      (traverseOutcome (basesOf s fuel) (concatMap relationRead reads))
  where
    relationRead : BodyReadOf s -> List (Decl (envOf s) KRelation)
    relationRead (ReadsRelationOf d) = [d]
    relationRead (CallsFunctionNamed _) = []
    relationRead ReadsClock = []

    foreignRead : BodyReadOf s -> List Foreign
    foreignRead (ReadsRelationOf _) = []
    foreignRead (CallsFunctionNamed f) = [Calls f.text]
    foreignRead ReadsClock = [AtClock]

    traverseOutcome : (a -> Outcome b) -> List a -> Outcome (List b)
    traverseOutcome _ [] = Done []
    traverseOutcome g (x :: xs) = andThen (g x) (\y => mapOutcome (y ::) (traverseOutcome g xs))

-- A relation's column at a heading position.
columnAt : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Nat -> Lookup (Column s r)
columnAt s r n = findFirst (\c => columnPos c == n) (neToList (columns s r))

-- The scan of a base relation: its bound columns (each once, first binding kept), or whole.
routeOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (Nat, (Binding (rosterOf (envOf s)))) -> Outcome (ScanRoute s r)
routeOf s r bs = mapOutcome route (resolve (firsts [] bs))
  where
    firsts : List Nat -> List (Nat, (Binding (rosterOf (envOf s)))) -> List (Nat, (Binding (rosterOf (envOf s))))
    firsts _ [] = []
    firsts seen ((c, b) :: rest) = if elem c seen then firsts seen rest else (c, b) :: firsts (c :: seen) rest
    resolve : List (Nat, (Binding (rosterOf (envOf s)))) -> Outcome (List (Column s r, (Binding (rosterOf (envOf s)))))
    resolve [] = Done []
    resolve ((c, b) :: rest) = case columnAt s r c of
      Found col => mapOutcome ((col, b) ::) (resolve rest)
      Missing => Internal (MkIce InCheckWatch (PastItsEnd MColumn (SubjectRelation (declName (envOf s) r))))
    route : List (Column s r, (Binding (rosterOf (envOf s)))) -> ScanRoute s r
    route [] = Whole
    route (x :: xs) = Bound (MkNonEmpty x xs)

sameScan : Scan s -> Scan s -> Bool
sameScan (MkScan r a) (MkScan r' b) = case decEqDecl r r' of
  No _ => False
  Yes Refl => sameRoute a b
  where
    sameRoute : ScanRoute s r -> ScanRoute s r -> Bool
    sameRoute Whole Whole = True
    sameRoute (Bound xs) (Bound ys) =
      length (neToList xs) == length (neToList ys)
      && all (\((c, b), (c', b')) => c == c' && eqBinding b b') (zip (neToList xs) (neToList ys))
    sameRoute Whole (Bound _) = False
    sameRoute (Bound _) Whole = False

distinctScans : List (Scan s) -> List (Scan s)
distinctScans = go []
  where
    go : List (Scan s) -> List (Scan s) -> List (Scan s)
    go acc [] = reverse acc
    go acc (x :: xs) = if any (sameScan x) acc then go acc xs else go (x :: acc) xs

||| The scans whose writes can change a watch's value: none (it reads only rows no write changes, so its value changes
||| only at a migration), or its scans of base relations, each once.
public export
data Footprint : CheckedSchema -> Type where
  ClosedRowsOnly : Footprint s
  Scans : NonEmpty (Scan s) -> Footprint s

footprintOf : List (Scan s) -> Footprint s
footprintOf ss = case distinctScans ss of
  [] => ClosedRowsOnly
  (x :: xs) => Scans (MkNonEmpty x xs)

||| A checked watch, minted only by checkWatch: its declaration, the read it delivers and its footprint.
export
record WatchProgram (s : CheckedSchema) where
  constructor MkWatchProgram
  theDecl : Decl (envOf s) KWatch
  theRead : ReadIR (rosterOf (envOf s))
  theFootprint : Footprint s

export watchDecl : WatchProgram s -> Decl (envOf s) KWatch
watchDecl = theDecl
export watchRead : WatchProgram s -> (ReadIR (rosterOf (envOf s)))
watchRead = theRead
export watchFootprint : WatchProgram s -> Footprint s
watchFootprint = theFootprint

--------------------------------------------------------------------------------
-- The check
--------------------------------------------------------------------------------

||| A declared function's volatility by its name, from the installation's admitted functions.
public export
FunctionVolatility : Type
FunctionVolatility = String -> Lookup Desc.Ast.Volatility

-- An immutable function reads only its arguments. A stable or volatile body may read relations or the clock.
refusalsOf : (s : CheckedSchema) -> FunctionVolatility -> Decl (envOf s) KWatch -> Foreign -> Outcome (List Refusal)
refusalsOf s _ w ImportedRows = Done [MkRefusal (InDescription (declAt (envOf s) w)) (NotImplemented ReadOfImported)]
refusalsOf s _ w AtClock = Done [MkRefusal (InDescription (declAt (envOf s) w)) (WatchReadsClock (declName (envOf s) w))]
refusalsOf s vol w (Calls f) = case vol f of
  Found VolatilityImmutable => Done []
  Found VolatilityStable => Done [MkRefusal (InDescription (declAt (envOf s) w)) (WatchCallsFunction (declName (envOf s) w) f)]
  Found VolatilityVolatile => Done [MkRefusal (InDescription (declAt (envOf s) w)) (WatchCallsFunction (declName (envOf s) w) f)]
  Missing => Internal (MkIce InCheckWatch (Missed (LookupKind DeclFunction)))

||| A watch of `read` (the checked read its declaration names), decided: its footprint, or refused at the watch.
export
checkWatch : (s : CheckedSchema) -> FunctionVolatility -> Decl (envOf s) KWatch -> (ReadIR (rosterOf (envOf s))) -> Outcome (WatchProgram s)
checkWatch s vol w read = andThen (planReads read) (\nodes =>
  let fuel = S (declarationCount (envOf s) KRelation) in
  andThen (all (scansOf fuel) (concatMap (\(MkNodeReads ss _) => ss) nodes)) (\parts =>
    let foreign = concatMap (\(MkNodeReads _ fs) => fs) nodes ++ concatMap snd parts in
    andThen (mapOutcome concat (all (refusalsOf s vol w) foreign)) (\refusals => case refusals of
      (x :: xs) => Refused (MkNonEmpty x xs)
      [] => Done (MkWatchProgram w read (footprintOf (concatMap fst parts))))))
  where
    all : (a -> Outcome b) -> List a -> Outcome (List b)
    all _ [] = Done []
    all g (x :: xs) = andThen (g x) (\y => mapOutcome (y ::) (all g xs))

    -- A scan of the plan: a base relation's with its route; a derived relation's as whole scans of its bases, with
    -- what its body reads that no write changes.
    scansOf : Nat -> (QualName, List (Nat, (Binding (rosterOf (envOf s))))) -> Outcome (List (Scan s), List Foreign)
    scansOf fuel (q, bs) = case relationNamed s q of
      Missing => Internal (MkIce InCheckWatch (Missed (LookupDecl (MkDeclPath DeclRelation q))))
      Found r => case definition s r of
        DerivedBody _ => mapOutcome (\(MkUnder bases fs) => (map (\b => MkScan b Whole) bases, fs)) (basesOf s fuel r)
        BaseInsertOnly _ => mapOutcome (\rt => ([MkScan r rt], [])) (routeOf s r bs)
        BaseMutable _ _ => mapOutcome (\rt => ([MkScan r rt], [])) (routeOf s r bs)
        ImportedFrom _ => Done ([], [ImportedRows])

||| One relation that carries a change relation, with its route columns: every column some scan of some watch binds,
||| each once, in heading order. A relation that no scan binds holds the transaction alone.
public export
record ChangeRelation (s : CheckedSchema) where
  constructor MkChangeRelation
  changed : Decl (envOf s) KRelation
  routeColumns : List (Column s changed)

||| The relations that carry a change relation, from the closed set of the installation's watches: every base relation
||| some watch scans, each once, with its route columns. A relation outside it has no change relation and its writes
||| append nothing.
export
watchedRelations : List (WatchProgram s) -> List (ChangeRelation s)
watchedRelations ws = foldl add [] (concatMap scans ws)
  where
    scans : WatchProgram s -> List (Scan s)
    scans w = case watchFootprint w of
      ClosedRowsOnly => []
      Scans ss => neToList ss

    boundColumns : (r : Decl (envOf s) KRelation) -> ScanRoute s r -> List (Column s r)
    boundColumns _ Whole = []
    boundColumns _ (Bound bs) = map fst (neToList bs)

    merge : List (Column s r) -> List (Column s r) -> List (Column s r)
    merge xs ys = sortBy (\a, b => compare (columnPos a) (columnPos b)) (nubBy (\a, b => a == b) (xs ++ ys))

    add : List (ChangeRelation s) -> Scan s -> List (ChangeRelation s)
    add [] (MkScan r rt) = [MkChangeRelation r (merge [] (boundColumns r rt))]
    add (MkChangeRelation r cs :: rest) sc@(MkScan r' rt) = case decEqDecl r r' of
      Yes Refl => MkChangeRelation r (merge cs (boundColumns r rt)) :: rest
      No _ => MkChangeRelation r cs :: add rest sc
