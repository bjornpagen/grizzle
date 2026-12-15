||| A tuple constraint as the compiler holds it: a Boolean term over one row of exactly its relation's heading that
||| reads nothing but that row, literals and immutable built-in functions of them, so PostgreSQL checks it as the
||| relation's table CHECK on every row a statement inserts or updates (AxCheckPerRow), and a row is refused exactly
||| where the term is false (AxBuiltinNullity: no built-in term of NOT NULL arguments is NULL, so no row passes a CHECK
||| by being NULL).
|||
||| `RowLocal` is the proof that a term is such a term; `rowLocal` decides it, naming the first term that is not.
||| A TupleCheck holds that proof (erased), so the DDL cannot be handed a CHECK reading a parameter, a claim, the
||| transaction time, a declared function or a stable function.
module Grizzle.Logical.Tuple

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
mutual
  ||| A term that reads only its context's rows, literals and immutable built-in functions of them.
  public export
  data RowLocal : Expr ctx t -> Type where
    LocalCol : RowLocal (ECol r c)
    LocalLit : RowLocal (ELit t v)
    LocalApply : (0 immutable : fnVolatility f = Immutable) -> ArgsLocal as -> RowLocal (EApply f as)
    LocalAnd : RowLocal x -> ListLocal xs -> RowLocal (EAnd x xs)
    LocalOr : RowLocal x -> ListLocal xs -> RowLocal (EOr x xs)
    LocalNot : RowLocal x -> RowLocal (ENot x)
    LocalCond : RowLocal c -> RowLocal a -> RowLocal b -> RowLocal (ECond c a b)
    LocalIn : RowLocal x -> RowLocal (EIn x v vs)
    LocalSumTag : RowLocal x -> RowLocal (ESumTag tagTy x)
    LocalSumField : RowLocal x -> RowLocal (ESumField x handle field tp)
    LocalSumMake : NamedLocal as -> RowLocal (ESumMake sumTy handle as)
    LocalCases : RowLocal x -> ArmLocal a -> ArmsLocal as -> RowLocal (ECases x a as)

  public export
  data ArgsLocal : Args ctx ts -> Type where
    ArgsNil : ArgsLocal ArgNil
    ArgsCons : RowLocal x -> ArgsLocal xs -> ArgsLocal (ArgCons x xs)

  public export
  data NamedLocal : NamedArgs ctx -> Type where
    NamedNilLocal : NamedLocal NamedNil
    NamedConsLocal : RowLocal x -> NamedLocal xs -> NamedLocal (NamedCons n tp x xs)

  public export
  data ListLocal : List (Expr ctx t) -> Type where
    ListNil : ListLocal []
    ListCons : RowLocal x -> ListLocal xs -> ListLocal (x :: xs)

  public export
  data ArmLocal : CaseArm ctx t -> Type where
    MkArmLocal : RowLocal x -> ArmLocal (MkCaseArm handle x)

  public export
  data ArmsLocal : List (CaseArm ctx t) -> Type where
    ArmsNil : ArmsLocal []
    ArmsCons : ArmLocal a -> ArmsLocal as -> ArmsLocal (a :: as)

||| Whether a term reads only its row: the proof, or what the first term that does not reads.
public export
data RowLocalCheck : Expr ctx t -> Type where
  IsRowLocal : RowLocal e -> RowLocalCheck e
  NotRowLocal : RowForeign -> RowLocalCheck e

