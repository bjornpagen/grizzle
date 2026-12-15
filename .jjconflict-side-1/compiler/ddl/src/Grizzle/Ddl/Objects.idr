module Grizzle.Ddl.Objects

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The schema's DDL objects: a schema per layer, a NOT NULL domain per refinement type (the type of write-function
-- parameters and composite fields), a heap table per base relation with its primary key, keys, the CHECKs of its
-- columns' types (named from the column and the check, so a column or a refinement changes online), a native foreign
-- key per inclusion dependency onto a key, and an index per planned index. What it does not build yet it refuses at
-- its node (NotImplemented), never a partial object: inclusions onto non-key targets, text patterns, fixed-precision
-- numerics, computed attributes, stored derived relations, sum, enumeration, range, vector, search types, functions.

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The schema's DDL objects: a schema per layer, a NOT NULL domain per enumeration (its live codes, from the
-- installation's codebook: Ddl.EnumCodes) and per refinement type (the type of write-function parameters and composite
-- fields), a heap table per base relation with its primary key, keys, the CHECKs of its columns' types (named from the
-- column and the check, so a column or a refinement changes online), a native foreign key per inclusion dependency onto
-- a key, and an index per planned index. A sha256 is a bytea of exactly 32 bytes, a natural an int8 of at least 0, a
-- text pattern some text fails its column's CHECK `VALUE ~ '<ARE>'`, and a column admitting only some of an
-- enumeration's handles is of its domain and carries a CHECK `only` admitting exactly those handles' codes. What it
-- does not build yet it refuses at its node (NotImplemented), never a partial object: inclusions onto non-key targets,
-- stored derived relations, sum, set, range, vector, search types, functions.

import Data.List
import Grizzle.Schema.Env
import Data.List1
import Data.Vect
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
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
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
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
import Grizzle.Check.Catalogue
import Grizzle.Schema.Names
import Grizzle.Regex.Are
import Grizzle.Nfc
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Scalar.Interval
import Grizzle.Scalar.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Sql
import Grizzle.Logical.SumCell
import Grizzle.Ddl.Print
import Grizzle.Ddl.Function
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
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Object
import Grizzle.Ddl.ConstraintName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Outcomes
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Computed
import Grizzle.Ddl.EnumCodes
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.Ddl.Outcomes
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Registry
import Grizzle.Logical.Write
import Grizzle.Check.Schema.Stamp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Watch
import Grizzle.Watch.Tables
import Grizzle.Watch.Hub
import Grizzle.Migrate.AdminFunctions
import Grizzle.PgAxiom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- Outcomes ------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
notYet : JsonPath -> String -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : String -> Outcome a
ice m = Internal (MkIce m)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlObjects f)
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

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- A declared name as a PostgreSQL identifier, or its refusal at the declaration.
userAt : JsonPath -> String -> Outcome UserName
userAt p s = case userName s of
  IsUserName u                => Done u
  NotUserName _ (TooLong _)   => refuseAt p (NameTooLong s)
  NotUserName _ ReservedPrefix => refuseAt p (ReservedName s EngineIdentifier)
  NotUserName _ _             => notYet p ("the name " ++ s)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A declared name as a PostgreSQL identifier, or its refusal at the declaration.
export
userAt : JsonPath -> String -> Outcome UserName
userAt p s = case userName s of
  IsUserName u                         => Done u
  NotUserName _ (NameTooManyBytes _)   => refuseAt p (NameTooLong s)
  NotUserName _ f                      => refuseAt p (NotAUserName s f)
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

-- A name refused at its own declaration if Name cannot spell it: reaching DDL unspellable is an internal error.
user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotUserName _ _ => ice ("a name refused at its declaration reached DDL: " ++ s)
=======
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

-- Types ---------------------------------------------------------------------------------------------------------------

-- A type on a table: its base type, the checks it states (tag, predicate) and where they come from.
record Resolved where
  constructor MkResolved
  base   : SqlType
  checks : List (String, CheckPred)
  origin : CheckOrigin

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
scalarType : JsonPath -> ScalarKind -> Outcome SqlType
scalarType _ ScalarBool      = Done (TyBuiltin TBool)
scalarType _ ScalarInt2      = Done (TyBuiltin TInt2)
scalarType _ ScalarInt4      = Done (TyBuiltin TInt4)
scalarType _ ScalarInt8      = Done (TyBuiltin TInt8)
scalarType _ ScalarFloat4    = Done (TyBuiltin TFloat4)
scalarType _ ScalarFloat8    = Done (TyBuiltin TFloat8)
scalarType _ ScalarDate      = Done (TyBuiltin TDate)
scalarType _ ScalarTimestamp = Done (TyBuiltin TTimestamptz)
scalarType _ ScalarUuid      = Done (TyBuiltin TUuid)
scalarType _ ScalarInet      = Done (TyBuiltin TInet)
scalarType _ ScalarCidr      = Done (TyBuiltin TCidr)
scalarType p k               = notYet p ("the scalar type " ++ scalarKindText k)

-- Text is NFC always; its byte bound, when it has one, is a CHECK too.
textChecks : ByteBoundDesc -> List (String, CheckPred)
textChecks BytesUnbounded  = [("nfc", NfcCheck)]
textChecks (BytesAtMost n) = [("bytes", ByteBoundCheck (integerToNat n.value)), ("nfc", NfcCheck)]

-- A bytea's byte bound, when it has one, is a CHECK.
byteaChecks : ByteBoundDesc -> List (String, CheckPred)
byteaChecks BytesUnbounded  = []
byteaChecks (BytesAtMost n) = [("bytes", ByteBoundCheck (integerToNat n.value))]

-- Every refinement type by name: its layer and its own path.
Refinements : Type
Refinements = TotalMap String (String, JsonPath, RefinementDesc)

