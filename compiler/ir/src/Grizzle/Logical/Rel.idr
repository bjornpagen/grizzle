module Grizzle.Logical.Rel

import Data.Vect
import Data.Bits
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr

%default total

-- The logical IR's relational terms: `Rel renv cenv h`, a relation of heading `h` under two environments.
--
-- * `renv`, the relation environment: the headings of the relations enclosing `Let`s and `Fix`es bind, innermost
--   first. An atom reads one by position (`AtomLet`), with an erased proof that the environment holds it.
-- * `cenv`, the correlation context: the headings of the outer rows the term is evaluated under (a dependent join's
--   left row, a nested result's parent row), innermost first. Scalar terms read them as `Expr` rows.
--
-- The normal form is A-normal over match regions: a `Join` is one match region (a Datalog rule body: atoms, a
-- selection, a head), its atoms are references only, and every non-atomic input of a region (a union, an aggregation,
-- a fixpoint, a dependent join) is bound by a `Let` and read by `AtomLet`. Selection, projection and natural join are
-- the region; there is no separate filter, projection or binary join operator. Base and derived relations are one
-- concept here: an atom names a relation of the catalogue (`AtomRel`) without saying how it is stored.
--
-- Every node stores the correlation rows it reads (its `ThinMask` over `cenv`), computed by the smart constructors
-- below from its children, so "does the inner side read the outer row?" is `maskHas (relMask inner) 0`.

------------------------------------------------------------------------------------------------------------------------
-- References
------------------------------------------------------------------------------------------------------------------------

||| A relation bound by an enclosing `Let` or `Fix`: its position in the relation environment, proved.
public export
data LetIx : List Heading -> Heading -> Type where
  MkLetIx : (pos : Nat) -> (0 prf : headingAt renv pos = Found h) -> LetIx renv h

export
letPos : LetIx renv h -> Nat
letPos (MkLetIx p _) = p

||| A relation of the catalogue, base or derived alike: its name, its heading and its keys (each a non-empty list of
||| attribute positions; the primary key first, then every other key). The builder reads all three from the checked
||| schema, so a reference agrees with its declaration.
public export
data RelRef : Heading -> Type where
  MkRelRef : (rel : QualName) -> (hd : Heading) -> (keys : NonEmpty (NonEmpty Nat)) -> RelRef hd

export
relRefName : RelRef h -> QualName
relRefName (MkRelRef q _ _) = q

export
relRefKeys : RelRef h -> NonEmpty (NonEmpty Nat)
relRefKeys (MkRelRef _ _ ks) = ks

||| Which export an import reads: the exporting installation (its declared stable key, such as `metis`), the interface
||| generation of the exporter the import is typed by, and the export's name in that interface: the export's declared
||| interface, which with its heading (`ImportRef`) is what a reader may rely on. Every part is the exporter's
||| interface as this database stores it, never re-derived by the importer, and every part reaches a program's key and
||| digest (Logical.Build's `programKey`), so a program reading an equally shaped export of another owner, generation
||| or name is another program. The export's definition is not part of it: within a generation the exporter may
||| change the definition only under a checked equivalence (the same rows), which leaves every reader's program as it
||| was; the interface generation and the binding manifest pin the definition, not the reader.
public export
record ExportSource where
  constructor MkExportSource
  exporter : String
  generation : Nat
  exportName : String

||| An export of another installation of this database, read where it is: its source and its heading, as the
||| exporter's interface generation states them. It states no key: a key the exporter declares is trusted only once
||| it is verified (enforced by a stored table, or proved of the definition) and the interface says so, so until then
||| the closure reads an import's rows as possibly repeating. An import is only ever read: the builder admits it in
||| reads, pages, watches and computed derived relations and refuses it in a write program, a stored derived relation
||| and a lock key, directly or through a computed derived relation that reads one, since another owner's writes
||| would have to maintain or serialize them.
public export
data ImportRef : Heading -> Type where
  MkImportRef : (source : ExportSource) -> (hd : Heading) -> ImportRef hd

export
importSource : ImportRef h -> ExportSource
importSource (MkImportRef src _) = src

------------------------------------------------------------------------------------------------------------------------
-- Match regions
------------------------------------------------------------------------------------------------------------------------

||| One atom of a match region. Atoms read only the correlation context, never each other: a region is a conjunctive
||| query over independent inputs (correlation between inputs is a dependent join, `DJoin`).
public export
data Atom : List Heading -> List Heading -> Heading -> Type where
  ||| A relation of the catalogue (base or derived).
  AtomRel : RelRef h -> Atom renv cenv h
  ||| A relation an enclosing `Let` or `Fix` binds (the recursion's own rows are `Fix`'s binding).
  AtomLet : (hd : Heading) -> LetIx renv hd -> Atom renv cenv hd
  ||| A rows parameter of the program (a load reads the rows COPY wrote).
  AtomRows : (param : String) -> (hd : Heading) -> Atom renv cenv hd
  ||| A constant relation written inline: its rows, one literal per attribute in the heading's order.
  AtomValues : (hd : Heading) -> List (LitRow (attributes hd)) -> Atom renv cenv hd
  ||| A declared set-returning function, its arguments over the correlation context.
  AtomCall : (fn : String) -> (hd : Heading) -> NamedArgs cenv -> Atom renv cenv hd
  ||| An export of another installation of this database, read in the same statement (one snapshot).
  AtomImport : ImportRef h -> Atom renv cenv h

||| The atoms of a region, first atom deepest: after atoms h1 .. hn the region's row context is hn :: .. :: h1 :: cenv,
||| so atom i (0-based, in the rule's order) is row n - 1 - i and the correlation rows follow at n and above.
public export
data Atoms : List Heading -> List Heading -> List Heading -> Type where
  AtomsNil : Atoms renv cenv cenv
  AtomsSnoc : Atoms renv cenv mid -> Atom renv cenv h -> Atoms renv cenv (h :: mid)

export
atomsCount : Atoms renv cenv out -> Nat
atomsCount AtomsNil = Z
atomsCount (AtomsSnoc rest _) = S (atomsCount rest)

export
atomMask : Atom renv cenv h -> ThinMask
atomMask (AtomCall _ _ args) = namedMask args
atomMask _ = maskEmpty

export
atomsMask : Atoms renv cenv out -> ThinMask
atomsMask AtomsNil = maskEmpty
atomsMask (AtomsSnoc rest a) = maskUnion (atomsMask rest) (atomMask a)

||| Whether a region's head is a set (Datalog's projection: duplicates removed) or a bag (one output row per binding
||| of the atoms: the input an aggregation counts and sums over).
public export
data SetOrBag : Type where
  SetHead : SetOrBag
  BagHead : SetOrBag

export
Eq SetOrBag where
  SetHead == SetHead = True
  BagHead == BagHead = True
  _ == _ = False

------------------------------------------------------------------------------------------------------------------------
-- Aggregation, order, limit
------------------------------------------------------------------------------------------------------------------------

public export
data AggFn : Type where
  AggCount : AggFn
  AggSum : AggFn
  AggMean : AggFn
  AggMin : AggFn
  AggMax : AggFn

export
Eq AggFn where
  AggCount == AggCount = True
  AggSum == AggSum = True
  AggMean == AggMean = True
  AggMin == AggMin = True
  AggMax == AggMax = True
  _ == _ = False

||| The output of an aggregation (γ), one column per attribute of its heading: a grouping term, or an aggregate of a
||| term over the group's rows. An aggregate's result type is its attribute's; the builder checks it against
||| PostgreSQL's (count is int8, sum of int4 is int8, ...).
public export
data Grouping : List Heading -> List Attribute -> Type where
  GroupNil : Grouping ctx []
  GroupKey : Expr ctx (attributeTy f) -> Grouping ctx fs -> Grouping ctx (f :: fs)
  GroupAgg : AggFn -> AnyExpr ctx -> Grouping ctx fs -> Grouping ctx (f :: fs)

export
groupingMask : Grouping ctx fs -> ThinMask
groupingMask GroupNil = maskEmpty
groupingMask (GroupKey e rest) = maskUnion (exprMask e) (groupingMask rest)
groupingMask (GroupAgg _ (MkAnyExpr _ e) rest) = maskUnion (exprMask e) (groupingMask rest)

public export
data Direction : Type where
  Asc : Direction
  Desc : Direction

||| One key of an order: a term over the ordered row, and its direction.
public export
record OrderKey (ctx : List Heading) where
  constructor MkOrderKey
  orderTerm : AnyExpr ctx
  direction : Direction

||| An order's own keys: at least one, the author's (a nearest-first order's first key is its distance). An
||| `OrderLimit` sorts by more than these: by `orderKeysOf`, these keys and then every attribute of the ordered row.
public export
record OrderBy (ctx : List Heading) where
  constructor MkOrderBy
  firstKey : OrderKey ctx
  laterKeys : List (OrderKey ctx)

-- Each term of a projection as an ascending key.
projKeys : (fs : List Attribute) -> Proj ctx fs -> List (OrderKey ctx)
projKeys [] ProjNil = []
projKeys (f :: fs) (ProjCons e rest) = MkOrderKey (MkAnyExpr (attributeTy f) e) Asc :: projKeys fs rest

-- The attribute positions of the ordered row (row 0) a key list already orders by as plain columns.
plainRowCols : List (OrderKey (h :: cenv)) -> List Nat
plainRowCols [] = []
plainRowCols (MkOrderKey (MkAnyExpr _ (ECol r c)) _ :: ks) = if rowPos r == 0 then colPos c :: plainRowCols ks else plainRowCols ks
plainRowCols (_ :: ks) = plainRowCols ks

||| The keys an `OrderLimit` of heading `h` sorts by: its own, then each attribute of the ordered row its own keys do
||| not already order by as a plain column, ascending, in heading order. The order is total over the rows by
||| construction, not by a builder's care: two rows it ties are equal on every attribute, so a take of it is a
||| function of the bag it reads, and rows another reader cannot see never decide which of the visible rows it keeps
||| (RW-6-6; RED-TEAM's access-ties probe on PostgreSQL 19, where a hidden row's update changed `take 1` of an order
||| by score). Assumptions: every attribute's type has a B-tree order in PostgreSQL 19 (ORDER BY sorts by it whether or
||| not the schema's `<` is defined at the type); and two values equal under it are one observation, which holds
||| exactly where `=` is the value's identity (Registry's coarseEq names the types where it is not: numeric's scale,
||| float's signed zero, a vector's, a range's, a refinement's or a sum's base), so for an attribute of such a type,
||| rows equal under `=` but spelled apart stay tied (open: ordering by the spelling too needs a non-column sort key
||| the planner does not yet print).
export
orderKeysOf : (h : Heading) -> OrderBy (h :: cenv) -> List (OrderKey (h :: cenv))
orderKeysOf h (MkOrderBy k ks) =
  let own = k :: ks
      done = plainRowCols own in
  own ++ filter (\key => not (any (\p => elem p done) (plainRowCols [key]))) (projKeys (attributes h) (identityProj h))

export
orderMask : OrderBy ctx -> ThinMask
orderMask (MkOrderBy k ks) = maskUnions (map keyMask (k :: ks))
  where
    keyMask : OrderKey ctx -> ThinMask
    keyMask (MkOrderKey (MkAnyExpr _ e) _) = exprMask e

||| How many rows an order keeps.
public export
data Limit : List Heading -> Type where
  Unlimited : Limit cenv
  ||| At most this many rows (an int8 literal or parameter, or an outer row's term).
  LimitTo : Expr cenv TyInt8 -> Limit cenv

export
limitMask : Limit cenv -> ThinMask
limitMask Unlimited = maskEmpty
limitMask (LimitTo e) = exprMask e

||| An exact order, or an approximate nearest-first order (a vector distance answered by an approximate index, whose
||| answer may differ from the exact one).
public export
data OrderMode : Type where
  ExactOrder : OrderMode
  NearestFirst : OrderMode

------------------------------------------------------------------------------------------------------------------------
-- Dependent joins
------------------------------------------------------------------------------------------------------------------------

||| The four dependent joins: the right side is evaluated once per left row, which it may read as row 0.
public export
data DKind : Type where
  ||| ⋈ over the pairs (LATERAL).
  DInner : DKind
  ||| ⋉: the left rows for which the right side is non-empty (EXISTS).
  DSemi : DKind
  ||| ▷: the left rows for which the right side is empty (NOT EXISTS; stratified negation).
  DAnti : DKind
  ||| The right side holds exactly one row per left row (a lookup by key, a one-row aggregate); the builder proves it.
  DOne : DKind

export
Eq DKind where
  DInner == DInner = True
  DSemi == DSemi = True
  DAnti == DAnti = True
  DOne == DOne = True
  _ == _ = False

||| A dependent join's output: the left heading for ⋉ and ▷, a projection over the pair for ⋈ and the one-row join.
public export
data DOut : DKind -> List Heading -> Heading -> Heading -> Heading -> Type where
  SemiOut : DOut DSemi cenv l r l
  AntiOut : DOut DAnti cenv l r l
  InnerOut : (hd : Heading) -> Proj (r :: l :: cenv) (attributes hd) -> DOut DInner cenv l r hd
  OneOut : (hd : Heading) -> Proj (r :: l :: cenv) (attributes hd) -> DOut DOne cenv l r hd

export
doutMask : DOut k cenv l r h -> ThinMask
doutMask (InnerOut _ p) = maskDrop 2 (projMask p)
doutMask (OneOut _ p) = maskDrop 2 (projMask p)
doutMask _ = maskEmpty

------------------------------------------------------------------------------------------------------------------------
-- Relations
------------------------------------------------------------------------------------------------------------------------

||| A relational term. Build nodes with the smart constructors (`mkJoin`, ...): they compute the stored mask, and
||| `masksCorrect` checks every node's stored mask against its recomputation (the property the tests hold).
public export
data Rel : List Heading -> List Heading -> Heading -> Type where
  ||| One match region: π_head σ_selection (atom_1 ⋈ .. ⋈ atom_n), its head a set or a bag.
  Join : (hd : Heading) -> Atoms renv cenv out -> (selection : List (Expr out TyBool)) -> Proj out (attributes hd)
      -> SetOrBag -> (mask : ThinMask) -> Rel renv cenv hd
  ||| γ: one row per distinct grouping, its aggregates over the input rows of that grouping. With no grouping term it
  ||| is one row (the builder admits only aggregates defined on no row there: count).
  GroupBy : (hd : Heading) -> Rel renv cenv l -> Grouping (l :: cenv) (attributes hd) -> (mask : ThinMask)
         -> Rel renv cenv hd
  ||| The input in an order, then at most a limit of its rows. The order is its keys completed by the whole row
  ||| (`orderKeysOf`), so it is total over the input's rows and its limit keeps a function of them.
  OrderLimit : OrderMode -> Rel renv cenv h -> OrderBy (h :: cenv) -> Limit cenv -> (mask : ThinMask) -> Rel renv cenv h
  ||| ∪ of at least two arms (a set union: the arms of a rule).
  FacetUnion : Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) -> (mask : ThinMask) -> Rel renv cenv h
  ||| μ: the least fixpoint of base ∪ recursive arm, the arm reading the rows so far as relation 0.
  Fix : Rel renv cenv h -> Rel (h :: renv) cenv h -> (mask : ThinMask) -> Rel renv cenv h
  ||| A relation bound once and read by the body as relation 0.
  Let : Rel renv cenv l -> Rel (l :: renv) cenv h -> (mask : ThinMask) -> Rel renv cenv h
  ||| A dependent join: the right side under the left row.
  DJoin : (k : DKind) -> Rel renv cenv l -> Rel renv (l :: cenv) r -> DOut k cenv l r h -> (mask : ThinMask)
       -> Rel renv cenv h

||| The correlation rows a term reads (stored, O(1)).
export
relMask : Rel renv cenv h -> ThinMask
relMask (Join _ _ _ _ _ m) = m
relMask (GroupBy _ _ _ m) = m
relMask (OrderLimit _ _ _ _ m) = m
relMask (FacetUnion _ _ _ m) = m
relMask (Fix _ _ m) = m
relMask (Let _ _ m) = m
relMask (DJoin _ _ _ _ m) = m

||| Whether a term reads the correlation row at a position (for a dependent join's right side, 0 is the left row).
export
readsOuter : Rel renv cenv h -> Nat -> Bool
readsOuter r n = maskHas (relMask r) n

regionMask : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> ThinMask
regionMask atoms sel hd =
  maskUnion (atomsMask atoms) (maskDrop (atomsCount atoms) (maskUnion (listMask sel) (projMask hd)))

export
mkJoin : (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) -> SetOrBag
      -> Rel renv cenv hd
mkJoin hd atoms sel p sb = Join hd atoms sel p sb (regionMask atoms sel p)

export
mkGroupBy : (hd : Heading) -> Rel renv cenv l -> Grouping (l :: cenv) (attributes hd) -> Rel renv cenv hd
mkGroupBy hd input g = GroupBy hd input g (maskUnion (relMask input) (maskDrop 1 (groupingMask g)))

export
mkOrderLimit : OrderMode -> Rel renv cenv h -> OrderBy (h :: cenv) -> Limit cenv -> Rel renv cenv h
mkOrderLimit md input o lim =
  OrderLimit md input o lim (maskUnion (relMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim)))

export
mkFacetUnion : Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) -> Rel renv cenv h
mkFacetUnion a b rest = FacetUnion a b rest (maskUnions (relMask a :: relMask b :: map relMask rest))

export
mkFix : Rel renv cenv h -> Rel (h :: renv) cenv h -> Rel renv cenv h
mkFix base recursive = Fix base recursive (maskUnion (relMask base) (relMask recursive))

export
mkLet : Rel renv cenv l -> Rel (l :: renv) cenv h -> Rel renv cenv h
mkLet bound body = Let bound body (maskUnion (relMask bound) (relMask body))

export
mkDJoin : (k : DKind) -> Rel renv cenv l -> Rel renv (l :: cenv) r -> DOut k cenv l r h -> Rel renv cenv h
mkDJoin k left right out =
  DJoin k left right out (maskUnion (relMask left) (maskUnion (maskDrop 1 (relMask right)) (doutMask out)))

------------------------------------------------------------------------------------------------------------------------
-- The mask property
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A term's mask recomputed from its leaves, ignoring every stored mask.
  export
  recomputeMask : Rel renv cenv h -> ThinMask
  recomputeMask (Join _ atoms sel p _ _) = regionMask atoms sel p
  recomputeMask (GroupBy _ input g _) = maskUnion (recomputeMask input) (maskDrop 1 (groupingMask g))
  recomputeMask (OrderLimit _ input o lim _) =
    maskUnion (recomputeMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim))
  recomputeMask (FacetUnion a b rest _) = maskUnion (recomputeMask a) (maskUnion (recomputeMask b) (armsRecompute rest))
  recomputeMask (Fix base recursive _) = maskUnion (recomputeMask base) (recomputeMask recursive)
  recomputeMask (Let bound body _) = maskUnion (recomputeMask bound) (recomputeMask body)
  recomputeMask (DJoin _ left right out _) =
    maskUnion (recomputeMask left) (maskUnion (maskDrop 1 (recomputeMask right)) (doutMask out))

  armsRecompute : List (Rel renv cenv h) -> ThinMask
  armsRecompute [] = maskEmpty
  armsRecompute (a :: as) = maskUnion (recomputeMask a) (armsRecompute as)

-- A node's mask from its children's stored masks and its own terms: one node's work.
localMask : Rel renv cenv h -> ThinMask
localMask (Join _ atoms sel p _ _) = regionMask atoms sel p
localMask (GroupBy _ input g _) = maskUnion (relMask input) (maskDrop 1 (groupingMask g))
localMask (OrderLimit _ input o lim _) = maskUnion (relMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim))
localMask (FacetUnion a b rest _) = maskUnions (relMask a :: relMask b :: map relMask rest)
localMask (Fix base arm _) = maskUnion (relMask base) (relMask arm)
localMask (Let bound body _) = maskUnion (relMask bound) (relMask body)
localMask (DJoin _ left right out _) = maskUnion (relMask left) (maskUnion (maskDrop 1 (relMask right)) (doutMask out))