-- Each decision below is one pass over the term, stopping at its first foreign term.
mutual
  export
  rowLocal : (e : Expr ctx t) -> RowLocalCheck e
  rowLocal (ECol _ _) = IsRowLocal LocalCol
  rowLocal (ELit _ _) = IsRowLocal LocalLit
  rowLocal (EParam _ _) = NotRowLocal ReadsParameter
  rowLocal (EClaim _ _ _) = NotRowLocal ReadsClaim
  rowLocal ETransactionTime = NotRowLocal ReadsTransactionTime
  rowLocal (ECall fn _ _) = NotRowLocal (CallsFunction fn)
  rowLocal (EApply f as) with (fnVolatility f) proof immutable
    _ | Stable = NotRowLocal (CallsStable (fnKey f))
    _ | Immutable = case argsLocal as of
      Right ok => IsRowLocal (LocalApply immutable ok)
      Left why => NotRowLocal why
  rowLocal (EAnd x xs) = case (rowLocal x, listLocal xs) of
    (IsRowLocal a, Right b) => IsRowLocal (LocalAnd a b)
    (NotRowLocal why, _) => NotRowLocal why
    (_, Left why) => NotRowLocal why
  rowLocal (EOr x xs) = case (rowLocal x, listLocal xs) of
    (IsRowLocal a, Right b) => IsRowLocal (LocalOr a b)
    (NotRowLocal why, _) => NotRowLocal why
    (_, Left why) => NotRowLocal why
  rowLocal (ENot x) = case rowLocal x of
    IsRowLocal a => IsRowLocal (LocalNot a)
    NotRowLocal why => NotRowLocal why
  rowLocal (ECond c a b) = case (rowLocal c, rowLocal a, rowLocal b) of
    (IsRowLocal p, IsRowLocal q, IsRowLocal r) => IsRowLocal (LocalCond p q r)
    (NotRowLocal why, _, _) => NotRowLocal why
    (_, NotRowLocal why, _) => NotRowLocal why
    (_, _, NotRowLocal why) => NotRowLocal why
  rowLocal (EIn x _ _) = case rowLocal x of
    IsRowLocal a => IsRowLocal (LocalIn a)
    NotRowLocal why => NotRowLocal why
  rowLocal (ESumTag _ x) = case rowLocal x of
    IsRowLocal a => IsRowLocal (LocalSumTag a)
    NotRowLocal why => NotRowLocal why
  rowLocal (ESumField x _ _ _) = case rowLocal x of
    IsRowLocal a => IsRowLocal (LocalSumField a)
    NotRowLocal why => NotRowLocal why
  rowLocal (ESumMake _ _ as) = case namedLocal as of
    Right a => IsRowLocal (LocalSumMake a)
    Left why => NotRowLocal why
  rowLocal (ECases x a as) = case (rowLocal x, armLocal a, armsLocal as) of
    (IsRowLocal p, Right q, Right r) => IsRowLocal (LocalCases p q r)
    (NotRowLocal why, _, _) => NotRowLocal why
    (_, Left why, _) => NotRowLocal why
    (_, _, Left why) => NotRowLocal why

  argsLocal : (as : Args ctx ts) -> Either RowForeign (ArgsLocal as)
  argsLocal ArgNil = Right ArgsNil
  argsLocal (ArgCons x xs) = case rowLocal x of
    IsRowLocal a => map (ArgsCons a) (argsLocal xs)
    NotRowLocal why => Left why

  namedLocal : (as : NamedArgs ctx) -> Either RowForeign (NamedLocal as)
  namedLocal NamedNil = Right NamedNilLocal
  namedLocal (NamedCons _ _ x xs) = case rowLocal x of
    IsRowLocal a => map (NamedConsLocal a) (namedLocal xs)
    NotRowLocal why => Left why

  listLocal : (xs : List (Expr ctx t)) -> Either RowForeign (ListLocal xs)
  listLocal [] = Right ListNil
  listLocal (x :: xs) = case rowLocal x of
    IsRowLocal a => map (ListCons a) (listLocal xs)
    NotRowLocal why => Left why

  armLocal : (a : CaseArm ctx t) -> Either RowForeign (ArmLocal a)
  armLocal (MkCaseArm _ x) = case rowLocal x of
    IsRowLocal a => Right (MkArmLocal a)
    NotRowLocal why => Left why

  armsLocal : (as : List (CaseArm ctx t)) -> Either RowForeign (ArmsLocal as)
  armsLocal [] = Right ArmsNil
  armsLocal (a :: as) = case armLocal a of
    Right p => map (ArmsCons p) (armsLocal as)
    Left why => Left why
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parameters {0 rr : Roster}

  mutual
    ||| A term that reads only its context's rows, literals and immutable built-in functions of them.
    public export
    data RowLocal : Expr {r = rr} ctx t -> Type where
      LocalCol : RowLocal (ECol row c)
      LocalLit : RowLocal (ELit t v)
      LocalApply : (0 immutable : fnStability f = IsImmutable) -> ArgsLocal as -> RowLocal (EApply f as)
      LocalAnd : RowLocal x -> RowLocal y -> ListLocal ys -> RowLocal (EAnd x y ys)
      LocalOr : RowLocal x -> RowLocal y -> ListLocal ys -> RowLocal (EOr x y ys)
      LocalNot : RowLocal x -> RowLocal (ENot x)
      LocalCond : RowLocal c -> RowLocal a -> RowLocal b -> RowLocal (ECond c a b)
      LocalIn : RowLocal x -> RowLocal (EIn x v vs)
      LocalSumTag : RowLocal x -> RowLocal (ESumTag tagTy x)
      LocalSumField : RowLocal x -> RowLocal (ESumField x handle field tp)
      LocalSumMake : NamedLocal as -> RowLocal (ESumMake sumTy handle as)
      LocalCases : RowLocal x -> ArmLocal a -> ArmsLocal as -> RowLocal (ECases x a as)

    public export
    data ArgsLocal : Args {r = rr} ctx ts -> Type where
      ArgsNil : ArgsLocal ArgNil
      ArgsCons : RowLocal x -> ArgsLocal xs -> ArgsLocal (ArgCons x xs)

    public export
    data NamedLocal : NamedArgs {r = rr} ctx -> Type where
      NamedNilLocal : NamedLocal NamedNil
      NamedConsLocal : RowLocal x -> NamedLocal xs -> NamedLocal (NamedCons n tp x xs)

    public export
    data ListLocal : List (Expr {r = rr} ctx t) -> Type where
      ListNil : ListLocal []
      ListCons : RowLocal x -> ListLocal xs -> ListLocal (x :: xs)

    public export
    data ArmLocal : CaseArm {r = rr} ctx t -> Type where
      MkArmLocal : RowLocal x -> ArmLocal (MkCaseArm handle x)

    public export
    data ArmsLocal : List (CaseArm {r = rr} ctx t) -> Type where
      ArmsNil : ArmsLocal []
      ArmsCons : ArmLocal a -> ArmsLocal as -> ArmsLocal (a :: as)

  ||| What the first term that is not row-local reads, in any scope: a foreign read, or a call of a declared function
  ||| (which Logical.Typing refuses at its node on a row, so a typed row term holds none).
  public export
  data NotLocal : LocalScope -> Type where
    ReadsForeign : {0 s : LocalScope} -> ForeignRead s -> NotLocal s
    ||| A cast pg_proc marks STABLE: a foreign read its refusal names by its types (`stableBuiltin`).
    CallsStableCast : {0 s : LocalScope} -> StableCast rr -> NotLocal s
    CallsDeclared : {0 s : LocalScope} -> NotLocal s

  ||| Whether a term reads only its row: the proof, or what the first term that does not reads.
  public export
  data RowLocalCheck : LocalScope -> Expr {r = rr} ctx t -> Type where
    IsRowLocal : {0 s : LocalScope} -> RowLocal e -> RowLocalCheck s e
    NotRowLocal : {0 s : LocalScope} -> NotLocal s -> RowLocalCheck s e

  ||| A check as its proof or what the first foreign term reads.
  export
  localEither : {0 s : LocalScope} -> {0 e : Expr {r = rr} ctx t} -> RowLocalCheck s e -> Either (NotLocal s) (RowLocal e)
  localEither (IsRowLocal a) = Right a
  localEither (NotRowLocal why) = Left why

  -- Each decision below is one pass over the term, stopping at its first foreign term.
  mutual
    export
    rowLocal : {0 s : LocalScope} -> (e : Expr {r = rr} ctx t) -> RowLocalCheck s e
    rowLocal (ECol _ _) = IsRowLocal LocalCol
    rowLocal (ELit _ _) = IsRowLocal LocalLit
    rowLocal (EParam _ _) = NotRowLocal (ReadsForeign ReadsParameter)
    rowLocal (EClaim _) = NotRowLocal (ReadsForeign ReadsClaim)
    rowLocal ETransactionTime = NotRowLocal (ReadsForeign ReadsTransactionTime)
    rowLocal (EStamp _ _ _) = NotRowLocal (ReadsForeign ReadsTransactionTime)
    rowLocal (ECall _ _ _) = NotRowLocal CallsDeclared
    rowLocal (EApply f as) with (fnStability f) proof immutable
      _ | IsStable c = NotRowLocal (CallsStableCast c)
      _ | IsImmutable = case argsLocal as of
        Right ok => IsRowLocal (LocalApply immutable ok)
        Left why => NotRowLocal why
    rowLocal (EAnd x y ys) = case (rowLocal x, rowLocal y, listLocal ys) of
      (IsRowLocal a, IsRowLocal b, Right c) => IsRowLocal (LocalAnd a b c)
      (NotRowLocal why, _, _) => NotRowLocal why
      (_, NotRowLocal why, _) => NotRowLocal why
      (_, _, Left why) => NotRowLocal why
    rowLocal (EOr x y ys) = case (rowLocal x, rowLocal y, listLocal ys) of
      (IsRowLocal a, IsRowLocal b, Right c) => IsRowLocal (LocalOr a b c)
      (NotRowLocal why, _, _) => NotRowLocal why
      (_, NotRowLocal why, _) => NotRowLocal why
      (_, _, Left why) => NotRowLocal why
    rowLocal (ENot x) = case localEither (rowLocal x) of
      Right a => IsRowLocal (LocalNot a)
      Left why => NotRowLocal why
    rowLocal (ECond c a b) = case (rowLocal c, rowLocal a, rowLocal b) of
      (IsRowLocal p, IsRowLocal q, IsRowLocal rr) => IsRowLocal (LocalCond p q rr)
      (NotRowLocal why, _, _) => NotRowLocal why
      (_, NotRowLocal why, _) => NotRowLocal why
      (_, _, NotRowLocal why) => NotRowLocal why
    rowLocal (EIn x _ _) = case localEither (rowLocal x) of
      Right a => IsRowLocal (LocalIn a)
      Left why => NotRowLocal why
    rowLocal (ESumTag _ x) = case localEither (rowLocal x) of
      Right a => IsRowLocal (LocalSumTag a)
      Left why => NotRowLocal why
    rowLocal (ESumField x _ _ _) = case localEither (rowLocal x) of
      Right a => IsRowLocal (LocalSumField a)
      Left why => NotRowLocal why
    rowLocal (ESumMake _ _ as) = case namedLocal as of
      Right a => IsRowLocal (LocalSumMake a)
      Left why => NotRowLocal why
    rowLocal (ECases x a as) = case (rowLocal x, armLocal a, armsLocal as) of
      (IsRowLocal p, Right q, Right rr) => IsRowLocal (LocalCases p q rr)
      (NotRowLocal why, _, _) => NotRowLocal why
      (_, Left why, _) => NotRowLocal why
      (_, _, Left why) => NotRowLocal why

    argsLocal : {0 s : LocalScope} -> (as : Args {r = rr} ctx ts) -> Either (NotLocal s) (ArgsLocal as)
    argsLocal ArgNil = Right ArgsNil
    argsLocal (ArgCons x xs) = case localEither (rowLocal x) of
      Right a => map (ArgsCons a) (argsLocal xs)
      Left why => Left why

    namedLocal : {0 s : LocalScope} -> (as : NamedArgs {r = rr} ctx) -> Either (NotLocal s) (NamedLocal as)
    namedLocal NamedNil = Right NamedNilLocal
    namedLocal (NamedCons _ _ x xs) = case localEither (rowLocal x) of
      Right a => map (NamedConsLocal a) (namedLocal xs)
      Left why => Left why

    listLocal : {0 s : LocalScope} -> (xs : List (Expr {r = rr} ctx t)) -> Either (NotLocal s) (ListLocal xs)
    listLocal [] = Right ListNil
    listLocal (x :: xs) = case localEither (rowLocal x) of
      Right a => map (ListCons a) (listLocal xs)
      Left why => Left why

    armLocal : {0 s : LocalScope} -> (a : CaseArm {r = rr} ctx t) -> Either (NotLocal s) (ArmLocal a)
    armLocal (MkCaseArm _ x) = case localEither (rowLocal x) of
      Right a => Right (MkArmLocal a)
      Left why => Left why

    armsLocal : {0 s : LocalScope} -> (as : List (CaseArm {r = rr} ctx t)) -> Either (NotLocal s) (ArmsLocal as)
    armsLocal [] = Right ArmsNil
    armsLocal (a :: as) = case armLocal a of
      Right p => map (ArmsCons p) (armsLocal as)
      Left why => Left why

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

