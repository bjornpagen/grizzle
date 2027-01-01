module Grizzle.Ddl.Objects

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
import Data.Nat
import Data.Vect
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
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
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Object
import Grizzle.Ddl.ConstraintName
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
import Grizzle.Check.Watch
import Grizzle.Watch.Tables
import Grizzle.Watch.Hub
import Grizzle.Migrate.AdminFunctions
import Grizzle.PgAxiom

%default total

-- Outcomes ------------------------------------------------------------------------------------------------------------

notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlObjects f)

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

||| A declared name as a PostgreSQL identifier, or its refusal at the declaration.
export
userAt : JsonPath -> String -> Outcome IdentName
userAt p s = case identName s of
  IsIdentName u                         => Done u
  NotIdentName (NameTooManyBytes _)   => refuseAt p (NameTooLong s)
  NotIdentName f                      => refuseAt p (NotAUserName s f)

-- A name refused at its own declaration if Name cannot spell it: reaching DDL unspellable is an internal error.
user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u    => Done u
  NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation))

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

-- Types ---------------------------------------------------------------------------------------------------------------

-- A type on a table: its base type, the checks it states (tag, predicate) and where they come from.
record Resolved where
  constructor MkResolved
  base   : SqlType
  checks : List (String, CheckPred)
  origin : CheckOrigin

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

||| The pattern labels used for this column after the DDL eliminates universal patterns.
export
columnPatternNames : CheckedText -> Outcome (List IdentName)
columnPatternNames t =
  traverseO user (concatMap (\(tag, pr) => case pr of { PredCheck _ => [tag]; _ => [] }) (textChecks t))

-- A natural is an int8 of at least 0: VALUE >= 0.
naturalFloor : CheckPred
naturalFloor = PredCheck (EBinOp OpGte EDomainValue (ELit (LitInt 0)))

||| Every stored set is canonical (0-dim empty or 1-dim lower bound 1, zero NULLs, strictly ascending int2 codes), so
||| PostgreSQL's `=` is mathematical set equality.
export
setCanonicalCheck : SqlNames -> CheckPred
setCanonicalCheck ns = PredCheck (helperCall ns HelperSetCanonical [ECast EDomainValue (TyArray (TyBuiltin TInt2))])

||| Every vector has a positive finite binary32 squared norm (`NonZeroVectors`), so pgvector's cosine distance `<=>`
||| (which accumulates squared norms in binary32) never returns silent NaN: `VALUE <=> VALUE` is 0 on every valid
||| vector and NaN on zero vectors (or vectors whose binary32 squared norm underflows to 0 or overflows to Infinity),
||| and in PostgreSQL's float8 total order NaN > 1::float8, so `< 1::float8` refuses them with 23514.
export
vectorNonZero : CheckPred
vectorNonZero = PredCheck (EBinOp OpLt (EBinOp OpCosineDistance EDomainValue EDomainValue) (ECast (ELit (LitInt 1)) (TyBuiltin TFloat8)))