-- A base type and the checks it states. A refinement over a refinement is not built yet, so no chain (and no cycle)
-- unfolds; a refinement's own unbuilt parts are refused once, at the refinement (domainOf).
resolveBase : JsonPath -> TypeDesc -> Outcome Resolved
resolveBase p (TypeScalar k)                 = mapOutcome (\t => MkResolved t [] FromAttributeType) (scalarType p k)
resolveBase _ (TypeNumeric PrecisionAny)     = Done (MkResolved (TyBuiltin TNumeric) [] FromAttributeType)
resolveBase _ (TypeNumeric PrecisionIntegral) = Done (MkResolved (TyBuiltin TNumeric) [("integral", IntegralCheck)] FromAttributeType)
resolveBase p (TypeNumeric (PrecisionFixed _ _)) = notYet p "a fixed-precision numeric"
resolveBase _ (TypeText [] b)                = Done (MkResolved (TyBuiltin TText) (textChecks b) FromAttributeType)
resolveBase p (TypeText (_ :: _) _)          = notYet p "a text pattern"
resolveBase p (TypeRefinement _)             = notYet p "a refinement type over a refinement type"
resolveBase p (TypeRange _)                  = notYet p "a range type"
resolveBase p (TypeVector _)                 = notYet p "a vector type"
resolveBase _ (TypeBytea b ContentOpaque)    = Done (MkResolved (TyBuiltin TBytea) (byteaChecks b) FromAttributeType)
resolveBase p (TypeBytea _ ContentUtf8)      = notYet p "a UTF-8 bytea's validity check"
resolveBase p (TypeSearch _)                 = notYet p "a text search type"
resolveBase p (TypeSum _)                    = notYet p "a sum-typed value"
resolveBase p (TypeEnum _ _)                 = notYet p "an enumeration-typed value"
resolveBase p (TypeSet _)                    = notYet p "a set-typed value"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A text's checks from its checked facts: its byte bound when it has one, NFC unless its patterns prove it, then each pattern some text
-- fails, the CHECK `VALUE ~ '<ARE>'` (the pattern's own ARE, printed once by the checker: CheckedPattern), tagged
-- by its declaration position, `pattern` for the first declared, `pattern2` for the second, ... (so a check keeps its name
-- whatever the patterns before it state). A pattern every text matches (its language holds every
-- text, Regex.Automata's includedIn from the empty pattern) states nothing and is no CHECK. The one source of a text's
-- checks: a column's, a refinement domain's and a typed parameter domain's all read it.
export
textChecks : CheckedText -> List (String, CheckPred)
textChecks t =
  (case t.bytes of
     AtMostBytes n => [("bytes", ByteBoundCheck n)]
     NoByteBound => [])
  -- NFC is checked unless the patterns prove every text NFC (Grizzle.Nfc): a provable check emits nothing.
  ++ (case t.nfc of
        NeedsNfcCheck => [("nfc", NfcCheck)]
        IsNfcClosed _ => [])
  ++ concatMap pattern (indexed t.patterns)
  where
    tag : Nat -> String
    tag Z = "pattern"
    tag (S k) = "pattern" ++ show (S (S k))
    pattern : (Nat, CheckedPattern) -> List (String, CheckPred)
    pattern (j, pat) = case includedIn Eps (patternRegex pat) of
      Included => []
      _ => [(tag j, PredCheck (EBinOp OpRegexMatch EDomainValue (ELit (LitAscii (patternAre pat)))))]

-- A natural is an int8 of at least 0: VALUE >= 0.
naturalFloor : CheckPred
naturalFloor = PredCheck (EBinOp OpGte EDomainValue (ELit (LitInt 0)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The shape of every range, its type's CHECK `bounded`: not empty and bounded on both sides, so lower and upper are
||| values (Scalar.Registry's range functions carry no precondition), and over dates and timestamps both endpoints
||| finite (a date or timestamp bound may be 'infinity', which no other grizzle value is, and date subtraction raises
||| 22008 on it).
export
rangeShape : RangeBase -> CheckPred
rangeShape b = PredCheck (foldl (EBinOp OpAnd) (EUnOp OpNot (fn FnIsEmpty [EDomainValue]))
  ([EUnOp OpNot (fn FnLowerInf [EDomainValue]), EUnOp OpNot (fn FnUpperInf [EDomainValue])] ++ finite b))
  where
    fn : CatalogFn -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    fn f = EFnCall (Catalog f)
    endpoints : List (SqlExpr 0 NotNull)
    endpoints = [fn FnIsFinite [fn FnLowerBound [EDomainValue]], fn FnIsFinite [fn FnUpperBound [EDomainValue]]]
    finite : RangeBase -> List (SqlExpr 0 NotNull)
    finite RangeDate = endpoints
    finite RangeTimestamp = endpoints
    finite _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A typed parameter's domain: an internals domain over text whose checks are its CheckedText's (textChecks, the one
||| source of a text's checks). Its name is the content of its root, its byte bound and its patterns' AREs, so two
||| parameters of one text type share one domain; each check is named by the content of its tag and that body.
export
parameterDomain : RootName -> CheckedText -> DomainObj
parameterDomain root t =
  let body = printJson (JArray (JString (userNameText root) :: bound t.bytes :: map asText t.patterns))
      name = spellIn (InternalsSchema root) (Content ParameterDomain (contentOf ParameterDomain (bytesFromUtf8 body))) in
  MkDomainObj name (TyBuiltin TText) (map (named body) (textChecks t))
  where
    bound : ByteBound -> Json
    bound NoByteBound = JString "unbounded"
    bound (AtMostBytes n) = JInt (cast n)
    asText : CheckedPattern -> Json
    asText p = JString (pack (map character (patternAre p)))
    named : String -> (String, CheckPred) -> NamedCheck
    named body (tag, pr) =
      MkNamedCheck (spell (Content ParameterCheck (contentOf ParameterCheck (bytesFromUtf8 (tag ++ "\n" ++ body))))) pr

-- One UTF-8 scalar value per arm, over the lowercase hex of the bytes as they are: no NUL, no overlong form, no
-- surrogate, nothing above U+10FFFF. The bytes are never normalized.
utf8Hex : Regex
utf8Hex =
  let digit = nibble "0123456789abcdef"
      trail = seqOf [nibble "89ab", digit]
      scalar = altOf
        [ seqOf [nibble "0", nibble "123456789abcdef"]
        , seqOf [nibble "1234567", digit]
        , seqOf [nibble "c", nibble "23456789abcdef", trail]
        , seqOf [nibble "d", digit, trail]
        , seqOf [nibble "e", nibble "0", nibble "ab", digit, trail]
        , seqOf [nibble "e", nibble "123456789abcef", trail, trail]
        , seqOf [nibble "e", nibble "d", nibble "89", digit, trail]
        , seqOf [nibble "f", nibble "0", nibble "9ab", digit, trail, trail]
        , seqOf [nibble "f", nibble "123", trail, trail, trail]
        , seqOf [nibble "f", nibble "4", nibble "8", digit, trail, trail] ] in
  seqOf [Bol, repeatOf scalar 0 NoLimit, Eol]
  where
    nibble : String -> Regex
    nibble ds = altOf (map (\c => Chars (csSingle (cast (ord c)))) (unpack ds))

-- The widest UTF-8 bytea whose validity CHECK PostgreSQL can run: the ARE engine holds the subject (2 * bytes hex
-- digits, and one) as four-byte pg_wchars in one allocation of at most MaxAllocSize (maxVarlenaBytes): 134,217,727.
utf8MaxBytes : Nat
utf8MaxBytes = integerToNat ((maxVarlenaBytes `div` 4 - 1) `div` 2)

-- The byte bound a UTF-8 bytea is admitted at, the one its CHECK and its wire (Lower.Program, through utf8ByteBound)
-- both read: a bound of 1..utf8MaxBytes. No bound, or one past it, is refused at its node.
utf8Bound : JsonPath -> ByteBound -> Outcome Nat
utf8Bound p NoByteBound = notYet p Utf8ByteaUnbounded
utf8Bound p (AtMostBytes n) =
  if n > utf8MaxBytes || n == 0
    then notYet p (Utf8ByteaBoundOutside utf8MaxBytes)
    else Done n

||| A UTF-8 bytea's admitted byte bound, from its description: the wire's (Lower.Program), the same as its CHECK's.
export
utf8ByteBound : JsonPath -> ByteBoundDesc -> Outcome Bits64
utf8ByteBound p BytesUnbounded = mapOutcome cast (utf8Bound p NoByteBound)
utf8ByteBound p (BytesAtMost n) = if n.value < 1 then mapOutcome cast (utf8Bound p (AtMostBytes 0)) else mapOutcome cast (utf8Bound p (AtMostBytes (integerToNat n.value)))
-- a bound beside fields sizes a text a key holds; a bytea stating one is refused where its type is checked (Catalogue)
utf8ByteBound p (BytesBeside _) = mapOutcome cast (utf8Bound p NoByteBound)

-- A UTF-8 bytea's checks: one CHECK, its byte bound guarding the match (separate CHECKs have no evaluation order, and
-- the bound is what keeps encode's text within the ARE engine's allocation).
utf8Checks : JsonPath -> ByteBound -> Outcome (List (String, CheckPred))
utf8Checks p b = mapOutcome (\n =>
    let fits = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [EDomainValue]) (ELit (LitInt (natToInteger n)))
        hex = EFnCall (Catalog FnEncode) [EDomainValue, ELit (LitText (pgText "hex"))]
        valid = EBinOp OpRegexMatch hex (ELit (LitAscii (printAre utf8Hex)))
    in [("utf8", PredCheck (ECase ((fits, valid) ::: []) (ELit (LitBool False))))]) (utf8Bound p b)

-- A bytea's checks from its checked facts: an opaque one its byte bound when it has one, a UTF-8 one its validity.
byteaChecks : JsonPath -> CheckedBytea -> Outcome (List (String, CheckPred))
byteaChecks _ (MkCheckedBytea NoByteBound ContentOpaque) = Done []
byteaChecks _ (MkCheckedBytea (AtMostBytes n) ContentOpaque) = Done [("bytes", ByteBoundCheck n)]
byteaChecks p (MkCheckedBytea b ContentUtf8) = utf8Checks (p ++ [AtKey "bytes"]) b

-- A scalar type as a table column's type and the checks it states. A refinement resolves by its declaration
-- (resolve); the types not built yet are refused at the node.
resolveBase : JsonPath -> (ScalarTy r) -> TypeFacts -> Outcome Resolved
resolveBase p ty facts = case ty of
  TyBool => plain TBool
  TyInt2 => plain TInt2
  TyInt4 => plain TInt4
  TyInt8 => plain TInt8
  TyFloat4 => plain TFloat4
  TyFloat8 => plain TFloat8
  TyDate => plain TDate
  TyTimestamp => plain TTimestamptz
  TyUuid => plain TUuid
  TyInet => plain TInet
  TyCidr => plain TCidr
  TyText => case facts of
    TextFacts t => Done (MkResolved (TyBuiltin TText) (textChecks t) FromAttributeType)
    _ => ice (Missed (LookupMember MAttribute (SubjectNode p)))
  TyBytea => case facts of
    ByteaFacts b => mapOutcome (\cs => MkResolved (TyBuiltin TBytea) cs FromAttributeType) (byteaChecks p b)
    _ => ice (Missed (LookupMember MAttribute (SubjectNode p)))
  TyNatural => Done (MkResolved (TyBuiltin TInt8) [("natural", naturalFloor)] FromAttributeType)
  TySha256 => Done (MkResolved (TyBuiltin TBytea) [("sha256", ByteLengthCheck 32)] FromAttributeType)
  TyNumeric NumericAny => plain TNumeric
  TyNumeric NumericIntegral => Done (MkResolved (TyBuiltin TNumeric) [("integral", IntegralCheck)] FromAttributeType)
  -- numeric(p, s): PostgreSQL rounds an input to s digits and refuses (22003) one of more than p - s integer digits;
  -- the codecs admit only values that fit unrounded (kit `numeric`), so no write rounds
  TyNumeric (NumericFixed pr sc _) => Done (MkResolved (Sql.Ast.TyNumeric pr sc) [] FromAttributeType)
  TyRefinement _ => notYet p NestedRefinement
  -- a range is its base's built-in range, Scalar.Sql's one rangeBuiltin (PostgreSQL's canonical ranges: int4range,
  -- int8range and daterange are discrete, so [1,5] and [1,6) are one value); a refinement's is checked in resolve
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  TyRange o => plain (rangeBuiltin (rangeBase o))
=======
  TyRange o => Done (MkResolved (TyBuiltin (rangeBuiltin (rangeBase o))) [("bounded", rangeShape (rangeBase o))] FromAttributeType)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  TyRange o => Done (MkResolved (TyBuiltin (rangeBuiltin (rangeBase o))) [("bounded", rangeShape (rangeBase o))] FromAttributeType)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  TyRange o => Done (MkResolved (TyBuiltin (rangeBuiltin (rangeBase o))) [("bounded", rangeShape (rangeBase o))] FromAttributeType)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TyVector d _ => Done (MkResolved (Sql.Ast.TyVector d) [] FromAttributeType)
  TySearch _ => notYet p TextSearchTyped
  TySum _ => notYet p SumTypedValue
  TyEnum _ => notYet p EnumerationTypedValue
  TySet _ => notYet p SetTypedValue
  t => notYet p (ScalarTypeStored (icedTy t))
  where
    plain : BuiltinType -> Outcome Resolved
    plain b = Done (MkResolved (TyBuiltin b) [] FromAttributeType)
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

refinementQual : String -> String -> Outcome QualIdent
refinementQual layer name = andThen (user layer) (\l => mapOutcome (\u => spellIn (UserSchema l) (UserRelation u)) (user name))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- An attribute's type. A refinement resolves through its declaration; if its declaration is refused (domainOf
-- refuses it at its own node) the attribute adds no refusal of its own, so each fault is reported once.
resolve : Refinements -> JsonPath -> TypeDesc -> Outcome Resolved
resolve rs p (TypeRefinement n) = case lookupMap n.text rs of
  Found (layer, rp, r) => case (r.check, resolveBase (rp ++ [AtKey "base"]) r.base) of
    (CheckNone, Done res) => mapOutcome (\q => { origin := FromRefinement q } res) (refinementQual layer n.text)
    (CheckNone, Internal e) => Internal e
    _ => Done (MkResolved (TyBuiltin TText) [] FromAttributeType)
  Missing => ice ("a checked refinement type not declared: " ++ n.text)
resolve _ p t = resolveBase p t

-- Domains -------------------------------------------------------------------------------------------------------------

domainOf : JsonPath -> String -> RefinementDesc -> Outcome DomainObj
domainOf p layer r =
  let checkRefusal = case r.check of
        CheckNone => Done ()
        CheckPredicate _ => notYet (p ++ [AtKey "check"]) "a refinement type's predicate" in
  mapOutcome snd (both checkRefusal
    (andThen (userAt (p ++ [AtKey "name"]) r.name.text) (\u => andThen (resolveBase (p ++ [AtKey "base"]) r.base) (\res =>
     andThen (refinementQual layer r.name.text) (\q =>
      mapOutcome (\cs => MkDomainObj q res.base cs)
        (traverseO (\(tag, pr) => mapOutcome (\t => MkNamedCheck (domainCheckIdent u t) pr) (user tag))
          res.checks))))))

-- Tables --------------------------------------------------------------------------------------------------------------

keyShape : List SqlIdent -> Outcome KeyShape
keyShape [] = ice "a key of no columns"
keyShape (c :: cs) with ((neLength (MkNonEmpty c cs) <= 32)) proof p
  _ | True  = Done (PlainKey (MkNonEmpty c cs) p)
  _ | False = ice "a key of more than 32 columns"

record Column where
  constructor MkColumn
  obj    : ColumnObj
  checks : List TableConstraint

columnOf : Refinements -> UserName -> JsonPath -> BaseAttributeDesc -> Outcome Column
columnOf rs t p a =
  andThen (userAt (p ++ [AtKey "name"]) a.name.text) (\c => andThen (resolve rs (p ++ [AtKey "type"]) a.type) (\res =>
    let col = spell (UserColumn c)
        nn  = notNullIdent t c
        checks = \tagged => traverseO (\(tag, pr) => mapOutcome (\g => ColumnCheck (columnCheckIdent t c g) col res.origin pr) (user tag)) tagged in
    case a.writing of
      WritingCaller          => mapOutcome (MkColumn (StoredColumn col res.base nn Supplied)) (checks res.checks)
      WritingTransactionTime => mapOutcome (MkColumn (StoredColumn col res.base nn Supplied)) (checks res.checks)
      WritingComputed _      => notYet (p ++ [AtKey "writing"]) "a computed attribute"
      WritingPosition _      => notYet (p ++ [AtKey "writing"]) "a position attribute"))

onDelete : InclusionAction -> OnDelete
onDelete CascadeChildren  = Cascade
onDelete RestrictChildren = NoAction

pairsShape : List (SqlIdent, SqlIdent) -> OnDelete -> Outcome RefShape
pairsShape [] _ = ice "a foreign key of no columns"
pairsShape (x :: xs) act with ((neLength (MkNonEmpty x xs) <= 32)) proof p
  _ | True  = Done (PlainRef (MkNonEmpty x xs) p act)
  _ | False = ice "a foreign key of more than 32 columns"

-- Whether every column of one list is in another.
subsetOf : List String -> List String -> Bool
subsetOf xs ys = all (\x => elem x ys) xs

-- The relation's declared keys beyond its primary key, and its foreign keys to its parents. A key whose columns hold
-- the primary key's (or an earlier key's) is implied and emits nothing; a foreign key is named from its inclusion
-- dependency, so two dependencies over one column list are two constraints.
constraintsOf : CheckedSchema -> TupleChecks -> QualName -> UserName -> QualIdent -> List String
             -> Outcome (List TableConstraint, List ForeignKeyObj)
constraintsOf cs tc q t tq pk = go [pk] (relationConstraints cs q)
  where
    foreignKey : List (List String) -> ResolvedInclusion -> List SchemaConstraint -> Outcome (List TableConstraint, List ForeignKeyObj)
    go : List (List String) -> List SchemaConstraint -> Outcome (List TableConstraint, List ForeignKeyObj)
    go _ [] = Done ([], [])
    go seen (KeyOf _ cols :: rest) =
      if any (\k => subsetOf k cols) seen then go seen rest
      else andThen (traverseO user cols) (\us => andThen (keyShape (map (spell . UserColumn) us)) (\shape =>
             mapOutcome (\(ks, fs) => (UniqueKey (uniqueIdent t us) shape :: ks, fs)) (go (cols :: seen) rest)))
    go seen (InclusionOut k _ _ :: rest) = case findFirst (\i => i.path == k) (resolvedInclusions cs) of
      Found i => case i.enforcement of
        Immediate => foreignKey seen i rest
        -- No native key can reference a non-key target (42830): a constraint check probes an index at commit (not built).
        AtCommit  => mapOutcome snd (both (andThen (constraintPath cs k) (\p => the (Outcome ()) (notYet p
                       ("an inclusion dependency onto a non-key target, checked at commit: " ++ k.declName.name)))) (go seen rest))
      Missing => ice ("an inclusion dependency the checker did not resolve: " ++ k.declName.name)
    go seen (InclusionIn _ _ _ _ :: rest)   = go seen rest
    go seen (DenseSequenceOf _ _ :: rest)    = ice "a dense sequence reached DDL (Check.Schema refuses it)"
    go seen (TupleOf k :: rest)              = case lookupMap (declKey k) tc of
      Found sql => andThen (user k.declName.name) (\kn =>
        mapOutcome (\(ks, fs) => (RowCheck (tupleCheckIdent t kn) sql :: ks, fs)) (go seen rest))
      Missing => ice ("tuple constraint " ++ declKey k ++ " has no built check")

    foreignKey seen i rest =
      andThen (traverseO (\(c, pc) => andThen (user c) (\cu => mapOutcome (\pu => (cu, pu)) (user pc))) (neToList i.columns)) (\ups =>
      andThen (user i.parent.schema.schemaText) (\ps => andThen (user i.parent.name) (\pn =>
      andThen (user i.path.declName.name) (\kn =>
      andThen (pairsShape (map (\(cu, pu) => (spell (UserColumn cu), spell (UserColumn pu))) ups) (onDelete i.action)) (\shape =>
        mapOutcome (\(ks, fs) =>
          (ks, MkForeignKeyObj (foreignKeyIdent t kn) tq
                  (spellIn (UserSchema ps) (UserRelation pn)) shape :: fs)) (go seen rest))))))

nonEmptyColumns : List ColumnObj -> Outcome (NonEmpty ColumnObj)
nonEmptyColumns []        = ice "a relation of no attributes"
nonEmptyColumns (c :: cs) = Done (MkNonEmpty c cs)

-- A base relation's table and foreign keys.
baseTable : CheckedSchema -> TupleChecks -> Refinements -> String -> JsonPath -> RelationDesc -> NonEmpty BaseAttributeDesc
         -> Outcome (TableObj, List ForeignKeyObj)
baseTable cs tc rs layer p r attrs =
  andThen (user layer) (\l => andThen (userAt (p ++ [AtKey "name"]) r.name.text) (\t =>
    let tq = spellIn (UserSchema l) (UserRelation t)
        pk = map (.text) (neToList r.key) in
    andThen (gather (map (\(i, a) => mapOutcome (\x => [x]) (columnOf rs t (p ++ [AtKey "definition", AtKey "attributes", AtIndex i]) a)) (indexed (neToList attrs)))) (\cols =>
    andThen (nonEmptyColumns (map (.obj) cols)) (\objs =>
    andThen (traverseO (\n => mapOutcome (spell . UserColumn) (user n)) pk) (\pkCols => andThen (keyShape pkCols) (\pkShape =>
    mapOutcome (\(keys, fks) =>
        (MkTableObj tq Logged objs (primaryKeyIdent t, pkShape) (keys ++ concatMap (.checks) cols), fks))
      (constraintsOf cs tc (MkQualName (MkSchemaName layer) r.name.text) t tq pk)))))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- What a refinement's predicate states: nothing for one of every value, else its CHECK over VALUE, tagged `predicate`.
predicateChecks : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> (d : Decl (envOf s) KRefinement) -> Outcome (List (String, CheckPred))
predicateChecks s render d = case refinementCheck s d of
  ValuesUnchecked => Done []
  ValuesChecked tc _ => mapOutcome (\e => [("predicate", PredCheck e)])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                            (tupleCheckSqlOver render (valueHeading (refinementBaseTy s d)) (const EDomainValue) tc)
=======
                            (tupleCheckSqlOver (definitional render) (valueHeading (refinementBaseTy s d)) (\_ => Done EDomainValue) tc)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                            (tupleCheckSqlOver render (valueHeading (refinementBaseTy s d)) (\_ => Done EDomainValue) tc)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A refinement's checks: its base's, then its predicate's.
refinementResolved : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Decl (envOf s) KRefinement -> Outcome Resolved
refinementResolved s render d = andThen (resolveBase (declAt (envOf s) d ++ [AtKey "base"]) (refinementBaseTy s d) (refinementFacts s d)) (\res =>
  mapOutcome (\cs => { checks := res.checks ++ cs } res) (predicateChecks s render d))

-- A column's type. A refinement resolves through its declaration, its checks named for the refinement; if the
-- refinement is not built (domainOf refuses it at its own node) the column adds no refusal of its own, so each fault
-- is reported once.
resolve : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> JsonPath -> (ScalarTy (rosterOf (envOf s))) -> TypeFacts -> Outcome Resolved
resolve s _ render p (TyRefinement sl) _ = case refinementResolved s render d of
    Done res => mapOutcome (\qi => { origin := FromRefinement qi } res) (refinementQual (schemaText q.schema) q.name)
    Internal e => Internal e
    _ => Done (MkResolved (TyBuiltin TText) [] FromAttributeType)
  where
    d : Decl (envOf s) KRefinement
    d = MkDecl sl
    q : QualName
    q = declName (envOf s) d
resolve s _ render p (TyRange (RangeRefined sl rb _)) _ =
  andThen (rangeChecks q b (refinementCheck s d)) (\cs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  mapOutcome (\qi => MkResolved (TyBuiltin b) cs (FromRefinement qi)) (refinementQual (schemaText q.schema) q.name))
=======
  mapOutcome (\qi => MkResolved (TyBuiltin b) (("bounded", rangeShape rb) :: cs) (FromRefinement qi)) (refinementQual (schemaText q.schema) q.name))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  mapOutcome (\qi => MkResolved (TyBuiltin b) (("bounded", rangeShape rb) :: cs) (FromRefinement qi)) (refinementQual (schemaText q.schema) q.name))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  mapOutcome (\qi => MkResolved (TyBuiltin b) (("bounded", rangeShape rb) :: cs) (FromRefinement qi)) (refinementQual (schemaText q.schema) q.name))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    d : Decl (envOf s) KRefinement
    d = MkDecl sl
    q : QualName
    q = declName (envOf s) d
    b : BuiltinType
    b = rangeBuiltin rb
    -- An interval bound as the range of its base it states, in PostgreSQL's range input syntax.
    boundText : IntervalBound -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    boundText (AtLeast c) = "[" ++ c ++ ",)"
    boundText (Above c) = "(" ++ c ++ ",)"
    boundText (AtMost c) = "(," ++ c ++ "]"
    boundText (Below c) = "(," ++ c ++ ")"
    boundText (Exactly c) = "[" ++ c ++ "," ++ c ++ "]"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    boundText (AtLeast c) = "[" ++ boundLiteralText c ++ ",)"
    boundText (Above c) = "(" ++ boundLiteralText c ++ ",)"
    boundText (AtMost c) = "(," ++ boundLiteralText c ++ "]"
    boundText (Below c) = "(," ++ boundLiteralText c ++ ")"
    boundText (Exactly c) = "[" ++ boundLiteralText c ++ "," ++ boundLiteralText c ++ "]"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    within : QualName -> BuiltinType -> IntervalBound -> Outcome (SqlExpr 0 NotNull)
    within q b x = case typedLit (TyBuiltin b) (boundText x) of
      IsTextLit l => Done (EBinOp OpContainedBy EDomainValue (ELit l))
      TextHasNul => ice (Unadmitted (AdmittedNul (SubjectDecl (MkDeclPath DeclRefinement q))))

    -- A range of the refinement holds only its values: it lies within each bound its interval states (an empty range
    -- lies within every one). A predicate that is no interval the catalogue refused at the range.
    rangeChecks : QualName -> BuiltinType -> RefinementCheck {r = rosterOf (envOf s)} base -> Outcome (List (String, CheckPred))
    rangeChecks _ _ ValuesUnchecked = Done []
    rangeChecks q b (ValuesChecked _ (IsInterval (MkNonEmpty x xs))) =
      andThen (within q b x) (\w => mapOutcome (\ws => [("predicate", PredCheck (foldl (EBinOp OpAnd) w ws))]) (traverseO (within q b) xs))
    rangeChecks q _ (ValuesChecked _ NotInterval) = ice (Unproduced ShapeRowPredicate (SubjectDecl (MkDeclPath DeclRefinement q)))
resolve s cb _ p (TyEnum sl) facts =
  andThen (refinementQual (schemaText q.schema) q.name) (\qi => case facts of
    SomeHandles hs => mapOutcome (\codes => MkResolved (TyNamed qi) [("only", onlyCodes codes)] FromAttributeType)
                        (traverseO (codeIn q) (neToList hs))
    _ => Done (MkResolved (TyNamed qi) [] FromAttributeType))
  where
    q : QualName
    q = declName (envOf s) (the (Decl (envOf s) KEnum) (MkDecl sl))
    -- A handle's code in its enumeration's codes; the checker admits only declared handles, and the codebook holds
    -- every declared one live, so a miss is an internal error.
    codeIn : QualName -> String -> Outcome Nat
    codeIn q h = case enumCodeOf cb q h of
      Found c => Done c
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
    -- The column admits exactly the codes of its handles, beside its domain's live codes.
    onlyCodes : List Nat -> CheckPred
    onlyCodes cs = PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) (map (\c => ELit (LitInt (natToInteger c))) cs)))
