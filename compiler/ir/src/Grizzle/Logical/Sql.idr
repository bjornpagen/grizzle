module Grizzle.Logical.Sql

import Data.List1
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write

%default total

-- The one lowering of the logical IR's scalar terms to the NULL-free SQL AST, used by every statement a read, a write
-- or a policy prints. How a row of the context, a parameter, a claim, a declared function and a sum type's parts are
-- spelled is the caller's (`SqlRender`): a read's columns are its FROM items' aliases, a policy's are the checked
-- row's bare columns, a parameter is the prologue's or the function's, a claim the claims accessor's.

||| How a sum type's value is stored (C-DDL's representation): its tag, an arm's field, a made value.
public export
record SumSpelling where
  constructor MkSumSpelling
  sumTag : SqlExpr NotNull -> SqlExpr NotNull
  sumField : SqlExpr NotNull -> (tag : String) -> (field : String) -> SqlExpr NotNull
  sumMake : ScalarTy -> (tag : String) -> List (String, SqlExpr NotNull) -> SqlExpr NotNull

||| The sum spelling of an installation: none (its catalogue holds no sum type, proved where it is built), or C-DDL's.
public export
data SumRender : Type where
  NoSumRender : SumRender
  SumRendered : SumSpelling -> SumRender

||| The installation's half of a rendering, built once (Logical.Build's `baseRender`): how catalogue names are
||| spelled, so every statement and the DDL spell them alike.
public export
record CatalogRender where
  constructor MkCatalogRender
  sqlNames : SqlNames
  ||| The table of a catalogue relation, and the name of one of its attributes.
  catTable : QualName -> QualIdent
  catAttribute : String -> SqlIdent
  ||| A declared function's call, its arguments by name.
  catCall : String -> ScalarTy -> List (String, SqlExpr NotNull) -> SqlExpr NotNull
  catSums : SumRender
  ||| A statement-local alias by its number (a name class no table's name can be).
  catAlias : Nat -> SqlIdent

||| One statement's half of a rendering, the lowering's, complete for every statement (no default to forget):
||| `stmtColumn row attr` is attribute `attr` (by position) of the context's row `row`; its parameters, the claims
||| accessor and the transaction-time stamp as that statement binds them. Each answers its SQL or an internal error:
||| a term reading what its statement does not bind is a compiler bug, never a name PostgreSQL is left to refuse.
public export
record StatementSpelling where
  constructor MkStatementSpelling
  stmtColumn : Nat -> Nat -> Outcome (SqlExpr NotNull)
  stmtParam : String -> ScalarTy -> Outcome (SqlExpr NotNull)
  ||| A claim as the statement reads it: its accessor, named by the claim's checked names (no name is parsed here).
  stmtClaim : ClaimSpec -> Outcome (SqlExpr NotNull)
  stmtTransactionTime : Outcome (SqlExpr NotNull)

||| How a term is spelled: the installation's catalogue half and the statement's half.
public export
record SqlRender where
  constructor MkSqlRender
  catalogue : CatalogRender
  statement : StatementSpelling

renderColumn : SqlRender -> Nat -> Nat -> Outcome (SqlExpr NotNull)
renderColumn r = stmtColumn (statement r)

renderAttribute : SqlRender -> String -> SqlIdent
renderAttribute r = catAttribute (catalogue r)

renderTable : SqlRender -> QualName -> QualIdent
renderTable r = catTable (catalogue r)

renderAlias : SqlRender -> Nat -> SqlIdent
renderAlias r = catAlias (catalogue r)

withColumns : SqlRender -> (Nat -> Nat -> Outcome (SqlExpr NotNull)) -> SqlRender
withColumns r col = MkSqlRender (catalogue r) ({ stmtColumn := col } (statement r))

||| The renderer under one more row: row 0 is an atom read as `alias` with heading `h`, the caller's rows follow. The
||| atom's attribute names are spelled once (a map by position), so each column reference is a lookup.
export
underAtom : SqlRender -> SqlIdent -> Heading -> SqlRender
underAtom r a h = withColumns r col
  where
    byPos : TotalMap Nat SqlIdent
    byPos = mapFromList (zip [0 .. length (attributes h)] (map (renderAttribute r . attributeName) (attributes h)))
    col : Nat -> Nat -> Outcome (SqlExpr NotNull)
    col Z p = case lookupMap p byPos of
      Found i => Done (ECol a i)
      Missing => Internal (MkIce InLogicalSql (PastItsEnd MAttribute (SubjectRelation h.relation)))
    col (S k) p = renderColumn r k p

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalSql f)