||| The shape of every range, its type's CHECK `bounded`: not empty and bounded on both sides, so lower and upper are
||| values (Scalar.Registry's range functions carry no precondition), over dates and timestamps both endpoints finite
||| (a date or timestamp bound may be 'infinity', which no other grizzle value is, and date subtraction raises 22008 on
||| it), and over continuous timestamps strictly half-open `[start, end)` (matching the discrete canonical ranges and
||| the wire `TimestampRange` representation).
export
rangeShape : RangeBase -> CheckPred
rangeShape b = PredCheck (foldl (EBinOp OpAnd) (EUnOp OpNot (fn FnIsEmpty [EDomainValue]))
  ([EUnOp OpNot (fn FnLowerInf [EDomainValue]), EUnOp OpNot (fn FnUpperInf [EDomainValue])] ++ finite b ++ halfOpen b))
  where
    fn : CatalogFn -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    fn f = EFnCall (Catalog f)
    endpoints : List (SqlExpr 0 NotNull)
    endpoints = [fn FnIsFinite [fn FnLowerBound [EDomainValue]], fn FnIsFinite [fn FnUpperBound [EDomainValue]]]
    finite : RangeBase -> List (SqlExpr 0 NotNull)
    finite RangeDate = endpoints
    finite RangeTimestamp = endpoints
    finite _ = []
    halfOpen : RangeBase -> List (SqlExpr 0 NotNull)
    halfOpen RangeTimestamp = [fn FnLowerInc [EDomainValue], EUnOp OpNot (fn FnUpperInc [EDomainValue])]
    halfOpen _ = []

||| A typed parameter's domain: an internals domain over text whose checks are its CheckedText's (textChecks, the one
||| source of a text's checks). Its name is the content of its root, its byte bound and its patterns' AREs, so two
||| parameters of one text type share one domain; each check is named by the content of its tag and that body.
export
parameterDomain : RootName -> CheckedText -> DomainObj
parameterDomain root t =
  let body = printJson (JArray (JString (identNameText root) :: bound t.bytes :: map asText t.patterns))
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
  -- int8range and daterange are discrete, so [1,5] and [1,6) are one value); a refinement's is checked in resolve;
  -- every range is bounded and non-empty (rangeShape)
  TyRange o => Done (MkResolved (TyBuiltin (rangeBuiltin (rangeBase o))) [("bounded", rangeShape (rangeBase o))] FromAttributeType)
  -- every vector is non-zero with a positive finite binary32 squared norm (vectorNonZero), so `<=>` never yields NaN
  TyVector d _ => Done (MkResolved (Sql.Ast.TyVector d) [("nonzero", vectorNonZero)] FromAttributeType)
  TySearch _ => plain TTsvector
  TySum _ => notYet p SumTypedValue
  TyEnum _ => notYet p EnumerationTypedValue
  TySet _ => notYet p SetTypedValue
  t => notYet p (ScalarTypeStored (icedTy t))
  where
    plain : BuiltinType -> Outcome Resolved
    plain b = Done (MkResolved (TyBuiltin b) [] FromAttributeType)

schemaIdent : CheckedSchema -> SchemaName -> Outcome IdentName
schemaIdent s sc = case pgSchemaFor (envOf s) sc of
  Found u => Done u
  Missing => user (schemaText sc)

refinementQual : CheckedSchema -> QualName -> Outcome QualIdent
refinementQual s q = andThen (schemaIdent s q.schema) (\l => mapOutcome (\u => spellIn (UserSchema l) (UserRelation u)) (user q.name.userNameText))

-- What a refinement's predicate states: nothing for one of every value, else its CHECK over VALUE, tagged `predicate`.
predicateChecks : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> (d : Decl (envOf s) KRefinement) -> Outcome (List (String, CheckPred))
predicateChecks s render d = case refinementCheck s d of
  ValuesUnchecked => Done []
  ValuesChecked tc _ => mapOutcome (\e => [("predicate", PredCheck e)])
                            (tupleCheckSqlOver (definitional render) (valueHeading (refinementBaseTy s d)) (\_ => Done EDomainValue) tc)

-- A set resolves to an array of its enumeration's domain, carrying its canonical-order CHECK.
setResolved : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Slot (rosterOf (envOf s)) KEnum -> Outcome Resolved
setResolved s render sl =
  let q = declName (envOf s) (the (Decl (envOf s) KEnum) (MkDecl sl)) in
  mapOutcome (\qi => MkResolved (TyArray (TyNamed qi)) [("canonical", setCanonicalCheck render.sqlNames)] FromAttributeType)
    (refinementQual s q)

-- A refinement's checks: its base's, then its predicate's.
refinementResolved : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Decl (envOf s) KRefinement -> Outcome Resolved
refinementResolved s render d =
  let baseRes = case refinementBaseTy s d of
        TySet sl => setResolved s render sl
        other => resolveBase (declAt (envOf s) d ++ [AtKey "base"]) other (refinementFacts s d) in
  andThen baseRes (\res =>
    mapOutcome (\cs => { checks := res.checks ++ cs } res) (predicateChecks s render d))

||| A refined range's interval containment predicate (`<@` each bound of the refinement's interval), or `Nothing` for an
||| unchecked refinement. Shared between table/sum column CHECKs (`resolve`) and load prepass checks (`Lower.LoadStage`).
export
rangeRefinementCheck : (s : CheckedSchema) -> Decl (envOf s) KRefinement -> RangeBase -> Outcome (Maybe CheckPred)
rangeRefinementCheck s d rb = go (declName (envOf s) d) (rangeBuiltin rb) (refinementCheck s d)
  where
    -- An interval bound as the range of its base it states, in PostgreSQL's range input syntax.
    boundText : IntervalBound -> String
    boundText (AtLeast c) = "[" ++ boundLiteralText c ++ ",)"
    boundText (Above c) = "(" ++ boundLiteralText c ++ ",)"
    boundText (AtMost c) = "(," ++ boundLiteralText c ++ "]"
    boundText (Below c) = "(," ++ boundLiteralText c ++ ")"
    boundText (Exactly c) = "[" ++ boundLiteralText c ++ "," ++ boundLiteralText c ++ "]"

    within : QualName -> BuiltinType -> IntervalBound -> Outcome (SqlExpr 0 NotNull)
    within q b x = case typedLit (TyBuiltin b) (boundText x) of
      IsTextLit l => Done (EBinOp OpContainedBy EDomainValue (ELit l))
      TextHasNul => ice (Unadmitted (AdmittedNul (SubjectDecl (MkDeclPath DeclRefinement q))))

    -- A range of the refinement holds only its values: it lies within each bound its interval states (an empty range
    -- lies within every one). A predicate that is no interval the catalogue refused at the range.
    go : QualName -> BuiltinType -> RefinementCheck {r = rosterOf (envOf s)} base -> Outcome (Maybe CheckPred)
    go _ _ ValuesUnchecked = Done Nothing
    go q b (ValuesChecked _ (IsInterval (MkNonEmpty x xs))) =
      andThen (within q b x) (\w => mapOutcome (\ws => Just (PredCheck (foldl (EBinOp OpAnd) w ws))) (traverseO (within q b) xs))
    go q _ (ValuesChecked _ NotInterval) = ice (Unproduced ShapeRowPredicate (SubjectDecl (MkDeclPath DeclRefinement q)))