mutual
  ||| Every node's stored mask equals its recomputation: the free-correlation property. Each node is checked against
  ||| its children's stored masks, which are checked in turn, so by induction every stored mask is its full
  ||| recomputation (`recomputeMask`), in one pass over the term.
  export
  masksCorrect : Rel renv cenv h -> Bool
  masksCorrect r = if relMask r == localMask r then childrenCorrect r else False

  childrenCorrect : Rel renv cenv h -> Bool
  childrenCorrect (Join _ _ _ _ _ _) = True
  childrenCorrect (GroupBy _ input _ _) = masksCorrect input
  childrenCorrect (OrderLimit _ input _ _ _) = masksCorrect input
  childrenCorrect (FacetUnion a b rest _) = if masksCorrect a then (if masksCorrect b then armsCorrect rest else False) else False
  childrenCorrect (Fix base recursive _) = if masksCorrect base then masksCorrect recursive else False
  childrenCorrect (Let bound body _) = if masksCorrect bound then masksCorrect body else False
  childrenCorrect (DJoin _ left right _ _) = if masksCorrect left then masksCorrect right else False

  armsCorrect : List (Rel renv cenv h) -> Bool
  armsCorrect [] = True
  armsCorrect (a :: as) = if masksCorrect a then armsCorrect as else False

