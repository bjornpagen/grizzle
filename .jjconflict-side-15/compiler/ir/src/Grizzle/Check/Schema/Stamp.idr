||| Scoped stamps: v1's instants (packages/engine/src/ir/instant.ts, analysis/theory/instants.ts) as Next holds them,
||| decided once over the checked catalogue. Owner N-TEMPORAL.
|||
||| A stamped column takes, at every write that leaves it out, the call's instant of its scope at the row's scope key:
||| `greatest(c, h + 1)`, c the call's reading of the database clock in microseconds (transaction_timestamp()), h the
||| key's head, the last instant ever stamped in the scope at that key (none for a key never stamped). One value for
||| every row of the call at that key, of every clock of the scope, later than every instant the scope held there
||| before. The head is the key's row of the scope's head table, which only the stamp advances, locking it until the
||| call ends, so a scope's instants increase in the order its calls commit, across every clock it holds. h + 1 past
||| the domain refuses the call (int8 22003, or the domain's check); it never wraps.
|||
||| Only a column its author declared a stamp (the catalogue's ColumnRole ScopedStamp, over its StampDomain) is one; an
||| int8 column not so declared is written by its caller. A stamped column is a REFERENCE or a CLOCK:
||| - a reference is carried by a native inclusion dependency that pairs it with a stamped column of the
|||   parent and pairs the parent's scope-key columns, in order, with columns of its own: it is stamped from the parent
|||   column's scope at the key the inclusion carries its row to. Every inclusion that carries it must reach the same
|||   scope at the same key;
||| - every other stamp is a clock: it stands in its relation's primary key after at least one column, and is stamped
|||   from its lock group's scope (the group's key, which leads the primary key in the group's order) or, for a relation
|||   no group holds, from its own child (the primary key's columns before it).
||| Every proof names the exact columns: a source is the source of one column, a carried key is paired column for
||| column, a group's key is the primary key's leading columns as the catalogue's definition states them.
module Grizzle.Check.Schema.Stamp

import Data.List
import Data.List.Elem
import Data.List.Quantifiers
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Catalogue

%default total

--------------------------------------------------------------------------------
-- Lists
--------------------------------------------------------------------------------

||| `xs` leads `ys`, in order.
public export
data Prefix : List a -> List a -> Type where
  PrefixDone : Prefix [] ys
  PrefixNext : Prefix xs ys -> Prefix (x :: xs) (x :: ys)

prefixTail : Prefix (x :: xs) (y :: ys) -> Prefix xs ys
prefixTail (PrefixNext p) = p

decPrefix : DecEq a => (xs, ys : List a) -> Dec (Prefix xs ys)
decPrefix [] _ = Yes PrefixDone
decPrefix (_ :: _) [] = No (\p => case p of { PrefixDone impossible; PrefixNext _ impossible })
decPrefix (x :: xs) (y :: ys) = case decEq x y of
  No ne => No (\p => case p of { PrefixNext _ => ne Refl })
  Yes Refl => case decPrefix xs ys of
    Yes p => Yes (PrefixNext p)
    No np => No (\p => np (prefixTail p))

||| `ys` split at the first `x`: the columns before it and after it.
public export
data SplitAt : a -> List a -> Type where
  MkSplitAt : (before : List a) -> (after : List a) -> (0 split : ys = before ++ (x :: after)) -> SplitAt x ys

splitAtFirst : DecEq a => (x : a) -> (ys : List a) -> Lookup (SplitAt x ys)
splitAtFirst _ [] = Missing
splitAtFirst x (y :: ys) = case decEq y x of
  Yes Refl => Found (MkSplitAt [] ys Refl)
  No _ => case splitAtFirst x ys of
    Found (MkSplitAt b a prf) => Found (MkSplitAt (y :: b) a (cong (y ::) prf))
    Missing => Missing

--------------------------------------------------------------------------------
-- Scopes and sources
--------------------------------------------------------------------------------

||| A relation's primary key columns, in key order.
public export
primaryColumns : (r : Decl s DeclRelation) -> List (Column s r)
primaryColumns r = neToList (primaryKey r)

||| The writes one lock serializes, whose stamps count on from one head at each value of the scope's key: the lock
||| group a relation sits under (every write of the group holds the group's key exclusively, so all its clocks are one
||| scope), or, for a clock no lock group holds, the clock's own child.
public export
data ClockScope : (s : CheckedSchema) -> Type where
  GroupScope : (g : Decl s DeclLockGroup) -> ClockScope s
  ChildScope : (r : Decl s DeclRelation) -> (clock : Column s r) -> ClockScope s

groupInjective : GroupScope g = GroupScope g' -> g = g'
groupInjective Refl = Refl

childInjective : ChildScope r c = ChildScope r c' -> c = c'
childInjective Refl = Refl

||| Two scopes are one scope, decided.
export
decEqScope : (a, b : ClockScope s) -> Dec (a = b)
decEqScope (GroupScope g) (GroupScope g') = case decEqDecl g g' of
  Yes Refl => Yes Refl
  No ne => No (\eq => ne (groupInjective eq))
decEqScope (ChildScope r c) (ChildScope r' c') = case decEqDecl r r' of
  No ne => No (\eq => case eq of { Refl => ne Refl })
  Yes Refl => case decEq c c' of
    Yes Refl => Yes Refl
    No ne => No (\eq => ne (childInjective eq))
decEqScope (GroupScope _) (ChildScope _ _) = No (\eq => case eq of { Refl impossible })
decEqScope (ChildScope _ _) (GroupScope _) = No (\eq => case eq of { Refl impossible })

||| The clock `c` stands in its relation's primary key after at least one column.
public export
data ClockInKey : (r : Decl s DeclRelation) -> Column s r -> Type where
  MkClockInKey : (before : NonEmpty (Column s r)) -> (after : List (Column s r))
              -> (0 split : primaryColumns r = neToList before ++ (c :: after)) -> ClockInKey r c

||| `key`, columns of relation r, holds the scope's key for the clock c:
||| - UnderGroup: r is mutable under lock group g with `key` its primary key's leading columns, the group's key in the
|||   group's order (the catalogue's definition states exactly these columns), and c a clock of its key;
||| - OwnChild: r is insert-only (no group holds it), and `key` is exactly r's primary key's columns before c.
public export
data ScopeKeyIn : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> Column s r -> ClockScope s
               -> NonEmpty (Column s r) -> Type where
  UnderGroup : (g : Decl s DeclLockGroup) -> (0 mutable : definition r = BaseMutable g held)
            -> (0 leads : Prefix (neToList held) (primaryColumns r))
            -> (0 clock : ClockInKey r c)
            -> ScopeKeyIn s r c (GroupScope g) held
  OwnChild : (0 insertOnly : definition r = BaseInsertOnly) -> (after : List (Column s r))
          -> (0 split : primaryColumns r = neToList held ++ (c :: after))
          -> ScopeKeyIn s r c (ChildScope r c) held

||| A native inclusion dependency's child.
public export
incChild : ResolvedInclusion s -> Decl s DeclRelation
incChild = nativeChild

||| A native inclusion dependency's parent.
public export
incParent : ResolvedInclusion s -> Decl s DeclRelation
incParent = nativeParent

||| A native inclusion dependency's pairs, child column with parent column, in its order.
public export
incPairs : (k : ResolvedInclusion s) -> NonEmpty (ColumnPair s (incChild k) (incParent k))
incPairs = nativePairs

||| The inclusion k pairs its child's column cc with its parent's column pc (one of its pairs, as stated).
public export
data Pairs : (k : ResolvedInclusion s) -> Column s (incChild k) -> Column s (incParent k) -> Type where
  MkPairs : (0 at : Elem (MkColumnPair cc pc) (neToList (incPairs k))) -> Pairs k cc pc

||| k pairs the child columns with the parent columns, position for position.
public export
data PairsAll : (k : ResolvedInclusion s) -> List (Column s (incChild k)) -> List (Column s (incParent k)) -> Type where
  PairsNil : PairsAll k [] []
  PairsCons : Pairs k cc pc -> PairsAll k ccs pcs -> PairsAll k (cc :: ccs) (pc :: pcs)

||| k carries the child's stamped column c to the parent's stamped column pc, and the child's key columns ckey to the
||| parent's scope-key columns pkey, in order.
public export
data CarriesScopeKey : (k : ResolvedInclusion s) -> (c : Column s (incChild k)) -> (pc : Column s (incParent k))
                    -> (ckey : NonEmpty (Column s (incChild k))) -> (pkey : NonEmpty (Column s (incParent k)))
                    -> Type where
  MkCarries : (0 stamp : Pairs k c pc) -> (0 key : PairsAll k (neToList ckey) (neToList pkey))
           -> CarriesScopeKey k c pc ckey pkey

||| Where the stamped column c of relation r takes its value, and which of r's columns hold its scope's key: its own
||| clock; or a reference, carried by an inclusion to its parent's stamped column, whose own source it extends.
public export
data StampSource : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> (c : Column s r) -> ClockScope s
                -> NonEmpty (Column s r) -> Type where
  OwnClock : ScopeKeyIn s r c sco held -> StampSource s r c sco held
  Reference : (k : ResolvedInclusion s) -> {0 c : Column s (incChild k)} -> {0 ckey : NonEmpty (Column s (incChild k))}
           -> (pc : Column s (incParent k)) -> {0 pkey : NonEmpty (Column s (incParent k))}
           -> StampSource s (incParent k) pc sco pkey
           -> (0 carries : CarriesScopeKey k c pc ckey pkey)
           -> StampSource s (incChild k) c sco ckey

--------------------------------------------------------------------------------
-- The checked stamps
--------------------------------------------------------------------------------

||| One stamped column, minted only by checkStamps: a column its author declared a stamp, its domain the catalogue's,
||| its scope, the columns of its relation holding that scope's key, and its source.
export
record Stamped (s : CheckedSchema) where
  constructor MkStamped
  theRelation : Decl s DeclRelation
  theColumn : Column s theRelation
  theDomain : StampDomain s (columnType theColumn)
  0 declared : columnRole theColumn = ScopedStamp theDomain
  theScope : ClockScope s
  theKey : NonEmpty (Column s theRelation)
  theSource : StampSource s theRelation theColumn theScope theKey

export stampRelation : Stamped s -> Decl s DeclRelation
stampRelation = theRelation
export stampColumn : (st : Stamped s) -> Column s (stampRelation st)
stampColumn st = theColumn st
export stampDomain : (st : Stamped s) -> StampDomain s (columnType (stampColumn st))
stampDomain st = theDomain st
export stampScope : Stamped s -> ClockScope s
stampScope = theScope
export stampKey : (st : Stamped s) -> NonEmpty (Column s (stampRelation st))
stampKey st = theKey st
export stampSource : (st : Stamped s)
           -> StampSource s (stampRelation st) (stampColumn st) (stampScope st) (stampKey st)
stampSource st = theSource st

||| A scope's head, minted only by checkStamps from its stamps: the key's types in the scope key's order and the
||| scope's domain (its head table's key columns and instant column).
export
record ScopeHead (s : CheckedSchema) (scope : ClockScope s) where
  constructor MkScopeHead
  theKeyTypes : NonEmpty ScalarTy
  theDomainTy : ScalarTy
  theHeadDomain : StampDomain s theDomainTy

export headKeyTypes : ScopeHead s sco -> NonEmpty ScalarTy
headKeyTypes = theKeyTypes
export headDomainTy : ScopeHead s sco -> ScalarTy
headDomainTy = theDomainTy
export headDomain : (h : ScopeHead s sco) -> StampDomain s (headDomainTy h)
headDomain h = theHeadDomain h

||| The head of stamp st's scope, among heads, agrees with st: the same key types, in order, and the same domain.
public export
data HeadFor : List (sc : ClockScope s ** ScopeHead s sc) -> Stamped s -> Type where
  MkHeadFor : (h : ScopeHead s (stampScope st)) -> (0 at : Elem (stampScope st ** h) heads)
           -> (0 keyed : neToList (headKeyTypes h) = map (\x => columnType x) (neToList (stampKey st)))
           -> (0 domained : headDomainTy h = columnType (stampColumn st))
           -> HeadFor heads st

||| Every stamped column and every scope's head, each scope exactly once, each head the one its stamps derive.
export
record CheckedStamps (s : CheckedSchema) where
  constructor MkCheckedStamps
  theStamped : List (Stamped s)
  theHeads : List (sc : ClockScope s ** ScopeHead s sc)
  0 onePerScope : Distinct (map (\p => DPair.fst p) theHeads)
  0 derived : All (HeadFor theHeads) theStamped

export stampedColumns : CheckedStamps s -> List (Stamped s)
stampedColumns = theStamped
export scopeHeads : CheckedStamps s -> List (sc : ClockScope s ** ScopeHead s sc)
scopeHeads = theHeads

--------------------------------------------------------------------------------
-- Deciding sources
--------------------------------------------------------------------------------

-- The native inclusion dependencies out of r: the ones whose pairs the catalogue holds as columns. A set-wise inclusion
-- carries no stamp yet (the catalogue holds its pairs as the description's positions, not as columns).
nativesOut : Decl s DeclRelation -> List (ResolvedInclusion s)
nativesOut r = concatMap (\i => case i of { NativeInclusion n => [n]; SetWise _ => [] }) (inclusionsOut r)

-- A column's source, its scope and key with it.
SourceOf : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> Column s r -> Type
SourceOf s r c = (scope : ClockScope s ** key : NonEmpty (Column s r) ** StampSource s r c scope key)

-- What a declared stamp is: sourced, or refused as a clock outside its key, a clock first in its key, or a reference
-- its inclusions carry to no one scope at one key.
data Classified : (r : Decl s DeclRelation) -> Column s r -> Type where
  Sourced : SourceOf s r c -> Classified r c
  OutsideKey : Classified r c
  Childless : Classified r c
  Unreached : Classified r c
  Inconsistent : String -> Classified r c

-- The column's declared domain, with the proof its role is a stamp over it.
stampRole : (c : Column s r) -> Lookup (d : StampDomain s (columnType c) ** columnRole c = ScopedStamp d)
stampRole c = roleOf (columnRole c)
  where
    roleOf : (role : ColumnRole s r t) -> Lookup (d : StampDomain s t ** role = ScopedStamp d)
    roleOf (ScopedStamp d) = Found (d ** Refl)
    roleOf ByCaller = Missing
    roleOf AtTransactionTime = Missing
    roleOf (Computed _) = Missing
    roleOf (Position _) = Missing
    roleOf Maintained = Missing

isStamp : Column s r -> Bool
isStamp c = case stampRole c of { Found _ => True; Missing => False }

-- The pairs of `ps` whose child column is cc, each with where it stands.
pairsWithChild : (cc : Column s c') -> (ps : List (ColumnPair s c' p))
              -> List (pc : Column s p ** Elem (MkColumnPair cc pc) ps)
pairsWithChild _ [] = []
pairsWithChild cc (MkColumnPair a b :: rest) =
  let later = map (\(pc ** e) => (pc ** There e)) (pairsWithChild cc rest) in
  case decEq a cc of
    Yes Refl => (b ** Here) :: later
    No _ => later

-- The first pair of `ps` whose parent column is pc, with where it stands.
pairWithParent : (pc : Column s p) -> (ps : List (ColumnPair s c' p))
              -> Lookup (cc : Column s c' ** Elem (MkColumnPair cc pc) ps)
pairWithParent _ [] = Missing
pairWithParent pc (MkColumnPair a b :: rest) = case decEq b pc of
  Yes Refl => Found (a ** Here)
  No _ => case pairWithParent pc rest of
    Found (cc ** e) => Found (cc ** There e)
    Missing => Missing

-- The child columns k pairs with the parent's key columns, in order.
carryKeyList : (k : ResolvedInclusion s) -> (pks : List (Column s (incParent k)))
            -> Lookup (ccs : List (Column s (incChild k)) ** PairsAll k ccs pks)
carryKeyList _ [] = Found ([] ** PairsNil)
carryKeyList k (pk :: pks) = case (pairWithParent pk (neToList (incPairs k)), carryKeyList k pks) of
  (Found (cc ** e), Found (ccs ** rest)) => Found (cc :: ccs ** PairsCons (MkPairs e) rest)
  _ => Missing

carryKey : (k : ResolvedInclusion s) -> (pkey : NonEmpty (Column s (incParent k)))
        -> Lookup (ckey : NonEmpty (Column s (incChild k)) ** PairsAll k (neToList ckey) (neToList pkey))
carryKey k (MkNonEmpty pk pks) = case (pairWithParent pk (neToList (incPairs k)), carryKeyList k pks) of
  (Found (cc ** e), Found (ccs ** rest)) => Found (MkNonEmpty cc ccs ** PairsCons (MkPairs e) rest)
  _ => Missing

-- A clock's source: its place in its primary key, under its group or as its own child.
clockOf : (r : Decl s DeclRelation) -> (c : Column s r) -> Classified r c
clockOf r c = case splitAtFirst c (primaryColumns r) of
  Missing => OutsideKey
  Found (MkSplitAt [] _ _) => Childless
  Found (MkSplitAt (b :: bs) after split) =>
    let clock = MkClockInKey (MkNonEmpty b bs) after split in
    case definition r of
      BaseInsertOnly => insertOnly (MkNonEmpty b bs) after split
      BaseMutable g lead => grouped g lead clock
      DerivedBody _ => Inconsistent "a stamp on a derived relation, whose columns are maintained"
  where
    insertOnly : (key : NonEmpty (Column s r)) -> (after : List (Column s r))
              -> (0 split : primaryColumns r = neToList key ++ (c :: after)) -> Classified r c
    insertOnly key after split with (definition r) proof eq
      _ | BaseInsertOnly = Sourced (ChildScope r c ** key ** OwnClock (OwnChild eq after split))
      _ | BaseMutable _ _ = Inconsistent "a relation's definition read twice disagreed"
      _ | DerivedBody _ = Inconsistent "a relation's definition read twice disagreed"

    grouped : Decl s DeclLockGroup -> NonEmpty (Column s r) -> ClockInKey r c -> Classified r c
    grouped _ _ clock with (definition r) proof eq
      _ | BaseMutable g lead = case decPrefix (neToList lead) (primaryColumns r) of
        Yes leads => Sourced (GroupScope g ** lead ** OwnClock (UnderGroup g eq leads clock))
        No _ => Inconsistent "a mutable relation's group key does not lead its primary key"
      _ | BaseInsertOnly = Inconsistent "a relation's definition read twice disagreed"
      _ | DerivedBody _ = Inconsistent "a relation's definition read twice disagreed"

-- Whether two sources of one column agree: one scope, one key.
sameSource : SourceOf s r c -> SourceOf s r c -> Bool
sameSource (a ** ka ** _) (b ** kb ** _) = case decEqScope a b of
  Yes _ => neToList ka == neToList kb
  No _ => False

mutual
  -- A declared stamp's source: a reference where an inclusion carries it into a parent's stamp, else a clock. `fuel`
  -- bounds the carriers followed (a cycle of references reaches no clock).
  classify : (fuel : Nat) -> (r : Decl s DeclRelation) -> (c : Column s r) -> Classified r c
  classify fuel r c = case carrierEdges r c of
    [] => clockOf r c
    edges => case referencesOf fuel r c of
      [] => Unreached
      refs@(x :: xs) => if length refs == length edges && all (sameSource x) xs then Sourced x else Unreached

  -- Each carrier's source, for every carrier that reaches one (an inclusion out of r pairing c with a stamped parent
  -- column whose own source it carries the key of).
  referencesOf : Nat -> (r : Decl s DeclRelation) -> (c : Column s r) -> List (SourceOf s r c)
  referencesOf Z _ _ = []
  referencesOf (S fuel) r c = concatMap through (nativesOut r)
    where
      viaPair : (k : ResolvedInclusion s) -> (c' : Column s (incChild k))
             -> (pc : Column s (incParent k) ** Elem (MkColumnPair c' pc) (neToList (incPairs k)))
             -> List (SourceOf s (incChild k) c')
      viaPair k c' (pc ** e) =
        if not (isStamp pc) then [] else
        case classify fuel (incParent k) pc of
          Sourced (scope ** pkey ** src) => case carryKey k pkey of
            Found (ckey ** pall) => [(scope ** ckey ** Reference k pc src (MkCarries (MkPairs e) pall))]
            Missing => []
          _ => []

      through : ResolvedInclusion s -> List (SourceOf s r c)
      through k = case decEqDecl (incChild k) r of
        No _ => []
        Yes Refl => concatMap (viaPair k c) (pairsWithChild c (neToList (incPairs k)))


  -- The inclusions out of r that pair c with a stamped parent column, whatever they reach.
  carrierEdges : (r : Decl s DeclRelation) -> (c : Column s r) -> List ()
  carrierEdges r c = concatMap edges (nativesOut r)
    where
      edges : ResolvedInclusion s -> List ()
      edges k = case decEqDecl (incChild k) r of
        No _ => []
        Yes Refl => concatMap (\(pc ** _) => if isStamp pc then [()] else []) (pairsWithChild c (neToList (incPairs k)))

--------------------------------------------------------------------------------
-- Heads
--------------------------------------------------------------------------------

-- The key types of a list of columns, in order.
sameTypes : (a, b : List ScalarTy) -> Lookup (a = b)
sameTypes [] [] = Found Refl
sameTypes (x :: xs) (y :: ys) = case (sameScalarTy x y, sameTypes xs ys) of
  (ScalarTysEqual Refl, Found Refl) => Found Refl
  _ => Missing
sameTypes _ _ = Missing

keyTypesOf : NonEmpty (Column s r) -> NonEmpty ScalarTy
keyTypesOf (MkNonEmpty c cs) = MkNonEmpty (columnType c) (map (\x => columnType x) cs)

-- The heads, each scope once, as a list with its distinctness.
data Heads : (s : CheckedSchema) -> Type where
  MkHeads : (hs : List (sc : ClockScope s ** ScopeHead s sc)) -> (0 distinct : Distinct (map (\p => DPair.fst p) hs))
         -> Heads s

-- The head of a scope among hs, with where it stands.
headIn : (scope : ClockScope s) -> (hs : List (sc : ClockScope s ** ScopeHead s sc))
      -> Dec (h : ScopeHead s scope ** Elem (scope ** h) hs)
headIn _ [] = No (\(_ ** e) => case e of { Here impossible; There _ impossible })
headIn scope ((sc ** h) :: rest) = case decEqScope sc scope of
  Yes Refl => Yes (h ** Here)
  No ne => case headIn scope rest of
    Yes (h' ** e) => Yes (h' ** There e)
    No nr => No (\(h' ** e) => case e of
      Here => ne Refl
      There e' => nr (h' ** e'))

-- No head of `scope` among hs, so no scope of hs is it.
notElemScope : {0 scope : ClockScope s} -> (hs : List (sc : ClockScope s ** ScopeHead s sc))
            -> Not (h : ScopeHead s scope ** Elem (scope ** h) hs) -> Not (Elem scope (map (\p => DPair.fst p) hs))
notElemScope [] _ e = case e of { Here impossible; There _ impossible }
notElemScope ((_ ** h) :: _) none Here = none (h ** Here)
notElemScope (_ :: rest) none (There e) = notElemScope rest (\(h' ** e') => none (h' ** There e')) e

-- A refusal at a stamped column.
refuseColumn : (r : Decl s DeclRelation) -> Column s r -> RefusalKind -> Refusal
refuseColumn r c k =
  MkRefusal (InDescription (declAt r ++ [AtKey "definition", AtKey "attributes", AtIndex (columnPos c)])) k

||| The stamped columns of every relation, each decided once, and every scope's head, each scope once, derived from its
||| stamps. Refused at the column: a clock outside its primary key (StampOutsideKey, GZ0219) or first in it
||| (StampChildless, GZ0220); a reference its inclusions carry to no stamp, to two scopes or keys, or round a cycle
||| (StampUnreached, GZ0221); a stamp whose scope's head another stamp derived at another domain or key types
||| (StampScopeDisagrees, GZ0222).
export
checkStamps : (s : CheckedSchema) -> Outcome (CheckedStamps s)
checkStamps s =
  let rels = declarations s DeclRelation
      fuel = S (sum (map (\r => length (neToList (columns r))) rels))
      decided = concatMap (declared fuel) rels
  in assemble decided [] (MkHeads [] DistinctNil) []
  where
    Decision : Type
    Decision = (r : Decl s DeclRelation ** c : Column s r ** d : StampDomain s (columnType c)
                ** (columnRole c = ScopedStamp d, Classified r c))

    declared : Nat -> Decl s DeclRelation -> List Decision
    declared fuel r = concatMap (\c => case stampRole c of
                                   Found (d ** eq) => [(r ** c ** d ** (eq, classify fuel r c))]
                                   Missing => []) (neToList (columns r))


    -- Every stamp's head, found among the heads with its agreement proved.
    allHeaded : (sts : List (Stamped s)) -> (hs : List (sc : ClockScope s ** ScopeHead s sc))
             -> Lookup (All (HeadFor hs) sts)
    allHeaded [] _ = Found []
    allHeaded (st :: sts) hs = case (headIn (stampScope st) hs, allHeaded sts hs) of
      (Yes (h ** e), Found rest) =>
        case (sameTypes (neToList (headKeyTypes h)) (map (\x => columnType x) (neToList (stampKey st))),
              sameScalarTy (headDomainTy h) (columnType (stampColumn st))) of
          (Found keyed, ScalarTysEqual domained) => Found (MkHeadFor h e keyed domained :: rest)
          _ => Missing
      _ => Missing
    -- Each decision's stamp, its head found or added; every refusal kept in order.
    assemble : List Decision -> List (Stamped s) -> Heads s -> List Refusal -> Outcome (CheckedStamps s)
    assemble [] acc (MkHeads hs distinct) [] = case allHeaded (reverse acc) hs of
      Found derived => Done (MkCheckedStamps (reverse acc) hs distinct derived)
      Missing => Internal (MkIce "Check.Schema.Stamp: a stamp's head was not among the heads it derived")
    assemble [] _ _ rs@(_ :: _) = case reverse rs of
      (x :: xs) => Refused (MkNonEmpty x xs)
      [] => Internal (MkIce "Check.Schema.Stamp: a refusal list reversed to none")
    assemble ((r ** c ** d ** (eq, cls)) :: rest) acc heads@(MkHeads hs distinct) refusals = case cls of
      OutsideKey => assemble rest acc heads (refuseColumn r c (StampOutsideKey (declName r) (columnName c)) :: refusals)
      Childless => assemble rest acc heads (refuseColumn r c (StampChildless (declName r) (columnName c)) :: refusals)
      Unreached => assemble rest acc heads (refuseColumn r c (StampUnreached (declName r) (columnName c)) :: refusals)
      Inconsistent m => Internal (MkIce ("Check.Schema.Stamp: " ++ m))
      Sourced (scope ** key ** src) =>
        let st = MkStamped r c d eq scope key src in
        case headIn scope hs of
          Yes (h ** _) => case (sameTypes (neToList (headKeyTypes h)) (map (\x => columnType x) (neToList key)),
                                sameScalarTy (headDomainTy h) (columnType c)) of
            (Found _, ScalarTysEqual _) => assemble rest (st :: acc) heads refusals
            _ => let k = StampScopeDisagrees (declName r) (columnName c) in
                 assemble rest acc heads (refuseColumn r c k :: refusals)
          No none =>
            let h = MkScopeHead (keyTypesOf key) (columnType c) d
                heads' = MkHeads ((scope ** h) :: hs) (DistinctCons (notElemScope hs none) distinct) in
            assemble rest (st :: acc) heads' refusals
