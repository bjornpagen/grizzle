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
import Grizzle.Schema.Env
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
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Object
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.TupleCheck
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
userAt : JsonPath -> String -> Outcome UserName
userAt p s = case userName s of
  IsUserName u                         => Done u
  NotUserName _ (NameTooManyBytes _)   => refuseAt p (NameTooLong s)
  NotUserName _ f                      => refuseAt p (NotAUserName s f)

-- A name refused at its own declaration if Name cannot spell it: reaching DDL unspellable is an internal error.
user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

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

-- A natural is an int8 of at least 0: VALUE >= 0.
naturalFloor : CheckPred
naturalFloor = PredCheck (EBinOp OpGte EDomainValue (ELit (LitInt 0)))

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
resolveBase : JsonPath -> ScalarTy -> TypeFacts -> Outcome Resolved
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
  TyRange o => plain (rangeBuiltin (rangeBaseOf o))
  TyVector d _ => Done (MkResolved (Sql.Ast.TyVector d) [] FromAttributeType)
  TySearch _ => notYet p TextSearchTyped
  TySum _ => notYet p SumTypedValue
  TyEnum _ _ => notYet p EnumerationTypedValue
  TySet _ => notYet p SetTypedValue
  t => notYet p (ScalarTypeStored (spellTy t))
  where
    plain : BuiltinType -> Outcome Resolved
    plain b = Done (MkResolved (TyBuiltin b) [] FromAttributeType)

refinementQual : String -> String -> Outcome QualIdent
refinementQual layer name = andThen (user layer) (\l => mapOutcome (\u => spellIn (UserSchema l) (UserRelation u)) (user name))

-- What a refinement's predicate states: nothing for one of every value, else its CHECK over VALUE, tagged `predicate`.
predicateChecks : {s : CheckedSchema} -> CatalogRender -> (d : Decl s DeclRefinement) -> Outcome (List (String, CheckPred))
predicateChecks render d = case refinementCheck d of
  ValuesUnchecked => Done []
  ValuesChecked tc _ => mapOutcome (\e => [("predicate", PredCheck e)])
                            (tupleCheckSqlOver render (valueHeading (refinementBaseTy d)) (const EDomainValue) tc)

-- A refinement's checks: its base's, then its predicate's.
refinementResolved : {s : CheckedSchema} -> CatalogRender -> Decl s DeclRefinement -> Outcome Resolved
refinementResolved render d = andThen (resolveBase (declAt d ++ [AtKey "base"]) (refinementBaseTy d) (refinementFacts d)) (\res =>
  mapOutcome (\cs => { checks := res.checks ++ cs } res) (predicateChecks render d))

-- A column's type. A refinement resolves through its declaration, its checks named for the refinement; if the
-- refinement is not built (domainOf refuses it at its own node) the column adds no refusal of its own, so each fault
-- is reported once.
resolve : {s : CheckedSchema} -> Codebook -> CatalogRender -> JsonPath -> ScalarTy -> TypeFacts -> Outcome Resolved
resolve _ render p (TyRefinement q) _ = case lookupDecl s DeclRefinement q.name of
  Found d => case refinementResolved render d of
    Done res => mapOutcome (\qi => { origin := FromRefinement qi } res) (refinementQual (schemaText q.schema) q.name)
    Internal e => Internal e
    _ => Done (MkResolved (TyBuiltin TText) [] FromAttributeType)
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRefinement q)))
resolve _ render p (TyRange (OverRefined q rb)) _ = case lookupDecl s DeclRefinement q.name of
  Found d => let b = rangeBuiltin rb in
    andThen (rangeChecks b (refinementCheck d)) (\cs =>
    mapOutcome (\qi => MkResolved (TyBuiltin b) cs (FromRefinement qi)) (refinementQual (schemaText q.schema) q.name))
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRefinement q)))
  where
    -- An interval bound as the range of its base it states, in PostgreSQL's range input syntax.
    boundText : IntervalBound -> String
    boundText (AtLeast c) = "[" ++ c ++ ",)"
    boundText (Above c) = "(" ++ c ++ ",)"
    boundText (AtMost c) = "(," ++ c ++ "]"
    boundText (Below c) = "(," ++ c ++ ")"
    boundText (Exactly c) = "[" ++ c ++ "," ++ c ++ "]"

    within : BuiltinType -> IntervalBound -> Outcome (SqlExpr 0 NotNull)
    within b x = case typedLit (TyBuiltin b) (boundText x) of
      IsTextLit l => Done (EBinOp OpContainedBy EDomainValue (ELit l))
      TextHasNul => ice (Unadmitted (AdmittedNul (SubjectDecl (MkDeclPath DeclRefinement q))))

    -- A range of the refinement holds only its values: it lies within each bound its interval states (an empty range
    -- lies within every one). A predicate that is no interval the catalogue refused at the range.
    rangeChecks : BuiltinType -> RefinementCheck base -> Outcome (List (String, CheckPred))
    rangeChecks _ ValuesUnchecked = Done []
    rangeChecks b (ValuesChecked _ (IsInterval (MkNonEmpty x xs))) =
      andThen (within b x) (\w => mapOutcome (\ws => [("predicate", PredCheck (foldl (EBinOp OpAnd) w ws))]) (traverseO (within b) xs))
    rangeChecks _ (ValuesChecked _ NotInterval) = ice (Unproduced ShapeRowPredicate (SubjectDecl (MkDeclPath DeclRefinement q)))
