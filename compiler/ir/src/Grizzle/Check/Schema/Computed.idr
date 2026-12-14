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
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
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
record RowTerm (stored : Heading) (t : ScalarTy) where
  constructor CheckedTerm
  term : Expr [stored] t
  0 local : RowLocal term
  0 defined : unprovedOf term = []

-- How a term's leaves are refused: a name the stored heading lacks is the relation's computed column (42P17) or no
-- column at all; a foreign leaf names what it reads.
export
faultsOf : (relation : QualName) -> (heading : Heading) -> (column : String) -> TermFaults StoredRowScope
faultsOf relation heading column = MkTermFaults unknown (ComputedNotRowLocal relation column)
  where
    unknown : String -> RefusalKind
    unknown a = if elem a (map (userNameText . attributeName) (attributes heading))
                  then ComputedNotRowLocal relation column (ReadsComputed a)
                  else UnknownAttribute relation a NoNearest

-- Proved total, or every unproved precondition refused at the term's node.
proving : {stored : Heading} -> {t : ScalarTy} -> JsonPath
       -> (e : Expr [stored] t) -> (0 local : RowLocal e) -> Outcome (RowTerm stored t)
proving at e local with (unprovedOf e) proof allProved
  _ | [] = Done (CheckedTerm e local allProved)
  _ | (u :: us) = Refused (MkNonEmpty (unprovedRefusal at u) (map (unprovedRefusal at) us))

||| The decision on an already-typed, row-local term (`at` its node): every installed helper its SQL calls defined
||| (else GZ0090 naming the helper), then every precondition proved (else each refused, PartialOperation where it
||| names an operand's bound). checkComputed's second half, exported so it is executed on typed terms directly.
export
admitTyped : {stored : Heading} -> {t : ScalarTy} -> (at : JsonPath) -> (e : Expr [stored] t) -> (0 local : RowLocal e)
          -> Outcome (RowTerm stored t)
admitTyped at e local = case undefinedHelpersOf e of
    [] => proving at e local
    (h :: hs) => Refused (MkNonEmpty (helperRefusal h) (map helperRefusal hs))
  where
    helperRefusal : FixedObj -> Refusal
    helperRefusal h = refuseAt at (NotImplemented ("a computed attribute calling the installed helper " ++ fixedText h))

||| The verdict of a computed column `column` of `relation` (whose full heading is `heading`, whose stored heading is
||| `stored`): its term (at its `writing.expr` node `at`) typed once at exactly the column's type `t` over the stored
||| heading, row-local, then admitted (admitTyped); or every refusal of it (an internal error of the typer stays one).
export
checkComputed : TypeResolver -> (relation : QualName) -> (heading : Heading) -> (stored : Heading) -> (column : String)
             -> (t : ScalarTy) -> (at : JsonPath) -> ExprDesc -> Outcome (RowTerm stored t)
checkComputed resolver relation heading stored column t at term =
  andThen (typeRowTerm resolver (faultsOf relation heading column) relation stored t at term) (\(e ** local) => admitTyped at e local)

------------------------------------------------------------------------------------------------------------------------
-- Functions of the typed term
------------------------------------------------------------------------------------------------------------------------

mutual
  -- The stored heading's column positions a term reads, in reading order.
  colsOf : Expr [h] t -> List Nat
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

  argCols : Args [h] ts -> List Nat
  argCols ArgNil = []
  argCols (ArgCons x xs) = colsOf x ++ argCols xs

  namedCols : NamedArgs [h] -> List Nat
  namedCols NamedNil = []
  namedCols (NamedCons _ _ x xs) = colsOf x ++ namedCols xs

  listCols : List (Expr [h] TyBool) -> List Nat
  listCols [] = []
  listCols (x :: xs) = colsOf x ++ listCols xs

  armCols : List (CaseArm [h] t) -> List Nat
  armCols [] = []
  armCols (MkCaseArm _ x :: xs) = colsOf x ++ armCols xs

-- The names of a heading's columns at positions.
namesAt : Heading -> List Nat -> List String
namesAt h ps = concatMap (\p => case indexList p (attributes h) of { Found a => [userNameText (attributeName a)]; Missing => [] }) ps

||| The columns a computed term reads, each once, in reading order: its generated column's inputs (a write of any of
||| them recomputes it).
export
computedInputs : {stored : Heading} -> RowTerm stored t -> List String
computedInputs ct = nub (namesAt stored (colsOf ct.term))

||| Whether a computed column is SHA-256 over its row's columns, framed injectively, each column's `=` its value's
||| identity: `sha256` of one text (its UTF-8 bytes) or bytes column, or `framedSha256` of distinct columns. A key over
||| such a digest identifies the columns' values, so a read stating their equality may seek by the digest.
public export
data DigestSources : Type where
  Sha256Of : (cols : NonEmpty String) -> DigestSources
  NotDigest : DigestSources

-- Whether `=` at a type is its value's identity, so equal values have one frame: text (bytewise under C.UTF-8, NFC),
-- bytes, and the exact scalars.
identityEq : ScalarTy -> Bool
identityEq TyText = True
identityEq TyBytea = True
identityEq TyBool = True
identityEq TyInt2 = True
identityEq TyInt4 = True
identityEq TyInt8 = True
identityEq TyNatural = True
identityEq TyDate = True
identityEq TyTimestamp = True
identityEq TyUuid = True
identityEq TySha256 = True
identityEq _ = False

-- Every argument a column, each of an identity type, with its position.
argColumns : Args [h] ts -> Lookup (List (Nat, ScalarTy))
argColumns ArgNil = Found []
argColumns (ArgCons (ECol _ c) xs) = mapLookup ((colPos c, colTy c) ::) (argColumns xs)
argColumns (ArgCons _ _) = Missing

||| A computed term's digest sources (NotDigest: it is no digest of distinct identity columns).
export
digestOf : {stored : Heading} -> RowTerm stored t -> DigestSources
digestOf ct = case ct.term of
    EApply (FnText Sha256Text) as => sources (argColumns as)
    EApply (FnText Sha256Bytes) as => sources (argColumns as)
    EApply (FnFramedSha256 _) as => sources (argColumns as)
    _ => NotDigest
  where
    sources : Lookup (List (Nat, ScalarTy)) -> DigestSources
    sources (Found cs@(_ :: _)) =
      let ps = map fst cs in
      if nub ps == ps && all (identityEq . snd) cs
        then case namesAt stored ps of
               (n :: ns) => Sha256Of (MkNonEmpty n ns)
               [] => NotDigest
        else NotDigest
    sources _ = NotDigest

||| A computed column's generated term as SQL, under bare columns of its own table: the `expr` of
||| `GENERATED ALWAYS AS (expr) STORED` (Ddl.Object's GeneratedStored), read off the column's role.
export
computedSql : {stored : Heading} -> CatalogRender -> RowTerm stored t -> Outcome (SqlExpr 0 NotNull)
computedSql cat ct = rowTermSql cat stored ct.term ct.local

||| A computed column's term as SQL over a statement's row (`column` spells each stored column, e.g. an input alias's):
||| what a write compares a caller's supplied value against, so a supplied digest is verified, never stored as given
||| (generated-input exclusion: the column itself is always PostgreSQL's to compute).
export
computedSqlOver : {0 ar : Nat} -> {stored : Heading} -> CatalogRender -> (column : SqlIdent -> SqlExpr ar NotNull) -> RowTerm stored t
               -> Outcome (SqlExpr ar NotNull)
computedSqlOver cat column ct = rowTermSqlOver cat stored column ct.term ct.local
