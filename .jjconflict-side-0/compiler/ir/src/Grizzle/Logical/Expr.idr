module Grizzle.Logical.Expr

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Decidable.Equality
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Decidable.Equality
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Decidable.Equality
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Decidable.Equality
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Bits
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Scalar.Registry

%default total

-- The logical IR's scalar terms. A term is typed by its ScalarTy (typmod included, so numeric(10,2) and numeric are
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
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
import public Grizzle.Logical.Claim

%default total

-- The logical IR's scalar terms. A term is typed by its (ScalarTy r) (typmod included, so numeric(10,2) and numeric are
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
-- two types) and indexed by its row context: the headings of the rows it may read, innermost first. A column is a
-- row position and a field position, each carrying an erased proof that the context holds it, so a term can never
-- name a row no enclosing operator has bound. Relations never appear inside a term: every correlated construct
-- (EXISTS, NOT EXISTS, a lookup that yields one row) is a dependent join of Grizzle.Logical.Rel.

------------------------------------------------------------------------------------------------------------------------
-- Positions in a row context and in a heading
------------------------------------------------------------------------------------------------------------------------

||| The heading at a position of a row context (0 is the innermost row).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
headingAt : List Heading -> Nat -> Lookup Heading
=======
headingAt : List (Heading r) -> Nat -> Lookup (Heading r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
headingAt : List (Heading r) -> Nat -> Lookup (Heading r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
headingAt : List (Heading r) -> Nat -> Lookup (Heading r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
headingAt : List (Heading r) -> Nat -> Lookup (Heading r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
headingAt [] _ = Missing
headingAt (h :: _) Z = Found h
headingAt (_ :: hs) (S n) = headingAt hs n

||| The type of the field at a position of a heading's field list.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fieldTyAt : List Attribute -> Nat -> Lookup ScalarTy
=======
fieldTyAt : List (Attribute r) -> Nat -> Lookup (ScalarTy r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fieldTyAt : List (Attribute r) -> Nat -> Lookup (ScalarTy r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fieldTyAt : List (Attribute r) -> Nat -> Lookup (ScalarTy r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fieldTyAt : List (Attribute r) -> Nat -> Lookup (ScalarTy r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fieldTyAt [] _ = Missing
fieldTyAt (f :: _) Z = Found (attributeTy f)
fieldTyAt (_ :: fs) (S n) = fieldTyAt fs n

||| A row of the context: its position, and an erased proof that the context holds `h` there.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data RowIx : List Heading -> Heading -> Type where
=======
data RowIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data RowIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data RowIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data RowIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkRowIx : (pos : Nat) -> (0 prf : headingAt ctx pos = Found h) -> RowIx ctx h

||| A field of a heading: its position and type, and an erased proof that the heading holds that type there.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ColIx : Heading -> ScalarTy -> Type where
  MkColIx : (pos : Nat) -> (tp : ScalarTy) -> (0 prf : fieldTyAt (attributes h) pos = Found tp) -> ColIx h tp
=======
data ColIx : (Heading r) -> (ScalarTy r) -> Type where
  MkColIx : (pos : Nat) -> (tp : (ScalarTy r)) -> (0 prf : fieldTyAt (attributes h) pos = Found tp) -> ColIx {r} h tp
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ColIx : (Heading r) -> (ScalarTy r) -> Type where
  MkColIx : (pos : Nat) -> (tp : (ScalarTy r)) -> (0 prf : fieldTyAt (attributes h) pos = Found tp) -> ColIx {r} h tp
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ColIx : (Heading r) -> (ScalarTy r) -> Type where
  MkColIx : (pos : Nat) -> (tp : (ScalarTy r)) -> (0 prf : fieldTyAt (attributes h) pos = Found tp) -> ColIx {r} h tp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ColIx : (Heading r) -> (ScalarTy r) -> Type where
  MkColIx : (pos : Nat) -> (tp : (ScalarTy r)) -> (0 prf : fieldTyAt (attributes h) pos = Found tp) -> ColIx {r} h tp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
rowPos : RowIx ctx h -> Nat
rowPos (MkRowIx p _) = p

export
colPos : ColIx h tp -> Nat
colPos (MkColIx p _ _) = p

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
colTy : ColIx h tp -> ScalarTy
colTy (MkColIx _ t _) = t

public export
data RowLookup : List Heading -> Type where
  RowFound : (h : Heading) -> RowIx ctx h -> RowLookup ctx
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
colTy : ColIx {r} h tp -> (ScalarTy r)
colTy (MkColIx _ t _) = t

public export
data RowLookup : List (Heading r) -> Type where
  RowFound : (h : (Heading r)) -> RowIx {r} ctx h -> RowLookup ctx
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
  RowMissing : RowLookup ctx

||| The row at a position, with its proof (the one way a RowIx is minted from data).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lookupRow : (ctx : List Heading) -> (pos : Nat) -> RowLookup ctx
=======
lookupRow : (ctx : List (Heading r)) -> (pos : Nat) -> RowLookup {r} ctx
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
lookupRow : (ctx : List (Heading r)) -> (pos : Nat) -> RowLookup {r} ctx
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lookupRow : (ctx : List (Heading r)) -> (pos : Nat) -> RowLookup {r} ctx
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lookupRow : (ctx : List (Heading r)) -> (pos : Nat) -> RowLookup {r} ctx
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lookupRow ctx pos with (headingAt ctx pos) proof p
  _ | Found h = RowFound h (MkRowIx pos p)
  _ | Missing = RowMissing

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ColLookup : Heading -> Type where
  ColFound : (tp : ScalarTy) -> ColIx h tp -> ColLookup h
  ColMissing : ColLookup h

fieldPosOf : String -> List Attribute -> Nat -> Lookup Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data ColLookup : (Heading r) -> Type where
  ColFound : (tp : (ScalarTy r)) -> ColIx {r} h tp -> ColLookup h
  ColMissing : ColLookup h

fieldPosOf : AttrName -> List (Attribute r) -> Nat -> Lookup Nat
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
fieldPosOf _ [] _ = Missing
fieldPosOf target (f :: fs) n = if attributeName f == target then Found n else fieldPosOf target fs (S n)

||| The field at a position of a heading, with its proof.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lookupColAt : (h : Heading) -> (pos : Nat) -> ColLookup h
=======
lookupColAt : (h : (Heading r)) -> (pos : Nat) -> ColLookup {r} h
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
lookupColAt : (h : (Heading r)) -> (pos : Nat) -> ColLookup {r} h
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lookupColAt : (h : (Heading r)) -> (pos : Nat) -> ColLookup {r} h
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lookupColAt : (h : (Heading r)) -> (pos : Nat) -> ColLookup {r} h
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lookupColAt h pos with (fieldTyAt (attributes h) pos) proof p
  _ | Found t = ColFound t (MkColIx pos t p)
  _ | Missing = ColMissing

||| The field of a heading by its name (names are unique within a heading, so the first match is the one).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lookupColNamed : (h : Heading) -> String -> ColLookup h
=======
lookupColNamed : (h : (Heading r)) -> AttrName -> ColLookup {r} h
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
lookupColNamed : (h : (Heading r)) -> AttrName -> ColLookup {r} h
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lookupColNamed : (h : (Heading r)) -> AttrName -> ColLookup {r} h
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lookupColNamed : (h : (Heading r)) -> AttrName -> ColLookup {r} h
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lookupColNamed h nm = case fieldPosOf nm (attributes h) Z of
  Found pos => lookupColAt h pos
  Missing => ColMissing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The field of a heading by its name as the description spells it: a text that is no author's name names none.
export
lookupNamed : (h : (Heading r)) -> String -> ColLookup {r} h
lookupNamed h s = case userName s of
  IsUserName u => lookupColNamed h (Authored u)
  NotUserName _ _ => ColMissing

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
------------------------------------------------------------------------------------------------------------------------
-- Free-row masks
------------------------------------------------------------------------------------------------------------------------

||| The set of row-context positions a term or operator reads, as a bitmask (bit n: position n). Opaque: masks are
||| minted only by the functions below, from the terms themselves.
export
data ThinMask : Type where
  MkThinMask : Integer -> ThinMask

export
maskEmpty : ThinMask
maskEmpty = MkThinMask 0

export
maskBit : Nat -> ThinMask
maskBit n = MkThinMask (bit n)

export
maskUnion : ThinMask -> ThinMask -> ThinMask
maskUnion (MkThinMask a) (MkThinMask b) = MkThinMask (a .|. b)

export
maskUnions : List ThinMask -> ThinMask
maskUnions [] = maskEmpty
maskUnions (m :: ms) = maskUnion m (maskUnions ms)

||| The mask seen from outside `n` rows an operator binds itself: positions below n are its own and leave the set,
||| position n + k becomes k.
export
maskDrop : Nat -> ThinMask -> ThinMask
maskDrop n (MkThinMask a) = MkThinMask (shiftR a n)

export
maskHas : ThinMask -> Nat -> Bool
maskHas (MkThinMask a) n = testBit a n

export
maskIsEmpty : ThinMask -> Bool
maskIsEmpty (MkThinMask a) = a == 0

||| Whether the mask reads any of the first n positions (the rows an operator binds itself).
export
maskReadsBelow : Nat -> ThinMask -> Bool
maskReadsBelow n (MkThinMask a) = (a .&. (shiftL 1 n - 1)) /= 0

export
Eq ThinMask where
  MkThinMask a == MkThinMask b = a == b

------------------------------------------------------------------------------------------------------------------------
-- Terms
------------------------------------------------------------------------------------------------------------------------

||| A literal's value; its type (typmod included) is the term's.
public export
data Literal : Type where
  LitText : String -> Literal
  LitInteger : Integer -> Literal
  ||| Canonical decimal text: `-`? digits `.` digits.
  LitDecimal : String -> Literal
  LitBool : Bool -> Literal
  ||| PostgreSQL's input text of the term's type.
  LitTyped : String -> Literal

export
Eq Literal where
  LitText a == LitText b = a == b
  LitInteger a == LitInteger b = a == b
  LitDecimal a == LitDecimal b = a == b
  LitBool a == LitBool b = a == b
  LitTyped a == LitTyped b = a == b
  _ == _ = False

mutual
  ||| A scalar term over a row context. Comparisons, arithmetic, casts and every other scalar function are one
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| constructor, EApply over the registry's ScalarFn; conjunction and disjunction are n-ary (a set of conjuncts is
  ||| what the closure and the predicate placement read).
  public export
  data Expr : List Heading -> ScalarTy -> Type where
    ECol : RowIx ctx h -> ColIx h tp -> Expr ctx tp
    EParam : (name : String) -> (tp : ScalarTy) -> Expr ctx tp
    ||| A field of the caller's verified claims.
    EClaim : (claims : String) -> (field : String) -> (tp : ScalarTy) -> Expr ctx tp
    ELit : (tp : ScalarTy) -> Literal -> Expr ctx tp
    ||| The writing transaction's transaction-time timestamp (one value per transaction, the database's clock).
    ETransactionTime : Expr ctx TyTimestamp
    EApply : (f : ScalarFn) -> Args ctx (paramList (scalarSig f)) -> Expr ctx (sigReturn (scalarSig f))
    ||| A declared function of scalar result, its arguments by name.
    ECall : (fn : String) -> (tp : ScalarTy) -> NamedArgs ctx -> Expr ctx tp
    EAnd : Expr ctx TyBool -> List (Expr ctx TyBool) -> Expr ctx TyBool
    EOr : Expr ctx TyBool -> List (Expr ctx TyBool) -> Expr ctx TyBool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| constructor, EApply over the registry's (ScalarFn r); conjunction and disjunction are n-ary (a set of conjuncts is
  ||| what the closure and the predicate placement read), of two operands or more: a conjunction of one is its operand,
  ||| so it has one form (`conjoin`, `disjoin`).
  public export
  data Expr : List (Heading r) -> (ScalarTy r) -> Type where
    ECol : RowIx ctx h -> ColIx h tp -> Expr ctx tp
    EParam : (name : String) -> (tp : (ScalarTy r)) -> Expr {r} ctx tp
    ||| A field of the caller's verified claims, as the check minted it from claims the principal holds.
    EClaim : (c : (ClaimSpec r)) -> Expr {r} ctx (claimType c)
    ELit : (tp : (ScalarTy r)) -> Literal -> Expr {r} ctx tp
    ||| The writing transaction's transaction-time timestamp (one value per transaction, the database's clock).
    ETransactionTime : Expr ctx TyTimestamp
    ||| A stamp a write takes from its clock (Name.ClockStamp: the head of `clock` at the key `key` holds, advanced to
    ||| greatest(the transaction time in microseconds, head + 1), a transaction's second stamp there its first): a
    ||| write's own term, never a read's, of the stamped column's type.
    EStamp : {keyTys : List (ScalarTy r)} -> (clock : ClockKey) -> (tp : (ScalarTy r)) -> (key : Args {r} ctx keyTys) -> Expr ctx tp
    EApply : (f : (ScalarFn r)) -> Args {r} ctx (paramList (scalarSig f)) -> Expr ctx (sigReturn (scalarSig f))
    ||| A declared function of scalar result, its arguments by name.
    ECall : (fn : String) -> (tp : (ScalarTy r)) -> NamedArgs {r} ctx -> Expr ctx tp
    EAnd : Expr ctx TyBool -> Expr ctx TyBool -> List (Expr ctx TyBool) -> Expr ctx TyBool
    EOr : Expr ctx TyBool -> Expr ctx TyBool -> List (Expr ctx TyBool) -> Expr ctx TyBool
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
    ENot : Expr ctx TyBool -> Expr ctx TyBool
    ||| A total conditional: both arms are always typed and present.
    ECond : Expr ctx TyBool -> Expr ctx tp -> Expr ctx tp -> Expr ctx tp
    EIn : Expr ctx tp -> Literal -> List Literal -> Expr ctx TyBool
    ||| A sum type's tag, as the tag's type.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ESumTag : (tagTy : ScalarTy) -> Expr ctx sumTy -> Expr ctx tagTy
    ||| A field of a sum type's arm (the checker admits it only inside that arm's case).
    ESumField : Expr ctx sumTy -> (handle : String) -> (field : String) -> (tp : ScalarTy) -> Expr ctx tp
    ESumMake : (sumTy : ScalarTy) -> (handle : String) -> NamedArgs ctx -> Expr ctx sumTy
=======
    ESumTag : (tagTy : (ScalarTy r)) -> Expr {r} ctx sumTy -> Expr ctx tagTy
    ||| A field of a sum type's arm (the checker admits it only inside that arm's case).
    ESumField : Expr {r} ctx sumTy -> (handle : String) -> (field : String) -> (tp : (ScalarTy r)) -> Expr ctx tp
    ESumMake : (sumTy : (ScalarTy r)) -> (handle : String) -> NamedArgs {r} ctx -> Expr ctx sumTy
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ESumTag : (tagTy : (ScalarTy r)) -> Expr {r} ctx sumTy -> Expr ctx tagTy
    ||| A field of a sum type's arm (the checker admits it only inside that arm's case).
    ESumField : Expr {r} ctx sumTy -> (handle : Name) -> (field : Name) -> (tp : (ScalarTy r)) -> Expr ctx tp
    ESumMake : (sumTy : (ScalarTy r)) -> (handle : Name) -> NamedArgs {r} ctx -> Expr ctx sumTy
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| Case analysis of a sum type: one arm per handle the checker proved exhaustive.
    ECases : Expr ctx sumTy -> CaseArm ctx tp -> List (CaseArm ctx tp) -> Expr ctx tp

  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  data Args : List Heading -> List ScalarTy -> Type where
=======
  data Args : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  data Args : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  data Args : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  data Args : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ArgNil : Args ctx []
    ArgCons : Expr ctx t -> Args ctx ts -> Args ctx (t :: ts)

  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  data NamedArgs : List Heading -> Type where
    NamedNil : NamedArgs ctx
    NamedCons : (name : String) -> (tp : ScalarTy) -> Expr ctx tp -> NamedArgs ctx -> NamedArgs ctx

  public export
  data CaseArm : List Heading -> ScalarTy -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  data NamedArgs : List (Heading r) -> Type where
    NamedNil : NamedArgs ctx
    NamedCons : (name : String) -> (tp : (ScalarTy r)) -> Expr {r} ctx tp -> NamedArgs ctx -> NamedArgs ctx

  public export
  data CaseArm : List (Heading r) -> (ScalarTy r) -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    MkCaseArm : (handle : String) -> Expr ctx tp -> CaseArm ctx tp

||| A term with its type, the form a decoder returns before a context demands a type.
public export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record AnyExpr (ctx : List Heading) where
  constructor MkAnyExpr
  anyTy : ScalarTy
=======
record AnyExpr (ctx : List (Heading r)) where
  constructor MkAnyExpr
  anyTy : (ScalarTy r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    MkCaseArm : (handle : Name) -> Expr ctx tp -> CaseArm ctx tp

||| A term with its type, the form a decoder returns before a context demands a type.
public export
record AnyExpr (ctx : List (Heading r)) where
  constructor MkAnyExpr
  anyTy : (ScalarTy r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  anyExpr : Expr ctx anyTy

||| A term's type, read from the term (every leaf carries it at run time).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
exprTy : Expr ctx tp -> ScalarTy
exprTy (ECol _ c) = colTy c
exprTy (EParam _ t) = t
exprTy (EClaim _ _ t) = t
exprTy (ELit t _) = t
exprTy ETransactionTime = TyTimestamp
exprTy (EApply f _) = sigReturn (scalarSig f)
exprTy (ECall _ t _) = t
exprTy (EAnd _ _) = TyBool
exprTy (EOr _ _) = TyBool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
exprTy : Expr {r} ctx tp -> (ScalarTy r)
exprTy (ECol _ c) = colTy c
exprTy (EParam _ t) = t
exprTy (EClaim c) = claimType c
exprTy (ELit t _) = t
exprTy ETransactionTime = TyTimestamp
exprTy (EStamp _ t _) = t
exprTy (EApply f _) = sigReturn (scalarSig f)
exprTy (ECall _ t _) = t
exprTy (EAnd _ _ _) = TyBool
exprTy (EOr _ _ _) = TyBool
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
exprTy (ENot _) = TyBool
exprTy (ECond _ a _) = exprTy a
exprTy (EIn _ _ _) = TyBool
exprTy (ESumTag t _) = t
exprTy (ESumField _ _ _ t) = t
exprTy (ESumMake t _ _) = t
exprTy (ECases _ (MkCaseArm _ a) _) = exprTy a

||| Arguments at a signature's parameter types, each decided by its own type.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
argsOf : (ts : List ScalarTy) -> List (AnyExpr ctx) -> Lookup (Args ctx ts)
argsOf [] [] = Found ArgNil
argsOf (t :: ts) (MkAnyExpr u e :: rest) = case (sameScalarTy u t, argsOf ts rest) of
  (ScalarTysEqual Refl, Found as) => Found (ArgCons e as)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
argsOf : (ts : List (ScalarTy r)) -> List (AnyExpr {r} ctx) -> Lookup (Args ctx ts)
argsOf [] [] = Found ArgNil
argsOf (t :: ts) (MkAnyExpr u e :: rest) = case (decEq u t, argsOf ts rest) of
  (Yes Refl, Found as) => Found (ArgCons e as)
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
  _ => Missing
argsOf _ _ = Missing

||| A registry function applied to terms, when they meet its signature.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
applyFn : (f : ScalarFn) -> List (AnyExpr ctx) -> Lookup (AnyExpr ctx)
=======
applyFn : (f : (ScalarFn r)) -> List (AnyExpr {r} ctx) -> Lookup (AnyExpr ctx)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
applyFn : (f : (ScalarFn r)) -> List (AnyExpr {r} ctx) -> Lookup (AnyExpr ctx)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
applyFn : (f : (ScalarFn r)) -> List (AnyExpr {r} ctx) -> Lookup (AnyExpr ctx)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
applyFn : (f : (ScalarFn r)) -> List (AnyExpr {r} ctx) -> Lookup (AnyExpr ctx)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
applyFn f xs = case argsOf (paramList (scalarSig f)) xs of
  Found as => Found (MkAnyExpr (sigReturn (scalarSig f)) (EApply f as))
  Missing => Missing

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data TypedAs : List Heading -> ScalarTy -> Type where
  IsTyped : Expr ctx tp -> TypedAs ctx tp
  NotTyped : (found : ScalarTy) -> TypedAs ctx tp

||| A term at a demanded type: the one point where a decoded term meets its context's type.
export
asTyped : (tp : ScalarTy) -> AnyExpr ctx -> TypedAs ctx tp
asTyped tp (MkAnyExpr t e) = case sameScalarTy t tp of
  ScalarTysEqual Refl => IsTyped e
  ScalarTysDiffer => NotTyped t

------------------------------------------------------------------------------------------------------------------------
-- The one equality: a canonical key
------------------------------------------------------------------------------------------------------------------------

-- A string as a self-delimiting token (its length first), so a key is a prefix code and the key map is injective.
tok : String -> String
tok s = show (length s) ++ ":" ++ s

natTok : Nat -> String
natTok n = show n ++ ";"

litKeyParts : Literal -> List String
litKeyParts (LitText s) = ["T", tok s]
litKeyParts (LitInteger i) = ["I", tok (show i)]
litKeyParts (LitDecimal d) = ["D", tok d]
litKeyParts (LitBool True) = ["B1"]
litKeyParts (LitBool False) = ["B0"]
litKeyParts (LitTyped s) = ["Y", tok s]

||| A literal's canonical key at its type: syntactic (the literal as written, after the builder's normalization), so
||| two literals of one value under the type's equality operator but different text (numeric 1.0 and 1.00) differ.
export
litKey : ScalarTy -> Literal -> String
litKey t l = fastConcat (tok (scalarTyKey t) :: litKeyParts l)

||| Whether a literal's key is its value's class under its type's equality operator, so two such literals of one type
||| with different keys are different values: integers written as integers, booleans, text (NFC, compared bytewise
||| under C.UTF-8) and enumerated handles. False for everything else (numeric 1.0 and 1.00, float, ranges, typed
||| input texts), where unequal keys prove nothing.
export
litKeyCanonical : ScalarTy -> Literal -> Bool
litKeyCanonical TyBool (LitBool _) = True
litKeyCanonical TyInt2 (LitInteger _) = True
litKeyCanonical TyInt4 (LitInteger _) = True
litKeyCanonical TyInt8 (LitInteger _) = True
litKeyCanonical TyNatural (LitInteger _) = True
litKeyCanonical TyText (LitText _) = True
litKeyCanonical (TyEnum _ _) (LitText _) = True
litKeyCanonical _ _ = False

-- The key of a term under a type normalization: every type is spelled through `norm`, and a cast whose source and
-- target normalize to one type is spelled as its argument. `exprKey` is the identity normalization.
-- Each function puts its term's tokens before an accumulator (linear in the term's size, whatever its shape).
mutual
  keyParts : (ScalarTy -> ScalarTy) -> Expr ctx tp -> List String -> List String
  keyParts _ (ECol r c) acc = "c" :: natTok (rowPos r) :: natTok (colPos c) :: acc
  keyParts n (EParam nm t) acc = "p" :: tok nm :: tyTok n t :: acc
  keyParts n (EClaim c f t) acc = "m" :: tok c :: tok f :: tyTok n t :: acc
  keyParts n (ELit t v) acc = "l" :: tyTok n t :: (litKeyParts v ++ acc)
  keyParts _ ETransactionTime acc = "t" :: acc
  keyParts n (EApply (FnCast a b) as) acc =
    if scalarTyKey (n a) == scalarTyKey (n b)
      then soleArgKey n as acc
      else "a" :: tok (fnKey (FnCast (n a) (n b))) :: argsKey n as acc
  keyParts n (EApply f as) acc = "a" :: tok (fnKey f) :: argsKey n as acc
  keyParts n (ECall nm t as) acc = "f" :: tok nm :: tyTok n t :: namedKey n as acc
  keyParts n (EAnd x xs) acc = "&" :: natTok (length xs) :: keyParts n x (listKey n xs acc)
  keyParts n (EOr x xs) acc = "|" :: natTok (length xs) :: keyParts n x (listKey n xs acc)
  keyParts n (ENot x) acc = "!" :: keyParts n x acc
  keyParts n (ECond c a b) acc = "?" :: keyParts n c (keyParts n a (keyParts n b acc))
  keyParts n (EIn x v vs) acc =
    "i" :: natTok (length vs) :: keyParts n x (litKeyParts v ++ (concatMap litKeyParts vs ++ acc))
  keyParts n (ESumTag t x) acc = "g" :: tyTok n t :: keyParts n x acc
  keyParts n (ESumField x h f t) acc = "s" :: tok h :: tok f :: tyTok n t :: keyParts n x acc
  keyParts n (ESumMake t h as) acc = "k" :: tyTok n t :: tok h :: namedKey n as acc
  keyParts n (ECases x a as) acc = "w" :: natTok (length as) :: keyParts n x (armKey n a (armsKey n as acc))

  tyTok : (ScalarTy -> ScalarTy) -> ScalarTy -> String
  tyTok n t = tok (scalarTyKey (n t))

  -- A one-argument list spelled as its argument alone (a cast elided by the normalization).
  soleArgKey : (ScalarTy -> ScalarTy) -> Args ctx ts -> List String -> List String
  soleArgKey n (ArgCons x ArgNil) acc = keyParts n x acc
  soleArgKey n as acc = argsKey n as acc

  -- Argument lists are closed by a terminator, so concatenated keys stay a prefix code.
  argsKey : (ScalarTy -> ScalarTy) -> Args ctx ts -> List String -> List String
  argsKey _ ArgNil acc = "." :: acc
  argsKey n (ArgCons x xs) acc = "," :: keyParts n x (argsKey n xs acc)

  namedKey : (ScalarTy -> ScalarTy) -> NamedArgs ctx -> List String -> List String
  namedKey _ NamedNil acc = "." :: acc
  namedKey n (NamedCons nm t x xs) acc = "," :: tok nm :: tyTok n t :: keyParts n x (namedKey n xs acc)

  listKey : (ScalarTy -> ScalarTy) -> List (Expr ctx tp) -> List String -> List String
  listKey _ [] acc = acc
  listKey n (x :: xs) acc = keyParts n x (listKey n xs acc)

  armKey : (ScalarTy -> ScalarTy) -> CaseArm ctx tp -> List String -> List String
  armKey n (MkCaseArm h x) acc = tok h :: keyParts n x acc

  armsKey : (ScalarTy -> ScalarTy) -> List (CaseArm ctx tp) -> List String -> List String
  armsKey _ [] acc = acc
  armsKey n (a :: as) acc = armKey n a (armsKey n as acc)

||| A term's canonical key over its context: injective (every token self-delimiting), with every type and typmod in it.
export
exprKey : Expr ctx tp -> String
exprKey e = fastConcat (keyParts id e [])

||| The canonical key of a named argument list (a call atom's identity).
export
namedArgsKey : NamedArgs ctx -> String
namedArgsKey as = fastConcat (namedKey id as [])

||| The canonical key of a constant row.
export
literalsKey : List Literal -> String
literalsKey vs = fastConcat (natTok (length vs) :: concatMap litKeyParts vs)

||| The one equality of terms over one context: equality of canonical keys, so the interner and every comparison agree
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data TypedAs : List (Heading r) -> (ScalarTy r) -> Type where
  IsTyped : Expr ctx tp -> TypedAs ctx tp
  NotTyped : (found : (ScalarTy r)) -> TypedAs {r} ctx tp

||| A term at a demanded type: the one point where a decoded term meets its context's type.
export
asTyped : (tp : (ScalarTy r)) -> AnyExpr {r} ctx -> TypedAs ctx tp
asTyped tp (MkAnyExpr t e) = case decEq t tp of
  Yes Refl => IsTyped e
  No _ => NotTyped t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Two terms compared by `op` at the type they meet at (Scalar.Registry.comparisonMeet), each carried there by a
||| relabel that converts no value (a natural read as int8), so an index of either side serves the comparison: the one
||| comparison of two columns a checked pair holds (a law's child and parent column, a definition's output and its
||| probe's row), whose types the checker admitted by that meet. Missing where they meet at none.
export
compareMet : CmpOp -> AnyExpr {r} ctx -> AnyExpr {r} ctx -> Lookup (Expr {r} ctx TyBool)
compareMet op a b = case comparisonMeet a.anyTy b.anyTy of
    Found t => case (carried t a, carried t b) of
      (Found a', Found b') => case applyFn (FnCompare op t) [a', b'] of
        Found e => case asTyped TyBool e of
          IsTyped x => Found x
          NotTyped _ => Missing
        Missing => Missing
      _ => Missing
    Missing => Missing
  where
    carried : (t : ScalarTy r) -> AnyExpr {r} ctx -> Lookup (AnyExpr {r} ctx)
    carried t x = if x.anyTy == t then Found x else applyFn (FnCast x.anyTy t) [x]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- The one equality: a typed key
------------------------------------------------------------------------------------------------------------------------


||| What a literal's key identifies under its type's equality operator: its value's class, so two such literals of one
||| type with different keys are different values (integers written as integers, booleans, text, NFC and compared
||| bytewise under C.UTF-8, and enumerated handles), or only its spelling (numeric 1.0 and 1.00, floats, ranges, typed
||| input texts), where unequal keys prove nothing.
public export
data LitIdentity = ValueClass | SpellingOnly

export
litIdentity : (ScalarTy r) -> Literal -> LitIdentity
litIdentity TyBool (LitBool _) = ValueClass
litIdentity TyInt2 (LitInteger _) = ValueClass
litIdentity TyInt4 (LitInteger _) = ValueClass
litIdentity TyInt8 (LitInteger _) = ValueClass
litIdentity TyNatural (LitInteger _) = ValueClass
litIdentity TyText (LitText _) = ValueClass
litIdentity (TyEnum _) (LitText _) = ValueClass
litIdentity _ _ = SpellingOnly

litTag : Literal -> Nat
litTag (LitText _) = 0
litTag (LitInteger _) = 1
litTag (LitDecimal _) = 2
litTag (LitBool _) = 3
litTag (LitTyped _) = 4

||| Literals by their kind, then their value as written (numeric 1.0 and 1.00 are two literals).
export
Ord Literal where
  compare (LitText a) (LitText b) = compare a b
  compare (LitInteger a) (LitInteger b) = compare a b
  compare (LitDecimal a) (LitDecimal b) = compare a b
  compare (LitBool a) (LitBool b) = compare a b
  compare (LitTyped a) (LitTyped b) = compare a b
  compare a b = compare (litTag a) (litTag b)

mutual
  ||| A term's identity over its context: the term itself, its rows and fields by position and every type and typmod
  ||| in it, each part a closed constructor, so two terms of one context are one term exactly when their keys are
  ||| equal. A cast of a type to itself is its argument.
  public export
  data ExprKey : (0 r : Roster) -> Type where
    KCol : (row : Nat) -> (col : Nat) -> (ExprKey r)
    KParam : (name : String) -> (ScalarTy r) -> (ExprKey r)
    KClaim : (claims : QualName) -> (field : UserName) -> (ScalarTy r) -> (ExprKey r)
    KLit : (ScalarTy r) -> Literal -> (ExprKey r)
    KTransactionTime : (ExprKey r)
    KStamp : ClockKey -> (ScalarTy r) -> List (ExprKey r) -> (ExprKey r)
    KApply : (ScalarFn r) -> List (ExprKey r) -> (ExprKey r)
    KCall : (fn : String) -> (ScalarTy r) -> List (NamedKey r) -> (ExprKey r)
    KAnd : (ExprKey r) -> (ExprKey r) -> List (ExprKey r) -> (ExprKey r)
    KOr : (ExprKey r) -> (ExprKey r) -> List (ExprKey r) -> (ExprKey r)
    KNot : (ExprKey r) -> (ExprKey r)
    KCond : (ExprKey r) -> (ExprKey r) -> (ExprKey r) -> (ExprKey r)
    KIn : (ExprKey r) -> Literal -> List Literal -> (ExprKey r)
    KSumTag : (ScalarTy r) -> (ExprKey r) -> (ExprKey r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    KSumField : (ExprKey r) -> (handle : String) -> (field : String) -> (ScalarTy r) -> (ExprKey r)
    KSumMake : (ScalarTy r) -> (handle : String) -> List (NamedKey r) -> (ExprKey r)
=======
    KSumField : (ExprKey r) -> (handle : Name) -> (field : Name) -> (ScalarTy r) -> (ExprKey r)
    KSumMake : (ScalarTy r) -> (handle : Name) -> List (NamedKey r) -> (ExprKey r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    KSumField : (ExprKey r) -> (handle : Name) -> (field : Name) -> (ScalarTy r) -> (ExprKey r)
    KSumMake : (ScalarTy r) -> (handle : Name) -> List (NamedKey r) -> (ExprKey r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    KSumField : (ExprKey r) -> (handle : Name) -> (field : Name) -> (ScalarTy r) -> (ExprKey r)
    KSumMake : (ScalarTy r) -> (handle : Name) -> List (NamedKey r) -> (ExprKey r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| A case analysis: its scrutinee and its arms in order (at least one: the term's first arm and the rest).
    KCases : (ExprKey r) -> List (ArmKey r) -> (ExprKey r)

  ||| A named argument's identity: its name, its type and its term's key.
  public export
  data NamedKey : (0 r : Roster) -> Type where
    MkNamedKey : (name : String) -> (ScalarTy r) -> (ExprKey r) -> (NamedKey r)

  ||| A case arm's identity: its handle and its term's key.
  public export
  data ArmKey : (0 r : Roster) -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    MkArmKey : (handle : String) -> (ExprKey r) -> (ArmKey r)
=======
    MkArmKey : (handle : Name) -> (ExprKey r) -> (ArmKey r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    MkArmKey : (handle : Name) -> (ExprKey r) -> (ArmKey r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    MkArmKey : (handle : Name) -> (ExprKey r) -> (ArmKey r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

keyTag : (ExprKey r) -> Nat
keyTag (KCol _ _) = 0
keyTag (KParam _ _) = 1
keyTag (KClaim _ _ _) = 2
keyTag (KLit _ _) = 3
keyTag KTransactionTime = 4
keyTag (KApply _ _) = 5
keyTag (KCall _ _ _) = 6
keyTag (KAnd _ _ _) = 7
keyTag (KOr _ _ _) = 8
keyTag (KNot _) = 9
keyTag (KCond _ _ _) = 10
keyTag (KIn _ _ _) = 11
keyTag (KSumTag _ _) = 12
keyTag (KSumField _ _ _ _) = 13
keyTag (KSumMake _ _ _) = 14
keyTag (KCases _ _) = 15
keyTag (KStamp _ _ _) = 16

mutual
  ||| The structural order of keys: by constructor, then by each part in order.
  export
  keyCompare : (ExprKey r) -> (ExprKey r) -> Ordering
  keyCompare (KCol r c) (KCol s d) = thenCompare (compare r s) (compare c d)
  keyCompare (KParam n t) (KParam m u) = thenCompare (compare n m) (compare t u)
  keyCompare (KClaim q f t) (KClaim r g u) = thenCompare (compare q r) (thenCompare (compare f g) (compare t u))
  keyCompare (KLit t v) (KLit u w) = thenCompare (compare t u) (compare v w)
  keyCompare KTransactionTime KTransactionTime = EQ
  keyCompare (KStamp k t as) (KStamp j u bs) =
    thenCompare (compare (identText (spell (ClockStamp k))) (identText (spell (ClockStamp j)))) (thenCompare (compare t u) (keysCompare as bs))
  keyCompare (KApply f as) (KApply g bs) = thenCompare (compare f g) (keysCompare as bs)
  keyCompare (KCall n t as) (KCall m u bs) =
    thenCompare (compare n m) (thenCompare (compare t u) (namedsCompare as bs))
  keyCompare (KAnd x y zs) (KAnd a b cs) =
    thenCompare (keyCompare x a) (thenCompare (keyCompare y b) (keysCompare zs cs))
  keyCompare (KOr x y zs) (KOr a b cs) =
    thenCompare (keyCompare x a) (thenCompare (keyCompare y b) (keysCompare zs cs))
  keyCompare (KNot x) (KNot a) = keyCompare x a
  keyCompare (KCond x y z) (KCond a b c) =
    thenCompare (keyCompare x a) (thenCompare (keyCompare y b) (keyCompare z c))
  keyCompare (KIn x v vs) (KIn a w ws) = thenCompare (keyCompare x a) (thenCompare (compare v w) (compare vs ws))
  keyCompare (KSumTag t x) (KSumTag u a) = thenCompare (compare t u) (keyCompare x a)
  keyCompare (KSumField x h f t) (KSumField a i g u) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    thenCompare (keyCompare x a) (thenCompare (compare h i) (thenCompare (compare f g) (compare t u)))
  keyCompare (KSumMake t h as) (KSumMake u i bs) =
    thenCompare (compare t u) (thenCompare (compare h i) (namedsCompare as bs))
=======
    thenCompare (keyCompare x a) (thenCompare (compare h.text i.text) (thenCompare (compare f.text g.text) (compare t u)))
  keyCompare (KSumMake t h as) (KSumMake u i bs) =
    thenCompare (compare t u) (thenCompare (compare h.text i.text) (namedsCompare as bs))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    thenCompare (keyCompare x a) (thenCompare (compare h.text i.text) (thenCompare (compare f.text g.text) (compare t u)))
  keyCompare (KSumMake t h as) (KSumMake u i bs) =
    thenCompare (compare t u) (thenCompare (compare h.text i.text) (namedsCompare as bs))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    thenCompare (keyCompare x a) (thenCompare (compare h.text i.text) (thenCompare (compare f.text g.text) (compare t u)))
  keyCompare (KSumMake t h as) (KSumMake u i bs) =
    thenCompare (compare t u) (thenCompare (compare h.text i.text) (namedsCompare as bs))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  keyCompare (KCases x as) (KCases y bs) = thenCompare (keyCompare x y) (armsCompare as bs)
  keyCompare x y = compare (keyTag x) (keyTag y)

  keysCompare : List (ExprKey r) -> List (ExprKey r) -> Ordering
  keysCompare [] [] = EQ
  keysCompare [] (_ :: _) = LT
  keysCompare (_ :: _) [] = GT
  keysCompare (x :: xs) (y :: ys) = thenCompare (keyCompare x y) (keysCompare xs ys)

  namedsCompare : List (NamedKey r) -> List (NamedKey r) -> Ordering
  namedsCompare [] [] = EQ
  namedsCompare [] (_ :: _) = LT
  namedsCompare (_ :: _) [] = GT
  namedsCompare (MkNamedKey n t x :: xs) (MkNamedKey m u y :: ys) =
    thenCompare (compare n m) (thenCompare (compare t u) (thenCompare (keyCompare x y) (namedsCompare xs ys)))

  armCompare : (ArmKey r) -> (ArmKey r) -> Ordering
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  armCompare (MkArmKey h x) (MkArmKey i y) = thenCompare (compare h i) (keyCompare x y)
=======
  armCompare (MkArmKey h x) (MkArmKey i y) = thenCompare (compare h.text i.text) (keyCompare x y)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  armCompare (MkArmKey h x) (MkArmKey i y) = thenCompare (compare h.text i.text) (keyCompare x y)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  armCompare (MkArmKey h x) (MkArmKey i y) = thenCompare (compare h.text i.text) (keyCompare x y)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  armsCompare : List (ArmKey r) -> List (ArmKey r) -> Ordering
  armsCompare [] [] = EQ
  armsCompare [] (_ :: _) = LT
  armsCompare (_ :: _) [] = GT
  armsCompare (a :: as) (b :: bs) = thenCompare (armCompare a b) (armsCompare as bs)

export
Eq (ExprKey r) where
  x == y = keyCompare x y == EQ

export
Ord (ExprKey r) where
  compare = keyCompare

export
Eq (NamedKey r) where
  x == y = namedsCompare [x] [y] == EQ

export
Ord (NamedKey r) where
  compare x y = namedsCompare [x] [y]

mutual
  ||| A term's key.
  export
  exprKey : Expr {r} ctx tp -> (ExprKey r)
  exprKey (ECol r c) = KCol (rowPos r) (colPos c)
  exprKey (EParam nm t) = KParam nm t
  exprKey (EClaim c) = KClaim (claimDeclaration c) (claimField c) (claimType c)
  exprKey (ELit t v) = KLit t v
  exprKey ETransactionTime = KTransactionTime
  exprKey (EStamp k t as) = KStamp k t (argsKeys as)
  exprKey (EApply (FnCast a b) (ArgCons x ArgNil)) = if a == b then exprKey x else KApply (FnCast a b) [exprKey x]
  exprKey (EApply f as) = KApply f (argsKeys as)
  exprKey (ECall nm t as) = KCall nm t (namedKeys as)
  exprKey (EAnd x y ys) = KAnd (exprKey x) (exprKey y) (listKeys ys)
  exprKey (EOr x y ys) = KOr (exprKey x) (exprKey y) (listKeys ys)
  exprKey (ENot x) = KNot (exprKey x)
  exprKey (ECond c a b) = KCond (exprKey c) (exprKey a) (exprKey b)
  exprKey (EIn x v vs) = KIn (exprKey x) v vs
  exprKey (ESumTag t x) = KSumTag t (exprKey x)
  exprKey (ESumField x h f t) = KSumField (exprKey x) h f t
  exprKey (ESumMake t h as) = KSumMake t h (namedKeys as)
  exprKey (ECases x a as) = KCases (exprKey x) (armKey a :: armsKeys as)

  argsKeys : Args {r} ctx ts -> List (ExprKey r)
  argsKeys ArgNil = []
  argsKeys (ArgCons x xs) = exprKey x :: argsKeys xs

  ||| A named argument list's keys, in order (a call atom's identity).
  export
  namedKeys : NamedArgs {r} ctx -> List (NamedKey r)
  namedKeys NamedNil = []
  namedKeys (NamedCons nm t x xs) = MkNamedKey nm t (exprKey x) :: namedKeys xs

  listKeys : List (Expr {r} ctx tp) -> List (ExprKey r)
  listKeys [] = []
  listKeys (x :: xs) = exprKey x :: listKeys xs

  armKey : CaseArm {r} ctx tp -> (ArmKey r)
  armKey (MkCaseArm h x) = MkArmKey h (exprKey x)

  armsKeys : List (CaseArm {r} ctx tp) -> List (ArmKey r)
  armsKeys [] = []
  armsKeys (a :: as) = armKey a :: armsKeys as

||| The one equality of terms over one context: equality of their keys, so the interner and every comparison agree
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
||| by construction. Two literals or parameters of one text and different types (or typmods) differ.
export
exprEq : Expr ctx a -> Expr ctx b -> Bool
exprEq x y = exprKey x == exprKey y

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The same equality read through a type normalization (the optimizer's one relaxation: `norm` maps each refinement
||| type to its base type, from the catalogue, so a refinement's coercion to its base is no difference).
export
exprEqUnder : (ScalarTy -> ScalarTy) -> Expr ctx a -> Expr ctx b -> Bool
exprEqUnder n x y = fastConcat (keyParts n x []) == fastConcat (keyParts n y [])

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- Interning
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An interning table over one context: each distinct term (by `exprEq`) gets one dense token, in order of first
||| interning. O(size of the term) to key it, O(log n) to find it.
export
record ExprValues (ctx : List Heading) where
  constructor MkExprValues
  next : Nat
  byKey : TotalMap String Nat
  byToken : TotalMap Nat (AnyExpr ctx)

export
emptyValues : ExprValues ctx
emptyValues = MkExprValues 0 emptyMap emptyMap

||| The token of a term, minting one if the table does not hold it yet. Two terms get one token exactly when exprEq.
export
internExpr : AnyExpr ctx -> ExprValues ctx -> (Nat, ExprValues ctx)
internExpr e vs =
  let k = exprKey (anyExpr e) in
  case lookupMap k (byKey vs) of
    Found t => (t, vs)
    Missing => let t = next vs in (t, MkExprValues (S t) (insertMap k t (byKey vs)) (insertMap t e (byToken vs)))

export
valueAt : ExprValues ctx -> Nat -> Lookup (AnyExpr ctx)
valueAt vs t = lookupMap t (byToken vs)

export
valuesCount : ExprValues ctx -> Nat
valuesCount vs = next vs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A term's token in one interning table: dense, in order of first interning. Minted only by `internExpr`.
export
data ExprToken : Type where
  MkExprToken : Nat -> ExprToken

export
Eq ExprToken where
  MkExprToken a == MkExprToken b = a == b

export
Ord ExprToken where
  compare (MkExprToken a) (MkExprToken b) = compare a b

||| An interning table over one context: each distinct term (by `exprEq`) gets one token, in order of first
||| interning. O(size of the term) to key it, O(log n) comparisons of keys to find it.
export
record ExprValues (ctx : List (Heading r)) where
  constructor MkExprValues
  next : Nat
  byKey : TotalMap (ExprKey r) ExprToken

export
emptyValues : ExprValues ctx
emptyValues = MkExprValues 0 emptyMap

||| The token of a term, minting one if the table does not hold it yet. Two terms get one token exactly when exprEq.
export
internExpr : Expr ctx tp -> ExprValues ctx -> (ExprToken, ExprValues ctx)
internExpr e vs =
  let k = exprKey e in
  case lookupMap k (byKey vs) of
    Found t => (t, vs)
    Missing => let t = MkExprToken (next vs) in (t, MkExprValues (S (next vs)) (insertMap k t (byKey vs)))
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

------------------------------------------------------------------------------------------------------------------------
-- Conjuncts and columns read
------------------------------------------------------------------------------------------------------------------------

||| The conjuncts of a predicate, nested conjunctions flattened (a selection is a set of conjuncts).
export
conjuncts : Expr ctx TyBool -> List (Expr ctx TyBool)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
conjuncts (EAnd x xs) = conjuncts x ++ flat xs
  where
    flat : List (Expr ctx TyBool) -> List (Expr ctx TyBool)
    flat [] = []
    flat (y :: ys) = conjuncts y ++ flat ys
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
conjuncts (EAnd x y ys) = conjuncts x ++ conjuncts y ++ flat ys
  where
    flat : List (Expr ctx TyBool) -> List (Expr ctx TyBool)
    flat [] = []
    flat (z :: zs) = conjuncts z ++ flat zs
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
conjuncts e = [e]

||| The predicate of a list of conjuncts: true for none, the conjunct itself for one.
export
conjoin : List (Expr ctx TyBool) -> Expr ctx TyBool
conjoin [] = ELit TyBool (LitBool True)
conjoin [x] = x
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
conjoin (x :: xs) = EAnd x xs
=======
conjoin (x :: y :: ys) = EAnd x y ys
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
conjoin (x :: y :: ys) = EAnd x y ys
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
conjoin (x :: y :: ys) = EAnd x y ys
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
conjoin (x :: y :: ys) = EAnd x y ys
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A predicate that is a constant: true, false, or not a constant.
export
exprConst : Expr ctx TyBool -> Lookup Bool
exprConst (ELit TyBool (LitBool b)) = Found b
exprConst _ = Missing

||| Negation, a double negation and a constant simplified.
export
exprNot : Expr ctx TyBool -> Expr ctx TyBool
exprNot (ENot x) = x
exprNot (ELit TyBool (LitBool b)) = ELit TyBool (LitBool (not b))
exprNot x = ENot x

||| The disjunction of a non-empty list of predicates, the predicate itself for one.
export
disjoin : NonEmpty (Expr ctx TyBool) -> Expr ctx TyBool
disjoin (MkNonEmpty x []) = x
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
disjoin (MkNonEmpty x xs) = EOr x xs
=======
disjoin (MkNonEmpty x (y :: ys)) = EOr x y ys
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
disjoin (MkNonEmpty x (y :: ys)) = EOr x y ys
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
disjoin (MkNonEmpty x (y :: ys)) = EOr x y ys
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
disjoin (MkNonEmpty x (y :: ys)) = EOr x y ys
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  ||| Every (row position, field position) a term reads, in reading order, repeats kept.
  export
  exprCols : Expr ctx tp -> List (Nat, Nat)
  exprCols (ECol r c) = [(rowPos r, colPos c)]
  exprCols (EParam _ _) = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprCols (EClaim _ _ _) = []
  exprCols (ELit _ _) = []
  exprCols ETransactionTime = []
  exprCols (EApply _ as) = argsCols as
  exprCols (ECall _ _ as) = namedCols as
  exprCols (EAnd x xs) = exprCols x ++ listCols xs
  exprCols (EOr x xs) = exprCols x ++ listCols xs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprCols (EClaim _) = []
  exprCols (ELit _ _) = []
  exprCols ETransactionTime = []
  exprCols (EStamp _ _ as) = argsCols as
  exprCols (EApply _ as) = argsCols as
  exprCols (ECall _ _ as) = namedCols as
  exprCols (EAnd x y ys) = exprCols x ++ exprCols y ++ listCols ys
  exprCols (EOr x y ys) = exprCols x ++ exprCols y ++ listCols ys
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
  exprCols (ENot x) = exprCols x
  exprCols (ECond c a b) = exprCols c ++ exprCols a ++ exprCols b
  exprCols (EIn x _ _) = exprCols x
  exprCols (ESumTag _ x) = exprCols x
  exprCols (ESumField x _ _ _) = exprCols x
  exprCols (ESumMake _ _ as) = namedCols as
  exprCols (ECases x a as) = exprCols x ++ armCols a ++ armsCols as

  argsCols : Args ctx ts -> List (Nat, Nat)
  argsCols ArgNil = []
  argsCols (ArgCons x xs) = exprCols x ++ argsCols xs

  namedCols : NamedArgs ctx -> List (Nat, Nat)
  namedCols NamedNil = []
  namedCols (NamedCons _ _ x xs) = exprCols x ++ namedCols xs

  listCols : List (Expr ctx tp) -> List (Nat, Nat)
  listCols [] = []
  listCols (x :: xs) = exprCols x ++ listCols xs

  armCols : CaseArm ctx tp -> List (Nat, Nat)
  armCols (MkCaseArm _ x) = exprCols x

  armsCols : List (CaseArm ctx tp) -> List (Nat, Nat)
  armsCols [] = []
  armsCols (a :: as) = armCols a ++ armsCols as

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  ||| Every parameter a term reads, by its key (its name and type, KParam), in reading order, repeats kept.
  export
  exprParams : Expr {r} ctx tp -> List (ExprKey r)
  exprParams (ECol _ _) = []
  exprParams (EParam n t) = [KParam n t]
  exprParams (EClaim _) = []
  exprParams (ELit _ _) = []
  exprParams ETransactionTime = []
  exprParams (EStamp _ _ as) = argsParams as
  exprParams (EApply _ as) = argsParams as
  exprParams (ECall _ _ as) = namedParams as
  exprParams (EAnd x y ys) = exprParams x ++ exprParams y ++ listParams ys
  exprParams (EOr x y ys) = exprParams x ++ exprParams y ++ listParams ys
  exprParams (ENot x) = exprParams x
  exprParams (ECond c a b) = exprParams c ++ exprParams a ++ exprParams b
  exprParams (EIn x _ _) = exprParams x
  exprParams (ESumTag _ x) = exprParams x
  exprParams (ESumField x _ _ _) = exprParams x
  exprParams (ESumMake _ _ as) = namedParams as
  exprParams (ECases x a as) = exprParams x ++ armParams a ++ armsParams as

  export
  argsParams : Args {r} ctx ts -> List (ExprKey r)
  argsParams ArgNil = []
  argsParams (ArgCons x xs) = exprParams x ++ argsParams xs

  export
  namedParams : NamedArgs {r} ctx -> List (ExprKey r)
  namedParams NamedNil = []
  namedParams (NamedCons _ _ x xs) = exprParams x ++ namedParams xs

  export
  listParams : List (Expr {r} ctx tp) -> List (ExprKey r)
  listParams [] = []
  listParams (x :: xs) = exprParams x ++ listParams xs

  armParams : CaseArm {r} ctx tp -> List (ExprKey r)
  armParams (MkCaseArm _ x) = exprParams x

  armsParams : List (CaseArm {r} ctx tp) -> List (ExprKey r)
  armsParams [] = []
  armsParams (a :: as) = armParams a ++ armsParams as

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
------------------------------------------------------------------------------------------------------------------------
-- Free rows
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| The row positions a term reads.
  export
  exprMask : Expr ctx tp -> ThinMask
  exprMask (ECol r _) = maskBit (rowPos r)
  exprMask (EParam _ _) = maskEmpty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprMask (EClaim _ _ _) = maskEmpty
  exprMask (ELit _ _) = maskEmpty
  exprMask ETransactionTime = maskEmpty
  exprMask (EApply _ as) = argsMask as
  exprMask (ECall _ _ as) = namedMask as
  exprMask (EAnd x xs) = maskUnion (exprMask x) (listMask xs)
  exprMask (EOr x xs) = maskUnion (exprMask x) (listMask xs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprMask (EClaim _) = maskEmpty
  exprMask (ELit _ _) = maskEmpty
  exprMask ETransactionTime = maskEmpty
  exprMask (EStamp _ _ as) = argsMask as
  exprMask (EApply _ as) = argsMask as
  exprMask (ECall _ _ as) = namedMask as
  exprMask (EAnd x y ys) = maskUnion (exprMask x) (maskUnion (exprMask y) (listMask ys))
  exprMask (EOr x y ys) = maskUnion (exprMask x) (maskUnion (exprMask y) (listMask ys))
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
  exprMask (ENot x) = exprMask x
  exprMask (ECond c a b) = maskUnion (exprMask c) (maskUnion (exprMask a) (exprMask b))
  exprMask (EIn x _ _) = exprMask x
  exprMask (ESumTag _ x) = exprMask x
  exprMask (ESumField x _ _ _) = exprMask x
  exprMask (ESumMake _ _ as) = namedMask as
  exprMask (ECases x a as) = maskUnion (exprMask x) (maskUnion (armMask a) (armsMask as))

  export
  argsMask : Args ctx ts -> ThinMask
  argsMask ArgNil = maskEmpty
  argsMask (ArgCons x xs) = maskUnion (exprMask x) (argsMask xs)

  export
  namedMask : NamedArgs ctx -> ThinMask
  namedMask NamedNil = maskEmpty
  namedMask (NamedCons _ _ x xs) = maskUnion (exprMask x) (namedMask xs)

  export
  listMask : List (Expr ctx tp) -> ThinMask
  listMask [] = maskEmpty
  listMask (x :: xs) = maskUnion (exprMask x) (listMask xs)

  armMask : CaseArm ctx tp -> ThinMask
  armMask (MkCaseArm _ x) = exprMask x

  armsMask : List (CaseArm ctx tp) -> ThinMask
  armsMask [] = maskEmpty
  armsMask (a :: as) = maskUnion (armMask a) (armsMask as)

------------------------------------------------------------------------------------------------------------------------
-- Renaming along a thinning
------------------------------------------------------------------------------------------------------------------------

||| An order-preserving embedding of one row context into a larger one (a thinning): which rows of the larger
||| context the smaller one keeps. Weakening under a new row is `Drop ThinId`; moving a term under a binder keeps.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Thin : List Heading -> List Heading -> Type where
=======
data Thin : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data Thin : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data Thin : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data Thin : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ThinId : Thin xs xs
  Keep : Thin xs ys -> Thin (x :: xs) (x :: ys)
  Drop : Thin xs ys -> Thin xs (y :: ys)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One thinning after another.
export
thinTrans : Thin xs ys -> Thin ys zs -> Thin xs zs
thinTrans t ThinId = t
thinTrans t (Drop u) = Drop (thinTrans t u)
thinTrans ThinId (Keep u) = Keep u
thinTrans (Keep t) (Keep u) = Keep (thinTrans t u)
thinTrans (Drop t) (Keep u) = Drop (thinTrans t u)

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
export
thinRow : Thin xs ys -> RowIx xs h -> RowIx ys h
thinRow ThinId r = r
thinRow (Keep _) (MkRowIx Z prf) = MkRowIx Z prf
thinRow (Keep t) (MkRowIx (S n) prf) = case thinRow t (MkRowIx n prf) of
  MkRowIx m p => MkRowIx (S m) p
thinRow (Drop t) r = case thinRow t r of
  MkRowIx m p => MkRowIx (S m) p

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data RowPre : List Heading -> Heading -> Type where
=======
data RowPre : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data RowPre : List (Heading r) -> (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data RowPre : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data RowPre : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Pre : RowIx xs h -> RowPre xs h
  NotInImage : RowPre xs h

||| The preimage of a row under a thinning: the row of the smaller context it came from, or none (a dropped row).
export
unthinRow : Thin xs ys -> RowIx ys h -> RowPre xs h
unthinRow ThinId r = Pre r
unthinRow (Keep _) (MkRowIx Z prf) = Pre (MkRowIx Z prf)
unthinRow (Keep t) (MkRowIx (S n) prf) = case unthinRow t (MkRowIx n prf) of
  Pre (MkRowIx m p) => Pre (MkRowIx (S m) p)
  NotInImage => NotInImage
unthinRow (Drop _) (MkRowIx Z _) = NotInImage
unthinRow (Drop t) (MkRowIx (S n) prf) = unthinRow t (MkRowIx n prf)

mutual
  ||| A term moved into a larger context (weakening, or reinsertion under binders).
  export
  thinExpr : Thin xs ys -> Expr xs tp -> Expr ys tp
  thinExpr ThinId e = e
  thinExpr t (ECol r c) = ECol (thinRow t r) c
  thinExpr _ (EParam n tp) = EParam n tp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  thinExpr _ (EClaim c f tp) = EClaim c f tp
  thinExpr _ (ELit tp v) = ELit tp v
  thinExpr _ ETransactionTime = ETransactionTime
  thinExpr t (EApply f as) = EApply f (thinArgs t as)
  thinExpr t (ECall n tp as) = ECall n tp (thinNamed t as)
  thinExpr t (EAnd x xs) = EAnd (thinExpr t x) (thinList t xs)
  thinExpr t (EOr x xs) = EOr (thinExpr t x) (thinList t xs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  thinExpr _ (EClaim c) = EClaim c
  thinExpr _ (ELit tp v) = ELit tp v
  thinExpr _ ETransactionTime = ETransactionTime
  thinExpr t (EStamp k tp as) = EStamp k tp (thinArgs t as)
  thinExpr t (EApply f as) = EApply f (thinArgs t as)
  thinExpr t (ECall n tp as) = ECall n tp (thinNamed t as)
  thinExpr t (EAnd x y ys) = EAnd (thinExpr t x) (thinExpr t y) (thinList t ys)
  thinExpr t (EOr x y ys) = EOr (thinExpr t x) (thinExpr t y) (thinList t ys)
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
  thinExpr t (ENot x) = ENot (thinExpr t x)
  thinExpr t (ECond c a b) = ECond (thinExpr t c) (thinExpr t a) (thinExpr t b)
  thinExpr t (EIn x v vs) = EIn (thinExpr t x) v vs
  thinExpr t (ESumTag tp x) = ESumTag tp (thinExpr t x)
  thinExpr t (ESumField x h f tp) = ESumField (thinExpr t x) h f tp
  thinExpr t (ESumMake tp h as) = ESumMake tp h (thinNamed t as)
  thinExpr t (ECases x a as) = ECases (thinExpr t x) (thinArm t a) (thinArms t as)

  thinArgs : Thin xs ys -> Args xs ts -> Args ys ts
  thinArgs _ ArgNil = ArgNil
  thinArgs t (ArgCons x xs) = ArgCons (thinExpr t x) (thinArgs t xs)

  export
  thinNamed : Thin xs ys -> NamedArgs xs -> NamedArgs ys
  thinNamed _ NamedNil = NamedNil
  thinNamed t (NamedCons n tp x xs) = NamedCons n tp (thinExpr t x) (thinNamed t xs)

  export
  thinList : Thin xs ys -> List (Expr xs tp) -> List (Expr ys tp)
  thinList _ [] = []
  thinList t (x :: xs) = thinExpr t x :: thinList t xs

  thinArm : Thin xs ys -> CaseArm xs tp -> CaseArm ys tp
  thinArm t (MkCaseArm h x) = MkCaseArm h (thinExpr t x)

  thinArms : Thin xs ys -> List (CaseArm xs tp) -> List (CaseArm ys tp)
  thinArms _ [] = []
  thinArms t (a :: as) = thinArm t a :: thinArms t as

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data Strengthened : List Heading -> ScalarTy -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A narrowing of a row context: a thinning (`Thinned`), kept under a binder (`NKeep`), or one row kept with fewer
||| columns (`Narrow`, `keep` answering where a column of the larger row stands in the smaller one, or that it is not
||| kept). A term moves along it into the smaller context when it reads only the rows and columns it keeps (a nested
||| read's child receives only the columns of its parent row it reads).
public export
data Narrowing : List (Heading r) -> List (Heading r) -> Type where
  Thinned : Thin xs ys -> Narrowing xs ys
  NKeep : Narrowing xs ys -> Narrowing (x :: xs) (x :: ys)
  Narrow : (keep : {0 tp : ScalarTy r} -> ColIx x tp -> Lookup (ColIx x' tp)) -> Narrowing xs ys -> Narrowing (x' :: xs) (x :: ys)

public export
data ColPre : List (Heading r) -> (ScalarTy r) -> Type where
  PreCol : RowIx xs h -> ColIx h tp -> ColPre xs tp
  ColNotInImage : ColPre xs tp

-- A preimage moved under one more row.
shiftPre : ColPre xs tp -> ColPre (x :: xs) tp
shiftPre (PreCol (MkRowIx m p) c) = PreCol (MkRowIx (S m) p) c
shiftPre ColNotInImage = ColNotInImage

||| A column read through a narrowing: the row and column it is in the smaller context, or none (a dropped row, or a
||| column its narrowed row does not keep).
export
unnarrowCol : Narrowing xs ys -> RowIx ys h -> ColIx h tp -> ColPre xs tp
unnarrowCol (Thinned t) r c = case unthinRow t r of
  Pre r' => PreCol r' c
  NotInImage => ColNotInImage
unnarrowCol (NKeep _) (MkRowIx Z prf) c = PreCol (MkRowIx Z prf) c
unnarrowCol (NKeep n) (MkRowIx (S k) prf) c = shiftPre (unnarrowCol n (MkRowIx k prf) c)
unnarrowCol (Narrow keep _) (MkRowIx Z Refl) c = case keep c of
  Found c' => PreCol (MkRowIx Z Refl) c'
  Missing => ColNotInImage
unnarrowCol (Narrow _ n) (MkRowIx (S k) prf) c = shiftPre (unnarrowCol n (MkRowIx k prf) c)

public export
data Strengthened : List (Heading r) -> (ScalarTy r) -> Type where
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
  Strong : Expr xs tp -> Strengthened xs tp
  ||| The term reads a row the smaller context lacks.
  ReadsDropped : Strengthened xs tp

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongArgsR : List Heading -> List ScalarTy -> Type where
=======
data StrongArgsR : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data StrongArgsR : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data StrongArgsR : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data StrongArgsR : List (Heading r) -> List (ScalarTy r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  StrongArgs : Args xs ts -> StrongArgsR xs ts
  ArgsReadDropped : StrongArgsR xs ts

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongNamedR : List Heading -> Type where
=======
data StrongNamedR : List (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data StrongNamedR : List (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data StrongNamedR : List (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data StrongNamedR : List (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  StrongNamed : NamedArgs xs -> StrongNamedR xs
  NamedReadDropped : StrongNamedR xs

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongListR : List Heading -> ScalarTy -> Type where
  StrongList : List (Expr xs tp) -> StrongListR xs tp
  ListReadDropped : StrongListR xs tp

data StrongArmR : List Heading -> ScalarTy -> Type where
  StrongArm : CaseArm xs tp -> StrongArmR xs tp
  ArmReadDropped : StrongArmR xs tp

data StrongArmsR : List Heading -> ScalarTy -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data StrongListR : List (Heading r) -> (ScalarTy r) -> Type where
  StrongList : List (Expr xs tp) -> StrongListR xs tp
  ListReadDropped : StrongListR xs tp

data StrongArmR : List (Heading r) -> (ScalarTy r) -> Type where
  StrongArm : CaseArm xs tp -> StrongArmR xs tp
  ArmReadDropped : StrongArmR xs tp

data StrongArmsR : List (Heading r) -> (ScalarTy r) -> Type where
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
  StrongArms : List (CaseArm xs tp) -> StrongArmsR xs tp
  ArmsReadDropped : StrongArmsR xs tp

mutual
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A term moved into a smaller context, when it reads only rows the thinning keeps (decorrelation and
  ||| predicate pushdown move terms this way).
  export
  strengthenExpr : Thin xs ys -> Expr ys tp -> Strengthened xs tp
  strengthenExpr t (ECol r c) = case unthinRow t r of
    Pre r' => Strong (ECol r' c)
    NotInImage => ReadsDropped
  strengthenExpr _ (EParam n tp) = Strong (EParam n tp)
  strengthenExpr _ (EClaim c f tp) = Strong (EClaim c f tp)
  strengthenExpr _ (ELit tp v) = Strong (ELit tp v)
  strengthenExpr _ ETransactionTime = Strong ETransactionTime
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A term moved into a smaller context, when it reads only the rows and columns the narrowing keeps (decorrelation
  ||| and predicate pushdown move terms along a thinning this way).
  export
  strengthenExpr : Narrowing xs ys -> Expr ys tp -> Strengthened xs tp
  strengthenExpr t (ECol r c) = case unnarrowCol t r c of
    PreCol r' c' => Strong (ECol r' c')
    ColNotInImage => ReadsDropped
  strengthenExpr _ (EParam n tp) = Strong (EParam n tp)
  strengthenExpr _ (EClaim c) = Strong (EClaim c)
  strengthenExpr _ (ELit tp v) = Strong (ELit tp v)
  strengthenExpr _ ETransactionTime = Strong ETransactionTime
  strengthenExpr t (EStamp k tp as) = case strengthenArgs t as of
    StrongArgs as' => Strong (EStamp k tp as')
    ArgsReadDropped => ReadsDropped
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
  strengthenExpr t (EApply f as) = case strengthenArgs t as of
    StrongArgs as' => Strong (EApply f as')
    ArgsReadDropped => ReadsDropped
  strengthenExpr t (ECall n tp as) = case strengthenNamed t as of
    StrongNamed as' => Strong (ECall n tp as')
    NamedReadDropped => ReadsDropped
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenExpr t (EAnd x xs) = case (strengthenExpr t x, strengthenList t xs) of
    (Strong x', StrongList xs') => Strong (EAnd x' xs')
    _ => ReadsDropped
  strengthenExpr t (EOr x xs) = case (strengthenExpr t x, strengthenList t xs) of
    (Strong x', StrongList xs') => Strong (EOr x' xs')
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenExpr t (EAnd x y ys) = case (strengthenExpr t x, strengthenExpr t y, strengthenList t ys) of
    (Strong x', Strong y', StrongList ys') => Strong (EAnd x' y' ys')
    _ => ReadsDropped
  strengthenExpr t (EOr x y ys) = case (strengthenExpr t x, strengthenExpr t y, strengthenList t ys) of
    (Strong x', Strong y', StrongList ys') => Strong (EOr x' y' ys')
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
    _ => ReadsDropped
  strengthenExpr t (ENot x) = case strengthenExpr t x of
    Strong x' => Strong (ENot x')
    ReadsDropped => ReadsDropped
  strengthenExpr t (ECond c a b) = case (strengthenExpr t c, strengthenExpr t a, strengthenExpr t b) of
    (Strong c', Strong a', Strong b') => Strong (ECond c' a' b')
    _ => ReadsDropped
  strengthenExpr t (EIn x v vs) = case strengthenExpr t x of
    Strong x' => Strong (EIn x' v vs)
    ReadsDropped => ReadsDropped
  strengthenExpr t (ESumTag tp x) = case strengthenExpr t x of
    Strong x' => Strong (ESumTag tp x')
    ReadsDropped => ReadsDropped
  strengthenExpr t (ESumField x h f tp) = case strengthenExpr t x of
    Strong x' => Strong (ESumField x' h f tp)
    ReadsDropped => ReadsDropped
  strengthenExpr t (ESumMake tp h as) = case strengthenNamed t as of
    StrongNamed as' => Strong (ESumMake tp h as')
    NamedReadDropped => ReadsDropped
  strengthenExpr t (ECases x a as) = case (strengthenExpr t x, strengthenArm t a, strengthenArms t as) of
    (Strong x', StrongArm a', StrongArms as') => Strong (ECases x' a' as')
    _ => ReadsDropped


<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenArgs : Thin xs ys -> Args ys ts -> StrongArgsR xs ts
=======
  strengthenArgs : Narrowing xs ys -> Args ys ts -> StrongArgsR xs ts
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strengthenArgs : Narrowing xs ys -> Args ys ts -> StrongArgsR xs ts
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strengthenArgs : Narrowing xs ys -> Args ys ts -> StrongArgsR xs ts
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strengthenArgs : Narrowing xs ys -> Args ys ts -> StrongArgsR xs ts
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenArgs _ ArgNil = StrongArgs ArgNil
  strengthenArgs t (ArgCons x rest) = case (strengthenExpr t x, strengthenArgs t rest) of
    (Strong x', StrongArgs rest') => StrongArgs (ArgCons x' rest')
    _ => ArgsReadDropped


  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenNamed : Thin xs ys -> NamedArgs ys -> StrongNamedR xs
=======
  strengthenNamed : Narrowing xs ys -> NamedArgs ys -> StrongNamedR xs
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strengthenNamed : Narrowing xs ys -> NamedArgs ys -> StrongNamedR xs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strengthenNamed : Narrowing xs ys -> NamedArgs ys -> StrongNamedR xs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strengthenNamed : Narrowing xs ys -> NamedArgs ys -> StrongNamedR xs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenNamed _ NamedNil = StrongNamed NamedNil
  strengthenNamed t (NamedCons n tp x rest) = case (strengthenExpr t x, strengthenNamed t rest) of
    (Strong x', StrongNamed rest') => StrongNamed (NamedCons n tp x' rest')
    _ => NamedReadDropped


  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenList : Thin xs ys -> List (Expr ys tp) -> StrongListR xs tp
=======
  strengthenList : Narrowing xs ys -> List (Expr ys tp) -> StrongListR xs tp
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strengthenList : Narrowing xs ys -> List (Expr ys tp) -> StrongListR xs tp
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strengthenList : Narrowing xs ys -> List (Expr ys tp) -> StrongListR xs tp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strengthenList : Narrowing xs ys -> List (Expr ys tp) -> StrongListR xs tp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenList _ [] = StrongList []
  strengthenList t (x :: rest) = case (strengthenExpr t x, strengthenList t rest) of
    (Strong x', StrongList rest') => StrongList (x' :: rest')
    _ => ListReadDropped


<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenArm : Thin xs ys -> CaseArm ys tp -> StrongArmR xs tp
=======
  strengthenArm : Narrowing xs ys -> CaseArm ys tp -> StrongArmR xs tp
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strengthenArm : Narrowing xs ys -> CaseArm ys tp -> StrongArmR xs tp
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strengthenArm : Narrowing xs ys -> CaseArm ys tp -> StrongArmR xs tp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strengthenArm : Narrowing xs ys -> CaseArm ys tp -> StrongArmR xs tp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenArm t (MkCaseArm h x) = case strengthenExpr t x of
    Strong x' => StrongArm (MkCaseArm h x')
    ReadsDropped => ArmReadDropped


<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenArms : Thin xs ys -> List (CaseArm ys tp) -> StrongArmsR xs tp
=======
  strengthenArms : Narrowing xs ys -> List (CaseArm ys tp) -> StrongArmsR xs tp
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strengthenArms : Narrowing xs ys -> List (CaseArm ys tp) -> StrongArmsR xs tp
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strengthenArms : Narrowing xs ys -> List (CaseArm ys tp) -> StrongArmsR xs tp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strengthenArms : Narrowing xs ys -> List (CaseArm ys tp) -> StrongArmsR xs tp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenArms _ [] = StrongArms []
  strengthenArms t (a :: rest) = case (strengthenArm t a, strengthenArms t rest) of
    (StrongArm a', StrongArms rest') => StrongArms (a' :: rest')
    _ => ArmsReadDropped

------------------------------------------------------------------------------------------------------------------------
-- Projections and substitution
------------------------------------------------------------------------------------------------------------------------

||| A projection onto a field list: one term per field, at that field's type, in the field list's order. A heading is
||| computed exactly when its projection exists, so a head, a join's output or a grouping can never drop or mistype a
||| field.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Proj : List Heading -> List Attribute -> Type where
=======
data Proj : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data Proj : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data Proj : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data Proj : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ProjNil : Proj ctx []
  ProjCons : Expr ctx (attributeTy f) -> Proj ctx fs -> Proj ctx (f :: fs)

||| The term a projection gives the field at a position.
export
projAt : Proj ctx fs -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> Expr ctx tp
projAt ProjNil _ Refl impossible
projAt (ProjCons e _) Z Refl = e
projAt (ProjCons _ rest) (S n) prf = projAt rest n prf

export
projMask : Proj ctx fs -> ThinMask
projMask ProjNil = maskEmpty
projMask (ProjCons e rest) = maskUnion (exprMask e) (projMask rest)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
projKey : Proj ctx fs -> String
projKey p = fastConcat (go p)
  where
    go : Proj ctx gs -> List String
    go ProjNil = ["."]
    go (ProjCons e rest) = "," :: exprKey e :: go rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every parameter a projection's terms read, by its key, in field order, repeats kept.
export
projParams : Proj {r} ctx fs -> List (ExprKey r)
projParams ProjNil = []
projParams (ProjCons e rest) = exprParams e ++ projParams rest

||| A projection's keys, one per field in the field list's order.
export
projKeys : Proj {r} ctx fs -> List (ExprKey r)
projKeys ProjNil = []
projKeys (ProjCons e rest) = exprKey e :: projKeys rest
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

export
thinProj : Thin xs ys -> Proj xs fs -> Proj ys fs
thinProj _ ProjNil = ProjNil
thinProj t (ProjCons e rest) = ProjCons (thinExpr t e) (thinProj t rest)

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongProjR : List Heading -> List Attribute -> Type where
=======
data StrongProjR : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data StrongProjR : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data StrongProjR : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data StrongProjR : List (Heading r) -> List (Attribute r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  StrongProj : Proj xs fs -> StrongProjR xs fs
  ProjReadsDropped : StrongProjR xs fs

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
strengthenProj : Thin xs ys -> Proj ys fs -> StrongProjR xs fs
=======
strengthenProj : Narrowing xs ys -> Proj ys fs -> StrongProjR xs fs
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
strengthenProj : Narrowing xs ys -> Proj ys fs -> StrongProjR xs fs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
strengthenProj : Narrowing xs ys -> Proj ys fs -> StrongProjR xs fs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
strengthenProj : Narrowing xs ys -> Proj ys fs -> StrongProjR xs fs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
strengthenProj _ ProjNil = StrongProj ProjNil
strengthenProj t (ProjCons e rest) = case (strengthenExpr t e, strengthenProj t rest) of
  (Strong e', StrongProj rest') => StrongProj (ProjCons e' rest')
  _ => ProjReadsDropped

-- A field list without its first n attributes.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
dropFields : Nat -> List Attribute -> List Attribute
=======
dropFields : Nat -> List (Attribute r) -> List (Attribute r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
dropFields : Nat -> List (Attribute r) -> List (Attribute r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
dropFields : Nat -> List (Attribute r) -> List (Attribute r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
dropFields : Nat -> List (Attribute r) -> List (Attribute r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
dropFields Z fs = fs
dropFields (S _) [] = []
dropFields (S n) (_ :: fs) = dropFields n fs

-- The attribute after `n` dropped is `f`: then `f` is the attribute at position `n` (erased lemmas, by induction).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
0 dropAt : {0 f : Attribute} -> {0 fs : List Attribute} -> (all : List Attribute) -> (n : Nat)
=======
0 dropAt : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
0 dropAt : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
0 dropAt : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
0 dropAt : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         -> dropFields n all = f :: fs -> fieldTyAt all n = Found (attributeTy f)
dropAt [] Z Refl impossible
dropAt [] (S _) Refl impossible
dropAt (_ :: _) Z Refl = Refl
dropAt (_ :: as) (S n) prf = dropAt as n prf

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
0 dropNext : {0 f : Attribute} -> {0 fs : List Attribute} -> (all : List Attribute) -> (n : Nat)
=======
0 dropNext : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
0 dropNext : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
0 dropNext : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
0 dropNext : {0 f : (Attribute r)} -> {0 fs : List (Attribute r)} -> (all : List (Attribute r)) -> (n : Nat)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           -> dropFields n all = f :: fs -> dropFields (S n) all = fs
dropNext [] Z Refl impossible
dropNext [] (S _) Refl impossible
dropNext (_ :: _) Z Refl = Refl
dropNext (_ :: as) (S n) prf = dropNext as n prf

||| The identity projection of a heading over a context whose row 0 is that heading: one pass over its attributes,
||| each position proved from the walk itself.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
identityProj : (h : Heading) -> Proj (h :: ctx) (attributes h)
identityProj h = go Z (attributes h) Refl
  where
    go : (n : Nat) -> (fs : List Attribute) -> (0 prf : dropFields n (attributes h) = fs) -> Proj (h :: ctx) fs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
identityProj : (h : (Heading r)) -> Proj {r} (h :: ctx) (attributes h)
identityProj h = go Z (attributes h) Refl
  where
    go : (n : Nat) -> (fs : List (Attribute r)) -> (0 prf : dropFields n (attributes h) = fs) -> Proj {r} (h :: ctx) fs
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
    go _ [] _ = ProjNil
    go n (f :: fs) prf =
      ProjCons (ECol (MkRowIx Z Refl) (MkColIx n (attributeTy f) (dropAt {f} {fs} (attributes h) n prf)))
        (go (S n) fs (dropNext {f} {fs} (attributes h) n prf))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every field of a heading with its typed position, in the heading's order: one pass, each position proved from the
||| walk itself.
export
headingColumns : (h : (Heading r)) -> List (tp : (ScalarTy r) ** ColIx {r} h tp)
headingColumns h = go Z (attributes h) Refl
  where
    go : (n : Nat) -> (fs : List (Attribute r)) -> (0 prf : dropFields n (attributes h) = fs)
      -> List (tp : (ScalarTy r) ** ColIx h tp)
    go _ [] _ = []
    go n (f :: fs) prf =
      (attributeTy f ** MkColIx n (attributeTy f) (dropAt {f} {fs} (attributes h) n prf))
        :: go (S n) fs (dropNext {f} {fs} (attributes h) n prf)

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
||| A substitution of one row context by another: rows of the source context are either kept (by a thinning into the target) or
||| replaced, row 0 first, by a projection over the target (the expressions that compute that row's attributes there).
||| `SubstRow p (SubstThin ThinId)` reads a term over `h :: ctx` through the projection `p : Proj ctx (attributes h)`: selection
||| through projection, and inlining a let-bound relation into a match region.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Subst : List Heading -> List Heading -> Type where
=======
data Subst : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data Subst : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data Subst : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data Subst : List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  SubstThin : Thin xs ys -> Subst xs ys
  SubstRow : Proj ys (attributes h) -> Subst xs ys -> Subst (h :: xs) ys
  ||| Row 0 kept as row 0 of the target, the rest substituted below it (substitution under a binder).
  SubstKeep : Subst xs ys -> Subst (h :: xs) (h :: ys)

-- The thinning that drops the head of its source: weakening composed after `t`.
dropHead : Thin (h :: ys) zs -> Thin ys zs
dropHead ThinId = Drop ThinId
dropHead (Keep t) = Drop t
dropHead (Drop t) = Drop (dropHead t)

-- A row read through a substitution, the result moved by `acc` (the binders crossed so far, composed once, so a
-- replaced term is traversed once whatever the depth of the kept rows above it).
substRowAt : Subst xs ys -> Thin ys zs -> RowIx xs h -> ColIx h tp -> Expr zs tp
substRowAt (SubstThin t) acc r c = ECol (thinRow acc (thinRow t r)) c
substRowAt (SubstRow p _) acc (MkRowIx Z Refl) (MkColIx pos _ cprf) = thinExpr acc (projAt p pos cprf)
substRowAt (SubstRow _ s) acc (MkRowIx (S n) prf) c = substRowAt s acc (MkRowIx n prf) c
substRowAt (SubstKeep _) acc (MkRowIx Z prf) c = ECol (thinRow acc (MkRowIx Z prf)) c
substRowAt (SubstKeep s) acc (MkRowIx (S n) prf) c = substRowAt s (dropHead acc) (MkRowIx n prf) c

substRow : Subst xs ys -> RowIx xs h -> ColIx h tp -> Expr ys tp
substRow s r c = substRowAt s ThinId r c

mutual
  ||| A term read through a substitution (total: every row is kept or replaced).
  export
  substExpr : Subst xs ys -> Expr xs tp -> Expr ys tp
  substExpr s (ECol r c) = substRow s r c
  substExpr _ (EParam n t) = EParam n t
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  substExpr _ (EClaim c f t) = EClaim c f t
  substExpr _ (ELit t v) = ELit t v
  substExpr _ ETransactionTime = ETransactionTime
  substExpr s (EApply f as) = EApply f (substArgs s as)
  substExpr s (ECall n t as) = ECall n t (substNamed s as)
  substExpr s (EAnd x xs) = EAnd (substExpr s x) (substList s xs)
  substExpr s (EOr x xs) = EOr (substExpr s x) (substList s xs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  substExpr _ (EClaim c) = EClaim c
  substExpr _ (ELit t v) = ELit t v
  substExpr _ ETransactionTime = ETransactionTime
  substExpr s (EStamp k t as) = EStamp k t (substArgs s as)
  substExpr s (EApply f as) = EApply f (substArgs s as)
  substExpr s (ECall n t as) = ECall n t (substNamed s as)
  substExpr s (EAnd x y ys) = EAnd (substExpr s x) (substExpr s y) (substList s ys)
  substExpr s (EOr x y ys) = EOr (substExpr s x) (substExpr s y) (substList s ys)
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
  substExpr s (ENot x) = ENot (substExpr s x)
  substExpr s (ECond c a b) = ECond (substExpr s c) (substExpr s a) (substExpr s b)
  substExpr s (EIn x v vs) = EIn (substExpr s x) v vs
  substExpr s (ESumTag t x) = ESumTag t (substExpr s x)
  substExpr s (ESumField x h f t) = ESumField (substExpr s x) h f t
  substExpr s (ESumMake t h as) = ESumMake t h (substNamed s as)
  substExpr s (ECases x a as) = ECases (substExpr s x) (substArm s a) (substArms s as)

  substArgs : Subst xs ys -> Args xs ts -> Args ys ts
  substArgs _ ArgNil = ArgNil
  substArgs s (ArgCons x xs) = ArgCons (substExpr s x) (substArgs s xs)

  substNamed : Subst xs ys -> NamedArgs xs -> NamedArgs ys
  substNamed _ NamedNil = NamedNil
  substNamed s (NamedCons n t x xs) = NamedCons n t (substExpr s x) (substNamed s xs)

  export
  substList : Subst xs ys -> List (Expr xs tp) -> List (Expr ys tp)
  substList _ [] = []
  substList s (x :: xs) = substExpr s x :: substList s xs

  substArm : Subst xs ys -> CaseArm xs tp -> CaseArm ys tp
  substArm s (MkCaseArm h x) = MkCaseArm h (substExpr s x)

  substArms : Subst xs ys -> List (CaseArm xs tp) -> List (CaseArm ys tp)
  substArms _ [] = []
  substArms s (a :: as) = substArm s a :: substArms s as

export
substProj : Subst xs ys -> Proj xs fs -> Proj ys fs
substProj _ ProjNil = ProjNil
substProj s (ProjCons e rest) = ProjCons (substExpr s e) (substProj s rest)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A constant row: one literal per attribute of a field list, so its arity is the heading's by construction; each
||| literal stands at its attribute's type.
public export
data LitRow : List Attribute -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- Instantiation: rows through a substitution, parameters through a parameter map, in one pass
------------------------------------------------------------------------------------------------------------------------

||| Parameter leaves replaced by typed terms of the target, by name and type: the callee's EParam n t becomes the
||| reader's argument typed at t. A name the map does not hold stays EParam (a parameter both scopes read).
public export
record ParamSub {0 r : Roster} (ys : List (Heading r)) where
  constructor MkParamSub
  argOf : (n : String) -> (t : ScalarTy r) -> Lookup (Expr ys t)

||| The map that holds no parameter: every EParam stays.
public export
NoParams : {0 ys : List (Heading r)} -> ParamSub ys
NoParams = MkParamSub (\_, _ => Missing)

||| A parameter map moved under rows / along a thinning, so it can follow a binder.
export
thinParamSub : Thin ys zs -> ParamSub ys -> ParamSub zs
thinParamSub t ps = MkParamSub (\n, ty => case argOf ps n ty of
  Found e => Found (thinExpr t e)
  Missing => Missing)

-- A parameter read through a map over `pc`, its term moved into the target by `pt` (the binders crossed since the map
-- was given, composed once, so a found term is moved once whatever the depth).
paramAt : ParamSub pc -> Thin pc ys -> (n : String) -> (t : ScalarTy r) -> Expr {r} ys t
paramAt ps pt n t = case argOf ps n t of
  Found e => thinExpr pt e
  Missing => EParam n t

mutual
  -- One pass over a term: rows through the Subst, parameters through the map at `pt`.
  instExprAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> Expr xs tp -> Expr ys tp
  instExprAt s _ _ (ECol r c) = substRow s r c
  instExprAt _ ps pt (EParam n t) = paramAt ps pt n t
  instExprAt _ _ _ (EClaim c) = EClaim c
  instExprAt _ _ _ (ELit t v) = ELit t v
  instExprAt _ _ _ ETransactionTime = ETransactionTime
  instExprAt s ps pt (EStamp k t as) = EStamp k t (instArgsAt s ps pt as)
  instExprAt s ps pt (EApply f as) = EApply f (instArgsAt s ps pt as)
  instExprAt s ps pt (ECall n t as) = ECall n t (instNamedAt s ps pt as)
  instExprAt s ps pt (EAnd x y ys) = EAnd (instExprAt s ps pt x) (instExprAt s ps pt y) (instListAt s ps pt ys)
  instExprAt s ps pt (EOr x y ys) = EOr (instExprAt s ps pt x) (instExprAt s ps pt y) (instListAt s ps pt ys)
  instExprAt s ps pt (ENot x) = ENot (instExprAt s ps pt x)
  instExprAt s ps pt (ECond c a b) = ECond (instExprAt s ps pt c) (instExprAt s ps pt a) (instExprAt s ps pt b)
  instExprAt s ps pt (EIn x v vs) = EIn (instExprAt s ps pt x) v vs
  instExprAt s ps pt (ESumTag t x) = ESumTag t (instExprAt s ps pt x)
  instExprAt s ps pt (ESumField x h f t) = ESumField (instExprAt s ps pt x) h f t
  instExprAt s ps pt (ESumMake t h as) = ESumMake t h (instNamedAt s ps pt as)
  instExprAt s ps pt (ECases x a as) = ECases (instExprAt s ps pt x) (instArmAt s ps pt a) (instArmsAt s ps pt as)

  instArgsAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> Args xs ts -> Args ys ts
  instArgsAt _ _ _ ArgNil = ArgNil
  instArgsAt s ps pt (ArgCons x xs) = ArgCons (instExprAt s ps pt x) (instArgsAt s ps pt xs)

  instNamedAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> NamedArgs xs -> NamedArgs ys
  instNamedAt _ _ _ NamedNil = NamedNil
  instNamedAt s ps pt (NamedCons n t x xs) = NamedCons n t (instExprAt s ps pt x) (instNamedAt s ps pt xs)

  instListAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> List (Expr xs tp) -> List (Expr ys tp)
  instListAt _ _ _ [] = []
  instListAt s ps pt (x :: xs) = instExprAt s ps pt x :: instListAt s ps pt xs

  instArmAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> CaseArm xs tp -> CaseArm ys tp
  instArmAt s ps pt (MkCaseArm h x) = MkCaseArm h (instExprAt s ps pt x)

  instArmsAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> List (CaseArm xs tp) -> List (CaseArm ys tp)
  instArmsAt _ _ _ [] = []
  instArmsAt s ps pt (a :: as) = instArmAt s ps pt a :: instArmsAt s ps pt as

instProjAt : Subst xs ys -> ParamSub pc -> Thin pc ys -> Proj xs fs -> Proj ys fs
instProjAt _ _ _ ProjNil = ProjNil
instProjAt s ps pt (ProjCons e rest) = ProjCons (instExprAt s ps pt e) (instProjAt s ps pt rest)

||| One pass over a term: rows through the Subst (as substExpr does), parameters through the ParamSub.
||| Laws: instExpr s NoParams e = substExpr s e (instNoParams, proved); instExpr (SubstThin t) NoParams e = thinExpr t e
||| (grizzle-logical-test).
export
instExpr : Subst xs ys -> ParamSub ys -> Expr xs tp -> Expr ys tp
instExpr s ps = instExprAt s ps ThinId

export
instList : Subst xs ys -> ParamSub ys -> List (Expr xs tp) -> List (Expr ys tp)
instList s ps = instListAt s ps ThinId

export
instProj : Subst xs ys -> ParamSub ys -> Proj xs fs -> Proj ys fs
instProj s ps = instProjAt s ps ThinId

export
instNamed : Subst xs ys -> ParamSub ys -> NamedArgs xs -> NamedArgs ys
instNamed s ps = instNamedAt s ps ThinId

-- Instantiation over a map moved along `pt`, for Logical.Rel's walk under binders (the map's thinnings composed once).
export
instExprUnder : Subst xs ys -> ParamSub pc -> Thin pc ys -> Expr xs tp -> Expr ys tp
instExprUnder = instExprAt

export
instListUnder : Subst xs ys -> ParamSub pc -> Thin pc ys -> List (Expr xs tp) -> List (Expr ys tp)
instListUnder = instListAt

export
instProjUnder : Subst xs ys -> ParamSub pc -> Thin pc ys -> Proj xs fs -> Proj ys fs
instProjUnder = instProjAt

export
instNamedUnder : Subst xs ys -> ParamSub pc -> Thin pc ys -> NamedArgs xs -> NamedArgs ys
instNamedUnder = instNamedAt

mutual
  -- Instantiation with no parameter map is substitution, under any move of the (empty) map.
  0 instNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (e : Expr xs tp)
                -> instExprAt s NoParams pt e = substExpr s e
  instNoParams s pt (ECol r c) = Refl
  instNoParams s pt (EParam n t) = Refl
  instNoParams s pt (EClaim c) = Refl
  instNoParams s pt (ELit t v) = Refl
  instNoParams s pt ETransactionTime = Refl
  instNoParams s pt (EStamp k t as) = cong (EStamp k t) (argsNoParams s pt as)
  instNoParams s pt (EApply f as) = cong (EApply f) (argsNoParams s pt as)
  instNoParams s pt (ECall n t as) = cong (ECall n t) (namedNoParams s pt as)
  instNoParams s pt (EAnd x y ys) =
    rewrite instNoParams s pt x in rewrite instNoParams s pt y in rewrite listNoParams s pt ys in Refl
  instNoParams s pt (EOr x y ys) =
    rewrite instNoParams s pt x in rewrite instNoParams s pt y in rewrite listNoParams s pt ys in Refl
  instNoParams s pt (ENot x) = cong ENot (instNoParams s pt x)
  instNoParams s pt (ECond c a b) =
    rewrite instNoParams s pt c in rewrite instNoParams s pt a in rewrite instNoParams s pt b in Refl
  instNoParams s pt (EIn x v vs) = rewrite instNoParams s pt x in Refl
  instNoParams s pt (ESumTag t x) = cong (ESumTag t) (instNoParams s pt x)
  instNoParams s pt (ESumField x h f t) = rewrite instNoParams s pt x in Refl
  instNoParams s pt (ESumMake t h as) = cong (ESumMake t h) (namedNoParams s pt as)
  instNoParams s pt (ECases x a as) =
    rewrite instNoParams s pt x in rewrite armNoParams s pt a in rewrite armsNoParams s pt as in Refl

  0 argsNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (as : Args xs ts)
                -> instArgsAt s NoParams pt as = substArgs s as
  argsNoParams s pt ArgNil = Refl
  argsNoParams s pt (ArgCons x xs) = rewrite instNoParams s pt x in rewrite argsNoParams s pt xs in Refl

  0 namedNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (as : NamedArgs xs)
                 -> instNamedAt s NoParams pt as = substNamed s as
  namedNoParams s pt NamedNil = Refl
  namedNoParams s pt (NamedCons n t x xs) = rewrite instNoParams s pt x in rewrite namedNoParams s pt xs in Refl

  0 listNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (es : List (Expr xs tp))
                -> instListAt s NoParams pt es = substList s es
  listNoParams s pt [] = Refl
  listNoParams s pt (x :: xs) = rewrite instNoParams s pt x in rewrite listNoParams s pt xs in Refl

  0 armNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (a : CaseArm xs tp)
               -> instArmAt s NoParams pt a = substArm s a
  armNoParams s pt (MkCaseArm h x) = cong (MkCaseArm h) (instNoParams s pt x)

  0 armsNoParams : (s : Subst xs ys) -> (pt : Thin pc ys) -> (as : List (CaseArm xs tp))
                -> instArmsAt s NoParams pt as = substArms s as
  armsNoParams s pt [] = Refl
  armsNoParams s pt (a :: as) = rewrite armNoParams s pt a in rewrite armsNoParams s pt as in Refl

||| The public form of the law: instExpr s NoParams e = substExpr s e.
export
0 instExprNoParams : (s : Subst xs ys) -> (e : Expr xs tp) -> instExpr s NoParams e = substExpr s e
instExprNoParams s e = instNoParams s ThinId e

||| A parameter the map holds at its type is its term; one it does not hold stays EParam.
export
0 instParam : (s : Subst xs ys) -> (ps : ParamSub ys) -> (n : String) -> (t : ScalarTy r)
           -> instExpr s ps (EParam n t) = (case argOf ps n t of { Found e => e; Missing => EParam n t })
instParam s ps n t with (argOf ps n t)
  _ | Found e = Refl
  _ | Missing = Refl

------------------------------------------------------------------------------------------------------------------------
-- Renaming a row by attribute name
------------------------------------------------------------------------------------------------------------------------

||| A row renamed column-wise through a name map: every column of `from` as the column of `to` its mapped name names
||| (lookupColNamed), at the same type. Missing when `to` lacks a mapped name or a type differs. The caller states the
||| map: a binding row's Positional i j names shift to Positional (i + m - 1) j when m atoms are spliced in.
export
renameRowBy : (AttrName -> AttrName) -> (from : Heading r) -> (to : Heading r)
           -> Lookup (Proj {r} (to :: ctx) (attributes from))
renameRowBy f from to = go (attributes from)
  where
    go : (fs : List (Attribute r)) -> Lookup (Proj (to :: ctx) fs)
    go [] = Found ProjNil
    go (a :: as) = case lookupColNamed to (f (attributeName a)) of
      ColMissing => Missing
      ColFound tp c => case (decEq tp (attributeTy a), go as) of
        (Yes Refl, Found rest) => Found (ProjCons (ECol (MkRowIx Z Refl) c) rest)
        _ => Missing

||| A row renamed column-wise by attribute name (renameRowBy id). Renaming a heading to itself is its identity
||| projection (grizzle-logical-test).
export
renameRow : (from : Heading r) -> (to : Heading r) -> Lookup (Proj {r} (to :: ctx) (attributes from))
renameRow = renameRowBy id

||| A constant row: one literal per attribute of a field list, so its arity is the heading's by construction; each
||| literal stands at its attribute's type.
public export
data LitRow : List (Attribute r) -> Type where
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
  LitNil : LitRow []
  LitCons : Literal -> LitRow fs -> LitRow (f :: fs)

export
litRowLiterals : LitRow fs -> List Literal
litRowLiterals LitNil = []
litRowLiterals (LitCons l rest) = l :: litRowLiterals rest

||| A constant row as a projection of literals at its attributes' types: `substExpr (SubstRow p (SubstThin ThinId))`
||| then reads a predicate over that row as a closed term (for Scalar.Eval to decide).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
literalRow : {fs : List Attribute} -> LitRow fs -> Proj ctx fs
literalRow {fs = []} LitNil = ProjNil
literalRow {fs = f :: _} (LitCons l rest) = ProjCons (ELit (attributeTy f) l) (literalRow rest)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
literalRow : {fs : List (Attribute r)} -> LitRow {r} fs -> Proj ctx fs
literalRow {fs = []} LitNil = ProjNil
literalRow {fs = f :: _} (LitCons l rest) = ProjCons (ELit (attributeTy f) l) (literalRow rest)

------------------------------------------------------------------------------------------------------------------------
-- A term's spelling
------------------------------------------------------------------------------------------------------------------------

-- A key's spelling as text, for a program digest's pre-image only (Build.programDigest): the prefix code the digest has
-- always hashed, each part a self-delimiting token (its length first) or a fixed tag, so a digest is a function of the
-- typed key alone. Nothing compares spellings: terms compare by their keys.
tok : String -> String
tok s = show (length s) ++ ":" ++ s

natTok : Nat -> String
natTok n = show n ++ ";"

litTokens : Literal -> List String
litTokens (LitText s) = ["T", tok s]
litTokens (LitInteger i) = ["I", tok (show i)]
litTokens (LitDecimal d) = ["D", tok d]
litTokens (LitBool True) = ["B1"]
litTokens (LitBool False) = ["B0"]
litTokens (LitTyped s) = ["Y", tok s]

mutual
  keyTokens : (n : RosterSpell r) -> ExprKey r -> List String -> List String
  keyTokens n (KCol r c) acc = "c" :: natTok r :: natTok c :: acc
  keyTokens n (KParam nm t) acc = "p" :: tok nm :: tok (spellingText (spellIn n t)) :: acc
  keyTokens n (KClaim d f t) acc = "m" :: tok (schemaText d.schema) :: tok d.name :: tok (userNameText f) :: tok (spellingText (spellIn n t)) :: acc
  keyTokens n (KLit t v) acc = "l" :: tok (spellingText (spellIn n t)) :: (litTokens v ++ acc)
  keyTokens n KTransactionTime acc = "t" :: acc
  keyTokens n (KStamp k t as) acc = "z" :: tok (identText (spell (ClockStamp k))) :: tok (spellingText (spellIn n t)) :: argsTokens n as acc
  keyTokens n (KApply f as) acc = "a" :: tok (fnKey n f) :: argsTokens n as acc
  keyTokens n (KCall nm t as) acc = "f" :: tok nm :: tok (spellingText (spellIn n t)) :: namedTokens n as acc
  keyTokens n (KAnd x y ys) acc = "&" :: natTok (S (length ys)) :: keyTokens n x (keyTokens n y (listTokens n ys acc))
  keyTokens n (KOr x y ys) acc = "|" :: natTok (S (length ys)) :: keyTokens n x (keyTokens n y (listTokens n ys acc))
  keyTokens n (KNot x) acc = "!" :: keyTokens n x acc
  keyTokens n (KCond c a b) acc = "?" :: keyTokens n c (keyTokens n a (keyTokens n b acc))
  keyTokens n (KIn x v vs) acc = "i" :: natTok (length vs) :: keyTokens n x (litTokens v ++ (concatMap litTokens vs ++ acc))
  keyTokens n (KSumTag t x) acc = "g" :: tok (spellingText (spellIn n t)) :: keyTokens n x acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  keyTokens n (KSumField x h f t) acc = "s" :: tok h :: tok f :: tok (spellingText (spellIn n t)) :: keyTokens n x acc
  keyTokens n (KSumMake t h as) acc = "k" :: tok (spellingText (spellIn n t)) :: tok h :: namedTokens n as acc
=======
  keyTokens n (KSumField x h f t) acc = "s" :: tok h.text :: tok f.text :: tok (spellingText (spellIn n t)) :: keyTokens n x acc
  keyTokens n (KSumMake t h as) acc = "k" :: tok (spellingText (spellIn n t)) :: tok h.text :: namedTokens n as acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  keyTokens n (KSumField x h f t) acc = "s" :: tok h.text :: tok f.text :: tok (spellingText (spellIn n t)) :: keyTokens n x acc
  keyTokens n (KSumMake t h as) acc = "k" :: tok (spellingText (spellIn n t)) :: tok h.text :: namedTokens n as acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  keyTokens n (KSumField x h f t) acc = "s" :: tok h.text :: tok f.text :: tok (spellingText (spellIn n t)) :: keyTokens n x acc
  keyTokens n (KSumMake t h as) acc = "k" :: tok (spellingText (spellIn n t)) :: tok h.text :: namedTokens n as acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  keyTokens n (KCases x as) acc = "w" :: natTok (pred (length as)) :: keyTokens n x (armsTokens n as acc)

  -- Argument lists are closed by a terminator, so concatenated keys stay a prefix code.
  argsTokens : (n : RosterSpell r) -> List (ExprKey r) -> List String -> List String
  argsTokens n [] acc = "." :: acc
  argsTokens n (x :: xs) acc = "," :: keyTokens n x (argsTokens n xs acc)

  namedTokens : (n : RosterSpell r) -> List (NamedKey r) -> List String -> List String
  namedTokens n [] acc = "." :: acc
  namedTokens n (MkNamedKey nm t x :: xs) acc = "," :: tok nm :: tok (spellingText (spellIn n t)) :: keyTokens n x (namedTokens n xs acc)

  listTokens : (n : RosterSpell r) -> List (ExprKey r) -> List String -> List String
  listTokens n [] acc = acc
  listTokens n (x :: xs) acc = keyTokens n x (listTokens n xs acc)

  armsTokens : (n : RosterSpell r) -> List (ArmKey r) -> List String -> List String
  armsTokens n [] acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  armsTokens n (MkArmKey h x :: as) acc = tok h :: keyTokens n x (armsTokens n as acc)
=======
  armsTokens n (MkArmKey h x :: as) acc = tok h.text :: keyTokens n x (armsTokens n as acc)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  armsTokens n (MkArmKey h x :: as) acc = tok h.text :: keyTokens n x (armsTokens n as acc)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  armsTokens n (MkArmKey h x :: as) acc = tok h.text :: keyTokens n x (armsTokens n as acc)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A term's spelling (its key's), for a program digest's pre-image.
export
exprSpelling : (n : RosterSpell r) -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> Expr ctx tp -> String
exprSpelling n e = fastConcat (keyTokens n (exprKey e) [])

||| A projection's spelling: each field's term, then a terminator.
export
projSpelling : (n : RosterSpell r) -> {0 ctx : List (Heading r)} -> {0 fs : List (Attribute r)} -> Proj ctx fs -> String
projSpelling n p = fastConcat (concatMap (\k => [",", fastConcat (keyTokens n k [])]) (projKeys p) ++ ["."])

||| A named argument list's spelling: each argument's name, type and term, then a terminator.
export
namedSpelling : (n : RosterSpell r) -> {0 ctx : List (Heading r)} -> NamedArgs ctx -> String
namedSpelling n as = fastConcat (namedTokens n (namedKeys as) [])

||| A constant row's spelling: its arity, then each literal.
export
rowSpelling : List Literal -> String
rowSpelling vs = fastConcat (natTok (length vs) :: concatMap litTokens vs)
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