resolve cb _ p (TyEnum q _) facts =
  andThen (refinementQual (schemaText q.schema) q.name) (\qi => case facts of
    SomeHandles hs => mapOutcome (\codes => MkResolved (TyNamed qi) [("only", onlyCodes codes)] FromAttributeType)
                        (traverseO (codeIn q) (neToList hs))
    _ => Done (MkResolved (TyNamed qi) [] FromAttributeType))
  where
    -- A handle's code in its enumeration's codes; the checker admits only declared handles, and the codebook holds
    -- every declared one live, so a miss is an internal error.
    codeIn : QualName -> String -> Outcome Nat
    codeIn q h = case enumCodeOf cb q h of
      Found c => Done c
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
    -- The column admits exactly the codes of its handles, beside its domain's live codes.
    onlyCodes : List Nat -> CheckPred
    onlyCodes cs = PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) (map (\c => ELit (LitInt (natToInteger c))) cs)))
resolve _ render _ t@(TySum _) _ = Done (MkResolved (sqlTypeOf render.sqlNames t) [] FromAttributeType)
resolve _ _ p t facts = resolveBase p t facts

-- Domains -------------------------------------------------------------------------------------------------------------

domainOf : {s : CheckedSchema} -> CatalogRender -> Decl s DeclRefinement -> Outcome DomainObj
domainOf render d =
  let p = declAt d
      q = declName d
  in
    (andThen (userAt (p ++ [AtKey "name"]) q.name) (\u => andThen (refinementResolved render d) (\res =>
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
sumObjects : {s : CheckedSchema} -> Codebook -> CatalogRender -> SumCell -> Outcome (List CompositeObj, CompositeObj, DomainObj)
sumObjects cb render c =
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

    slotOf : ArmSlot -> SqlExpr 0 NotNull
    slotOf sl = EFieldAccess EDomainValue sl.slot

    empty : ArmSlot -> SqlExpr 0 NotNull
    empty sl = EBinOp OpEq (slotOf sl) (EArray (TyNamed sl.composite) [])

    fieldAt : ArmSlot -> Nat -> SqlExpr 0 NotNull
    fieldAt sl i = EFieldAccess (ESumArm EDomainValue sl.slot) (cellColumn i)

    -- A field's base type and its checks, as a stored column of its type has them.
    fieldResolved : Typed -> Outcome Resolved
    fieldResolved t = resolve {s} cb render at t.ty t.facts

    armComposite : ArmSlot -> Outcome CompositeObj
    armComposite sl =
      andThen (gatherAll (\(i, (_, t)) => mapOutcome (\r => MkCompositeField (cellColumn i) r.base) (fieldResolved t))
                 (numbered (neToList sl.fields))) (\fs => case fs of
        [] => ice (WasEmpty (EmptyOf MArm) (SubjectDecl (MkDeclPath DeclSum c.sum)))
        (f :: rest) => Done (MkCompositeObj sl.composite (MkNonEmpty f rest)))

    conj : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    conj x xs = foldl (EBinOp OpAnd) x xs

    armWhen : ArmCell -> Outcome (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
    armWhen (Fieldless t) = Done (tagSql c t, conj (ELit (LitBool True)) (map empty (slots c)))
    armWhen (Slotted t own) =
      let tag = tagSql c t in
      andThen (gatherAll (\(i, (_, t)) => mapOutcome (\r => map (checkExpr (fieldAt own i) . snd) r.checks) (fieldResolved t))
                 (numbered (neToList own.fields))) (\checks =>
        let fields = map (\(i, _) => fieldAt own i) (numbered (neToList own.fields))
            one = EBinOp OpEq (EFnCall (Catalog FnCardinality) [slotOf own]) (ELit (LitInt 1))
            noNulls = EBinOp OpEq (EFnCall (Catalog FnNumNulls) fields) (ELit (LitInt 0))
            others = map empty (filter (\sl => sl.slot /= own.slot) (slots c)) in
        Done (tag, conj one (noNulls :: concat checks ++ others))))

-- Tables --------------------------------------------------------------------------------------------------------------

temporalShape : List SqlIdent -> SqlIdent -> Outcome KeyShape
temporalShape cs p with ((S (length cs) <= 32)) proof prf
  _ | True  = Done (TemporalKey cs p prf)
  _ | False = ice (Unadmitted (AdmittedWidth MOverlapKey WholeInstallation))

keyShape : List SqlIdent -> Outcome KeyShape
keyShape [] = ice (WasEmpty (EmptyOf MColumn) WholeInstallation)
keyShape (c :: cs) with ((neLength (MkNonEmpty c cs) <= 32)) proof p
  _ | True  = Done (PlainKey (MkNonEmpty c cs) p)
  _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))

record TableColumn where
  constructor MkTableColumn
  colObj    : ColumnObj
  colChecks : List TableConstraint

-- How a column is filled: by its writer, or generated from its computed term (the check's, Ddl.Computed spells it).
filling : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> CatalogRender -> JsonPath -> (c : Column s r)
       -> ColumnRole s r t -> Outcome ColumnFill
filling _ _ _ ByCaller = Done Supplied
filling _ _ _ AtTransactionTime = Done Supplied
filling render p c (Computed _) = case computedColumnSql render c of
  Found o => mapOutcome GeneratedStored o
  Missing => ice (Missed (LookupMember MTerm (SubjectDecl (declPath r))))
filling _ p _ (Position _) = notYet p PositionAttributeStored
filling _ _ _ Accumulated = Done Supplied
filling _ _ _ (ClockStamp _) = Done Supplied
filling _ _ c Maintained = ice (Unproduced ShapeMaintainedBase (SubjectDecl (declPath r)))
filling _ _ c ReadFromPublisher = ice (Unproduced ShapeImportedColumn (SubjectDecl (declPath r)))

columnOf : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> Codebook -> CatalogRender -> UserName -> (c : Column s r) -> Outcome TableColumn
columnOf cb render t c =
  let p = declAt r ++ [AtKey "definition", AtKey "attributes"] in
  andThen (Done (columnName c)) (\cu => andThen (resolve {s} cb render p (columnType c) (columnFacts c)) (\res =>
    let col = spell (UserColumn cu)
        nn  = notNullIdent t cu in
    andThen (traverseO (\(tag, pr) => mapOutcome (\g => ColumnCheck (columnCheckIdent t cu g) col res.origin pr) (user tag)) res.checks) (\cks =>
    mapOutcome (\fill => MkTableColumn (StoredColumn col res.base nn fill) cks) (filling render p c (columnRole c)))))

pairsShape : List (SqlIdent, SqlIdent) -> OnDelete -> Outcome RefShape
pairsShape [] _ = ice (WasEmpty (EmptyOf MColumn) WholeInstallation)
pairsShape (x :: xs) act with ((neLength (MkNonEmpty x xs) <= 32)) proof p
  _ | True  = Done (PlainRef (MkNonEmpty x xs) p act)
  _ | False = ice (Unadmitted (AdmittedWidth MInclusion WholeInstallation))

columnIdents : NonEmpty (Column s r) -> Outcome (List SqlIdent)
columnIdents cs = traverseO (\c => mapOutcome (spell . UserColumn) (Done (columnName c))) (neToList cs)

-- A UNIQUE constraint beside the primary key (the catalogue's relationUniques: a declared key needing its own index,
-- or a target a foreign key references).
uniqueConstraint : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> UniqueEntry (Column s r) (Decl s DeclConstraint)
                -> Outcome TableConstraint
uniqueConstraint r u =
  andThen (columnIdents u.columns) (\cols => andThen (keyShape cols) (\shape =>
  mapOutcome (\n => UniqueKey n shape) (uniqueOf r u)))

-- A native inclusion onto a key: one NOT DEFERRABLE FOREIGN KEY named from its inclusion dependency, so two
-- dependencies over one column list are two constraints. One checked at commit (onto a non-key target, which
-- PostgreSQL refuses as a foreign key, 42830) is no object: the writes that can break it probe it at commit
-- (Plan.Catalogue's commit-time probes). A set-wise inclusion is no object either.
-- What deleting a referenced row does, as the foreign key states it.
onDelete : InclusionAction -> OnDelete
onDelete RestrictChildren = NoAction
onDelete CascadeChildren = Cascade

foreignKeysOf : {s : CheckedSchema} -> UserName -> QualIdent -> CheckedInclusion s -> Outcome (List ForeignKeyObj)
foreignKeysOf _ _ (SetWise _) = Done []
foreignKeysOf t tq (NativeInclusion i) = case nativeEnforcement i of
  AtCommit => Done []
  Immediate _ =>
    let parent = declName (nativeParent i) in
    andThen (traverseO (\pr => andThen (Done (columnName pr.childColumn)) (\cu =>
               mapOutcome (\pu => (spell (UserColumn cu), spell (UserColumn pu))) (Done (columnName pr.parentColumn))))
               (neToList (nativePairs i))) (\ps =>
    andThen (user (schemaText parent.schema)) (\psch => andThen (user parent.name) (\pn =>
    andThen (user (declName (nativePath i)).name) (\kn =>
    andThen (pairsShape ps (onDelete (nativeAction i))) (\shape =>
      Done [MkForeignKeyObj (foreignKeyIdent t kn) tq (spellIn (UserSchema psch) (UserRelation pn)) shape])))))

-- The relation's UNIQUE constraints beside its primary key, its tuple CHECKs, and its foreign keys to its parents.
constraintsOf : {s : CheckedSchema} -> TupleChecks -> (r : Decl s DeclRelation) -> UserName -> QualIdent
             -> Outcome (List TableConstraint, List ForeignKeyObj)
constraintsOf tc r t tq =
  andThen (traverseO (uniqueConstraint r) (relationUniques r)) (\us =>
  andThen (traverseO overlapConstraint (overlapKeys r)) (\os =>
  andThen (traverseO tupleCheck (tupleConstraints r)) (\cks =>
  mapOutcome (\fks => (us ++ os ++ cks, concat fks)) (traverseO (foreignKeysOf t tq) (inclusionsOut r)))))
  where
    -- A key whose last term is an overlap: UNIQUE (<equality columns>, <range> WITHOUT OVERLAPS), its GiST index
    -- named by its constraint.
    overlapConstraint : OverlapKeyEntry s r -> Outcome TableConstraint
    overlapConstraint k =
      andThen (columnIdents k.equal) (\cs =>
      andThen (mapOutcome (spell . UserColumn) (Done (columnName k.period))) (\p =>
      andThen (temporalShape cs p) (\shape =>
      mapOutcome (\n => UniqueKey n shape) (overlapKeyIdent r k))))

    tupleCheck : (Decl s DeclConstraint, a) -> Outcome TableConstraint
    tupleCheck (k, _) = case lookupMap (declKey (declPath k)) tc of
      Found sql => mapOutcome (\kn => RowCheck (tupleCheckIdent t kn) sql) (user (declName k).name)
      Missing => ice (Missed (LookupMember MTerm (SubjectDecl (declPath k))))

-- A base relation's table and foreign keys, its columns in the author's order (writtenColumns).
baseTable : {s : CheckedSchema} -> Codebook -> CatalogRender -> TupleChecks -> (r : Decl s DeclRelation) -> Outcome (TableObj, List ForeignKeyObj)
baseTable cb render tc r =
  let q = declName r
      p = declAt r in
  andThen (user (schemaText q.schema)) (\l => andThen (userAt (p ++ [AtKey "name"]) q.name) (\t =>
    let tq = spellIn (UserSchema l) (UserRelation t) in
    andThen (gatherAll (columnOf cb render t) (neToList (writtenColumns r))) (\cols =>
    andThen (case map (.colObj) cols of { [] => ice (WasEmpty (EmptyOf MAttribute) (SubjectRelation q)); (c :: cs) => Done (MkNonEmpty c cs) }) (\objs =>
    andThen (columnIdents (primaryKey r)) (\pkCols => andThen (keyShape pkCols) (\pkShape =>
    mapOutcome (\(keys, fks) =>
        (MkTableObj tq Logged objs (primaryKeyIdent t, pkShape) (keys ++ concatMap (.colChecks) cols), fks))
      (constraintsOf tc r t tq)))))))

-- Indexes -------------------------------------------------------------------------------------------------------------

-- A planned index, its columns by heading position; a key's index is the key constraint's own.
btree : SqlIdent -> QualIdent -> List IndexKey -> Outcome IndexObj
btree _ _ [] = ice (WasEmpty (EmptyOf MColumn) WholeInstallation)
btree n tq (k :: ks) with ((neLength (MkNonEmpty k ks) + length (the (List SqlIdent) []) <= 32)) proof p
  _ | True  = Done (MkIndexObj n tq (BtreeIndex NonUniqueIndex (MkNonEmpty k ks) [] p) AllRows)
  _ | False = ice (Unadmitted (AdmittedWidth MIndex WholeInstallation))

-- Whether each of an index's columns is stored descending, in its column order.
flags : Index -> List Bool
flags ix = map (\c => elem c (descendingOf ix)) (neToList ix.indexCols)

-- An index's key columns, by name, from their heading positions.
indexColumns : CheckedSchema -> Index -> Outcome (List UserName)
indexColumns cs (MkIndex q positions _) =
  let names = case lookupDecl cs DeclRelation q.name of
                Found r => map attributeName (attributes (heading r))
                Missing => [] in
  traverseO (\i => case indexList (cast i) names of { Found n => Done n; Missing => ice (PastItsEnd MColumn (SubjectRelation q)) }) (neToList positions)

||| An index's name as CREATE INDEX spells it, the one plan advice names: a planned index's, or a key's index (its
||| primary key or UNIQUE constraint's, which PostgreSQL names its index after).
export
indexName : CheckedSchema -> Index -> Outcome QualIdent
indexName cs ix@(MkIndex q cols kind) =
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    case kind of
      KeyIndex => case lookupDecl cs DeclRelation q.name of
        Found r =>
          if map (cast . columnPos) (neToList (primaryKey r)) == neToList cols
            then Done (spellIn (UserSchema l) (Derived PrimaryKeyName (OnUser t [])))
            else case findFirst (\u => map (cast . columnPos) (neToList u.columns) == neToList cols) (relationUniques r) of
              Found u => mapOutcome (MkQualIdent (spell (UserSchema l))) (uniqueOf r u)
              Missing => ice (Missed (LookupMember MUnique (SubjectRelation q)))
        Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
      PlannedIndex _ _ => andThen (indexColumns cs ix) (\us =>
        let cols = zip us (flags ix) in
        case plannedIndexName (indexOn t cols) (definitionOf l t cols) of
          Found n => Done (spellIn (UserSchema l) (plannedObj n))
          Missing => ice (Unadmitted (AdmittedWidth MIndex (SubjectRelation q))))))
  where
    -- what identifies a planned index: its table and its columns, each with its direction
    definitionOf : UserName -> UserName -> List (UserName, Bool) -> Bytes
    definitionOf l t cols =
      bytesFromUtf8 (userNameText l ++ "." ++ userNameText t ++ "("
        ++ concatMap (\(c, d) => userNameText c ++ (if d then " desc," else ",")) cols ++ ")")


indexOf : CheckedSchema -> Index -> Outcome (List IndexObj)
indexOf _ (MkIndex _ _ KeyIndex) = Done []
indexOf cs ix@(MkIndex q _ (PlannedIndex _ _)) =
  andThen (indexColumns cs ix) (\us => andThen (indexName cs ix) (\n =>
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    mapOutcome (\i => [i])
      (btree n.name (spellIn (UserSchema l) (UserRelation t))
        (map (\(u, d) => KeyColumn (spell (UserColumn u)) DefaultOpClass (if d then SortDesc else SortAsc)) (zip us (flags ix))))))))