resolve _ _ render _ t@(TySum _) _ = Done (MkResolved (sqlTypeOf render.catSpell render.sqlNames t) [] FromAttributeType)
resolve _ _ _ p t facts = resolveBase p t facts

-- Domains -------------------------------------------------------------------------------------------------------------

domainOf : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Decl (envOf s) KRefinement -> Outcome DomainObj
domainOf s render d =
  let p = declAt (envOf s) d
      q = declName (envOf s) d
  in
    (andThen (userAt (p ++ [AtKey "name"]) q.name) (\u => andThen (refinementResolved s render d) (\res =>
     andThen (refinementQual (schemaText q.schema) q.name) (\qi =>
      mapOutcome (\cs => MkDomainObj qi res.base cs)
        (traverseO (\(tag, pr) => mapOutcome (\t => MkNamedCheck (domainCheckIdent u t) pr) (user tag))
          res.checks)))))

-- Sums ----------------------------------------------------------------------------------------------------------------

-- A sum's objects (Logical.SumCell's cell): one composite per arm with fields, its attributes the fields' base types
-- in declared order; the cell's composite, its tag of its tags enumeration's domain (the arm's code) and one array
-- per arm with fields of that arm's composite;
-- and the sum's domain over the cell, NOT NULL, whose one CHECK `arms` holds every value to exactly one arm:
--
--   num_nulls((VALUE).c_1, …, (VALUE).c_j) = 0
--   AND CASE (VALUE).c_0
--         WHEN <arm with fields' code> THEN cardinality(<its array>) = 1
--                                       AND num_nulls(<each field of ((VALUE).<its array>)[1]>) = 0
--                                       AND <each field's own checks, over that field>
--                                       AND <every other array> = '{}'
--         WHEN <fieldless arm's code> THEN <every array> = '{}'
--         ELSE false END
--
-- PostgreSQL passes a CHECK whose predicate is NULL, so no conjunct may be NULL where the value is not one arm:
-- `num_nulls` is never NULL, and the arrays it proves present make every `cardinality` and `= '{}'` non-NULL; an absent arm is equal to the
-- canonical empty array, so no empty array of another shape (a binary input's one dimension of length 0) stands in a
-- key or a join unequal to it; a NULL tag takes the
-- ELSE; an array of more than one element, of another lower bound or of two dimensions reads its `[1]` NULL or fails
-- its cardinality, so the fields' `num_nulls` or the cardinality refuses it; a NULL element or field fails the fields'
-- `num_nulls`. A value is thus its tag's arm whole, every other arm empty (verified on PostgreSQL 19.0, 2026-12-14).
-- A field's own checks (a natural's floor, a refinement's predicate, a text's bound and patterns) are its type's,
-- over the field, as a stored column of its type states them.
sumObjects : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> SumCell (rosterOf (envOf s)) -> Outcome (List CompositeObj, CompositeObj, DomainObj)
sumObjects s cb render c =
  andThen (gatherAll armComposite (slots c)) (\arms =>
  andThen (armWhen (neHead c.arms)) (\w0 =>
  andThen (gatherAll armWhen (neTail c.arms)) (\ws =>
  andThen (user c.sum.name) (\sumName => andThen (user "arms") (\armsName =>
    let cell = MkCompositeObj c.composite (MkNonEmpty (MkCompositeField tagColumn (TyNamed c.tagDomain))
                 (map (\sl => MkCompositeField sl.slot (TyArray (TyNamed sl.composite))) (slots c)))
        tagged = ECaseSimple (EFieldAccess EDomainValue tagColumn) (w0 ::: ws) (ELit (LitBool False))
        pred = case map slotOf (slots c) of
                 [] => tagged
                 (x :: xs) => EBinOp OpAnd (EBinOp OpEq (EFnCall (Catalog FnNumNulls) (x :: xs)) (ELit (LitInt 0))) tagged in
    Done (arms, cell, MkDomainObj c.domain (TyNamed c.composite) [MkNamedCheck (domainCheckIdent sumName armsName) (PredCheck pred)]))))))
  where
    at : JsonPath
    at = [AtKey "sums"]

    numbered : List a -> List (Nat, a)
    numbered = go 0
      where
        go : Nat -> List a -> List (Nat, a)
        go _ [] = []
        go i (x :: xs) = (i, x) :: go (S i) xs

    slotOf : ArmSlot (rosterOf (envOf s)) -> SqlExpr 0 NotNull
    slotOf sl = EFieldAccess EDomainValue sl.slot

    empty : ArmSlot (rosterOf (envOf s)) -> SqlExpr 0 NotNull
    empty sl = EBinOp OpEq (slotOf sl) (EArray (TyNamed sl.composite) [])

    fieldAt : ArmSlot (rosterOf (envOf s)) -> Nat -> SqlExpr 0 NotNull
    fieldAt sl i = EFieldAccess (ESumArm EDomainValue sl.slot) (cellColumn i)

    -- A field's base type and its checks, as a stored column of its type has them.
    fieldResolved : Typed (rosterOf (envOf s)) -> Outcome Resolved
    fieldResolved t = resolve s cb render at t.ty t.facts

    armComposite : ArmSlot (rosterOf (envOf s)) -> Outcome CompositeObj
    armComposite sl =
      andThen (gatherAll (\(i, (_, t)) => mapOutcome (\r => MkCompositeField (cellColumn i) r.base) (fieldResolved t))
                 (numbered (neToList sl.fields))) (\fs => case fs of
        [] => ice (WasEmpty (EmptyOf MArm) (SubjectDecl (MkDeclPath DeclSum c.sum)))
        (f :: rest) => Done (MkCompositeObj sl.composite (MkNonEmpty f rest)))

    conj : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    conj x xs = foldl (EBinOp OpAnd) x xs

    -- An arm's own check (Check.Catalogue's ArmCheck), its fields read through the arm's slot: each attribute of
    -- the check's heading is a field of the arm, by its name.
    armCheckSql : ArmSlot (rosterOf (envOf s)) -> Name -> Outcome (List (SqlExpr 0 NotNull))
    armCheckSql own tag = case findFirst (\(n, _) => n.text == tag.text) (neToList (sumArmChecks s (MkDecl c.sumSlot))) of
      Found (_, ArmUnchecked) => Done []
      Found (_, ArmChecked h tc) =>
        let byName : List (SqlIdent, SqlExpr 0 NotNull)
            byName = concatMap (\(i, (n, _)) => case userName n.text of
                       IsUserName u => [(render.catAttribute (Authored u), fieldAt own i)]
                       NotUserName _ _ => []) (numbered (neToList own.fields)) in
        if length byName == length (neToList own.fields)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          then mapOutcome (\e => [e]) (tupleCheckSqlOver render h (\ident => case findFirst (\(i, _) => i == ident) byName of
                 Found (_, e) => e
                 Missing => fieldAt own 0) tc)