-- A column's type. A refinement resolves through its declaration, its checks named for the refinement; if the
-- refinement is not built (domainOf refuses it at its own node) the column adds no refusal of its own, so each fault
-- is reported once.
resolve : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> JsonPath -> (ScalarTy (rosterOf (envOf s))) -> TypeFacts -> Outcome Resolved
resolve s _ render p (TyRefinement sl) _ = case refinementResolved s render d of
    Done res => mapOutcome (\qi => { origin := FromRefinement qi } res) (refinementQual s q)
    Internal e => Internal e
    _ => Done (MkResolved (TyBuiltin TText) [] FromAttributeType)
  where
    d : Decl (envOf s) KRefinement
    d = MkDecl sl
    q : QualName
    q = declName (envOf s) d
resolve s _ render p (TyRange (RangeRefined sl rb _)) _ =
  andThen (rangeRefinementCheck s d rb) (\mp =>
  let cs = case mp of { Nothing => []; Just pr => [("predicate", pr)] } in
  mapOutcome (\qi => MkResolved (TyBuiltin b) (("bounded", rangeShape rb) :: cs) (FromRefinement qi)) (refinementQual s q))
  where
    d : Decl (envOf s) KRefinement
    d = MkDecl sl
    q : QualName
    q = declName (envOf s) d
    b : BuiltinType
    b = rangeBuiltin rb
