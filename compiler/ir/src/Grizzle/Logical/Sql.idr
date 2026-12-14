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

||| How a sum type's value is spelled (Logical.SumCell's typed cell): its tag, an arm's tag as a value the tag is
||| compared with (of the sum type, by its handle), a field of an arm (of the cell's sum type), a made value of an arm,
||| its fields by name.
public export
record SumSpelling where
  constructor MkSumSpelling
  sumTag : {0 a : Nat} -> SqlExpr a NotNull -> SqlExpr a NotNull
  sumTagOf : {0 a : Nat} -> ScalarTy -> (tag : String) -> Outcome (SqlExpr a NotNull)
  sumField : {0 a : Nat} -> ScalarTy -> SqlExpr a NotNull -> (tag : String) -> (field : String) -> Outcome (SqlExpr a NotNull)
  sumMake : {0 a : Nat} -> ScalarTy -> (tag : String) -> List (String, SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)

||| The installation's half of a rendering, built once (Logical.Build's `baseRender`): how catalogue names are
||| spelled, so every statement and the DDL spell them alike.
public export
record CatalogRender where
  constructor MkCatalogRender
  sqlNames : SqlNames
  ||| The table of a catalogue relation, and the name of one of its attributes.
  catTable : QualName -> QualIdent
  catAttribute : UserName -> SqlIdent
  ||| A declared function's call, its arguments by name.
  catCall : {0 a : Nat} -> String -> ScalarTy -> List (String, SqlExpr a NotNull) -> SqlExpr a NotNull
  catSums : SumSpelling
  ||| A statement-local alias by its number (a name class no table's name can be).
  catAlias : Nat -> SqlIdent

||| A keyset page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| or part `part` of its anchor, the cursor's value of the page order's column of that position, at the column's type.
public export
data PageParam : Type where
  PageRows : PageParam
  AnchorPart : (part : Nat) -> ScalarTy -> PageParam

export
Eq PageParam where
  PageRows == PageRows = True
  AnchorPart i t == AnchorPart j u = andB (i == j) (t == u)
  _ == _ = False

||| What a parameter of a statement is: a scalar of its type, bound as one `$n`; a relation parameter of its heading,
||| bound as one array per attribute of the heading, in order; or a page statement's own parameter, one `$n`.
public export
data ParamKind = ParamScalar ScalarTy | ParamRows Heading | ParamPage PageParam

||| The SQL a parameter of its kind is bound as.
public export
ParamSql : Nat -> ParamKind -> Type
ParamSql ar (ParamScalar _) = SqlExpr ar NotNull
ParamSql ar (ParamRows _) = List1 (SqlExpr ar NotNull)
ParamSql ar (ParamPage _) = SqlExpr ar NotNull

||| What a statement's parameter is looked up by: a program's parameter (or a split read's rows) by its name, a nested
||| read's parent rows, which no name spells, or a page's own (its PageParam names which).
public export
data ParamKey = ByName String | ParentKey | PageKey

export
Eq ParamKey where
  ByName a == ByName b = a == b
  ParentKey == ParentKey = True
  PageKey == PageKey = True
  _ == _ = False

||| The key a rows atom's rows are bound under.
export
rowsKey : RowsSource -> ParamKey
rowsKey (RowsOfParam p) = ByName p
rowsKey RowsOfParent = ParentKey

||| One statement's half of a rendering, the lowering's, complete for every statement (no default to forget):
||| `stmtColumn row attr` is attribute `attr` (by position) of the context's row `row`; its parameters, the claims
||| accessor and the transaction-time stamp as that statement binds them. Each answers its SQL or an internal error:
||| a term reading what its statement does not bind is a compiler bug, never a name PostgreSQL is left to refuse.
public export
record StatementSpelling (ar : Nat) where
  constructor MkStatementSpelling
  stmtColumn : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
  ||| A parameter, by its key, as the statement binds it (its kind's SQL).
  stmtParam : ParamKey -> (k : ParamKind) -> Outcome (ParamSql ar k)
  ||| A claim as the statement reads it: its accessor, named by the claim's checked names (no name is parsed here).
  stmtClaim : ClaimSpec -> Outcome (SqlExpr ar NotNull)
  stmtTransactionTime : Outcome (SqlExpr ar NotNull)

||| How a term is spelled: the installation's catalogue half and the statement's half.
public export
record SqlRender (ar : Nat) where
  constructor MkSqlRender
  catalogue : CatalogRender
  statement : StatementSpelling ar

renderColumn : {0 ar : Nat} -> SqlRender ar -> Nat -> Nat -> Outcome (SqlExpr ar NotNull)
renderColumn r = stmtColumn (statement r)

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

sqlLit : {0 ar : Nat} -> SqlNames -> ScalarTy -> Literal -> Outcome (SqlExpr ar NotNull)
sqlLit ns t@(TyEnum q _) v = case v of
    LitText x => handle x
    LitTyped x => handle x
    _ => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration q)))
  where
    -- An enumeration's value is its handle's code in the installation's codebook, cast to its domain: the domain is
    -- a smallint, so the handle's text would not parse (22P02). The checker admitted the handle as one the description
    -- declares, and the codebook is carried to this description, so every declared handle holds a live code there: a
    -- handle with none is an internal error, never the author's.
    handle : String -> Outcome (SqlExpr ar NotNull)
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