||| One tuple constraint of a relation of heading `h`: where it is declared, and its predicate over one row of exactly
||| that heading, with the proof that it reads that row alone. Built only by `tupleCheck` (its constructor is this
||| module's).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record TupleCheck (h : Heading) where
  constructor MkTupleCheck
  checkPath : DeclPath
  checkAt : JsonPath
  checkPred : Expr [h] TyBool
  0 checkLocal : RowLocal checkPred
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record TupleCheck {0 r : Roster} (h : Heading r) where
  constructor MkTupleCheck
  checkPath : DeclPath
  checkAt : JsonPath
  checkPred : Expr {r} [h] TyBool
  0 checkLocal : RowLocal {rr = r} checkPred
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

||| The constraint a tuple check enforces.
export
tupleCheckPath : TupleCheck h -> DeclPath
tupleCheckPath = (.checkPath)

||| A tuple check's predicate (its RowLocal proof stays with it, erased).
export
tupleCheckPred : TupleCheck h -> Expr [h] TyBool
tupleCheckPred = (.checkPred)

||| A tuple constraint's predicate as a TupleCheck, or what it reads that its row does not hold.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
tupleCheck : DeclPath -> JsonPath -> (p : Expr [h] TyBool) -> Either RowForeign (TupleCheck h)
tupleCheck path at p = case rowLocal p of
  IsRowLocal local => Right (MkTupleCheck path at p local)
  NotRowLocal why => Left why

-- The spelling of a name no column, parameter or claim has: unreachable for a RowLocal term (it reads none of them).
-- If it were reached, PostgreSQL refuses the CHECK (`x_4294967295` names no column of the table), never a value.
unreachableName : SqlExpr NotNull
unreachableName = EUnqualCol (spell (Variable 4294967295))

||| A tuple check as the CHECK's SQL: the predicate under bare columns of its own table (attribute i of row 0 is the
||| column the catalogue spells for the heading's i-th attribute).
export
tupleCheckSql : CatalogRender -> (h : Heading) -> TupleCheck h -> Outcome (SqlExpr NotNull)
tupleCheckSql cat h c = exprSql (MkSqlRender cat statement) c.checkPred
  where
    byPos : List SqlIdent
    byPos = map (catAttribute cat . attributeName) (attributes h)

    column : Nat -> Nat -> SqlExpr NotNull
    column Z i = case indexList i byPos of
      Found n => EUnqualCol n
      Missing => unreachableName
    column (S _) _ = unreachableName

    statement : StatementSpelling
    statement = MkStatementSpelling column (\_, _ => unreachableName) (\_, _, _ => Internal (MkIce "a claim in a tuple check: rowLocal admits none")) unreachableName
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
tupleCheck : {0 s : LocalScope} -> DeclPath -> JsonPath -> (p : Expr {r} [h] TyBool) -> Either (NotLocal {rr = r} s) (TupleCheck h)
tupleCheck path at p = case localEither (rowLocal p) of
  Right local => Right (MkTupleCheck path at p local)
  Left why => Left why

-- What a RowLocal term never reads (a position past its row, another row, a parameter, a claim, the stamp): reached,
-- an internal error about its row's relation.
notRowLocal : (Heading r) -> Fault -> Outcome a
notRowLocal _ f = Internal (MkIce InLogicalSql f)

||| A term over one row of `h` that reads that row alone, as SQL with each of the row's columns spelled by `column`
||| (given the catalogue's identifier for the attribute): bare in its own table's DDL, or a statement alias's column
||| where a write verifies a supplied value against it. The one spelling of a row term.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rowTermSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> SqlExpr ar NotNull) -> (e : Expr {r} [h] t)
=======
rowTermSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> (e : Expr {r} [h] t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
rowTermSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> (e : Expr {r} [h] t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              -> (0 local : RowLocal e) -> Outcome (SqlExpr ar NotNull)
rowTermSqlOver cat h spellCol e _ = exprSql (MkSqlRender cat statement) e
  where
    subject : Subject
    subject = WholeInstallation

    byPos : List SqlIdent
    byPos = map (catAttribute cat . attributeName) (attributes h)

    column : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
    column Z i = case indexList i byPos of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      Found n => Done (spellCol n)
=======
      Found n => spellCol n
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Found n => spellCol n
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Missing => notRowLocal h (PastItsEnd MAttribute subject)
    column (S _) _ = notRowLocal h (PastItsEnd MRow subject)

    statement : (StatementSpelling r) ar
    statement = MkStatementSpelling column (\_, _ => notRowLocal h (Missed (LookupMember MParameter subject)))
                  (\_ => notRowLocal h (Missed (LookupMember MClaim subject))) (notRowLocal h (Unproduced ShapeRowPredicate subject))

||| A row term under bare columns of its own table (attribute i of row 0 is the column the catalogue spells for the
||| heading's i-th attribute): a table CHECK's predicate, a generated column's term.
export
rowTermSql : (CatalogRender r) -> (h : (Heading r)) -> (e : Expr {r} [h] t) -> (0 local : RowLocal e) -> Outcome (SqlExpr 0 NotNull)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rowTermSql cat h e local = rowTermSqlOver cat h EUnqualCol e local
=======
rowTermSql cat h e local = rowTermSqlOver (definitional cat) h (\n => Done (EUnqualCol n)) e local
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
rowTermSql cat h e local = rowTermSqlOver cat h (\n => Done (EUnqualCol n)) e local
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A tuple check as SQL, each of its row's columns spelled by `column`: a refinement's predicate over VALUE, its one
||| attribute spelled EDomainValue (a domain CHECK, or a column's CHECK that the printer reads VALUE as the column).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
tupleCheckSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> SqlExpr ar NotNull) -> TupleCheck h
=======
tupleCheckSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> TupleCheck h
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tupleCheckSqlOver : {0 ar : Nat} -> (CatalogRender r) -> (h : (Heading r)) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> TupleCheck h
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 -> Outcome (SqlExpr ar NotNull)
tupleCheckSqlOver cat h column c = rowTermSqlOver cat h column c.checkPred c.checkLocal

||| A tuple check as the CHECK's SQL.
export
tupleCheckSql : (CatalogRender r) -> (h : (Heading r)) -> TupleCheck h -> Outcome (SqlExpr 0 NotNull)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
tupleCheckSql cat h c = tupleCheckSqlOver cat h EUnqualCol c
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
tupleCheckSql cat h c = tupleCheckSqlOver (definitional cat) h (\n => Done (EUnqualCol n)) c
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tupleCheckSql cat h c = tupleCheckSqlOver cat h (\n => Done (EUnqualCol n)) c
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
