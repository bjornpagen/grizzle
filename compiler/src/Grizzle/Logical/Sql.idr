module Grizzle.Logical.Sql

import Grizzle.Desc.Ast
import Data.List1
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Schema.Names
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

||| A sum's arm read as rows (an atom over sumArm), as its FROM item unnests it: an arm with fields is its cell's array
||| `slot` of its composite (guarded by `(tagCode, tagsDomain, armComposite)` whenever another arm shares `slot`), the
||| fields (named in declared order) its columns; a fieldless arm one row of `true` where the cell's tag is the arm's
||| `code` (at its tags enumeration's domain `tags`), none otherwise.
public export
data ArmUnnest
  = ArmArray SqlIdent (Maybe (Integer, QualIdent, QualIdent)) (NonEmpty Name)
  | ArmTagOnly Integer QualIdent

||| How a sum type's value is spelled (Logical.SumCell's typed cell): its tag, an arm's tag as a value the tag is
||| compared with (of the sum type, by its handle), a field of an arm (of the cell's sum type), a made value of an arm,
||| its fields by name.
public export
record SumSpelling (0 r : Roster) where
  constructor MkSumSpelling
  sumTag : {0 a : Nat} -> SqlExpr a NotNull -> SqlExpr a NotNull
  sumTagOf : {0 a : Nat} -> ScalarTy r -> (tag : Name) -> Outcome (SqlExpr a NotNull)
  sumField : {0 a : Nat} -> (ScalarTy r) -> SqlExpr a NotNull -> (tag : Name) -> (field : Name) -> Outcome (SqlExpr a NotNull)
  sumMake : {0 a : Nat} -> (ScalarTy r) -> (tag : Name) -> List (String, SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)
  sumArmUnnest : ScalarTy r -> (tag : String) -> Outcome ArmUnnest

||| The installation's half of a rendering, built once (Logical.Build's `baseRender`): how catalogue names are
||| spelled, so every statement and the DDL spell them alike.
public export
record CatalogRender (0 r : Roster) where
  constructor MkCatalogRender
  sqlNames : SqlNames
  ||| Each user type's name and each enumeration's order (the env's).
  catSpell : RosterSpell r
  ||| The table of a catalogue relation, and the name of one of its attributes.
  catTable : QualName -> QualIdent
  catAttribute : AttrName -> SqlIdent
  ||| A declared function's call, its arguments by name.
  catCall : {0 a : Nat} -> String -> (ScalarTy r) -> List (String, SqlExpr a NotNull) -> SqlExpr a NotNull
  catSums : (SumSpelling r)
  ||| A statement-local alias by its number (a name class no table's name can be).
  catAlias : Nat -> SqlIdent

||| A page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| part `part` of a keyset page's anchor, the cursor's value of the page order's column of that position, at the column's
||| type, or a positioned page's position.
public export
data PageParam : (0 r : Roster) -> Type where
  PageRows : (PageParam r)
  AnchorPart : (part : Nat) -> (ScalarTy r) -> (PageParam r)
  ||| A positioned page's position: the first row it reads, from 0, in the page's order.
  PagePosition : (PageParam r)

export
Eq (PageParam r) where
  PageRows == PageRows = True
  AnchorPart i t == AnchorPart j u = andB (i == j) (t == u)
  PagePosition == PagePosition = True
  _ == _ = False

||| What a parameter of a statement is: a scalar of its type, bound as one `$n`; a relation parameter of its heading,
||| bound as its rows (RowsBound); or a page statement's own parameter, one `$n`.
public export
data ParamKind : (0 r : Roster) -> Type where
  ParamScalar : ScalarTy r -> ParamKind r
  ParamRows : Heading r -> ParamKind r
  ParamPage : PageParam r -> ParamKind r

||| Rows a statement reads as arrays: one array per attribute of the heading, in order (a split read's, an added
||| change's or a parent's columns, filled by the function, or a values list's constants), or one array of the
||| heading's row type (a relation parameter the caller sends, ROW-ABI: one parameter per relation input), each
||| unnested into the heading's columns.
public export
data RowsBound : Nat -> Type where
  ColumnArrays : List1 (SqlExpr ar NotNull) -> RowsBound ar
  RowArray : SqlExpr ar NotNull -> RowsBound ar

||| What a statement's parameter is looked up by: a program's parameter (or a split read's rows) by its name, a nested
||| read's parent rows, which no name spells, or a page's own (its PageParam names which).
public export
data ParamKey = ByName String | ParentKey | PageKey | AddedKey QualName

export
Eq ParamKey where
  ByName a == ByName b = a == b
  ParentKey == ParentKey = True
  PageKey == PageKey = True
  AddedKey a == AddedKey b = a == b
  _ == _ = False

||| The key a rows atom's rows are bound under.
export
rowsKey : RowsSource -> ParamKey
rowsKey (RowsOfParam p) = ByName p
rowsKey RowsOfParent = ParentKey
rowsKey (RowsAdded q) = AddedKey q

||| One statement's half of a rendering, the lowering's, complete for every statement (no default to forget):
||| `stmtColumn row attr` is attribute `attr` (by position) of the context's row `row`; its scalar, relation and page
||| parameters, the claims accessor and the transaction-time stamp as that statement binds them. Each answers its SQL
||| or an internal error: a term reading what its statement does not bind is a compiler bug, never a name PostgreSQL is
||| left to refuse.
public export
record StatementSpelling (0 r : Roster) (ar : Nat) where
  constructor MkStmtSpelling
  stmtColumn : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
  ||| A scalar parameter, by its name and type, as the statement binds it.
  stmtScalarParam : String -> ScalarTy r -> Outcome (SqlExpr ar NotNull)
  ||| A relation parameter, by its key and heading, as the statement binds its rows.
  stmtRowsParam : ParamKey -> Heading r -> Outcome (RowsBound ar)
  ||| A page statement's own parameter, as the statement binds it.
  stmtPageParam : PageParam r -> Outcome (SqlExpr ar NotNull)
  ||| A claim as the statement reads it: its accessor, named by the claim's checked names (no name is parsed here).
  stmtClaim : (ClaimSpec r) -> Outcome (SqlExpr ar NotNull)
  stmtTransactionTime : Outcome (SqlExpr ar NotNull)

||| How a term is spelled: the installation's catalogue half and the statement's half.
public export
record SqlRender (0 r : Roster) (ar : Nat) where
  constructor MkSqlRender
  catalogue : (CatalogRender r)
  statement : StatementSpelling r ar

||| A catalogue's spelling for a definition (a generated column, a CHECK, a domain's predicate): its expressions call
||| the installed IMMUTABLE helpers where a statement calls the STABLE builtins they wrap (Scalar.Sql's ExprSite).
export
definitional : CatalogRender r -> CatalogRender r
definitional cat = { sqlNames $= { site := InDefinition } } cat

renderColumn : {0 r : Roster} -> {0 ar : Nat} -> SqlRender r ar -> Nat -> Nat -> Outcome (SqlExpr ar NotNull)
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

setLitSql : {0 ar : Nat} -> RosterSpell r -> SqlNames -> ScalarTy r -> QualName -> List String -> Outcome (SqlExpr ar NotNull)
setLitSql sp ns t enumQual hs =
  let elemTy = TyNamed (namedType ns enumQual) in
  mapOutcome (\codes =>
    let arr = case sort codes of
                [] => ELit (LitEmptyArray elemTy)
                cs@(_ :: _) => EArray elemTy (map (\c => ECast (ELit (LitInt (natToInteger c))) elemTy) cs) in
    case t of
      TySet _ => arr
      _ => ECast arr (sqlTypeOf sp ns t))
    (gatherAll codeOf hs)
  where
    codeOf : String -> Outcome Nat
    codeOf h = case ns.enumCode enumQual h of
      Found n => Done n
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration enumQual))))