=======
          then mapOutcome (\e => [e]) (tupleCheckSqlOver (definitional render) h (\ident => case findFirst (\(i, _) => i == ident) byName of
                 Found (_, e) => Done e
                 Missing => ice (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclSum c.sum))))) tc)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          then mapOutcome (\e => [e]) (tupleCheckSqlOver render h (\ident => case findFirst (\(i, _) => i == ident) byName of
                 Found (_, e) => Done e
                 Missing => ice (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclSum c.sum))))) tc)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          else ice (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclSum c.sum))))
      Missing => ice (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum c.sum))))

    armWhen : ArmCell (rosterOf (envOf s)) -> Outcome (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
    armWhen (Fieldless t) = Done (tagSql c t, conj (ELit (LitBool True)) (map empty (slots c)))
    armWhen (Slotted t own) =
      let tag = tagSql c t in
      andThen (armCheckSql own t.handle) (\armChecks =>
      andThen (gatherAll (\(i, (_, t)) => mapOutcome (\r => map (checkExpr (fieldAt own i) . snd) r.checks) (fieldResolved t))
                 (numbered (neToList own.fields))) (\checks =>
        let fields = map (\(i, _) => fieldAt own i) (numbered (neToList own.fields))
            one = EBinOp OpEq (EFnCall (Catalog FnCardinality) [slotOf own]) (ELit (LitInt 1))
            noNulls = EBinOp OpEq (EFnCall (Catalog FnNumNulls) fields) (ELit (LitInt 0))
            others = map empty (filter (\sl => sl.slot /= own.slot) (slots c)) in
        Done (tag, conj one (noNulls :: concat checks ++ armChecks ++ others))))

-- Tables --------------------------------------------------------------------------------------------------------------

temporalShape : List SqlIdent -> SqlIdent -> Outcome KeyShape
temporalShape cs p with ((S (length cs) <= 32)) proof prf
  _ | True  = Done (TemporalKey cs p prf)
  _ | False = ice (Unadmitted (AdmittedWidth MOverlapKey WholeInstallation))

keyShape : NonEmpty SqlIdent -> Outcome KeyShape
keyShape cols with ((neLength cols <= 32)) proof p
  _ | True  = Done (PlainKey cols p)
  _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))

record TableColumn where
  constructor MkTableColumn
  colObj    : ColumnObj
  colChecks : List TableConstraint