resolve s cb _ p (TyEnum sl) facts =
  andThen (refinementQual s q) (\qi => case facts of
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
resolve s _ render _ (TySet sl) _ = setResolved s render sl
resolve _ _ render _ t@(TySum _) _ = Done (MkResolved (sqlTypeOf render.catSpell render.sqlNames t) [] FromAttributeType)
resolve _ _ _ p t facts = resolveBase p t facts

-- Domains -------------------------------------------------------------------------------------------------------------

domainOf : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Decl (envOf s) KRefinement -> Outcome DomainObj
domainOf s render d =
  let p = declAt (envOf s) d
      q = declName (envOf s) d
  in
    (andThen (userAt (p ++ [AtKey "name"]) q.name.userNameText) (\u => andThen (refinementResolved s render d) (\res =>
     andThen (refinementQual s q) (\qi =>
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
  andThen (armWhen (neHead c.arms)) (\w0 =>
  andThen (gatherAll armWhen (neTail c.arms)) (\ws =>
  andThen (user c.sum.name.userNameText) (\sumName => andThen (user "arms") (\armsName =>
    let arms = map armComposite c.cellSlots
        cell = MkCompositeObj c.composite (MkNonEmpty (MkCompositeField tagColumn (TyNamed c.tagDomain))
                 (map (\sl => MkCompositeField sl.slot (TyArray (TyNamed sl.composite))) c.cellSlots))
        tagged = ECaseSimple (EFieldAccess EDomainValue tagColumn) (w0 ::: ws) (ELit (LitBool False))
        pred = case map slotOf c.cellSlots of
                 [] => tagged
                 (x :: xs) => EBinOp OpAnd (EBinOp OpEq (EFnCall (Catalog FnNumNulls) (x :: xs)) (ELit (LitInt 0))) tagged in
    Done (arms, cell, MkDomainObj c.domain (TyNamed c.composite) [MkNamedCheck (domainCheckIdent sumName armsName) (PredCheck pred)])))))
  where
    at : JsonPath
    at = [AtKey "sums"]

    numbered : List a -> List (Nat, a)
    numbered = go 0
      where
        go : Nat -> List a -> List (Nat, a)
        go _ [] = []
        go i (x :: xs) = (i, x) :: go (S i) xs

    slotOf : CellSlot -> SqlExpr 0 NotNull
    slotOf sl = EFieldAccess EDomainValue sl.slot

    empty : CellSlot -> SqlExpr 0 NotNull
    empty sl = EBinOp OpEq (slotOf sl) (EArray (TyNamed sl.composite) [])

    fieldAt : ArmSlot (rosterOf (envOf s)) -> Nat -> SqlExpr 0 NotNull
    fieldAt sl i = EFieldAccess (ESumArm EDomainValue sl.slot) (cellColumn i)

    -- A field's base type and its checks, as a stored column of its type has them.
    fieldResolved : Typed (rosterOf (envOf s)) -> Outcome Resolved
    fieldResolved t = resolve s cb render at t.ty t.facts

    armComposite : CellSlot -> CompositeObj
    armComposite sl =
      MkCompositeObj sl.composite
        (MkNonEmpty (MkCompositeField (cellColumn 0) sl.fieldTypes.neHead)
          (map (\(i, ty) => MkCompositeField (cellColumn (S i)) ty) (numbered sl.fieldTypes.neTail)))

    conj : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    conj x xs = foldl (EBinOp OpAnd) x xs

    -- An arm's own check (Check.Catalogue's ArmCheck), its fields read through the arm's slot: each attribute of
    -- the check's heading is a field of the arm, by its name.
    armCheckSql : ArmSlot (rosterOf (envOf s)) -> Name -> Outcome (List (SqlExpr 0 NotNull))
    armCheckSql own tag = case findFirst (\(n, _) => n.text == tag.text) (neToList (sumArmChecks s (MkDecl c.sumSlot))) of
      Found (_, ArmUnchecked) => Done []
      Found (_, ArmChecked h tc) =>
        let byName : List (SqlIdent, SqlExpr 0 NotNull)
            byName = concatMap (\(i, (n, _)) => case identName n.text of
                       IsIdentName u => [(render.catAttribute (Authored u), fieldAt own i)]
                       NotIdentName _ => []) (numbered (neToList own.fields)) in
        if length byName == length (neToList own.fields)
          then mapOutcome (\e => [e]) (tupleCheckSqlOver (definitional render) h (\ident => case findFirst (\(i, _) => i == ident) byName of
                 Found (_, e) => Done e
                 Missing => ice (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclSum c.sum))))) tc)
          else ice (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclSum c.sum))))
      Missing => ice (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum c.sum))))

    armWhen : ArmCell (rosterOf (envOf s)) -> Outcome (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
    armWhen (Fieldless t) = Done (tagSql c t, conj (ELit (LitBool True)) (map empty c.cellSlots))
    armWhen (Slotted t own) =
      let tag = tagSql c t in
      andThen (armCheckSql own t.handle) (\armChecks =>
      andThen (gatherAll (\(i, (_, t)) => mapOutcome (\r => map (checkExpr (fieldAt own i) . snd) r.checks) (fieldResolved t))
                 (numbered (neToList own.fields))) (\checks =>
        let fields = map (\(i, _) => fieldAt own i) (numbered (neToList own.fields))
            one = EBinOp OpEq (EFnCall (Catalog FnCardinality) [EFieldAccess EDomainValue own.slot]) (ELit (LitInt 1))
            noNulls = EBinOp OpEq (EFnCall (Catalog FnNumNulls) fields) (ELit (LitInt 0))
            others = map empty (filter (\sl => sl.slot /= own.slot) c.cellSlots) in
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

columnOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> TableOf s r -> IdentName -> (c : Column s r) -> Outcome TableColumn
columnOf s r cb render kind t c =
  let p = declAt (envOf s) r ++ [AtKey "definition", AtKey "attributes"] in
  andThen (Done (columnName s c)) (\cu => andThen (resolve s cb render p (columnType s c) (columnFacts s c)) (\res =>
    let col = spell (UserColumn cu)
        nn  = notNullIdent t cu in
    andThen (traverseO (\(tag, pr) => andThen (user tag) (\g =>
      let ck = columnCheckIdent t cu g in
      if utf8Length (identText ck) > cast pgMaxIdentifierBytes
        then refuseAt p (DerivedNameTooLong (identNameText cu) (identText ck))
        else Done (ColumnCheck ck col res.origin pr))) res.checks) (\cks =>
    mapOutcome (\fill => MkTableColumn (StoredColumn col res.base nn fill) cks) (filling s r render p kind (columnRole s c)))))

||| A foreign key's column pairs as its shape, at most 32 of them (PostgreSQL's INDEX_MAX_KEYS).
export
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

foreignKeysOf : (s : CheckedSchema) -> IdentName -> QualIdent -> CheckedInclusion s -> Outcome (List ForeignKeyObj)
foreignKeysOf _ _ _ (SetWise _) = Done []
foreignKeysOf s t tq (NativeInclusion i) = case nativeEnforcement i of
  AtCommit => Done []
  Immediate _ =>
    let parent = declName (envOf s) (nativeParent i)
        ps = neMap (\pr => (spell (UserColumn (columnName s pr.childColumn)), spell (UserColumn (columnName s pr.parentColumn))))
               (nativePairs i) in
    andThen (schemaIdent s parent.schema) (\psch =>
    andThen (pairsShape ps (onDelete (nativeAction i))) (\shape =>
      Done [MkForeignKeyObj (foreignKeyIdent t (declIdent (envOf s) (nativePath i))) tq
              (spellIn (UserSchema psch) (UserRelation (declIdent (envOf s) (nativeParent i)))) shape]))

-- The referenced WITHOUT OVERLAPS key bounds the entire reference, including the range, to INDEX_MAX_KEYS.
periodShape : List (SqlIdent, SqlIdent) -> SqlIdent -> SqlIdent -> Outcome RefShape
periodShape ps c p with ((S (length ps) <= 32)) proof fits
  _ | True  = Done (PeriodRef ps c p fits)
  _ | False = ice (Unadmitted (AdmittedWidth MInclusion WholeInstallation))

periodKey : (s : CheckedSchema) -> IdentName -> QualIdent -> PeriodReference s -> Outcome ForeignKeyObj
periodKey s t tq ref =
  let parent = declName (envOf s) ref.parent
      ps = map (\pr => (spell (UserColumn (columnName s pr.childColumn)), spell (UserColumn (columnName s pr.parentColumn))))
               (neToList ref.pairs)
      c = spell (UserColumn (columnName s ref.period.childColumn))
      p = spell (UserColumn (columnName s ref.period.parentColumn)) in
  andThen (schemaIdent s parent.schema) (\psch =>
  mapOutcome (\shape => MkForeignKeyObj (foreignKeyIdent t (declIdent (envOf s) ref.constraint)) tq
              (spellIn (UserSchema psch) (UserRelation (declIdent (envOf s) ref.parent))) shape) (periodShape ps c p))

-- The relation's UNIQUE constraints beside its primary key, its tuple CHECKs (each the check's own typed predicate
-- over the relation's heading, spelled under the catalogue render, named as its constraint: ConstraintName.constraintIdent,
-- a hierarchy's row law as its slots' key), and its foreign keys to its parents.
constraintsOf : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> (r : Decl (envOf s) KRelation) -> IdentName -> QualIdent
             -> Outcome (List TableConstraint, List ForeignKeyObj)
constraintsOf s render r t tq =
  andThen (traverseO (uniqueConstraint s r) (relationUniques s r)) (\us =>
  andThen (traverseO overlapConstraint (overlapKeys s r)) (\os =>
  andThen (traverseO tupleCheck (tupleConstraints s r)) (\cks =>
  andThen (traverseO (periodKey s t tq) (filter (\ref => ref.child == r) (periodReferences s))) (\periods =>
  mapOutcome (\fks => (us ++ os ++ cks, concat fks ++ periods)) (traverseO (foreignKeysOf s t tq) (inclusionsOut s r))))))
  where
    -- A key whose last term is an overlap: UNIQUE (<equality columns>, <range> WITHOUT OVERLAPS), its GiST index
    -- named by its constraint.
    overlapConstraint : OverlapKeyEntry s r -> Outcome TableConstraint
    overlapConstraint k =
      andThen (temporalShape (map (spell . UserColumn . columnName s) k.equal) (spell (UserColumn (columnName s k.period)))) (\shape =>
      mapOutcome (\n => UniqueKey n shape) (overlapKeyIdent s r k))

    tupleCheck : (Decl (envOf s) KConstraint, TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) r)) -> Outcome TableConstraint
    tupleCheck (k, c) =
      andThen (tupleCheckSql render (heading (envOf s) r) c) (\sql =>
      mapOutcome (\n => RowCheck n sql) (constraintIdent s k))

