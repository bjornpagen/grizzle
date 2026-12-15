<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A computed attribute (a function of its tuple's own attributes). Owner N-COMPUTED.
|||
||| Contract with Check.Schema: `checkComputed` is called for every base attribute written as computed, `at` its
||| `writing` node, with its relation's attributes; an Accepted ComputedAttribute is stored in the checked schema
||| (Check.Schema.computedAttributes, by relation and attribute), and Check.Schema answers `computedInputs` and
||| `digestSources` for it by `inputsOf` and `digestOf` here.
module Grizzle.Check.Schema.Computed

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| Whether a computed attribute is SHA-256 over injectively framed columns.
public export
data DigestSources : Type where
  Sha256Of : (cols : List String) -> DigestSources
  NotDigest : DigestSources

||| An admitted computed attribute: the attributes it reads and its expression.
public export
record ComputedAttribute where
  constructor MkComputedAttribute
  inputs : List String
  expr : ExprDesc

||| The attributes a computed attribute reads.
export
inputsOf : ComputedAttribute -> List String
inputsOf = (.inputs)

||| Whether the computed attribute is a framed SHA-256 digest of columns.
export
digestOf : ComputedAttribute -> DigestSources
digestOf _ = NotDigest

export
checkComputed : (relation : QualName) -> (attribute : BaseAttributeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
             -> (at : JsonPath) -> ExprDesc -> Verdict ComputedAttribute
checkComputed _ _ _ at _ = declinedAt at (NotImplemented "a computed attribute")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Computed attributes, as the checker admits them (owner N-COMPUTED): a column whose value is a term over its own
||| row, stored by PostgreSQL as a generated column (`GENERATED ALWAYS AS (term) STORED`) and recomputed by every
||| write of that row, so a content-derived fact (a digest, a length, a predecessor's number) is stored once per write
||| and never recomputed by a read.
|||
||| `checkComputed` types the column's term ONCE (Logical.Typing's typeRowTerm) over the relation's stored heading (its
||| columns that are not computed: a term naming a computed column is refused at its node, PostgreSQL's 42P17), at
||| exactly the column's type, row-local by the typer's own decision, then proves it total (Logical.Computed) and that
||| every installed helper its SQL calls is defined (Scalar.Helpers). The catalogue stores the RowTerm in the
||| column's role; everything else here is a function of that typed term: its inputs, its digest sources, its SQL.
module Grizzle.Check.Schema.Computed

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Names
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Logical.Sql
import Grizzle.Logical.Computed
import Grizzle.Logical.Typing
import Grizzle.Check.Schema.Verdict
import Grizzle.Scalar.Helpers

%default total

------------------------------------------------------------------------------------------------------------------------
-- The verdict
------------------------------------------------------------------------------------------------------------------------

||| A computed column's term: typed at exactly the column's type `t` over its relation's stored heading (its columns
||| that are not computed), with the proofs that it reads that row alone and that no precondition is left unproved.
||| The catalogue's `ComputedTerm s r t = RowTerm (storedHeading s r) t` is the column's role (`Computed :
||| ComputedTerm s r t -> ColumnRole s r t`), so a term of another type, or over another heading, is ill-typed there.
public export
record RowTerm {0 r : Roster} (stored : (Heading r)) (t : (ScalarTy r)) where
  constructor CheckedTerm
  term : Expr {r} [stored] t
  0 local : RowLocal term
  0 defined : unprovedOf term = []

-- How a term's leaves are refused: a name the stored heading lacks is the relation's computed column (42P17) or no
-- column at all; a foreign leaf names what it reads.
export
faultsOf : (relation : QualName) -> (heading : (Heading r)) -> (column : String) -> TermFaults StoredRowScope
faultsOf relation heading column = MkTermFaults unknown (ComputedNotRowLocal relation column)
  where
    unknown : String -> RefusalKind
    unknown a = if elem a (map (attrNameText . attributeName) (attributes heading))
                  then ComputedNotRowLocal relation column (ReadsComputed a)
                  else UnknownAttribute relation a NoNearest

||| The decision on an already-typed, row-local term (`at` its node): every precondition proved (else each refused,
||| PartialOperation where it names an operand's bound); every helper its SQL calls is installed (Scalar.Helpers'
||| helperDefinition is total). checkComputed's second half, exported so it is executed on typed terms directly.
export
admitTyped : {stored : Heading r} -> {t : ScalarTy r} -> RosterSpell r -> (at : JsonPath) -> (e : Expr {r} [stored] t) -> (0 local : RowLocal e)
          -> Outcome (RowTerm stored t)
admitTyped sp at e local with (unprovedOf e) proof allProved
  _ | [] = Done (CheckedTerm e local allProved)
  _ | (u :: us) = Refused (MkNonEmpty (unprovedRefusal sp at u) (map (unprovedRefusal sp at) us))

||| The verdict of a computed column `column` of `relation` (whose full heading is `heading`, whose stored heading is
||| `stored`): its term (at its `writing.expr` node `at`) typed once at exactly the column's type `t` over the stored
||| heading, row-local, then admitted (admitTyped); or every refusal of it (an internal error of the typer stays one).
export
checkComputed : (TypeResolver r) -> (relation : QualName) -> (heading : (Heading r)) -> (stored : (Heading r)) -> (column : String)
             -> (t : (ScalarTy r)) -> (at : JsonPath) -> ExprDesc -> Outcome (RowTerm stored t)
checkComputed resolver relation heading stored column t at term =
  andThen (typeRowTerm resolver (faultsOf relation heading column) relation stored t at term) (\(e ** local) => admitTyped resolver.spell at e local)

------------------------------------------------------------------------------------------------------------------------
-- Functions of the typed term
------------------------------------------------------------------------------------------------------------------------

mutual
  -- The stored heading's column positions a term reads, in reading order.
  colsOf : Expr {r} [h] t -> List Nat
  colsOf (ECol _ c) = [colPos c]
  colsOf (EApply _ as) = argCols as
  colsOf (ECall _ _ as) = namedCols as
  colsOf (EAnd x y ys) = colsOf x ++ colsOf y ++ listCols ys
  colsOf (EOr x y ys) = colsOf x ++ colsOf y ++ listCols ys
  colsOf (ENot x) = colsOf x
  colsOf (ECond c a b) = colsOf c ++ colsOf a ++ colsOf b
  colsOf (EIn x _ _) = colsOf x
  colsOf (ESumTag _ x) = colsOf x
  colsOf (ESumField x _ _ _) = colsOf x
  colsOf (ESumMake _ _ as) = namedCols as
  colsOf (ECases x (MkCaseArm _ a) as) = colsOf x ++ colsOf a ++ armCols as
  colsOf (EParam _ _) = []
  colsOf (EClaim _) = []
  colsOf (ELit _ _) = []
  colsOf ETransactionTime = []
  colsOf (EStamp _ _ as) = argCols as

  argCols : Args {r} [h] ts -> List Nat
  argCols ArgNil = []
  argCols (ArgCons x xs) = colsOf x ++ argCols xs

  namedCols : NamedArgs {r} [h] -> List Nat
  namedCols NamedNil = []
  namedCols (NamedCons _ _ x xs) = colsOf x ++ namedCols xs

  listCols : List (Expr {r} [h] TyBool) -> List Nat
  listCols [] = []
  listCols (x :: xs) = colsOf x ++ listCols xs

  armCols : List (CaseArm {r} [h] t) -> List Nat
  armCols [] = []
  armCols (MkCaseArm _ x :: xs) = colsOf x ++ armCols xs

-- The names of a heading's columns at positions.
namesAt : Heading r -> List Nat -> List String
namesAt h ps = concatMap (\p => case indexList p (attributes h) of { Found a => [attrNameText (attributeName a)]; Missing => [] }) ps

||| The columns a computed term reads, each once, in reading order: its generated column's inputs (a write of any of
||| them recomputes it).
export
computedInputs : {stored : (Heading r)} -> RowTerm {r} stored t -> List String
computedInputs ct = nub (namesAt stored (colsOf ct.term))

