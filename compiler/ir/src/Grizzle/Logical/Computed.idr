||| The totality of a scalar term: every precondition of its registry functions proved from its arguments' integer
||| intervals (Scalar.Interval), and every installed helper its SQL calls defined (Scalar.Helpers). A computed
||| attribute's term (Check.Catalogue's ComputedTerm) carries the proof `unprovedOf term = []`, so no write of its row
||| ever raises computing it. Below Check: the catalogue imports this module, never the reverse.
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
  factOf (EClaim c) = (MkArgFact (tyInterval (claimType c)) False, [])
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
-- Refusals
------------------------------------------------------------------------------------------------------------------------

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

||| An unproved precondition as the refusal at a term's node: what the operand must be, or NotImplemented where no
||| refusal names it.
export
unprovedRefusal : JsonPath -> Unproved -> Refusal
unprovedRefusal at (MkUnproved fn pre) = MkRefusal (InDescription at) (case partialOf pre of
  Found p => PartialOperation fn p
  Missing => NotImplemented ("a computed attribute applying " ++ fn ++ " where its precondition is proved by no interval"))

