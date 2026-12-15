module Grizzle.Lower.Locks

-- The lock statement of a write or apply function (architecture v6 sections 2.3 and 2.14).
--
-- Analysis.Robust proved the catalogue robust against READ COMMITTED under its lock plan and gives, per program, the
-- lock takes of that plan: one per lock group, each in one mode, either a whole relation or a keyed group whose keys
-- are made of terms (a parameter, a relation input's field, a claim, a typed constant, or a column of a read split out
-- before the lock). This module writes, for each take,
-- the SELECT that answers its lock ids inside the function (`takeSql`); Robust's `orderLocks` builds every LockKey
-- from those SELECTs itself and mints the proof, indexed by the robust plan and the function's own path, so no lock
-- statement carries wrong ids or another program's proof.
--
-- A lock id is the first 8 bytes of the SHA-256 of the lock group's 32-byte tag followed by each key term's framed
-- binary value (a variable-width form length-framed by int4send, a fixed-width one as itself), cast to int8
-- (PostgreSQL 18+ casts bytea to int8, big-endian). Binary send forms make the id independent of every setting
-- (TimeZone, DateStyle, client_encoding) and injective per type: text as its UTF-8 bytes (equality under C.UTF-8 is
-- bytewise), numeric through trim_scale (1.0 and 1.00 are one key, one lock), timestamptz as its microseconds; a key
-- constant goes through its slot's form, so it locks the same key as the equal run-time value. A whole-relation
-- lock's id is its tag's first 8 bytes, a constant. Two keys whose ids collide share a lock: a false wait, never a
-- lost one. The statement takes each id once, in its strongest mode, in ascending id order alone, the one order every
-- call shares.
--
-- Upstream surface (the owning lanes' names): Analysis.Robust and Analysis.LockId (C-LOCKS): RobustPlan, ProgramIx cat dp, LockTake,
-- TakeTarget, TakeSql, orderLocks, InstallationLocks, lockPointOf. Analysis.Catalogue: LockGroupRef, GroupId,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- ConstraintRef, RelRef, KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst ScalarTy String | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement lockEv dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call, typedLit. Name: Alias, UserColumn, Fixed
=======
-- ConstraintRef, RelRef, GroupKey and its slot-typed KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst PgText | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement ev dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call. Name: Alias, UserColumn, Fixed
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- ConstraintRef, RelRef, GroupKey and its slot-typed KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst PgText | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement ev dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call. Name: Alias, UserColumn, Fixed
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- ConstraintRef, RelRef, GroupKey and its slot-typed KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst PgText | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement ev dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call. Name: Alias, UserColumn, Fixed
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- ConstraintRef, RelRef, GroupKey and its slot-typed KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst PgText | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement ev dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call. Name: Alias, UserColumn, Fixed
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- XactColumn, userName.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import public Grizzle.Plan.Dml
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import public Grizzle.Plan.Dml
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import public Grizzle.Plan.Dml
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import public Grizzle.Plan.Dml
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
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
import Grizzle.LockTable
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Send
import Grizzle.Schema.Names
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

%default total

------------------------------------------------------------------------------------------------------------------------
-- Where a function receives its inputs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| How a write or apply function receives one input of its program, as Lower.Write lays its signature out: a scalar
||| input is one parameter; a call's relation input is one parameter holding an array of its composite type; a load's
||| relation input is a staging table whose rows of this transaction are the input.
public export
data InputAt : Type where
  ScalarParam : (param : SqlIdent) -> (ty : ScalarTy) -> InputAt
  RowsParam : (param : SqlIdent) -> (fields : List FieldSpec) -> InputAt
  StagingTableRows : (table : QualIdent) -> (fields : List FieldSpec) -> InputAt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
||| How a write or apply function receives one input of its program, as Lower.Program lays its signature out: a scalar
||| input is one parameter; a call's relation input is one array parameter a field, in its heading's order (unnested
||| together); a load's relation input is a staging table whose rows of this transaction are the input.
public export
data InputAt : (0 r : Roster) -> Type where
  ScalarParam : (param : SqlIdent) -> (ty : ScalarTy r) -> InputAt r
  RowsArrays : (fields : List1 (Attribute r, SqlIdent)) -> InputAt r
  StagingTableRows : (table : QualIdent) -> (fields : List (Attribute r)) -> InputAt r
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How a write or apply function receives one input of its program, as Lower.Program lays its signature out: a scalar
||| input is one parameter; a call's relation input is one parameter, an array of its heading's row type (ROW-ABI, `rows`
||| its attributes in the row type's order); a load's relation input is a staging table whose rows of this transaction are
||| the input.
public export
data InputAt : (0 r : Roster) -> Type where
  ScalarParam : (param : SqlIdent) -> (ty : ScalarTy r) -> InputAt r
  RowsArray : (param : SqlIdent) -> (fields : List1 (Attribute r)) -> InputAt r
  StagingTableRows : (table : QualIdent) -> (fields : List (Attribute r)) -> InputAt r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The function's signature as the lock statement reads it: each program input by name, and each claim's type. Claims
||| are no parameters: the prologue set them, the function copied them into `grizzle_w.claims`, and a claim's value is
||| its accessor's.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Signature where
  constructor MkSignature
  inputs : List (String, InputAt)
  ||| Each claim by name: its STABLE fail-closed accessor over `grizzle_w.claims` (Name's `ClaimAccessor WriterClaims`,
  ||| spelled in the internals schema) and its type.
  claims : List (String, (QualIdent, ScalarTy))
  ||| A refinement type's base type, from the checked schema.
  refinedBase : QualName -> Lookup ScalarTy
  ||| A type's SQL spelling (Scalar.Sql's sqlTypeOf over the installation's names), for a key constant's typed literal,
  ||| which goes through the same send form as a run-time value of the slot, so both lock one key.
  sqlType : ScalarTy -> SqlType
  ||| The read statements before the lock point, by their position: the array variable each one's rows are captured
  ||| into and its row's fields. A key term computed by a read (`KeyFromRead n col`) reads statement n's rows here.
  reads : List (Nat, (SqlIdent, List FieldSpec))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Signature (0 r : Roster) where
  constructor MkSignature
  inputs : List (String, InputAt r)
  ||| Each claim by name: its STABLE fail-closed accessor over `grizzle_w.claims` (Name's `ClaimAccessor WriterClaims`,
  ||| spelled in the internals schema) and its type.
  claims : List (String, (QualIdent, ScalarTy r))
  ||| A refinement type's base type, its declaration's (Schema.Env's refinementSig): every slot has one.
  refinedBase : Slot r KRefinement -> ScalarTy r
  ||| A lock key slot's type, from its spelling (the analysis catalogue holds a key's slot types as spellings, as it
  ||| reads them back from JSON): the installation's type of that spelling, or none.
  slotType : TypeSpelling -> Lookup (ScalarTy r)
  ||| The installation's sums' cell layouts, which a sum-typed value's binary form reads (Scalar.Send).
  layout : SumLayout r
  ||| The installation's speller: a type's names, for its SQL spelling and an internal error's payload.
  speller : RosterSpell r
  ||| The installation's names: a type's SQL spelling (Scalar.Sql's sqlTypeOf) for a key constant's typed literal,
  ||| which goes through the same frame as a run-time value of the slot, so both lock one key, and the helpers a frame
  ||| calls (a text's utf8_bytes).
  names : SqlNames
  ||| The split reads filled before the lock point, by their place among the write's split reads: each column its
  ||| field and the local array it is filled into, in its heading's order. A key term computed by a read
  ||| (`KeyFromRead n col`) reads split read n's rows here, its locals unnested together.
  reads : List (Nat, List1 (Attribute r, SqlIdent))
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
-- Lock ids

be32 : Bits32 -> Bytes
be32 x = bytesFromList
  [ cast (x `div` 16777216), cast ((x `div` 65536) `mod` 256), cast ((x `div` 256) `mod` 256), cast (x `mod` 256) ]

framedBytes : Bytes -> Bytes
framedBytes b = concatBytes (be32 (cast (byteLen b))) b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- What a lock group is called in messages, and the frame its tag hashes: its kind, then its name's parts.
groupFrame : LockGroupRef -> (String, List String)
groupFrame (KeyedGroup (Declared (MkQualName (MkSchemaName s) n))) = ("group", [s, n])
groupFrame (KeyedGroup (ConstraintKey c)) = ("constraint", [c.constraintId])
groupFrame (WholeRelation (MkRelRef (MkQualName (MkSchemaName s) n))) = ("relation", [s, n])

groupLabel : LockGroupRef -> String
groupLabel ref = let (kind, parts) = groupFrame ref in kind ++ " " ++ concat (intersperse "." parts)

||| The 32-byte tag of a lock group: SHA-256 of a domain-separated frame of what it locks (a declared lock group's
||| qualified name, a constraint's key by the constraint's id, or a whole relation's name), the kind framed first, so
||| two lock groups never share a tag.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The frame a lock group's tag hashes: its kind, then its name's parts.
groupFrame : LockGroupRef -> (String, List String)
groupFrame (KeyedGroup (Declared (MkQualName (MkSchemaName s) n))) = ("group", [s, n])
groupFrame (KeyedGroup (ConstraintKey c)) = ("constraint", [constraintId c])
groupFrame (KeyedGroup (GrainOf (MkQualName (MkSchemaName s) n) _)) = ("grain", [s, n])
groupFrame (WholeRelation (MkRelRef (MkQualName (MkSchemaName s) n))) = ("relation", [s, n])

||| The 32-byte tag of a lock group: SHA-256 of a domain-separated frame of what it locks (a declared lock group's
||| qualified name, a constraint's key by the constraint's id, a bulk group's grain by the group's name, or a whole
||| relation's name), the kind framed first, so two lock groups never share a tag (a group's grain and its key lock two
||| ids, so a writer of single keys holds both).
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
groupTag : LockGroupRef -> Digest
groupTag ref =
  let (kind, parts) = groupFrame ref
  in sha256Domain (digestDomain "grizzle.lock.v1" Refl)
       (concatBytesList (map (framedBytes . bytesFromUtf8) (kind :: parts)))

-- A digest's first 8 bytes, as the signed big-endian integer PostgreSQL's bytea-to-int8 cast reads. It takes a
-- Digest, which always holds its 32 bytes, so no input shorter than 8 bytes reaches it.
firstInt8 : Digest -> Integer
firstInt8 d =
  let u = foldl (\acc, byte => acc * 256 + cast {to = Integer} byte) 0 (take 8 (bytesToList (digestBytes d)))
  in if u >= 9223372036854775808 then u - 18446744073709551616 else u

-- Each failure here is the pipeline's defect (Robust named an input, field or claim the signature does not hold, a
-- key mixed two relation inputs, or a key term's type has no binary key form): an ICE naming the lock group.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lockIce : LockGroupRef -> String -> Ice
lockIce ref why = MkIce ("Lower.Locks: lock " ++ groupLabel ref ++ ": " ++ why)

-- A key term's binary form: variable-width (text, numeric, bytes: length-framed at run time) or fixed-width (its
-- type's send form has one length for every value, so it needs no length frame: the group's key arity and types are
-- fixed, so the concatenation stays injective).
data KeyBytes = VarWidth (SqlExpr NotNull) | FixedWidth (SqlExpr NotNull)

-- The send form of a type that is not a refinement (a refinement's base never is one). Every form is independent of
-- the session's settings and injective on values (equal values, equal bytes): text as its UTF-8 bytes
-- (`convert_to(t, 'UTF8')`; `textsend` converts to the session's client_encoding), numeric through trim_scale. float4
-- and float8 have none (`float8send` tells -0 from +0, which `=` equates), nor do money, inet, cidr, ranges, vectors,
-- searches, sums, enumerations and sets.
sendBase : ScalarTy -> SqlExpr NotNull -> Lookup KeyBytes
sendBase ty e = case ty of
  TyBool => Found (FixedWidth (EFnCall (Catalog FnBoolSend) [e]))
  TyInt2 => Found (FixedWidth (EFnCall (Catalog FnInt2Send) [e]))
  TyInt4 => Found (FixedWidth (EFnCall (Catalog FnInt4Send) [e]))
  TyInt8 => Found (FixedWidth (EFnCall (Catalog FnInt8Send) [e]))
  TyNatural => Found (FixedWidth (EFnCall (Catalog FnInt8Send) [e]))
  TyNumeric _ => Found (VarWidth (EFnCall (Catalog FnNumericSend) [EFnCall (Catalog FnTrimScale) [e]]))
  TyText => Found (VarWidth (EFnCall (Catalog FnConvertTo) [e, ELit (LitText "UTF8" Refl)]))
  TyBytea => Found (VarWidth e)
  TySha256 => Found (FixedWidth e)
  TyUuid => Found (FixedWidth (EFnCall (Catalog FnUuidSend) [e]))
  TyDate => Found (FixedWidth (EFnCall (Catalog FnDateSend) [e]))
  TyTimestamp => Found (FixedWidth (EFnCall (Catalog FnTimestamptzSend) [e]))
  TyFloat4 => Missing
  TyFloat8 => Missing
  TyMoney => Missing
  TyInet => Missing
  TyCidr => Missing
  TyRange _ => Missing
  TyVector _ => Missing
  TySearch _ => Missing
  TyRefinement _ => Missing
  TySum _ => Missing
  TyEnum _ _ => Missing
  TySet _ => Missing

||| A value's binary key form: its type's send function. A refinement type keys by its base type (the signature's
||| `refinedBase`); a type with no settings-independent injective send form (money, inet, ranges, vectors, searches,
||| sums, enumerations, sets) has none, and a lock key over it is an ICE (Robust keys lock groups by keys, whose
||| types the checker admits).
sendBytes : (QualName -> Lookup ScalarTy) -> ScalarTy -> SqlExpr NotNull -> Lookup KeyBytes
sendBytes base (TyRefinement q) e = case base q of
  Found b => sendBase b e
  Missing => Missing
sendBytes _ ty e = sendBase ty e

-- `int4send(octet_length(b)) || b` for a variable-width form; a fixed-width form as itself.
framedExpr : KeyBytes -> SqlExpr NotNull
framedExpr (VarWidth b) = EBinOp OpConcat (EFnCall (Catalog FnInt4Send) [EFnCall (Catalog FnOctetLength) [b]]) b
framedExpr (FixedWidth b) = b

-- `substr(sha256(tag || parts), 1, 8)::int8`, over a binding's terms, which are never empty.
lockIdExpr : Digest -> NonEmpty (SqlExpr NotNull) -> SqlExpr NotNull
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lockIce : LockGroupRef -> (Subject -> Fault) -> Ice
lockIce ref fault = MkIce InLowerLocks (fault (groupSubject ref))
  where
    groupSubject : LockGroupRef -> Subject
    groupSubject (KeyedGroup (Declared q)) = SubjectDecl (MkDeclPath DeclLockGroup q)
    groupSubject (KeyedGroup (ConstraintKey _)) = WholeInstallation
    groupSubject (KeyedGroup (GrainOf q _)) = SubjectDecl (MkDeclPath DeclLockGroup q)
    groupSubject (WholeRelation (MkRelRef q)) = SubjectRelation q

||| A value's frame as a lock key holds it: Scalar.Sql's frameSql, the one frame every digest of a value reads (its
||| binary form, Scalar.Send, after its length as an 8-byte big-endian word), so a lock key and a framedSha256 of one
||| value frame it alike. A refinement type keys by its base type (the signature's `refinedBase`); a type with no binary
||| form has none, and a lock key over it is an ICE (Robust keys lock groups by keys, whose types the checker admits).
keyFrame : Signature r -> ScalarTy r -> SqlExpr 0 NotNull -> Lookup (SqlExpr 0 NotNull)
keyFrame sig (TyRefinement d) e = mapLookup (\s => frameSql sig.speller sig.names s e) (sendTyOf sig.layout (sig.refinedBase d))
keyFrame sig ty e = mapLookup (\s => frameSql sig.speller sig.names s e) (sendTyOf sig.layout ty)

-- `substr(sha256(tag || parts), 1, 8)::int8`, over a binding's terms, which are never empty.
lockIdExpr : Digest -> NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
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
lockIdExpr tag parts =
  ECast (EFnCall (Catalog FnSubstr)
           [ EFnCall (Catalog FnSha256) [foldl (EBinOp OpConcat) (ELit (LitBytes (digestBytes tag))) (neToList parts)]
           , ELit (LitInt 1), ELit (LitInt 8) ])
        (TyBuiltin TInt8)

------------------------------------------------------------------------------------------------------------------------
-- One key binding's SELECT

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- What a key reads its batch fields from: nothing (every term a scalar), or one relation input's rows.
data KeyFrom = NoRows | RowsOf String | ReadOf Nat

rowsAlias : SqlIdent
rowsAlias = spell (Alias 0)

termInput : KeyTerm -> KeyFrom
termInput (KeyBatchField input _) = RowsOf input
termInput (KeyFromRead n _) = ReadOf n
termInput (KeyParam _) = NoRows
termInput (KeyClaim _) = NoRows
termInput (KeyConst _ _) = NoRows

joinFrom : LockGroupRef -> KeyFrom -> KeyFrom -> Either Ice KeyFrom
joinFrom _ NoRows k = Right k
joinFrom _ k NoRows = Right k
joinFrom ref (RowsOf a) (RowsOf b) =
  if a == b then Right (RowsOf a) else Left (lockIce ref ("one key reads two relation inputs, " ++ a ++ " and " ++ b))
joinFrom ref (ReadOf a) (ReadOf b) =
  if a == b then Right (ReadOf a)
  else Left (lockIce ref ("one key reads two statements' rows, " ++ show a ++ " and " ++ show b))
joinFrom ref _ _ = Left (lockIce ref "one key reads both a relation input and a statement's rows")

colIdent : LockGroupRef -> String -> Either Ice SqlIdent
colIdent ref c = case userName c of
  IsUserName u => Right (spell (UserColumn u))
  NotUserName why _ => Left (lockIce ref ("column " ++ c ++ ": " ++ why))

-- A term's framed binary value.
termExpr : LockGroupRef -> Signature -> KeyTerm -> Either Ice (SqlExpr NotNull)
termExpr ref sig term = case term of
  KeyConst ty text => case typedLit (sig.sqlType ty) text of
    IsTextLit lit => send ty (ELit lit) ("constant " ++ text)
    TextHasNul => Left (lockIce ref "a key constant holds NUL")
  KeyParam name => case lookupAssoc name sig.inputs of
    Found (ScalarParam p ty) => send ty (EVar p) name
    Found _ => Left (lockIce ref ("input " ++ name ++ " is not a scalar"))
    Missing => Left (lockIce ref ("no input " ++ name))
  KeyClaim name => case lookupAssoc name sig.claims of
    Found (accessor, ty) => send ty (EFnCall (Installed accessor) []) ("claim " ++ name)
    Missing => Left (lockIce ref ("no claim " ++ name))
  KeyFromRead n col => case lookupAssoc n sig.reads of
    Found (_, fs) => fieldTerm ("statement " ++ show n) fs col
    Missing => Left (lockIce ref ("no read statement " ++ show n ++ " before the lock point"))
  KeyBatchField input field => case lookupAssoc input sig.inputs of
    Found (RowsParam _ fs) => fieldTerm input fs field
    Found (StagingTableRows _ fs) => fieldTerm input fs field
    Found (ScalarParam _ _) => Left (lockIce ref ("input " ++ input ++ " is not a relation"))
    Missing => Left (lockIce ref ("no input " ++ input))
  where
    send : ScalarTy -> SqlExpr NotNull -> String -> Either Ice (SqlExpr NotNull)
    send ty e what = case sendBytes sig.refinedBase ty e of
      Found b => Right (framedExpr b)
      Missing => Left (lockIce ref (what ++ " has a type with no binary key form"))
    fieldTerm : String -> List FieldSpec -> String -> Either Ice (SqlExpr NotNull)
    fieldTerm input fs field = case lookupAttribute field fs of
      Found spec => do
        c <- colIdent ref spec.fieldName
        send spec.fieldTy (ECol rowsAlias c) (input ++ "." ++ field)
      Missing => Left (lockIce ref ("input " ++ input ++ " has no field " ++ field))

-- `unnest(p) AS g_0`, or the staging table's rows of this transaction.
keyFromItems : LockGroupRef -> Signature -> KeyFrom -> Either Ice (List FromItem, WhereClause)
keyFromItems _ _ NoRows = Right ([], NoWhere)
keyFromItems ref sig (RowsOf input) = case lookupAssoc input sig.inputs of
  Found (RowsParam p _) => Right ([FromFn False SrfUnnest [EVar p] rowsAlias []], NoWhere)
  Found (StagingTableRows t _) =>
    Right ( [FromTable t rowsAlias]
          , WhereExpr (EBinOp OpEq (ECol rowsAlias (spell (Fixed XactColumn)))
                                   (EFnCall (Catalog FnPgCurrentXactId) [])) )
  _ => Left (lockIce ref ("no relation input " ++ input))
keyFromItems ref sig (ReadOf n) = case lookupAssoc n sig.reads of
  Found (var, _) => Right ([FromFn False SrfUnnest [EVar var] rowsAlias []], NoWhere)
  Missing => Left (lockIce ref ("no read statement " ++ show n ++ " before the lock point"))

-- One binding: `SELECT <id> [FROM <rows>]`.
bindingCore : LockGroupRef -> Digest -> Signature -> NonEmpty KeyTerm -> Either Ice SelectCore
bindingCore ref tag sig terms = do
  let ts = neToList terms
  from <- foldlM (\acc, t => joinFrom ref acc (termInput t)) NoRows ts
  p <- termExpr ref sig terms.neHead
  ps <- traverse (termExpr ref sig) terms.neTail
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
rowsAlias : SqlIdent
rowsAlias = spell (Alias 0)

||| The rows a key binding reads its terms from (Analysis.LockId.keySourceOf, the one its footprint counts), or the
||| internal error of a key over two sources.
export
keyFromOf : LockGroupRef -> GroupKey -> Either Ice KeyFrom
keyFromOf ref k = case keySourceOf k of
  KeyAlong f => Right f
  KeyMixes _ _ => Left (lockIce ref (Rejected KeyFromMixedSources))

colIdent : LockGroupRef -> AttrName -> Either Ice SqlIdent
colIdent _ c = Right (spell (attrColumn c))

||| A key slot's type, from its spelling: one the installation has none of is the pipeline's defect.
slotTypeOf : LockGroupRef -> Signature r -> TypeSpelling -> Either Ice (ScalarTy r)
slotTypeOf ref sig t = case sig.slotType t of
  Found ty => Right ty
  Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm t)))

||| A key term's value, of its key slot's type: a parameter, a field or a claim of another type is refused here.
export
keyValueExpr : {p : Nat} -> LockGroupRef -> Signature r -> (t : TypeSpelling) -> KeyTerm t -> Either Ice (SqlExpr p NotNull)
keyValueExpr ref sig t term = case term of
  KeyConst lit => map (\ty => ELit (LitTyped (sqlTypeOf sig.speller sig.names ty) lit)) (slotTypeOf ref sig t)
  KeyParam name => case lookupAssoc name sig.inputs of
    Found (ScalarParam p pty) => slot pty (EVar p)
    Found _ => Left (lockIce ref (Missed . LookupMember MParameter))
    Missing => Left (lockIce ref (Missed . LookupMember MParameter))
  KeyClaim name => case lookupAssoc name sig.claims of
    Found (accessor, cty) => slot cty (EFnCall (Installed (Named accessor)) [])
    Missing => Left (lockIce ref (Missed . LookupMember MBinding))
  KeyFromRead n col => case lookupAssoc n sig.reads of
    Found fs => fieldTerm (map fst (forget fs)) col
    Missing => Left (lockIce ref (Missed . LookupMember MRead))
  KeyBatchField input field => case lookupAssoc input sig.inputs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    Found (RowsArrays fs) => fieldTerm (map fst (forget fs)) field
=======
    Found (RowsArray _ fs) => fieldTerm (forget fs) field
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Found (RowsArray _ fs) => fieldTerm (forget fs) field
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found (StagingTableRows _ fs) => fieldTerm fs field
    Found (ScalarParam _ _) => Left (lockIce ref (Missed . LookupMember MParameter))
    Missing => Left (lockIce ref (Missed . LookupMember MParameter))
  where
    slot : ScalarTy r -> SqlExpr p NotNull -> Either Ice (SqlExpr p NotNull)
    slot found e = let f = spellIn sig.speller found in
      if f == t then Right e else Left (lockIce ref (\_ => Mistyping (TermType t f)))
    fieldTerm : List (Attribute r) -> String -> Either Ice (SqlExpr p NotNull)
    fieldTerm fs field = case findFirst (\a => attrNameText a.attributeName == field) fs of
      Found spec => do
        c <- colIdent ref spec.attributeName
        slot spec.attributeTy (ECol rowsAlias c)
      Missing => Left (lockIce ref (Missed . LookupMember MField))

-- A term's framed binary value, framed by its key slot's type: a parameter, a field or a claim of another type is
-- refused here, never framed by its own type into another lock id.
termExpr : LockGroupRef -> Signature r -> (t : TypeSpelling) -> KeyTerm t -> Either Ice (SqlExpr 0 NotNull)
termExpr ref sig t term = slotTypeOf ref sig t >>= \ty => keyValueExpr ref sig t term >>= \e => case keyFrame sig ty e of
  Found b => Right b
  Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- `unnest(p__1, …) AS g__0(f1, …)`, a relation input's arrays unnested together, or the staging table's rows of this
=======
-- `unnest(p__1) AS g__0(f1, …)`, a relation input's row array unnested into its columns, or the staging table's rows of this
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- `unnest(p__1) AS g__0(f1, …)`, a relation input's row array unnested into its columns, or the staging table's rows of this
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- transaction.
export
keyFromItems : {p : Nat} -> LockGroupRef -> Signature r -> KeyFrom -> Either Ice (List (FromItem p), (WhereClause p))
keyFromItems _ _ NoRows = Right ([], NoWhere)
keyFromItems ref sig (RowsOf input) = case lookupAssoc input sig.inputs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  Found (RowsArrays fs) => do
    cols <- traverse (\(f, _) => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (map (\(_, p) => EVar p) fs) rowsAlias (FnCols cols)], NoWhere)
=======
  Found (RowsArray p fs) => do
    cols <- traverse (\f => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (EVar p ::: []) rowsAlias (FnCols cols)], NoWhere)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Found (RowsArray p fs) => do
    cols <- traverse (\f => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (EVar p ::: []) rowsAlias (FnCols cols)], NoWhere)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Found (StagingTableRows t _) =>
    Right ( [FromTable (Named t) rowsAlias]
          , whereHolds (EBinOp OpEq (ECol rowsAlias (spell (Fixed XactColumn)))
                                   (EFnCall (Catalog FnPgCurrentXactId) [])) )
  _ => Left (lockIce ref (Missed . LookupMember MParameter))
keyFromItems ref sig (ReadOf n) = case lookupAssoc n sig.reads of
  Found fs => do
    cols <- traverse (\(f, _) => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (map (\(_, v) => EVar v) fs) rowsAlias (FnCols cols)], NoWhere)
  Missing => Left (lockIce ref (Missed . LookupMember MRead))

