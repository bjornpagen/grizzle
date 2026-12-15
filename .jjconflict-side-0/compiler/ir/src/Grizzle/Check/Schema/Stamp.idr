||| Stamps: v1's stamped fields as Next holds them, decided once over the checked catalogue. Owner N-TEMPORAL.
|||
||| A clock is the set of writes one lock serializes: a lock group's (every write of the group holds the group's key
||| exclusively), or one stamped column's own child where no group holds its relation. A stamped column takes, at every
||| write that leaves it out, the call's stamp of its clock at the row's clock key: `greatest(c, h + 1)`, c the call's
||| reading of the database clock in microseconds (transaction_timestamp()), h the key's head, the last stamp the clock
||| ever gave at that key (none for a key never stamped). One value for every row of the call at that key, of every
||| stamped column of the clock, later than every stamp the clock gave there before. The head is the key's row of the
||| clock's head table, which only the stamp advances, locking it until the call ends, so a clock's stamps increase in
||| the order its calls commit. h + 1 past the domain refuses the call (int8 22003, or the domain's check); it never
||| wraps.
|||
||| Only a column its author declared a stamp (the catalogue's ColumnRole ClockStamp, over its StampDomain) is one; an
||| int8 column not so declared is written by its caller. A stamped column is CARRIED or OWN:
||| - a carried stamp is one a native inclusion dependency pairs with a stamped column of the parent, pairing the
|||   parent's clock-key columns, in order, with columns of its own: it is stamped from the parent column's clock at the
|||   key the inclusion carries its row to. Every inclusion that carries it must reach the same clock at the same key;
||| - every other stamp is its own: it stands in its relation's primary key after at least one column, and is stamped
|||   from its lock group's clock (the group's key, which leads the primary key in the group's order) or, for a relation
|||   no group holds, from its own child's clock (the primary key's columns before it).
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
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Logical.Write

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
-- Clocks and sources
--------------------------------------------------------------------------------

||| A relation's primary key columns, in key order.
public export
primaryColumns : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (Column s r)
primaryColumns s r = neToList (primaryKey s r)

||| The writes one lock serializes, whose stamps count on from one head at each value of the clock's key: the lock
||| group a relation sits under (every write of the group holds the group's key exclusively, so all its stamped
||| columns share one clock), or, for an own stamp no lock group holds, that column's own child.
public export
data Clock : (s : CheckedSchema) -> Type where
  GroupClock : (g : Decl (envOf s) KLockGroup) -> Clock s
  ChildClock : (r : Decl (envOf s) KRelation) -> (clock : Column s r) -> Clock s

groupInjective : GroupClock g = GroupClock g' -> g = g'
groupInjective Refl = Refl

childInjective : ChildClock r c = ChildClock r c' -> c = c'
childInjective Refl = Refl

||| Two clocks are one clock, decided.
export
decEqClock : (a, b : Clock s) -> Dec (a = b)
decEqClock (GroupClock g) (GroupClock g') = case decEqDecl g g' of
  Yes Refl => Yes Refl
  No ne => No (\eq => ne (groupInjective eq))
decEqClock (ChildClock r c) (ChildClock r' c') = case decEqDecl r r' of
  No ne => No (\eq => case eq of { Refl => ne Refl })
  Yes Refl => case decEq c c' of
    Yes Refl => Yes Refl
    No ne => No (\eq => ne (childInjective eq))
decEqClock (GroupClock _) (ChildClock _ _) = No (\eq => case eq of { Refl impossible })
decEqClock (ChildClock _ _) (GroupClock _) = No (\eq => case eq of { Refl impossible })

||| The own stamp `c` stands in its relation's primary key after at least one column.
public export
data ClockInKey : (r : Decl (envOf s) KRelation) -> Column s r -> Type where
  MkClockInKey : (before : NonEmpty (Column s r)) -> (after : List (Column s r))
              -> (0 split : primaryColumns s r = neToList before ++ (c :: after)) -> ClockInKey r c

||| Relation r's rows lie in lock group g, its key's leading columns `held` holding the group's key in its order: r is
||| mutable in g, or insert-only and clocked under g. Which, the catalogue's definition states; the clock is the same.
public export
data GroupedBy : Definition s r -> Decl (envOf s) KLockGroup -> NonEmpty (Column s r) -> Type where
  MutableIn : GroupedBy (BaseMutable g held) g held
  InsertOnlyUnder : GroupedBy (BaseInsertOnly (ClockedUnder g held)) g held

||| `key`, columns of relation r, holds the clock key of the own stamp c:
||| - UnderGroup: r's rows lie in lock group g (mutable in it, or insert-only clocked under it) with `key` its primary
|||   key's leading columns, the group's key in the group's order (the catalogue's definition states exactly these
|||   columns), and c an own stamp of its key;
||| - OwnChild: r is insert-only and clocked by its own rows, and `key` is exactly r's primary key's columns before c.
public export
data ClockKeyIn : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Column s r -> Clock s
               -> NonEmpty (Column s r) -> Type where
  UnderGroup : (g : Decl (envOf s) KLockGroup) -> (0 grouped : GroupedBy (definition s r) g held)
            -> (0 leads : Prefix (neToList held) (primaryColumns s r))
            -> (0 clock : ClockInKey r c)
            -> ClockKeyIn s r c (GroupClock g) held
  OwnChild : (0 own : definition s r = BaseInsertOnly ClockedOwn) -> (after : List (Column s r))
          -> (0 split : primaryColumns s r = neToList held ++ (c :: after))
          -> ClockKeyIn s r c (ChildClock r c) held

||| A native inclusion dependency's child.
public export
incChild : ResolvedInclusion s -> Decl (envOf s) KRelation
incChild = nativeChild

||| A native inclusion dependency's parent.
public export
incParent : ResolvedInclusion s -> Decl (envOf s) KRelation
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
||| parent's clock-key columns pkey, in order.
public export
data CarriesClockKey : (k : ResolvedInclusion s) -> (c : Column s (incChild k)) -> (pc : Column s (incParent k))
                    -> (ckey : NonEmpty (Column s (incChild k))) -> (pkey : NonEmpty (Column s (incParent k)))
                    -> Type where
  MkCarries : (0 stamp : Pairs k c pc) -> (0 key : PairsAll k (neToList ckey) (neToList pkey))
           -> CarriesClockKey k c pc ckey pkey

||| Where the stamped column c of relation r takes its value, and which of r's columns hold its clock's key: its own
||| clock; or a reference, carried by an inclusion to its parent's stamped column, whose own source it extends.
public export
data StampSource : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> Clock s
                -> NonEmpty (Column s r) -> Type where
  OwnClock : ClockKeyIn s r c clk held -> StampSource s r c clk held
  Reference : (k : ResolvedInclusion s) -> {0 c : Column s (incChild k)} -> {0 ckey : NonEmpty (Column s (incChild k))}
           -> (pc : Column s (incParent k)) -> {0 pkey : NonEmpty (Column s (incParent k))}
           -> StampSource s (incParent k) pc clk pkey
           -> (0 carries : CarriesClockKey k c pc ckey pkey)
           -> StampSource s (incChild k) c clk ckey

--------------------------------------------------------------------------------
-- The checked stamps
--------------------------------------------------------------------------------

||| One stamped column, minted only by checkStamps: a column its author declared a stamp, its domain the catalogue's,
||| its clock, the columns of its relation holding that clock's key, and its source.
export
record Stamped (s : CheckedSchema) where
  constructor MkStamped
  theRelation : Decl (envOf s) KRelation
  theColumn : Column s theRelation
  theDomain : StampDomain s (columnType s theColumn)
  0 declared : columnRole s theColumn = ClockStamp theDomain
  theClock : Clock s
  theKey : NonEmpty (Column s theRelation)
  theSource : StampSource s theRelation theColumn theClock theKey

export stampRelation : Stamped s -> Decl (envOf s) KRelation
stampRelation = theRelation
export stampColumn : (st : Stamped s) -> Column s (stampRelation st)
stampColumn st = theColumn st
export stampDomain : (st : Stamped s) -> StampDomain s (columnType s (stampColumn st))
stampDomain st = theDomain st
export stampClock : Stamped s -> Clock s
stampClock = theClock
export stampKey : (st : Stamped s) -> NonEmpty (Column s (stampRelation st))
stampKey st = theKey st
export stampSource : (st : Stamped s)
           -> StampSource s (stampRelation st) (stampColumn st) (stampClock st) (stampKey st)
stampSource st = theSource st

||| A clock's head, minted only by checkStamps from its stamps: the key's types in the clock key's order and the
||| clock's domain (its head table's key columns and stamp column).
export
record ClockHead (s : CheckedSchema) (clock : Clock s) where
  constructor MkClockHead
  theKeyTypes : NonEmpty (ScalarTy (rosterOf (envOf s)))
  theDomainTy : ScalarTy (rosterOf (envOf s))
  theHeadDomain : StampDomain s theDomainTy

