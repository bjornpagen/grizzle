module Grizzle.Logical.Sql

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List1
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Names
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Names
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Names
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Names
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A sum's arm read as rows (an atom over sumArm), as its FROM item unnests it: an arm with fields is its cell's array
||| `slot` of its composite, the fields (named in declared order) its columns; a fieldless arm one row of `true` where the
||| cell's tag is the arm's `code` (at its tags enumeration's domain `tags`), none otherwise.
public export
data ArmUnnest = ArmArray SqlIdent (NonEmpty Name) | ArmTagOnly Integer QualIdent

||| How a sum type's value is spelled (Logical.SumCell's typed cell): its tag, an arm's tag as a value the tag is
||| compared with (of the sum type, by its handle), a field of an arm (of the cell's sum type), a made value of an arm,
||| its fields by name.
public export
record SumSpelling (0 r : Roster) where
  constructor MkSumSpelling
  sumTag : {0 a : Nat} -> SqlExpr a NotNull -> SqlExpr a NotNull
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  sumTagOf : {0 a : Nat} -> ScalarTy r -> (tag : String) -> Outcome (SqlExpr a NotNull)
  sumField : {0 a : Nat} -> (ScalarTy r) -> SqlExpr a NotNull -> (tag : String) -> (field : String) -> Outcome (SqlExpr a NotNull)
  sumMake : {0 a : Nat} -> (ScalarTy r) -> (tag : String) -> List (String, SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)
  sumArmUnnest : ScalarTy r -> (tag : String) -> Outcome ArmUnnest
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  sumTagOf : {0 a : Nat} -> ScalarTy r -> (tag : Name) -> Outcome (SqlExpr a NotNull)
  sumField : {0 a : Nat} -> (ScalarTy r) -> SqlExpr a NotNull -> (tag : Name) -> (field : Name) -> Outcome (SqlExpr a NotNull)
  sumMake : {0 a : Nat} -> (ScalarTy r) -> (tag : Name) -> List (String, SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)
  sumArmUnnest : ScalarTy r -> (tag : String) -> Outcome ArmUnnest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The installation's half of a rendering, built once (Logical.Build's `baseRender`): how catalogue names are