------------------------------------------------------------------------------------------------------------------------
-- Let uses
------------------------------------------------------------------------------------------------------------------------

||| How often a term reads a let-bound relation.
public export
data Uses : Type where
  Unused : Uses
  Once : Uses
  Many : Uses

addUses : Uses -> Uses -> Uses
addUses Unused u = u
addUses u Unused = u
addUses _ _ = Many

atomUses : Nat -> Atom renv cenv h -> Uses
atomUses n (AtomLet _ ix) = if letPos ix == n then Once else Unused
atomUses _ _ = Unused

atomsUses : Nat -> Atoms renv cenv out -> Uses
atomsUses _ AtomsNil = Unused
atomsUses n (AtomsSnoc rest a) = addUses (atomsUses n rest) (atomUses n a)

mutual
  ||| How often a term reads the relation at a position of its relation environment (a read inside a fixpoint's recursive arm
  ||| counts as many: the arm runs once per iteration).
  export
  usesOf : Nat -> Rel renv cenv h -> Uses
  usesOf n (Join _ atoms _ _ _ _) = atomsUses n atoms
  usesOf n (GroupBy _ input _ _) = usesOf n input
  usesOf n (OrderLimit _ input _ _ _) = usesOf n input
  usesOf n (FacetUnion a b rest _) = addUses (usesOf n a) (addUses (usesOf n b) (armsUses n rest))
  usesOf n (Fix base recursive _) = addUses (usesOf n base) (manyIfUsed (usesOf (S n) recursive))
  usesOf n (Let bound body _) = addUses (usesOf n bound) (usesOf (S n) body)
  usesOf n (DJoin _ left right _ _) = addUses (usesOf n left) (manyIfUsed (usesOf n right))

  armsUses : Nat -> List (Rel renv cenv h) -> Uses
  armsUses _ [] = Unused
  armsUses n (a :: as) = addUses (usesOf n a) (armsUses n as)

  manyIfUsed : Uses -> Uses
  manyIfUsed Unused = Unused
  manyIfUsed _ = Many