-- How a column is filled: by its writer, or generated from its computed term (the check's, Ddl.Computed spells it).
-- Which table a relation's is: a base relation's, or a stored derived relation's, filled by its planned definition.
data TableOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  BaseTable : TableOf s r
  StoredTable : (reads : List QualIdent) -> SelectStmt 0 -> TableOf s r

filling : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> {0 t : ScalarTy (rosterOf (envOf s))} -> CatalogRender (rosterOf (envOf s)) -> JsonPath -> TableOf s r -> ColumnRole s r t -> Outcome ColumnFill
-- a stored derived relation's column is its fill's and its maintenance's to write
filling _ _ _ _ (StoredTable _ _) Maintained = Done Supplied
filling s r _ _ BaseTable Maintained = ice (Unproduced ShapeMaintainedBase (SubjectDecl (declPath (envOf s) r)))
filling _ _ _ _ _ ByCaller = Done Supplied
filling _ _ _ _ _ AtTransactionTime = Done Supplied
filling _ _ _ _ _ (AtTransactionMicros _) = Done Supplied
filling s r render _ _ (Computed rt) = mapOutcome GeneratedStored (computedColumnSql s r render rt)
filling _ _ _ p _ (Position _) = notYet p PositionAttributeStored
filling _ _ _ _ _ Accumulated = Done Supplied
filling _ _ _ _ _ (ClockStamp _) = Done Supplied
filling s r _ _ _ ReadFromPublisher = ice (Unproduced ShapeImportedColumn (SubjectDecl (declPath (envOf s) r)))

columnOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> TableOf s r -> UserName -> (c : Column s r) -> Outcome TableColumn
columnOf s r cb render kind t c =
  let p = declAt (envOf s) r ++ [AtKey "definition", AtKey "attributes"] in
  andThen (Done (columnName s c)) (\cu => andThen (resolve s cb render p (columnType s c) (columnFacts s c)) (\res =>
    let col = spell (UserColumn cu)
        nn  = notNullIdent t cu in
    andThen (traverseO (\(tag, pr) => mapOutcome (\g => ColumnCheck (columnCheckIdent t cu g) col res.origin pr) (user tag)) res.checks) (\cks =>
    mapOutcome (\fill => MkTableColumn (StoredColumn col res.base nn fill) cks) (filling s r render p kind (columnRole s c)))))

pairsShape : NonEmpty (SqlIdent, SqlIdent) -> OnDelete -> Outcome RefShape
pairsShape ps act with ((neLength ps <= 32)) proof p
  _ | True  = Done (PlainRef ps p act)
  _ | False = ice (Unadmitted (AdmittedWidth MInclusion WholeInstallation))

columnIdents : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> NonEmpty (Column s r) -> NonEmpty SqlIdent
columnIdents s = neMap (spell . UserColumn . columnName s)

-- A UNIQUE constraint beside the primary key (the catalogue's relationUniques: a declared key needing its own index,
-- or a target a foreign key references).
uniqueConstraint : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UniqueEntry (Column s r) (Decl (envOf s) KConstraint)
                -> Outcome TableConstraint
uniqueConstraint s r u =
  andThen (keyShape (columnIdents s u.columns)) (\shape =>
  mapOutcome (\n => UniqueKey n shape) (uniqueOf s r u))

-- A native inclusion onto a key: one NOT DEFERRABLE FOREIGN KEY named from its inclusion dependency, so two
-- dependencies over one column list are two constraints. One checked at commit (onto a non-key target, which
-- PostgreSQL refuses as a foreign key, 42830) is no object: the writes that can break it probe it at commit
-- (Plan.Catalogue's commit-time probes). A set-wise inclusion is no object either.
-- What deleting a referenced row does, as the foreign key states it.
onDelete : InclusionAction -> OnDelete
onDelete RestrictChildren = NoAction
onDelete CascadeChildren = Cascade

foreignKeysOf : (s : CheckedSchema) -> UserName -> QualIdent -> CheckedInclusion s -> Outcome (List ForeignKeyObj)
foreignKeysOf _ _ _ (SetWise _) = Done []
foreignKeysOf s t tq (NativeInclusion i) = case nativeEnforcement i of
  AtCommit => Done []
  Immediate _ =>
    let parent = declName (envOf s) (nativeParent i)
        ps = neMap (\pr => (spell (UserColumn (columnName s pr.childColumn)), spell (UserColumn (columnName s pr.parentColumn))))
               (nativePairs i) in
    andThen (user (schemaText parent.schema)) (\psch => andThen (user parent.name) (\pn =>
    andThen (user (declName (envOf s) (nativePath i)).name) (\kn =>
    andThen (pairsShape ps (onDelete (nativeAction i))) (\shape =>
      Done [MkForeignKeyObj (foreignKeyIdent t kn) tq (spellIn (UserSchema psch) (UserRelation pn)) shape]))))

-- The relation's UNIQUE constraints beside its primary key, its tuple CHECKs (each the check's own typed predicate
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- over the relation's heading, spelled under the catalogue render), and its foreign keys to its parents.
=======
-- over the relation's heading, spelled under the catalogue render, named as its constraint: ConstraintName.constraintIdent,
-- a hierarchy's row law as its slots' key), and its foreign keys to its parents.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- over the relation's heading, spelled under the catalogue render, named as its constraint: ConstraintName.constraintIdent,
-- a hierarchy's row law as its slots' key), and its foreign keys to its parents.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- over the relation's heading, spelled under the catalogue render, named as its constraint: ConstraintName.constraintIdent,
-- a hierarchy's row law as its slots' key), and its foreign keys to its parents.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
constraintsOf : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> (r : Decl (envOf s) KRelation) -> UserName -> QualIdent
             -> Outcome (List TableConstraint, List ForeignKeyObj)
constraintsOf s render r t tq =
  andThen (traverseO (uniqueConstraint s r) (relationUniques s r)) (\us =>
  andThen (traverseO overlapConstraint (overlapKeys s r)) (\os =>
  andThen (traverseO tupleCheck (tupleConstraints s r)) (\cks =>
  mapOutcome (\fks => (us ++ os ++ cks, concat fks)) (traverseO (foreignKeysOf s t tq) (inclusionsOut s r)))))
  where
    -- A key whose last term is an overlap: UNIQUE (<equality columns>, <range> WITHOUT OVERLAPS), its GiST index
    -- named by its constraint.
    overlapConstraint : OverlapKeyEntry s r -> Outcome TableConstraint
    overlapConstraint k =
      andThen (temporalShape (neToList (columnIdents s k.equal)) (spell (UserColumn (columnName s k.period)))) (\shape =>
      mapOutcome (\n => UniqueKey n shape) (overlapKeyIdent s r k))

    tupleCheck : (Decl (envOf s) KConstraint, TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) r)) -> Outcome TableConstraint
    tupleCheck (k, c) =
      andThen (tupleCheckSql render (heading (envOf s) r) c) (\sql =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      mapOutcome (\kn => RowCheck (tupleCheckIdent t kn) sql) (user (declName (envOf s) k).name))
=======
      mapOutcome (\n => RowCheck n sql) (constraintIdent s k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      mapOutcome (\n => RowCheck n sql) (constraintIdent s k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      mapOutcome (\n => RowCheck n sql) (constraintIdent s k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Each element of a non-empty list, every refusal gathered.
gatherNe : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNe f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

-- A relation's table and foreign keys: a base relation's, its columns in the author's order (writtenColumns) and its
-- constraints; or a stored derived relation's, its columns its heading in heading order, its keys (the primary key its
-- declared key, a UNIQUE for each other) and its definition's fill, no foreign key and no tuple check (its rows are its
-- definition's, which hold every constraint of the relations it reads).

relationTable : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> (r : Decl (envOf s) KRelation) -> TableOf s r
             -> Outcome (TableObj, List ForeignKeyObj)
relationTable s cb render r kind =
  let q = declName (envOf s) r
      p = declAt (envOf s) r in
  andThen (user (schemaText q.schema)) (\l => andThen (userAt (p ++ [AtKey "name"]) q.name) (\t =>
    let tq = spellIn (UserSchema l) (UserRelation t) in
    andThen (gatherNe (columnOf s r cb render kind t) (columnsOf kind)) (\cols =>
    andThen (keyShape (columnIdents s (primaryKey s r))) (\pkShape =>
    mapOutcome (\(keys, fks) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        (MkTableObj tq Logged (neMap (.colObj) cols) (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) (neToList cols)) (fillOf kind), fks))
=======
        (MkTableObj tq Logged (neMap (.colObj) cols) (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) (neToList cols)) (fillOf kind) FullPages, fks))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        (MkTableObj tq Logged (neMap (.colObj) cols) (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) (neToList cols)) (fillOf kind) FullPages, fks))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        (MkTableObj tq Logged (neMap (.colObj) cols) (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) (neToList cols)) (fillOf kind) FullPages, fks))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (constraintsFor kind t tq)))))
  where
    columnsOf : TableOf s r -> NonEmpty (Column s r)
    columnsOf BaseTable = writtenColumns s r
    columnsOf (StoredTable _ _) = columns s r
    fillOf : TableOf s r -> TableFill
    fillOf BaseTable = Written
    fillOf (StoredTable reads sel) = FilledBy reads sel
    constraintsFor : TableOf s r -> UserName -> QualIdent -> Outcome (List TableConstraint, List ForeignKeyObj)
    constraintsFor BaseTable t tq = constraintsOf s render r t tq
    constraintsFor (StoredTable _ _) _ _ = mapOutcome (\us => (us, [])) (traverseO (uniqueConstraint s r) (relationUniques s r))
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

-- Indexes -------------------------------------------------------------------------------------------------------------

-- A planned index, its columns by heading position; a key's index is the key constraint's own.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
btree : SqlIdent -> QualIdent -> List IndexKey -> Outcome IndexObj
btree _ _ [] = ice "an index of no columns"
btree n tq (k :: ks) with ((neLength (MkNonEmpty k ks) + length (the (List SqlIdent) []) <= 32)) proof p
  _ | True  = Done (MkIndexObj n tq (BtreeIndex NonUniqueIndex (MkNonEmpty k ks) [] p) AllRows)
  _ | False = ice "an index of more than 32 columns"

-- An index's key columns, by name, from their heading positions.
indexColumns : CheckedSchema -> Index -> Outcome (List UserName)
indexColumns cs (MkIndex q positions _) =
  let names = columnNamesOf cs q in
  traverseO (\i => case indexList (cast i) names of { Found n => user n; Missing => ice "an index column past its heading" }) (neToList positions)

||| An index's name as CREATE INDEX spells it, the one plan advice names: a planned index's, or a key's index (the
||| primary key constraint's, which PostgreSQL names its index after).
export
indexName : CheckedSchema -> Index -> Outcome QualIdent
indexName cs ix@(MkIndex q _ kind) =
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    case kind of
      KeyIndex => Done (spellIn (UserSchema l) (Derived PrimaryKeyName (OnUser t [])))
      PlannedIndex _ => mapOutcome (\us => spellIn (UserSchema l) (Derived IndexName (OnUser t us))) (indexColumns cs ix)))

||| Every planned index's name, spelled once per installation, aligned with the plan's index list.
public export
data IndexNames : List Index -> Type where
  NoNames   : IndexNames []
  NameFirst : QualIdent -> IndexNames ixs -> IndexNames (ix :: ixs)

||| Spells every index of the plan, or refuses/fails once, before any lowering runs.
export
indexNames : CheckedSchema -> (ixs : List Index) -> Outcome (IndexNames ixs)
indexNames _  []          = Done NoNames
indexNames cs (ix :: ixs) = andThen (indexName cs ix) (\n => mapOutcome (NameFirst n) (indexNames cs ixs))

||| An index of the plan's name: total, by the index's membership in the plan's list (the proof is its position).
export
nameOf : IndexNames ixs -> (ix : Index) -> Elem ix ixs -> QualIdent
nameOf (NameFirst n _)  _  Here      = n
nameOf (NameFirst _ ns) ix (There p) = nameOf ns ix p

indexOf : CheckedSchema -> Index -> Outcome (List IndexObj)
indexOf _ (MkIndex _ _ KeyIndex) = Done []
indexOf cs ix@(MkIndex q _ (PlannedIndex _)) =
  andThen (indexColumns cs ix) (\us => andThen (indexName cs ix) (\n =>
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    mapOutcome (\i => [i])
      (btree n.name (spellIn (UserSchema l) (UserRelation t)) (map (\u => KeyColumn (spell (UserColumn u)) DefaultOpClass) us))))))

-- The schema's objects ------------------------------------------------------------------------------------------------

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
btree : SqlIdent -> QualIdent -> NonEmpty IndexKey -> Outcome IndexObj
btree n tq ks with ((neLength ks + length (the (List SqlIdent) []) <= 32)) proof p
  _ | True  = Done (MkIndexObj n tq (BtreeIndex NonUniqueIndex ks [] p) AllRows)
  _ | False = ice (Unadmitted (AdmittedWidth MIndex WholeInstallation))

-- An index's key columns, by name, each with whether it is stored descending (a key's index: none).
indexColumns : (s : CheckedSchema) -> (ix : Index s) -> NonEmpty (UserName, Bool)
indexColumns s ix = neMap (\c => (columnName s c, elem c (descendingOf ix))) ix.indexCols