||| spelled, so every statement and the DDL spell them alike.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
||| accessor and the transaction-time stamp as that statement binds them.
public export
record StatementSpelling where
  constructor MkStatementSpelling
  stmtColumn : Nat -> Nat -> SqlExpr NotNull
  stmtParam : String -> ScalarTy -> SqlExpr NotNull
  ||| A claim by its claims declaration's and field's names, as the statement reads it (Outcome: the accessor's
  ||| spelling checks the names as Grizzle.Name's, and reports a name it cannot spell).
  stmtClaim : String -> String -> ScalarTy -> Outcome (SqlExpr NotNull)
  stmtTransactionTime : SqlExpr NotNull

||| How a term is spelled: the installation's catalogue half and the statement's half.
public export
record SqlRender where
  constructor MkSqlRender
  catalogue : CatalogRender
  statement : StatementSpelling

renderColumn : SqlRender -> Nat -> Nat -> SqlExpr NotNull
renderColumn r = stmtColumn (statement r)

renderAttribute : SqlRender -> String -> SqlIdent
renderAttribute r = catAttribute (catalogue r)

renderTable : SqlRender -> QualName -> QualIdent
renderTable r = catTable (catalogue r)

renderAlias : SqlRender -> Nat -> SqlIdent
renderAlias r = catAlias (catalogue r)

withColumns : SqlRender -> (Nat -> Nat -> SqlExpr NotNull) -> SqlRender
withColumns r col = MkSqlRender (catalogue r) ({ stmtColumn := col } (statement r))

||| The renderer under one more row: row 0 is an atom read as `alias` with heading `h`, the caller's rows follow. The
||| atom's attribute names are spelled once (a map by position), so each column reference is a lookup.
export
underAtom : SqlRender -> SqlIdent -> Heading -> SqlRender
underAtom r a h = withColumns r col
  where
    byPos : TotalMap Nat SqlIdent
    byPos = mapFromList (zip [0 .. length (attributes h)] (map (renderAttribute r . attributeName) (attributes h)))
    col : Nat -> Nat -> SqlExpr NotNull
    col Z p = case lookupMap p byPos of
      Found i => ECol a i
      Missing => ECol a (renderAttribute r "")
    col (S k) p = renderColumn r k p
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A keyset page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| or part `part` of its anchor, the cursor's value of the page order's column of that position, at the column's type.
=======
||| A page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| part `part` of a keyset page's anchor, the cursor's value of the page order's column of that position, at the column's
||| type, or a positioned page's position.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| part `part` of a keyset page's anchor, the cursor's value of the page order's column of that position, at the column's
||| type, or a positioned page's position.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A page statement's own parameter, which no term of its read names: the rows it asks (the page's size + 1),
||| part `part` of a keyset page's anchor, the cursor's value of the page order's column of that position, at the column's
||| type, or a positioned page's position.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data PageParam : (0 r : Roster) -> Type where
  PageRows : (PageParam r)
  AnchorPart : (part : Nat) -> (ScalarTy r) -> (PageParam r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| A positioned page's position: the first row it reads, from 0, in the page's order.
  PagePosition : (PageParam r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A positioned page's position: the first row it reads, from 0, in the page's order.
  PagePosition : (PageParam r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A positioned page's position: the first row it reads, from 0, in the page's order.
  PagePosition : (PageParam r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq (PageParam r) where
  PageRows == PageRows = True
  AnchorPart i t == AnchorPart j u = andB (i == j) (t == u)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  PagePosition == PagePosition = True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
  _ == _ = False

||| What a parameter of a statement is: a scalar of its type, bound as one `$n`; a relation parameter of its heading,
||| bound as one array per attribute of the heading, in order; or a page statement's own parameter, one `$n`.
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  PagePosition == PagePosition = True
  _ == _ = False

||| What a parameter of a statement is: a scalar of its type, bound as one `$n`; a relation parameter of its heading,
||| bound as its rows (RowsBound); or a page statement's own parameter, one `$n`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data ParamKind : (0 r : Roster) -> Type where
  ParamScalar : ScalarTy r -> ParamKind r
  ParamRows : Heading r -> ParamKind r
  ParamPage : PageParam r -> ParamKind r

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Rows a statement reads as arrays: one array per attribute of the heading, in order (a split read's, an added
||| change's or a parent's columns, filled by the function, or a values list's constants), or one array of the
||| heading's row type (a relation parameter the caller sends, ROW-ABI: one parameter per relation input), each
||| unnested into the heading's columns.
public export
data RowsBound : Nat -> Type where
  ColumnArrays : List1 (SqlExpr ar NotNull) -> RowsBound ar
  RowArray : SqlExpr ar NotNull -> RowsBound ar

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The SQL a parameter of its kind is bound as.
public export
ParamSql : Nat -> ParamKind r -> Type
ParamSql ar (ParamScalar _) = SqlExpr ar NotNull
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
ParamSql ar (ParamRows _) = List1 (SqlExpr ar NotNull)
=======
ParamSql ar (ParamRows _) = RowsBound ar
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ParamSql ar (ParamRows _) = RowsBound ar
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ParamSql ar (ParamPage _) = SqlExpr ar NotNull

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
||| `stmtColumn row attr` is attribute `attr` (by position) of the context's row `row`; its parameters, the claims
||| accessor and the transaction-time stamp as that statement binds them. Each answers its SQL or an internal error:
||| a term reading what its statement does not bind is a compiler bug, never a name PostgreSQL is left to refuse.
public export
record StatementSpelling (0 r : Roster) (ar : Nat) where
  constructor MkStatementSpelling
  stmtColumn : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
  ||| A parameter, by its name, as the statement binds it (its kind's SQL).
  stmtParam : ParamKey -> (k : ParamKind r) -> Outcome (ParamSql ar k)
  ||| A claim as the statement reads it: its accessor, named by the claim's checked names (no name is parsed here).
  stmtClaim : (ClaimSpec r) -> Outcome (SqlExpr ar NotNull)
  stmtTransactionTime : Outcome (SqlExpr ar NotNull)

||| How a term is spelled: the installation's catalogue half and the statement's half.
public export
record SqlRender (0 r : Roster) (ar : Nat) where
  constructor MkSqlRender
  catalogue : (CatalogRender r)
  statement : StatementSpelling r ar

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
||| A catalogue's spelling for a definition (a generated column, a CHECK, a domain's predicate): its expressions call
||| the installed IMMUTABLE helpers where a statement calls the STABLE builtins they wrap (Scalar.Sql's ExprSite).
export
definitional : CatalogRender r -> CatalogRender r
definitional cat = { sqlNames $= { site := InDefinition } } cat

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
renderColumn : {0 r : Roster} -> {0 ar : Nat} -> SqlRender r ar -> Nat -> Nat -> Outcome (SqlExpr ar NotNull)
renderColumn r = stmtColumn (statement r)

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalSql f)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A text as a SQL literal: every text grizzle holds is NFC and free of U+0000 (the checker and the boundary refuse it),
-- so a U+0000 here is an internal error.
textSql : String -> Outcome SqlLit
textSql x = case textLit x of
  IsTextLit l => Done l
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TextHasNul => Internal (MkIce "Logical.Sql: a text holding U+0000")
=======
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          else Internal (MkIce ("Logical.Sql: not a decimal: " ++ x))
      _ => Internal (MkIce ("Logical.Sql: not a decimal: " ++ x))

sqlLit : SqlNames -> ScalarTy -> Literal -> Outcome (SqlExpr NotNull)
sqlLit ns t (LitText x) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf ns t)) (textSql x)
sqlLit ns t (LitInteger i) = Done (ECast (ELit (LitInt i)) (sqlTypeOf ns t))
sqlLit ns t (LitDecimal d) = mapOutcome (\l => ECast (ELit l) (sqlTypeOf ns t)) (decimalSql d)
sqlLit ns t (LitBool b) = Done (case t of
  TyBool => ELit (Sql.Ast.LitBool b)
  _ => ECast (ELit (Sql.Ast.LitBool b)) (sqlTypeOf ns t))
sqlLit ns t (LitTyped x) = case typedLit (sqlTypeOf ns t) x of
  IsTextLit l => Done (ELit l)
  TextHasNul => Internal (MkIce "Logical.Sql: a typed literal holding U+0000")

ice : String -> Outcome a
ice m = Internal (MkIce ("Logical.Sql: " ++ m))

-- The sum spelling a sum term needs (an installation without sum types has none, and holds no sum term).
sums : SqlRender -> Outcome SumSpelling
sums r = case catSums (catalogue r) of
  SumRendered sp => Done sp
  NoSumRender => ice "a sum term in an installation whose catalogue holds no sum type"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          else ice (Unadmitted (AdmittedDecimal WholeInstallation))
      _ => ice (Unadmitted (AdmittedDecimal WholeInstallation))

export
sqlLit : {0 ar : Nat} -> RosterSpell r -> SqlNames -> ScalarTy r -> Literal -> Outcome (SqlExpr ar NotNull)
sqlLit sp ns t@(TyEnum d) v = case v of
    LitText x => handle x
    LitTyped x => handle x
    _ => ice (Unproduced ShapeNonHandle (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d))))
  where
    -- An enumeration's value is its handle's code in the installation's codebook, cast to its domain: the domain is
    -- a smallint, so the handle's text would not parse (22P02). The checker admitted the handle as one the description
    -- declares, and the codebook is carried to this description, so every declared handle holds a live code there: a
    -- handle with none is an internal error, never the author's.
    handle : String -> Outcome (SqlExpr ar NotNull)
    handle x = case ns.enumCode (sp.slotName d) x of
      Found n => Done (ECast (ELit (LitInt (natToInteger n))) (sqlTypeOf sp ns t))
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration (sp.slotName d)))))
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