export
sqlLit : {0 ar : Nat} -> RosterSpell r -> SqlNames -> ScalarTy r -> Literal -> Outcome (SqlExpr ar NotNull)
sqlLit sp ns t (LitSet enumQual hs) = setLitSql sp ns t enumQual hs
sqlLit sp ns t@(TyEnum d) v = case v of
    LitText x => handle (ns.enumCode (sp.slotName d) x)
    LitTyped x => handle (ns.enumCode (sp.slotName d) x)
    _ => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d))))
  where
    -- An enumeration's value is its handle's code in the installation's codebook, cast to its domain: the domain is
    -- a smallint, so the handle's text would not parse (22P02). The checker admitted the handle as one the description
    -- declares, and the codebook is carried to this description, so every declared handle holds a live code there: a
    -- handle with none is an internal error, never the author's.
    handle : Lookup Nat -> Outcome (SqlExpr ar NotNull)
    handle code = case code of
      Found n => Done (ECast (ELit (LitInt (natToInteger n))) (sqlTypeOf sp ns t))
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d)))))
sqlLit sp ns (TySet d) v = case v of
    LitTyped x => case parseSetHandles x of
      Found hs => setLitSql sp ns (TySet d) (sp.slotName d) hs
      Missing => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d))))
    _ => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d))))