||| An index's name as CREATE INDEX spells it, the one plan advice names: a planned index's, or a key's index (its
||| primary key or UNIQUE constraint's, which PostgreSQL names its index after).
export
indexName : (s : CheckedSchema) -> Index s -> Outcome QualIdent
indexName s ix@(MkIndex r _ kind) =
  let q = declName (envOf s) r in
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    case kind of
      PrimaryKeyIndex => Done (spellIn (UserSchema l) (Derived PrimaryKeyName (OnUser t [])))
      UniqueKeyIndex u => mapOutcome (MkQualIdent (spell (UserSchema l))) (uniqueOf s r u)
      PlannedIndex _ _ =>
        let cols = neToList (indexColumns s ix) in
        case plannedIndexName (indexOn t cols) (definitionOf l t cols) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q)))))
  where
    -- what identifies a planned index: its table and its columns, each with its direction
    definitionOf : UserName -> UserName -> List (UserName, Bool) -> Bytes
    definitionOf l t cols =
      bytesFromUtf8 (userNameText l ++ "." ++ userNameText t ++ "("
        ++ concatMap (\(c, d) => userNameText c ++ (if d then " desc," else ",")) cols ++ ")")

||| A key over a base relation's selected rows: CREATE UNIQUE INDEX <name> ON <table> (<columns>) WHERE <selection>, named
||| as its constraint (ConstraintName.declaredKeyIdent), so a duplicate among the selected rows is 23505 under that name
||| and rows outside the selection may repeat its columns.
partialKeyIndex : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Decl (envOf s) KConstraint
               -> (r : Decl (envOf s) KRelation) -> NonEmpty (Column s r) -> TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) r)
               -> Outcome IndexObj
partialKeyIndex s render k r cols sel =
  let q = declName (envOf s) r
      keys = neMap (\i => KeyColumn i DefaultOpClass SortAsc) (columnIdents s cols) in
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
  andThen (declaredKeyIdent s r k) (\n =>
  andThen (tupleCheckSql render (heading (envOf s) r) sel) (\pred =>
    unique n (spellIn (UserSchema l) (UserRelation t)) keys (Partial pred)))))
  where
    unique : SqlIdent -> QualIdent -> NonEmpty IndexKey -> IndexRows -> Outcome IndexObj
    unique n tq ks rows with ((neLength ks + length (the (List SqlIdent) []) <= 32)) proof p
      _ | True  = Done (MkIndexObj n tq (BtreeIndex UniqueIndex ks [] p) rows)
      _ | False = ice (Unadmitted (AdmittedWidth MIndex WholeInstallation))

-- Every key over selected rows' partial unique index, in declaration order.
partialKeyIndexes : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Outcome (List IndexObj)
partialKeyIndexes s render = mapOutcome concat (traverseO one (declarations (envOf s) KConstraint))
  where
    one : Decl (envOf s) KConstraint -> Outcome (List IndexObj)
    one k = case constraintRole s k of
      PartialKeyOf r cols sel => mapOutcome (\i => [i]) (partialKeyIndex s render k r cols sel)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
      -- a hierarchy's slots' key over its members
      HierarchyOf q => mapOutcome (\i => [i]) (partialKeyIndex s render k q.relation q.slots q.members)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      -- a hierarchy's slots' key over its members
      HierarchyOf q => mapOutcome (\i => [i]) (partialKeyIndex s render k q.relation q.slots q.members)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      -- a hierarchy's slots' key over its members
      HierarchyOf q => mapOutcome (\i => [i]) (partialKeyIndex s render k q.relation q.slots q.members)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => Done []

-- A planned index's object; a key's index is its key constraint's own, no object of its own.
indexOf : (s : CheckedSchema) -> Index s -> Outcome (List IndexObj)
indexOf _ (MkIndex _ _ PrimaryKeyIndex) = Done []
indexOf _ (MkIndex _ _ (UniqueKeyIndex _)) = Done []
indexOf s ix@(MkIndex r _ (PlannedIndex _ _)) =
  let q = declName (envOf s) r in
  andThen (indexName s ix) (\n =>
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    mapOutcome (\i => [i])
      (btree n.name (spellIn (UserSchema l) (UserRelation t))
        (neMap (\(u, d) => KeyColumn (spell (UserColumn u)) DefaultOpClass (if d then SortDesc else SortAsc)) (indexColumns s ix))))))

-- The schema's objects ------------------------------------------------------------------------------------------------

||| One object of a sum's cell: an arm's or the cell's composite, or the sum's domain.
public export
data SumObject = SumComposite CompositeObj | SumDomain DomainObj

||| A sum's object as the installation creates it.
export
sumDbObject : SumObject -> DbObject ev
sumDbObject (SumComposite c) = DbComposite c
sumDbObject (SumDomain d) = DbDomain d

||| An installation's types' objects, which no index plan decides: its refinement and enumerated types' domains and its
||| sums' objects (each sum nested in an arm before the sum holding it). A load's stages are typed by them (Lower.LoadStage)
||| before the index plan is made, since the plan holds its laws' demands.
public export
record TypeObjects where
  constructor MkTypeObjects
  domains : List DomainObj
  sums : List SumObject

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
public export
record SchemaObjects where
  constructor MkSchemaObjects
  schemas     : List SqlIdent
  domains     : List DomainObj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| The sums' cells (Logical.SumCell), each sum nested in an arm before the sum holding it: per sum its arms'
  ||| composites, its cell's composite, then its domain, which an outer arm's composite holds.
  sums        : List SumObject
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| The sums' cells (Logical.SumCell), each sum nested in an arm before the sum holding it: per sum its arms'
  ||| composites, its cell's composite, then its domain, which an outer arm's composite holds.
  sums        : List SumObject
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The sums' cells (Logical.SumCell), each sum nested in an arm before the sum holding it: per sum its arms'
  ||| composites, its cell's composite, then its domain, which an outer arm's composite holds.
  sums        : List SumObject
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The sums' cells (Logical.SumCell), each sum nested in an arm before the sum holding it: per sum its arms'
  ||| composites, its cell's composite, then its domain, which an outer arm's composite holds.
  sums        : List SumObject
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  tables      : List TableObj
  foreignKeys : List ForeignKeyObj
  indexes     : List IndexObj

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- A relation's objects: a base relation's table and foreign keys; a derived relation computed or elided has none (a
-- computed one's view comes from lowering).
relationObjects : CheckedSchema -> TupleChecks -> StoragePlan -> Refinements -> String -> JsonPath -> RelationDesc
               -> Outcome (List TableObj, List ForeignKeyObj)
relationObjects cs tc sp rs layer p r = case r.definition of
  DefinitionBase _ attrs => mapOutcome (\(t, fks) => ([t], fks)) (baseTable cs tc rs layer p r attrs)
  DefinitionDerived _ _ => case storageOf sp (MkQualName (MkSchemaName layer) r.name.text) of
    Found (Stored _)   => notYet p "a stored derived relation"
    Found (Computed _) => Done ([], [])
    Found (Elided _)   => Done ([], [])
    Missing            => ice ("a derived relation storage did not decide: " ++ r.name.text)

-- What a layer declares that this module does not build yet, refused at its node.
unbuilt : JsonPath -> SchemaDesc -> List (Outcome ())
unbuilt p s =
  map (\(j, _) => notYet (p ++ [AtKey "enumerations", AtIndex j]) "an enumeration type") (indexed s.enumerations)
    ++ map (\(j, _) => notYet (p ++ [AtKey "sums", AtIndex j]) "a sum type") (indexed s.sums)
    ++ map (\(j, _) => notYet (p ++ [AtKey "functions", AtIndex j]) "a declared function") (indexed s.functions)

layerObjects : CheckedSchema -> TupleChecks -> StoragePlan -> Refinements -> (Nat, SchemaDesc)
            -> Outcome (List SqlIdent, List DomainObj, List TableObj, List ForeignKeyObj)
layerObjects cs tc sp rs (i, s) =
  let p = layerPath i
      unbuiltO = gather (map (mapOutcome (const (the (List ()) []))) (unbuilt p s))
      domainsO = gather (map (\(j, r) => mapOutcome (\d => [d]) (domainOf (p ++ [AtKey "refinements", AtIndex j]) s.name.text r)) (indexed s.refinements))
      relsO = gather (map (\(j, r) => mapOutcome (\x => [x]) (relationObjects cs tc sp rs s.name.text (p ++ [AtKey "relations", AtIndex j]) r)) (indexed s.relations)) in
  andThen (both unbuiltO (both domainsO relsO)) (\(_, ds, rels) =>
    mapOutcome (\l => ([spell (UserSchema l)], ds, concatMap fst rels, concatMap snd rels)) (userAt (p ++ [AtKey "name"]) s.name.text))

||| Every DDL object of the schema itself, typed by kind; a construct not built yet is refused at its node.
export
schemaObjects : CheckedSchema -> TupleChecks -> IndexPlan -> StoragePlan -> Outcome SchemaObjects
schemaObjects cs tc ip sp =
  let layers = indexed (neToList (checkedDesc cs).schemas)
      rs = mapFromList (concatMap (\(i, s) => map (\(j, r) => (r.name.text, (s.name.text, layerPath i ++ [AtKey "refinements", AtIndex j], r))) (indexed s.refinements)) layers) in
  andThen (gather (map (\l => mapOutcome (\x => [x]) (layerObjects cs tc sp rs l)) layers)) (\parts =>
  mapOutcome (\ixs => MkSchemaObjects (concatMap (\(a, _, _, _) => a) parts) (concatMap (\(_, b, _, _) => b) parts)
                        (concatMap (\(_, _, c, _) => c) parts) (concatMap (\(_, _, _, d) => d) parts) (concat ixs))
    (traverseO (indexOf cs) ip.indexes))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation's table as DDL spells it.
export
tableIdentOf : QualName -> Outcome QualIdent
tableIdentOf q = andThen (user (schemaText q.schema)) (\l => mapOutcome (\t => spellIn (UserSchema l) (UserRelation t)) (user q.name))

-- A relation's objects: a base relation's table and foreign keys; a stored derived relation's table, filled by its
-- planned definition (`fills`, by relation); a derived relation computed or elided has none.
relationObjects : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> StoragePlan -> List PlannedFill
               -> Decl (envOf s) KRelation -> Outcome (List TableObj, List ForeignKeyObj)
relationObjects s cb render sp fills r = case definition s r of
  DerivedBody _ => case storageOf sp (declName (envOf s) r) of
    Found (Stored _)   => case findFirst (\f => f.relation == declName (envOf s) r) fills of
      Found f => andThen (traverseO tableIdentOf f.reads) (\reads =>
        mapOutcome (\(t, fks) => ([t], fks)) (relationTable s cb render r (StoredTable reads f.select)))
      -- every stored relation's definition is planned (Plan.Catalogue plannedFills): absent is the engine's bug
      Missing => ice (Missed (LookupDecl (declPath (envOf s) r)))
    Found (Computed _) => Done ([], [])
    Found (Elided _)   => Done ([], [])
    Missing            => ice (Disagreed StorageUndecided (SubjectDecl (declPath (envOf s) r)))
  -- an imported relation is its publisher's: this installation creates none of its objects (the bundle's barrier
  -- views read it)
  ImportedFrom _ => Done ([], [])
  _ => mapOutcome (\(t, fks) => ([t], fks)) (relationTable s cb render r BaseTable)