||| How often a let's body reads its binding.
export
letUses : Rel (l :: renv) cenv h -> Uses
letUses body = usesOf Z body

------------------------------------------------------------------------------------------------------------------------
-- Nested results
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A result's type: a flat heading and, per nested relation, its name, its cardinality and its own result type.
  public export
  data OutTy : Type where
    OutNode : Heading -> List OutChild -> OutTy

  public export
  data OutChild : Type where
    MkOutChild : (childName : String) -> Cardinality -> OutTy -> OutChild

||| The order a result leaves the database in: its result key ascending (the canonical order; the key is the analysis'
||| to find), or the columns its author stated, completed by the result key so ties never decide a position.
public export
data ResultOrder : Type where
  ByResultKey : ResultOrder
  ByColumns : List (Nat, Direction) -> ResultOrder

mutual
  ||| A query in nested-relational normal form: one relation per nesting depth of its result type, each child a
  ||| dependent join of its parent's row (the child's relation reads the parent row as correlation row 0). A `Many`
  ||| child is ordered by its canonical order (tie-broken by its key); a `One` child holds exactly one row per parent
  ||| row, which the builder proves.
  public export
  data NestedPlan : List Heading -> List Heading -> OutTy -> Type where
    MkNestedPlan : (root : Rel renv cenv h) -> ResultOrder -> Children renv (h :: cenv) cs
                -> NestedPlan renv cenv (OutNode h cs)

  public export
  data Children : List Heading -> List Heading -> List OutChild -> Type where
    NoChildren : Children renv ctx []
    Child : (childName : String) -> (card : Cardinality) -> NestedPlan renv ctx t -> Children renv ctx cs
         -> Children renv ctx (MkOutChild childName card t :: cs)

------------------------------------------------------------------------------------------------------------------------
-- Region views (for the congruence closure)
------------------------------------------------------------------------------------------------------------------------

||| What an atom reads, for the closure: a catalogue relation (two occurrences of one relation have one identity), a
||| let-bound relation (identified by its environment position), a rows parameter, a constant relation or a call.
public export
data AtomIdentity : Type where
  OfRelation : QualName -> AtomIdentity
  OfLet : Nat -> AtomIdentity
  OfRows : String -> AtomIdentity
  ||| A constant relation, by the canonical key of its rows (two equal constant relations are one), and how many rows
  ||| it lists.
  OfValues : (rowsKey : String) -> (rows : Nat) -> AtomIdentity
  ||| A call, by its function and the canonical key of its arguments.
  OfCall : (fn : String) -> (argsKey : String) -> AtomIdentity
  ||| An import, by its source (two occurrences of one export at one generation have one identity).
  OfImport : ExportSource -> AtomIdentity

||| One atom of a region view: its identity, its arity and its declared keys (attribute positions; none for an atom
||| that declares none).
public export
record ViewAtom where
  constructor MkViewAtom
  identity : AtomIdentity
  arity : Nat
  declaredKeys : List (NonEmpty Nat)

||| A scalar term of a region as the closure reads it. `ViewSlot atom col`: attribute `col` of the region's atom
||| `atom` (0-based in the rule's order); `ViewOuter row col`: an attribute of correlation row `row` (fixed for one
||| evaluation of the region); `ViewApp` an immutable application by its canonical function key; every other term is
||| opaque, identified by its canonical key (`ViewOpaque`), so equal opaque terms still meet in one class.
public export
data ViewTerm : Type where
  ViewSlot : (atom : Nat) -> (col : Nat) -> ViewTerm
  ViewOuter : (row : Nat) -> (col : Nat) -> ViewTerm
  ||| A literal by its key, and whether that key is its value's class (`litKeyCanonical`).
  ViewConst : (constKey : String) -> (canonical : Bool) -> ViewTerm
  ViewParam : (name : String) -> (tyKey : String) -> ViewTerm
  ViewClaim : (claims : String) -> (field : String) -> ViewTerm
  ViewApp : (fn : String) -> List ViewTerm -> ViewTerm
  ViewOpaque : (key : String) -> ViewTerm

||| A match region as the closure reads it: its atoms, the equalities its selection states (each conjunct, nested conjunctions flattened,
||| that is an equality of two terms of one type), and the terms its head mentions.
public export
record RegionView where
  constructor MkRegionView
  viewAtoms : List ViewAtom
  equalities : List (ViewTerm, ViewTerm)
  mentioned : List ViewTerm

viewAtom : Atom renv cenv h -> ViewAtom
viewAtom (AtomRel (MkRelRef q hd ks)) = MkViewAtom (OfRelation q) (length (attributes hd)) (neToList ks)
viewAtom (AtomLet hd ix) = MkViewAtom (OfLet (letPos ix)) (length (attributes hd)) []
viewAtom (AtomRows p hd) = MkViewAtom (OfRows p) (length (attributes hd)) []
viewAtom (AtomValues hd rows) =
  MkViewAtom (OfValues (fastConcat (map (literalsKey . litRowLiterals) rows)) (length rows)) (length (attributes hd)) []
viewAtom (AtomCall fn hd args) = MkViewAtom (OfCall fn (namedArgsKey args)) (length (attributes hd)) []
viewAtom (AtomImport (MkImportRef src hd)) = MkViewAtom (OfImport src) (length (attributes hd)) []

viewAtoms : Atoms renv cenv out -> List ViewAtom
viewAtoms atoms = reverse (go atoms)
  where
    go : Atoms renv cenv o -> List ViewAtom
    go AtomsNil = []
    go (AtomsSnoc rest a) = viewAtom a :: go rest