export headKeyTypes : ClockHead s clk -> NonEmpty (ScalarTy (rosterOf (envOf s)))
headKeyTypes = theKeyTypes
export headDomainTy : ClockHead s clk -> ScalarTy (rosterOf (envOf s))
headDomainTy = theDomainTy
export headDomain : (h : ClockHead s clk) -> StampDomain s (headDomainTy h)
headDomain h = theHeadDomain h

||| The head of stamp st's clock, among heads, agrees with st: the same key types, in order, and the same domain.
public export
data HeadFor : List (sc : Clock s ** ClockHead s sc) -> Stamped s -> Type where
  MkHeadFor : (h : ClockHead s (stampClock st)) -> (0 at : Elem (stampClock st ** h) heads)
           -> (0 keyed : neToList (headKeyTypes h) = map (\x => columnType s x) (neToList (stampKey st)))
           -> (0 domained : headDomainTy h = columnType s (stampColumn st))
           -> HeadFor heads st

||| Every stamped column and every clock's head, each clock exactly once, each head the one its stamps derive.
export
record CheckedStamps (s : CheckedSchema) where
  constructor MkCheckedStamps
  theStamped : List (Stamped s)
  theHeads : List (sc : Clock s ** ClockHead s sc)
  0 onePerClock : Distinct (map (\p => DPair.fst p) theHeads)
  0 derived : All (HeadFor theHeads) theStamped