-- What the catalogue declares that this module does not build yet, refused at its node.
unbuilt : CheckedSchema -> List (Outcome ())
unbuilt s =
  map (\d => notYet (declAt (envOf s) d) DeclaredFunctionStored) (declarations (envOf s) KFunction)

||| An installation's types' objects (TypeObjects).
export
typeObjects : (cs : CheckedSchema) -> Codebook -> CatalogRender (rosterOf (envOf cs)) -> Outcome TypeObjects
typeObjects cs cb render =
  mapOutcome (\(ds, sums) => MkTypeObjects ds (concatMap (\(as, cell, d) => map SumComposite as ++ [SumComposite cell, SumDomain d]) sums))
    (both (mapOutcome (\(es, rs) => es ++ rs) (both (enumDomains cb) (traverseO (domainOf cs render) (declarations (envOf cs) KRefinement)))) (andThen (sumCells render.sqlNames cs) (traverseO (sumObjects cs cb render))))

||| Every DDL object of the schema itself, typed by kind, read from the checked catalogue and the installation's
||| codebook (its enumerations' domains, first among the domains); a construct not built yet is refused at its node.
export
schemaObjects : (cs : CheckedSchema) -> Codebook -> CatalogRender (rosterOf (envOf cs)) -> IndexPlan cs -> StoragePlan -> List PlannedFill
             -> Outcome SchemaObjects
schemaObjects cs cb render ip sp fills =
  let unbuiltO = gather (map (mapOutcome (const (the (List ()) []))) (unbuilt cs))
      schemasO = traverseO (\d => mapOutcome (spell . UserSchema) (userAt (declAt (envOf cs) d ++ [AtKey "name"]) (declName (envOf cs) d).name)) (declarations (envOf cs) KLayer)
      relsO = traverseO (relationObjects cs cb render sp fills) (declarations (envOf cs) KRelation) in
  andThen (both unbuiltO (both schemasO (both (typeObjects cs cb render) relsO))) (\(_, schs, types, rels) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  mapOutcome (\(ixs, pks) => MkSchemaObjects schs types.domains types.sums (concatMap fst rels) (concatMap snd rels) (concat ixs ++ pks))
    (both (traverseO (indexOf cs) ip.indexes) (partialKeyIndexes cs render)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (fillsAfterReads (concatMap fst rels)) (\tables =>
  mapOutcome (\(ixs, pks) => MkSchemaObjects schs types.domains types.sums tables (concatMap snd rels) (concat ixs ++ pks))
    (both (traverseO (indexOf cs) ip.indexes) (partialKeyIndexes cs render))))
  where
    -- the tables in their order, each table a fill fills created after every table its fill reads (a stored relation
    -- read over another's table): definitions are stratified, so a round always takes one, a stuck round the engine's bug
    fillsAfterReads : List TableObj -> Outcome (List TableObj)
    fillsAfterReads ts = rounds (length ts) [] ts
      where
        reads : TableObj -> List QualIdent
        reads t = case t.fill of
          FilledBy rs _ => filter (\q => any (\u => u.name == q) ts) rs
          Written => []
        rounds : Nat -> List QualIdent -> List TableObj -> Outcome (List TableObj)
        rounds _ _ [] = Done []
        rounds Z _ _ = ice (FuelRanOut FuelDerivedDepth)
        rounds (S k) done rest = case partition (\t => all (\q => elem q done) (reads t)) rest of
          ([], _) => ice (FuelRanOut FuelDerivedDepth)
          (now, later) => mapOutcome (now ++) (rounds k (done ++ map (.name) now) later)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Clocks

-- One clock's head and stamp function, as the clock's stamped columns and their writers state them.
record ClockPlan where
  constructor MkClockPlan
  key : ClockKey
  keyColumns : NonEmpty (UserName, SqlType)
  writers : List (RoleRef WriterRole)

||| A write-once lock group's members: each relation clocked under it, with its lead columns (the group's key, in the
||| group's order), as Check.Catalogue's definition states them. A mutable relation is never one (GZ0405).
export
writeOnceMembers : (cs : CheckedSchema) -> Decl (envOf cs) KLockGroup -> List (r : Decl (envOf cs) KRelation ** NonEmpty (Column cs r))
writeOnceMembers cs g = concatMap member (declarations (envOf cs) KRelation)
  where
    member : (r : Decl (envOf cs) KRelation) -> List (r : Decl (envOf cs) KRelation ** NonEmpty (Column cs r))
    member r = case definition cs r of
      BaseInsertOnly (ClockedUnder g' lead) => if g' == g then [(r ** lead)] else []
      _ => []

||| The write-once lock groups (v1's sealed units) that hold a member.
export
writeOnceGroups : (cs : CheckedSchema) -> List (Decl (envOf cs) KLockGroup)
writeOnceGroups cs = filter founded (declarations (envOf cs) KLockGroup)
  where
    founded : Decl (envOf cs) KLockGroup -> Bool
    founded g = case lockGroupFirstInsert cs g of
      FirstInsertWriteOnce => not (null (writeOnceMembers cs g))
      FirstInsertAny => False

||| A write-once lock group's founding table's layer and group, as the internals schema names it.
export
foundingNames : (cs : CheckedSchema) -> Decl (envOf cs) KLockGroup -> Lookup (UserName, UserName)
foundingNames cs g = case (userName (schemaText (declName (envOf cs) g).schema), userName (declName (envOf cs) g).name) of
  (IsUserName l, IsUserName n) => Found (l, n)
  _ => Missing

||| A founding table's key columns: its group's first member's lead columns by name, every other member's key landing
||| there position by position (the checker types every member's lead as the group's key).
export
foundingKeyColumns : (cs : CheckedSchema) -> Decl (envOf cs) KLockGroup -> Lookup (NonEmpty SqlIdent)
foundingKeyColumns cs g = case writeOnceMembers cs g of
  (_ ** lead) :: _ => Found (neMap (\c => spell (UserColumn (columnName cs c))) lead)
  [] => Missing

||| The founding table of every write-once lock group (v1's sealed unit: every member row at a key is written by the
||| transaction that founded the key, and never changed): its group's key, as its members' lead columns state it, and
||| the transaction that founded each key (XactColumn), one row per key, its primary key on the key. A member's write
||| inserts the keys it writes at (ON CONFLICT DO NOTHING) and is refused where one holds another transaction (23503,
||| under the primary key's name: Lower.Program). Its members' writer roles may read and insert it, and use the
||| internals schema.
export
foundingObjects : (cs : CheckedSchema) -> SqlNames -> (CatalogRender (rosterOf (envOf cs))) -> (authority : List (DbObject lockEv))
               -> Outcome (List (DbObject lockEv))
foundingObjects cs names render authority = mapOutcome concat (gatherAll objectsOf (writeOnceGroups cs))
  where
    writersOn : Decl (envOf cs) KRelation -> List (RoleRef WriterRole)
    writersOn r = concatMap writer authority
      where
        writer : DbObject lockEv -> List (RoleRef WriterRole)
        writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == render.catTable (declName (envOf cs) r) then [w] else []
        writer _ = []

    objectsOf : Decl (envOf cs) KLockGroup -> Outcome (List (DbObject lockEv))
    objectsOf g = case writeOnceMembers cs g of
      [] => Done []
      (r ** lead) :: more => case foundingNames cs g of
       Missing => ice (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf cs) g))))
       Found (l, n) =>
        let MkNonEmpty k0 ks = neMap (\c => spell (UserColumn (columnName cs c))) lead
            q = spellIn (InternalsSchema names.root) (Founding l n)
            founder = spell (Fixed XactColumn)
            keyCols = neMap (\c => StoredColumn (spell (UserColumn (columnName cs c))) (sqlTypeOf render.catSpell names (columnType cs c))
                                     (spell (FoundingNotNull l n (FoundingKeyColumn (columnName cs c)))) Supplied) lead
            cols = MkNonEmpty (neHead keyCols) (neTail keyCols ++ [XactColumn founder (spell (FoundingNotNull l n FoundingFounderColumn))])
            writers = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (\(m ** _) => writersOn m) ((r ** lead) :: more))
            grants = concatMap (\w => map (\c => DbGrant WriterRole (GrantSelect q c w)) (k0 :: ks ++ [founder])
                                      ++ map (\c => DbGrant WriterRole (GrantInsert WriterWrites q c w)) (k0 :: ks ++ [founder])
                                      ++ [DbGrant WriterRole (GrantUsage (spell (InternalsSchema names.root)) w)]) writers in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) [] Written) :: grants) (keyShape (MkNonEmpty k0 ks))