-- A text as a SQL literal: every text grizzle holds is NFC and free of U+0000 (the checker and the boundary refuse it),
-- so a U+0000 here is an internal error.
textSql : String -> Outcome SqlLit
textSql x = case textLit x of
  IsTextLit l => Done l
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))

-- A decimal's text (`-`? digits `.` digits, the builder's canonical form) as sign, unscaled digits and scale.
decimalSql : String -> Outcome SqlLit
decimalSql x = case unpack x of
    ('-' :: cs) => digits True cs
    cs => digits False cs
  where
    isDigit' : Char -> Bool
    isDigit' c = c >= '0' && c <= '9'
    value : List Char -> Nat
    value = foldl (\acc, c => acc * 10 + cast (ord c - ord '0')) 0
    digits : Bool -> List Char -> Outcome SqlLit
    digits neg cs = case break (== '.') cs of
      (whole@(_ :: _), '.' :: frac@(_ :: _)) =>
        if all isDigit' whole && all isDigit' frac
          then Done (LitNumeric neg (value (whole ++ frac)) (length frac))
          else ice (Unadmitted (AdmittedDecimal WholeInstallation))
      _ => ice (Unadmitted (AdmittedDecimal WholeInstallation))

sqlLit : SqlNames -> ScalarTy -> Literal -> Outcome (SqlExpr NotNull)
sqlLit ns t@(TyEnum q _) v = case v of
    LitText x => handle x
    LitTyped x => handle x
    _ => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration q)))
  where
    -- An enumeration's value is its handle's code in the installation's codebook, cast to its domain: the domain is
    -- a smallint, so the handle's text would not parse (22P02). The checker admitted the handle as one the description
    -- declares, and the codebook is carried to this description, so every declared handle holds a live code there: a
    -- handle with none is an internal error, never the author's.
    handle : String -> Outcome (SqlExpr NotNull)
    handle x = case ns.enumCode q x of
      Found n => Done (ECast (ELit (LitInt (natToInteger n))) (sqlTypeOf ns t))
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
sqlLit ns t (LitText x) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf ns t)) (textSql x)
sqlLit ns t (LitInteger i) = Done (ECast (ELit (LitInt i)) (sqlTypeOf ns t))
sqlLit ns t (LitDecimal d) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf ns t)) (decimalSql d)
sqlLit ns t (LitBool b) = Done (case t of
  TyBool => ELit (Sql.Ast.LitBool b)
  _ => ECast (ELit (Sql.Ast.LitBool b)) (sqlTypeOf ns t))
sqlLit ns t (LitTyped x) = case typedLit (sqlTypeOf ns t) x of
  IsTextLit l => Done (ELit l)
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))

-- The sum spelling a sum term needs (an installation without sum types has none, and holds no sum term).
sums : SqlRender -> Outcome SumSpelling
sums r = case catSums (catalogue r) of
  SumRendered sp => Done sp
  NoSumRender => ice (Unproduced ShapeSumOutsideCatalogue WholeInstallation)

listVect : (n : Nat) -> List a -> Lookup (Vect n a)
listVect Z [] = Found []
listVect (S k) (x :: xs) = case listVect k xs of
  Found v => Found (x :: v)
  Missing => Missing
listVect _ _ = Missing


joinWith : BinOp -> SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
joinWith _ x [] = x
joinWith op x (y :: ys) = joinWith op (EBinOp op x y) ys

-- A non-empty list as its elements before the last, and the last.
initLast : a -> List a -> (List a, a)
initLast x [] = ([], x)
initLast x (y :: ys) = case initLast y ys of
  (i, l) => (x :: i, l)