-- Rows below n are the region's atoms (row n - 1 - i is atom i); rows at n and above are correlation rows.
viewCol : (n : Nat) -> Nat -> Nat -> ViewTerm
viewCol n row col = if row < n then ViewSlot (minus (minus n row) 1) col else ViewOuter (minus row n) col

mutual
  export
  viewTerm : (n : Nat) -> Expr ctx tp -> ViewTerm
  viewTerm n (ECol r c) = viewCol n (rowPos r) (colPos c)
  viewTerm _ (ELit t v) = ViewConst (litKey t v) (litKeyCanonical t v)
  viewTerm _ (EParam nm t) = ViewParam nm (scalarTyKey t)
  viewTerm _ (EClaim c f _) = ViewClaim c f
  -- Congruence closure relates an application by its arguments only where the function is immutable and congruent
  -- under `=` (Registry.fnCongruence): `a = b` says nothing of `a::text` and `b::text` when a is 1.0 and b 1.00.
  viewTerm n e@(EApply f as) = case (fnVolatility f, fnCongruence f) of
    (Immutable, Congruent) => ViewApp (fnKey f) (viewArgs n as)
    _ => ViewOpaque (exprKey e)
  viewTerm _ e = ViewOpaque (exprKey e)

  viewArgs : (n : Nat) -> Args ctx ts -> List ViewTerm
  viewArgs _ ArgNil = []
  viewArgs n (ArgCons x xs) = viewTerm n x :: viewArgs n xs

-- An equality conjunct: the registry's `=` at one type.
isEquality : ScalarFn -> Bool
isEquality (FnCompare CmpEq _) = True
isEquality _ = False

equalityOf : (n : Nat) -> Expr ctx tp -> Lookup (ViewTerm, ViewTerm)
equalityOf n (EApply f as) = if isEquality f
  then (case viewArgs n as of
          [a, b] => Found (a, b)
          _ => Missing)
  else Missing
equalityOf _ _ = Missing

equalitiesOf : (n : Nat) -> List (Expr ctx TyBool) -> List (ViewTerm, ViewTerm)
equalitiesOf _ [] = []
equalitiesOf n (c :: cs) = case equalityOf n c of
  Found eq => eq :: equalitiesOf n cs
  Missing => equalitiesOf n cs

||| The view terms of a projection's terms, in attribute order.
export
projViewTerms : (n : Nat) -> Proj ctx fs -> List ViewTerm
projViewTerms _ ProjNil = []
projViewTerms n (ProjCons e rest) = viewTerm n e :: projViewTerms n rest

||| The region view of a match region's parts (the closure's input).
export
regionView : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> RegionView
regionView atoms sel p =
  let n = atomsCount atoms in
  MkRegionView (viewAtoms atoms) (equalitiesOf n (concatMap conjuncts sel)) (projViewTerms n p)

------------------------------------------------------------------------------------------------------------------------
-- Moving terms from one correlation context to another
------------------------------------------------------------------------------------------------------------------------

thinAtom : Thin c c' -> Atom renv c h -> Atom renv c' h
thinAtom _ (AtomRel ref) = AtomRel ref
thinAtom _ (AtomLet hd ix) = AtomLet hd ix
thinAtom _ (AtomRows p hd) = AtomRows p hd
thinAtom _ (AtomValues hd rows) = AtomValues hd rows
thinAtom t (AtomCall fn hd args) = AtomCall fn hd (thinNamed t args)
thinAtom _ (AtomImport ref) = AtomImport ref

-- A region's atoms moved to a larger correlation context, with the thinning lifted over the region's own rows.
data ThinnedAtoms : List Heading -> List Heading -> List Heading -> Type where
  MkThinnedAtoms : Atoms renv c' out' -> Thin out out' -> ThinnedAtoms renv c' out

thinAtoms : Thin c c' -> Atoms renv c out -> ThinnedAtoms renv c' out
thinAtoms t AtomsNil = MkThinnedAtoms AtomsNil t
thinAtoms t (AtomsSnoc rest a) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsSnoc rest' (thinAtom t a)) (Keep tl)

thinGrouping : Thin xs ys -> Grouping xs fs -> Grouping ys fs
thinGrouping _ GroupNil = GroupNil
thinGrouping t (GroupKey e rest) = GroupKey (thinExpr t e) (thinGrouping t rest)
thinGrouping t (GroupAgg fn (MkAnyExpr tp e) rest) = GroupAgg fn (MkAnyExpr tp (thinExpr t e)) (thinGrouping t rest)

thinOrder : Thin xs ys -> OrderBy xs -> OrderBy ys
thinOrder t (MkOrderBy k ks) = MkOrderBy (thinKey k) (map thinKey ks)
  where
    thinKey : OrderKey xs -> OrderKey ys
    thinKey (MkOrderKey (MkAnyExpr tp e) d) = MkOrderKey (MkAnyExpr tp (thinExpr t e)) d

thinLimit : Thin xs ys -> Limit xs -> Limit ys
thinLimit _ Unlimited = Unlimited
thinLimit t (LimitTo e) = LimitTo (thinExpr t e)

thinDOut : Thin c c' -> DOut k c l r h -> DOut k c' l r h
thinDOut _ SemiOut = SemiOut
thinDOut _ AntiOut = AntiOut
thinDOut t (InnerOut hd p) = InnerOut hd (thinProj (Keep (Keep t)) p)
thinDOut t (OneOut hd p) = OneOut hd (thinProj (Keep (Keep t)) p)

mutual
  ||| A term moved to a larger correlation context (masks recomputed).
  export
  thinRel : Thin c c' -> Rel renv c h -> Rel renv c' h
  thinRel t (Join hd atoms sel p sb _) = case thinAtoms t atoms of
    MkThinnedAtoms atoms' tl => mkJoin hd atoms' (thinList tl sel) (thinProj tl p) sb
  thinRel t (GroupBy hd input g _) = mkGroupBy hd (thinRel t input) (thinGrouping (Keep t) g)
  thinRel t (OrderLimit md input o lim _) = mkOrderLimit md (thinRel t input) (thinOrder (Keep t) o) (thinLimit t lim)
  thinRel t (FacetUnion a b rest _) = mkFacetUnion (thinRel t a) (thinRel t b) (thinRels t rest)
  thinRel t (Fix base arm _) = mkFix (thinRel t base) (thinRel t arm)
  thinRel t (Let bound body _) = mkLet (thinRel t bound) (thinRel t body)
  thinRel t (DJoin k left right out _) = mkDJoin k (thinRel t left) (thinRel (Keep t) right) (thinDOut t out)

  thinRels : Thin c c' -> List (Rel renv c h) -> List (Rel renv c' h)
  thinRels _ [] = []
  thinRels t (r :: rs) = thinRel t r :: thinRels t rs

public export
data StrongRelR : List Heading -> List Heading -> Heading -> Type where
  StrongRel : Rel renv c h -> StrongRelR renv c h
  ||| The term reads a correlation row the smaller context lacks.
  RelReadsDropped : StrongRelR renv c h

data StrongAtomR : List Heading -> List Heading -> Heading -> Type where
  StrongAtom : Atom renv c h -> StrongAtomR renv c h
  AtomReadsDropped : StrongAtomR renv c h