=======
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) [] Written FullPages) :: grants) (keyShape (MkNonEmpty k0 ks))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) [] Written FullPages) :: grants) (keyShape (MkNonEmpty k0 ks))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) [] Written FullPages) :: grants) (keyShape (MkNonEmpty k0 ks))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The objects of every clock of the installation (Check.Schema.Stamp's heads): its head table in the internals schema
||| (the clock's key, the last stamp taken there and the transaction that took it; its primary key on the clock's key),
||| the internals role's privileges on it, and its stamp function: SECURITY DEFINER of the internals role, VOLATILE SQL,
||| `stamp(t, key...)` inserting the key's head at the transaction time `t` in microseconds or, where the key holds a
||| head, setting it to greatest(t in microseconds, head + 1) unless this transaction set it (then keeping it, so a
||| call's every statement stamps alike), and returning it; the head's row lock serializes the key's writers until
||| commit. EXECUTE on it, and USAGE on the internals schema, to the writer roles of the clock's stamped relations
||| (`authority`'s INSERT grants name them).
export
clockObjects : (cs : CheckedSchema) -> SqlNames -> (CatalogRender (rosterOf (envOf cs))) -> RoleRef InternalsRole -> (authority : List (DbObject ev))
            -> AdviceMode -> Outcome (List (DbObject ev))
clockObjects cs names render owner authority advice =
  andThen (checkStamps cs) $ \stamps =>
  andThen (gatherAll (planOf (stampedColumns stamps)) (clockHeads stamps)) $ \plans =>
  mapOutcome concat (gatherAll objectsOf plans)
  where
    root : RootName
    root = names.root

    keyOfStamp : Stamped cs -> Lookup ClockKey
    keyOfStamp st = clockKeyOf (clockNameOf (stampClock st))

    writersOn : Stamped cs -> List (RoleRef WriterRole)
    writersOn st = concatMap writer authority
      where
        table : QualIdent
        table = render.catTable (declName (envOf cs) (stampRelation st))
        writer : DbObject ev -> List (RoleRef WriterRole)
        writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == table then [w] else []
        writer _ = []

    planOf : List (Stamped cs) -> (clk : Clock cs ** ClockHead cs clk) -> Outcome ClockPlan
    planOf sts (clk ** h) = case clockKeyOf (clockNameOf clk) of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (MkQualName (MkSchemaName "") ""))))
      Found k => case filter (\st => keyOfStamp st == Found k) sts of
        [] => ice (Unproduced ShapeMaintainedBase WholeInstallation)
        (st :: more) =>
          let cols = map (Check.Catalogue.columnName cs) (neToList (stampKey st)) in
          case zip cols (map (sqlTypeOf render.catSpell names) (neToList (headKeyTypes h))) of
            (c :: cs') => Done (MkClockPlan k (MkNonEmpty c cs')
                                 (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writersOn (st :: more))))
            [] => ice (Unproduced ShapeMaintainedBase WholeInstallation)

    stampFunction : ClockPlan -> QualIdent -> SqlIdent -> SqlIdent -> SqlIdent -> List SqlIdent -> Outcome FunctionObj
    stampFunction p headQ headC xactC k0 ks =
      let params = MkFnParam (spell (ParamName 0)) (TyBuiltin TTimestamptz)
                     :: map (\(i, (_, ty)) => MkFnParam (spell (ParamName (cast (S i)))) ty) (zip (rangeFrom 0 (neLength p.keyColumns)) (neToList p.keyColumns))
          h = spell (Alias 1)
          xact : SqlExpr 0 NotNull
          xact = EFnCall (Catalog FnPgCurrentXactId) []
          nowOf : Outcome (SqlExpr 0 NotNull)
          nowOf = scalarSql render.catSpell names (FnTime (Epoch ResolutionMicros)) (the (Vect 1 (SqlExpr 0 NotNull)) [EVar (spell (ParamName 0))])
          valuesOf = \now => (EVar (spell (ParamName 1)) ::: (map (\(i, _) => EVar (spell (ParamName (cast (2 + i))))) (zip (rangeFrom 0 (length ks)) ks)
                    ++ [now, xact]))
          advanced = ECase ((EBinOp OpEq (ECol h xactC) xact, ECol h headC) ::: [])
                       (EFnCall (Catalog FnGreatest) [EExcluded headC, EBinOp OpAdd (ECol h headC) (ELit (LitInt 1))])
          bodyOf = \now => BodyInsert (MkInsertStmt [] (Named headQ) h (k0 ::: (ks ++ [headC, xactC])) (InsertValues (valuesOf now ::: []))
                   (ConflictUpdate (ConflictCols (k0 ::: ks)) (MkSetAssign headC advanced ::: [MkSetAssign xactC xact]) NoWhere)
                   (ReturningRows (SelectExpr (ECol h headC) DerivedLabel ::: []))) in
      andThen nowOf (\now => minted params (bodyOf now))
      where
        minted : (ps : List FnParam) -> SqlBody 0 -> Outcome FunctionObj
        minted ps b with (length ps + 0 <= 100) proof fits
          _ | True = Done (mintClockStamp (spellIn (InternalsSchema root) (ClockStamp p.key)) ps fits owner b p.writers advice)
          _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))

        rangeFrom : Nat -> Nat -> List Nat
        rangeFrom _ Z = []
        rangeFrom i (S n) = i :: rangeFrom (S i) n

    objectsOf : ClockPlan -> Outcome (List (DbObject ev))
    objectsOf p =
      let MkNonEmpty k0 ks = neMap fst p.keyColumns
          keyIdents = MkNonEmpty (spell (UserColumn k0)) (map (spell . UserColumn) ks)
          headQ = spellIn (InternalsSchema root) (ClockHead p.key)
          headC = spell (Fixed ClockHeadColumn)
          xactC = spell (Fixed XactColumn)
          keyCols = neMap (\(u, ty) => StoredColumn (spell (UserColumn u)) ty (spell (ClockHeadNotNull p.key (HeadKeyColumn u))) Supplied)
                        p.keyColumns
          cols = appendList keyCols [ StoredColumn headC (TyBuiltin TInt8) (spell (ClockHeadNotNull p.key HeadValueColumn)) Supplied
                                    , XactColumn xactC (spell (ClockHeadNotNull p.key HeadXactColumn)) ]
          allCols = neToList keyIdents ++ [headC, xactC]
          internals = spell (InternalsSchema root)
          grants = map (\c => DbGrant InternalsRole (GrantSelect headQ c owner)) allCols
                   ++ map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites headQ c owner)) allCols
                   ++ map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites headQ c owner)) [headC, xactC]
          usage = map (\w => DbGrant WriterRole (GrantUsage internals w)) p.writers in
      andThen (keyShape keyIdents) $ \shape =>
      andThen (stampFunction p headQ headC xactC (spell (UserColumn k0)) (map (spell . UserColumn) ks)) $ \fn =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Done (DbTable (MkTableObj headQ Logged cols (spell (ClockHeadKey p.key), shape) [] Written) :: grants ++ usage ++ [DbFunction fn])
      where
        appendList : NonEmpty a -> List a -> NonEmpty a
        appendList (MkNonEmpty x xs) ys = MkNonEmpty x (xs ++ ys)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Done (DbTable (MkTableObj headQ Logged cols (spell (ClockHeadKey p.key), shape) [] Written FullPages) :: grants ++ usage ++ [DbFunction fn])
      where
        appendList : NonEmpty a -> List a -> NonEmpty a
        appendList (MkNonEmpty x xs) ys = MkNonEmpty x (xs ++ ys)

||| The change table of every relation the installation's watches scan (Check.Watch.watchedRelations; Watch.Tables names
||| it), in the internals schema: the transaction that appended a row and each route column at its watched column's
||| type, its primary key on both (a transaction appends a route once). The writer roles of the watched relation
||| (`authority`'s INSERT, UPDATE and DELETE grants on its table name them: every change appends) insert every column, reaching it through USAGE on the
||| internals schema, and read none (an append skips a route its transaction appended already without naming an
||| arbiter, Sql.Ast's ConflictSkip); the internals role, which owns the hub's functions, reads every column and deletes
||| (watch_gc). An installation no watch scans has none.
export
changeObjects : (cs : CheckedSchema) -> SqlNames -> (CatalogRender (rosterOf (envOf cs))) -> RoleRef InternalsRole
             -> (authority : List (DbObject ev)) -> List (WatchProgram cs) -> Outcome (List (DbObject ev))
changeObjects cs names render owner authority ws =
  andThen (changeTablesOf cs names.root (watchedRelations ws)) (\ts => mapOutcome concat (gatherAll objectsOf ts))
  where
    writersOn : Decl (envOf cs) KRelation -> List (RoleRef WriterRole)
    writersOn r = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writer authority)
      where
        on : QualIdent -> RoleRef WriterRole -> List (RoleRef WriterRole)
        on q w = if q == render.catTable (declName (envOf cs) r) then [w] else []
        writer : DbObject ev -> List (RoleRef WriterRole)
        writer (DbGrant WriterRole (GrantInsert _ q _ w)) = on q w
        writer (DbGrant WriterRole (GrantUpdate _ q _ w)) = on q w
        writer (DbGrant WriterRole (GrantDelete _ q w)) = on q w
        writer _ = []

    objectsOf : ChangeTable cs -> Outcome (List (DbObject ev))
    objectsOf t =
      let route = map (\c => StoredColumn c.name (sqlTypeOf render.catSpell names (columnType cs c.copies)) c.notNull Supplied) t.route
          cols = MkNonEmpty (XactColumn t.xidColumn t.xidNotNull) route
          idents = t.xidColumn :: map (.name) t.route
          writers = writersOn t.relation
          appends = concatMap (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema names.root)) w)
                                     :: map (\c => DbGrant WriterRole (GrantInsert WriterWrites t.table c w)) idents) writers
          reads = map (\c => DbGrant InternalsRole (GrantSelect t.table c owner)) idents
                  ++ [DbGrant InternalsRole (GrantDelete InternalsWrites t.table owner)] in
      mapOutcome (\shape => DbTable (MkTableObj t.table Logged cols (t.key, shape) [] Written FullPages) :: appends ++ reads)
        (keyShape (MkNonEmpty t.xidColumn (map (.name) t.route)))

||| The installation's watch hub, where its watches scan any relation (none: no object): its floor, one row in the
||| internals schema, the window watch_gc last raised it to, keyed by itself and filled by the installing transaction;
||| watch_poll and watch_gc over the change tables (Watch.Hub, minted as internals functions: SECURITY DEFINER of the
||| internals role, which alone reads the floor and the change tables and moves the floor); and the hub's login
||| `<root>__hub`, which executes the two, reaches them through USAGE on the internals schema, locks the call gate every
||| round takes right after BEGIN, connects, and reads no table. Its CONNECTION LIMIT is the sum of the installation's
||| logins' (a hub runs one round at a time in each runtime, and every runtime holds a session of some login), the most
||| a limit holds where the sum passes it.
export
hubObjects : (cs : CheckedSchema) -> SqlNames -> (CatalogRender (rosterOf (envOf cs))) -> RoleRef InternalsRole
          -> List (WatchProgram cs) -> AdviceMode -> Outcome (List (DbObject ev))
hubObjects cs names render owner ws advice =
  andThen (changeTablesOf cs names.root (watchedRelations ws)) $ \tables =>
  case tables of
    [] => Done []
    (_ :: _) => case polledScans tables ws of
      Missing => ice (Missed (LookupMember MRead WholeInstallation))
      Found scans =>
        let floor = MkFloor (spellIn (InternalsSchema root) (Fixed WatchFloorTable)) (spell (Fixed WatchFloorColumn))
            ty = \_, c => sqlTypeOf render.catSpell names (columnType cs c)
            fill = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall (Catalog FnPgCurrentXactId) []) DerivedLabel ::: [])
                     [] NoWhere [] NoHaving)) [] NoLimit NoOffset
            floorTable = \shape => MkTableObj floor.table Logged (MkNonEmpty (XactColumn floor.column (spell (Fixed WatchFloorNotNull))) [])
                                     (spell (Fixed WatchFloorKey), shape) [] (FilledBy [] fill) FullPages
            internals = spell (InternalsSchema root)
            moves = [ DbGrant InternalsRole (GrantSelect floor.table floor.column owner)
                    , DbGrant InternalsRole (GrantUpdate InternalsWrites floor.table floor.column owner) ]
            login = [ DbRole hubRole, DbGrant LoginRole (GrantConnect hub), DbGrant LoginRole (GrantUsage internals hub)
                    , DbGrant LoginRole (GrantLockShare (callGateName root) hub) ] in
        andThen (keyShape (MkNonEmpty floor.column [])) $ \shape =>
        andThen (minted WatchPollFn (watchPoll ty floor scans)) $ \poll =>
        andThen (minted WatchGcFn (watchGc floor tables)) $ \gc =>
        Done (login ++ [DbTable (floorTable shape)] ++ moves ++ [DbFunction poll, DbFunction gc])
  where
    root : RootName
    root = names.root

    hubRole : RoleObj
    hubRole = MkRoleObj (spell (HubRole root)) LoginRole hubConnections
      where
        total' : Integer
        total' = sum (map (\l => (loginConnections cs l).value) (declarations (envOf cs) KLogin))
        hubConnections : ConnLimit
        hubConnections with (1 <= total') proof positive
          _ | True = case connLimitOf total' positive of
            WithinLimit c => c
            PastLimit _ => MkConnLimit pgMaxConnLimit Refl Refl
          _ | False = MkConnLimit 1 Refl Refl

    hub : RoleRef LoginRole
    hub = hubRoleRef root

    bodyOf : HubBody -> InternalBody
    bodyOf (Answers q) = Answer q
    bodyOf (Grizzle.Watch.Hub.Writes w) = Grizzle.Sql.PlPgSql.Writes w

    minted : FixedObj -> HubFunction -> Outcome FunctionObj
    minted f h with (length h.params + outColumns h.result <= 100) proof fits
      _ | True = Done (mintInternal (spellIn (InternalsSchema root) (Fixed f)) h.params h.result fits owner (bodyOf h.body) [hub] advice)
      _ | False = ice (Unadmitted (AdmittedWidth MParameter WholeInstallation))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