listVect : (n : Nat) -> List a -> Lookup (Vect n a)
listVect Z [] = Found []
listVect (S k) (x :: xs) = case listVect k xs of
  Found v => Found (x :: v)
  Missing => Missing
listVect _ _ = Missing


<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
joinWith : BinOp -> SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
=======
joinWith : {0 ar : Nat} -> BinOp -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
joinWith : {0 ar : Nat} -> BinOp -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
joinWith : {0 ar : Nat} -> BinOp -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
joinWith : {0 ar : Nat} -> BinOp -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
joinWith _ x [] = x
joinWith op x (y :: ys) = joinWith op (EBinOp op x y) ys

-- A non-empty list as its elements before the last, and the last.
initLast : a -> List a -> (List a, a)
initLast x [] = ([], x)
initLast x (y :: ys) = case initLast y ys of
  (i, l) => (x :: i, l)

-- The arms (tag, value) as a simple CASE over the tag, the last arm its ELSE.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
simpleCase : SqlExpr NotNull -> (String, SqlExpr NotNull) -> List (String, SqlExpr NotNull) -> Outcome (SqlExpr NotNull)
simpleCase tag first rest = case initLast first rest of
  ([], (_, e)) => Done e
  (w :: ws, (_, e)) => andThen (toWhen w) (\w' => mapOutcome (\ws' => ECaseSimple tag (w' ::: ws') e) (outcomeList ws))
  where
    toWhen : (String, SqlExpr NotNull) -> Outcome (SqlExpr NotNull, SqlExpr NotNull)
    toWhen (h, v) = mapOutcome (\l => (ELit l, v)) (textSql h)
    outcomeList : List (String, SqlExpr NotNull) -> Outcome (List (SqlExpr NotNull, SqlExpr NotNull))