-- The arms (tag, value) as a simple CASE over the tag, the last arm its ELSE.
simpleCase : SqlExpr NotNull -> (String, SqlExpr NotNull) -> List (String, SqlExpr NotNull) -> Outcome (SqlExpr NotNull)
simpleCase tag first rest = case initLast first rest of
  ([], (_, e)) => Done e
  (w :: ws, (_, e)) => andThen (toWhen w) (\w' => mapOutcome (\ws' => ECaseSimple tag (w' ::: ws') e) (outcomeList ws))
  where
    toWhen : (String, SqlExpr NotNull) -> Outcome (SqlExpr NotNull, SqlExpr NotNull)
    toWhen (h, v) = mapOutcome (\l => (ELit l, v)) (textSql h)
    outcomeList : List (String, SqlExpr NotNull) -> Outcome (List (SqlExpr NotNull, SqlExpr NotNull))
    outcomeList [] = Done []
    outcomeList (x :: xs) = andThen (toWhen x) (\x' => mapOutcome (x' ::) (outcomeList xs))

mutual
  ||| A term as SQL. Total over every term; an internal error only where the registry's arity and a term's argument
  ||| list disagree, which the term's type rules out.
  export
  exprSql : SqlRender -> Expr ctx tp -> Outcome (SqlExpr NotNull)
  exprSql r (ECol row c) = renderColumn r (rowPos row) (colPos c)
  exprSql r (EParam n t) = stmtParam (statement r) n t
  exprSql r (EClaim c) = stmtClaim (statement r) c
  exprSql r (ELit t v) = sqlLit (sqlNames (catalogue r)) t v
  exprSql r ETransactionTime = stmtTransactionTime (statement r)
  exprSql r (EApply f as) = andThen (argsSql r as) (\xs => case listVect (fnArity f) xs of
    Found v => Done (scalarSql (sqlNames (catalogue r)) f v)
    Missing => ice (LengthsDiffer PairArguments WholeInstallation))
  exprSql r (ECall fn t as) = mapOutcome (catCall (catalogue r) fn t) (namedSql r as)
  exprSql r (EAnd x y ys) = mapOutcome (\(x', y', ys') => joinWith OpAnd x' (y' :: ys')) (both (exprSql r x) (both (exprSql r y) (listSql r ys)))
  exprSql r (EOr x y ys) = mapOutcome (\(x', y', ys') => joinWith OpOr x' (y' :: ys')) (both (exprSql r x) (both (exprSql r y) (listSql r ys)))
  exprSql r (ENot x) = mapOutcome (EUnOp OpNot) (exprSql r x)
  exprSql r (ECond c a b) =
    mapOutcome (\(c', a', b') => ECase ((c', a') ::: []) b') (both (exprSql r c) (both (exprSql r a) (exprSql r b)))
  exprSql r (EIn x v vs) = andThen (exprSql r x) (\x' =>
      let t = exprTy x in mapOutcome (\(l, ls) => EInList x' (l ::: ls))
        (both (sqlLit (sqlNames (catalogue r)) t v) (gatherAll (sqlLit (sqlNames (catalogue r)) t) vs)))
  exprSql r (ESumTag _ x) = andThen (sums r) (\sp => mapOutcome (sumTag sp) (exprSql r x))
  exprSql r (ESumField x tag f _) = andThen (sums r) (\sp => mapOutcome (\x' => sumField sp x' tag f) (exprSql r x))
  exprSql r (ESumMake t tag as) = andThen (sums r) (\sp => mapOutcome (sumMake sp t tag) (namedSql r as))
  -- A case analysis evaluates its tag once: CASE tag WHEN 'h1' THEN e1 ... ELSE en END (the arms are exhaustive, so the
  -- last is the ELSE).
  -- The typer holds a case's arms as its sum's, each once, in the sum's order (Logical.Typing, GZ0234), so the last
  -- arm, the CASE's ELSE, is the sum's last arm and stands for no other.
  exprSql r (ECases x a as) = andThen (both (exprSql r x) (both (armSql r a) (armsSql r as))) (\(x', v, vs) =>
    andThen (sums r) (\sp => simpleCase (sumTag sp x') v vs))

  argsSql : SqlRender -> Args ctx ts -> Outcome (List (SqlExpr NotNull))
  argsSql _ ArgNil = Done []
  argsSql r (ArgCons x xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (argsSql r xs))

  namedSql : SqlRender -> NamedArgs ctx -> Outcome (List (String, SqlExpr NotNull))
  namedSql _ NamedNil = Done []
  namedSql r (NamedCons n _ x xs) = mapOutcome (\(x', xs') => (n, x') :: xs') (both (exprSql r x) (namedSql r xs))

  listSql : SqlRender -> List (Expr ctx tp) -> Outcome (List (SqlExpr NotNull))
  listSql _ [] = Done []
  listSql r (x :: xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (listSql r xs))

  -- Each arm's tag and value.
  armSql : SqlRender -> CaseArm ctx tp -> Outcome (String, SqlExpr NotNull)
  armSql r (MkCaseArm h v) = mapOutcome (\v' => (h, v')) (exprSql r v)

  armsSql : SqlRender -> List (CaseArm ctx tp) -> Outcome (List (String, SqlExpr NotNull))
  armsSql _ [] = Done []
  armsSql r (y :: ys) = mapOutcome (\(y', ys') => y' :: ys') (both (armSql r y) (armsSql r ys))

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

conjunction : List (SqlExpr NotNull) -> SqlExpr NotNull
conjunction [] = ELit (Sql.Ast.LitBool True)
conjunction (x :: xs) = joinWith OpAnd x xs

existsOver : QualIdent -> SqlIdent -> List (SqlExpr NotNull) -> SelectStmt
existsOver t a conds =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
    [FromTable t a] (WhereExpr (conjunction conds)) [] NoHaving)) [] NoLimit NoOffset

-- The renderer under a dependent join's left row. In a row predicate that row has no attribute (its heading is the
-- empty heading Logical.Build gives the predicate's relation), so no term reads it and row 0 is never rendered.
underLeft : SqlRender -> SqlRender
underLeft r = withColumns r col
  where
    col : Nat -> Nat -> Outcome (SqlExpr NotNull)
    col Z _ = Internal (MkIce InLogicalSql (PastItsEnd MRow WholeInstallation))
    col (S k) p = renderColumn r k p

mutual
  -- A row predicate's body as SQL, from an alias counter (each inner atom takes the next alias, left to right), with
  -- the counter after it. The shape is the one Logical.Build gives a row predicate: a region with no atom (its
  -- conjuncts), under semijoins and antijoins whose right side is one catalogue relation with its conjuncts.
  predSql : SqlRender -> Nat -> Rel renv cenv h -> Outcome (Nat, SqlExpr NotNull)
  predSql r d (Join _ AtomsNil sel _ _ _) = mapOutcome (\cs => (d, conjunction cs)) (listSql r sel)
  predSql r d (DJoin DSemi left right SemiOut _) = andThen (predSql r d left) (\(d1, l) =>
    mapOutcome (\e => (S d1, EBinOp OpAnd l (EExists e))) (innerSql (underLeft r) d1 right))
  predSql r d (DJoin DAnti left right AntiOut _) = andThen (predSql r d left) (\(d1, l) =>
    mapOutcome (\e => (S d1, EBinOp OpAnd l (ENotExists e))) (innerSql (underLeft r) d1 right))
  predSql _ _ _ = ice (Unproduced ShapeRowPredicate WholeInstallation)

  -- The right side of a semijoin or antijoin: one catalogue relation under the predicate's row.
  innerSql : SqlRender -> Nat -> Rel renv cenv h -> Outcome SelectStmt
  innerSql r d (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q hd _))) sel _ _ _) =
    let a = renderAlias r d
        r' = underAtom r a hd in
    mapOutcome (existsOver (renderTable r q) a) (listSql r' sel)
  innerSql _ _ _ = ice (Unproduced ShapeSemijoin WholeInstallation)

||| A row predicate as one NOT NULL boolean (RLS USING / WITH CHECK, a guard's test): its conjuncts, its semijoins as
||| EXISTS and its antijoins as NOT EXISTS. The checked row is read through `checked`, an identifier that qualifies
||| its columns (the policy's table, or the row's alias), never as bare columns, which an inner relation sharing an
||| attribute name would capture. Inner relations take aliases `renderAlias from`, `from + 1`, ...; the answer holds
||| the next free one, so several predicates in one statement never share an alias (`renderAlias` must spell no name
||| `checked` can be).
export
rowPredSql : SqlRender -> (checked : SqlIdent) -> (from : Nat) -> RowPred -> Outcome (Nat, SqlExpr NotNull)
rowPredSql r checked from (MkRowPred h _ body) = predSql (underAtom r checked h) from body
