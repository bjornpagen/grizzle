||| A computed attribute as the compiler holds it: a term over one row of its relation's stored attributes (every
||| attribute that is not itself computed), at the attribute's type, that reads nothing but that row, literals and
||| immutable built-in functions of them, and whose every function's precondition is proved from its arguments'
||| intervals. PostgreSQL stores it as a generated column, `GENERATED ALWAYS AS (term) STORED`, recomputed by every
||| statement that writes its row (AxCheckPerRow's per-row evaluation), so the fact is stored once per write and never
||| recomputed by a read, and no write of a row ever raises computing it.
|||
||| Its term is typed over the stored row, a heading only `storedRow` mints from the relation's heading and its writing
||| modes, so a term that reads another computed attribute cannot be expressed (PostgreSQL refuses a generated column
||| reading one, 42P17). A ComputedColumn holds the proofs (erased): it is built only by `computedColumn`.
module Grizzle.Logical.Computed

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Interval
import Grizzle.Scalar.Helpers
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple

%default total

------------------------------------------------------------------------------------------------------------------------
-- The stored row
------------------------------------------------------------------------------------------------------------------------

||| The attributes of a base relation of heading `h` a computed attribute reads: its attributes less its computed
||| ones.
export
record StoredRow (h : Heading) where
  constructor MkStoredRow
  storedHeading : Heading

||| The stored row of a relation of heading `h`, by each attribute's writing mode (an attribute with no mode is the
||| catalogue's own bug).
export
storedRow : (h : Heading) -> TotalMap String FieldMode -> Outcome (StoredRow h)
storedRow h modes = case allStored (attributes h) of
    Left n => Internal (MkIce ("attribute " ++ n ++ " of " ++ h.relation.name ++ " has no writing mode"))
    Right as => case mkHeading (relation h) as of
      HeadingOk s => Done (MkStoredRow s)
      AttributeTwice n => Internal (MkIce ("attribute " ++ n ++ " twice in the stored row of " ++ h.relation.name))
  where
    allStored : List Attribute -> Either String (List Attribute)
    allStored [] = Right []
    allStored (a :: rest) = case (lookupMap (attributeName a) modes, allStored rest) of
      (Missing, _) => Left (attributeName a)
      (_, Left n) => Left n
      (Found Computed, Right kept) => Right kept
      (Found _, Right kept) => Right (a :: kept)

||| The stored row's heading (the row context a computed term is typed in).
export
storedOf : StoredRow h -> Heading
storedOf = (.storedHeading)

------------------------------------------------------------------------------------------------------------------------
-- Totality: every precondition proved from intervals
------------------------------------------------------------------------------------------------------------------------

||| A function's precondition no interval proved, with the function's registry key.
public export
record Unproved where
  constructor MkUnproved
  unprovedFn : String
  unprovedPre : Precondition

||| An argument as a precondition reads it: its interval, and whether it is a literal.
record ArgFact where
  constructor MkArgFact
  argInterval : Interval
  argLiteral : Bool

argFactAt : List ArgFact -> Nat -> Lookup ArgFact
argFactAt [] _ = Missing
argFactAt (x :: _) Z = Found x
argFactAt (_ :: xs) (S n) = argFactAt xs n

-- Whether a cast is total by its types alone: to itself, an integral to a wider exact or float type, or to text.
castTotalByType : ScalarTy -> ScalarTy -> Bool
castTotalByType from to =
  from == to || (integral from && (to == TyNumeric NumericAny || to == TyFloat8 || to == TyText))

-- Whether a precondition holds of the arguments' facts and the result's unbounded interval.
proved : List ArgFact -> Interval -> Precondition -> Bool
proved _ result (NoOverflow t) = integral t && within result (tyInterval t)
proved args _ (CastTotal from to) = castTotalByType from to || (integral from && integral to && case argFactAt args 0 of
  Found a => within (argInterval a) (tyInterval to)
  Missing => False)
proved args _ (NonZeroDivisor i) = case argFactAt args i of
  Found a => excludesZero (argInterval a)
  Missing => False
proved args _ (NonNegativeArg i) = case argFactAt args i of
  Found a => within (argInterval a) nonNegative
  Missing => False
proved args _ (IntLiteralArg i) = case argFactAt args i of
  Found a => argLiteral a
  Missing => False
proved _ _ _ = False

mutual
  -- A term's interval and every precondition of its functions no interval proves, in reading order: every
  -- constructor read, every subterm walked.
  factOf : Expr ctx t -> (ArgFact, List Unproved)
  factOf (ECol _ c) = (MkArgFact (tyInterval (colTy c)) False, [])
  factOf (EParam _ t) = (MkArgFact (tyInterval t) False, [])
  factOf (EClaim _ _ t) = (MkArgFact (tyInterval t) False, [])
  factOf (ELit t (LitInteger n)) = (MkArgFact (if integral t then point n else tyInterval t) True, [])
  factOf (ELit t _) = (MkArgFact (tyInterval t) True, [])
  factOf ETransactionTime = (MkArgFact unbounded False, [])
  factOf (EApply f as) =
    let (facts, inner) = argsFacts as
        result = applyInterval f (map argInterval facts)
        unproved = map (MkUnproved (fnKey f)) (filter (not . proved facts result) (fnPreconditions f)) in
    (MkArgFact (clampTo (sigReturn (scalarSig f)) result) False, inner ++ unproved)
  factOf (ECall _ t as) = (MkArgFact (tyInterval t) False, namedUnproved as)
  factOf (EAnd x xs) = (MkArgFact unbounded False, snd (factOf x) ++ listUnproved xs)
  factOf (EOr x xs) = (MkArgFact unbounded False, snd (factOf x) ++ listUnproved xs)
  factOf (ENot x) = (MkArgFact unbounded False, snd (factOf x))
  factOf (ECond c a b) =
    let (_, uc) = factOf c
        (fa, ua) = factOf a
        (fb, ub) = factOf b in
    (MkArgFact (hull (argInterval fa) (argInterval fb)) False, uc ++ ua ++ ub)
  factOf (EIn x _ _) = (MkArgFact unbounded False, snd (factOf x))
  factOf (ESumTag t x) = (MkArgFact (tyInterval t) False, snd (factOf x))
  factOf (ESumField x _ _ t) = (MkArgFact (tyInterval t) False, snd (factOf x))
  factOf (ESumMake t _ as) = (MkArgFact (tyInterval t) False, namedUnproved as)
  factOf (ECases x a as) =
    let (fa, ua) = armFact a
        (i, us) = armsFacts (argInterval fa) as in
    (MkArgFact i False, snd (factOf x) ++ ua ++ us)

  argsFacts : Args ctx ts -> (List ArgFact, List Unproved)
  argsFacts ArgNil = ([], [])
  argsFacts (ArgCons x xs) = let (f, u) = factOf x; (fs, us) = argsFacts xs in (f :: fs, u ++ us)

  namedUnproved : NamedArgs ctx -> List Unproved
  namedUnproved NamedNil = []
  namedUnproved (NamedCons _ _ x xs) = snd (factOf x) ++ namedUnproved xs

  listUnproved : List (Expr ctx TyBool) -> List Unproved
  listUnproved [] = []
  listUnproved (x :: xs) = snd (factOf x) ++ listUnproved xs

  armFact : CaseArm ctx t -> (ArgFact, List Unproved)
  armFact (MkCaseArm _ x) = factOf x

  -- The arms' hull, from the first arm's interval, and their unproved preconditions.
  armsFacts : Interval -> List (CaseArm ctx t) -> (Interval, List Unproved)
  armsFacts i [] = (i, [])
  armsFacts i (a :: as) = let (fa, ua) = armFact a; (j, us) = armsFacts (hull i (argInterval fa)) as in (j, ua ++ us)

mutual
  -- Every registry function a term applies, at every depth.
  fnsOf : Expr ctx t -> List ScalarFn
  fnsOf (EApply f as) = f :: argsFns as
  fnsOf (ECall _ _ as) = namedFns as
  fnsOf (EAnd x xs) = fnsOf x ++ listFns xs
  fnsOf (EOr x xs) = fnsOf x ++ listFns xs
  fnsOf (ENot x) = fnsOf x
  fnsOf (ECond c a b) = fnsOf c ++ fnsOf a ++ fnsOf b
  fnsOf (EIn x _ _) = fnsOf x
  fnsOf (ESumTag _ x) = fnsOf x
  fnsOf (ESumField x _ _ _) = fnsOf x
  fnsOf (ESumMake _ _ as) = namedFns as
  fnsOf (ECases x (MkCaseArm _ a) as) = fnsOf x ++ fnsOf a ++ armsFns as
  fnsOf _ = []

  argsFns : Args ctx ts -> List ScalarFn
  argsFns ArgNil = []
  argsFns (ArgCons x xs) = fnsOf x ++ argsFns xs

  namedFns : NamedArgs ctx -> List ScalarFn
  namedFns NamedNil = []
  namedFns (NamedCons _ _ x xs) = fnsOf x ++ namedFns xs

  listFns : List (Expr ctx TyBool) -> List ScalarFn
  listFns [] = []
  listFns (x :: xs) = fnsOf x ++ listFns xs

  armsFns : List (CaseArm ctx t) -> List ScalarFn
  armsFns [] = []
  armsFns (MkCaseArm _ x :: xs) = fnsOf x ++ armsFns xs

||| The installed helpers a term's SQL would call that no definition installs (Scalar.Helpers).
export
undefinedHelpersOf : Expr ctx t -> List FixedObj
undefinedHelpersOf e = concatMap undefinedHelpers (fnsOf e)

||| Every precondition of a term's functions that no interval proves (empty: no row's value makes the term raise).
export
unprovedOf : Expr ctx t -> List Unproved
unprovedOf e = snd (factOf e)