-- Each element of a non-empty list, every refusal gathered.
gatherNe : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNe f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

-- A relation's table and foreign keys: a base relation's, its columns in the author's order (writtenColumns) and its
-- constraints; or a stored derived relation's, its columns its heading in heading order, its keys (the primary key its
-- declared key, a UNIQUE for each other) and its definition's fill, no foreign key and no tuple check (its rows are its
-- definition's, which hold every constraint of the relations it reads).
--
-- Tables updated in place (`BaseMutable`, base relations holding any `Accumulated` column, `StoredTable` derived tables
-- maintained on base writes, and `ClockHead` monotonic stamp heads) reserve 20% page headroom (`FillTo 80`) so in-place
-- row updates stay heap-only (HOT) when indexed columns do not change. Pure `BaseInsertOnly` tables without
-- `Accumulated` columns, `Founding`, `ChangeTable`, `WatchFloor`, and staging tables pack pages to 100% (`FullPages`).

0 ltePlus : (n, m : Nat) -> LTE n (n + m)
ltePlus Z _ = LTEZero
ltePlus (S k) m = LTESucc (ltePlus k m)

||| 80% heap page fillfactor for tables updated in place (`BaseMutable`, relations with `Accumulated` columns,
||| `StoredTable`, and `ClockHead`), leaving 20% free space per page for HOT updates.
export
hotPageFill : PageFill
hotPageFill = FillTo 80 (ltePlus 10 70) (ltePlus 81 19)

relationTable : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> (r : Decl (envOf s) KRelation) -> TableOf s r
             -> Outcome (TableObj, List ForeignKeyObj)
relationTable s cb render r kind =
  let q = declName (envOf s) r
      p = declAt (envOf s) r in
  andThen (schemaIdent s q.schema) (\l => andThen (userAt (p ++ [AtKey "name"]) q.name.userNameText) (\t =>
    let tq = spellIn (UserSchema l) (UserRelation t) in
    andThen (gatherNe (columnOf s r cb render kind t) (columnsOf kind)) (\cols =>
    andThen (keyShape (columnIdents s (primaryKey s r))) (\pkShape =>
    mapOutcome (\(keys, fks) =>
        (MkTableObj tq Logged (neMap (.colObj) cols) (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) (neToList cols)) (fillOf kind) (pagesFor kind), fks))
      (constraintsFor kind t tq)))))
  where
    columnsOf : TableOf s r -> NonEmpty (Column s r)
    columnsOf BaseTable = writtenColumns s r
    columnsOf (StoredTable _ _) = columns s r
    fillOf : TableOf s r -> TableFill
    fillOf BaseTable = Written
    fillOf (StoredTable reads sel) = FilledBy reads sel
    hasAccumulated : Bool
    hasAccumulated = any (\c => case columnRole s c of { Accumulated => True; _ => False }) (neToList (columns s r))
    pagesFor : TableOf s r -> PageFill
    pagesFor (StoredTable _ _) = hotPageFill
    pagesFor BaseTable = case definition s r of
      BaseMutable _ _ => hotPageFill
      _ => if hasAccumulated then hotPageFill else FullPages
    constraintsFor : TableOf s r -> IdentName -> QualIdent -> Outcome (List TableConstraint, List ForeignKeyObj)
    constraintsFor BaseTable t tq = constraintsOf s render r t tq
    constraintsFor (StoredTable _ _) _ _ = mapOutcome (\us => (us, [])) (traverseO (uniqueConstraint s r) (relationUniques s r))

-- Indexes -------------------------------------------------------------------------------------------------------------