-- One binding: `SELECT <id> [FROM <rows>]`.
bindingCore : LockGroupRef -> Digest -> Signature r -> GroupKey -> Either Ice (SelectCore 0)
bindingCore ref tag sig key@(MkGroupKey (MkNonEmpty k0 ks) (t0 :& rest)) = do
  from <- keyFromOf ref key
  p <- termExpr ref sig k0 t0
  ps <- traverse (\(k ** t) => termExpr ref sig k t) (keyTermsOf rest)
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
  let parts = MkNonEmpty p ps
  (items, filter) <- keyFromItems ref sig from
  Right (MkSelectCore SelectAll (SelectExpr (lockIdExpr tag parts) DerivedLabel ::: []) items filter [] NoHaving)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selectOf : SelectBody -> SelectStmt
selectOf body = MkSelectStmt False [] body [] NoLimit NoOffset NoRowLock
=======
selectOf : SelectBody 0 -> SelectStmt 0
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
selectOf : SelectBody 0 -> SelectStmt 0
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
selectOf : SelectBody 0 -> SelectStmt 0
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
selectOf : SelectBody 0 -> SelectStmt 0
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The SELECT answering one take's lock ids: a whole-relation lock's constant id, or one row per key binding (UNION
||| ALL), a row per input row for a key over a relation input. A take that cannot be bound under the signature is
||| unresolved (Robust's `orderLocks` turns it into `LockUnresolved`, an ICE here).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
takeSql : Signature -> LockTake -> TakeSql
takeSql sig take = case go take.target of
    Left (MkIce why) => TakeUnresolved why
    Right sel => TakeSelect sel
  where
    go : TakeTarget -> Either Ice SelectStmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
takeSql : Signature r -> LockTake -> TakeSql
takeSql sig take = case go take.target of
    Left (MkIce _ fault) => TakeUnresolved fault
    Right sel => TakeSelect sel
  where
    go : TakeTarget -> Either Ice (SelectStmt 0)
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
    go (RelationTake r) =
      Right (selectOf (BodySingle (MkSelectCore SelectAll
        (SelectExpr (ECast (ELit (LitInt (firstInt8 (groupTag (WholeRelation r))))) (TyBuiltin TInt8)) DerivedLabel
          ::: [])
        [] NoWhere [] NoHaving)))
    go (GroupTake g bindings) = do
      let ref = KeyedGroup g
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      let arity = neLength bindings.neHead
      if all (\b => neLength b == arity) (neToList bindings) then Right () else
        Left (lockIce ref "key bindings of different arities")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- every key of one group at one list of slot types, so the unframed fixed-width parts stay injective
      let tys = bindings.neHead.keyTys
      if all (\b => b.keyTys == tys) (neToList bindings) then Right () else
        Left (lockIce ref (LengthsDiffer PairArguments))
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
      c <- bindingCore ref (groupTag ref) sig bindings.neHead
      cs <- traverse (bindingCore ref (groupTag ref) sig) bindings.neTail
      Right (selectOf (case cs of
        [] => BodySingle c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (d :: ds) => BodyUnionAll c (d ::: ds)))
=======
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The lock statement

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
||| The installation's evidence, the one every program leaving the compiler is typed by: its lock statements are the
||| robust plan's order for each program, run under no advice (each key SELECT reads only constants, parameters and the
||| function's own variables: no relation, so nothing for a plan to choose), and every other statement's advice is its
||| plan's (Plan.Dml.PlanAdvised, minted only by the planner's projections; bug class B10).
public export
installationEvidence : RobustPlan cat -> Evidence
installationEvidence rp = MkEvidence (\dp, ks, a => (InstallationLocks rp dp ks, a = noAdvice)) PlanAdvised