||| Whether a computed column is a digest field: SHA-256 of one stored field (`sha256` of a text's UTF-8 bytes or of a
||| bytea), so its relation's references carry the link (Logical.Rel's DigestOf).
public export
data DigestSource : (Heading r) -> Type where
  Sha256Of : Digested {r} tp -> ColIx stored tp -> DigestSource stored
  NotDigest : DigestSource {r} stored

-- A call's one argument when it is a column of the row (the digests take one: Registry's sha256Text and sha256Bytes).
soleColumn : Args {r} [h] ts -> ColLookup h
soleColumn (ArgCons (ECol (MkRowIx Z at) (MkColIx p t ok)) ArgNil) = ColFound t (replace {p = \x => ColIx x t} (sym (foundInjective at)) (MkColIx p t ok))
soleColumn _ = ColMissing

||| A computed term's digest source.
export
digestOf : RowTerm {r} stored t -> DigestSource stored
digestOf ct = case ct.term of
    EApply (FnText Sha256Text) as => named DigestsText (soleColumn as)
    EApply (FnText Sha256Bytes) as => named DigestsBytes (soleColumn as)
    _ => NotDigest
  where
    named : Digested {r} tp -> ColLookup stored -> DigestSource stored
    named DigestsText (ColFound TyText c) = Sha256Of DigestsText c
    named DigestsBytes (ColFound TyBytea c) = Sha256Of DigestsBytes c
    named _ _ = NotDigest

||| A computed column's generated term as SQL, under bare columns of its own table: the `expr` of
||| `GENERATED ALWAYS AS (expr) STORED` (Ddl.Object's GeneratedStored), read off the column's role.
export
computedSql : {stored : (Heading r)} -> (CatalogRender r) -> RowTerm {r} stored t -> Outcome (SqlExpr 0 NotNull)
computedSql cat ct = rowTermSql cat stored ct.term ct.local

||| A computed column's term as SQL over a statement's row (`column` spells each stored column, e.g. an input alias's):
||| what a write compares a caller's supplied value against, so a supplied digest is verified, never stored as given
||| (generated-input exclusion: the column itself is always PostgreSQL's to compute).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
computedSqlOver : {0 ar : Nat} -> {stored : (Heading r)} -> (CatalogRender r) -> (column : SqlIdent -> SqlExpr ar NotNull) -> RowTerm {r} stored t
               -> Outcome (SqlExpr ar NotNull)
computedSqlOver cat column ct = rowTermSqlOver cat stored column ct.term ct.local
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
computedSqlOver : {0 ar : Nat} -> {stored : (Heading r)} -> (CatalogRender r) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> RowTerm {r} stored t
               -> Outcome (SqlExpr ar NotNull)
computedSqlOver cat column ct = rowTermSqlOver cat stored column ct.term ct.local
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
computedSqlOver : {0 ar : Nat} -> {stored : (Heading r)} -> (CatalogRender r) -> (column : SqlIdent -> Outcome (SqlExpr ar NotNull)) -> RowTerm {r} stored t
               -> Outcome (SqlExpr ar NotNull)
computedSqlOver cat column ct = rowTermSqlOver cat stored column ct.term ct.local
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