-- A planned index, its columns by heading position; a key's index is the key constraint's own.
btree : SqlIdent -> QualIdent -> NonEmpty IndexKey -> Outcome IndexObj
btree n tq ks with ((neLength ks + length (the (List SqlIdent) []) <= 32)) proof p
  _ | True  = Done (MkIndexObj n tq (BtreeIndex NonUniqueIndex ks [] p) AllRows)
  _ | False = ice (Unadmitted (AdmittedWidth MIndex WholeInstallation))

-- An index's key columns, by name, each with whether it is stored descending (a key's index: none).
indexColumns : (s : CheckedSchema) -> (ix : Index s) -> NonEmpty (IdentName, Bool)
indexColumns s ix = neMap (\c => (columnName s c, elem c (descendingOf ix))) ix.indexCols

||| An index's name as CREATE INDEX spells it, the one plan advice names: a planned index's, or a key's index (its
||| primary key or UNIQUE constraint's, which PostgreSQL names its index after).
export
indexName : (s : CheckedSchema) -> Index s -> Outcome QualIdent
indexName s ix@(MkIndex r _ kind) =
  let q = declName (envOf s) r in
  andThen (schemaIdent s q.schema) (\l => andThen (user q.schema.schemaText) (\logical => andThen (user q.name.userNameText) (\t =>
    case kind of
      PrimaryKeyIndex => Done (spellIn (UserSchema l) (Derived PrimaryKeyName (OnUser t [])))
      UniqueKeyIndex u => mapOutcome (MkQualIdent (spell (UserSchema l))) (uniqueOf s r u)
      PartialKeyIndex k _ => mapOutcome (MkQualIdent (spell (UserSchema l))) (declaredKeyIdent s r k)
      PartialSumKeyIndex k _ _ => mapOutcome (MkQualIdent (spell (UserSchema l))) (declaredKeyIdent s r k)
      PlannedIndex _ _ =>
        let cols = neToList (indexColumns s ix) in
        case plannedIndexName (indexOn t cols) (definitionOf logical t cols) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q)))
      GinIndexKind GinTrigram _ =>
        let col = fst (neHead (indexColumns s ix)) in
        case plannedIndexName (OnUserTrgm t col) (trgmDefinitionOf logical t col) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q)))
      GinIndexKind GinSearch _ =>
        let col = fst (neHead (indexColumns s ix)) in
        case plannedIndexName (OnUserFts t col) (ftsDefinitionOf logical t col) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q)))
      SumFieldIndexKind tg fl _ =>
        let col = fst (neHead (indexColumns s ix)) in
        case contentIndexName (sumFieldDefinitionOf logical t col tg fl) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q))))))
  where
    -- what identifies a planned index: its logical layer, table and columns, each with its direction (stable across SET SCHEMA)
    definitionOf : IdentName -> IdentName -> List (IdentName, Bool) -> Bytes
    definitionOf l t cols =
      bytesFromUtf8 (identNameText l ++ "." ++ identNameText t ++ "("
        ++ concatMap (\(c, d) => identNameText c ++ (if d then " desc," else ",")) cols ++ ")")
    trgmDefinitionOf : IdentName -> IdentName -> IdentName -> Bytes
    trgmDefinitionOf l t col =
      bytesFromUtf8 (identNameText l ++ "." ++ identNameText t ++ "(" ++ identNameText col ++ " gin_trgm_ops)")
    ftsDefinitionOf : IdentName -> IdentName -> IdentName -> Bytes
    ftsDefinitionOf l t col =
      bytesFromUtf8 (identNameText l ++ "." ++ identNameText t ++ "(" ++ identNameText col ++ " gin)")
    sumFieldDefinitionOf : IdentName -> IdentName -> IdentName -> Name -> Name -> Bytes
    sumFieldDefinitionOf l t col tg fl =
      bytesFromUtf8 (identNameText l ++ "." ++ identNameText t ++ "(" ++ identNameText col ++ "." ++ tg.text ++ "." ++ fl.text ++ " sumfield)")

||| A unique index over a base relation's selected rows: CREATE UNIQUE INDEX <name> ON <table> (<keys>) WHERE <selection>,
||| named as its constraint (ConstraintName.uniqueIndexIdent), so a duplicate among the selected rows is 23505 under that name
||| and rows outside the selection may repeat its terms. Each term is either a plain column or an extracted sum-arm field
||| expression.
partialKeyIndex : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> SqlIdent
               -> (r : Decl (envOf s) KRelation) -> NonEmpty (KeyTerm s r) -> TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) r)
               -> Outcome IndexObj
partialKeyIndex s render n r terms sel =
  let q = declName (envOf s) r
      defRender = definitional render in
  andThen (schemaIdent s q.schema) (\l => andThen (user q.name.userNameText) (\t =>
  andThen (keyOf defRender terms.neHead) (\k0 =>
  andThen (traverseO (keyOf defRender) terms.neTail) (\ks =>
  andThen (tupleCheckSql render (heading (envOf s) r) sel) (\pred =>
    unique n (spellIn (UserSchema l) (UserRelation t)) (MkNonEmpty k0 ks) (Partial pred))))))
  where
    keyOf : CatalogRender (rosterOf (envOf s)) -> KeyTerm s r -> Outcome IndexKey
    keyOf _ (KeyCol c) = Done (KeyColumn (spell (UserColumn (columnName s c))) DefaultOpClass SortAsc)
    keyOf rd (KeySumField c tg fl) =
      mapOutcome (\e => KeyExpr e DefaultOpClass)
        (rd.catSums.sumField (columnType s c) (EUnqualCol (rd.catAttribute (Authored (columnName s c)))) tg fl)
    unique : SqlIdent -> QualIdent -> NonEmpty IndexKey -> IndexRows -> Outcome IndexObj
    unique n tq ks rows with ((neLength ks + length (the (List SqlIdent) []) <= 32)) proof p
      _ | True  = Done (MkIndexObj n tq (BtreeIndex UniqueIndex ks [] p) rows)
      _ | False = ice (Unadmitted (AdmittedWidth MIndex WholeInstallation))