=======
simpleCase : {0 ar : Nat} -> (String -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (String, SqlExpr ar NotNull) -> List (String, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
=======
simpleCase : {0 ar : Nat} -> (Name -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (Name, SqlExpr ar NotNull) -> List (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
simpleCase : {0 ar : Nat} -> (Name -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (Name, SqlExpr ar NotNull) -> List (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
simpleCase : {0 ar : Nat} -> (Name -> Outcome (SqlExpr ar NotNull)) -> SqlExpr ar NotNull -> (Name, SqlExpr ar NotNull) -> List (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
simpleCase tagOf tag first rest = case initLast first rest of
  ([], (_, e)) => Done e
  (w :: ws, (_, e)) => andThen (toWhen w) (\w' => mapOutcome (\ws' => ECaseSimple tag (w' ::: ws') e) (outcomeList ws))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    toWhen : (String, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (String, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    toWhen : (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (Name, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    toWhen : (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (Name, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    toWhen : (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull, SqlExpr ar NotNull)
    toWhen (h, v) = mapOutcome (\l => (l, v)) (tagOf h)
    outcomeList : List (Name, SqlExpr ar NotNull) -> Outcome (List (SqlExpr ar NotNull, SqlExpr ar NotNull))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    outcomeList [] = Done []
    outcomeList (x :: xs) = andThen (toWhen x) (\x' => mapOutcome (x' ::) (outcomeList xs))

mutual
  ||| A term as SQL. Total over every term; an internal error only where the registry's arity and a term's argument
  ||| list disagree, which the term's type rules out.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprSql : SqlRender -> Expr ctx tp -> Outcome (SqlExpr NotNull)
  exprSql r (ECol row c) = Done (renderColumn r (rowPos row) (colPos c))
  exprSql r (EParam n t) = Done (stmtParam (statement r) n t)
  exprSql r (EClaim c f t) = stmtClaim (statement r) c f t
  exprSql r (ELit t v) = sqlLit (sqlNames (catalogue r)) t v
  exprSql r ETransactionTime = Done (stmtTransactionTime (statement r))
  exprSql r (EApply f as) = andThen (argsSql r as) (\xs => case listVect (fnArity f) xs of
    Found v => Done (scalarSql (sqlNames (catalogue r)) f v)
    Missing => ice "a scalar function applied to another number of arguments than its arity")
  exprSql r (ECall fn t as) = mapOutcome (catCall (catalogue r) fn t) (namedSql r as)
  exprSql r (EAnd x xs) = mapOutcome (\(x', xs') => joinWith OpAnd x' xs') (both (exprSql r x) (listSql r xs))
  exprSql r (EOr x xs) = mapOutcome (\(x', xs') => joinWith OpOr x' xs') (both (exprSql r x) (listSql r xs))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprSql : SqlRender r ar -> Expr {r} ctx tp -> Outcome (SqlExpr ar NotNull)
  exprSql r (ECol row c) = renderColumn r (rowPos row) (colPos c)
  exprSql r (EParam n t) = stmtParam (statement r) (ByName n) (ParamScalar t)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprSql r (ENot x) = mapOutcome (EUnOp OpNot) (exprSql r x)
  exprSql r (ECond c a b) =
    mapOutcome (\(c', a', b') => ECase ((c', a') ::: []) b') (both (exprSql r c) (both (exprSql r a) (exprSql r b)))
  exprSql r (EIn x v vs) = andThen (exprSql r x) (\x' =>
      let t = exprTy x in mapOutcome (\(l, ls) => EInList x' (l ::: ls))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (both (sqlLit (sqlNames (catalogue r)) t v) (gatherAll (sqlLit (sqlNames (catalogue r)) t) vs)))
  exprSql r (ESumTag _ x) = andThen (sums r) (\sp => mapOutcome (sumTag sp) (exprSql r x))
  exprSql r (ESumField x tag f _) = andThen (sums r) (\sp => mapOutcome (\x' => sumField sp x' tag f) (exprSql r x))
  exprSql r (ESumMake t tag as) = andThen (sums r) (\sp => mapOutcome (sumMake sp t tag) (namedSql r as))
  -- A case analysis evaluates its tag once: CASE tag WHEN 'h1' THEN e1 ... ELSE en END (the arms are exhaustive, so the
  -- last is the ELSE).
  exprSql r (ECases x a as) = andThen (both (exprSql r x) (both (armSql r a) (armsSql r as))) (\(x', v, vs) =>
    andThen (sums r) (\sp => simpleCase (sumTag sp x') v vs))

  argsSql : SqlRender -> Args ctx ts -> Outcome (List (SqlExpr NotNull))
  argsSql _ ArgNil = Done []
  argsSql r (ArgCons x xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (argsSql r xs))

  namedSql : SqlRender -> NamedArgs ctx -> Outcome (List (String, SqlExpr NotNull))
  namedSql _ NamedNil = Done []
  namedSql r (NamedCons n _ x xs) = mapOutcome (\(x', xs') => (n, x') :: xs') (both (exprSql r x) (namedSql r xs))

  listSql : SqlRender -> List (Expr ctx tp) -> Outcome (List (SqlExpr NotNull))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  listSql _ [] = Done []
  listSql r (x :: xs) = mapOutcome (\(x', xs') => x' :: xs') (both (exprSql r x) (listSql r xs))

  -- Each arm's tag and value.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
    [FromTable t a] (WhereExpr (conjunction conds)) [] NoHaving)) [] NoLimit NoOffset NoRowLock

-- The renderer under a dependent join's left row. In a row predicate that row has no attribute (its heading is the
-- empty heading Logical.Build gives the predicate's relation), so no term reads it and row 0 is never rendered.
underLeft : SqlRender -> SqlRender
underLeft r = withColumns r col
  where
    col : Nat -> Nat -> SqlExpr NotNull
    col Z _ = ELit (Sql.Ast.LitBool True)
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
  predSql _ _ _ = ice "a row predicate of a shape Logical.Build does not give"

  -- The right side of a semijoin or antijoin: one catalogue relation under the predicate's row.
  innerSql : SqlRender -> Nat -> Rel renv cenv h -> Outcome SelectStmt
  innerSql r d (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q hd _))) sel _ _ _) =
    let a = renderAlias r d
        r' = underAtom r a hd in
    mapOutcome (existsOver (renderTable r q) a) (listSql r' sel)
  innerSql _ _ _ = ice "a semijoin's right side of a shape Logical.Build does not give"

||| A row predicate as one NOT NULL boolean (RLS USING / WITH CHECK, a guard's test): its conjuncts, its semijoins as
||| EXISTS and its antijoins as NOT EXISTS. The checked row is read through `checked`, an identifier that qualifies
||| its columns (the policy's table, or the row's alias), never as bare columns, which an inner relation sharing an
||| attribute name would capture. Inner relations take aliases `renderAlias from`, `from + 1`, ...; the answer holds
||| the next free one, so several predicates in one statement never share an alias (`renderAlias` must spell no name
||| `checked` can be).
export
rowPredSql : SqlRender -> (checked : SqlIdent) -> (from : Nat) -> RowPred -> Outcome (Nat, SqlExpr NotNull)
rowPredSql r checked from (MkRowPred h _ body) = predSql (underAtom r checked h) from body
=======
  armSql : SqlRender r ar -> CaseArm {r} ctx tp -> Outcome (String, SqlExpr ar NotNull)
  armSql r (MkCaseArm h v) = mapOutcome (\v' => (h, v')) (exprSql r v)

  armsSql : SqlRender r ar -> List (CaseArm {r} ctx tp) -> Outcome (List (String, SqlExpr ar NotNull))
  armsSql _ [] = Done []
  armsSql r (y :: ys) = mapOutcome (\(y', ys') => y' :: ys') (both (armSql r y) (armsSql r ys))

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armSql : SqlRender r ar -> CaseArm {r} ctx tp -> Outcome (Name, SqlExpr ar NotNull)
  armSql r (MkCaseArm h v) = mapOutcome (\v' => (h, v')) (exprSql r v)

  armsSql : SqlRender r ar -> List (CaseArm {r} ctx tp) -> Outcome (List (Name, SqlExpr ar NotNull))
  armsSql _ [] = Done []
  armsSql r (y :: ys) = mapOutcome (\(y', ys') => y' :: ys') (both (armSql r y) (armsSql r ys))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