strengthenAtom : Thin c c' -> Atom renv c' h -> StrongAtomR renv c h
strengthenAtom _ (AtomRel ref) = StrongAtom (AtomRel ref)
strengthenAtom _ (AtomLet hd ix) = StrongAtom (AtomLet hd ix)
strengthenAtom _ (AtomRows p hd) = StrongAtom (AtomRows p hd)
strengthenAtom _ (AtomValues hd rows) = StrongAtom (AtomValues hd rows)
strengthenAtom t (AtomCall fn hd args) = case strengthenNamed t args of
  StrongNamed args' => StrongAtom (AtomCall fn hd args')
  NamedReadDropped => AtomReadsDropped
strengthenAtom _ (AtomImport ref) = StrongAtom (AtomImport ref)

-- A region's atoms moved to a smaller correlation context: the thinning lifted over the region's own rows.
data StrongAtomsR : List Heading -> List Heading -> List Heading -> Type where
  StrongAtoms : Atoms renv c out -> Thin out out' -> StrongAtomsR renv c out'
  AtomsReadDropped : StrongAtomsR renv c out'

strengthenAtoms : Thin c c' -> Atoms renv c' out' -> StrongAtomsR renv c out'
strengthenAtoms t AtomsNil = StrongAtoms AtomsNil t
strengthenAtoms t (AtomsSnoc rest a) = case (strengthenAtoms t rest, strengthenAtom t a) of
  (StrongAtoms rest' tl, StrongAtom a') => StrongAtoms (AtomsSnoc rest' a') (Keep tl)
  _ => AtomsReadDropped

data StrongGroupingR : List Heading -> List Attribute -> Type where
  StrongGrouping : Grouping xs fs -> StrongGroupingR xs fs
  GroupingReadsDropped : StrongGroupingR xs fs

strengthenGrouping : Thin xs ys -> Grouping ys fs -> StrongGroupingR xs fs
strengthenGrouping _ GroupNil = StrongGrouping GroupNil
strengthenGrouping t (GroupKey e rest) = case (strengthenExpr t e, strengthenGrouping t rest) of
  (Strong e', StrongGrouping rest') => StrongGrouping (GroupKey e' rest')
  _ => GroupingReadsDropped
strengthenGrouping t (GroupAgg fn (MkAnyExpr tp e) rest) = case (strengthenExpr t e, strengthenGrouping t rest) of
  (Strong e', StrongGrouping rest') => StrongGrouping (GroupAgg fn (MkAnyExpr tp e') rest')
  _ => GroupingReadsDropped

data StrongOrderR : List Heading -> Type where
  StrongOrder : OrderBy xs -> StrongOrderR xs
  OrderReadsDropped : StrongOrderR xs

strengthenOrder : Thin xs ys -> OrderBy ys -> StrongOrderR xs
strengthenOrder t (MkOrderBy k ks) = case (key k, keys ks) of
    (Found k', Found ks') => StrongOrder (MkOrderBy k' ks')
    _ => OrderReadsDropped
  where
    key : OrderKey ys -> Lookup (OrderKey xs)
    key (MkOrderKey (MkAnyExpr tp e) d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey (MkAnyExpr tp e') d)
      ReadsDropped => Missing
    keys : List (OrderKey ys) -> Lookup (List (OrderKey xs))
    keys [] = Found []
    keys (x :: rest) = case (key x, keys rest) of
      (Found x', Found rest') => Found (x' :: rest')
      _ => Missing

data StrongLimitR : List Heading -> Type where
  StrongLimit : Limit xs -> StrongLimitR xs
  LimitReadsDropped : StrongLimitR xs

strengthenLimit : Thin xs ys -> Limit ys -> StrongLimitR xs
strengthenLimit _ Unlimited = StrongLimit Unlimited
strengthenLimit t (LimitTo e) = case strengthenExpr t e of
  Strong e' => StrongLimit (LimitTo e')
  ReadsDropped => LimitReadsDropped

data StrongDOutR : DKind -> List Heading -> Heading -> Heading -> Heading -> Type where
  StrongDOut : DOut k c l r h -> StrongDOutR k c l r h
  DOutReadsDropped : StrongDOutR k c l r h

strengthenDOut : Thin c c' -> DOut k c' l r h -> StrongDOutR k c l r h
strengthenDOut _ SemiOut = StrongDOut SemiOut
strengthenDOut _ AntiOut = StrongDOut AntiOut
strengthenDOut t (InnerOut hd p) = case strengthenProj (Keep (Keep t)) p of
  StrongProj p' => StrongDOut (InnerOut hd p')
  ProjReadsDropped => DOutReadsDropped
strengthenDOut t (OneOut hd p) = case strengthenProj (Keep (Keep t)) p of
  StrongProj p' => StrongDOut (OneOut hd p')
  ProjReadsDropped => DOutReadsDropped

mutual
  ||| A term moved to a smaller correlation context, when it reads only rows the thinning keeps (decorrelating a
  ||| dependent join whose right side reads nothing of the left row is `strengthenRel (Drop ThinId) right`).
  export
  strengthenRel : Thin c c' -> Rel renv c' h -> StrongRelR renv c h
  strengthenRel t (Join hd atoms sel p sb _) = case strengthenAtoms t atoms of
    AtomsReadDropped => RelReadsDropped
    StrongAtoms atoms' tl => case (strengthenList tl sel, strengthenProj tl p) of
      (StrongList sel', StrongProj p') => StrongRel (mkJoin hd atoms' sel' p' sb)
      _ => RelReadsDropped
  strengthenRel t (GroupBy hd input g _) = case (strengthenRel t input, strengthenGrouping (Keep t) g) of
    (StrongRel input', StrongGrouping g') => StrongRel (mkGroupBy hd input' g')
    _ => RelReadsDropped
  strengthenRel t (OrderLimit md input o lim _) =
    case (strengthenRel t input, strengthenOrder (Keep t) o, strengthenLimit t lim) of
      (StrongRel input', StrongOrder o', StrongLimit lim') => StrongRel (mkOrderLimit md input' o' lim')
      _ => RelReadsDropped
  strengthenRel t (FacetUnion a b rest _) = case (strengthenRel t a, strengthenRel t b, strengthenRels t rest) of
    (StrongRel a', StrongRel b', Found rest') => StrongRel (mkFacetUnion a' b' rest')
    _ => RelReadsDropped
  strengthenRel t (Fix base arm _) = case (strengthenRel t base, strengthenRel t arm) of
    (StrongRel base', StrongRel arm') => StrongRel (mkFix base' arm')
    _ => RelReadsDropped
  strengthenRel t (Let bound body _) = case (strengthenRel t bound, strengthenRel t body) of
    (StrongRel bound', StrongRel body') => StrongRel (mkLet bound' body')
    _ => RelReadsDropped
  strengthenRel t (DJoin k left right out _) =
    case (strengthenRel t left, strengthenRel (Keep t) right, strengthenDOut t out) of
      (StrongRel left', StrongRel right', StrongDOut out') => StrongRel (mkDJoin k left' right' out')
      _ => RelReadsDropped

  strengthenRels : Thin c c' -> List (Rel renv c' h) -> Lookup (List (Rel renv c h))
  strengthenRels _ [] = Found []
  strengthenRels t (r :: rs) = case (strengthenRel t r, strengthenRels t rs) of
    (StrongRel r', Found rs') => Found (r' :: rs')
    _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- Moving terms between relation environments
------------------------------------------------------------------------------------------------------------------------