-- Every partial unique index (Check.Catalogue's one enumeration of unique indexes, uniqueIndexesOf), relation by relation, each
-- relation's in declaration order.
partialKeyIndexes : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Outcome (List IndexObj)
partialKeyIndexes s render = mapOutcome concat (traverseO perRelation (declarations (envOf s) KRelation))
  where
    one : (r : Decl (envOf s) KRelation) -> UniqueIndex s r -> Outcome (List IndexObj)
    one r ix = case ix.rows of
      UniqueOverEvery => Done []
      UniqueOverSelected sel => andThen (uniqueIndexIdent s r ix) (\n => mapOutcome (\i => [i]) (partialKeyIndex s render n r ix.terms sel))
    perRelation : Decl (envOf s) KRelation -> Outcome (List IndexObj)
    perRelation r = mapOutcome concat (traverseO (one r) (uniqueIndexesOf s r))

-- A planned index's object; a key's index is its key constraint's own, no object of its own.
indexOf : (s : CheckedSchema) -> (CatalogRender (rosterOf (envOf s))) -> Index s -> Outcome (List IndexObj)
indexOf _ _ (MkIndex _ _ PrimaryKeyIndex) = Done []
indexOf _ _ (MkIndex _ _ (UniqueKeyIndex _)) = Done []
-- a partial key's index is created by partialKeyIndexes, every partial key's, whether it serves seeks or not
indexOf _ _ (MkIndex _ _ (PartialKeyIndex _ _)) = Done []
indexOf _ _ (MkIndex _ _ (PartialSumKeyIndex _ _ _)) = Done []
indexOf s _ ix@(MkIndex r _ (PlannedIndex _ _)) =
  let q = declName (envOf s) r in
  andThen (indexName s ix) (\n =>
  andThen (schemaIdent s q.schema) (\l => andThen (user q.name.userNameText) (\t =>
    mapOutcome (\i => [i])
      (btree n.name (spellIn (UserSchema l) (UserRelation t))
        (neMap (\(u, d) => KeyColumn (spell (UserColumn u)) DefaultOpClass (if d then SortDesc else SortAsc)) (indexColumns s ix))))))
indexOf s _ ix@(MkIndex r _ (GinIndexKind gk _)) =
  let q = declName (envOf s) r
      col = fst (neHead (indexColumns s ix))
      op = case gk of
        GinTrigram => GinTrgmOps
        GinSearch => DefaultOpClass in
  andThen (indexName s ix) (\n =>
  andThen (schemaIdent s q.schema) (\l => andThen (user q.name.userNameText) (\t =>
    Done [MkIndexObj n.name (spellIn (UserSchema l) (UserRelation t))
            (GinIndex (MkNonEmpty (KeyColumn (spell (UserColumn col)) op SortAsc) []) GinFastUpdateOff Refl) AllRows])))
indexOf s render ix@(MkIndex r (MkNonEmpty c _) (SumFieldIndexKind tg fl _)) =
  let q = declName (envOf s) r
      defRender = definitional render
      colSql = EUnqualCol (defRender.catAttribute (Authored (columnName s c))) in
  andThen (indexName s ix) (\n =>
  andThen (schemaIdent s q.schema) (\l => andThen (user q.name.userNameText) (\t =>
  andThen (defRender.catSums.sumField (columnType s c) colSql tg fl) (\fldExpr =>
  andThen (defRender.catSums.sumTagOf (columnType s c) tg) (\tagLit =>
    let pred = EBinOp OpEq (defRender.catSums.sumTag colSql) tagLit in
    Done [MkIndexObj n.name (spellIn (UserSchema l) (UserRelation t))
            (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyExpr fldExpr DefaultOpClass) []) [] Refl)
            (Partial pred)])))))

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

public export
record SchemaObjects where
  constructor MkSchemaObjects
  schemas     : List SqlIdent
  domains     : List DomainObj
  ||| The sums' cells (Logical.SumCell), each sum nested in an arm before the sum holding it: per sum its arms'
  ||| composites, its cell's composite, then its domain, which an outer arm's composite holds.
  sums        : List SumObject
  tables      : List TableObj
  foreignKeys : List ForeignKeyObj
  indexes     : List IndexObj

||| A relation's table as DDL spells it, routing its logical layer through `schemaOf`.
export
tableIdentOfWith : (SchemaName -> String) -> QualName -> Outcome QualIdent
tableIdentOfWith schemaOf q = andThen (user (schemaOf q.schema)) (\l => mapOutcome (\t => spellIn (UserSchema l) (UserRelation t)) (user q.name.userNameText))