-- The schema's objects ------------------------------------------------------------------------------------------------

public export
record SchemaObjects where
  constructor MkSchemaObjects
  schemas     : List SqlIdent
  domains     : List DomainObj
  ||| The sums' cells (Logical.SumCell): each arm's composite, then each cell's composite, then each sum's domain.
  composites  : List CompositeObj
  sumDomains  : List DomainObj
  tables      : List TableObj
  foreignKeys : List ForeignKeyObj
  indexes     : List IndexObj

-- A relation's objects: a base relation's table and foreign keys; a derived relation computed or elided has none (a
-- computed one's view comes from lowering).
relationObjects : {s : CheckedSchema} -> Codebook -> CatalogRender -> TupleChecks -> StoragePlan -> Decl s DeclRelation
               -> Outcome (List TableObj, List ForeignKeyObj)
relationObjects cb render tc sp r = case definition r of
  DerivedBody _ => case storageOf sp (declName r) of
    Found (Stored _)   => notYet (declAt r) StoredDerivedRelation
    Found (Computed _) => Done ([], [])
    Found (Elided _)   => Done ([], [])
    Missing            => ice (Disagreed StorageUndecided (SubjectDecl (declPath r)))
  -- an imported relation is its publisher's: this installation creates none of its objects (the bundle's barrier
  -- views read it)
  ImportedFrom _ => Done ([], [])
  _ => mapOutcome (\(t, fks) => ([t], fks)) (baseTable cb render tc r)