sqlLit sp ns t (LitText x) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf sp ns t)) (textSql x)
sqlLit sp ns t (LitInteger i) = Done (ECast (ELit (LitInt i)) (sqlTypeOf sp ns t))
sqlLit sp ns t (LitDecimal d) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf sp ns t)) (decimalSql d)
sqlLit sp ns t (LitBool b) = Done (case t of
  TyBool => ELit (Sql.Ast.LitBool b)
  _ => ECast (ELit (Sql.Ast.LitBool b)) (sqlTypeOf sp ns t))
sqlLit sp ns t (LitTyped x) = case typedLit (sqlTypeOf sp ns t) x of
  IsTextLit l => Done (ELit l)
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))

-- The installation's sum spelling.
sums : {0 r : Roster} -> {0 ar : Nat} -> SqlRender r ar -> (SumSpelling r)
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
simpleCase : {0 ar : Nat} -> (Name -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (Name, SqlExpr ar NotNull) -> List (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
simpleCase tagOf tag first rest = case initLast first rest of
  ([], (_, e)) => Done e
  (w :: ws, (_, e)) => andThen (toWhen w) (\w' => mapOutcome (\ws' => ECaseSimple tag (w' ::: ws') e) (outcomeList ws))
  where
    toWhen : (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (Name, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
    outcomeList [] = Done []
    outcomeList (x :: xs) = andThen (toWhen x) (\x' => mapOutcome (x' ::) (outcomeList xs))

mutual
  ||| A term as SQL. Total over every term; an internal error only where the registry's arity and a term's argument
  ||| list disagree, which the term's type rules out.
  export
  exprSql : SqlRender r ar -> Expr {r} ctx tp -> Outcome (SqlExpr ar NotNull)
  exprSql r (ECol row c) = renderColumn r (rowPos row) (colPos c)
  exprSql r (EParam n t) = stmtScalarParam (statement r) n t
  exprSql r (EClaim c) = stmtClaim (statement r) c
  exprSql r (ELit t v) = sqlLit (catSpell (catalogue r)) (sqlNames (catalogue r)) t v
  exprSql r ETransactionTime = stmtTransactionTime (statement r)
  exprSql r (EStamp k _ as) =
    mapOutcome (\(t, xs) => EFnCall (Installed (Internals (root (sqlNames (catalogue r))) (ClockStamp k))) (t :: xs))
      (both (stmtTransactionTime (statement r)) (argsSql r as))
  exprSql r (EApply f as) = andThen (argsSql r as) (\xs => case listVect (fnArity f) xs of
    Found v => scalarSql (catSpell (catalogue r)) (sqlNames (catalogue r)) f v
    Missing => ice (LengthsDiffer PairArguments WholeInstallation))
  exprSql r (ECall fn t as) = mapOutcome (catCall (catalogue r) fn t) (namedSql r as)
  exprSql r (EAnd x y ys) = mapOutcome (\(x', y', ys') => joinWith OpAnd x' (y' :: ys')) (both (exprSql r x) (both (exprSql r y) (listSql r ys)))
  exprSql r (EOr x y ys) = mapOutcome (\(x', y', ys') => joinWith OpOr x' (y' :: ys')) (both (exprSql r x) (both (exprSql r y) (listSql r ys)))
  exprSql r (ENot x) = mapOutcome (EUnOp OpNot) (exprSql r x)
  exprSql r (ECond c a b) =
    mapOutcome (\(c', a', b') => ECase ((c', a') ::: []) b') (both (exprSql r c) (both (exprSql r a) (exprSql r b)))
  exprSql r (EIn x v vs) = andThen (exprSql r x) (\x' =>
      let t = exprTy x in mapOutcome (\(l, ls) => EInList x' (l ::: ls))
        (both (sqlLit (catSpell (catalogue r)) (sqlNames (catalogue r)) t v) (gatherAll (sqlLit (catSpell (catalogue r)) (sqlNames (catalogue r)) t) vs)))
  exprSql r (ESumTag _ x) = mapOutcome (sumTag (sums r)) (exprSql r x)
  exprSql r (ESumField x tag f _) = andThen (exprSql r x) (\x' => sumField (sums r) (exprTy x) x' tag f)
  exprSql r (ESumMake t tag as) = andThen (namedSql r as) (sumMake (sums r) t tag)
  -- A case analysis evaluates its tag once: CASE tag WHEN <h1's code> THEN e1 ... ELSE en END (the arms are exhaustive, so the
  -- last is the ELSE).
  -- The typer holds a case's arms as its sum's, each once, in the sum's order (Logical.Typing, GZ0234), so the last
  -- arm, the CASE's ELSE, is the sum's last arm and stands for no other.
  exprSql r (ECases x a as) = andThen (both (exprSql r x) (both (armSql r a) (armsSql r as))) (\(x', v, vs) =>
    simpleCase (sumTagOf (sums r) (exprTy x)) (sumTag (sums r) x') v vs)

  argsSql : SqlRender r ar -> Args {r} ctx ts -> Outcome (List (SqlExpr ar NotNull))
  argsSql _ ArgNil = Done []
  argsSql r (ArgCons x xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (argsSql r xs))

  namedSql : SqlRender r ar -> NamedArgs {r} ctx -> Outcome (List (String, SqlExpr ar NotNull))
  namedSql _ NamedNil = Done []
  namedSql r (NamedCons n _ x xs) = mapOutcome (\(x', xs') => (n, x') :: xs') (both (exprSql r x) (namedSql r xs))

  listSql : SqlRender r ar -> List (Expr {r} ctx tp) -> Outcome (List (SqlExpr ar NotNull))
  listSql _ [] = Done []
  listSql r (x :: xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (listSql r xs))

  -- Each arm's tag and value.
  armSql : SqlRender r ar -> CaseArm {r} ctx tp -> Outcome (Name, SqlExpr ar NotNull)
  armSql r (MkCaseArm h v) = mapOutcome (\v' => (h, v')) (exprSql r v)

  armsSql : SqlRender r ar -> List (CaseArm {r} ctx tp) -> Outcome (List (Name, SqlExpr ar NotNull))
  armsSql _ [] = Done []
  armsSql r (y :: ys) = mapOutcome (\(y', ys') => y' :: ys') (both (armSql r y) (armsSql r ys))