-- The installation's sum spelling.
sums : {0 ar : Nat} -> SqlRender ar -> SumSpelling
sums r = catSums (catalogue r)

listVect : (n : Nat) -> List a -> Lookup (Vect n a)
listVect Z [] = Found []
listVect (S k) (x :: xs) = case listVect k xs of
  Found v => Found (x :: v)
  Missing => Missing
listVect _ _ = Missing


joinWith : {0 ar : Nat} -> BinOp -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
joinWith _ x [] = x
joinWith op x (y :: ys) = joinWith op (EBinOp op x y) ys

-- A non-empty list as its elements before the last, and the last.
initLast : a -> List a -> (List a, a)
initLast x [] = ([], x)
initLast x (y :: ys) = case initLast y ys of
  (i, l) => (x :: i, l)

-- The arms (tag, value) as a simple CASE over the tag, the last arm its ELSE.
simpleCase : {0 ar : Nat} -> (String -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (String, SqlExpr ar NotNull) -> List (String, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
simpleCase tagOf tag first rest = case initLast first rest of
  ([], (_, e)) => Done e
  (w :: ws, (_, e)) => andThen (toWhen w) (\w' => mapOutcome (\ws' => ECaseSimple tag (w' ::: ws') e) (outcomeList ws))
  where
    toWhen : (String, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (String, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
    outcomeList [] = Done []
    outcomeList (x :: xs) = andThen (toWhen x) (\x' => mapOutcome (x' ::) (outcomeList xs))

mutual
  ||| A term as SQL. Total over every term; an internal error only where the registry's arity and a term's argument
  ||| list disagree, which the term's type rules out.
  export
  exprSql : SqlRender ar -> Expr ctx tp -> Outcome (SqlExpr ar NotNull)
  exprSql r (ECol row c) = renderColumn r (rowPos row) (colPos c)
  exprSql r (EParam n t) = stmtParam (statement r) (ByName n) (ParamScalar t)
  exprSql r (EClaim c) = stmtClaim (statement r) c
  exprSql r (ELit t v) = sqlLit (sqlNames (catalogue r)) t v
  exprSql r ETransactionTime = stmtTransactionTime (statement r)
  exprSql r (EStamp k _ as) =
    mapOutcome (\(t, xs) => EFnCall (Installed (spellIn (InternalsSchema (root (sqlNames (catalogue r)))) (ClockStamp k))) (t :: xs))
      (both (stmtTransactionTime (statement r)) (argsSql r as))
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
  exprSql r (ESumTag _ x) = mapOutcome (sumTag (sums r)) (exprSql r x)
  exprSql r (ESumField x tag f _) = andThen (exprSql r x) (\x' => sumField (sums r) (exprTy x) x' tag f)
  exprSql r (ESumMake t tag as) = andThen (namedSql r as) (sumMake (sums r) t tag)
  -- A case analysis evaluates its tag once: CASE tag WHEN <h1's code> THEN e1 ... ELSE en END (the arms are exhaustive, so the
  -- last is the ELSE).
  -- The typer holds a case's arms as its sum's, each once, in the sum's order (Logical.Typing, GZ0234), so the last
  -- arm, the CASE's ELSE, is the sum's last arm and stands for no other.
  exprSql r (ECases x a as) = andThen (both (exprSql r x) (both (armSql r a) (armsSql r as))) (\(x', v, vs) =>
    simpleCase (sumTagOf (sums r) (exprTy x)) (sumTag (sums r) x') v vs)

  argsSql : SqlRender ar -> Args ctx ts -> Outcome (List (SqlExpr ar NotNull))
  argsSql _ ArgNil = Done []
  argsSql r (ArgCons x xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (argsSql r xs))

  namedSql : SqlRender ar -> NamedArgs ctx -> Outcome (List (String, SqlExpr ar NotNull))
  namedSql _ NamedNil = Done []
  namedSql r (NamedCons n _ x xs) = mapOutcome (\(x', xs') => (n, x') :: xs') (both (exprSql r x) (namedSql r xs))

  listSql : SqlRender ar -> List (Expr ctx tp) -> Outcome (List (SqlExpr ar NotNull))
  listSql _ [] = Done []
  listSql r (x :: xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (listSql r xs))

  -- Each arm's tag and value.
  armSql : SqlRender ar -> CaseArm ctx tp -> Outcome (String, SqlExpr ar NotNull)
  armSql r (MkCaseArm h v) = mapOutcome (\v' => (h, v')) (exprSql r v)

  armsSql : SqlRender ar -> List (CaseArm ctx tp) -> Outcome (List (String, SqlExpr ar NotNull))
  armsSql _ [] = Done []
  armsSql r (y :: ys) = mapOutcome (\(y', ys') => y' :: ys') (both (armSql r y) (armsSql r ys))