-- A let index is a position in the relation environment proved by `headingAt`, the same proof a row index carries,
-- so the row thinnings rename it.
export
letThin : Thin r r' -> LetIx r h -> LetIx r' h
letThin t (MkLetIx p prf) = case thinRow t (MkRowIx p prf) of
  MkRowIx p' prf' => MkLetIx p' prf'

letUnthin : Thin r r' -> LetIx r' h -> Lookup (LetIx r h)
letUnthin t (MkLetIx p prf) = case unthinRow t (MkRowIx p prf) of
  Pre (MkRowIx p' prf') => Found (MkLetIx p' prf')
  NotInImage => Missing

letsAtom : Thin r r' -> Atom r c h -> Atom r' c h
letsAtom t (AtomLet hd ix) = AtomLet hd (letThin t ix)
letsAtom _ (AtomRel ref) = AtomRel ref
letsAtom _ (AtomRows p hd) = AtomRows p hd
letsAtom _ (AtomValues hd rows) = AtomValues hd rows
letsAtom _ (AtomCall fn hd args) = AtomCall fn hd args
letsAtom _ (AtomImport ref) = AtomImport ref

letsAtoms : Thin r r' -> Atoms r c out -> Atoms r' c out
letsAtoms _ AtomsNil = AtomsNil
letsAtoms t (AtomsSnoc rest a) = AtomsSnoc (letsAtoms t rest) (letsAtom t a)

mutual
  ||| A term moved to a larger relation environment (weakening is `thinLets (Drop ThinId)`). Masks are unchanged:
  ||| they are over the correlation context.
  export
  thinLets : Thin r r' -> Rel r c h -> Rel r' c h
  thinLets t (Join hd atoms sel p sb m) = Join hd (letsAtoms t atoms) sel p sb m
  thinLets t (GroupBy hd input g m) = GroupBy hd (thinLets t input) g m
  thinLets t (OrderLimit md input o lim m) = OrderLimit md (thinLets t input) o lim m
  thinLets t (FacetUnion a b rest m) = FacetUnion (thinLets t a) (thinLets t b) (thinLetsAll t rest) m
  thinLets t (Fix base arm m) = Fix (thinLets t base) (thinLets (Keep t) arm) m
  thinLets t (Let bound body m) = Let (thinLets t bound) (thinLets (Keep t) body) m
  thinLets t (DJoin k left right out m) = DJoin k (thinLets t left) (thinLets t right) out m

  thinLetsAll : Thin r r' -> List (Rel r c h) -> List (Rel r' c h)
  thinLetsAll _ [] = []
  thinLetsAll t (x :: xs) = thinLets t x :: thinLetsAll t xs

export
weakenLets : Rel renv cenv h -> Rel (l :: renv) cenv h
weakenLets = thinLets (Drop ThinId)

export
unletsAtom : Thin r r' -> Atom r' c h -> Lookup (Atom r c h)
unletsAtom t (AtomLet hd ix) = case letUnthin t ix of
  Found ix' => Found (AtomLet hd ix')
  Missing => Missing
unletsAtom _ (AtomRel ref) = Found (AtomRel ref)
unletsAtom _ (AtomRows p hd) = Found (AtomRows p hd)
unletsAtom _ (AtomValues hd rows) = Found (AtomValues hd rows)
unletsAtom _ (AtomCall fn hd args) = Found (AtomCall fn hd args)
unletsAtom _ (AtomImport ref) = Found (AtomImport ref)

export
unletsAtoms : Thin r r' -> Atoms r' c out -> Lookup (Atoms r c out)
unletsAtoms _ AtomsNil = Found AtomsNil
unletsAtoms t (AtomsSnoc rest a) = case (unletsAtoms t rest, unletsAtom t a) of
  (Found rest', Found a') => Found (AtomsSnoc rest' a')
  _ => Missing

mutual
  unlets : Thin r r' -> Rel r' c h -> Lookup (Rel r c h)
  unlets t (Join hd atoms sel p sb m) = case unletsAtoms t atoms of
    Found atoms' => Found (Join hd atoms' sel p sb m)
    Missing => Missing
  unlets t (GroupBy hd input g m) = case unlets t input of
    Found input' => Found (GroupBy hd input' g m)
    Missing => Missing
  unlets t (OrderLimit md input o lim m) = case unlets t input of
    Found input' => Found (OrderLimit md input' o lim m)
    Missing => Missing
  unlets t (FacetUnion a b rest m) = case (unlets t a, unlets t b, unletsAll t rest) of
    (Found a', Found b', Found rest') => Found (FacetUnion a' b' rest' m)
    _ => Missing
  unlets t (Fix base arm m) = case (unlets t base, unlets (Keep t) arm) of
    (Found base', Found arm') => Found (Fix base' arm' m)
    _ => Missing
  unlets t (Let bound body m) = case (unlets t bound, unlets (Keep t) body) of
    (Found bound', Found body') => Found (Let bound' body' m)
    _ => Missing
  unlets t (DJoin k left right out m) = case (unlets t left, unlets t right) of
    (Found left', Found right') => Found (DJoin k left' right' out m)
    _ => Missing

  unletsAll : Thin r r' -> List (Rel r' c h) -> Lookup (List (Rel r c h))
  unletsAll _ [] = Found []
  unletsAll t (x :: xs) = case (unlets t x, unletsAll t xs) of
    (Found x', Found xs') => Found (x' :: xs')
    _ => Missing

public export
data DropLetR : List Heading -> List Heading -> Heading -> Type where
  Dropped : Rel renv cenv h -> DropLetR renv cenv h
  ReadsLet : DropLetR renv cenv h

||| A let's body without its binding, when the body never reads it (a dead let).
export
dropLet : Rel (l :: renv) cenv h -> DropLetR renv cenv h
dropLet body = case unlets (Drop ThinId) body of
  Found r => Dropped r
  Missing => ReadsLet

||| An atom that reads neither environment: it can stand at any depth of either.
public export
data ClosedAtom : Heading -> Type where
  ClosedRel : RelRef h -> ClosedAtom h
  ClosedRows : (param : String) -> (hd : Heading) -> ClosedAtom hd
  ClosedValues : (hd : Heading) -> List (LitRow (attributes hd)) -> ClosedAtom hd

closedAtom : ClosedAtom h -> Atom renv cenv h
closedAtom (ClosedRel ref) = AtomRel ref
closedAtom (ClosedRows p hd) = AtomRows p hd
closedAtom (ClosedValues hd rows) = AtomValues hd rows

-- A relation-environment substitution: position 0 (under some binders) replaced by a closed atom, the rest kept.
data LetSub : List Heading -> List Heading -> Type where
  LetSubHere : ClosedAtom l -> LetSub (l :: r) r
  LetSubUnder : LetSub r r' -> LetSub (x :: r) (x :: r')

data LetTarget : List Heading -> List Heading -> Heading -> Type where
  StillLet : LetIx r' h -> LetTarget r' c h
  ByAtom : Atom r' c h -> LetTarget r' c h