------------------------------------------------------------------------------------------------------------------------
-- The computed column
------------------------------------------------------------------------------------------------------------------------

||| One computed attribute of a relation whose stored row is `s`: its name, its type, where it is declared, its term
||| over one stored row, the proof that the term reads that row alone, and the proof that no precondition is left
||| unproved. Built only by `computedColumn`.
export
record ComputedColumn (s : StoredRow h) where
  constructor MkComputedColumn
  columnAttribute : String
  columnTy : ScalarTy
  columnAt : JsonPath
  columnTerm : Expr [storedOf s] columnTy
  0 columnLocal : RowLocal columnTerm
  0 columnTotal : unprovedOf columnTerm = []

export
computedAttribute : ComputedColumn s -> String
computedAttribute = (.columnAttribute)

export
computedTy : ComputedColumn s -> ScalarTy
computedTy = (.columnTy)

||| Its term (the proofs stay with it, erased).
export
computedTerm : (c : ComputedColumn s) -> Expr [storedOf s] (computedTy c)
computedTerm c = c.columnTerm

-- An unproved precondition as the refusal names it: what the operand must be, where a refusal states it.
partialOf : Precondition -> Lookup PartialPrecondition
partialOf (NonZeroDivisor _) = Found NonZero
partialOf (NonNegativeArg _) = Found NonNegative
partialOf (NoOverflow t) = case bounds (tyInterval t) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found Finite
partialOf (CastTotal _ to) = case bounds (tyInterval to) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found (LexicalForm to)
partialOf (ValidNumberText _ t) = Found (LexicalForm t)
partialOf (ValidBase64Text _) = Found (LexicalForm TyBytea)
partialOf (ValidNfcUtf8 _) = Found (LexicalForm TyText)
partialOf (FiniteNumeric _) = Found Finite
partialOf NonZeroVectors = Found NonZero
partialOf _ = Missing