-- What the catalogue declares that this module does not build yet, refused at its node.
unbuilt : CheckedSchema -> List (Outcome ())
unbuilt s =
  map (\d => notYet (declAt d) DeclaredFunctionStored) (declarations s DeclFunction)

||| Every DDL object of the schema itself, typed by kind, read from the checked catalogue and the installation's
||| codebook (its enumerations' domains, first among the domains); a construct not built yet is refused at its node.
export
schemaObjects : CheckedSchema -> Codebook -> CatalogRender -> TupleChecks -> IndexPlan -> StoragePlan -> Outcome SchemaObjects
schemaObjects cs cb render tc ip sp =
  let unbuiltO = gather (map (mapOutcome (const (the (List ()) []))) (unbuilt cs))
      schemasO = traverseO (\d => mapOutcome (spell . UserSchema) (userAt (declAt d ++ [AtKey "name"]) (declName d).name)) (declarations cs DeclSchema)
      domainsO = mapOutcome (\(es, rs) => es ++ rs) (both (enumDomains cb) (traverseO (domainOf render) (declarations cs DeclRefinement)))
      relsO = traverseO (relationObjects cb render tc sp) (declarations cs DeclRelation)
      sumsO = andThen (sumCells render.sqlNames cs) (traverseO (sumObjects {s = cs} cb render)) in
  andThen (both unbuiltO (both schemasO (both domainsO (both sumsO relsO)))) (\(_, schs, ds, sums, rels) =>
  mapOutcome (\ixs => MkSchemaObjects schs ds (concatMap (\(as, _, _) => as) sums ++ map (\(_, cell, _) => cell) sums)
                        (map (\(_, _, d) => d) sums) (concatMap fst rels) (concatMap snd rels) (concat ixs))
    (traverseO (indexOf cs) ip.indexes))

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
writeOnceMembers : (cs : CheckedSchema) -> Decl cs DeclLockGroup -> List (r : Decl cs DeclRelation ** NonEmpty (Column cs r))
writeOnceMembers cs g = concatMap member (declarations cs DeclRelation)
  where
    member : (r : Decl cs DeclRelation) -> List (r : Decl cs DeclRelation ** NonEmpty (Column cs r))
    member r = case definition r of
      BaseInsertOnly (ClockedUnder g' lead) => if declName g' == declName g then [(r ** lead)] else []
      _ => []

||| The write-once lock groups (v1's sealed units) that hold a member.
export
writeOnceGroups : (cs : CheckedSchema) -> List (Decl cs DeclLockGroup)
writeOnceGroups cs = filter founded (declarations cs DeclLockGroup)
  where
    founded : Decl cs DeclLockGroup -> Bool
    founded g = case lockGroupFirstInsert g of
      FirstInsertWriteOnce => not (null (writeOnceMembers cs g))
      FirstInsertAny => False

||| A write-once lock group's founding table's layer and group, as the internals schema names it.
export
foundingNames : Decl cs DeclLockGroup -> Lookup (UserName, UserName)
foundingNames g = case (userName (schemaText (declName g).schema), userName (declName g).name) of
  (IsUserName l, IsUserName n) => Found (l, n)
  _ => Missing

||| A founding table's key columns: its group's first member's lead columns by name, every other member's key landing
||| there position by position (the checker types every member's lead as the group's key).
export
foundingKeyColumns : (cs : CheckedSchema) -> Decl cs DeclLockGroup -> Lookup (NonEmpty SqlIdent)
foundingKeyColumns cs g = case writeOnceMembers cs g of
  (_ ** lead) :: _ => Found (neMap (\c => spell (UserColumn (columnName c))) lead)
  [] => Missing

||| The founding table of every write-once lock group (v1's sealed unit: every member row at a key is written by the
||| transaction that founded the key, and never changed): its group's key, as its members' lead columns state it, and
||| the transaction that founded each key (XactColumn), one row per key, its primary key on the key. A member's write
||| inserts the keys it writes at (ON CONFLICT DO NOTHING) and is refused where one holds another transaction (23503,
||| under the primary key's name: Lower.Program). Its members' writer roles may read and insert it, and use the
||| internals schema.
export
foundingObjects : (cs : CheckedSchema) -> SqlNames -> CatalogRender -> (authority : List (DbObject lockEv))
               -> Outcome (List (DbObject lockEv))
foundingObjects cs names render authority = mapOutcome concat (gatherAll objectsOf (writeOnceGroups cs))
  where
    writersOn : Decl cs DeclRelation -> List (RoleRef WriterRole)
    writersOn r = concatMap writer authority
      where
        writer : DbObject lockEv -> List (RoleRef WriterRole)
        writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == render.catTable (declName r) then [w] else []
        writer _ = []

    keyShapeOf : NonEmpty SqlIdent -> Outcome KeyShape
    keyShapeOf cols with ((neLength cols <= 32)) proof p
      _ | True = Done (PlainKey cols p)
      _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))

    objectsOf : Decl cs DeclLockGroup -> Outcome (List (DbObject lockEv))
    objectsOf g = case (foundingNames g, writeOnceMembers cs g, foundingKeyColumns cs g) of
      (Found (l, n), (r ** lead) :: more, Found (MkNonEmpty k0 ks)) =>
        let q = spellIn (InternalsSchema names.root) (Founding l n)
            founder = spell (Fixed XactColumn)
            keyCols = neMap (\c => StoredColumn (spell (UserColumn (columnName c))) (sqlTypeOf names (columnType c))
                                     (spell (FoundingNotNull l n (FoundingKeyColumn (columnName c)))) Supplied) lead
            cols = MkNonEmpty (neHead keyCols) (neTail keyCols ++ [XactColumn founder (spell (FoundingNotNull l n FoundingFounderColumn))])
            writers = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (\(m ** _) => writersOn m) ((r ** lead) :: more))
            grants = concatMap (\w => map (\c => DbGrant WriterRole (GrantSelect q c w)) (k0 :: ks ++ [founder])
                                      ++ map (\c => DbGrant WriterRole (GrantInsert WriterWrites q c w)) (k0 :: ks ++ [founder])
                                      ++ [DbGrant WriterRole (GrantUsage (spell (InternalsSchema names.root)) w)]) writers in
        mapOutcome (\shape => DbTable (MkTableObj q Logged cols (spell (FoundingKey l n), shape) []) :: grants) (keyShapeOf (MkNonEmpty k0 ks))
      (_, [], _) => Done []
      _ => ice (Missed (LookupDecl (MkDeclPath DeclLockGroup (declName g))))

||| The objects of every clock of the installation (Check.Schema.Stamp's heads): its head table in the internals schema
||| (the clock's key, the last stamp taken there and the transaction that took it; its primary key on the clock's key),
||| the internals role's privileges on it, and its stamp function: SECURITY DEFINER of the internals role, VOLATILE SQL,
||| `stamp(t, key...)` inserting the key's head at the transaction time `t` in microseconds or, where the key holds a
||| head, setting it to greatest(t in microseconds, head + 1) unless this transaction set it (then keeping it, so a
||| call's every statement stamps alike), and returning it; the head's row lock serializes the key's writers until
||| commit. EXECUTE on it, and USAGE on the internals schema, to the writer roles of the clock's stamped relations
||| (`authority`'s INSERT grants name them).
export
clockObjects : (cs : CheckedSchema) -> SqlNames -> CatalogRender -> RoleRef InternalsRole -> (authority : List (DbObject ev))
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
        table = render.catTable (declName (stampRelation st))
        writer : DbObject ev -> List (RoleRef WriterRole)
        writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == table then [w] else []
        writer _ = []

    planOf : List (Stamped cs) -> (clk : Clock cs ** ClockHead cs clk) -> Outcome ClockPlan
    planOf sts (clk ** h) = case clockKeyOf (clockNameOf clk) of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (MkQualName (MkSchemaName "") ""))))
      Found k => case filter (\st => keyOfStamp st == Found k) sts of
        [] => ice (Unproduced ShapeMaintainedBase WholeInstallation)
        (st :: more) =>
          let cols = map (\c => Check.Catalogue.columnName c) (neToList (stampKey st)) in
          case zip cols (map (sqlTypeOf names) (neToList (headKeyTypes h))) of
            (c :: cs') => Done (MkClockPlan k (MkNonEmpty c cs')
                                 (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writersOn (st :: more))))
            [] => ice (Unproduced ShapeMaintainedBase WholeInstallation)

    keyShapeOf : NonEmpty SqlIdent -> Outcome KeyShape
    keyShapeOf cols with ((neLength cols <= 32)) proof p
      _ | True = Done (PlainKey cols p)
      _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))

    stampFunction : ClockPlan -> QualIdent -> SqlIdent -> SqlIdent -> SqlIdent -> List SqlIdent -> Outcome FunctionObj
    stampFunction p headQ headC xactC k0 ks =
      let params = MkFnParam (spell (ParamName 0)) (TyBuiltin TTimestamptz)
                     :: map (\(i, (_, ty)) => MkFnParam (spell (ParamName (cast (S i)))) ty) (zip (rangeFrom 0 (neLength p.keyColumns)) (neToList p.keyColumns))
          h = spell (Alias 1)
          xact : SqlExpr 0 NotNull
          xact = EFnCall (Catalog FnPgCurrentXactId) []
          now : SqlExpr 0 NotNull
          now = scalarSql names (FnTime (Epoch ResolutionMicros)) (the (Vect 1 (SqlExpr 0 NotNull)) [EVar (spell (ParamName 0))])
          values = (EVar (spell (ParamName 1)) ::: (map (\(i, _) => EVar (spell (ParamName (cast (2 + i))))) (zip (rangeFrom 0 (length ks)) ks)
                    ++ [now, xact]))
          advanced = ECase ((EBinOp OpEq (ECol h xactC) xact, ECol h headC) ::: [])
                       (EFnCall (Catalog FnGreatest) [EExcluded headC, EBinOp OpAdd (ECol h headC) (ELit (LitInt 1))])
          body = BodyInsert (MkInsertStmt [] (Named headQ) h (k0 ::: (ks ++ [headC, xactC])) (InsertValues (values ::: []))
                   (ConflictUpdate (ConflictCols (k0 ::: ks)) (MkSetAssign headC advanced ::: [MkSetAssign xactC xact]) NoWhere)
                   (ReturningRows (SelectExpr (ECol h headC) DerivedLabel ::: []))) in
      minted params body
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
      andThen (keyShapeOf keyIdents) $ \shape =>
      andThen (stampFunction p headQ headC xactC (spell (UserColumn k0)) (map (spell . UserColumn) ks)) $ \fn =>
      Done (DbTable (MkTableObj headQ Logged cols (spell (ClockHeadKey p.key), shape) []) :: grants ++ usage ++ [DbFunction fn])
      where
        appendList : NonEmpty a -> List a -> NonEmpty a
        appendList (MkNonEmpty x xs) ys = MkNonEmpty x (xs ++ ys)