letSubIx : LetSub r r' -> LetIx r h -> LetTarget r' c h
letSubIx (LetSubHere a) (MkLetIx Z Refl) = ByAtom (closedAtom a)
letSubIx (LetSubHere _) (MkLetIx (S n) prf) = StillLet (MkLetIx n prf)
letSubIx (LetSubUnder _) (MkLetIx Z prf) = StillLet (MkLetIx Z prf)
letSubIx (LetSubUnder s) (MkLetIx (S n) prf) = case letSubIx s (MkLetIx n prf) of
  StillLet (MkLetIx m p) => StillLet (MkLetIx (S m) p)
  ByAtom a => ByAtom (letsAtom (Drop ThinId) a)

letSubAtom : LetSub r r' -> Atom r c h -> Atom r' c h
letSubAtom s (AtomLet hd ix) = case letSubIx s ix of
  StillLet ix' => AtomLet hd ix'
  ByAtom a => a
letSubAtom _ (AtomRel ref) = AtomRel ref
letSubAtom _ (AtomRows p hd) = AtomRows p hd
letSubAtom _ (AtomValues hd rows) = AtomValues hd rows
letSubAtom _ (AtomCall fn hd args) = AtomCall fn hd args
letSubAtom _ (AtomImport ref) = AtomImport ref

letSubAtoms : LetSub r r' -> Atoms r c out -> Atoms r' c out
letSubAtoms _ AtomsNil = AtomsNil
letSubAtoms s (AtomsSnoc rest a) = AtomsSnoc (letSubAtoms s rest) (letSubAtom s a)

mutual
  letSubRel : LetSub r r' -> Rel r c h -> Rel r' c h
  letSubRel s (Join hd atoms sel p sb m) = Join hd (letSubAtoms s atoms) sel p sb m
  letSubRel s (GroupBy hd input g m) = GroupBy hd (letSubRel s input) g m
  letSubRel s (OrderLimit md input o lim m) = OrderLimit md (letSubRel s input) o lim m
  letSubRel s (FacetUnion a b rest m) = FacetUnion (letSubRel s a) (letSubRel s b) (letSubAll s rest) m
  letSubRel s (Fix base arm m) = Fix (letSubRel s base) (letSubRel (LetSubUnder s) arm) m
  letSubRel s (Let bound body m) = Let (letSubRel s bound) (letSubRel (LetSubUnder s) body) m
  letSubRel s (DJoin k left right out m) = DJoin k (letSubRel s left) (letSubRel s right) out m

  letSubAll : LetSub r r' -> List (Rel r c h) -> List (Rel r' c h)
  letSubAll _ [] = []
  letSubAll s (x :: xs) = letSubRel s x :: letSubAll s xs

||| A let's body with every read of its binding replaced by a closed atom (a binding that is a constant relation, a
||| rows parameter or a catalogue relation). Masks are unchanged: a closed atom reads no correlation row.
export
replaceLetAtom : Rel (l :: renv) cenv h -> ClosedAtom l -> Rel renv cenv h
replaceLetAtom body a = letSubRel (LetSubHere a) body

------------------------------------------------------------------------------------------------------------------------
-- Relations read
------------------------------------------------------------------------------------------------------------------------

||| What a term reads: a relation of this installation's catalogue (base or derived), or an export of another
||| installation. One list holds both, so no consumer can read a term's relations and miss its imports.
public export
data ReadTarget : Type where
  LocalRel : QualName -> ReadTarget
  ImportedExport : ExportSource -> ReadTarget

atomRead : Atom renv cenv h -> List ReadTarget -> List ReadTarget
atomRead (AtomRel ref) acc = LocalRel (relRefName ref) :: acc
atomRead (AtomImport ref) acc = ImportedExport (importSource ref) :: acc
atomRead (AtomLet _ _) acc = acc
atomRead (AtomRows _ _) acc = acc
atomRead (AtomValues _ _) acc = acc
atomRead (AtomCall _ _ _) acc = acc

-- Each function puts its reads before an accumulator, in reading order (linear in the term's size).
atomsRead : Atoms renv cenv out -> List ReadTarget -> List ReadTarget
atomsRead AtomsNil acc = acc
atomsRead (AtomsSnoc rest a) acc = atomsRead rest (atomRead a acc)

mutual
  relationsReadOnto : Rel renv cenv h -> List ReadTarget -> List ReadTarget
  relationsReadOnto (Join _ atoms _ _ _ _) acc = atomsRead atoms acc
  relationsReadOnto (GroupBy _ input _ _) acc = relationsReadOnto input acc
  relationsReadOnto (OrderLimit _ input _ _ _) acc = relationsReadOnto input acc
  relationsReadOnto (FacetUnion a b rest _) acc = relationsReadOnto a (relationsReadOnto b (armsRead rest acc))
  relationsReadOnto (Fix base arm _) acc = relationsReadOnto base (relationsReadOnto arm acc)
  relationsReadOnto (Let bound body _) acc = relationsReadOnto bound (relationsReadOnto body acc)
  relationsReadOnto (DJoin _ left right _ _) acc = relationsReadOnto left (relationsReadOnto right acc)

  armsRead : List (Rel renv cenv h) -> List ReadTarget -> List ReadTarget
  armsRead [] acc = acc
  armsRead (a :: as) acc = relationsReadOnto a (armsRead as acc)

||| Everything a term reads: each catalogue relation (base or derived) and each import, let-bound relations included,
||| in reading order, repeats kept.
export
relationsRead : Rel renv cenv h -> List ReadTarget
relationsRead r = relationsReadOnto r []

||| A term with its environments and heading, for lists of terms of different shapes.
public export
record SomeRel where
  constructor MkSomeRel
  someRenv : List Heading
  someCenv : List Heading
  someHeading : Heading
  someRel : Rel someRenv someCenv someHeading

------------------------------------------------------------------------------------------------------------------------
-- Headings at run time
------------------------------------------------------------------------------------------------------------------------

||| A heading as a value whose type is that heading (the indices of `Rel` are erased).
public export
data HeadingOf : Heading -> Type where
  MkHeadingOf : (h : Heading) -> HeadingOf h

export
atomHeadingOf : Atom renv cenv h -> HeadingOf h
atomHeadingOf (AtomRel (MkRelRef _ hd _)) = MkHeadingOf hd
atomHeadingOf (AtomLet hd _) = MkHeadingOf hd
atomHeadingOf (AtomRows _ hd) = MkHeadingOf hd
atomHeadingOf (AtomValues hd _) = MkHeadingOf hd
atomHeadingOf (AtomCall _ hd _) = MkHeadingOf hd
atomHeadingOf (AtomImport (MkImportRef _ hd)) = MkHeadingOf hd

mutual
  ||| A term's heading, read from the node that states it.
  export
  headingOfRel : Rel renv cenv h -> HeadingOf h
  headingOfRel (Join hd _ _ _ _ _) = MkHeadingOf hd
  headingOfRel (GroupBy hd _ _ _) = MkHeadingOf hd
  headingOfRel (OrderLimit _ input _ _ _) = headingOfRel input
  headingOfRel (FacetUnion a _ _ _) = headingOfRel a
  headingOfRel (Fix base _ _) = headingOfRel base
  headingOfRel (Let _ body _) = headingOfRel body
  headingOfRel (DJoin _ left _ out _) = doutHeading left out

  doutHeading : Rel renv cenv l -> DOut k cenv l r h -> HeadingOf h
  doutHeading left SemiOut = headingOfRel left
  doutHeading left AntiOut = headingOfRel left
  doutHeading _ (InnerOut hd _) = MkHeadingOf hd
  doutHeading _ (OneOut hd _) = MkHeadingOf hd