refusalOf : JsonPath -> Unproved -> Refusal
refusalOf at (MkUnproved fn pre) = MkRefusal (InDescription at) (case partialOf pre of
  Found p => PartialOperation fn p
  Missing => NotImplemented ("a computed attribute applying " ++ fn ++ " where its precondition is proved by no interval"))

||| A computed attribute's term, typed at its attribute's type over its relation's stored row, as a ComputedColumn: or
||| every refusal at the term's node (`at`, its `writing.expr`): what it reads that the row does not hold (a stable
||| built-in, typed only here: Check.Schema.Computed refused every other foreign term), or each precondition no
||| interval proves.
export
computedColumn : {h : Heading} -> {s : StoredRow h} -> (rel : QualName) -> (attribute : String) -> (at : JsonPath)
              -> (t : ScalarTy) -> (e : Expr [storedOf s] t) -> Outcome (ComputedColumn s)
computedColumn rel attribute at t e =
  case (headingAttribute h attribute, headingAttribute (storedOf s) attribute) of
    (Found (MkAttribute _ ty), Missing) =>
      if ty == t then admitted e
      else Internal (MkIce ("computed attribute " ++ attribute ++ " typed at another type than its heading's"))
    (Found _, Found _) => Internal (MkIce ("computed attribute " ++ attribute ++ " is in its stored row"))
    (Missing, _) => Internal (MkIce ("computed attribute " ++ attribute ++ " is not in its relation's heading"))
  where
    helperRefusal : FixedObj -> Refusal
    helperRefusal h = MkRefusal (InDescription at) (NotImplemented ("a computed attribute calling the installed helper " ++ fixedText h))

    proving : (e : Expr [storedOf s] t) -> (0 local : RowLocal e) -> Outcome (ComputedColumn s)
    proving e local with (unprovedOf e) proof allProved
      _ | [] = Done (MkComputedColumn attribute t at e local allProved)
      _ | (u :: us) = Refused (MkNonEmpty (refusalOf at u) (map (refusalOf at) us))

    admitted : (e : Expr [storedOf s] t) -> Outcome (ComputedColumn s)
    admitted e = case rowLocal e of
      NotRowLocal why => Refused (MkNonEmpty (MkRefusal (InDescription at) (ComputedNotRowLocal rel attribute why)) [])
      IsRowLocal local => case undefinedHelpersOf e of
        [] => proving e local
        (h :: hs) => Refused (MkNonEmpty (helperRefusal h) (map helperRefusal hs))


||| A computed column's generated term as SQL, under bare columns of its own table: the `expr` of
||| `GENERATED ALWAYS AS (expr) STORED` (Ddl.Object's GeneratedStored).
export
computedColumnSql : CatalogRender -> (s : StoredRow h) -> ComputedColumn s -> Outcome (SqlExpr NotNull)
computedColumnSql cat s c = rowTermSql cat (storedOf s) c.columnTerm c.columnLocal

||| A base relation's computed columns: none (every attribute is stored as written), or at least one, each over the
||| stored row `storedRow` minted from the relation's heading and writing modes (the only StoredRow there is).
public export
data ComputedColumns : Heading -> Type where
  NoComputed : ComputedColumns h
  WithComputed : (s : StoredRow h) -> NonEmpty (ComputedColumn s) -> ComputedColumns h