||| A relation's table as DDL spells it.
export
tableIdentOf : QualName -> Outcome QualIdent
tableIdentOf = tableIdentOfWith schemaText

-- A relation's objects: a base relation's table and foreign keys; a stored derived relation's table, filled by its
-- planned definition (`fills`, by relation); a derived relation computed or elided has none.
relationObjects : (s : CheckedSchema) -> Codebook -> (CatalogRender (rosterOf (envOf s))) -> StoragePlan -> List PlannedFill
               -> Decl (envOf s) KRelation -> Outcome (List TableObj, List ForeignKeyObj)
relationObjects s cb render sp fills r = case definition s r of
  DerivedBody _ => case storageOf sp (declName (envOf s) r) of
    Found (Stored _)   => case findFirst (\f => f.relation == declName (envOf s) r) fills of
      Found f => andThen (traverseO (\q => andThen (schemaIdent s q.schema) (\l => mapOutcome (\t => spellIn (UserSchema l) (UserRelation t)) (user q.name.userNameText))) f.reads) (\reads =>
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
    (both (mapOutcome (\(es, rs) => es ++ rs) (both (enumDomainsWith (pgSchemaFor (envOf cs)) cb) (traverseO (domainOf cs render) (declarations (envOf cs) KRefinement)))) (andThen (sumCells render.sqlNames cs) (traverseO (sumObjects cs cb render))))

nubSql : List SqlIdent -> List SqlIdent -> List SqlIdent
nubSql _ [] = []
nubSql seen (x :: xs) = if elem x seen then nubSql seen xs else x :: nubSql (x :: seen) xs

||| Every DDL object of the schema itself, typed by kind, read from the checked catalogue and the installation's
||| codebook (its enumerations' domains, first among the domains); a construct not built yet is refused at its node.
export
schemaObjects : (cs : CheckedSchema) -> Codebook -> CatalogRender (rosterOf (envOf cs)) -> IndexPlan cs -> StoragePlan -> List PlannedFill
             -> Outcome SchemaObjects
schemaObjects cs cb render ip sp fills =
  let unbuiltO = gather (map (mapOutcome (const (the (List ()) []))) (unbuilt cs))
      schemasO = mapOutcome (nubSql []) (traverseO (\d => Done (spell (UserSchema (pgSchemaOf (envOf cs) d)))) (declarations (envOf cs) KLayer))
      relsO = traverseO (relationObjects cs cb render sp fills) (declarations (envOf cs) KRelation) in
  andThen (both unbuiltO (both schemasO (both (typeObjects cs cb render) relsO))) (\(_, schs, types, rels) =>
  andThen (fillsAfterReads (concatMap fst rels)) (\tables =>
  mapOutcome (\(ixs, pks) => MkSchemaObjects schs types.domains types.sums tables (concatMap snd rels) (concat ixs ++ pks))
    (both (traverseO (indexOf cs render) ip.indexes) (partialKeyIndexes cs render))))
  where
    -- the tables in their order, each table a fill fills created after every table its fill reads (a stored relation
    -- read over another's table): definitions are stratified, so a round always takes one, a stuck round the engine's bug
    fillsAfterReads : List TableObj -> Outcome (List TableObj)
    fillsAfterReads ts =
      let tableSet : TotalMap QualIdent ()
          tableSet = foldl (\m, u => insertMap u.name () m) emptyMap ts
          keyed = map (\t => (t, reads tableSet t)) ts in
      rounds (length ts) emptyMap keyed
      where
        reads : TotalMap QualIdent () -> TableObj -> List QualIdent
        reads tset t = case t.fill of
          FilledBy rs _ => filter (\q => memberMap q tset) rs
          Written => []
        rounds : Nat -> TotalMap QualIdent () -> List (TableObj, List QualIdent) -> Outcome (List TableObj)
        rounds _ _ [] = Done []
        rounds Z _ _ = ice (FuelRanOut FuelDerivedDepth)
        rounds (S k) done rest = case partition (\(_, rs) => all (\q => memberMap q done) rs) rest of
          ([], _) => ice (FuelRanOut FuelDerivedDepth)
          (now, later) =>
            let done' = foldl (\m, (t, _) => insertMap t.name () m) done now in
            mapOutcome (map fst now ++) (rounds k done' later)

------------------------------------------------------------------------------------------------------------------------
-- Clocks

-- One clock's head and stamp function, as the clock's stamped columns and their writers state them.
record ClockPlan where
  constructor MkClockPlan
  key : ClockKey
  keyColumns : NonEmpty (IdentName, SqlType)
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
foundingNames : (cs : CheckedSchema) -> Decl (envOf cs) KLockGroup -> Lookup (IdentName, IdentName)
foundingNames cs g = case identName (schemaText (declName (envOf cs) g).schema) of
  IsIdentName l => Found (l, declIdent (envOf cs) g)
  NotIdentName _ => Missing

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
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) [] Written FullPages) :: grants) (keyShape (MkNonEmpty k0 ks))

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
      Missing => ice (Missed (LookupMember MKey WholeInstallation))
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
      Done (DbTable (MkTableObj headQ Logged cols (spell (ClockHeadKey p.key), shape) [] Written hotPageFill) :: grants ++ usage ++ [DbFunction fn])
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