export stampedColumns : CheckedStamps s -> List (Stamped s)
stampedColumns = theStamped
export clockHeads : CheckedStamps s -> List (sc : Clock s ** ClockHead s sc)
clockHeads = theHeads

--------------------------------------------------------------------------------
-- Deciding sources
--------------------------------------------------------------------------------

-- The native inclusion dependencies out of r: the ones whose pairs the catalogue holds as columns. A set-wise inclusion
-- carries no stamp yet (the catalogue holds its pairs as the description's positions, not as columns).
nativesOut : {s : CheckedSchema} -> Decl (envOf s) KRelation -> List (ResolvedInclusion s)
nativesOut r = concatMap (\i => case i of { NativeInclusion n => [n]; SetWise _ => [] }) (inclusionsOut s r)

-- A column's source, its clock and key with it.
SourceOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Column s r -> Type
SourceOf s r c = (clock : Clock s ** key : NonEmpty (Column s r) ** StampSource s r c clock key)

-- What a declared stamp is: sourced, or refused as an own stamp outside its key, an own stamp first in its key, or a
-- carried one its inclusions carry to no one clock at one key.
data Classified : (r : Decl (envOf s) KRelation) -> Column s r -> Type where
  Sourced : SourceOf s r c -> Classified r c
  OutsideKey : Classified r c
  Childless : Classified r c
  Unreached : Classified r c
  Inconsistent : Fault -> Classified r c

-- The column's declared domain, with the proof its role is a stamp over it.
stampRole : {s : CheckedSchema} -> {0 r : Decl (envOf s) KRelation} -> (c : Column s r) -> Lookup (d : StampDomain s (columnType s c) ** columnRole s c = ClockStamp d)
stampRole c = roleOf (columnRole s c)
  where
    roleOf : (role : ColumnRole s r t) -> Lookup (d : StampDomain s t ** role = ClockStamp d)
    roleOf (ClockStamp d) = Found (d ** Refl)
    roleOf ByCaller = Missing
    roleOf AtTransactionTime = Missing
    roleOf (AtTransactionMicros _) = Missing
    roleOf (Computed _) = Missing
    roleOf (Position _) = Missing
    roleOf Accumulated = Missing
    roleOf Maintained = Missing
    roleOf ReadFromPublisher = Missing

isStamp : {s : CheckedSchema} -> {0 r : Decl (envOf s) KRelation} -> Column s r -> Bool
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

-- An own stamp's source: its position in its primary key, under its group or as its own child.
clockOf : {s : CheckedSchema} -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> Classified r c
clockOf r c = case splitAtFirst c (primaryColumns s r) of
  Missing => OutsideKey
  Found (MkSplitAt [] _ _) => Childless
  Found (MkSplitAt (b :: bs) after split) =>
    let clock = MkClockInKey (MkNonEmpty b bs) after split in
    case definition s r of
      BaseInsertOnly ClockedOwn => ownRows (MkNonEmpty b bs) after split
      BaseInsertOnly (ClockedUnder _ _) => grouped clock
      BaseMutable _ _ => grouped clock
      DerivedBody _ => Inconsistent (Unproduced ShapeStampOnDerived (SubjectRelation (declName (envOf s) r)))
      ImportedFrom _ => Inconsistent (Unproduced ShapeStampOnImported (SubjectRelation (declName (envOf s) r)))
  where
    ownRows : (key : NonEmpty (Column s r)) -> (after : List (Column s r))
           -> (0 split : primaryColumns s r = neToList key ++ (c :: after)) -> Classified r c
    ownRows key after split with (definition s r) proof eq
      _ | BaseInsertOnly ClockedOwn = Sourced (ChildClock r c ** key ** OwnClock (OwnChild eq after split))
      _ | _ = Inconsistent (Disagreed DefinitionReadTwice (SubjectRelation (declName (envOf s) r)))

    -- A relation whose rows lie in a lock group, mutable or insert-only: its stamp is the group's clock, keyed by the
    -- group's key, which its key leads with.
    underGroup : (g : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> (0 grouped : GroupedBy (definition s r) g lead)
              -> ClockInKey r c -> Classified r c
    underGroup g lead grouped clock = case decPrefix (neToList lead) (primaryColumns s r) of
      Yes leads => Sourced (GroupClock g ** lead ** OwnClock (UnderGroup g grouped leads clock))
      No _ => Inconsistent (Disagreed GroupKeyNotLeading (SubjectRelation (declName (envOf s) r)))

    grouped : ClockInKey r c -> Classified r c
    grouped clock with (definition s r) proof eq
      _ | BaseMutable g lead = underGroup g lead (rewrite eq in MutableIn) clock
      _ | BaseInsertOnly (ClockedUnder g lead) = underGroup g lead (rewrite eq in InsertOnlyUnder) clock
      _ | _ = Inconsistent (Disagreed DefinitionReadTwice (SubjectRelation (declName (envOf s) r)))

-- Whether two sources of one column agree: one clock, one key.
sameSource : SourceOf s r c -> SourceOf s r c -> Bool
sameSource (a ** ka ** _) (b ** kb ** _) = case decEqClock a b of
  Yes _ => neToList ka == neToList kb
  No _ => False

mutual
  -- A declared stamp's source: a reference where an inclusion carries it into a parent's stamp, else its own. `fuel`
  -- bounds the carriers followed (a cycle of references reaches no clock).
  classify : {s : CheckedSchema} -> (fuel : Nat) -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> Classified r c
  classify fuel r c = case carrierEdges r c of
    [] => clockOf r c
    edges => case referencesOf fuel r c of
      [] => Unreached
      refs@(x :: xs) => if length refs == length edges && all (sameSource x) xs then Sourced x else Unreached

  -- Each carrier's source, for every carrier that reaches one (an inclusion out of r pairing c with a stamped parent
  -- column whose own source it carries the key of).
  referencesOf : {s : CheckedSchema} -> Nat -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> List (SourceOf s r c)
  referencesOf Z _ _ = []
  referencesOf (S fuel) r c = concatMap through (nativesOut r)
    where
      viaPair : (k : ResolvedInclusion s) -> (c' : Column s (incChild k))
             -> (pc : Column s (incParent k) ** Elem (MkColumnPair c' pc) (neToList (incPairs k)))
             -> List (SourceOf s (incChild k) c')
      viaPair k c' (pc ** e) =
        if not (isStamp pc) then [] else
        case classify fuel (incParent k) pc of
          Sourced (clock ** pkey ** src) => case carryKey k pkey of
            Found (ckey ** pall) => [(clock ** ckey ** Reference k pc src (MkCarries (MkPairs e) pall))]
            Missing => []
          _ => []

      through : ResolvedInclusion s -> List (SourceOf s r c)
      through k = case decEqDecl (incChild k) r of
        No _ => []
        Yes Refl => concatMap (viaPair k c) (pairsWithChild c (neToList (incPairs k)))


  -- The inclusions out of r that pair c with a stamped parent column, whatever they reach.
  carrierEdges : {s : CheckedSchema} -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> List ()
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
sameTypes : (a, b : List (ScalarTy r)) -> Lookup (a = b)
sameTypes [] [] = Found Refl
sameTypes (x :: xs) (y :: ys) = case (decEq x y, sameTypes xs ys) of
  (Yes Refl, Found Refl) => Found Refl
  _ => Missing
sameTypes _ _ = Missing

keyTypesOf : {s : CheckedSchema} -> {0 r : Decl (envOf s) KRelation} -> NonEmpty (Column s r) -> NonEmpty (ScalarTy (rosterOf (envOf s)))
keyTypesOf (MkNonEmpty c cs) = MkNonEmpty (columnType s c) (map (\x => columnType s x) cs)

-- The heads, each clock once, as a list with its distinctness.
data Heads : (s : CheckedSchema) -> Type where
  MkHeads : (hs : List (sc : Clock s ** ClockHead s sc)) -> (0 distinct : Distinct (map (\p => DPair.fst p) hs))
         -> Heads s

-- The head of a clock among hs, with where it stands.
headIn : (clock : Clock s) -> (hs : List (sc : Clock s ** ClockHead s sc))
      -> Dec (h : ClockHead s clock ** Elem (clock ** h) hs)
headIn _ [] = No (\(_ ** e) => case e of { Here impossible; There _ impossible })
headIn clock ((sc ** h) :: rest) = case decEqClock sc clock of
  Yes Refl => Yes (h ** Here)
  No ne => case headIn clock rest of
    Yes (h' ** e) => Yes (h' ** There e)
    No nr => No (\(h' ** e) => case e of
      Here => ne Refl
      There e' => nr (h' ** e'))

-- No head of `clock` among hs, so no clock of hs is it.
notElemClock : {0 clock : Clock s} -> (hs : List (sc : Clock s ** ClockHead s sc))
            -> Not (h : ClockHead s clock ** Elem (clock ** h) hs) -> Not (Elem clock (map (\p => DPair.fst p) hs))
notElemClock [] _ e = case e of { Here impossible; There _ impossible }
notElemClock ((_ ** h) :: _) none Here = none (h ** Here)
notElemClock (_ :: rest) none (There e) = notElemClock rest (\(h' ** e') => none (h' ** There e')) e

-- A refusal at a stamped column.
refuseColumn : {s : CheckedSchema} -> (r : Decl (envOf s) KRelation) -> Column s r -> RefusalKind -> Refusal
refuseColumn r c k =
  MkRefusal (InDescription (declAt (envOf s) r ++ [AtKey "definition", AtKey "attributes", AtIndex (columnPos c)])) k

-- The carriers a decision follows at most: the catalogue's column count, past which a chain of references repeats a
-- column (a cycle, which reaches no clock).
fuelOf : (s : CheckedSchema) -> Nat
fuelOf s = S (sum (map (\r => length (neToList (columns s r))) (declarations (envOf s) KRelation)))

||| The stamped columns of every relation, each decided once, and every clock's head, each clock once, derived from its
||| stamps. Refused at the column: an own stamp outside its primary key (StampOutsideKey, GZ0219) or first in it
||| (StampChildless, GZ0220); a reference its inclusions carry to no stamp, to two clocks or keys, or round a cycle
||| (StampUnreached, GZ0221); a stamp whose clock's head another stamp derived at another domain or key types
||| (StampClockDisagrees, GZ0222).
export
checkStamps : (s : CheckedSchema) -> Outcome (CheckedStamps s)
checkStamps s =
  let decided = concatMap (declared (fuelOf s)) (declarations (envOf s) KRelation)
  in assemble decided [] (MkHeads [] DistinctNil) []
  where
    Decision : Type
    Decision = (r : Decl (envOf s) KRelation ** c : Column s r ** d : StampDomain s (columnType s c)
                ** (columnRole s c = ClockStamp d, Classified r c))

    declared : Nat -> Decl (envOf s) KRelation -> List Decision
    declared fuel r = concatMap (\c => case stampRole c of
                                   Found (d ** eq) => [(r ** c ** d ** (eq, classify fuel r c))]
                                   Missing => []) (neToList (columns s r))


    -- Every stamp's head, found among the heads with its agreement proved.
    allHeaded : (sts : List (Stamped s)) -> (hs : List (sc : Clock s ** ClockHead s sc))
             -> Lookup (All (HeadFor hs) sts)
    allHeaded [] _ = Found []
    allHeaded (st :: sts) hs = case (headIn (stampClock st) hs, allHeaded sts hs) of
      (Yes (h ** e), Found rest) =>
        case (sameTypes (neToList (headKeyTypes h)) (map (\x => columnType s x) (neToList (stampKey st))),
              decEq (headDomainTy h) (columnType s (stampColumn st))) of
          (Found keyed, Yes domained) => Found (MkHeadFor h e keyed domained :: rest)
          _ => Missing
      _ => Missing
    -- Each decision's stamp, its head found or added; every refusal kept in order.
    assemble : List Decision -> List (Stamped s) -> Heads s -> List Refusal -> Outcome (CheckedStamps s)
    assemble [] acc (MkHeads hs distinct) [] = case allHeaded (reverse acc) hs of
      Found derived => Done (MkCheckedStamps (reverse acc) hs distinct derived)
      Missing => Internal (MkIce InCheckStamp (Missed (LookupMember MHead WholeInstallation)))
    assemble [] _ _ (r :: rs) = Refused (neReverse (MkNonEmpty r rs))
    assemble ((r ** c ** d ** (eq, cls)) :: rest) acc heads@(MkHeads hs distinct) refusals = case cls of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      OutsideKey => assemble rest acc heads (refuseColumn r c (StampOutsideKey (declName (envOf s) r) (identNameText (columnName s c))) :: refusals)
      Childless => assemble rest acc heads (refuseColumn r c (StampChildless (declName (envOf s) r) (identNameText (columnName s c))) :: refusals)
      Unreached => assemble rest acc heads (refuseColumn r c (StampUnreached (declName (envOf s) r) (identNameText (columnName s c))) :: refusals)
=======
      OutsideKey => assemble rest acc heads (refuseColumn r c (StampOutsideKey (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
      Childless => assemble rest acc heads (refuseColumn r c (StampChildless (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
      Unreached => assemble rest acc heads (refuseColumn r c (StampUnreached (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      OutsideKey => assemble rest acc heads (refuseColumn r c (StampOutsideKey (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
      Childless => assemble rest acc heads (refuseColumn r c (StampChildless (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
      Unreached => assemble rest acc heads (refuseColumn r c (StampUnreached (declName (envOf s) r) (userNameText (columnName s c))) :: refusals)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Inconsistent f => Internal (MkIce InCheckStamp f)
      Sourced (clock ** key ** src) =>
        let st = MkStamped r c d eq clock key src in
        case headIn clock hs of
          Yes (h ** _) => case (sameTypes (neToList (headKeyTypes h)) (map (\x => columnType s x) (neToList key)),
                                decEq (headDomainTy h) (columnType s c)) of
            (Found _, Yes _) => assemble rest (st :: acc) heads refusals
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            _ => let k = StampClockDisagrees (declName (envOf s) r) (identNameText (columnName s c)) in
=======
            _ => let k = StampClockDisagrees (declName (envOf s) r) (userNameText (columnName s c)) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            _ => let k = StampClockDisagrees (declName (envOf s) r) (userNameText (columnName s c)) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 assemble rest acc heads (refuseColumn r c k :: refusals)
          No none =>
            let h = MkClockHead (keyTypesOf key) (columnType s c) d
                heads' = MkHeads ((clock ** h) :: hs) (DistinctCons (notElemClock hs none) distinct) in
            assemble rest (st :: acc) heads' refusals

||| A clock's name, as the write's fill names it (Logical.Write.StampFill): its lock group, or its own stamp's relation and
||| column.
export
clockNameOf : {s : CheckedSchema} -> Clock s -> ClockName
clockNameOf (GroupClock g) = GroupClockName (declName (envOf s) g)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
clockNameOf (ChildClock r c) = ChildClockName (declName (envOf s) r) (identNameText (columnName s c))
=======
clockNameOf (ChildClock r c) = ChildClockName (declName (envOf s) r) (userNameText (columnName s c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
clockNameOf (ChildClock r c) = ChildClockName (declName (envOf s) r) (userNameText (columnName s c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One declared stamp column's fill, decided as checkStamps decides its source: its clock's name and the columns of its
||| relation holding the clock's key, in the key's order; refused at the column as checkStamps refuses it.
export
stampFillOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Column s r -> Outcome StampFill
stampFillOf s r c = case classify (fuelOf s) r c of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  Sourced (sc ** key ** _) => Done (MkStampFill (clockNameOf sc) (neMap (\x => identNameText (columnName s x)) key))
  OutsideKey => Refused (MkNonEmpty (refuseColumn r c (StampOutsideKey (declName (envOf s) r) (identNameText (columnName s c)))) [])
  Childless => Refused (MkNonEmpty (refuseColumn r c (StampChildless (declName (envOf s) r) (identNameText (columnName s c)))) [])
  Unreached => Refused (MkNonEmpty (refuseColumn r c (StampUnreached (declName (envOf s) r) (identNameText (columnName s c)))) [])
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Sourced (sc ** key ** _) => Done (MkStampFill (clockNameOf sc) (neMap (\x => userNameText (columnName s x)) key))
  OutsideKey => Refused (MkNonEmpty (refuseColumn r c (StampOutsideKey (declName (envOf s) r) (userNameText (columnName s c)))) [])
  Childless => Refused (MkNonEmpty (refuseColumn r c (StampChildless (declName (envOf s) r) (userNameText (columnName s c)))) [])
  Unreached => Refused (MkNonEmpty (refuseColumn r c (StampUnreached (declName (envOf s) r) (userNameText (columnName s c)))) [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Inconsistent f => Internal (MkIce InCheckStamp f)
