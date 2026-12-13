module Grizzle.Lower.Input

-- How a write's inputs reach its statements: the function's parameters laid out once from the program's, and a
-- change's input planned over them. A scalar parameter is refused (the checker admits none yet); a relation parameter
-- is one array `p_n` per attribute, in heading order, read as `unnest(p_n, ..) AS g_k(cols)` (Plan.Rel's
-- `rowsArrays`), so the changes, the lock keys and the call read one layout. A change's input is planned when it is
-- one match region over tables and relation parameters; anything else is refused by name.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Closure
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Plan.Dml


%default total

------------------------------------------------------------------------------------------------------------------------
-- Faults

||| Why a change does not lower: a form this slice refuses (the author's program, refused at its node), or the
||| engine's own inconsistency (an ICE).
public export
data WriteFault = Unsupported String | RefusedAs (NonEmpty Refusal) | Broken String

||| A fault as the program's outcome: an unsupported form refused at the program's node, a broken one internal.
export
faultOutcome : JsonPath -> WriteFault -> Outcome a
faultOutcome at (Unsupported what) = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])
faultOutcome _ (RefusedAs rs) = Refused rs
faultOutcome _ (Broken why) = Internal (MkIce ("Lower: a write: " ++ why))

export
relText : QualName -> String
relText (MkQualName (MkSchemaName sc) n) = sc ++ "." ++ n

------------------------------------------------------------------------------------------------------------------------
-- Parameters

||| How a relation parameter reaches the function: a call's as one array parameter per attribute, in heading order; a
||| load's as the rows its client COPYed into a staging table in this transaction (Ddl.Staging), the table and its
||| `__xact` index.
public export
data RowsVia : Type where
  ViaArrays : List1 FnParam -> RowsVia
  ViaStaging : (table : QualIdent) -> (xactIndex : QualIdent) -> RowsVia

||| One relation parameter as the function receives it.
public export
record LaidRows where
  constructor MkLaidRows
  name : String
  heading : Heading
  via : RowsVia

-- The function parameters a relation parameter takes: its arrays, or none (a staging table).
viaParams : RowsVia -> List FnParam
viaParams (ViaArrays ps) = forget ps
viaParams (ViaStaging _ _) = []

||| The function's parameters: the program's relation parameters, laid in its order.
public export
record Laid where
  constructor MkLaid
  rows : List LaidRows

||| The guards of the function's relation parameters laid as arrays: one per parameter, its arrays in heading order
||| (the printer raises 22023 unless they are one-dimensional, of one cardinality and free of NULL).
export
laidGuards : Laid -> List RowsGuard
laidGuards l = concatMap (\r => case r.via of
  ViaArrays ps => [MkRowsGuard (map (.name) ps)]
  ViaStaging _ _ => []) l.rows

||| The function's parameter list, in order.
export
laidParams : Laid -> List FnParam
laidParams l = concatMap (\r => viaParams r.via) l.rows

-- One relation parameter laid after `n` parameters.
layRows : SqlNames -> Nat -> String -> Heading -> Attribute -> List Attribute -> LaidRows
layRows names n name h a as = MkLaidRows name h (ViaArrays (go n a as))
  where
    param : Nat -> Attribute -> FnParam
    param i f = MkFnParam (spell (ParamName (toB32 i))) (TyArray (sqlTypeOf names (attributeTy f)))
    go : Nat -> Attribute -> List Attribute -> List1 FnParam
    go i f [] = param i f ::: []
    go i f (g :: gs) = param i f ::: forget (go (S i) g gs)

||| The program's parameters as the function's. A scalar parameter is refused (the checker admits none yet); a
||| relation parameter of no attribute has no array to carry it; two of one name are the builder's bug.
export
layParams : SqlNames -> List ParamSpec -> Either WriteFault Laid
layParams names = go 0 []
  where
    go : Nat -> List LaidRows -> List ParamSpec -> Either WriteFault Laid
    go _ acc [] = Right (MkLaid (reverse acc))
    go _ _ (ScalarParam name _ :: _) = Left (Unsupported ("a scalar parameter of a write (" ++ name ++ ")"))
    go n acc (RowsParam name h :: rest) =
      if any (\r => r.name == name) acc then Left (Broken ("two parameters named " ++ name)) else
      case attributes h of
        [] => Left (Unsupported ("a relation parameter of no attributes (" ++ name ++ ")"))
        (a :: as) => go (n + S (length as)) (layRows names n name h a as :: acc) rest

------------------------------------------------------------------------------------------------------------------------
-- Planning a change's input

||| What every change of one function is planned under: the program, its seeks, the installation's naming, the laid
||| parameters and the index spelling.
public export
record WriteEnv where
  constructor MkWriteEnv
  origin : DeclPath
  demands : List SeekDemand
  planned : Planned demands
  catalogue : CatalogRender
  laid : Laid
  indexIdent : Index -> QualIdent