||| A bundle's evidence (Compile.Pipeline's coordinated migration): every write function of its installations ordered by
||| its own installation's robust plan (Analysis.LockId's BundleLocks), its lock statements under no advice, and its
||| statements' advice each one's plan's (Plan.Dml.PlanAdvised), as in each installation.
public export
bundleEvidence : Evidence
bundleEvidence = MkEvidence (\dp, ks, a => (BundleLocks dp ks, a = noAdvice)) PlanAdvised

||| An installation's evidence carried to its bundle's: each lock proof kept as its own plan's.
export
toBundle : (0 rp : RobustPlan cat) -> Carry (installationEvidence rp) Grizzle.Lower.Locks.bundleEvidence
toBundle rp = MkCarry (\(o, none) => (OwnPlan o, none)) (\u => u)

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
||| A program's lock statement. Robust's `orderLocks` builds every LockKey itself from this module's SELECT for exactly
||| that take (`takeSql`), so a key list with the wrong ids cannot be built, and mints the proof indexed by the robust
||| plan and this function's own path. The printed statement takes each lock id once, in its strongest mode, in
||| ascending id order alone: one global order for every call, so no advisory wait cycle exists whatever the ranks or
||| id collisions (a collision costs a false wait). Every write and apply function has one; its keys are empty when the
||| plan needs no lock for the program. An unresolved take is an ICE.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lockStatement : (rp : RobustPlan cat) -> {dp : DeclPath} -> (ix : ProgramIx cat dp) -> Signature
             -> Either Ice (PlPgSql.LockStatement (InstallationLocks rp) dp)
lockStatement rp ix sig =
  if all (\r => fst r < lockPointOf rp ix) sig.reads
    then case orderLocks rp ix (takeSql sig) of
      LocksOrdered keys ordered => Right (MkLockStatement keys ordered noAdvice)
      LockUnresolved at why => Left (MkIce ("Lower.Locks: lock take " ++ show at ++ ": " ++ why))
    else Left (MkIce "Lower.Locks: a key read is not before the lock point")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lockStatement : (rp : RobustPlan cat) -> {dp : DeclPath} -> (ix : ProgramIx cat dp) -> Signature r
             -> Either Ice (PlPgSql.LockStatement (installationEvidence rp) dp)
lockStatement rp ix sig =
  if all (\r => fst r < lockPointOf rp ix) sig.reads
    then case orderLocks rp ix (takeSql sig) of
      LocksOrdered keys ordered => Right (MkLockStatement keys ownEntries noAdvice (ordered, Refl))
      LockUnresolved at fault => Left (MkIce InLowerLocks fault)
    else Left (MkIce InLowerLocks (Rejected KeyReadAfterLock (SubjectDecl dp)))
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