-- The input's atoms this slice plans: tables and the call's relation parameters, each read at its laid heading.
admitAtoms : Laid -> List AtomRead -> Either WriteFault ()
admitAtoms _ [] = Right ()
admitAtoms l (TableRead _ _ :: rest) = admitAtoms l rest
admitAtoms l (RowsRead p h :: rest) = case find (\r => r.name == p) l.rows of
  Just r => case (sameHeading r.heading h, r.via) of
    (HeadingsEqual _, ViaArrays _) => admitAtoms l rest
    (HeadingsEqual _, ViaStaging _ _) => Left (Unsupported ("a load's staged relation parameter " ++ p ++ " (the planner's staged source)"))
    (HeadingsDiffer, _) => Left (Broken ("relation parameter " ++ p ++ " read at another heading than declared"))
  Nothing => Left (Broken ("the input reads relation parameter " ++ p ++ ", which the program does not declare"))
admitAtoms _ (OtherRead what :: _) = Left (Unsupported ("a change's input reading " ++ what))

-- The statement half of a change's rendering. A change's input is closed (no correlation row), so the column spelling
-- is never asked for a correlation row. The program has no scalar parameter (layParams), so no term names one but by
-- the builder's bug. The transaction-time stamp is `now()`, the transaction's start, as the transaction-time
-- semantics states. A claim is refused by name (Plan.Rel passes the refusal through, TermRefused).
spellingOf : CatalogRender -> StatementSpelling
spellingOf cat = MkStatementSpelling noColumn noParam claim (EFnCall (Catalog FnNow) [])
  where
    noColumn : Nat -> Nat -> SqlExpr NotNull
    noColumn _ _ = ECol (catAlias cat 0) (catAttribute cat "")
    noParam : String -> ScalarTy -> SqlExpr NotNull
    noParam _ _ = EVar (spell (ParamName 0))
    claim : String -> String -> ScalarTy -> Outcome (SqlExpr NotNull)
    claim c a _ = Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented ("a write reading claim " ++ c ++ "." ++ a))) [])

-- A relation parameter's arrays, spelled `p_n`; every one the input reads was laid as arrays (admitAtoms).
rowsArraysOf : Laid -> String -> Heading -> List1 (SqlExpr NotNull)
rowsArraysOf l p _ = case find (\r => r.name == p) l.rows of
  Just (MkLaidRows _ _ (ViaArrays ps)) => map (EVar . (.name)) ps
  _ => EVar (spell (ParamName 0)) ::: []

-- Tables and relation parameters are the input's only atoms (admitAtoms), so no let binding's or call's size is read;
-- were one read, it is unknown, never an invented bound.
noLetOrCall : AtomSizes
noLetOrCall = MkAtomSizes (\_ => Unknown NotComputed) (\_, _ => NoRowBound)

planFault : PlanRefusal -> WriteFault
planFault (FormNotPlanned what) = Unsupported what
planFault RegionUnclosed = Unsupported "a change's input whose selection contradicts itself"
planFault (RegionTooWide _ n) = Unsupported ("a change's input joining " ++ show n ++ " relations")
planFault (TermRefused rs) = RefusedAs rs
planFault (TermBroken (MkIce why)) = Broken why
planFault (SeekNotPlanned n) = Broken ("the input's atom " ++ show n ++ " has no planned seek")
planFault (FenceUnbuilt _) = Broken "a fence the planner could not build"
planFault (ProblemMalformed _) = Broken "a malformed planning problem"
planFault (NoCompletePlan _) = Broken "no complete plan"
planFault (PlanInvalid _ _) = Broken "a selected plan failed validation"

-- The planned input of a change, its atoms admitted first. Each statement numbers its own occurrences from `free`.
export
planInput : WriteEnv -> Bits32 -> Rel [] [] h -> Either WriteFault (PlannedRel h)
planInput env free q@(Join _ atoms _ _ _ _) = do
  admitAtoms env.laid (atomReads atoms)
  let inp = MkPlanInputs env.origin env.demands env.planned noLetOrCall
              (MkSqlRender env.catalogue (spellingOf env.catalogue)) env.indexIdent (rowsArraysOf env.laid) free
  either (Left . planFault) Right (planRel inp q)
planInput _ _ _ = Left (Unsupported "a change's input other than one match region")

-- Whether the input holds at most one row per value of the given input columns: Analysis.Closure's uniqueness over
-- the region (a key of its tables determines them). A relation parameter has no key, so it proves nothing.
export
uniqueOn : Rel [] [] h -> List Nat -> Either WriteFault Bool
uniqueOn (Join hd atoms sel proj sb m) cols =
  let views = projViewTerms (atomsCount atoms) proj in
  case closureAt hd atoms sel proj sb m AtRoot of
    Done (EmptyRegion _) => Right True
    Done (Consistent f) => do
      terms <- traverse (\c => case indexList c views of
        Found v => case viewTermIn f v of
          InRegion t => Right t
          NotInRegion => Left (Unsupported "a key column the input does not read from its region")
        Missing => Left (Broken ("key column " ++ show c ++ " outside the input's heading"))) cols
      Right (case uniqueOutput f terms of { IsUnique _ => True; NotUnique _ => False })
    Refused rs => Left (RefusedAs rs)
    Internal (MkIce why) => Left (Broken why)
uniqueOn _ _ = Right False
