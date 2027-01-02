||| The lowering of an installation's planned programs to the generated module's programs (Emit.Codecs' ProgramSpec)
||| and of its schema to its DDL: what Emit.Js and Emit.Dts print and what `grizzle migrate` installs, from the
||| pipeline's verified values alone (the checked schema, the logical set, the planner's PlannedCatalogue).
|||
||| The planner (Plan.Catalogue) optimizes, orders and plans every proved read against the installation's one index
||| plan; this module gives it the lowering's spellings (`spellingOf`: the catalogue's names, each read's parameters as
||| `$n` in declaration order, each relation parameter as one `$n` array of the installation's composite type of its
||| heading, `t_<content>` in the internals schema, and Ddl's index names) and turns each PlannedRead into one
||| content-addressed statement (Program.mkStmt) and its ProgramSpec: its input and output wires, its roles (the
||| principals its proofs serve). The DDL is the schema's objects over the planner's index plan, and the composite
||| types the reads take.
|||
||| What this slice does not lower yet is refused NotImplemented at the program's node, never guessed: a write, a
||| watch, a claim read by a read, a result column that is no attribute of an atom, a refinement-typed wire.
module Grizzle.Lower.Program

import Data.List
import Grizzle.Schema.Env
import Data.List1
import Data.Fin
import Data.Vect
import Decidable.Equality
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.LockTable
import Grizzle.TypeSpelling
import Grizzle.Schema.Names
import Grizzle.Scalar.Send
import Grizzle.Scalar.Interval
import Grizzle.Logical.Typing
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Schema.Env
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
import Grizzle.Check.Published
import Grizzle.Check.Program
import Grizzle.Logical.Claim
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.SumCell
import Grizzle.Logical.Expr
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Logical.Arm
import Grizzle.Logical.SetWiseCheck
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Access.Views
import Grizzle.Access.ReadWrite
import Grizzle.Access.ErrorChannel
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Rel
import Grizzle.Plan.Project
import Grizzle.Plan.Statement
import Grizzle.Plan.Dml
import Grizzle.Desc.Interface
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Analysis.SummaryGraph
import Grizzle.Lower.Locks
import Grizzle.Lower.Founding
import Grizzle.Lower.Login
import Grizzle.Lower.LoadLaws
import Grizzle.Lower.LoadStage
import Grizzle.Lower.LoadApply
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Check.Watch
import Grizzle.Watch.Tables
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Published
import Grizzle.Ddl.Claims
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Computed
import Grizzle.Ddl.Print
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.EnumCodes
import Grizzle.Ddl.Role
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Helpers
import Grizzle.Ddl.Functions
import Grizzle.Ddl.Access
import Grizzle.Ddl.Held
import Grizzle.Ddl.Reader
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.SqlTool
import Grizzle.Migrate.AdminFunctions
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Sql.Reparam
import Grizzle.Emit.TsAst
import Grizzle.Lower.Endpoints
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Ddl.Rank

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Outcomes

notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerProgram f)

-- A planned body as the statement it is.
stmtOfBody : SqlBody p -> SqlStmt p
stmtOfBody (BodySelect q) = StmtSelect q
stmtOfBody (BodyInsert i) = StmtInsert i
stmtOfBody (BodyUpdate u) = StmtUpdate u
stmtOfBody (BodyDelete x) = StmtDelete x

||| A statement the program sends, held within PostgreSQL's hard limits (Sql.Ast.checkWithinLimits): one past a limit
||| is refused at the program's declaration, named by the limit, so it never reaches PREPARE.
withinLimits : {p : Nat} -> JsonPath -> SqlStmt p -> Outcome ()
withinLimits at s = case checkWithinLimits s of
  LimitsOk _ => Done ()
  LimitsExceeded (TooManyParams n l p) => past (ResourceBound StatementParameters n l p)
  LimitsExceeded (TooManyFnArgs n l p) => past (ResourceBound FunctionArguments n l p)
  LimitsExceeded (TooManyColumns n l p) => past (ResourceBound ResultColumns n l p)
  where
    past : RefusalKind -> Outcome ()
    past k = Refused (neSingleton (MkRefusal (InDescription at) k))

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

lookups : (a -> Lookup b) -> List a -> Lookup (List b)
lookups _ [] = Found []
lookups f (x :: xs) = case (f x, lookups f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Names

-- The spelling of a name Grizzle.Name cannot spell: unreachable for a checked description, whose every declared name
-- is an author's name. Reached, PostgreSQL refuses the statement (no object is named `x_4294967295`), never another
-- object read instead.
unspellable : SqlIdent
unspellable = spell (Variable 4294967295)

author : String -> Lookup IdentName
author s = case identName s of
  IsIdentName u => Found u
  NotIdentName _ => Missing

||| The installation's spelling of a named type (a refinement, enumeration, sum or set's element) routed through the
||| checked schema's physical PostgreSQL schema mapping, with prior installed sum cell layouts from the committed snapshot.
export
sqlNamesOfEnv : SchemaEnv -> (QualName -> Lookup PriorSumLayout) -> RootName -> Codebook -> SqlNames
sqlNamesOfEnv env priorSums r cb = MkSqlNames r named (enumCodeOf cb) priorSums (\_, _ => Missing) InStatement
  where
    named : QualName -> QualIdent
    named q = case (pgSchemaFor env q.schema, author q.name.userNameText) of
      (Found l, Found n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent unspellable unspellable

||| The installation's spelling of a named type (a refinement, enumeration, sum or set's element) in its layer, with
||| prior installed sum cell layouts from the committed snapshot.
export
sqlNamesOfWith : (QualName -> Lookup PriorSumLayout) -> RootName -> Codebook -> SqlNames
sqlNamesOfWith priorSums r cb = MkSqlNames r named (enumCodeOf cb) priorSums (\_, _ => Missing) InStatement
  where
    named : QualName -> QualIdent
    named q = case (author q.schema.schemaText, author q.name.userNameText) of
      (Found l, Found n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent unspellable unspellable

||| The installation's spelling of a named type with no prior sum history (fresh installation).
export
sqlNamesOf : RootName -> Codebook -> SqlNames
sqlNamesOf = sqlNamesOfWith (\_ => Missing)

-- ---------------------------------------------------------------------------------------------------------------
-- Wires: a declared type as the generated module carries it

||| PostgreSQL's largest varlena, the bound of a text or bytea that declares none (1 GB less one byte).
varlenaMax : Bits64
varlenaMax = 1073741823

||| What a wire reads of a declared type: its scalar type, its byte bound (a text's or a byte string's) and what a byte
||| string holds. A column's are the checked catalogue's (Check.Catalogue: columnType, columnBytes); a parameter's its
||| type node's, checked by the catalogue's typeIn.
record WireType (0 r : Roster) where
  constructor MkWireType
  ty : ScalarTy r
  bytes : ByteBound
  content : ByteContent

boundOfBytes : ByteBound -> Bits64
boundOfBytes NoByteBound = varlenaMax
boundOfBytes (AtMostBytes n) = cast n

||| An attribute's wire type: its scalar type, and the bound and content its admission recorded (Check.Program).
attributeWire : (Attribute r, WireFacts) -> WireType r
attributeWire (a, w) = MkWireType a.attributeTy (wireBytes w) (wireContent w)


||| What a byte string's facts say its bytes are: valid UTF-8 or any bytes (every other type's, any).
contentOfFacts : TypeFacts -> ByteContent
contentOfFacts (ByteaFacts b) = b.content
contentOfFacts _ = ContentOpaque

||| A type's byte bound from its facts: a text's or a byte string's, none for any other type (an enumeration's handles
||| included, whose wire is its code).
bytesOfFacts : TypeFacts -> ByteBound
bytesOfFacts (TextFacts t) = t.bytes
bytesOfFacts (ByteaFacts b) = b.bytes
bytesOfFacts (SomeHandles _) = NoByteBound
bytesOfFacts NoFacts = NoByteBound

||| A column's wire type, from the checked catalogue: its scalar type, its byte bound and its bytes' content.
columnWireType : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> WireType (rosterOf (envOf s))
columnWireType s c = MkWireType (columnType s c) (columnBytes s c) (contentOfFacts (columnFacts s c))

||| What a declared type's wire reads beyond the type, each by its declaration's slot (the slot is the declaration, so
||| no type is looked up by name): the codebook's enumerated types, each refinement type's base's wire type, each sum's
||| tags enumeration and arms (each arm's tag and fields' wire types), and the speller that names a type's declaration
||| where the generated module spells it.
public export
record WireEnv (0 r : Roster) where
  constructor MkWireEnv
  codebook : Codebook
  sqlNames : SqlNames
  speller : RosterSpell r
  refinements : Slot r KRefinement -> (WireType r, DomainBounds)
  sums : Slot r KSum -> (Slot r KEnum, List (List PropKey), NonEmpty (Name, List (Name, WireType r)))
  ||| The number of sums, the longest chain of sums one nests in another's arm (the checker refuses a sum holding
  ||| itself, GZ0243), which bounds a nested sum's wire.
  nesting : Nat

-- Integer bounds from an IntervalShape on an unbounded exact integer (TyNumeric NumericIntegral).
unboundedIntBounds : NonEmpty IntervalBound -> DomainBounds
unboundedIntBounds (MkNonEmpty b0 bs) = finish (foldl step (one Missing Missing b0) bs)
  where
    maxL : Lookup Integer -> Integer -> Lookup Integer
    maxL Missing k = Found k
    maxL (Found a) k = Found (if k > a then k else a)
    minL : Lookup Integer -> Integer -> Lookup Integer
    minL Missing k = Found k
    minL (Found a) k = Found (if k < a then k else a)
    one : Lookup Integer -> Lookup Integer -> IntervalBound -> Lookup (Lookup Integer, Lookup Integer)
    one lo hi (AtLeast (BoundInteger c)) = Found (maxL lo (cast c.text), hi)
    one lo hi (Above (BoundInteger c)) = Found (maxL lo (cast c.text + 1), hi)
    one lo hi (AtMost (BoundInteger c)) = Found (lo, minL hi (cast c.text))
    one lo hi (Below (BoundInteger c)) = Found (lo, minL hi (cast c.text - 1))
    one lo hi (Exactly (BoundInteger c)) = let k = cast c.text in Found (maxL lo k, minL hi k)
    one _ _ _ = Missing
    step : Lookup (Lookup Integer, Lookup Integer) -> IntervalBound -> Lookup (Lookup Integer, Lookup Integer)
    step (Found (lo, hi)) b = one lo hi b
    step Missing _ = Missing
    finish : Lookup (Lookup Integer, Lookup Integer) -> DomainBounds
    finish Missing = NoBounds
    finish (Found (Found l, Found h)) = if l <= h then BetweenBounds l h else NoBounds
    finish (Found (Found l, Missing)) = AtLeastBound l
    finish (Found (Missing, Found h)) = AtMostBound h
    finish (Found (Missing, Missing)) = NoBounds

-- Inclusive integer bounds from an IntervalShape on a non-integer numeric base.
inclusiveIntBounds : NonEmpty IntervalBound -> DomainBounds
inclusiveIntBounds (MkNonEmpty b0 bs) = finish (foldl step (one Missing Missing b0) bs)
  where
    maxL : Lookup Integer -> Integer -> Lookup Integer
    maxL Missing k = Found k
    maxL (Found a) k = Found (if k > a then k else a)
    minL : Lookup Integer -> Integer -> Lookup Integer
    minL Missing k = Found k
    minL (Found a) k = Found (if k < a then k else a)
    one : Lookup Integer -> Lookup Integer -> IntervalBound -> (Lookup Integer, Lookup Integer)
    one lo hi (AtLeast (BoundInteger c)) = (maxL lo (cast c.text), hi)
    one lo hi (AtMost (BoundInteger c)) = (lo, minL hi (cast c.text))
    one lo hi (Exactly (BoundInteger c)) = let k = cast c.text in (maxL lo k, minL hi k)
    one lo hi _ = (lo, hi)
    step : (Lookup Integer, Lookup Integer) -> IntervalBound -> (Lookup Integer, Lookup Integer)
    step (lo, hi) b = one lo hi b
    finish : (Lookup Integer, Lookup Integer) -> DomainBounds
    finish (Found l, Found h) = if l <= h then BetweenBounds l h else NoBounds
    finish (Found l, Missing) = AtLeastBound l
    finish (Missing, Found h) = AtMostBound h
    finish (Missing, Missing) = NoBounds

-- Proven integer bounds of a refinement type's predicate over its base type.
refinementBounds : (cs : CheckedSchema) -> Decl (envOf cs) KRefinement -> DomainBounds
refinementBounds cs d =
  let baseTy = refinementBaseTy cs d in
  case refinementCheck cs d of
    ValuesUnchecked => NoBounds
    ValuesChecked _ NotInterval => NoBounds
    ValuesChecked _ (IsInterval bs) =>
      if Interval.integral baseTy then
        case integerInterval (tyInterval baseTy) bs of
          Found i => case Interval.bounds i of
            Found (lo, hi) => if lo <= hi then BetweenBounds lo hi else NoBounds
            Missing => NoBounds
          Missing => NoBounds
      else if Interval.exactInteger baseTy then
        unboundedIntBounds bs
      else
        inclusiveIntBounds bs

||| The catalogue's wire facts by declaration, reading each sum's exact physical cell slots from `SumCell` under `ns`.
export
wireEnvOfWith : SqlNames -> Codebook -> (cs : CheckedSchema) -> WireEnv (rosterOf (envOf cs))
wireEnvOfWith ns cb cs =
  let cells : List (SumCell (rosterOf (envOf cs)))
      cells = case sumCells ns cs of { Done xs => xs; _ => [] } in
  MkWireEnv cb ns (spellerOf (rosterNames (envOf cs))) refinement (sum cells) (declarationCount (envOf cs) KSum)
  where
    typedWire : Typed (rosterOf (envOf cs)) -> WireType (rosterOf (envOf cs))
    typedWire t = MkWireType t.ty t.bytes (contentOfFacts t.facts)
    refinement : Slot (rosterOf (envOf cs)) KRefinement -> (WireType (rosterOf (envOf cs)), DomainBounds)
    refinement d =
      let decl = MkDecl {e = envOf cs} d
          facts = refinementFacts cs decl in
      (MkWireType (refinementBaseTy cs decl) (bytesOfFacts facts) (contentOfFacts facts), refinementBounds cs decl)
    armWire : ArmCell (rosterOf (envOf cs)) -> (Name, List (Name, WireType (rosterOf (envOf cs))))
    armWire (Fieldless t) = (t.handle, [])
    armWire (Slotted t sl) = (t.handle, map (\(n, x) => (n, typedWire x)) (neToList sl.fields))
    sum : List (SumCell (rosterOf (envOf cs))) -> Slot (rosterOf (envOf cs)) KSum
       -> (Slot (rosterOf (envOf cs)) KEnum, List (List PropKey), NonEmpty (Name, List (Name, WireType (rosterOf (envOf cs)))))
    sum cells d = case findFirst (\c => c.sumSlot == d) cells of
      Found c => ((sumTags cs (MkDecl d)).declSlot, map (map (\n => propKey n.text)) (wireSlotsOf c), neMap armWire c.arms)
      Missing =>
        let raw = neMap (\(h, fs) => (h, map (\(n, t) => (n, typedWire t)) fs)) (sumArmFields cs (MkDecl d))
            defaultSlots = concatMap (\(h, fs) => if isNil fs then [] else [[propKey h.text]]) (neToList raw) in
        ((sumTags cs (MkDecl d)).declSlot, defaultSlots, raw)

||| The catalogue's wire facts by declaration for a fresh installation (no prior sum history).
export
wireEnvOf : Codebook -> (cs : CheckedSchema) -> WireEnv (rosterOf (envOf cs))
wireEnvOf cb cs = wireEnvOfWith (sqlNamesOfEnv (envOf cs) (\_ => Missing) (schemaRoot (envOf cs)) cb) cb cs

||| An enumeration's live handle as its wire states it: its code and its label, a member key.
handleKey : (Nat, String) -> (Nat, PropKey)
handleKey (c, h) = (c, propKey h)

-- A wire type's wire other than a refinement type's (a refinement over a refinement is not built, as Ddl.Objects
-- refuses it).
plainWire : WireEnv r -> JsonPath -> WireType r -> Outcome Wire
plainWire _ _ (MkWireType TyBool _ _) = Done (Scalar WBool)
plainWire _ _ (MkWireType TyInt2 _ _) = Done (Scalar WInt2)
plainWire _ _ (MkWireType TyInt4 _ _) = Done (Scalar WInt4)
plainWire _ _ (MkWireType TyInt8 _ _) = Done (Scalar WInt8)
plainWire _ _ (MkWireType TyNatural _ _) = Done (Scalar WNatural)
plainWire _ _ (MkWireType TyFloat4 _ _) = Done (Scalar WFloat4)
plainWire _ _ (MkWireType TyFloat8 _ _) = Done (Scalar WFloat8)
plainWire _ _ (MkWireType TyMoney _ _) = Done (Scalar WMoney)
plainWire _ _ (MkWireType TyDate _ _) = Done (Scalar WDate)
plainWire _ p (MkWireType (TyRange r) _ _) = case rangeBase r of
  RangeInt4      => Done (Scalar WInt4Range)
  RangeInt8      => Done (Scalar WInt8Range)
  RangeDate      => Done (Scalar WDateRange)
  RangeTimestamp => Done (Scalar WTstzRange)
  RangeNumeric   => notYet p TypeWireUnlowered
plainWire _ _ (MkWireType TyTimestamp _ _) = Done (Scalar WTimestamp)
plainWire _ _ (MkWireType TyUuid _ _) = Done (Scalar WUuid)
plainWire _ _ (MkWireType TySha256 _ _) = Done (Scalar WSha256)
plainWire _ _ (MkWireType TyInet _ _) = Done (Scalar WInet)
plainWire _ _ (MkWireType TyCidr _ _) = Done (Scalar WCidr)
plainWire _ _ (MkWireType (TyNumeric pr) _ _) = Done (Scalar (WNumeric pr))
plainWire _ _ (MkWireType (TyVector d ok) _ _) = Done (Vector d ok NonZeroVector)
plainWire _ _ (MkWireType TyText b _) = Done (Text (MkTextFacts (boundOfBytes b) CheckNfc PlainText))
plainWire _ _ (MkWireType TyBytea b ContentOpaque) = Done (Bytea (boundOfBytes b) ContentOpaque)
plainWire _ p (MkWireType TyBytea b ContentUtf8) = case b of
  NoByteBound => notYet p Utf8ByteaUnbounded
  AtMostBytes n => if n >= 1 && n <= 134217727 then Done (Bytea (cast n) ContentUtf8)
                   else notYet p (Utf8ByteaBoundOutside 134217727)
plainWire env _ (MkWireType (TyEnum d) _ _) = let q = env.speller.slotName d in case enumCodesOf env.codebook q of
  Found r => Done (EnumCodes (wireTypeText (TyNamed (env.sqlNames.namedType q))) (map handleKey (liveHandles r)))
  Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
plainWire env _ (MkWireType (TySet d) _ _) = let q = env.speller.slotName d in case enumCodesOf env.codebook q of
  Found r => case (author q.schema.schemaText, author q.name.userNameText) of
    (Found l, Found e) => Done (EnumSet (wireTypeText (TyArray (TyNamed (spellIn (UserSchema l) (UserRelation e))))) (map handleKey (liveHandles r)))
    _ => ice (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclEnumeration q))))
  Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
plainWire _ p (MkWireType (TyRefinement _) _ _) = notYet p NestedRefinement
-- a caller pattern travels as its source's text (NFC, of no byte bound): the write function admits it, a read's statement
-- compiles it under its mode
plainWire _ _ (MkWireType (TyPattern _) _ _) = Done (Text (MkTextFacts (boundOfBytes NoByteBound) CheckNfc PatternSource))
plainWire _ p _ = notYet p TypeWireUnlowered

||| A refinement type's wire: a domain over its base's wire (a refinement over a refinement is not built).
refinedWire : WireEnv r -> JsonPath -> Slot r KRefinement -> Outcome Wire
refinedWire env p d =
  let (baseWire, bounds) = env.refinements d in
  mapOutcome (Domain (MkDomainRef (env.speller.slotName d) NoPattern bounds)) (plainWire env p baseWire)

||| A wire type's wire: its scalar, its text with its byte bound (NFC checked by the encoder), its bytes with theirs and
||| its content, an enumeration's enumerated type, a refinement type's domain over its base's wire; every other type is
||| refused here until its wire is lowered. A refinement over a refinement is not built (as Ddl.Objects refuses it).
export
wireOf : WireEnv r -> JsonPath -> WireType r -> Outcome Wire
wireOf env = wireAt env.nesting
  where
    -- The tags enumeration's live handles, each with its code.
    tagsOf : Slot r KEnum -> Outcome (List1 (Nat, PropKey))
    tagsOf d = let tq = env.speller.slotName d in case enumCodesOf env.codebook tq of
      Found r => case liveHandles r of
        (h :: hs) => Done (map handleKey (h ::: hs))
        [] => ice (WasEmpty (EmptyOf MCodebookEntry) (SubjectDecl (MkDeclPath DeclEnumeration tq)))
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration tq))))

    -- A value's wire, `depth` the sums it may still nest through: a sum's arms' fields are wires of their own types,
    -- a sum nested in an arm included.
    wireAt : Nat -> JsonPath -> WireType r -> Outcome Wire
    wireAt _ p (MkWireType (TyRefinement d) _ _) = refinedWire env p d
    wireAt Z _ (MkWireType (TySum d) _ _) = ice (Missed (LookupDecl (MkDeclPath DeclSum (env.speller.slotName d))))
    wireAt (S k) p (MkWireType (TySum d) _ _) = case env.sums d of
      (tq, sls, MkNonEmpty a as) => andThen (tagsOf tq) (\hs => andThen (arm a) (\a' => mapOutcome (\as' => Sum hs sls (a' ::: as')) (gatherAll arm as)))
      where
        arm : (Name, List (Name, WireType r)) -> Outcome (PropKey, List (PropKey, Wire))
        arm (h, fs) = mapOutcome (\ws => (propKey h.text, ws)) (gatherAll (\(n, t) => mapOutcome (\w => (propKey n.text, w)) (wireAt k p t)) fs)
    wireAt _ p t = plainWire env p t

||| A claim's wire, by its declared type: a scalar, a text (bounded by the verified token it is read from, so by no byte
||| bound of its own), bytes, or a refinement type over one; or an enumeration's live handles, the token carrying a
||| handle and the prologue's claims JSON its code, which the claim's accessor casts to its domain.
export
claimWireOf : WireEnv r -> ClaimSpec r -> Outcome ClaimWire
claimWireOf env c = andThen (wireOf env [] (MkWireType (claimType c) NoByteBound ContentOpaque)) (\w => case w of
  EnumCodes _ hs => Done (ClaimHandle hs)
  _ => case readScalar w of
    IsScalar sw => Done (ClaimScalar sw)
    NotScalar k => notYet [] (ClaimOfNonScalarType k (claimsText c) (identNameText (claimField c))))

-- ---------------------------------------------------------------------------------------------------------------
-- One read's result wires, from the attributes its projection names

||| A heading's wires, in the heading's order, each attribute's from the wire facts its admission recorded beside it (a
||| computed column's none: its type's alone, a text bounded by varlena only).
headingWires : WireEnv r -> JsonPath -> List (Attribute r, WireFacts) -> Outcome (List (PropKey, Wire))
headingWires env at aws = traverseO (\aw => mapOutcome (\w => (propKey (attrNameText (fst aw).attributeName), w)) (wireOf env at (attributeWire aw))) aws


-- ---------------------------------------------------------------------------------------------------------------
-- ---------------------------------------------------------------------------------------------------------------
-- A read's spelling: the planner binds each parameter itself

||| A program's statement half: its columns are its FROM items' (the planner's), each parameter the `$n` the planner
||| binds it to (Plan.Catalogue's params, which override this half's parameter spelling), each claim its side's accessor
||| in the internals schema (`cr__<claims>__<field>()` over grizzle_r.claims for a read, `cw__…()` over grizzle_w.claims
||| for a write), never a parameter its caller could send; a correlation row cannot occur in a flat read the checker
||| admitted, and is spelled so PostgreSQL refuses it (Lower never names another object instead). The planner names the
||| side: a read's statements read the read side the prologue sets, a write function's the write side (the function
||| copies the prologue's claims into grizzle_w.claims).
statementSpelling : {0 r : Roster} -> {0 ar : Nat} -> RootName -> ClaimSide -> StatementSpelling r ar
statementSpelling root side =
  MkStmtSpelling
    (\_, _ => Internal (MkIce InLowerProgram (PastItsEnd MRow WholeInstallation)))
    (\_, _ => Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation))))
    (\_, _ => Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation))))
    (\_ => Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation))))
    (\c => Done (accessorCall root side c))
    (Done (EFnCall (Catalog FnNow) []))

||| The lowering's spellings the planner reads (Plan.Catalogue.Spelling): the catalogue's names (Logical.Build's
||| baseRender), each read's statement half, each index's name (Ddl.Objects.indexName, the name CREATE INDEX gives)
||| and each declared constraint's (Ddl.ConstraintName.constraintIdent, the name a refusal carries), and where each
||| watched table's changes append (Watch.Tables.watchedOf over the installation's watches, by the catalogue's tables).
export
spellingOfWith : (QualName -> Lookup PriorSumLayout) -> (i : CheckedInstallation) -> Outcome (Spelling (rosterOf (envOf (schemaOf (installationLogical i)))))
spellingOfWith priorSums i = spellingIn (schemaOf (installationLogical i)) (installationCodebook i) (watchedOf i)
  where
    spellingIn : (cs : CheckedSchema) -> Codebook -> ((QualName -> QualIdent) -> Outcome Watched) -> Outcome (Spelling (rosterOf (envOf cs)))
    spellingIn cs cb watchedBy =
      let root = schemaRoot (envOf cs) in
      andThen (baseRender cs (sqlNamesOfEnv (envOf cs) priorSums root cb)) (\render =>
      mapOutcome (\watched => MkSpelling render (statementSpelling root) (constraintRefIdent cs) computedCheckIdent watched)
        (watchedBy render.catTable))

export
spellingOf : (i : CheckedInstallation) -> Outcome (Spelling (rosterOf (envOf (schemaOf (installationLogical i)))))
spellingOf = spellingOfWith (\_ => Missing)

-- ---------------------------------------------------------------------------------------------------------------
-- A planned read's program

||| A read's input, in its IR parameters' order: each scalar parameter's member and wire, each relation parameter's
||| fields in its heading's order (the order the planner binds its arrays, one a field).
inputOf : WireEnv r -> JsonPath -> List (ParamWire r) -> Outcome (List InputMember)
inputOf env at ps = traverseO one ps
  where
    one : ParamWire r -> Outcome InputMember
    one (ScalarWire n ty w) = mapOutcome (FieldInput (propKey n)) (wireOf env at (MkWireType ty (wireBytes w) (wireContent w)))
    one (RowsWire n aws) = mapOutcome (RowsInput (propKey n)) (headingWires env at aws)

||| A statement parameter its caller sends: a scalar argument, a relation parameter (one array of its heading's row type,
||| ROW-ABI), a page's own or one column of a nested read child's parent rows (one array); never a split read's column,
||| which a write function fills itself.
data Sent : StmtParam r -> Type where
  SentScalar : Sent (ScalarArg n t)
  SentRows : Sent (RowsArg n h)
  SentPage : Sent (PageArg pp)
  SentParent : Sent (ParentField a)

||| A sent statement parameter, with its proof.
SentParam : (0 r : Roster) -> Type
SentParam r = (p : StmtParam r ** Sent p)

||| A statement parameter a write function fills itself, a local of its column's array type: column `col` of split read
||| n, filled before the statement it feeds, or a column of the tuples its change of `relation` added, filled as that
||| change's statement returns them.
data Filled : (0 r : Roster) -> Type where
  BySplit : Nat -> Attribute r -> Filled r
  ByAdded : QualName -> Attribute r -> Filled r
  ByColumn : MaintainedRows -> Attribute r -> Filled r

filledColumn : Filled r -> Attribute r
filledColumn (BySplit _ a) = a
filledColumn (ByAdded _ a) = a
filledColumn (ByColumn _ a) = a

||| A statement parameter as a program binds it: sent by its caller, or filled by its function.
sentOrFilled : (p : StmtParam r) -> Either (Filled r) (Sent p)
sentOrFilled (ScalarArg _ _) = Right SentScalar
sentOrFilled (RowsArg _ _) = Right SentRows
sentOrFilled (PageArg _) = Right SentPage
sentOrFilled (ParentField _) = Right SentParent
sentOrFilled (SplitColumn n a) = Left (BySplit n a)
sentOrFilled (AddedColumn q a) = Left (ByAdded q a)
sentOrFilled (ColumnOf m a) = Left (ByColumn m a)

-- A list beside each element's position, in O(n) allocations.
indexedV : (xs : List a) -> Vect (length xs) (Fin (length xs), a)
indexedV xs = zip (allFinsLinear (length xs)) (fromList xs)

||| The parameters a caller sends, each with its `$k` among the statement's parameters, in `$k` order.
sentOf : (ps : List (StmtParam r)) -> List (Fin (length ps), SentParam r)
sentOf ps = mapMaybe (\(k, p) => case sentOrFilled p of { Right c => Just (k, (p ** c)); Left _ => Nothing }) (toList (indexedV ps))

||| `$k`'s parameter name, `p_k`: a function parameter's, or a split read's local's.
paramIdent : Fin n -> SqlIdent
paramIdent k = spell (ParamName (cast (S (finToNat k))))

||| ROW-ABI: a relation input's row type, a composite in the internals schema whose columns are its heading's attributes
||| in order, each at the type a cell of it has (its column spelled as an unnest names it), named by the digest of
||| those columns and types, so inputs of one heading share one type. A heading of no attribute has none.
rowFields : RosterSpell r -> SqlNames -> Heading r -> List CompositeField
rowFields n ns h = map (\a => MkCompositeField (spell (attrColumn a.attributeName)) (sqlTypeOf n ns a.attributeTy)) h.attributes

-- Canonical byte encoding of a row type's fields and SQL types, in heading order.
rowFieldsBytes : List CompositeField -> Bytes
rowFieldsBytes fs = bytesFromUtf8 (joinBy "," (map (\x => identText x.name ++ " " ++ printType x.type) fs))

-- Typed cache key for a heading: attribute names and scalar types in heading order.
headingKey : Heading r -> List (AttrName, ScalarTy r)
headingKey h = map (\a => (a.attributeName, a.attributeTy)) h.attributes

-- the row type's name: the digest of its columns and their types, in heading order
rowTypeIdent : RosterSpell r -> SqlNames -> Heading r -> QualIdent
rowTypeIdent n ns h =
  spellIn (InternalsSchema ns.root) (Content CompositeType (contentOf CompositeType (rowFieldsBytes (rowFields n ns h))))

rowTypeIdentIn : TotalMap (List (AttrName, ScalarTy r)) QualIdent -> RosterSpell r -> SqlNames -> Heading r -> QualIdent
rowTypeIdentIn cache n ns h =
  case lookupMap (headingKey h) cache of
    Found q => q
    Missing => rowTypeIdent n ns h

export
rowTypeOf : RosterSpell r -> SqlNames -> Heading r -> Lookup CompositeObj
rowTypeOf n ns h = case rowFields n ns h of
  [] => Missing
  (f :: fs) => Found (MkCompositeObj (spellIn (InternalsSchema ns.root) (Content CompositeType (contentOf CompositeType (rowFieldsBytes (f :: fs))))) (MkNonEmpty f fs))

||| A relation input's parameter type: the array of its row type (rowTypeOf), named alike for a heading of no
||| attribute, which the installation's row types (lowerParts' rowTypes) refuse as an internal error, so no such type is named
||| uncreated.
rowArrayType : (Heading r -> QualIdent) -> Heading r -> SqlType
rowArrayType rowId h = TyArray (TyNamed (rowId h))

||| A sent parameter's SQL type: a scalar's, a relation parameter's the array of its row type (rowArrayType), a page's rows
||| an int8, an anchor part its column's, a position an int8.
stmtParamType : RosterSpell r -> SqlNames -> (Heading r -> QualIdent) -> SentParam r -> SqlType
stmtParamType n ns _ (ScalarArg _ t ** SentScalar) = sqlTypeOf n ns t
stmtParamType _ _ rowId (RowsArg _ h ** SentRows) = rowArrayType rowId h
stmtParamType n ns _ (PageArg PageRows ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns _ (PageArg (AnchorPart _ t) ** SentPage) = sqlTypeOf n ns t
stmtParamType n ns _ (PageArg PagePosition ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns _ (ParentField a ** SentParent) = case sqlTypeOf n ns a.attributeTy of
  TyArray _ => TyArray (TyBuiltin TText)
  t => TyArray t

||| An input member by name, with its position.
memberAt : (ms : List InputMember) -> String -> Lookup (Fin (length ms))
memberAt [] _ = Missing
memberAt (m :: ms) n = if keyText (memberName m) == n then Found FZ else mapLookup FS (memberAt ms n)

||| Sent parameters as they bind: a scalar argument, a relation parameter's one row array (its heading's attributes), a
||| page's own, each sent one its `p_k`, or a child's run of parent-row arrays.
data Bound : (0 r : Roster) -> Type where
  BoundScalar : String -> SqlIdent -> Bound r
  BoundRows : String -> SqlIdent -> List (Attribute r) -> Bound r
  BoundPage : PageParam r -> Bound r
  BoundParents : Bound r

||| Sent parameters grouped into runs: a child's consecutive parent-row arrays one run.
runsOf : List (Fin n, SentParam r) -> List (Bound r)
runsOf [] = []
runsOf ((k, (ScalarArg n _ ** SentScalar)) :: rest) = BoundScalar n (paramIdent k) :: runsOf rest
runsOf ((_, (PageArg pp ** SentPage)) :: rest) = BoundPage pp :: runsOf rest
runsOf ((_, (ParentField _ ** SentParent)) :: rest) = case runsOf rest of
  BoundParents :: more => BoundParents :: more
  gs => BoundParents :: gs
runsOf ((k, (RowsArg n h ** SentRows)) :: rest) = BoundRows n (paramIdent k) h.attributes :: runsOf rest

||| What a statement binds beside its input's members, by where its input lives: a page's own parameters, and a nested
||| read child's parent rows.
record OwnParams (0 r : Roster) (k : Nat) (root : InputRoot) where
  constructor MkOwnParams
  page : PageParam r -> Outcome (RootParam k root)
  parents : Outcome (RootParam k root)

||| Sent parameters as the input members they read, each once, in the order they bind: a scalar argument its field
||| member, a relation parameter's run of field arrays its relation member (every field, in its heading's order;
||| anything else is an internal error, the planner having bound them so), a page's own and a child's parent rows
||| (its run of `ParentField`s) as `own` binds them.
rootParamsOf : (ms : List InputMember) -> (own : OwnParams r (length ms) root) -> List (Fin n, SentParam r)
            -> Outcome (List (RootParam (length ms) root))
rootParamsOf ms own ps = traverseO one (runsOf ps)
  where
    one : Bound r -> Outcome (RootParam (length ms) root)
    one (BoundScalar n _) = case memberAt ms n of
      Found i => case index' ms i of
        FieldInput _ _ => Done (FromInput i)
        RowsInput _ _ => ice (Missed (LookupMember MParameter WholeInstallation))
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    one (BoundRows n _ names) = case memberAt ms n of
      Found i => case index' ms i of
        RowsInput _ fs =>
          if map (keyText . fst) fs == map (attrNameText . (.attributeName)) names then Done (FromInput i)
          else ice (LengthsDiffer PairFieldArrays WholeInstallation)
        FieldInput _ _ => ice (Missed (LookupMember MParameter WholeInstallation))
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    one (BoundPage pp) = own.page pp
    one BoundParents = own.parents

-- A parameter a statement's root has none of: the planner's error.
noOwn : Outcome (RootParam k root)
noOwn = ice (Missed (LookupMember MParameter WholeInstallation))

||| A page's own parameters as a page statement binds them (Codecs' RootParam): its rows the page's size + 1, an
||| anchor part the cursor's part of its position (validated against its key column's ScalarWire), a position the first
||| (0) or the cursor's; no parent rows.
pageRoot : List ScalarWire -> OwnParams r k PageInput
pageRoot wires = MkOwnParams own noOwn
  where
    totalParts : Nat
    totalParts = length wires
    own : PageParam r -> Outcome (RootParam k PageInput)
    own PageRows = Done LimitPlusOne
    own (AnchorPart j _) = case indexList j wires of
      Found w => Done (CursorPart j totalParts w)
      Missing => ice (PastItsEnd MColumn WholeInstallation)
    own PagePosition = Done (PositionFrom 0)

||| A child statement's parent rows, bound at the parent columns' positions in its parent's result (PlannedChild's
||| parentPositions); no page parameter.
childRoot : List Nat -> OwnParams r k ChildInput
childRoot [] = MkOwnParams (const noOwn) noOwn
childRoot (c :: cs) = MkOwnParams (const noOwn) (Done (FromParents (c ::: cs)))

||| A statement of a whole input binds no page parameter: one there is the planner's error.
wholeRoot : OwnParams r k WholeInput
wholeRoot = MkOwnParams (const noOwn) noOwn

||| A read's parameters, every one sent: a read reads no split read, so a split read's column is an internal error.
readSent : (ps : List (StmtParam r)) -> Outcome (Vect (length ps) (SentParam r))
readSent [] = Done []
readSent (p :: ps) = case sentOrFilled p of
  Right c => mapOutcome ((p ** c) ::) (readSent ps)
  Left _ => ice (Unproduced ShapeSplitRead WholeInstallation)

-- A planned statement's advice under the installation's evidence (Lower.Locks.installationEvidence): its plan's, by the
-- witness the planner's projection minted beside it (Plan.Dml.PlanAdvised), the one way lowering states advice.
byPlan : (a : Advice) -> (0 by : PlanAdvised b a) -> Advised (installationEvidence rp) b
byPlan a by = Planned a by


||| One statement of a read prepared over its program's input members `ms` (a read's, a page's or a snapshot body's):
||| its parameters' SQL types, each bound as its input member or its own parameter, its advice the plan's, its text
||| within the limits at the read's node `at`.
readPrepared : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> WireEnv r -> SqlNames -> (Heading r -> QualIdent) -> (at : JsonPath) -> {rt : InputRoot}
            -> (ms : List InputMember) -> List Column -> OwnParams r (length ms) rt
            -> (ps : List (StmtParam r)) -> PrintedSelect (length ps) -> Outcome (PreparedSpec (installationEvidence rp) (length ms) rt)
readPrepared env ns rowId at ms cols own ps p =
  andThen (readSent ps) (\sent =>
  andThen (rootParamsOf ms own (sentOf ps)) (\rps =>
  andThen (withinLimits at (StmtSelect p.statement)) (\_ =>
    preparedOf (mkStmt p.statement (byPlan p.advice p.advised) (map (stmtParamType env.speller ns rowId) sent) cols) ms rps)))

||| A program's lowered reads gathered: a read reading no import is its program as lowered, one statement its roles
||| share; the reads of an import's program, planned one per role (Plan.Catalogue.planReady), are one program whose
||| statement is each role's own, each naming that role's barrier view. A page of an import is not lowered yet.
readSpecs : List (ProgramSpec ev, Bool) -> Outcome (List (ProgramSpec ev))
readSpecs ps = traverseO (\(p, qs) => specOf p qs) (groups ps)
  where
    -- the reads in runs of one program each (the planner plans a program's reads together)
    groups : List (ProgramSpec ev, Bool) -> List ((ProgramSpec ev, Bool), List (ProgramSpec ev, Bool))
    groups [] = []
    groups (p :: rest) = case groups rest of
      (q, qs) :: gs => if (fst q).programPath == (fst p).programPath then (p, q :: qs) :: gs else (p, []) :: (q, qs) :: gs
      [] => [(p, [])]
    -- one role's statement of a read of an import, at the first read's input (every read of the program binds the
    -- one IR's members)
    callOf : (first : ProgramSpec ev) -> ProgramSpec ev -> Outcome (UserName, PreparedSpec ev (length (input first)) WholeInput)
    callOf first (MkProgramSpec path _ _ ms _ _ _ (ReadCase _ prepared [] roles) _ _) =
      case (mapKeys roles, decEq (length ms) (length (input first))) of
        ([r], Yes eq) => Done (r, rewrite sym eq in prepared)
        _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl path))
    callOf _ p = notYet [] PageOfImport
    specOf : (ProgramSpec ev, Bool) -> List (ProgramSpec ev, Bool) -> Outcome (ProgramSpec ev)
    specOf (p, False) [] = Done p
    specOf (p, _) qs =
      andThen (cardOf p) (\card =>
      mapOutcome (\calls => MkProgramSpec p.programPath p.programDigest p.exportName p.input p.output p.source p.maxInputBytes
                              (RoleReadCase card (mapFromList calls)) p.gate p.admission)
        (traverseO (callOf p) (p :: map fst qs)))
      where
        cardOf : ProgramSpec ev -> Outcome Cardinality
        cardOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase card _ _ _) _ _) = Done card
        cardOf _ = notYet [] PageOfImport

||| A gate's SQL: its claims its side's accessors (a read's the read side the prologue sets; a write function's the
||| writer side it copies the prologue's claims into), its literals the catalogue's. A gate's context is empty, so it
||| names no column; a parameter is not read by a gate yet.
gateSqlOf : {0 ar : Nat} -> RootName -> CatalogRender r -> ClaimSide -> JsonPath -> Expr {r} [] TyBool -> Outcome (SqlExpr ar NotNull)
gateSqlOf root cr side at g = exprSql (MkSqlRender cr (MkStmtSpelling
    (\_, _ => ice (PastItsEnd MRow (SubjectNode at)))
    (\_, _ => notYet at GateReadingParameter)
    (\_, _ => notYet at GateReadingParameter)
    (\_ => notYet at GateReadingParameter)
    (\c => Done (accessorCall root side c))
    (Done (EFnCall (Catalog FnNow) [])))) g

-- A principal's write admission as a gate of its write functions: the helper's answer, no parameter read.
admissionGate : {0 ar : Nat} -> ObjRef -> SqlExpr ar NotNull
admissionGate f = EFnCall (Installed f) []

||| A program's admission: open where it states no gate, else its gates' conjunction over the read side's claim
||| accessors, the one term both its call gate (a read's) and its role's admission statement print.
admissionOf : RootName -> CatalogRender r -> JsonPath -> List (Expr {r} [] TyBool) -> Outcome Admission
admissionOf _ _ _ [] = Done Open
admissionOf root cr at (g :: gs) =
  andThen (gateSqlOf {ar = 0} root cr ReaderClaims at g) (\x =>
  mapOutcome (\xs => GatedOn (foldl (EBinOp OpAnd) x xs)) (traverseO (gateSqlOf {ar = 0} root cr ReaderClaims at) gs))

||| Pre-indexed read wires by node path, preserving query-before-snapshot and first-match precedence.
readWiresMapOf : (cs : CheckedSchema) -> AdmittedPrograms cs
              -> TotalMap JsonPath (List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
readWiresMapOf cs admitted =
  let withQueries = foldl (\m, q => insertWithMap (\_, old => old) (declAt (envOf cs) (queryDecl q)) (queryParamWires q, queryResultWires q) m)
                          emptyMap (admittedQueries admitted) in
  foldl (\m, (_, ir, pws, rws) => insertWithMap (\_, old => old) ir.readAt (pws, rws) m)
        withQueries (concatMap (neToList . snapshotBodies) (admittedSnapshots admitted))

isImportedOcc : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> Occurrence {r} p -> Bool
isImportedOcc o = case o.owner of
  Imported _ _ => True
  _ => False

mutual
  childHasImport : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedChild {r} p -> Bool
  childHasImport (MkPlannedChild _ _ _ _ _ _ occs _ _ grand) =
    any isImportedOcc occs || childrenHaveImport grand

  childrenHaveImport : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (PlannedChild {r} p) -> Bool
  childrenHaveImport [] = False
  childrenHaveImport (c :: cs) = childHasImport c || childrenHaveImport cs

readHasImport : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 v : PolicyViews r} -> {0 p : IndexPlan s} -> PlannedRead {r} v p -> Bool
readHasImport pr = any isImportedOcc (readOccurrences pr) || childrenHaveImport (readChildren pr)

||| A planned read lowered: its parameters (the planner's `$n`, Plan.Catalogue's readParams), result type and
||| cardinality are the read the planner planned (its ReadIR, carried by the PlannedRead), never looked up again.
lowerRead : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs}
         -> TotalMap JsonPath (List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
         -> WireEnv (rosterOf (envOf cs)) -> SqlNames -> (Heading (rosterOf (envOf cs)) -> QualIdent) -> RootName -> CatalogRender (rosterOf (envOf cs))
         -> PlannedRead {r = rosterOf (envOf cs)} v p -> Outcome (ProgramSpec (installationEvidence rp), Bool)
lowerRead cs readWires env ns rowId root cr pr =
  let path = (readRef pr).path
      r = readIR pr in
  case (r.readTy, lookupMap r.readAt readWires) of
      (OutNode h _, Found (paramWs, resultWs)) =>
        andThen (inputOf env r.readAt paramWs) (\members =>
        andThen (headingWires env r.readAt resultWs) (\outs =>
        andThen (gateOf r.readGates) (\(gate, adm) =>
          let cols = map (\a => MkColumn (attrNameText a.attributeName) (sqlTypeOf env.speller ns a.attributeTy)) h.attributes
              roles = mapFromList (map (\p => ((readPrincipal p).declName.name, ())) (neToList (readProofs pr)))
              imports = readHasImport pr in
          case readPage pr of
            NoPage =>
              andThen (preparedFor members cols wholeRoot (readParams pr) (readPrinted pr)) (\prepared =>
              mapOutcome (\kids => (MkProgramSpec path (readRef pr).digest path.declName.name.userNameText members outs Columns varlenaMax
                                      (ReadCase r.readCardinality prepared kids roles) gate adm, imports))
                (childrenOf members (readChildren pr)))
            KeysetPage after cursor =>
              andThen (cursorWires outs cursor) (\wires =>
              let rootOf = pageRoot (map snd (forget wires)) in
              andThen (preparedFor members cols rootOf (readParams pr) (readPrinted pr)) (\first =>
              andThen (preparedFor members cols rootOf (afterParams after) (afterPrinted after)) (\next =>
              mapOutcome (\kids => (MkProgramSpec path (readRef pr).digest path.declName.name.userNameText members outs Columns varlenaMax
                                      (PageCase (KeysetSpec first next wires) kids roles) gate adm, imports))
                (childrenOf members (readChildren pr)))))
            PositionedPage _ _ =>
              andThen (preparedFor members cols (pageRoot []) (readParams pr) (readPrinted pr)) (\at =>
              mapOutcome (\kids => (MkProgramSpec path (readRef pr).digest path.declName.name.userNameText members outs Columns varlenaMax
                                      (PageCase (PositionedSpec at) kids roles) gate adm, imports))
                (childrenOf members (readChildren pr))))))
      (_, Missing) => ice (Missed (LookupDecl path))
  where
    -- The read's call gate and admission: none for an ungated read, else its gates' conjunction over the read side's
    -- claim accessors (admissionConj) and its one gate statement, `SELECT <internals>.gate(<that conjunction>)`, which
    -- refuses the call (GZ004) before the read's statements run.
    gateOf : List (Expr {r = rosterOf (envOf cs)} [] TyBool) -> Outcome (CallGate (installationEvidence rp), Admission)
    gateOf gs = andThen (admissionOf root cr (readIR pr).readAt gs) (\adm => case adm of
      Open => Done (Ungated, Open)
      GatedOn conj =>
        let call = EFnCall (Installed (Internals root (Fixed GateFn))) [conj]
            q = selectOnly (SelectExpr call DerivedLabel ::: []) in
        mapOutcome (\adv => (GatedBy (mkStmt q adv [] [MkColumn (identText (spell (Fixed GateFn))) (TyBuiltin TBool)]), adm))
          (noRelation (BodySelect q)))

  where
    -- One statement of the read prepared (readPrepared), at the read's node.
    preparedFor : {rt : InputRoot} -> (ms : List InputMember) -> List Column -> OwnParams (rosterOf (envOf cs)) (length ms) rt
               -> (ps : List (StmtParam (rosterOf (envOf cs)))) -> PrintedSelect (length ps) -> Outcome (PreparedSpec (installationEvidence rp) (length ms) rt)
    preparedFor ms cols own ps p = readPrepared {rp} env ns rowId (readIR pr).readAt ms cols own ps p

    -- A nested read's children lowered, each recursed on structurally: its statement over the call's input and its
    -- parent's rows (the parent columns bound at their positions), its columns the parent ordinal (int8) and then its
    -- heading's, its rows' wires (its heading's types; the check records no child's wire facts yet) and its own children.
    childrenOf : (ms : List InputMember) -> List (PlannedChild {r = rosterOf (envOf cs)} p) -> Outcome (List (ChildSpec (installationEvidence rp) (length ms)))
    childrenOf _ [] = Done []
    childrenOf ms (MkPlannedChild name card _ positions ps printed _ hd _ grand :: rest) =
      let cols = MkColumn (identText nestOrdinal) (sqlTypeOf env.speller ns TyInt8)
                   :: map (\a => MkColumn (attrNameText a.attributeName) (sqlTypeOf env.speller ns a.attributeTy)) hd.attributes in
      andThen (preparedFor ms cols (childRoot positions) ps printed) (\prepared =>
      andThen (headingWires env (readIR pr).readAt (map (\a => (a, NoWireFacts)) hd.attributes)) (\out =>
      andThen (childrenOf ms grand) (\kids =>
      mapOutcome (\others => MkChildSpec (propKey name.text) card prepared out kids :: others) (childrenOf ms rest))))

    -- A page's cursor as the result carries it: each cursor column's output member, a scalar wire.
    cursorWires : List (PropKey, Wire) -> List1 (Attribute (rosterOf (envOf cs))) -> Outcome (List1 (PropKey, ScalarWire))
    cursorWires outs (c ::: more) = andThen (one c) (\w => mapOutcome (w :::) (traverseO one more))
      where
        one : Attribute (rosterOf (envOf cs)) -> Outcome (PropKey, ScalarWire)
        one a = case findFirst (\kw => keyText (fst kw) == attrNameText a.attributeName) outs of
          Found (k, w) => case readScalar w of
            IsScalar sw => Done (k, sw)
            NotScalar kind => notYet (readIR pr).readAt (PageOrderOfNonScalar kind)
          Missing => ice (Missed (LookupMember MColumn WholeInstallation))

||| One body of a snapshot lowered: shared across every serving principal when it reads no imported relation, or one
||| BodySpec per principal when it reads an imported relation (each principal through its own barrier view).
data LoweredBody : (0 ev : Evidence) -> Nat -> Type where
  SharedBody : BodySpec ev k -> List UserName -> LoweredBody ev k
  PerRoleBody : TotalMap UserName (BodySpec ev k) -> LoweredBody ev k

||| A snapshot lowered: each body's planned reads, found by the body's node among the planned reads, lowered as a read is
||| (lowerRead: its statement, its children and its rows' wires), over the snapshot's one input (every body's members
||| are its parameters', the same list). When no body reads an imported relation, every principal shares one
||| SnapshotCase; when any body reads an imported relation, Plan.Catalogue planned that body once per principal over
||| that principal's barrier views, and the snapshot lowers to RoleSnapshotCase holding each principal's own bodies
||| (every local body shared, every imported body resolved to that principal's barrier view). A snapshot runs ungated,
||| so a body that inherits a gate is refused until a snapshot states its gates (GatedSnapshotBody).
lowerSnapshot : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs}
             -> TotalMap JsonPath (List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
             -> WireEnv (rosterOf (envOf cs)) -> SqlNames -> (Heading (rosterOf (envOf cs)) -> QualIdent)
             -> RootName -> CatalogRender (rosterOf (envOf cs)) -> TotalMap JsonPath (List (PlannedRead {r = rosterOf (envOf cs)} v p)) -> AdmittedSnapshot cs -> Outcome (ProgramSpec (installationEvidence rp))
lowerSnapshot cs readWires env ns rowId root cr plannedByAt a =
  let path = declPath (envOf cs) (snapshotDecl a)
      MkNonEmpty b0 bs = snapshotBodies a in
  andThen (loweredBody b0) (\(n0, pr0, specs0) =>
  let first = fst (head specs0) in
  andThen (classifyBody first n0 specs0) (\lb0 =>
  andThen (traverseO (\b => andThen (loweredBody b) (\(n, _, specs) => classifyBody first n specs)) bs) (\lbs =>
    let allRoles = rolesOf lb0 in
    case allRoles of
      [] => ice (WasEmpty (EmptyOf MPrincipal) (SubjectDecl path))
      r0 :: rs =>
        if any (\lb => rolesOf lb /= allRoles) lbs
          then ice (Disagreed AdmissionAccess (SubjectDecl path))
          else case allShared (lb0 ::: lbs) of
            Just bodies =>
              Done (MkProgramSpec path (readRef pr0).digest path.declName.name.userNameText first.input
                      (map (\x => (x.bodyKey, x.cardinality `delivering` x.output)) (forget bodies)) Columns varlenaMax
                      (SnapshotCase bodies (mapFromList (map (\r => (r, ())) (r0 :: rs)))) Ungated Open)
            Nothing =>
              andThen (traverseO (\r => mapOutcome (\rbs => (r, rbs)) (bodiesFor r (lb0 ::: lbs))) (r0 :: rs)) (\roleCalls =>
                case roleCalls of
                  [] => ice (WasEmpty (EmptyOf MPrincipal) (SubjectDecl path))
                  (_, firstBodies) :: _ =>
                    let shapes = map bodyShape firstBodies in
                    Done (MkProgramSpec path (readRef pr0).digest path.declName.name.userNameText first.input
                            (map (\x => (x.bodyKey, x.cardinality `delivering` x.output)) (forget firstBodies)) Columns varlenaMax
                            (RoleSnapshotCase shapes (mapFromList roleCalls)) Ungated Open)))))
  where
    delivering : Cardinality -> List (PropKey, Wire) -> Wire
    delivering Many out = Array (Record out)
    delivering AtLeastOne out = Array (Record out)
    delivering One out = Record out

    isGated : ProgramSpec (installationEvidence rp) -> Bool
    isGated spec = case spec.gate of
      GatedBy _ => True
      Ungated => False

    -- Every planned read of one body (by its node) lowered as a read: one entry for a body reading no import, or one
    -- entry per serving principal for a body reading an import (Plan.Catalogue.planReady).
    loweredBody : (IdentName, ReadIR (rosterOf (envOf cs)), List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
               -> Outcome (IdentName, PlannedRead {r = rosterOf (envOf cs)} v p, List1 (ProgramSpec (installationEvidence rp), Bool))
    loweredBody (n, ir, _, _) = case entriesAt ir.readAt plannedByAt of
      [] => ice (Missed (LookupDecl (declPath (envOf cs) (snapshotDecl a))))
      pr0 :: prs =>
        andThen (traverseO (\pr => lowerRead {rp} cs readWires env ns rowId root cr pr) (pr0 :: prs)) (\specs =>
          case specs of
            [] => ice (Missed (LookupDecl (declPath (envOf cs) (snapshotDecl a))))
            s0 :: ss =>
              if any (isGated . fst) (s0 :: ss)
                then notYet ir.readAt GatedSnapshotBody
                else Done (n, pr0, s0 ::: ss))

    -- A lowered body as its snapshot's body over the members `ms`: its read's case, its statement and children
    -- carried to `ms` (the same members, the same list) by its members' length.
    bodyAt : (first : ProgramSpec (installationEvidence rp)) -> IdentName -> ProgramSpec (installationEvidence rp)
          -> Outcome (BodySpec (installationEvidence rp) (length first.input))
    bodyAt first n (MkProgramSpec path _ _ ms outs _ _ (ReadCase card prepared kids _) _ _) =
      case decEq (length ms) (length first.input) of
        Yes eq => Done (MkBodySpec (propKey (identNameText n)) card (rewrite sym eq in prepared) (rewrite sym eq in kids) outs)
        No _ => ice (LengthsDiffer PairTableSlots (SubjectDecl path))
    -- Check.Program refused a paged body at its node.
    bodyAt _ _ spec = ice (Disagreed AdmissionAccess (SubjectDecl spec.programPath))

    classifyBody : (first : ProgramSpec (installationEvidence rp)) -> IdentName -> List1 (ProgramSpec (installationEvidence rp), Bool)
                -> Outcome (LoweredBody (installationEvidence rp) (length first.input))
    classifyBody first n ((spec, False) ::: []) =
      mapOutcome (\b => SharedBody b (roleNames spec)) (bodyAt first n spec)
    classifyBody first n specs =
      let path = declPath (envOf cs) (snapshotDecl a) in
      andThen (traverseO one (forget specs)) (\pairs =>
        let m = mapFromList pairs in
        if length (mapKeys m) == length pairs
          then Done (PerRoleBody m)
          else ice (TwoWhereOne TwiceArtifact (SubjectDecl path)))
      where
        one : (ProgramSpec (installationEvidence rp), Bool) -> Outcome (UserName, BodySpec (installationEvidence rp) (length first.input))
        one (spec, _) = case roleNames spec of
          [r] => mapOutcome (\b => (r, b)) (bodyAt first n spec)
          _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl (declPath (envOf cs) (snapshotDecl a))))

    rolesOf : LoweredBody (installationEvidence rp) k -> List UserName
    rolesOf (SharedBody _ rs) = rs
    rolesOf (PerRoleBody m) = mapKeys m

    allShared : List1 (LoweredBody (installationEvidence rp) k) -> Maybe (List1 (BodySpec (installationEvidence rp) k))
    allShared (SharedBody b0 _ ::: rest) = map (b0 :::) (go rest)
      where
        go : List (LoweredBody (installationEvidence rp) k) -> Maybe (List (BodySpec (installationEvidence rp) k))
        go [] = Just []
        go (SharedBody b _ :: more) = map (b ::) (go more)
        go (PerRoleBody _ :: _) = Nothing
    allShared (PerRoleBody _ ::: _) = Nothing

    bodyFor : UserName -> LoweredBody (installationEvidence rp) k -> Outcome (BodySpec (installationEvidence rp) k)
    bodyFor _ (SharedBody b _) = Done b
    bodyFor r (PerRoleBody m) = case lookupMap r m of
      Found b => Done b
      Missing => ice (Missed (LookupDecl (declPath (envOf cs) (snapshotDecl a))))

    bodiesFor : UserName -> List1 (LoweredBody (installationEvidence rp) k) -> Outcome (List1 (BodySpec (installationEvidence rp) k))
    bodiesFor r (x ::: xs) =
      andThen (bodyFor r x) (\b => mapOutcome (b :::) (traverseO (bodyFor r) xs))

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's grizzle roles and logins

||| Each declared principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
||| and its writer role (`w__<root>__<principal>`, the owner of its write functions), named by the naming rule.
export
grizzleRolesOf : RootName -> List DeclPath -> Outcome DdlRoles
grizzleRolesOf root ps = mapOutcome ddlRoles (traverseO one ps)
  where
    one : DeclPath -> Outcome GrizzleRole
    one p = case author p.declName.name.userNameText of
      Found u => Done (MkGrizzleRole p (spell (ReadRole root u)) (spell (WriterRole root u)))
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl p)))

||| Each declared login of the checked installation, minted once: its role (`l__<root>__<login>`), and the objects
||| that create it, its CONNECT on the database (owned by the login: granted with it, revoked with it) and its memberships
||| (each principal it serves, whose read role it enters by SET ROLE alone). The
||| internals objects grant to the same roles (Migrate.AdminFunctions.internalsObjects), so the CREATE ROLE and every
||| grant to a login name one role.
loginObjects : (cs : CheckedSchema) -> RootName -> DdlRoles -> Outcome (List (RoleRef LoginRole), List (DbObject ev))
loginObjects cs root rs =
  mapOutcome (\ls => (map fst ls, concatMap snd ls)) (traverseO login (declarations (envOf cs) KLogin))
  where
    login : Decl (envOf cs) KLogin -> Outcome (RoleRef LoginRole, List (DbObject ev))
    login l = let u = declIdent (envOf cs) l in
        let n = spell (LoginRole root u)
            ref = the (RoleRef LoginRole) (roleRef (MkRoleObj n LoginRole (loginConnections cs l))) in
        mapOutcome (\ms => (ref, DbRole (MkRoleObj n LoginRole (loginConnections cs l)) :: DbGrant LoginRole (GrantConnect ref) :: ms))
          (traverseO (member ref) (neToList (loginPrincipals cs l)))
      where
        member : RoleRef LoginRole -> Decl (envOf cs) KPrincipal -> Outcome (DbObject ev)
        member lr p = case rolesOf rs (declPath (envOf cs) p) of
          Found (r, _) => Done (DbMembership (MkMembershipObj r lr))
          Missing => notYet (declAt (envOf cs) l) (LoginPrincipalServesNothing (declName (envOf cs) l) (declName (envOf cs) p))

-- ---------------------------------------------------------------------------------------------------------------
-- A planned write's program: one write function a principal, its statements the planner's

-- A probe as a check runs it: its single SELECT, its select list's labels in order (the planner names each), and its
-- plan's advice for that SELECT.
record ProbeOf (ar : Nat) where
  constructor MkProbeOf
  query : SelectStmt ar
  keys : List1 SqlIdent
  planned : Advice
  0 byPlan : PlanAdvised (BodySelect query) planned

firstSelectCore : SelectBody ar -> SelectCore ar
firstSelectCore (BodySingle c) = c
firstSelectCore (BodyUnion _ c _) = c

||| A probe's SELECT and its output column labels in order (its first arm's select list, a union's arms sharing one
||| heading; expressions and mark terms alike). A non-SELECT body is ShapeNotOneBlock.
export
probeBodyKeys : {0 ar : Nat} -> SqlBody ar -> Outcome (SelectStmt ar, List1 SqlIdent)
probeBodyKeys (BodySelect q@(MkSelectStmt _ body _ _ _)) =
    let MkSelectCore _ (i ::: is) _ _ _ _ = firstSelectCore body in
    andThen (label i) (\k => mapOutcome (\ks => (q, k ::: ks)) (traverseO label is))
  where
    label : SelectItem ar -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label (SelectTerm _ (Labelled n)) = Done n
    label _ = ice (Unproduced ShapeNotProjecting WholeInstallation)
probeBodyKeys _ = ice (Unproduced ShapeNotOneBlock WholeInstallation)

||| The output column labels of a read-back SELECT (its first arm's select list, a union's arms sharing one heading;
||| expressions and mark terms alike).
export
selectLabelsOf : {0 ar : Nat} -> DeclPath -> SelectStmt ar -> Outcome (List SqlIdent)
selectLabelsOf path (MkSelectStmt _ body _ _ _) =
  let MkSelectCore _ items _ _ _ _ = firstSelectCore body in
  traverseO label (forget items)
  where
    label : SelectItem ar -> Outcome SqlIdent
    label (SelectExpr _ (Labelled x)) = Done x
    label (SelectTerm _ (Labelled x)) = Done x
    label _ = ice (Unproduced ShapeNotProjecting (SubjectDecl path))

probeKeys : {0 ar : Nat} -> Grizzle.Plan.Statement.Stmt {r} p ar -> Outcome (ProbeOf ar)
probeKeys (MkStmt body@(BodySelect q) adv by _ _ _) =
  mapOutcome (\(_, ks) => MkProbeOf q ks adv by) (probeBodyKeys body)
probeKeys _ = ice (Unproduced ShapeNotOneBlock WholeInstallation)

||| A write's commit-time or imported-FK law judge as the installation's objects need it: the function, each local
||| relation and imported barrier view its probe reads, and the writer roles calling it (each needs USAGE on the
||| internals schema holding it).
record JudgedFn where
  constructor MkJudgedFn
  function : FunctionObj
  reads : List QualName
  importReads : List (QualName, QualIdent)
  ||| The relations whose rows its probe locks (a lock CTE, FOR SHARE or FOR KEY SHARE): PostgreSQL takes a row lock
  ||| only for a role holding UPDATE on a column of the table, under its UPDATE policies.
  locks : List QualName
  callers : List (RoleRef WriterRole)

-- A probe statement's reads: local tables, imported barrier views, and locked local tables.
probeLocalReads : Grizzle.Plan.Statement.Stmt {r} p ar -> List QualName
probeLocalReads st = nub (concatMap (\o => case o.owner of { OwnRelation q _ => [q]; _ => [] }) st.occurrences)

probeImportReads : Grizzle.Plan.Statement.Stmt {r} p ar -> List (QualName, QualIdent)
probeImportReads st = nub (concatMap (\o => case o.owner of { Imported q v => [(q, v)]; _ => [] }) st.occurrences)

probeLocks : Grizzle.Plan.Statement.Stmt {r} p ar -> List QualName
probeLocks st = nub (concatMap (\o => case (o.owner, o.lock) of
                                        (_, Unlocked) => []
                                        (OwnRelation q _, _) => [q]
                                        _ => []) st.occurrences)

-- Deduplicate and canonically sort role references by spelled identifier text, so content hashes and
-- GRANT EXECUTE lists never depend on discovery order or repeat a caller.
canonicalRoleRefs : List (RoleRef k) -> List (RoleRef k)
canonicalRoleRefs = sortBy (\a, b => compare (identText (roleIdent a)) (identText (roleIdent b)))
                  . nubBy (\a, b => roleIdent a == roleIdent b)

-- Mint an InternalsRole law judge for one probe statement, binding only the body parameters the probe actually uses.
mintJudgeStmt : {ar, args : Nat} -> RootName -> AdviceMode -> JsonPath
             -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
             -> Grizzle.Plan.Statement.Stmt {r} p ar -> ProbeOf ar
             -> Outcome (SqlExpr ar NotNull, JudgedFn)
mintJudgeStmt root advice at writers binds fps st pk =
  let owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
      used = paramsUsed pk.query in
  case reparamSelect used pk.query of
    Nothing => ice (Missed (LookupMember MParameter WholeInstallation))
    Just v0 =>
      let (ps ** v) = judged used v0 in
      case decEq (length ps + 0 <= 100) True of
        No _ => notYet at WriteOverParameterLimit
        Yes fits =>
          let sortedWriters = canonicalRoleRefs writers
              content = contentOf JudgeFn (bytesFromUtf8 (adviceModeText advice ++ "\n"
                          ++ render (judgeSql advice v0 st.advice pk.keys) ++ "\n"
                          ++ joinBy "," (map (\q => printType q.type) ps) ++ "\n"
                          ++ joinBy "," (map (identText . roleIdent) sortedWriters)))
              name = spellIn (InternalsSchema root) (Content JudgeFn content)
              call = EFnCall (Installed (Named name)) (map EParam used) in
          Done (call, MkJudgedFn (mintJudge name ps fits owner v st.advice pk.keys sortedWriters advice)
                        (probeLocalReads st) (probeImportReads st) (probeLocks st) sortedWriters)
  where
    paramTy : BodyParam args -> SqlType
    paramTy (FromArg i) = (index i fps).type
    paramTy (FromBundle _ _ ty) = ty
    paramTy (FromLocal ty _) = ty
    judgeParams : Bits32 -> List (Fin ar) -> List FnParam
    judgeParams _ [] = []
    judgeParams i (k :: ks) = MkFnParam (spell (ParamName i)) (paramTy (index k binds)) :: judgeParams (i + 1) ks
    judgeParamsLength : (i : Bits32) -> (ks : List (Fin ar)) -> length (judgeParams i ks) = length ks
    judgeParamsLength _ [] = Refl
    judgeParamsLength i (_ :: ks) = cong S (judgeParamsLength (i + 1) ks)
    judged : (ks : List (Fin ar)) -> SelectStmt (length ks) -> (ps : List FnParam ** SelectStmt (length ps))
    judged ks v = (judgeParams 1 ks ** replace {p = SelectStmt} (sym (judgeParamsLength 1 ks)) v)

-- A native foreign key's refusal arm: its planned probe, answering the submitted foreign-key projection no parent row
-- holds, re-raised as 23503 naming the key. A cross-installation FK probe reads an imported law barrier view and runs
-- through an InternalsRole judge (`JudgeNativeRefusal`).
fkRefusal : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
         -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
         -> NativeCheck {r} p ar -> Outcome (NativeRefusal (installationEvidence rp) ar, List JudgedFn)
fkRefusal root advice at writers binds fps c =
  andThen (probeKeys c.probe.probe) $ \pk =>
  case probeImportReads c.probe.probe of
    [] => Done (MkNativeRefusal ForeignKeyViolation c.probe.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan), [])
    (_ :: _) =>
      mapOutcome (\(call, jfn) => (JudgeNativeRefusal ForeignKeyViolation c.probe.violation.name call, [jfn]))
        (mintJudgeStmt root advice at writers binds fps c.probe.probe pk)

-- A native secondary unique, partial unique, or overlap exclusion refusal arm of a put or keyed update: caught by
-- `PlNative` / `PlKeyed` when PostgreSQL raises 23505 or 23P01 naming its constraint. Any table-reading probe runs
-- through an InternalsRole judge (`JudgeNativeRefusal`) so scoped writer RLS never hides colliding rows.
indexRefusal : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
            -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
            -> IndexProbe {r} p ar -> Outcome (NativeRefusal (installationEvidence rp) ar, List JudgedFn)
indexRefusal root advice at writers binds fps ix = case ix of
  UniqueNativeProbe np => lowerOne PlPgSql.UniqueViolation np.violation np.probe
  ExclusionNativeProbe np => lowerOne PlPgSql.ExclusionViolation np.violation np.probe
  where
    lowerOne : NativeCondition -> Violation -> Grizzle.Plan.Statement.Stmt {r} p ar
            -> Outcome (NativeRefusal (installationEvidence rp) ar, List JudgedFn)
    lowerOne cond v st =
      andThen (probeKeys st) $ \pk =>
      case (probeLocalReads st, probeImportReads st) of
        ([], []) => Done (MkNativeRefusal cond v.name pk.keys pk.query (byPlan pk.planned pk.byPlan), [])
        _ =>
          mapOutcome (\(call, jfn) => (JudgeNativeRefusal cond v.name call, [jfn]))
            (mintJudgeStmt root advice at writers binds fps st pk)

-- The changes the planner plans: an insert that skips a submitted row its key already holds (ON CONFLICT DO NOTHING),
-- accepting it where the stored row is the same (ReplayIdentical's probe, a check) or where the key is the whole row
-- (IdenticalByKey). A put replaces the non-key columns after checking that the input has one row per key.
-- A first-writer-wins insert reads the stored row back, which no write lowers yet; an update or a
-- delete reaching the lowering is an internal error (writeReady refuses them before any statement exists).
plannedChange : JsonPath -> WriteAccess {r} p ar -> Outcome ()
plannedChange _ (InsertRows _ _ IdenticalByKey _ _) = Done ()
plannedChange _ (InsertRows _ _ (ReplayIdentical _) _ _) = Done ()
plannedChange _ (InsertRows _ _ (ReplaceByKey _ _ _) _ _) = Done ()
-- ON CONFLICT DO NOTHING leaves the winner intact. The program's subsequent read-back
-- observes it in a new READ COMMITTED statement after any competing inserter resolves.
plannedChange _ (InsertRows _ _ FirstWriterWins _ _) = Done ()
plannedChange _ (UpdateByKey _ _ _ _) = Done ()
plannedChange _ (DeleteByKey _ _) = Done ()

-- An insert's input checks: 23514 under the check's name, the submitted keys in DETAIL.
inputChecksOf : WriteAccess {r} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar))
inputChecksOf (InsertRows _ _ conflict ccs _) =
  andThen (traverseO (\cc => mapOutcome (\pk => PlCheck GuardDefault (MkCheckSpec CheckViolation cc.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan)))
                                (probeKeys cc.probe)) ccs) $ \checks =>
  case conflict of
    ReplaceByKey _ pr _ =>
      mapOutcome (\pk => checks ++ [PlCheck GuardDefault (MkCheckSpec KeyConflict pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan))])
        (probeKeys pr.probe)
    _ => Done checks
inputChecksOf _ = Done []

||| One planned statement as its write function's: an insert's input checks first, then a change's statement, run
||| for its effect under its own advice; one PostgreSQL checks natively (its foreign keys) in a block of its own, each
||| key's error re-raised with its probe's keys (PlNative); a required row's guard, before the first change, as a check
||| raising 23514 under grizzle__guard with the submitted keys no source row matches.
-- An update or delete by key's statement's labels: its first arm's select list, the key columns then the reason.
keyedLabels : {0 ar : Nat} -> JsonPath -> Grizzle.Plan.Statement.Stmt {r} p ar -> Outcome (List1 SqlIdent, SqlIdent)
keyedLabels at st = case st.sql of
  BodySelect (MkSelectStmt _ body _ _ _) => case firstSelectCore body of
    MkSelectCore _ items _ _ _ _ => andThen (traverseO label (forget items)) (\ls => case (init' ls, last' ls) of
      (Just (k :: ks), Just r) => Done (k ::: ks, r)
      _ => ice (WasEmpty (EmptyOf MKey) (SubjectNode at)))
  _ => ice (Unproduced ShapeNotProjecting (SubjectNode at))
  where
    label : SelectItem ar -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label (SelectTerm _ (Labelled n)) = Done n
    label _ = ice (Missed (LookupMember MColumn (SubjectNode at)))

-- An update or delete by key: its statement run once, its unheld and doubled keys refused under its key constraint,
-- with any touched secondary unique, partial unique, or overlap exclusion constraints caught natively.
keyedStmt : JsonPath -> KeyedRefusals -> Grizzle.Plan.Statement.Stmt {r} p ar
         -> List (NativeRefusal (installationEvidence rp) ar)
         -> Outcome (List (PlStmt (installationEvidence rp) ar))
keyedStmt at rs st refs = andThen (keyedLabels at st) (\(ks, r) =>
  if rs.missing.name /= rs.twice.name then ice (Disagreed RefusalSpecsDisagree (SubjectNode at))
  else Done [PlKeyed st.sql (byPlan st.advice st.advised) r ks rs.missing.name refs])

||| A write's stored-relation maintenance call helper (`m__*`) as the installation's objects need it: the function
||| (SECURITY DEFINER owned by the internals role), each local relation and imported barrier view its affected-key
||| discovery reads (and any local relation it locks), and the writer roles calling it (each needs USAGE on the
||| internals schema holding it).
record MaintainHelper where
  constructor MkMaintainHelper
  function : FunctionObj
  reads : List QualName
  importReads : List (QualName, QualIdent)
  locks : List QualName
  callers : List (RoleRef WriterRole)

||| One `MaintainCall` statement lowered: when its affected-key discovery reads no table or imported view (purely over
||| submitted/local parameters), it runs inline in the writer function and calls the stored relation's maintenance
||| function directly; when it reads any local relation or imported view, it is lifted into an internals-owned
||| SECURITY DEFINER helper (`m__*`, Ddl.Function.mintMaintainCall) over the exact body parameters it uses, so the
||| writer role never needs SELECT on those tables and no claim-scoped writer RLS policy can hide rows from maintenance.
maintainCallOf : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
              -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
              -> Grizzle.Plan.Statement.Stmt {r} p ar
              -> Outcome (List (PlStmt (installationEvidence rp) ar), List MaintainHelper)
maintainCallOf root advice at writers binds fps st = case (probeLocalReads st, probeImportReads st) of
  ([], []) => Done ([PlRun st.sql (byPlan st.advice st.advised) NoCapture], [])
  (reads, impReads) => case st.sql of
    BodySelect q =>
      let used = paramsUsed q in
      case reparamSelect used q of
        Nothing => ice (Missed (LookupMember MParameter WholeInstallation))
        Just q0 =>
          let (ps ** q') = reparamed used q0 in
          case decEq (length ps + 0 <= 100) True of
            No _ => notYet at WriteOverParameterLimit
            Yes fits =>
              let sortedWriters = canonicalRoleRefs writers
                  content = contentOf MaintainCallFn (bytesFromUtf8 (adviceModeText advice ++ "\n"
                              ++ render (maintainCallSql advice q0 st.advice) ++ "\n"
                              ++ joinBy "," (map (\x => printType x.type) ps) ++ "\n"
                              ++ joinBy "," (map (identText . roleIdent) sortedWriters)))
                  name = spellIn (InternalsSchema root) (Content MaintainCallFn content)
                  call = EFnCall (Installed (Named name)) (map EParam used) in
              Done ([PlMaintainCall call],
                    [MkMaintainHelper (mintMaintainCall name ps fits owner q' st.advice sortedWriters advice) reads impReads (probeLocks st) sortedWriters])
    _ => ice (Unproduced ShapeNotProjecting (SubjectNode at))
  where
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    paramTy : BodyParam args -> SqlType
    paramTy (FromArg i) = (index i fps).type
    paramTy (FromBundle _ _ ty) = ty
    paramTy (FromLocal ty _) = ty
    helperParams : Bits32 -> List (Fin ar) -> List FnParam
    helperParams _ [] = []
    helperParams i (k :: ks) = MkFnParam (spell (ParamName i)) (paramTy (index k binds)) :: helperParams (i + 1) ks
    helperParamsLength : (i : Bits32) -> (ks : List (Fin ar)) -> length (helperParams i ks) = length ks
    helperParamsLength _ [] = Refl
    helperParamsLength i (_ :: ks) = cong S (helperParamsLength (i + 1) ks)
    reparamed : (ks : List (Fin ar)) -> SelectStmt (length ks) -> (ps : List FnParam ** SelectStmt (length ps))
    reparamed ks s = (helperParams 1 ks ** replace {p = SelectStmt} (sym (helperParamsLength 1 ks)) s)

-- Whether a violation's constraint is disclosed beyond some serving principal's RLS view (so its post-insert probe
-- must run through an InternalsRole judge rather than under the writer role's RLS).
violationDisclosed : List DeclPath -> Violated -> Bool
violationDisclosed ds (ViolatesUnique ref) = elem (constraintPath ref) ds
violationDisclosed ds (ViolatesConstraint ref) = elem (constraintPath ref) ds
violationDisclosed _ _ = False

-- Split top-level AND conjuncts from a SQL boolean expression.
splitAndExpr : SqlExpr ar NotNull -> List (SqlExpr ar NotNull)
splitAndExpr (EBinOp OpAnd a b) = splitAndExpr a ++ splitAndExpr b
splitAndExpr e = [e]

-- Extract top-level `(lhs, rhs)` equality pairs from a `WhereClause`.
whereEqualities : WhereClause ar -> List (SqlExpr ar NotNull, SqlExpr ar NotNull)
whereEqualities NoWhere = []
whereEqualities (WhereExpr (c ::: cs)) = concatMap one (c :: cs)
  where
    eqOf : SqlExpr ar NotNull -> List (SqlExpr ar NotNull, SqlExpr ar NotNull)
    eqOf (EBinOp OpEq a b) = [(a, b)]
    eqOf _ = []
    one : Conjunct ar -> List (SqlExpr ar NotNull, SqlExpr ar NotNull)
    one (Holds e) = concatMap eqOf (splitAndExpr e)
    one _ = []

-- Walk top-level FROM items (inner/cross joins only) collecting `(table, alias)` pairs and ON-clause equalities.
mutual
  fromTablesAndEqs : FromItem ar -> (List (QualIdent, SqlIdent), List (SqlExpr ar NotNull, SqlExpr ar NotNull))
  fromTablesAndEqs (FromTable (Named q) a) = ([(q, a)], [])
  fromTablesAndEqs (FromJoin (InnerJoin on) l r) =
    let (lt, le) = fromTablesAndEqs l
        (rt, re) = fromTablesAndEqs r
        oe = concatMap (\e => case e of { EBinOp OpEq a b => [(a, b)]; _ => [] }) (splitAndExpr on) in
    (lt ++ rt, le ++ re ++ oe)
  fromTablesAndEqs (FromJoin CrossJoin l r) =
    let (lt, le) = fromTablesAndEqs l
        (rt, re) = fromTablesAndEqs r in
    (lt ++ rt, le ++ re)
  fromTablesAndEqs _ = ([], [])

  fromsTablesAndEqs : List (FromItem ar) -> (List (QualIdent, SqlIdent), List (SqlExpr ar NotNull, SqlExpr ar NotNull))
  fromsTablesAndEqs [] = ([], [])
  fromsTablesAndEqs (f :: fs) =
    let (t0, e0) = fromTablesAndEqs f
        (ts, es) = fromsTablesAndEqs fs in
    (t0 ++ ts, e0 ++ es)

-- Parse a native FK violation probe (`SELECT ... FROM unnest(p_0, ...) AS g(c_0, ...) WHERE NOT EXISTS (SELECT 1 FROM parent AS p WHERE p.pk_i = g.fk_i AND ...)`)
-- into `(parentQual, fkBindings)` where each binding pairs a parent column name with the body parameter `Fin ar` carrying that FK value.
parseFkProbe : {0 ar : Nat} -> SelectStmt ar -> Maybe (QualIdent, List1 (SqlIdent, Fin ar))
parseFkProbe (MkSelectStmt [] (BodySingle (MkSelectCore _ _ [FromUnnest arrs unnestAlias (FnCols colNames)] (WhereExpr (NotExistsIn sub ::: [])) [] NoHaving)) _ _ _) =
  case sub of
    MkSelectStmt [] (BodySingle (MkSelectCore _ _ [FromTable (Named parentQ) pAlias] wh [] NoHaving)) _ _ _ =>
      let colToParam = paramCols (forget arrs) colNames
          eqs = whereEqualities wh in
      case traverse (matchEq pAlias colToParam) eqs of
        Just (b0 :: bs) => Just (parentQ, b0 ::: bs)
        _ => Nothing
    _ => Nothing
  where
    paramCols : List (SqlExpr ar NotNull) -> List SqlIdent -> List (SqlIdent, Fin ar)
    paramCols (EParam k :: es) (c :: cs) = (c, k) :: paramCols es cs
    paramCols _ _ = []

    lookupCol : SqlIdent -> List (SqlIdent, Fin ar) -> Maybe (Fin ar)
    lookupCol _ [] = Nothing
    lookupCol target ((c, k) :: rest) = if c == target then Just k else lookupCol target rest

    matchEq : SqlIdent -> List (SqlIdent, Fin ar) -> (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Maybe (SqlIdent, Fin ar)
    matchEq pAlias m (ECol a1 c1, ECol a2 c2) =
      if a1 == pAlias && a2 == unnestAlias then map (\k => (c1, k)) (lookupCol c2 m)
      else if a2 == pAlias && a1 == unnestAlias then map (\k => (c2, k)) (lookupCol c1 m)
      else Nothing
    matchEq _ _ _ = Nothing
parseFkProbe _ = Nothing

-- Whether a native FK check is provably satisfied by a post-lock `SplitFill` that already inner-joined the exact
-- parent table on every FK column pair, while no change of this write deletes from or updates that parent table.
-- PostgreSQL's native FK constraint remains installed and active; omitting the unreachable `BEGIN ... EXCEPTION`
-- wrapper eliminates happy-path subtransaction allocation.
fkSatisfiedBySplitRead : {0 ar : Nat} -> List QualIdent -> List (SplitFill ev ar) -> NativeCheck {r} p ar -> Bool
fkSatisfiedBySplitRead mutatedParents postLockFills nc =
  case (probeImportReads nc.probe.probe, nc.probe.probe.sql) of
    ([], BodySelect q) => case parseFkProbe q of
      Just (parentQ, bindings) =>
        if elem parentQ mutatedParents then False
        else any (fillProves parentQ bindings) postLockFills
      Nothing => False
    _ => False
  where
    exprText : SqlExpr ar NotNull -> String
    exprText e = printSelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr e DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset)

    sameExpr : SqlExpr ar NotNull -> SqlExpr ar NotNull -> Bool
    sameExpr a b = exprText a == exprText b

    colEquated : SqlIdent -> SqlIdent -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Bool
    colEquated pAlias pCol targetExpr eqs =
      let pExpr = ECol pAlias pCol in
      sameExpr pExpr targetExpr
        || any (\(l, r) => (sameExpr l pExpr && sameExpr r targetExpr) || (sameExpr r pExpr && sameExpr l targetExpr)) eqs

    projForParam : List (Fin ar) -> List (SelectItem ar) -> Fin ar -> Maybe (SqlExpr ar NotNull)
    projForParam (k :: ks) (SelectExpr e _ :: is) target =
      if k == target then Just e else projForParam ks is target
    projForParam (_ :: ks) (_ :: is) target = projForParam ks is target
    projForParam _ _ _ = Nothing

    fillProves : QualIdent -> List1 (SqlIdent, Fin ar) -> SplitFill ev ar -> Bool
    fillProves parentQ bindings sf = case sf.query of
      MkSelectStmt [] (BodySingle (MkSelectCore _ selItems fromItems wh _ _)) _ _ _ =>
        let (tbls, joinEqs) = fromsTablesAndEqs fromItems
            allEqs = whereEqualities wh ++ joinEqs
            parentAliases = map snd (filter (\(q, _) => q == parentQ) tbls)
            intoList = forget sf.into
            itemList = forget selItems in
        any (\pAlias =>
          all (\(pCol, paramFin) =>
            case projForParam intoList itemList paramFin of
              Just projE => colEquated pAlias pCol projE allEqs
              Nothing => False) (forget bindings)) parentAliases
      _ => False

lookupRcGuard : Nat -> List (Nat, SqlIdent, Fin ar) -> CheckGuard ar
lookupRcGuard _ [] = GuardDefault
lookupRcGuard ch ((c, rcVar, leadArr) :: rest) =
  if ch == c then GuardRowCountLt rcVar leadArr else lookupRcGuard ch rest

lookupRcVar : Nat -> List (Nat, SqlIdent, Fin ar) -> Maybe SqlIdent
lookupRcVar _ [] = Nothing
lookupRcVar ch ((c, rcVar, _) :: rest) =
  if ch == c then Just rcVar else lookupRcVar ch rest

||| `capture` is how a change's statement keeps what it returns: an insert a read-back reads the added tuples of appends
||| its RETURNING columns to its relation's AddedColumn locals (Capture's AppendColumns), every other runs for its effect
||| (or captures `ROW_COUNT` into a local when gating post-insert conflict checks).
plStmtOf : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
        -> (disclosed : List DeclPath)
        -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
        -> List QualIdent -> List (SplitFill (installationEvidence rp) ar) -> List (Nat, SqlIdent, Fin ar)
        -> Capture -> PlannedStmt {r} p ar
        -> Outcome (List (PlStmt (installationEvidence rp) ar), List JudgedFn, List MaintainHelper)
-- A change's lock groups are the function's lock statement's (the robust plan's takes for this program), so its
-- statement runs as it is.
plStmtOf root advice at _ writers binds fps _ _ _ _ (ChangeStmt _ (UpdateByKey _ _ rs ixs) st []) =
  andThen (traverseO (indexRefusal {rp} root advice at writers binds fps) ixs) $ \ixRefs =>
  let (refs, js) = unzip ixRefs in
  mapOutcome (\xs => (xs, concat js, [])) (keyedStmt at rs st refs)
plStmtOf _ _ at _ _ _ _ _ _ _ _ (ChangeStmt _ (DeleteByKey _ rs) st []) = mapOutcome (\xs => (xs, [], [])) (keyedStmt at rs st [])
plStmtOf _ _ at _ _ _ _ _ _ _ _ (ChangeStmt _ (UpdateByKey _ _ _ _) _ (_ :: _)) = ice (Unproduced (ShapeWriteOp Update) (SubjectNode at))
plStmtOf _ _ at _ _ _ _ _ _ _ _ (ChangeStmt _ (DeleteByKey _ _) _ (_ :: _)) = ice (Unproduced (ShapeWriteOp Delete) (SubjectNode at))
plStmtOf root advice at _ writers binds fps mutatedParents postLockFills rcMap cap (ChangeStmt ch access st checks) =
  let ixs : List (IndexProbe {r} p ar)
      ixs = case access of
        InsertRows _ _ (ReplaceByKey _ _ ps) _ _ => ps
        _ => []
      effCap : Capture
      effCap = case (cap, lookupRcVar ch rcMap) of
        (NoCapture, Just rcVar) => RowCountInto rcVar
        _ => cap
      liveChecks : List (NativeCheck {r} p ar)
      liveChecks = filter (not . fkSatisfiedBySplitRead mutatedParents postLockFills) checks in
  andThen (plannedChange at access) (\_ => andThen (inputChecksOf access) (\pre =>
    andThen (traverseO (fkRefusal {rp} root advice at writers binds fps) liveChecks) (\fkRefs =>
    andThen (traverseO (indexRefusal {rp} root advice at writers binds fps) ixs) (\ixRefs =>
      let (fks, fkJs) = unzip fkRefs
          (ixRs, ixJs) = unzip ixRefs
          allRefs : List (NativeRefusal (installationEvidence rp) ar)
          allRefs = fks ++ ixRs
          allJs : List JudgedFn
          allJs = concat fkJs ++ concat ixJs in
      case allRefs of
        [] => Done (pre ++ [PlRun st.sql (byPlan st.advice st.advised) effCap], allJs, [])
        (r0 :: rs) => Done (pre ++ [PlNative st.sql (byPlan st.advice st.advised) effCap (r0 ::: rs)], allJs, [])))))
plStmtOf root advice at _ writers binds fps _ _ _ _ (GuardBeforeEffects v st) =
  andThen (probeKeys st) $ \pk => case v.ref of
    ViolatesConstraint (ConstraintDecl _) => case (probeLocalReads st, probeImportReads st) of
      ([], []) => Done ([PlCheck GuardDefault (MkCheckSpec CheckViolation v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))], [], [])
      _ => mapOutcome (\(call, jfn) => ([PlJudgeCheck GuardDefault CheckViolation v.name call], [jfn], []))
             (mintJudgeStmt root advice at writers binds fps st pk)
    _ => Done ([PlCheck GuardDefault (MkCheckSpec CheckViolation v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))], [], [])
-- a family append's statements: its owners' lock and advance run for their effect, its positions' check raises 23514
-- under the sequence's name with the members it refuses
plStmtOf _ _ _ _ _ _ _ _ _ _ _ (AppendRun _ st) = Done ([PlRun st.sql (byPlan st.advice st.advised) NoCapture], [], [])
plStmtOf _ _ _ _ _ _ _ _ _ _ _ (AppendCheck _ v st) =
  mapOutcome (\pk => ([PlCheck GuardDefault (MkCheckSpec CheckViolation v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))], [], [])) (probeKeys st)
-- a call of a stored relation's maintenance: run inline when it reads no table or import, or in an internals-owned helper otherwise
plStmtOf root advice at _ writers binds fps _ _ _ _ (MaintainCall _ st) =
  mapOutcome (\(ps, mhs) => (ps, [], mhs)) (maintainCallOf {rp} root advice at writers binds fps st)
-- a unique index's or exclusion's check of an insert runs right after its insert (in planInsert's order: before later
-- inserts' foreign keys, which would otherwise see a silently skipped parent row and raise 23503 instead of 23505/23P01).
-- When the constraint is disclosed beyond a serving principal's RLS view, lift it into an InternalsRole judge so scoped
-- writer RLS never hides colliding rows.
plStmtOf root advice at disclosed writers binds fps _ _ rcMap _ (ExclusionCheck ch v st) =
  let g = lookupRcGuard ch rcMap in
  andThen (probeKeys st) $ \pk =>
  if violationDisclosed disclosed v.ref && not (isNil (probeLocalReads st))
    then mapOutcome (\(call, jfn) => ([PlJudgeCheck g RangeConflict v.name call], [jfn], []))
           (mintJudgeStmt root advice at writers binds fps st pk)
    else Done ([PlCheck g (MkCheckSpec RangeConflict v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))], [], [])
plStmtOf root advice at disclosed writers binds fps _ _ rcMap _ (UniqueCheck ch pr) =
  let g = lookupRcGuard ch rcMap in
  andThen (probeKeys pr.probe) $ \pk =>
  if violationDisclosed disclosed pr.violation.ref && not (isNil (probeLocalReads pr.probe))
    then mapOutcome (\(call, jfn) => ([PlJudgeCheck g KeyConflict pr.violation.name call], [jfn], []))
           (mintJudgeStmt root advice at writers binds fps pr.probe pk)
    else Done ([PlCheck g (MkCheckSpec KeyConflict pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan))], [], [])

||| The body's checks the function runs itself, after every statement, each raising when its SELECT answers any row,
||| every violating row's key (its select list's columns, named by the planner) in DETAIL: each replayed insert's probe
||| (23505, naming the key: a submitted row its key already holds with another row). A commit-time probe of a law is its
||| judge's (judgesOf), never the function's own.
checksOf : {0 ar : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> List (Nat, SqlIdent, Fin ar) -> List (PlannedStmt {r} p ar)
        -> Outcome (List (FnCheck (installationEvidence rp) ar))
checksOf rcMap sts = mapOutcome concat (traverseO one sts)
  where
    one : PlannedStmt {r} p ar -> Outcome (List (FnCheck (installationEvidence rp) ar))
    one (ChangeStmt ch (InsertRows _ _ (ReplayIdentical pr) _ _) _ _) =
      let g = lookupRcGuard ch rcMap in
      mapOutcome (\pk => [RunCheck g (MkCheckSpec KeyConflict pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan))]) (probeKeys pr.probe)
    one _ = Done []

stmtOfPlanned : PlannedStmt {r} p ar -> Grizzle.Plan.Statement.Stmt {r} p ar
stmtOfPlanned (GuardBeforeEffects _ s) = s
stmtOfPlanned (ChangeStmt _ _ s _) = s
stmtOfPlanned (AppendRun _ s) = s
stmtOfPlanned (AppendCheck _ _ s) = s
stmtOfPlanned (MaintainCall _ s) = s
stmtOfPlanned (UniqueCheck _ pr) = pr.probe
stmtOfPlanned (ExclusionCheck _ _ st) = st

||| A relation input's guard: its row array, the function's parameter `p_k` of its `$k`, checked before any statement
||| (one-dimensional, holding no NULL row nor NULL column).
guardsOf : List (Fin n, SentParam r) -> List RowsGuard
guardsOf ps = mapMaybe (\b => case b of { BoundRows _ v _ => Just (MkRowsGuard v); _ => Nothing }) (runsOf ps)

||| A write's caller patterns (PlPgSql PatternGuard): each pattern-typed scalar parameter, and each pattern column of a
||| relation parameter, as its function parameter `p_k`, checked under its mode and refused under `pattern <param>` (a
||| column's `pattern <param>.<attribute>`). A parameter's and an attribute's names hold no U+0000 (the checker
||| admitted them as names), so each constraint's text is one.
patternsOf : List (Fin n, SentParam r) -> List PatternGuard
patternsOf = concatMap one
  where
    guard : SqlIdent -> PatternShape -> MatchMode -> String -> List PatternGuard
    guard v sh m name = case textLit ("pattern " ++ name) of
      IsTextLit (LitText t) => [MkPatternGuard v sh m t]
      _ => []
    one : (Fin n, SentParam r) -> List PatternGuard
    one (k, (ScalarArg n (TyPattern m) ** _)) = guard (paramIdent k) OneSource m n
    one (k, (RowsArg n h ** _)) =
      concatMap (\a => case a.attributeTy of
                         TyPattern m => guard (paramIdent k) (EachSource (spell (attrColumn a.attributeName))) m (n ++ "." ++ attrNameText a.attributeName)
                         _ => []) h.attributes
    one _ = []

||| A write function's parameters: each sent parameter, in `$k` order, `p_k` of its type.
fnParamsOf : RosterSpell r -> SqlNames -> (Heading r -> QualIdent) -> (ps : List (Fin n, SentParam r)) -> Vect (length ps) FnParam
fnParamsOf _ _ _ [] = []
fnParamsOf n ns rowId ((k, c) :: rest) = MkFnParam (paramIdent k) (stmtParamType n ns rowId c) :: fnParamsOf n ns rowId rest

||| Each sent parameter's SQL type, in `$k` order.
sentTypesOf : RosterSpell r -> SqlNames -> (Heading r -> QualIdent) -> (ps : List (Fin n, SentParam r)) -> Vect (length ps) SqlType
sentTypesOf _ _ _ [] = []
sentTypesOf n ns rowId ((_, c) :: rest) = stmtParamType n ns rowId c :: sentTypesOf n ns rowId rest

||| Each statement parameter of a write's body as its function binds it: a sent one its function parameter (its place
||| among them), a split read's column its local, of the column's array type.
bindsOf : RosterSpell r -> SqlNames -> (ps : List (StmtParam r)) -> (sent : List (Fin (length ps), SentParam r)) -> Outcome (Vect (length ps) (BodyParam (length sent)))
bindsOf n ns ps sent = traverseVect one (indexedV ps)
  where
    rankOf : Fin (length ps) -> (xs : List (Fin (length ps), SentParam r)) -> Lookup (Fin (length xs))
    rankOf _ [] = Missing
    rankOf k ((j, _) :: xs) = if k == j then Found FZ else mapLookup FS (rankOf k xs)
    one : (Fin (length ps), StmtParam r) -> Outcome (BodyParam (length sent))
    one (k, p) = case sentOrFilled p of
      Left f => case sqlTypeOf n ns (filledColumn f).attributeTy of
        TyArray _ => Done (FromLocal (TyArray (TyBuiltin TText)) True)
        t => Done (FromLocal (TyArray t) False)
      Right _ => case rankOf k sent of
        Found j => Done (FromArg j)
        Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    traverseVect : (a -> Outcome b) -> Vect m a -> Outcome (Vect m b)
    traverseVect _ [] = Done []
    traverseVect f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseVect f xs))

-- Reverse a non-empty list structurally.
rev1 : List1 a -> List1 a
rev1 (h ::: t) = go (h ::: []) t
  where
    go : List1 a -> List a -> List1 a
    go acc [] = acc
    go acc (z :: zs) = go (z ::: forget acc) zs

-- Partition `xs` into consecutive non-empty chunks of at most `S k` elements each, preserving order.
chunkBy : (k : Nat) -> List a -> List (List1 a)
chunkBy _ [] = []
chunkBy k (x :: xs) = go k (x ::: []) xs
  where
    go : Nat -> List1 a -> List a -> List (List1 a)
    go _ acc [] = [rev1 acc]
    go Z acc (y :: ys) = rev1 acc :: go k (y ::: []) ys
    go (S rem) acc (y :: ys) = go rem (y ::: forget acc) ys

-- One composite bundle chunk of a write whose sent parameters pass `FUNC_MAX_ARGS` (100): its composite type object in
-- the internals schema (at most `pgMaxTableColumns = 1,600` attributes), the function parameter taking it, its width
-- in sent parameters, and each member's statement parameter index, attribute name and SQL type.
record BuiltChunk (bodyArity : Nat) where
  constructor MkBuiltChunk
  comp : CompositeObj
  fnParam : FnParam
  width : Nat
  members : List (Fin bodyArity, SqlIdent, SqlType)

||| How a write function's sent parameters cross PostgreSQL's `FUNC_MAX_ARGS` (100) ceiling at the call site:
||| - `DirectPack`: at most 100 sent parameters, each passed as its own function argument (`$1 .. $n`).
||| - `BundledPack`: more than 100 sent parameters, grouped into composite bundle arguments (each holding at most
|||   `pgMaxTableColumns = 1,600` attributes), constructed at the call site as `ROW(...)::<bundle>` and unpacked inside
|||   the function body via `BodyParam.FromBundle`.
data PackLayout : Type where
  DirectPack : PackLayout
  BundledPack : List (CompositeObj, Nat) -> PackLayout

||| One write's lowered parameter ABI, unifying direct (<= 100) and composite-bundled (> 100) writes: the function's
||| parameters (proved within `FUNC_MAX_ARGS = 100`), how every body `$k` binds, the bundle composite types to install
||| before the function, and the call-site layout (shared by CallMode's prepared statement and LoadMode's apply call).
record WritePack (bodyArity : Nat) where
  constructor MkWritePack
  {arity : Nat}
  fnParams : Vect arity FnParam
  0 fits : (arity <= 100) = True
  binds : Vect bodyArity (BodyParam arity)
  bundles : List CompositeObj
  layout : PackLayout

-- Pack a write's statement parameters `ps` (and its sent subset `sent`) into a `WritePack`.
-- Direct when `length sent <= 100`; otherwise partitioned into composite types of at most `pgMaxTableColumns` (1,600)
-- attributes (also below `pgMaxTupleColumns = 1,664` for `ROW(...)`), with bundle parameter names `p__0` and
-- `p__<length ps + idx>` disjoint from every body local `p__1 .. p__<length ps>`.
packWriteParams : JsonPath -> RootName -> RosterSpell r -> SqlNames -> (Heading r -> QualIdent) -> (ps : List (StmtParam r))
               -> (sent : List (Fin (length ps), SentParam r)) -> Outcome (WritePack (length ps))
packWriteParams at root sp ns rowId ps sent =
  case decEq (length sent <= 100) True of
    Yes fits =>
      let fps = fnParamsOf sp ns rowId sent in
      mapOutcome (\bs => MkWritePack fps fits bs [] DirectPack) (bindsOf sp ns ps sent)
    No _ =>
      let typedSent : List (Fin (length ps), SqlType)
          typedSent = map (\(k, c) => (k, stmtParamType sp ns rowId c)) sent
          chunks = chunkBy (minus (cast {to = Nat} pgMaxTableColumns) 1) typedSent
          built = map buildChunk (indexed chunks) in
      case decEq (length built <= 100) True of
        No _ => notYet at WriteOverParameterLimit
        Yes fits =>
          let fps = fnParamsOfChunks built
              comps = map (.comp) built
              layout = BundledPack (map (\b => (b.comp, b.width)) built) in
          mapOutcome (\bs => MkWritePack fps fits bs comps layout) (bundledBinds built)
  where
    numberMembers : Bits32 -> List1 (Fin (length ps), SqlType) -> List1 (Fin (length ps), SqlIdent, SqlType)
    numberMembers i ((k, t) ::: rest) = (k, spell (ParamName i), t) ::: go (i + 1) rest
      where
        go : Bits32 -> List (Fin (length ps), SqlType) -> List (Fin (length ps), SqlIdent, SqlType)
        go _ [] = []
        go j ((k', t') :: more) = (k', spell (ParamName j), t') :: go (j + 1) more

    buildChunk : (Nat, List1 (Fin (length ps), SqlType)) -> BuiltChunk (length ps)
    buildChunk (idx, chunk) =
      let numbered = numberMembers 1 chunk
          fields = map (\(_, fld, ty) => MkCompositeField fld ty) numbered
          ident = spellIn (InternalsSchema root) (Content CompositeType (contentOf CompositeType (bytesFromUtf8
                    ("bundle\n" ++ joinBy "," (map (\x => identText x.name ++ " " ++ printType x.type) (forget fields))))))
          comp = MkCompositeObj ident (MkNonEmpty (head fields) (tail fields))
          paramNum : Bits32
          paramNum = case idx of
            Z => 0
            S _ => cast (length ps + idx)
          fp = MkFnParam (spell (ParamName paramNum)) (TyNamed ident)
          mems = forget numbered in
      MkBuiltChunk comp fp (length mems) mems

    fnParamsOfChunks : (cs : List (BuiltChunk (length ps))) -> Vect (length cs) FnParam
    fnParamsOfChunks [] = []
    fnParamsOfChunks (c :: cs) = c.fnParam :: fnParamsOfChunks cs

    lookupInChunks : Fin (length ps) -> (cs : List (BuiltChunk (length ps))) -> Lookup (Fin (length cs), SqlIdent, SqlType)
    lookupInChunks _ [] = Missing
    lookupInChunks k (c :: cs) = case findFirst (\(j, _, _) => j == k) c.members of
      Found (_, fld, ty) => Found (FZ, fld, ty)
      Missing => mapLookup (\(i, fld, ty) => (FS i, fld, ty)) (lookupInChunks k cs)

    bundledBinds : (cs : List (BuiltChunk (length ps))) -> Outcome (Vect (length ps) (BodyParam (length cs)))
    bundledBinds cs = traverseVect one (indexedV ps)
      where
        one : (Fin (length ps), StmtParam r) -> Outcome (BodyParam (length cs))
        one (k, p) = case sentOrFilled p of
          Left f => case sqlTypeOf sp ns (filledColumn f).attributeTy of
            TyArray _ => Done (FromLocal (TyArray (TyBuiltin TText)) True)
            t => Done (FromLocal (TyArray t) False)
          Right _ => case lookupInChunks k cs of
            Found (i, fld, ty) => Done (FromBundle i fld ty)
            Missing => ice (Missed (LookupMember MParameter WholeInstallation))
        traverseVect : (a -> Outcome b) -> Vect m a -> Outcome (Vect m b)
        traverseVect _ [] = Done []
        traverseVect f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseVect f xs))

-- Slice `xs` into non-empty consecutive groups matching each `(comp, width)` of a `BundledPack`.
sliceGroups : DeclPath -> List (CompositeObj, Nat) -> List a -> Outcome (List (QualIdent, List1 a))
sliceGroups _ [] [] = Done []
sliceGroups path ((comp, w) :: rest) xs =
  case take w xs of
    (y :: ys) =>
      if length (y :: ys) == w
        then mapOutcome ((comp.name, y ::: ys) ::) (sliceGroups path rest (drop w xs))
        else ice (LengthsDiffer PairStatementParameters (SubjectDecl path))
    [] => ice (LengthsDiffer PairStatementParameters (SubjectDecl path))
sliceGroups path _ _ = ice (LengthsDiffer PairStatementParameters (SubjectDecl path))

-- The prepared statement calling a write function: direct (`SELECT * FROM <internals>.w__…($1, …) AS __c`) for
-- `DirectPack`, or wrapping each chunk in `ROW($i, …)::<bundle>` for `BundledPack`, still binding all `n` sent
-- parameters `$1 .. $n` directly so the caller's encoder and runtime contract stay unchanged.
callStmtOf : {n : Nat} -> JsonPath -> DeclPath -> RootName -> Obj -> PackLayout -> Vect n SqlType -> List Column -> Outcome (Stmt ev)
callStmtOf _ _ root fn DirectPack sentTypes columns = Done (internalCallStmt root fn sentTypes columns)
callStmtOf at path root fn (BundledPack chunks) sentTypes columns =
  andThen (sliceGroups path chunks (finsBelow n)) $ \groups =>
  let q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
            [FromInstalled (Internals root fn) (map bundleArg groups) (spell (Fixed LocalC)) (FnCols [])] NoWhere [] NoHaving))
            [] NoLimit NoOffset in
  andThen (withinLimits at (StmtSelect q)) $ \_ =>
  mapOutcome (\adv => mkStmt q adv sentTypes columns) (noRelation (BodySelect q))
  where
    finsBelow : (k : Nat) -> List (Fin k)
    finsBelow Z = []
    finsBelow (S k) = FZ :: map FS (finsBelow k)
    bundleArg : (QualIdent, List1 (Fin n)) -> SqlExpr n NotNull
    bundleArg (ty, i0 ::: is) = ECast (ERow (EParam i0 ::: paramExprs is)) (TyNamed ty)

-- Pack a load's apply-function call arguments into the write function's bundle composites when `BundledPack`.
packLoadArgs : DeclPath -> PackLayout -> List (SqlExpr 0 NotNull) -> Outcome (List (SqlExpr 0 NotNull))
packLoadArgs _ DirectPack args = Done args
packLoadArgs path (BundledPack chunks) args =
  mapOutcome (map (\(ty, e0 ::: es) => ECast (ERow (e0 ::: es)) (TyNamed ty))) (sliceGroups path chunks args)

||| A write's split reads as its function fills them, in split-read order: each its SELECT, run once under its advice,
||| its columns gathered into the locals of its `SplitColumn n` parameters (exactly its heading's columns, in its
||| heading's order), with the lock statement's view of them (each split read's columns and their locals, for a lock
||| key computed by it).
fillsOf : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (ps : List (StmtParam r)) -> List (SplitRead {r} p (length ps))
       -> Outcome (List (SplitFill (installationEvidence rp) (length ps)), List (Nat, List1 (Attribute r, SqlIdent)))
fillsOf ps rs =
  if length filled /= sum (map (\r => length r.heading.attributes) rs)
    then ice (LengthsDiffer PairSplitReads WholeInstallation)
    else mapOutcome unzip (traverseO one (zip [0 .. length rs] rs))
  where
    filled : List (Fin (length ps), Nat, Attribute r)
    filled = mapMaybe (\(k, q) => case sentOrFilled q of { Left (BySplit n a) => Just (k, n, a); _ => Nothing }) (toList (indexedV ps))
    one : (Nat, SplitRead {r} p (length ps)) -> Outcome (SplitFill (installationEvidence rp) (length ps), (Nat, List1 (Attribute r, SqlIdent)))
    one (n, r) =
      let cols = mapMaybe (\(k, m, a) => if m == n then Just (k, a) else Nothing) filled in
      case (cols, r.stmt) of
        ((c :: cs), MkStmt (BodySelect q) adv by _ _ _) =>
          if map snd (c :: cs) /= r.heading.attributes then ice (LengthsDiffer PairSplitReads WholeInstallation)
          else case decEq (isPlainRead q) True of
            Yes plain => Done (MkSplitFill q (byPlan adv by) plain (map fst (c ::: cs)), (n, map (\(k, a) => (a, paramIdent k)) (c ::: cs)))
            No _ => ice (Unproduced ShapeNotProjecting WholeInstallation)
        ([], _) => ice (LengthsDiffer PairSplitReads WholeInstallation)
        (_, _) => ice (Unproduced ShapeNotProjecting WholeInstallation)

||| A violation's identity text, the id its refusal carries: a catalogue constraint's own (Analysis.Catalogue's
||| constraintId), `guard s.w` for a write's guard, `computed s.r.a` for a computed attribute's check.
violatedId : Violated -> String
violatedId (ViolatesConstraint c) = constraintId c
violatedId (ViolatesUnique c) = "unique " ++ constraintId c
violatedId (ViolatesGuard q) = "guard " ++ q.schema.schemaText ++ "." ++ q.name.userNameText
violatedId (ViolatesComputed q a) = "computed " ++ q.schema.schemaText ++ "." ++ q.name.userNameText ++ "." ++ identNameText a

-- A refusal as a write gathers it: its SQLSTATE, the constraint's name and identity, and its key columns with their wires.
RefusalEntry : Type
RefusalEntry = (SqlState, String, String, List1 (PropKey, Wire))

||| A write's refusals, one per constraint its call can raise, each its SQLSTATE, the constraint's name and identity, its
||| key (its probe's columns, each typed by its relation's attribute's wire) and its violating keys from DETAIL (its
||| probe's): each commit-time probe (23514), each native foreign key (23503), each replayed insert's key (23505), each
||| unique index beside it an insert can meet (23505, its UniqueCheck: each one Check.Catalogue.uniqueIndexesOf lists) and
||| each write-once group's founding (23503, `founded`). A constraint reachable from two statements is one refusal; one
||| identity (the write's refusal record's key) under two SQLSTATEs, names or keys is an internal error, so every case names
||| one constraint unambiguously.
refusalsOf : {0 ar : Nat} -> (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))}
          -> List (Write.Change (rosterOf (envOf cs)) ls) -> WireEnv (rosterOf (envOf cs)) -> List (PlannedStmt {r = rosterOf (envOf cs)} p ar) -> List (PlannedProbe {r = rosterOf (envOf cs)} p ar) -> (founded : List RefusalEntry)
          -> Outcome (List (RefusalSpec ev k))
refusalsOf cs changes env sts probes founded =
  andThen (traverseO patternsFor (filter written (declarations (envOf cs) KRelation))) $ \patterns =>
  andThen (traverseO period (filter reachable (periodReferences cs))) $ \periods =>
  andThen (traverseO one sts) (\xs => andThen (traverseO probe probes) (\ys =>
    mapOutcome (\rs => rs ++ periods ++ concat patterns) (go [] (concat xs ++ ys ++ founded))))
  where
    Entry : Type
    Entry = RefusalEntry
    column : Decl (envOf cs) KRelation -> QualName -> SqlIdent -> Outcome (PropKey, Wire)
    column r q l = case (case identName (identText l) of { IsIdentName u => Grizzle.Check.Catalogue.column cs r u; NotIdentName _ => Missing }) of
      Found c => mapOutcome (\w => (propKey (identNameText (Grizzle.Check.Catalogue.columnName cs c)), w)) (wireOf env [] (columnWireType cs c))
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation q)))
    denialColumn : Heading (rosterOf (envOf cs)) -> QualName -> SqlIdent -> Outcome (PropKey, Wire)
    denialColumn hd q l = case identName (identText l) of
      IsIdentName u => case lookupColNamed hd (Authored u) of
        ColFound tp _ => mapOutcome (\w => (propKey (identNameText u), w)) (wireOf env [] (MkWireType tp NoByteBound ContentOpaque))
        ColMissing => ice (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclConstraint q))))
      NotIdentName _ => ice (Missed (LookupMember MAttribute (SubjectDecl (MkDeclPath DeclConstraint q))))
    entry : SqlState -> Violation -> Grizzle.Plan.Statement.Stmt {r = rosterOf (envOf cs)} p ar -> Outcome Entry
    entry s v st = andThen (probeKeys st) (\pk => let l ::: ls = pk.keys in case relationNamed cs v.owner of
      Found r => andThen (column r v.owner l) (\c => mapOutcome (\cs' => (s, identText v.name, violatedId v.ref, c ::: cs'))
                   (traverseO (column r v.owner) ls))
      Missing => case v.ref of
        ViolatesConstraint (ConstraintDecl cq) => case constraintNamed cs cq of
          Found d => case constraintRole cs d of
            DenialOf hd _ _ => andThen (denialColumn hd cq l) (\c => mapOutcome (\cs' => (s, identText v.name, violatedId v.ref, c ::: cs'))
                                 (traverseO (denialColumn hd cq) ls))
            EraseGuardOf _ _ _ _ hd _ => andThen (denialColumn hd cq l) (\c => mapOutcome (\cs' => (s, identText v.name, violatedId v.ref, c ::: cs'))
                                           (traverseO (denialColumn hd cq) ls))
            _ => ice (Missed (LookupDecl (MkDeclPath DeclRelation v.owner)))
          Missing => ice (Missed (LookupDecl (MkDeclPath DeclConstraint cq)))
        _ => ice (Missed (LookupDecl (MkDeclPath DeclRelation v.owner))))
    keyCol : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (PropKey, Wire)
    keyCol c = mapOutcome (\w => (propKey (identNameText (Grizzle.Check.Catalogue.columnName cs c)), w)) (wireOf env [] (columnWireType cs c))
    -- A direct text column's pattern is enforced at the target table. Unlike a
    -- refinement it has no domain. Derive each name from the same checks as the DDL.
    writes : QualName -> Write.Change (rosterOf (envOf cs)) ls -> Bool
    writes q c = case c.op of
      DeleteOp => False
      DeleteUnderOp _ => False
      _ => q == relRefName c.target
    written : Decl (envOf cs) KRelation -> Bool
    written r = any (writes (declName (envOf cs) r)) changes
    patternTags : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (List (IdentName, IdentName))
    patternTags c = case (columnType cs c, columnFacts cs c) of
      (TyText, TextFacts t) => mapOutcome (map (\tag => (columnName cs c, tag))) (columnPatternNames t)
      (TyRange (RangeRefined sl _ _), _) => case refinementCheck cs (MkDecl sl) of
        ValuesChecked _ (IsInterval _) => case identName "predicate" of
          IsIdentName pred => Done [(columnName cs c, pred)]
          NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation))
        _ => Done []
      _ => Done []
    pgQual : QualName -> QualName
    pgQual q = case pgSchemaFor (envOf cs) q.schema of
      Found u => MkQualName (MkSchemaName (identNameText u)) q.name
      Missing => q
    patternsFor : Decl (envOf cs) KRelation -> Outcome (List (RefusalSpec ev k))
    patternsFor r =
      let q = declName (envOf cs) r
          t = declIdent (envOf cs) r
          MkNonEmpty col cols = primaryKey cs r in
      andThen (traverseO patternTags (neToList (columns cs r))) $ \groups =>
      case concat groups of
        [] => Done []
        tags => andThen (keyCol col) (\c => mapOutcome (\rest =>
          map (\(field, tag) =>
            let name = columnCheckIdent t field tag
                cid = "column " ++ q.schema.schemaText ++ "." ++ identNameText t ++ "." ++ identNameText field ++ " " ++ identNameText tag in
            MkRefusalSpec (checkSqlstate CheckViolation) (identText name) cid (c ::: rest) (ViolatingColumn (pgQual q))) tags)
          (traverseO keyCol cols))
    -- A child can need new coverage or a parent can withdraw it. The server checks PERIOD
    -- across all parents at commit. Its localized DETAIL is not a typed child key.
    affects : PeriodReference cs -> Write.Change (rosterOf (envOf cs)) ls -> Bool
    affects ref c =
      let q = relRefName c.target
          child = q == declName (envOf cs) ref.child
          parent = q == declName (envOf cs) ref.parent in
      case c.op of
        InsertOp _ => child
        PutOp => child || parent
        UpdateOp => child || parent
        DeleteOp => parent
        DeleteUnderOp _ => parent
    reachable : PeriodReference cs -> Bool
    reachable ref = any (affects ref) changes
    period : PeriodReference cs -> Outcome (RefusalSpec ev k)
    period ref =
      let MkNonEmpty col cols = primaryKey cs ref.child
          child = declName (envOf cs) ref.child
          name = foreignKeyIdent (declIdent (envOf cs) ref.child) (declIdent (envOf cs) ref.constraint)
          cid = constraintId (ConstraintDecl (declName (envOf cs) ref.constraint)) in
      andThen (keyCol col) (\c => mapOutcome (\rest =>
        MkRefusalSpec (conditionSqlstate ForeignKeyViolation) (identText name) cid (c ::: rest)
          (ViolatingPeriod (pgQual child))) (traverseO keyCol cols))
    -- An update or delete by key: its unheld keys (P0002) and its doubled keys (21000), each its own refusal under the
    -- key constraint, keyed by the relation's key columns.
    keyed : KeyedRefusals -> Outcome (List Entry)
    keyed rs = case relationNamed cs rs.missing.owner of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation rs.missing.owner)))
      Found r => let MkNonEmpty k ks = primaryKey cs r in
        andThen (keyCol k) (\c => andThen (traverseO keyCol ks) (\cs' =>
          Done [ (checkSqlstate (KeyRefused KeyUnheld), identText rs.missing.name, "missing " ++ violatedId rs.missing.ref, c ::: cs')
               , (checkSqlstate (KeyRefused KeyTwice), identText rs.twice.name, "twice " ++ violatedId rs.twice.ref, c ::: cs') ]))
    indexEntry : IndexProbe {r = rosterOf (envOf cs)} p ar -> Outcome Entry
    indexEntry (UniqueNativeProbe np) = entry (checkSqlstate KeyConflict) np.violation np.probe
    indexEntry (ExclusionNativeProbe np) = entry (checkSqlstate RangeConflict) np.violation np.probe
    replay : WriteAccess {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
    replay (InsertRows _ _ (ReplayIdentical pr) _ _) =
      mapOutcome (\e => [e]) (entry (checkSqlstate KeyConflict) pr.violation pr.probe)
    replay (InsertRows _ _ (ReplaceByKey _ pr ixs) _ _) =
      andThen (entry (checkSqlstate KeyConflict) pr.violation pr.probe) (\e0 =>
      mapOutcome (e0 ::) (traverseO indexEntry ixs))
    replay (UpdateByKey _ _ rs ixs) =
      andThen (keyed rs) (\ks =>
      mapOutcome (ks ++) (traverseO indexEntry ixs))
    replay (DeleteByKey _ rs) = keyed rs
    replay _ = Done []
    input : WriteAccess {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
    input (InsertRows _ _ _ ccs _) =
      traverseO (\cc => entry (checkSqlstate CheckViolation) cc.violation cc.probe) ccs
    input _ = Done []
    probe : PlannedProbe {r = rosterOf (envOf cs)} p ar -> Outcome Entry
    probe pr = entry (checkSqlstate CheckViolation) pr.violation pr.probe
    one : PlannedStmt {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
    one (GuardBeforeEffects v st) = mapOutcome (\e => [e]) (entry (checkSqlstate CheckViolation) v st)
    one (AppendCheck _ v st) = mapOutcome (\e => [e]) (entry (checkSqlstate CheckViolation) v st)
    one (ExclusionCheck _ v st) = mapOutcome (\e => [e]) (entry (checkSqlstate RangeConflict) v st)
    one (UniqueCheck _ pr) = mapOutcome (\e => [e]) (entry (checkSqlstate KeyConflict) pr.violation pr.probe)
    one (ChangeStmt _ access _ checks) =
      andThen (traverseO (\c => entry (conditionSqlstate ForeignKeyViolation) c.probe.violation c.probe.probe) checks)
        (\fks => andThen (input access) (\ccs => mapOutcome (\rs => ccs ++ fks ++ rs) (replay access)))
    one _ = Done []
    go : List Entry -> List Entry -> Outcome (List (RefusalSpec ev k))
    go _ [] = Done []
    go seen (e@(s, n, i, ks) :: es) = case findFirst (\(_, _, j, _) => j == i) seen of
      Found (s', n', _, ks') => if s == s' && n == n' && map fst ks == map fst ks' then go seen es
                                else ice (Disagreed RefusalSpecsDisagree WholeInstallation)
      Missing => mapOutcome (MkRefusalSpec s n i ks ViolatingFromDetail ::) (go (e :: seen) es)

||| A type of the installation by its spelling: a built-in type by its own, a declared type by its declaration's name.
||| The one way back from a spelling, for the lock keys the analysis catalogue holds by their slot types' spellings
||| (Analysis.Catalogue's KeyTerm); a spelling the installation declares no type of is none.
typeOfSpelling : (e : SchemaEnv) -> TypeSpelling -> Lookup (ScalarTy (rosterOf e))
typeOfSpelling e t = case t of
  SpellBool => Found TyBool
  SpellInt2 => Found TyInt2
  SpellInt4 => Found TyInt4
  SpellInt8 => Found TyInt8
  SpellNatural => Found TyNatural
  SpellFloat4 => Found TyFloat4
  SpellFloat8 => Found TyFloat8
  SpellMoney => Found TyMoney
  SpellDate => Found TyDate
  SpellTimestamp => Found TyTimestamp
  SpellUuid => Found TyUuid
  SpellBytea => Found TyBytea
  SpellSha256 => Found TySha256
  SpellInet => Found TyInet
  SpellCidr => Found TyCidr
  SpellNumeric p => Found (TyNumeric p)
  SpellText => Found TyText
  SpellRange (RangeSpellBuiltin b) => Found (TyRange (RangeBuiltin b))
  SpellRange (RangeSpellRefined q b) => andThenLookup (slotNamed KRefinement q) (\d => mapLookup TyRange (rangeRefined (rosterOf e) d b))
  SpellVector d ok => Found (TyVector d ok)
  SpellSearch c => Found (TySearch c)
  SpellRefinement q => mapLookup TyRefinement (slotNamed KRefinement q)
  SpellSum q => mapLookup TySum (slotNamed KSum q)
  SpellEnum q _ => mapLookup TyEnum (slotNamed KEnum q)
  SpellSet q => mapLookup TySet (slotNamed KEnum q)
  SpellPattern m => Found (TyPattern m)
  where
    slotNamed : (k : SlotKind) -> QualName -> Lookup (Slot (rosterOf e) k)
    slotNamed k q = mapLookup (.declSlot) (findFirst (\d => declName e d == q) (declarations e k))
    andThenLookup : Lookup a -> (a -> Lookup b) -> Lookup b
    andThenLookup (Found x) f = f x
    andThenLookup Missing _ = Missing

||| A write function's signature as its lock statement reads it (Lower.Locks): each input by name, a scalar its `p_k`,
||| a relation input its row array `p_k` and its heading's attributes; a refinement type its checked base (a
||| lock key over a refinement-typed column frames its base's value); every claim a principal holds, by its member, its
||| writer accessor (Ddl.Claims, the one a write function's owner executes) and its declared type, so a lock key a claim
||| pins (a learner's put whose child is the caller's `sub`) reads the claim's value; and the split reads filled before
||| the lock statement, each its columns' locals.
signatureOf : (cs : CheckedSchema) -> SqlNames -> List (Fin n, SentParam (rosterOf (envOf cs))) -> List (Nat, List1 (Attribute (rosterOf (envOf cs)), SqlIdent)) -> Outcome (Signature (rosterOf (envOf cs)))
signatureOf cs ns ps reads =
  mapOutcome (\ins => MkSignature ins (nubBy (\a, b => fst a == fst b) (map (\(c, _) => (claimMember c, (accessorName ns.root WriterClaims c, claimType c))) (heldBy cs))) (\d => refinementBaseTy cs (MkDecl d)) (typeOfSpelling (envOf cs)) (typeResolver cs).sumLayout
                         (spellerOf (rosterNames (envOf cs))) ns reads (uniqueLookupOf cs ns))
    (traverseO one (runsOf ps))
  where
    uniqueLookupOf : (s : CheckedSchema) -> SqlNames -> ConstraintRef -> QualName -> QualName
                  -> Lookup (QualIdent, NonEmpty (SqlIdent, ScalarTy (rosterOf (envOf s))), NonEmpty (SqlIdent, ScalarTy (rosterOf (envOf s))))
    uniqueLookupOf s sqlNs con rel guardGrp = case relationNamed s rel of
      Missing => Missing
      Found r =>
        let hd = heading (envOf s) r
            colSpec : Column s r -> Lookup (SqlIdent, ScalarTy (rosterOf (envOf s)))
            colSpec col = case lookupColAt hd (columnPos col) of
              ColFound tp _ => Found (spell (UserColumn (columnName s col)), tp)
              ColMissing => Missing
            allSpecs : NonEmpty (Column s r) -> Lookup (NonEmpty (SqlIdent, ScalarTy (rosterOf (envOf s))))
            allSpecs (MkNonEmpty c0 cs') = case (colSpec c0, goCols cs') of
              (Found x, Found xs) => Found (MkNonEmpty x xs)
              _ => Missing
              where
                goCols : List (Column s r) -> Lookup (List (SqlIdent, ScalarTy (rosterOf (envOf s))))
                goCols [] = Found []
                goCols (y :: ys) = case (colSpec y, goCols ys) of
                  (Found v, Found vs) => Found (v :: vs)
                  _ => Missing
            leadCols : Lookup (NonEmpty (Column s r))
            leadCols = case definition s r of
              BaseMutable g lead => if declName (envOf s) g == guardGrp then Found lead else Missing
              BaseInsertOnly (ClockedUnder g lead) => if declName (envOf s) g == guardGrp then Found lead else Missing
              _ => Missing
            uCols : Lookup (NonEmpty (Column s r))
            uCols = firstFound (\ix => case ix.origin of
                      UniqueDeclared d _ => if declaredRef s d == con then allPlainKeyTerms ix.terms else Missing
                      UniqueSelected d => if declaredRef s d == con then allPlainKeyTerms ix.terms else Missing
                      _ => Missing) (uniqueIndexesOf s r) in
        case (leadCols, uCols) of
          (Found lcs, Found ucs) => case (allSpecs lcs, allSpecs ucs) of
            (Found lSpecs, Found uSpecs) => Found (sqlNs.namedType rel, lSpecs, uSpecs)
            _ => Missing
          _ => Missing
    scalarTy : String -> Outcome (ScalarTy (rosterOf (envOf cs)))
    scalarTy n = case findFirst (\(_, p) => case p of { (ScalarArg m _ ** _) => m == n; _ => False }) ps of
      Found (_, (ScalarArg _ t ** _)) => Done t
      _ => ice (Missed (LookupMember MParameter WholeInstallation))
    one : Bound (rosterOf (envOf cs)) -> Outcome (String, InputAt (rosterOf (envOf cs)))
    one (BoundScalar n v) = mapOutcome (\t => (n, ScalarParam v t)) (scalarTy n)
    one (BoundPage _) = ice (Missed (LookupMember MParameter WholeInstallation))
    one BoundParents = ice (Missed (LookupMember MParameter WholeInstallation))
    one (BoundRows n v (a :: as)) = Done (n, RowsArray v (a ::: as))
    one (BoundRows _ _ []) = ice (Missed (LookupMember MField WholeInstallation))

||| The founding after a change into a write-once group's member (Lower.Founding): its statements, run right after the
||| change's own, and its refusal, 23503 under the founding table's primary key, keyed by the member's lead columns
||| (the group's key, DETAIL's keys in the founding table's order). Its keys are the rows the change added: their lead
||| columns' arrays (`added`, each AddedColumn local by relation and column, Plan.Catalogue's planWrites), which the
||| change's statement appends to as it returns them. A change into any other relation founds nothing.
foundingFor : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> WireEnv (rosterOf (envOf cs)) -> RootName
           -> (added : List (QualName, AttrName, SqlIdent)) -> DeclPath
           -> List (Write.Change (rosterOf (envOf cs)) ls) -> PlannedStmt {r = rosterOf (envOf cs)} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar), List RefusalEntry)
foundingFor cs env root added path changes (ChangeStmt i _ _ _) = case drop i changes of
  [] => ice (PastItsEnd MStatement (SubjectDecl path))
  c :: _ => case relationNamed cs (relRefName c.target) of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target))))
    Found r => case foundingOf cs r of
      FoundsNone => Done ([], [])
      FoundsAt g lead => case (foundingNames cs g, foundingKeyColumns cs g, eachAdded c lead) of
        (Found (l, n), Found cols, Found arrays) => case foundingStmts {rp} (declName (envOf cs) g) root l n cols arrays of
          Left e => Internal e
          Right stmts =>
            let q = declName (envOf cs) g in
            mapOutcome (\ws => (stmts, [(SqlForeignKeyViolation, identText (spell (FoundingKey l n)), "founded " ++ q.schema.schemaText ++ "." ++ q.name.userNameText, ws)]))
              (andThen (wire (neHead lead)) (\w => mapOutcome (w :::) (traverseO wire (neTail lead))))
        (_, _, Missing) => ice (Missed (LookupMember MParameter (SubjectRelation (relRefName c.target))))
        _ => ice (Missed (LookupDecl (declPath (envOf cs) g)))
  where
    wire : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (PropKey, Wire)
    wire col = mapOutcome (\w => (propKey (identNameText (Grizzle.Check.Catalogue.columnName cs col)), w)) (wireOf env [] (columnWireType cs col))
    -- a lead column's captured array beside the member's column
    addedAt : Write.Change (rosterOf (envOf cs)) ls -> {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Lookup (SqlIdent, SqlIdent)
    addedAt c col = case indexList (columnPos col) c.targetHeading.attributes of
      Found a => mapLookup (\(_, _, v) => (v, spell (attrColumn a.attributeName)))
                   (findFirst (\(q, x, _) => andB (q == relRefName c.target) (x == a.attributeName)) added)
      Missing => Missing
    -- each lead column's, where every one is captured
    eachAdded : Write.Change (rosterOf (envOf cs)) ls -> {0 r : Decl (envOf cs) KRelation} -> NonEmpty (Column cs r) -> Lookup (NonEmpty (SqlIdent, SqlIdent))
    eachAdded c (MkNonEmpty x xs) = case (addedAt c x, rest xs) of
        (Found y, Found ys) => Found (MkNonEmpty y ys)
        _ => Missing
      where
        rest : List (Column cs r) -> Lookup (List (SqlIdent, SqlIdent))
        rest [] = Found []
        rest (z :: zs) = case (addedAt c z, rest zs) of
          (Found y, Found ys) => Found (y :: ys)
          _ => Missing
foundingFor _ _ _ _ _ _ _ = Done ([], [])

||| A write's lock footprint as its caller packs a batch: the analysis's (Analysis.LockId.footprintOf and
||| footprintGroupsOf) over its relation inputs, each by its index among the inputs. A split read's rows are no
||| caller's to know: the function's lock statement admits them (GZ005), so the contract states none.
callFootprintOf : DeclPath -> (ms : List InputMember) -> ProgramFootprint -> List FootprintGroup -> Outcome (CallFootprint (length ms))
callFootprintOf path ms fp gs =
  let (fixed, scaled) = footprintParts fp in
  andThen (traverseO one scaled) (\perRow =>
  mapOutcome (MkCallFootprint fixed (concat perRow)) (traverseO group gs))
  where
    indexOf : PropKey -> (xs : List InputMember) -> Lookup (Fin (length xs), InputMember)
    indexOf _ [] = Missing
    indexOf n (m :: rest) =
      if memberName m == n then Found (FZ, m)
      else mapLookup (\(i, found) => (FS i, found)) (indexOf n rest)

    one : (Source, Nat) -> Outcome (List (Fin (length ms), Nat))
    one (ReadRows _, _) = Done []
    one (InputRows name, n) = case indexOf (propKey name) ms of
      Found (i, _) => Done [(i, n)]
      Missing => ice (Missed (LookupMember MParameter (SubjectDecl path)))

    fieldOf : List (PropKey, Wire) -> String -> Outcome PropKey
    fieldOf fs name =
      let key = propKey name in
      if any (\(k, _) => k == key) fs
        then Done key
        else ice (Missed (LookupMember MField (SubjectDecl path)))

    source : FootprintGroupSource -> Outcome (CallFootprintSource (length ms))
    source s = case indexOf (propKey s.input) ms of
      Found (i, RowsInput _ fs) =>
        andThen (fieldOf fs s.fields.neHead) (\f0 =>
        mapOutcome (\rest => MkCallFootprintSource i (MkNonEmpty f0 rest)) (traverseO (fieldOf fs) s.fields.neTail))
      Found (_, FieldInput _ _) => ice (Missed (LookupMember MParameter (SubjectDecl path)))
      Missing => ice (Missed (LookupMember MParameter (SubjectDecl path)))

    group : FootprintGroup -> Outcome (NonEmpty (CallFootprintSource (length ms)))
    group (MkNonEmpty s0 ss) =
      andThen (source s0) (\r0 =>
      mapOutcome (MkNonEmpty r0) (traverseO source ss))

||| A load program's laws, built before the installation's index plan, whose demands their probes are: its stages
||| (Lower.LoadStage), its laws (Lower.LoadLaws' programLaws) and its law statements' cores (loadLawCores).
public export
record LoadPlan (cs : CheckedSchema) where
  constructor MkLoadPlan
  path : DeclPath
  stages : LoadStages (rosterOf (envOf cs))
  program : LoadProgram (rosterOf (envOf cs))
  cores : LawCores cs

||| Every load's law probes' demands, in the loads' order: the demands the installation's index plan holds for them.
export
loadsDemands : List (LoadPlan cs) -> List (SeekDemand cs)
loadsDemands [] = []
loadsDemands (l :: ls) = lawDemands l.cores ++ loadsDemands ls

||| A load with its law probes' seeks in the installation's index plan `ip`.
public export
record LoadSeeks (cs : CheckedSchema) (ip : IndexPlan cs) where
  constructor MkLoadSeeks
  load : LoadPlan cs
  seeks : Seeks ip (lawDemands load.cores)

||| Each load with its own seeks, split off the plan's answer to loadsDemands in order.
export
loadSeeksOf : (ls : List (LoadPlan cs)) -> Seeks ip (loadsDemands ls) -> List (LoadSeeks cs ip)
loadSeeksOf [] _ = []
loadSeeksOf (l :: ls) ss = let (mine, rest) = splitSeeks {xs = lawDemands l.cores} ss in MkLoadSeeks l mine :: loadSeeksOf ls rest

||| Every load program of an installation (an update program in mode "load") with its laws, before its index plan: its
||| stages typed by the installation's types' objects, its laws over the set-wise checks in the per-call write's order.
export
loadPlansOf : (ls : LogicalSet) -> Codebook -> Spelling (SetRoster ls) -> ImportViews -> Outcome (List (LoadPlan (schemaOf ls)))
loadPlansOf ls cb sp iv =
  let lawImports = lawImportTargets iv in
  andThen (typeObjects (schemaOf ls) cb sp.catalogue) $ \types =>
  andThen (orderedChecks (schemaOf ls)) $ \checks =>
  gatherAll (one types lawImports checks) (loadWrites (logicalPrograms ls))
  where
    loadWrites : List (LogicalProgram (SetRoster ls)) -> List (WriteIR (SetRoster ls))
    loadWrites [] = []
    loadWrites (WriteLogical w :: ps) = case w.mode of
      LoadMode => w :: loadWrites ps
      CallMode => loadWrites ps
    loadWrites (ReadLogical _ :: ps) = loadWrites ps
    one : TypeObjects -> TotalMap QualName ImportTarget -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls) -> Outcome (LoadPlan (schemaOf ls))
    one types lawImports checks w =
      andThen (programLaws ls sp.catalogue checks w) $ \prog =>
      andThen (loadStagesOf (schemaOf ls) sp.catalogue (rowTypeIdent sp.catalogue.catSpell sp.catalogue.sqlNames) types lawImports (guardsOverParams prog) w) $ \stages =>
      mapOutcome (MkLoadPlan w.path stages prog) (loadLawCores (schemaOf ls) stages.stages types.domains prog)

||| One principal's write function as its program uses it: the program's call of it, its object, its content and name
||| (what a load's apply function calls) and the principal's writer and read roles.
record RoleWrite (0 ev : Evidence) (k : Nat) where
  constructor MkRoleWrite
  principal : UserName
  call : PreparedSpec ev k WholeInput
  object : DbObject ev
  content : ContentName
  name : QualIdent
  writer : RoleRef WriterRole
  reader : RoleRef ReadRole
  ||| Its principal's write admissions, each a helper answering whether a roster row stands (Ddl.Access).
  admissions : List ObjRef

-- A list of a vector's elements with the proof its length is the vector's.
listOfVect : Vect n a -> (xs : List a ** length xs = n)
listOfVect [] = ([] ** Refl)
listOfVect (x :: v) = let (xs ** prf) = listOfVect v in (x :: xs ** cong S prf)

||| Each commit-time probe of a write as its law's judge (Ddl.Function.mintJudge): a function of the body's parameters
||| (each `$k` of the probe as the write binds it: a sent argument's type, a split read's local's), owned by the internals
||| role, reading every row of what the probe reads (local relations and imported law barrier views) whatever the
||| writer's view, answering the violating keys' texts; and the write's check calling it over its own parameters,
||| refusing those keys with the law's SQLSTATE (23514) and name.
||| No writer holds a grant for a law: the judge's reads are the internals role's (maintenanceObjects). A probe reading
||| no relation (a tuple law over the sent rows alone) reads nothing a view could hide, so the function runs it itself.
judgesOf : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
        -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
        -> List (SplitFill (installationEvidence rp) ar)
        -> List (PlannedProbe {r} p ar) -> Outcome (List (FnCheck (installationEvidence rp) ar, List JudgedFn))
judgesOf root advice at writers binds fps fills probes = traverseO one probes
  where
    fillGrp : Fin ar -> Maybe Nat
    fillGrp = fillGroupOf fills []
    one : PlannedProbe {r} p ar -> Outcome (FnCheck (installationEvidence rp) ar, List JudgedFn)
    one pr = andThen (probeKeys pr.probe) $ \pk =>
      case (probeLocalReads pr.probe, probeImportReads pr.probe) of
        ([], []) => Done (RunCheck GuardDefault (MkCheckSpec CheckViolation pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan)), [])
        _ =>
          let guard = GuardNonEmpty (stmtNonEmptyGuard (isLocalParam binds) fillGrp pk.query) in
          mapOutcome (\(call, jfn) => (JudgeCheck guard CheckViolation pr.violation.name call, [jfn]))
            (mintJudgeStmt root advice at writers binds fps pr.probe pk)

||| A planned write lowered: one SECURITY DEFINER function a principal (owned by its writer role, callable by its read
||| role alone), its parameters the ones its caller sends (`p_k` for the statements' `$k`, one array a relation
||| input's field, the same in every statement), each split read's columns locals it fills itself (one statement a split
||| read, before the lock statement where the plan's lock point is right after the split reads, else as the first
||| statements after it), its lock statement the installation's robust plan's for this very program
||| (Lower.Locks.lockStatement, its proof indexed by the plan and the write's own path, so another program's locks
||| cannot be stated in it), its statements the planner's in Analysis.Catalogue's order, its commit-time probes its
||| checks, then its read-backs (each its planned SELECT run in the function, its rows' columns gathered into OUT arrays),
||| answering one row of OUT parameters, the commit mark (`pg_current_xact_id()`) then the read-backs' arrays; and the
||| program calling it, `SELECT * FROM "<internals>".w__…($1, …) AS __c` under each principal's role, binding the sent
||| parameters alone.
lowerWrite : (cs : CheckedSchema) -> (admitting : PolicyViews (rosterOf (envOf cs))) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs}
          -> TotalMap JsonPath (AdmittedWrite cs) -> WireEnv (rosterOf (envOf cs)) -> SqlNames -> (Heading (rosterOf (envOf cs)) -> QualIdent)
          -> RootName -> CatalogRender (rosterOf (envOf cs)) -> SchemaObjects
          -> IndexNames p.indexes -> List (LoadSeeks cs p) -> DdlRoles -> AdviceMode -> {cat : Catalogue} -> (rp : RobustPlan cat) -> PlannedWrite {r = rosterOf (envOf cs)} v p cat rp
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)), List JudgedFn, List MaintainHelper, List CompositeObj, List (RoleRef WriterRole))
lowerWrite cs admitting writesByAt env ns rowId root cr objs names loads rs advice rp w =
  let ir = writeIR w
      path = (writeRef w).path
      sts = writeStatements w
      probes = writeProbes w
      sent = sentOf (writeParams w) in
  -- LoadMode does not lower outcome arms yet (its RETURNS TABLE apply protocol answers per-document rows); CallMode
  -- lowers pre-state refused/unchanged arms (GZ006) and post-state committed arms (ArmedCommit).
  andThen (case ir.mode of
             CallMode => Done ()
             LoadMode => if isNil ir.preState && isNil (writeArms w) then Done ()
                         else notYet (ir.at ++ [AtKey "outcome", AtIndex 0]) WriteOutcome) $ \_ =>
  case (lookupMap ir.at writesByAt, sts) of
    (Missing, _) => ice (Missed (LookupDecl path))
    (_, []) => ice (WasEmpty (EmptyOf MStatement) (SubjectDecl path))
    -- Each statement the lowering cannot take yet is refused at the write first (Neon, shop-v1 finding 3): its
    -- parameters, which may bind what no lowered statement binds, are read only of a write every statement of which
    -- is lowered.
    (Found u, _ :: _) =>
      andThen (traverseO (\st => withinLimits ir.at (stmtOfBody st.sql))
                 (map (.stmt) (writeSplitReads w) ++ concatMap stmtsOfPlanned sts ++ map (.probe) probes)) (\_ =>
      andThen (traverseO (\b => withinLimits ir.at (StmtSelect b.statement)) (writeReadBacks w ++ writePreState w ++ writeArms w)) (\_ =>
      andThen (packWriteParams ir.at root env.speller ns rowId (writeParams w) sent) (\pack =>
      andThen (fillsOf {rp} (writeParams w) (writeSplitReads w)) (\(fills, filled) =>
      -- Each fill tagged by the stratum of the change it feeds: the first stratum's lead the function, a later
      -- stratum's run right before that stratum's first statement, after every statement of the strata before it.
      let tagged = zip (map (\s => stratumOfFill s.feeds) (writeSplitReads w)) (zip fills filled)
          leading = map snd (filter (\(k, _) => k == 0) tagged)
          later = map (\(k, (f, _)) => (k, f)) (filter (\(k, _) => k > 0) tagged)
          postLockFills = case lockPlacementOf rp (writeProgramIx w) of
            BeforeFirstStatement => fills
            AfterSplitReads _ => map snd later
          mutatedParents = mapMaybe (\c => case c.op of { InsertOp _ => Nothing; _ => Just (cr.catTable (relRefName c.target)) }) (writeChanges ir)
          fg = fillGroupOf fills []
          hasPostCheck : Nat -> Bool
          hasPostCheck ch = any (\s => case s of
            UniqueCheck c' _ => c' == ch
            ExclusionCheck c' _ _ => c' == ch
            _ => False) sts
          rcEntries : List (Nat, SqlIdent, Fin (length (writeParams w)))
          rcEntries = mapMaybe (\s => case s of
            ChangeStmt ch (InsertRows _ _ conflict _ []) st _ =>
              let needsRc = case conflict of { ReplayIdentical _ => True; _ => hasPostCheck ch } in
              if not needsRc then Nothing
              else case st.sql of
                BodyInsert (MkInsertStmt [] _ _ _ (InsertSelect q) oc _) =>
                  case oc of
                    ConflictSkip => map (\lead => (ch, spell (LowerAlias (5000 + cast ch)), lead)) (singleUnnestInsertLead fg q)
                    ConflictNothing _ => map (\lead => (ch, spell (LowerAlias (5000 + cast ch)), lead)) (singleUnnestInsertLead fg q)
                    _ => Nothing
                _ => Nothing
            _ => Nothing) sts
          rcDecls : List (SqlIdent, SqlType)
          rcDecls = map (\(_, v, _) => (v, TyBuiltin TInt8)) rcEntries in
      -- a founding's keys are the rows its change added, read off the arrays the change's statement appends them to;
      -- cross-installation FK probes and table-reading MaintainCalls are lowered into internals-owned helpers over `pack`'s parameters
      andThen (traverseO (\st => andThen (captureFor st) (\cap => andThen (plStmtOf {rp} root advice ir.at disclosed writers pack.binds pack.fnParams mutatedParents postLockFills rcEntries cap st) (\(own, fkJudges, mhs) =>
                 mapOutcome (\(fs, es) => (changeOf st, own ++ fs, es, fkJudges, mhs)) (foundingFor {rp} cs env root addedArrays path (writeChanges ir) st)))) sts) (\parts =>
      andThen (checksOf rcEntries sts) (\runChecks =>
      andThen (traverseO (gateSqlOf {ar = length (writeParams w)} root cr WriterClaims ir.at) ir.gates) (\gates =>
      andThen (admissionOf root cr ir.at ir.gates) (\adm =>
          andThen (inputOf env ir.at (writeParamWires u)) (\members =>
          -- ROW-ABI's arity law: a write function takes one parameter per member of its input, a scalar or a relation
          -- input alike, never one per field, so its arity is its input's width whatever its headings hold
          andThen (case ir.mode of
                     CallMode => if length sent == length members then Done ()
                                 else ice (LengthsDiffer PairStatementParameters (SubjectDecl path))
                     LoadMode => Done ()) (\_ =>
          andThen (committedArmsOf (answerArms ir.outcome) (writeArms w) (writeArmWires u)) (\(commitShape, armStmts, backStart) =>
          andThen (backsOf backStart (zip (writeReadBacks w) (writeReadBackWires u))) (\answered =>
          let backs = map snd answered
              outs = map fst answered
              preStmts = preStateStmtsOf (zip ir.preState (writePreState w)) in
          andThen (refusalsOf {k = length members} cs (writeChanges ir) env sts probes (concatMap (\(_, _, es, _, _) => es) parts)) (\refusals =>
          let body = placed 0 later (map (\(c, ps, _, _, _) => (c, ps)) parts)
              maintainHelpers = concatMap (\(_, _, _, _, mhs) => mhs) parts in
          -- The leading fills run before the lock statement where the plan locks right after them (a lock key may
          -- read their rows), else first after it. Pre-state outcome arms run immediately after the lock statement,
          -- before any split read, change, or maintenance statement.
          andThen (case lockPlacementOf rp (writeProgramIx w) of
                     AfterSplitReads n => if n == length leading then Done (map fst leading, map snd leading, preStmts ++ body ++ armStmts)
                                          else ice (LengthsDiffer PairSplitReads (SubjectDecl path))
                     BeforeFirstStatement => Done ([], [], preStmts ++ map (PlFill . fst) leading ++ body ++ armStmts)) (\(before, reads, stmts) =>
          andThen (rootParamsOf members wholeRoot sent) (\rps =>
          andThen (signatureOf cs ns sent reads) (\sig =>
          andThen (case lockStatement rp (writeProgramIx w) sig of { Right l => Done l; Left e => Internal e }) (\lock =>
          andThen (case (footprintOf rp (writeProgramIx w), footprintGroupsOf rp (writeProgramIx w)) of
                     (Right fp, Right gs) => callFootprintOf path members fp gs
                     _ => ice (Rejected KeyFromMixedSources (SubjectDecl path))) (\footprint =>
          andThen (judgesOf root advice ir.at writers pack.binds pack.fnParams fills probes) (\judged =>
          let checks = runChecks ++ map fst judged
              allJudges = concatMap (\(_, _, _, js, _) => js) parts ++ concatMap snd judged
              sentTypes = sentTypesOf env.speller ns rowId sent
              bundledWriters = if isNil pack.bundles then [] else writers in
          andThen (traverseO (perRole members rps sentTypes pack rcDecls gates before stmts checks outs lock) (neToList (writeProofs w))) (\calls =>
          -- each expected constraint: its DDL constraint name, every SQLSTATE it can raise, its arm and HTTP status;
          -- pre-state outcome arms enter the same expected channel with origin `FromOutcomeArm` (GZ006)
          andThen (andThen (traverseO expectedArmOf ir.expected) (answeredOnce 0 [])) (\constraintArms =>
            let preExpected = map (\pa => MkExpectedArmSpec FromOutcomeArm (armTagName pa.preArm) (preStateStatus pa.preKind)) ir.preState
                allExpected = preExpected ++ constraintArms in
            case ir.mode of
              CallMode =>
                mapOutcome (\roles =>
                  (MkProgramSpec path (writeRef w).digest path.declName.name.userNameText members
                     (map (\b => (b.readKey, Array (Record (b.output ++ childWires b.children)))) backs) Columns varlenaMax
                     (WriteCase refusals backs footprint allExpected commitShape roles) Ungated adm, map (.object) calls, allJudges, maintainHelpers, pack.bundles, bundledWriters))
                  (rolesMap (map (\c => (c.principal, c.call)) calls))
              LoadMode => mapOutcome (\(s, os) => (s, os, allJudges, maintainHelpers, pack.bundles, bundledWriters)) (loadOf pack.layout members refusals footprint allExpected calls adm))))))))))))))))))))))
  where
    constraintSqlstates : Decl (envOf cs) KConstraint -> List SqlState
    constraintSqlstates d = case constraintRole cs d of
      KeyOf _ _ => [SqlUniqueViolation]
      PartialKeyOf _ _ _ => [SqlUniqueViolation]
      OverlapKeyOf _ _ => [SqlExclusionViolation]
      ProbedKeyOf _ _ => [SqlCheckViolation]
      InclusionOf _ (NativeInclusion i) => case nativeEnforcement i of
        Immediate _ => [SqlForeignKeyViolation]
        AtCommit => [SqlCheckViolation]
      InclusionOf _ (SetWise _) => [SqlCheckViolation]
      ImportReferenceOf _ _ _ => [SqlForeignKeyViolation]
      PeriodReferenceOf _ _ _ _ => [SqlForeignKeyViolation]
      TupleOf _ _ => [SqlCheckViolation]
      AccumulatedTupleOf _ _ => [SqlCheckViolation]
      ProbedTupleOf _ _ => [SqlCheckViolation]
      DenialOf _ _ _ => [SqlCheckViolation]
      SequenceOf q => case (nativeEnforcement q.inclusion, q.ordering) of
        (Immediate _, PositionedAt _) => [SqlForeignKeyViolation, SqlCheckViolation]
        (Immediate _, Unpositioned) => [SqlForeignKeyViolation]
        (AtCommit, _) => [SqlCheckViolation]
      HierarchyOf _ => [SqlUniqueViolation, SqlCheckViolation]
      DenseSequenceOf _ _ => []
      FirstWriterOf _ => []
      ProvedTupleOf _ => []
      ProvedDenialOf => []
      FoldOf _ => []
      ErasableLinkOf _ _ _ => []
      EraseGuardOf _ _ _ _ _ _ => [SqlCheckViolation]
      ActionBudgetOf _ _ => []
      NoForeignRootOf _ => []

    expectedArmOf : {0 wr : Writer} -> ExpectedConflict (rosterOf (envOf cs)) wr -> Outcome (QualName, List ExpectedArmSpec)
    expectedArmOf e =
      let d = MkDecl e.constraint in
      andThen (constraintIdent cs d) (\n =>
        case constraintSqlstates d of
          [] => ice (Disagreed RefusalSpecsDisagree (SubjectDecl (declPath (envOf cs) d)))
          sts@(_ :: _) => Done ((declPath (envOf cs) d).declName, map (\st => MkExpectedArmSpec (FromConstraint n st) (armTagName e.arm) e.status) sts))

    -- The expected entries' arms in the entries' order. A call's answer is found by (constraint name, SQLSTATE), the
    -- first entry's that holds the pair: an entry sharing a pair with an entry before it under another arm or status
    -- could answer no call, and is refused at its node `expected[j]`, naming both constraints.
    answeredOnce : Nat -> List (QualName, List ExpectedArmSpec) -> List (QualName, List ExpectedArmSpec) -> Outcome (List ExpectedArmSpec)
    answeredOnce _ _ [] = Done []
    answeredOnce j before ((q, arms) :: rest) =
      let shadows : ExpectedArmSpec -> ExpectedArmSpec -> Bool
          shadows o a = case (o.origin, a.origin) of
            (FromConstraint oc os, FromConstraint ac as) => oc == ac && os == as && not (o.arm == a.arm && o.status == a.status)
            _ => False
          refused : List Refusal
          refused = concatMap (\(oq, os) =>
            if any (\a => any (\o => shadows o a) os) arms
              then [MkRefusal (InDescription ((writeIR w).at ++ [AtKey "expected", AtIndex j])) (ExpectedConflictRefused q (RaisesAs oq))]
              else []) before in
      mapOutcome (\(here, after) => here ++ after)
        (both (case refused of { [] => Done arms; (r :: rs) => Refused (MkNonEmpty r rs) }) (answeredOnce (S j) (before ++ [(q, arms)]) rest))
    -- the writer roles of the principals the write serves: the callers of its judges
    writers : List (RoleRef WriterRole)
    writers = nubBy (\a, b => roleIdent a == roleIdent b)
                (concatMap (\wp => case rolesOf rs (writePrincipal wp) of { Found (_, wr) => [wr]; Missing => [] }) (neToList (writeProofs w)))
    -- constraints disclosed beyond at least one serving principal's RLS view
    disclosed : List DeclPath
    disclosed = nub (concatMap (\wp =>
      concatMap (\e => case entryKind e of { KindDisclosed => [entryConstraint e]; KindWithinView => [] }) (writeChannels wp))
      (neToList (writeProofs w)))
    -- every statement inside a planned statement, including native unique/exclusion probes on puts and keyed updates
    indexProbeStmt : {0 ar' : Nat} -> IndexProbe {r = rosterOf (envOf cs)} p ar' -> Grizzle.Plan.Statement.Stmt {r = rosterOf (envOf cs)} p ar'
    indexProbeStmt (UniqueNativeProbe np) = np.probe
    indexProbeStmt (ExclusionNativeProbe np) = np.probe
    stmtsOfPlanned : {0 ar' : Nat} -> PlannedStmt {r = rosterOf (envOf cs)} p ar' -> List (Grizzle.Plan.Statement.Stmt {r = rosterOf (envOf cs)} p ar')
    stmtsOfPlanned s@(ChangeStmt _ (InsertRows _ _ (ReplaceByKey _ _ ixs) _ _) _ _) = stmtOfPlanned s :: map indexProbeStmt ixs
    stmtsOfPlanned s@(ChangeStmt _ (UpdateByKey _ _ _ ixs) _ _) = stmtOfPlanned s :: map indexProbeStmt ixs
    stmtsOfPlanned s = [stmtOfPlanned s]
    -- Each AddedColumn local of the write, by relation and column (a founding reads its change's added lead here).
    addedArrays : List (QualName, AttrName, SqlIdent)
    addedArrays = concatMap (\(k, x) => case x of { AddedColumn q a => [(q, a.attributeName, paramIdent k)]; _ => [] })
                    (toList (indexedV (writeParams w)))

    -- The change index where each stratum after the first starts, in order.
    starts : List Nat
    starts = case (writeIR w).strata of
      [] => []
      (st :: sts) => from (length (stratumChanges st)) sts
      where
        from : Nat -> List (Stratum (rosterOf (envOf cs)) (writeIR w).letEnv) -> List Nat
        from _ [] = []
        from n (s :: ss) = n :: from (n + length (stratumChanges s)) ss

    -- The stratum of change c: how many strata after the first start at or before it.
    stratumOfChange : List Nat -> Nat -> Nat
    stratumOfChange ss c = length (filter (\s => s <= c) ss)

    -- The stratum a fill runs at the start of: its let's, or its change's.
    stratumOfFill : SplitFeeds -> Nat
    stratumOfFill (FeedsChange i) = stratumOfChange starts i
    stratumOfFill (FillsLet k) = foldr (\(j, l), acc => if j == k then l.letStratum else acc) 0 (zip [0 .. letCount (writeIR w).lets] (letsInOrder (writeIR w).lets))

    -- The statement a change index stands under, where a planned statement is a change's.
    changeOf : PlannedStmt {r = rosterOf (envOf cs)} p (length (writeParams w)) -> List Nat
    changeOf (ChangeStmt i _ _ _) = [i]
    changeOf (AppendRun i _) = [i]
    changeOf (AppendCheck i _ _) = [i]
    changeOf (GuardBeforeEffects _ _) = []
    changeOf (MaintainCall _ _) = []
    changeOf (UniqueCheck i _) = [i]
    changeOf (ExclusionCheck i _ _) = [i]

    -- The body: each statement's parts in order, each later stratum's fills placed right before the first statement of
    -- a change of that stratum (or one after it), so that stratum's changes read what the strata before it wrote. A
    -- fill no statement follows (none: every stratum has a change) closes the body, read for nothing.
    placed : Nat -> List (Nat, SplitFill (installationEvidence rp) (length (writeParams w)))
          -> List (List Nat, List (PlStmt (installationEvidence rp) (length (writeParams w))))
          -> List (PlStmt (installationEvidence rp) (length (writeParams w)))
    placed _ fills [] = map (PlFill . snd) fills
    placed k fills ((cs', ps) :: rest) =
      let k' = foldl max k (map (stratumOfChange starts) cs')
          now = filter (\(j, _) => j <= k') fills
          after = filter (\(j, _) => j > k') fills in
      map (PlFill . snd) now ++ ps ++ placed k' after rest

    -- The capture of a planned statement: a change whose statement answers its added rows (an insert a read-back reads
    -- the added tuples of, Plan.Catalogue's planInsert, its InsertRows' `added` labels) appends each answered column to
    -- its relation's AddedColumn local, in the heading's order; every other statement keeps nothing.
    captureFor : PlannedStmt {r = rosterOf (envOf cs)} p (length (writeParams w)) -> Outcome Capture
    captureFor (ChangeStmt n access _ _) = case (addedOf access, indexList n (writeChanges (writeIR w))) of
      ([], _) => Done NoCapture
      (l :: ls, Found c) =>
        let q = relRefName c.target
            vs = concatMap (\(k, x) => case x of { AddedColumn q' _ => if q' == q then [paramIdent k] else []; _ => [] })
                   (toList (indexedV (writeParams w))) in
        case zip (l :: ls) vs of
          (x :: xs) => if length vs == length (l :: ls) then Done (AppendColumns (x ::: xs))
                       else ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
          [] => ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
      (_ :: _, Missing) => ice (LengthsDiffer PairChanges (SubjectDecl (writeRef w).path))
      where
        addedOf : WriteAccess {r = rosterOf (envOf cs)} p ar' -> List SqlIdent
        addedOf (InsertRows _ _ _ _ added) = added
        addedOf (UpdateByKey _ _ _ _) = []
        addedOf (DeleteByKey _ _) = []
    captureFor _ = Done NoCapture

    -- The labels of a SELECT's select list (its first arm's, a union's arms all one heading).
    selectLabels : {0 ar' : Nat} -> SelectStmt ar' -> Outcome (List SqlIdent)
    selectLabels = selectLabelsOf (writeRef w).path

    -- A statement's answered columns, each its label in its select list, its OUT array (numbered from `k` on) and its
    -- element type, `lead`'s types first (a child's parent-row ordinal), then each attribute's; and the next number.
    answeredColumns : {0 ar' : Nat} -> Bits32 -> List SqlType -> SelectStmt ar' -> List (Attribute (rosterOf (envOf cs)))
                   -> Outcome (List1 (SqlIdent, SqlIdent, SqlType), Bits32)
    answeredColumns k lead q as =
      andThen (selectLabels q) (\labels =>
      let own = map (\a => sqlTypeOf env.speller ns a.attributeTy) as
          tys = lead ++ own in
      case zip3 labels (map (\j => spell (OutColumn (k + cast j))) [0 .. length tys]) tys of
        (c :: more) =>
          if length labels /= length tys then ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
          else Done (c ::: more, k + cast (length tys))
        [] => ice (WasEmpty (EmptyOf MColumn) (SubjectDecl (writeRef w).path)))

    -- A read-back's children, each run in the function after its parent's rows, its OUT parameters numbered from `k` on
    -- (its parent-row ordinal, then its columns), then its own children's, depth first: its statement's parameters bound
    -- to the function's own (each found among the write's) and to its parent's OUT arrays (`parent`, its parent's
    -- columns' arrays in its parent's result order, each it is sent at its position there), within PostgreSQL's
    -- limits. Each child's shape (its field, cardinality, rows' wires and children) and the next number beside.
    childrenBack : Bits32 -> List SqlIdent -> List (PlannedChild {r = rosterOf (envOf cs)} p)
                -> Outcome (List (BackChild (installationEvidence rp) (length (writeParams w))), List ChildShape, Bits32)
    childrenBack k _ [] = Done ([], [], k)
    childrenBack k parent (MkPlannedChild name card sent positions ps printed _ hd _ grand :: more) =
      let at = (writeIR w).at in
      andThen (withinLimits at (StmtSelect printed.statement)) (\_ =>
      andThen (bindsOf ps) (\binds =>
      andThen (answeredColumns k [sqlTypeOf env.speller ns TyInt8] printed.statement hd.attributes) (\(cols, k') =>
      andThen (headingWires env at (map (\a => (a, NoWireFacts)) hd.attributes)) (\out =>
      andThen (childrenBack k' (drop 1 (map (\(_, v, _) => v) (forget cols))) grand) (\(grandkids, grandShapes, k'') =>
      mapOutcome (\(others, shapes, k''') =>
                    ( MkBackChild (length ps) printed.statement (byPlan printed.advice printed.advised) binds cols grandkids :: others
                    , MkChildShape (propKey name.text) card out grandShapes :: shapes, k''' ))
        (childrenBack k'' parent more))))))
      where
        missing : Outcome a
        missing = ice (Missed (LookupMember MParameter (SubjectDecl (writeRef w).path)))
        -- a parameter of the write's, by its position among them
        ownAt : (qs : List (StmtParam (rosterOf (envOf cs)))) -> StmtParam (rosterOf (envOf cs)) -> Outcome (Fin (length qs))
        ownAt [] _ = missing
        ownAt (q :: qs) x = if q == x then Done FZ else mapOutcome FS (ownAt qs x)
        -- a column the child is sent: its parent's OUT array at the column's position in its parent's result
        sentAt : List (Attribute (rosterOf (envOf cs)), Nat) -> Attribute (rosterOf (envOf cs)) -> Outcome SqlIdent
        sentAt [] _ = missing
        sentAt ((b, j) :: bs) a = if a == b then (case indexList j parent of { Found v => Done v; Missing => missing }) else sentAt bs a
        bindsOf : (xs : List (StmtParam (rosterOf (envOf cs)))) -> Outcome (Vect (length xs) (ChildBind (length (writeParams w))))
        bindsOf [] = Done []
        bindsOf (ParentField a :: xs) = andThen (sentAt (zip sent.attributes positions) a) (\v => mapOutcome (ParentArray v ::) (bindsOf xs))
        bindsOf (x :: xs) = andThen (ownAt (writeParams w) x) (\i => mapOutcome (OwnParam i ::) (bindsOf xs))

    -- Each read-back the function answers, its OUT parameters numbered from `k` on (`o_0` is the commit mark): its
    -- SELECT's columns, each its label, its OUT array and its element type, then its children's (childrenBack), and
    -- its rows' wires as the module decodes them from those arrays, from its result's wire facts recorded at
    -- admission, each child at its field (a Many or AtLeastOne child an array of its rows, a One child its row). A
    -- column of an array type has no array of its own (PostgreSQL holds no array of arrays): refused until a read-back
    -- answers it another way.
    -- Pre-state refused and unchanged outcome arms lowered to `PlCheck (OutcomeArmCheck fire)` statements raising GZ006
    -- with the arm's name in `CONSTRAINT`.
    preStateStmtsOf : {0 wr : Writer}
                   -> List (PreStateArm (rosterOf (envOf cs)) wr, PlannedReadBack {r = rosterOf (envOf cs)} p (length (writeParams w)))
                   -> List (PlStmt (installationEvidence rp) (length (writeParams w)))
    preStateStmtsOf = map (\(pa, rb) =>
      let fire = case preStatePolarity pa.preKind of
            WhenPresent => FireWhenPresent
            WhenAbsent => FireWhenAbsent
          armId = spell (UserColumn (armTagName pa.preArm)) in
      PlCheck GuardDefault (MkCheckSpec (OutcomeArmCheck fire) armId (armId ::: []) rb.statement (byPlan rb.advice rb.advised)))

    -- Committed outcome arms lowered to `PlRun (BodySelect q) adv (OutcomeArmInto ix o__1 cols)` statements and their
    -- `CommittedArmSpec`s, numbering scalar OUT columns from `o__2` on and returning the starting OUT column number for
    -- read-backs (`1` for PlainCommit, `2 + totalArmCols` for ArmedCommit).
    committedArmsOf : {0 wr : Writer}
                   -> List (OutcomeArm (rosterOf (envOf cs)) wr)
                   -> List (PlannedReadBack {r = rosterOf (envOf cs)} p (length (writeParams w)))
                   -> List (List (Attribute (rosterOf (envOf cs)), WireFacts))
                   -> Outcome (CommitShape, List (PlStmt (installationEvidence rp) (length (writeParams w))), Bits32)
    committedArmsOf [] [] [] = Done (PlainCommit, [], 1)
    committedArmsOf as rbs wfs =
      if length as /= length rbs || length as /= length wfs
        then ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
        else
          let armOut = spell (OutColumn 1) in
          andThen (go 0 2 armOut (zip as (zip rbs wfs))) (\(specs, stmts, nextK) =>
            case specs of
              [] => Done (PlainCommit, [], 1)
              (s0 :: more) => Done (ArmedCommit (s0 ::: more), stmts, nextK))
      where
        armColumns : Bits32 -> SelectStmt (length (writeParams w)) -> List (Attribute (rosterOf (envOf cs)))
                  -> Outcome (List (SqlIdent, SqlIdent, SqlType), Bits32)
        armColumns k q attrs =
          andThen (selectLabels q) (\labels =>
          let tys = map (\a => sqlTypeOf env.speller ns a.attributeTy) attrs in
          if length labels /= length tys
            then ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
            else Done (zip3 labels (map (\j => spell (OutColumn (k + cast j))) [0 .. length tys]) tys, k + cast (length tys)))

        go : Nat -> Bits32 -> SqlIdent
          -> List (OutcomeArm (rosterOf (envOf cs)) wr, (PlannedReadBack {r = rosterOf (envOf cs)} p (length (writeParams w)), List (Attribute (rosterOf (envOf cs)), WireFacts)))
          -> Outcome (List CommittedArmSpec, List (PlStmt (installationEvidence rp) (length (writeParams w))), Bits32)
        go _ k _ [] = Done ([], [], k)
        go ix k armOut ((a, (rb, facts)) :: rest) =
          andThen (headingWires env (writeIR w).at facts) (\wires =>
          andThen (armColumns k rb.statement rb.head.attributes) (\(cols, k') =>
          mapOutcome (\(ss, ps, k'') =>
            ( MkCommittedArmSpec (armTagName a.arm) wires :: ss
            , PlRun (BodySelect rb.statement) (byPlan rb.advice rb.advised) (OutcomeArmInto ix armOut cols) :: ps
            , k'' ))
            (go (S ix) k' armOut rest)))

    backsOf : Bits32 -> List (PlannedReadBack {r = rosterOf (envOf cs)} p (length (writeParams w)), List (Attribute (rosterOf (envOf cs)), WireFacts))
           -> Outcome (List (BackOut (installationEvidence rp) (length (writeParams w)), ReadBackSpec))
    backsOf _ [] = Done []
    backsOf k ((rb, facts) :: rest) =
      andThen (headingWires env (writeIR w).at facts) (\outs =>
      andThen (answeredColumns k [] rb.statement rb.head.attributes) (\(cols, k') =>
      andThen (childrenBack k' (map (\(_, v, _) => v) (forget cols)) rb.children) (\(kids, shapes, k'') =>
      mapOutcome (\bs => (MkBackOut rb.statement (byPlan rb.advice rb.advised) cols kids, MkReadBackSpec (propKey (identNameText rb.name)) outs shapes) :: bs)
        (backsOf k'' rest))))

    perRole : {sentCount : Nat} -> (members : List InputMember) -> List (RootParam (length members) WholeInput)
           -> Vect sentCount SqlType -> WritePack (length (writeParams w))
           -> List (SqlIdent, SqlType)
           -> List (SqlExpr (length (writeParams w)) NotNull) -> List (SplitFill (installationEvidence rp) (length (writeParams w)))
           -> List (PlStmt (installationEvidence rp) (length (writeParams w)))
           -> List (FnCheck (installationEvidence rp) (length (writeParams w)))
           -> List (BackOut (installationEvidence rp) (length (writeParams w)))
           -> LockStatement (installationEvidence rp) (writeRef w).path
           -> WriteProof v (writeRef w) -> Outcome (RoleWrite (installationEvidence rp) (length members))
    perRole members rps sentTypes pack rcDecls gates before body checks outs lock wp =
      let principal = writePrincipal wp in
      case rolesOf rs principal of
        Missing => ice (Missed (LookupMember MPrincipal (SubjectDecl principal)))
        Found (readRole, writerRole) =>
          andThen (writeAdmissionCalls cr advice admitting principal writerRole) $ \admissions =>
          let sentW = sentOf (writeParams w)
              fbody = MkFnBody rcDecls (gates ++ map admissionGate admissions) (guardsOf sentW) (patternsOf sentW) before lock body checks (ReturnsOut outs)
              content = contentOf WriteFn (bytesFromUtf8 (declPathKey (writeRef w).path ++ "\n" ++ digestHex (writeRef w).digest ++ "\n"
                          ++ adviceModeText advice ++ "\n"
                          ++ identText (roleIdent writerRole) ++ "\n"
                          ++ identText (roleIdent readRole) ++ "\n"
                          ++ joinBy "," (toList (map (\p => identText p.name ++ ":" ++ printType p.type) pack.fnParams)) ++ "\n"
                          ++ joinBy "," (map (\(v, t) => identText v ++ ":" ++ printType t) (forget (fnColumns fbody))) ++ "\n"
                          ++ printFnBody advice pack.binds fbody))
              name = spellIn (InternalsSchema root) (Content WriteFn content)
              spec = MkFnSpec WriteFunction (writeRef w).path name pack.fnParams pack.fits pack.binds fbody in
          andThen (callStmtOf (writeIR w).at (writeRef w).path root (Content WriteFn content) pack.layout sentTypes
                     (map (\(v, t) => MkColumn (identText v) t) (forget (fnColumns fbody)))) $ \call =>
          mapOutcome (\prepared => MkRoleWrite principal.declName.name prepared (fnObject spec writerRole readRole advice) content name writerRole readRole admissions)
            (preparedOf call members rps)

    rolesMap : List (UserName, a) -> Outcome (TotalMap UserName a)
    rolesMap xs = Done (mapFromList xs)
    -- Each stage's COPY, of the relation input of its parameter.
    copiesOf : (members : List InputMember) -> List (InputStage (rosterOf (envOf cs))) -> List StagingTableCopy -> Outcome (List (CopySpec (length members)))
    copiesOf ms (i :: is) (c :: cs') = case memberAt ms i.param.text of
      Found k => mapOutcome (MkCopySpec c k ::) (copiesOf ms is cs')
      Missing => ice (Missed (LookupMember MParameter (SubjectDecl (writeRef w).path)))
    copiesOf _ [] [] = Done []
    copiesOf _ _ _ = ice (LengthsDiffer PairCopyColumns (SubjectDecl (writeRef w).path))

    -- A scalar parameter of the signature: a load's lock statement reads it as its apply function's own parameter of
    -- that name (the write function's), beside its relation inputs' stages.
    scalarInput : (String, InputAt (rosterOf (envOf cs))) -> Bool
    scalarInput (_, Locks.ScalarParam _ _) = True
    scalarInput _ = False

    -- One principal's apply function, calling its write function, and the program's call of it.
    applyOf : (members : List InputMember) -> List (SqlExpr 0 NotNull) -> LockStatement (installationEvidence rp) (writeRef w).path -> ParamsFill
           -> (params : List FnParam) -> AdvisedPass (installationEvidence rp) -> List (SqlExpr 0 NotNull) -> RoleWrite (installationEvidence rp) (length members)
           -> Outcome ((UserName, PreparedSpec (installationEvidence rp) (length members) WholeInput), DbObject (installationEvidence rp))
    applyOf members gates lock fill params advised args rw = case decEq (length params <= 100) True of
      No _ => notYet (writeIR w).at WriteOverParameterLimit
      Yes fits =>
        andThen (applyBody (gates ++ map admissionGate rw.admissions) lock fill advised (Installed (Internals root (Content WriteFn rw.content))) args) $ \body =>
        let fn = applyObj advice params rw.name.name body in
        andThen (applyCall root fn (map (.type) (fromList params))) $ \call =>
        mapOutcome (\apply => ((rw.principal, apply), fnObject (applySpec root (writeRef w).path fn (fromList params) fits body) rw.writer rw.reader advice))
          (preparedOf call members (fieldMembers members))

    -- A load's stages and their privileges: each principal's read role COPYs into a stage (INSERT on its COPY's columns,
    -- its transaction by the default), and its writer role, which owns the apply function, reads every column, settles a
    -- row and drops a refused document's rows, reaching the stages through USAGE on the internals schema that holds them.
    stageObjects : List TableObj -> List StagingTableCopy -> ParamsFill -> List (RoleWrite (installationEvidence rp) k) -> List (DbObject (installationEvidence rp))
    stageObjects tables copies fill calls =
      map DbTable tables
        ++ concatMap (\rw => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) rw.writer) :: concatMap (grantsOf rw) copies ++ paramsGrants rw fill) calls
      where
        -- the parameter stage: its writer role, which owns the apply function, inserts its one row, reads it and clears it after the load
        paramsGrants : RoleWrite (installationEvidence rp) k -> ParamsFill -> List (DbObject (installationEvidence rp))
        paramsGrants _ NoParamsFill = []
        paramsGrants rw (FillParams t _ cols _) =
          concatMap (\c => [DbGrant WriterRole (GrantInsert WriterWrites t c rw.writer), DbGrant WriterRole (GrantSelect t c rw.writer)]) (forget cols)
            ++ [DbGrant WriterRole (GrantDelete WriterWrites t rw.writer)]
        grantsOf : RoleWrite (installationEvidence rp) k -> StagingTableCopy -> List (DbObject (installationEvidence rp))
        grantsOf rw (MkStagingTableCopy t cols) =
          map (\(c, _) => DbGrant ReadRole (GrantStagingTableInsert t c rw.reader)) (forget cols)
            ++ map (\c => DbGrant WriterRole (GrantSelect t c rw.writer)) (xactCol :: map fst (forget cols))
            ++ [DbGrant WriterRole (GrantUpdate WriterWrites t settledCol rw.writer), DbGrant WriterRole (GrantDelete WriterWrites t rw.writer)]

    -- A load (a program in mode "load"): its relation inputs staged (Lower.LoadStage), its laws judged over the stages in
    -- passes (Lower.LoadLaws), and, per principal, its apply function (Lower.LoadApply) calling that principal's write
    -- function once over every surviving document; the program's call is the apply function's, after one COPY a stage.
    -- Its refusals are the write function's (a refusal it raises after the laws fails the whole load, as a write does);
    -- its outcome is the refused documents' rows, which the runtime reads by position.
    loadOf : PackLayout -> (members : List InputMember) -> List (RefusalSpec (installationEvidence rp) (length members)) -> CallFootprint (length members) -> List ExpectedArmSpec
          -> List (RoleWrite (installationEvidence rp) (length members)) -> Admission
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)))
    loadOf layout members refusals footprint arms calls adm =
      let ir = writeIR w
          path = (writeRef w).path in
      andThen (case findFirst (\l => l.load.path == path) loads of
                 Found l => Done l
                 Missing => ice (Missed (LookupDecl path))) $ \(MkLoadSeeks lp seeks) =>
      let stages = lp.stages in
      andThen (loadPass stages.stages objs.domains applyVars names lp.program lp.cores seeks) $ \pass =>
      andThen (advisedPass (\s => byPlan s.advice s.advised) pass) $ \advised =>
      andThen (traverseO (gateSqlOf {ar = 0} root cr WriterClaims ir.at) ir.gates) $ \gates =>
      andThen (signatureOf cs ns (sentOf (writeParams w)) []) $ \sig =>
      andThen (case lockStatement rp (writeProgramIx w) ({ inputs := map (\(n, input) => (n.text, input)) (lockInputs stages) ++ filter scalarInput sig.inputs } sig) of { Right l => Done l; Left e => Internal e }) $ \lock =>
      andThen (copiesOf members (forget stages.inputs) (forget stages.copies)) $ \copies =>
      andThen (packLoadArgs path layout stages.argsOf) $ \writeArgs =>
      andThen (traverseO (applyOf members gates lock stages.paramsFill stages.params advised writeArgs) calls) $ \applies =>
      case copies of
        [] => ice (WasEmpty (EmptyOf MParameter) (SubjectDecl path))
        (c :: cc) =>
          mapOutcome (\roles =>
            (MkProgramSpec path (writeRef w).digest path.declName.name.userNameText members [] Columns varlenaMax
               (LoadCase (c ::: cc) refusals footprint arms roles) Ungated adm,
             map (.object) calls ++ map snd applies ++ stageObjects (forget stages.tables) (forget stages.copies) stages.paramsFill calls))
            (rolesMap (map fst applies))


-- ---------------------------------------------------------------------------------------------------------------
-- Stored relations' maintenance

||| A stored relation's maintenance function as the installation's objects need it: the function, each relation its
||| statements read (its table), and the stored relation it writes.
record MaintainedFn where
  constructor MkMaintainedFn
  function : FunctionObj
  ||| The writer roles whose write functions call it directly inline (its EXECUTE grantees, when affected-key discovery
  ||| reads no table), each reaching it through the internals schema. Calls that read any table go through an
  ||| internals-owned MaintainHelper (`m__*`), which invokes this function as its owner without granting EXECUTE to writers.
  writers : List (RoleRef WriterRole)
  reads : List QualName
  stored : QualName

-- A maintenance function's parameters, `p_<i>` from `i`, each of its type.
keyParams : Bits32 -> List SqlType -> List FnParam
keyParams _ [] = []
keyParams i (t :: ts) = MkFnParam (spell (ParamName i)) t :: keyParams (i + 1) ts

keyParamsLength : (i : Bits32) -> (ts : List SqlType) -> length (keyParams i ts) = length ts
keyParamsLength _ [] = Refl
keyParamsLength i (_ :: ts) = cong S (keyParamsLength (i + 1) ts)

-- The reached keys' arrays' types, one a key attribute.
keyTypes : CatalogRender r -> Heading r -> List SqlType
keyTypes cr h = map (\a => TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy)) (attributes h)

keyTypesLength : (cr : CatalogRender r) -> (h : Heading r) -> length (keyTypes cr h) = length (attributes h)
keyTypesLength cr h = lengthMap {f = \a => TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy)} (attributes h)

-- Whether a write's statement calls the maintenance of `rel` directly inline (reading no table or imported view; calls
-- that read any table or imported view run inside an internals-owned `m__*` helper that calls `rel`'s maintenance as
-- its owner).
callsMaintenanceInline : QualName -> PlannedStmt {r} p ar -> Bool
callsMaintenanceInline rel (MaintainCall q st) = andB (q == rel) (andB (isNil (probeLocalReads st)) (isNil (probeImportReads st)))
callsMaintenanceInline _ _ = False

-- Rewrite provisional maintenance `Internals root oldObj` references to their finalized caller- and advice-addressed
-- `Obj` names in `renames`.
rewriteMaintRef : RootName -> TotalMap SqlIdent Obj -> ObjRef -> ObjRef
rewriteMaintRef root renames (Internals r o) =
  if identNameText r == identNameText root
    then case lookupMap (spell o) renames of
           Found o' => Internals r o'
           Missing => Internals r o
    else Internals r o
rewriteMaintRef _ _ ref = ref

||| A stored relation's planned maintenance lowered: its function (Ddl.Function.mintMaintenance) in the internals schema,
||| its parameters the reached keys' arrays of the key attributes' types, its cascades rewritten to finalized dependent
||| maintenance names, its row hooks rewritten to finalized rank Apply names, its content-addressed name hashing its
||| complete rendered body, advice mode, parameter types and canonically sorted inline callers; and the relations its
||| statements read.
lowerMaintenance : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {0 ip : IndexPlan cs} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat}
                -> RootName -> CatalogRender (rosterOf (envOf cs)) -> DdlRoles -> AdviceMode
                -> List (PlannedWrite {r = rosterOf (envOf cs)} v ip cat rp)
                -> TotalMap QualIdent QualIdent -> TotalMap SqlIdent Obj
                -> PlannedMaintenance {r = rosterOf (envOf cs)} ip
                -> Outcome (MaintainedFn, TotalMap SqlIdent Obj)
lowerMaintenance cs root cr rs advice writes rankRenames maintRenames m =
  let owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ()))
      callers = canonicalRoleRefs
                  (concatMap (\w => if any (callsMaintenanceInline m.relation) (writeStatements w)
                                      then concatMap (\wp => case rolesOf rs (writePrincipal wp) of
                                                               Found (_, writer) => [writer]
                                                               Missing => []) (neToList (writeProofs w))
                                      else []) writes)
      reads = nub (concatMap (\(_, st) => concatMap ownRelation st.occurrences) m.statements
                   ++ concatMap (\(_, st) => concatMap ownRelation st.occurrences) m.cascades)
      -- its own parameters: the reached keys' arrays, then the places of the groups the call reaches whole
      ps = keyParams 0 (keyTypes cr m.keys ++ [TyArray (TyBuiltin TInt4)])
      -- the reached keys' locks first (they name no relation: no advice), then the kernel's statements, then its
      -- dependents' maintenance (rewritten to their finalized caller- and advice-addressed names) over the keys its
      -- captured rows reach, then the row hooks
      rewrittenCascades = map (\(_, st) => (mapInstalledFn (rewriteMaintRef root maintRenames) st.sql, st.advice, NoCapture)) m.cascades
      bodies = appendl (map (\l => (BodySelect l, noAdvice, NoCapture)) m.locks)
               (map (\(k, st) => (st.sql, st.advice, captureOf k)) m.statements ++ rewrittenCascades) in
  case decEq (length ps + 0 <= 100) True of
    No _ => notYet [] WriteOverParameterLimit
    Yes fits => case decEq (length m.params) (length ps + length hookArrays) of
      No _ => Internal (MkIce InLowerProgram (LengthsDiffer PairStatementParameters (SubjectRelation m.relation)))
      Yes same =>
        let stmts = replace {p = \n => List1 (SqlBody n, Advice, Capture)} same bodies
            finalObj = Content WriteFn (contentOf WriteFn (bytesFromUtf8
                         ("maintain\n"
                           ++ adviceModeText advice ++ "\n"
                           ++ joinBy "," (map (\p => printType p.type) ps) ++ "\n"
                           ++ joinBy "," (map (identText . roleIdent) callers) ++ "\n"
                           ++ render (maintainSql advice (MkMaintainBody (length ps) hookArrays stmts hookCalls)))))
            finalName = spellIn (InternalsSchema root) finalObj in
        Done (MkMaintainedFn (mintMaintenance finalName ps fits owner (MkMaintainBody (length ps) hookArrays stmts hookCalls) Refl callers advice) callers reads m.relation,
              insertMap (spell m.name) finalObj maintRenames)
  where
    ownRelation : Occurrence {r = rosterOf (envOf cs)} ip -> List QualName
    ownRelation o = case o.owner of
      OwnRelation q _ => [q]
      _ => []
    -- each hooked column (by its place among the hooks' columns) and its two arrays, the rows the kernels removed and
    -- those they added, named past the function's parameters
    hookedAt : List (Nat, Nat)
    hookedAt = zip [0 .. length m.hooked] m.hooked
    arraysOf : Nat -> (SqlIdent, SqlIdent)
    arraysOf j = let nk = S (length (attributes m.keys)) in (spell (ParamName (cast (nk + 2 * j))), spell (ParamName (cast (nk + 2 * j + 1))))
    hookArrays : List (SqlIdent, SqlType)
    hookArrays = concatMap (\(j, pos) => case indexList pos (attributes m.stored) of
                   Found a => let t = TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy) in [(fst (arraysOf j), t), (snd (arraysOf j), t)]
                   Missing => []) hookedAt
    arraysAtColumn : Nat -> (SqlIdent, SqlIdent)
    arraysAtColumn pos = case findFirst (\(_, p) => p == pos) hookedAt of
      Found (j, _) => arraysOf j
      Missing => arraysOf 0
    -- what a kernel keeps for the hooks: a DELETE's removed rows, an INSERT's added ones, an UPDATE's rows before (its
    -- first labels) as removed and after as added; nothing without hooks
    captureOf : KernelStatement -> Capture
    captureOf k = case (k, hookedAt) of
      (DeleteRemoved, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, fst (arraysOf j))) (x ::: xs))
      (InsertAdded, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, snd (arraysOf j))) (x ::: xs))
      (UpdateChanged, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, fst (arraysOf j))) (x ::: xs)
                                                   ++ map (\(j, _) => (hookLabel (length m.hooked + j), snd (arraysOf j))) (x ::: xs))
      _ => NoCapture
    hookName : QualIdent -> QualIdent
    hookName q = case lookupMap q rankRenames of
      Found q' => q'
      Missing => q
    hookCalls : List (QualIdent, List1 SqlIdent)
    hookCalls = map (\h => (hookName h.function, map (fst . arraysAtColumn) h.columns ++ map (snd . arraysAtColumn) h.columns)) m.hooks

-- Lower every planned maintenance in `calleesFirst` order, threading the provisional-to-final rename map so each
-- cascading maintenance hashes the finalized names of the dependent maintenances it calls.
lowerMaintenances : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {0 ip : IndexPlan cs} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat}
                 -> RootName -> CatalogRender (rosterOf (envOf cs)) -> DdlRoles -> AdviceMode
                 -> List (PlannedWrite {r = rosterOf (envOf cs)} v ip cat rp)
                 -> TotalMap QualIdent QualIdent -> List (PlannedMaintenance {r = rosterOf (envOf cs)} ip)
                 -> Outcome (List MaintainedFn, TotalMap SqlIdent Obj)
lowerMaintenances cs root cr rs advice writes rankRenames = go emptyMap []
  where
    go : TotalMap SqlIdent Obj -> List MaintainedFn -> List (PlannedMaintenance {r = rosterOf (envOf cs)} ip)
      -> Outcome (List MaintainedFn, TotalMap SqlIdent Obj)
    go renames acc [] = Done (reverse acc, renames)
    go renames acc (m :: ms) =
      andThen (lowerMaintenance cs root cr rs advice writes rankRenames renames m) (\(mf, renames') =>
        go renames' (mf :: acc) ms)

-- A command a maintenance policy grants the internals role, its name's last part (`maintain_<command>`).
data MaintainCommand = MaintainSelect | MaintainInsert | MaintainUpdate | MaintainDelete

maintainName : MaintainCommand -> IdentName
maintainName MaintainSelect = identLit (userNameLit "maintain_select")
maintainName MaintainInsert = identLit (userNameLit "maintain_insert")
maintainName MaintainUpdate = identLit (userNameLit "maintain_update")
maintainName MaintainDelete = identLit (userNameLit "maintain_delete")

||| Each maintenance function's objects: the function, then the internals role's privileges it runs with (USAGE on each
||| schema it reads or writes, SELECT on every column of each relation it reads and of the stored relation, INSERT of
||| every column, UPDATE of each column outside its key and DELETE on the stored relation), and, on each of those
||| tables row security governs (`authority`'s), a policy for the internals role alone over every row
||| (`<relation>__internals__maintain_<command>__policy`), so no caller's view hides a row of the definition from its
||| maintenance. Each law's judge (JudgedFn) and each table-reading maintenance call helper (MaintainHelper) likewise:
||| the function, the internals role's reads of each relation it reads under that policy, and USAGE on the internals
||| schema for each writer role calling it. Each privilege and policy once, however many functions need it, and none the
||| installation's other objects already state (`prior`).
maintenanceObjects : (cs : CheckedSchema) -> RootName -> CatalogRender (rosterOf (envOf cs)) -> (authority : List (DbObject ev))
                  -> (prior : List (DbObject ev)) -> List MaintainedFn -> List JudgedFn -> List MaintainHelper
                  -> List (QualName, List (RoleRef WriterRole)) -> List ((QualName, QualIdent), List (RoleRef WriterRole)) -> Outcome (List (DbObject ev))
maintenanceObjects cs root cr authority prior fns judges callHelpers loadReads loadImportReads =
  let merged = mergeJudges judges
      mergedHelpers = mergeHelpers callHelpers
      governedSet = foldl (\m, o => case o of { DbRlsEnable u => insertMap u () m; _ => m }) emptyMap authority
      helperCallers = map (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) w))
                        (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.callers) merged ++ concatMap (.callers) mergedHelpers)) in
  andThen (traverseO (objectsOf governedSet) fns) $ \per =>
  andThen (traverseO (reading governedSet) (nub (concatMap (.reads) merged ++ concatMap (.reads) mergedHelpers))) $ \judging =>
  andThen (traverseO readingImport (nub (concatMap (.importReads) merged ++ concatMap (.importReads) mergedHelpers))) $ \impJudging =>
  andThen (traverseO (locking governedSet) (nub (concatMap (.locks) merged ++ concatMap (.locks) mergedHelpers))) $ \locked =>
  andThen (traverseO (loadLawReading governedSet) (dedupLoadReads loadReads)) $ \loaded =>
  andThen (traverseO loadImportReading (dedupLoadImportReads loadImportReads)) $ \impLoaded =>
  Done (map (DbFunction . (.function)) fns ++ map (DbFunction . (.function)) merged ++ map (DbFunction . (.function)) mergedHelpers
          ++ once (map keyOf prior) (concat per ++ concat judging ++ concat impJudging ++ concat locked ++ concat loaded ++ concat impLoaded ++ helperCallers))
  where
    -- Two writes with identical judge SQL, advice, parameter types and sorted caller set share one `j__*` function:
    -- created once (callers are in the content hash, so matching names already carry the same callers; PostgreSQL
    -- refuses a second CREATE FUNCTION of one signature, 42723).
    mergeJudges : List JudgedFn -> List JudgedFn
    mergeJudges js =
      let (order, byName) = foldl step ([], emptyMap) js in
      mapMaybe (\q => case lookupMap q byName of { Found j => Just j; Missing => Nothing }) (reverse order)
      where
        step : (List QualIdent, TotalMap QualIdent JudgedFn) -> JudgedFn -> (List QualIdent, TotalMap QualIdent JudgedFn)
        step (ord, m) j =
          let q = fnName j.function in
          case lookupMap q m of
            Missing => (q :: ord, insertMap q (MkJudgedFn j.function (nub j.reads) (nub j.importReads) (nub j.locks) j.callers) m)
            Found k => (ord, insertMap q (MkJudgedFn k.function (nub (k.reads ++ j.reads)) (nub (k.importReads ++ j.importReads)) (nub (k.locks ++ j.locks)) k.callers) m)

    -- Two writes with identical maintenance-call SQL, advice, parameter types and sorted caller set share one `m__*`
    -- function: created once (callers are in the content hash, so matching names already carry the same callers).
    mergeHelpers : List MaintainHelper -> List MaintainHelper
    mergeHelpers hs =
      let (order, byName) = foldl step ([], emptyMap) hs in
      mapMaybe (\q => case lookupMap q byName of { Found h => Just h; Missing => Nothing }) (reverse order)
      where
        step : (List QualIdent, TotalMap QualIdent MaintainHelper) -> MaintainHelper -> (List QualIdent, TotalMap QualIdent MaintainHelper)
        step (ord, m) h =
          let q = fnName h.function in
          case lookupMap q m of
            Missing => (q :: ord, insertMap q (MkMaintainHelper h.function (nub h.reads) (nub h.importReads) (nub h.locks) h.callers) m)
            Found k => (ord, insertMap q (MkMaintainHelper k.function (nub (k.reads ++ h.reads)) (nub (k.importReads ++ h.importReads)) (nub (k.locks ++ h.locks)) k.callers) m)
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    yes : SqlExpr 0 NotNull
    yes = ELit (LitBool True)
    columnsOf : QualName -> Outcome (Decl (envOf cs) KRelation, List SqlIdent)
    columnsOf q = case relationNamed cs q of
      Found d => Done (d, map (\a => cr.catAttribute a.attributeName) (attributes (heading (envOf cs) d)))
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
    policyName : QualName -> MaintainCommand -> Outcome SqlIdent
    policyName q op = case identName q.name.userNameText of
      IsIdentName t => Done (spell (TableConstraint t (PolicyOf (identLit (userNameLit "internals")) (maintainName op))))
      NotIdentName _ => ice (Unadmitted (AdmittedName (SubjectRelation q)))
    reading : TotalMap QualIdent () -> QualName -> Outcome (List (DbObject ev))
    reading gov q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      andThen (policyName q MaintainSelect) $ \n =>
      Done (DbGrant InternalsRole (GrantUsage t.schema owner) :: map (\c => DbGrant InternalsRole (GrantSelect t c owner)) cols
            ++ (if memberMap t gov then [DbRlsPolicy (MkRlsPolicyObj n t ForSelect InternalsRole InternalsCommand owner (SelectUsing yes))] else []))
    -- An imported relation read by a law judge through its consumer law barrier view in ImportsSchema: the internals
    -- role holds USAGE on ImportsSchema and column-level SELECT on the barrier view (Ddl.Print wraps GrantSelect in
    -- actingFor <root>__importer automatically).
    readingImport : (QualName, QualIdent) -> Outcome (List (DbObject ev))
    readingImport (q, v) =
      andThen (columnsOf q) $ \(_, cols) =>
      Done (DbGrant InternalsRole (GrantUsage v.schema owner) :: map (\c => DbGrant InternalsRole (GrantSelect v c owner)) cols)
    -- a relation a judge's probe locks rows of: UPDATE on its first column (PostgreSQL's privilege for a row lock) and,
    -- where row security governs it, the internals role's UPDATE policy over every row (a row lock reads under the
    -- UPDATE policies too), so no caller's view hides a parent row from its law
    locking : TotalMap QualIdent () -> QualName -> Outcome (List (DbObject ev))
    locking gov q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      andThen (policyName q MaintainUpdate) $ \nu =>
      case cols of
        [] => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
        (c :: _) => Done (DbGrant InternalsRole (GrantUpdate InternalsWrites t c owner)
                          :: (if memberMap t gov then [DbRlsPolicy (MkRlsPolicyObj nu t ForUpdate InternalsRole InternalsCommand owner (UpdateUsingCheck yes yes))] else []))
    writing : TotalMap QualIdent () -> QualName -> Outcome (List (DbObject ev))
    writing gov q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(d, cols) =>
      let keyCols = map (\c => cr.catAttribute (Authored (columnName cs c))) (neToList (primaryKey cs d)) in
      andThen (policyName q MaintainInsert) $ \ni =>
      andThen (policyName q MaintainUpdate) $ \nu =>
      andThen (policyName q MaintainDelete) $ \nd =>
      Done (map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites t c owner)) cols
            ++ map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites t c owner)) (filter (\c => not (elem c keyCols)) cols)
            ++ [DbGrant InternalsRole (GrantDelete InternalsWrites t owner)]
            ++ (if memberMap t gov
                  then [ DbRlsPolicy (MkRlsPolicyObj ni t ForInsert InternalsRole InternalsCommand owner (InsertCheck yes))
                       , DbRlsPolicy (MkRlsPolicyObj nu t ForUpdate InternalsRole InternalsCommand owner (UpdateUsingCheck yes yes))
                       , DbRlsPolicy (MkRlsPolicyObj nd t ForDelete InternalsRole InternalsCommand owner (DeleteUsing yes)) ]
                  else []))
    -- each caller reaches the function through the internals schema
    calling : MaintainedFn -> List (DbObject ev)
    calling f = map (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) w)) f.writers
    -- A load's apply function runs as its principal's writer role with row_security = on, judging commit-time probes
    -- over base tables the load's inserts may not directly read (e.g. a multi-table denial constraint or derived
    -- check). Grant USAGE/SELECT on those tables and a FOR SELECT USING (true) policy when the writer role does not
    -- already hold one in `authority`, matching per-call law judges' whole-table visibility.
    hasOpenWriterSelect : QualIdent -> RoleRef WriterRole -> Bool
    hasOpenWriterSelect t w = any isOpen authority
      where
        isOpen : DbObject ev -> Bool
        isOpen (DbRlsPolicy (MkRlsPolicyObj _ t' ForSelect WriterRole WriterCommand w' (SelectUsing (ELit (LitBool True))))) =
          t' == t && roleIdent w' == roleIdent w
        isOpen _ = False
    dedupLoadReads : List (QualName, List (RoleRef WriterRole)) -> List (QualName, List (Nat, RoleRef WriterRole))
    dedupLoadReads pairs =
      let byRel = foldl (\acc, (q, ws) => insertWithMap (\a, b => nubBy (\x, y => roleIdent x == roleIdent y) (a ++ b)) q ws acc) emptyMap pairs in
      map (\(q, ws) => (q, indexed ws)) (mapToList byRel)
    loadLawReading : TotalMap QualIdent () -> (QualName, List (Nat, RoleRef WriterRole)) -> Outcome (List (DbObject ev))
    loadLawReading gov (q, ws) =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      mapOutcome concat $ traverseO (\(i, w) =>
        andThen (case (identName q.name.userNameText, identName "writer", identName ("load_" ++ show i)) of
                   (IsIdentName tn, IsIdentName p, IsIdentName o) => Done (spell (TableConstraint tn (PolicyOf p o)))
                   _ => ice (Unadmitted (AdmittedName (SubjectRelation q)))) $ \n =>
        Done (DbGrant WriterRole (GrantUsage t.schema w)
              :: map (\c => DbGrant WriterRole (GrantSelect t c w)) cols
              ++ (if memberMap t gov && not (hasOpenWriterSelect t w)
                    then [DbRlsPolicy (MkRlsPolicyObj n t ForSelect WriterRole WriterCommand w (SelectUsing yes))]
                    else []))) ws
    dedupLoadImportReads : List ((QualName, QualIdent), List (RoleRef WriterRole)) -> List ((QualName, QualIdent), List (RoleRef WriterRole))
    dedupLoadImportReads pairs =
      let byView = foldl (\acc, (qv, ws) => insertWithMap (\a, b => nubBy (\x, y => roleIdent x == roleIdent y) (a ++ b)) qv ws acc) emptyMap pairs in
      mapToList byView
    loadImportReading : ((QualName, QualIdent), List (RoleRef WriterRole)) -> Outcome (List (DbObject ev))
    loadImportReading ((q, v), ws) =
      andThen (columnsOf q) $ \(_, cols) =>
      Done (concatMap (\w => DbGrant WriterRole (GrantUsage v.schema w) :: map (\c => DbGrant WriterRole (GrantSelect v c w)) cols) ws)
    objectsOf : TotalMap QualIdent () -> MaintainedFn -> Outcome (List (DbObject ev))
    objectsOf gov f =
      andThen (traverseO (reading gov) (nub (f.stored :: f.reads))) $ \rs =>
      mapOutcome (\ws => calling f ++ concat rs ++ ws) (writing gov f.stored)
    -- an object by its statements
    keyOf : DbObject ev -> List String
    keyOf o = map render (neToList (ddlSql o))
    onceBy : Ord k => (a -> k) -> List k -> List a -> List a
    onceBy f priorKeys = go (foldl (\m, k => insertMap k () m) emptyMap priorKeys) []
      where
        go : TotalMap k () -> List a -> List a -> List a
        go _ acc [] = reverse acc
        go seen acc (o :: os) =
          let k = f o in
          if memberMap k seen then go seen acc os else go (insertMap k () seen) (o :: acc) os
    -- each object once, and none the installation's other objects already state (`prior`), by its statements
    once : List (List String) -> List (DbObject ev) -> List (DbObject ev)
    once = onceBy keyOf

||| One positioned page's rank index as the installation keeps it: its shape (Sql.Rank) and the read roles of its
||| principals, which call its Selects and Counts.
public export
record RankUse where
  constructor MkRankUse
  shape : RankShape
  readers : List (RoleRef ReadRole)

||| Each positioned page's rank index (Plan.Catalogue's PositionedPage), by its read's principals' read roles.
rankUsesOf : DdlRoles -> List (PlannedRead {r} v p) -> List RankUse
rankUsesOf rs = concatMap useOf
  where
    readersOf : PlannedRead {r} v p -> List (RoleRef ReadRole)
    readersOf pr = concatMap (\rp => case rolesOf rs (readPrincipal rp) of
                                       Found (reader, _) => [reader]
                                       Missing => []) (neToList (readProofs pr))
    useOf : PlannedRead {r} v p -> List RankUse
    useOf pr = case readPage pr of
      PositionedPage shape _ => [MkRankUse shape (readersOf pr)]
      _ => []

-- A rank index's columns at its table's own column types (a refinement's column holds its base type, which a stored
-- relation's maintenance hands the row hook). Shared by `rankRenamesOf` and `rankObjects`.
typedRankShape : List TableObj -> RankShape -> Outcome RankShape
typedRankShape tables sh = case findFirst (\t => t.name == sh.table) tables of
  Found t => case (traverseL (retype t) sh.scope, traverseL (retype t) (forget sh.order)) of
    (Found sc, Found (o :: os)) => Done ({ scope := sc, order := o ::: os } sh)
    _ => ice (Missed (LookupMember MColumn WholeInstallation))
  Missing => ice (Missed (LookupMember MColumn WholeInstallation))
  where
    retype : TableObj -> RankColumn -> Lookup RankColumn
    retype t c = case findFirst (\o => columnName o == c.name) (neToList t.columns) of
      Found (StoredColumn _ ty _ _) => Found ({ type := ty } c)
      _ => Missing
    traverseL : (RankColumn -> Lookup RankColumn) -> List RankColumn -> Lookup (List RankColumn)
    traverseL _ [] = Found []
    traverseL g (x :: xs) = case g x of
      Found y => mapLookup (y ::) (traverseL g xs)
      Missing => Missing

-- The canonically deduplicated and sorted read roles of every page reading a rank index.
rankReadersOf : List RankUse -> RankShape -> List (RoleRef ReadRole)
rankReadersOf uses sh = canonicalRoleRefs (concatMap (.readers) (filter (\u => u.shape.nodes == sh.nodes) uses))

-- Rewrite provisional `Named` rank function references in positioned-page queries to their finalized caller- and
-- advice-addressed names.
rewriteRankRef : TotalMap QualIdent QualIdent -> ObjRef -> ObjRef
rewriteRankRef renames (Named q) = case lookupMap q renames of
  Found q' => Named q'
  Missing => Named q
rewriteRankRef _ ref = ref

-- Map every provisional rank function name (AdviceOff, no callers, untyped shape) to its finalized content-addressed
-- name covering AdviceMode, canonically sorted readers (for Select/Count), and typed shape columns.
rankRenamesOf : RootName -> AdviceMode -> List TableObj -> List RankUse -> Outcome (TotalMap QualIdent QualIdent)
rankRenamesOf root advice tables uses =
  mapOutcome (mapFromList . concat) (traverseO pairsOf (nubBy (\a, b => a.nodes == b.nodes) (map (.shape) uses)))
  where
    readFns : List RankFn
    readFns = [RankSelect SortAsc, RankSelect SortDesc, RankCount Below, RankCount AtOrBelow]
    pairsOf : RankShape -> Outcome (List (QualIdent, QualIdent))
    pairsOf sh = mapOutcome (\typedSh =>
      let readers = map roleIdent (rankReadersOf uses sh)
          oldIns = rankFnName root AdviceOff [] sh RankInsert
          oldDel = rankFnName root AdviceOff [] sh RankDelete
          newIns = rankFnName root advice [] typedSh RankInsert
          newDel = rankFnName root advice [] typedSh RankDelete
          oldApp = rankFnName root AdviceOff [] sh (RankApply oldIns oldDel)
          newApp = rankFnName root advice [] typedSh (RankApply newIns newDel) in
      (oldIns, newIns) :: (oldDel, newDel) :: (oldApp, newApp)
        :: map (\f => (rankFnName root AdviceOff [] sh f, rankFnName root advice readers typedSh f)) readFns)
      (typedRankShape tables sh)

||| Each rank index the installation's positioned pages read, once however many pages read it: its node table
||| (Ddl.Rank.rankTable, filled from its table in the transaction that creates it), its Insert, Delete and Apply (kept by
||| the stored relation's maintenance), and the Select of each direction a page reads, every function SECURITY DEFINER
||| owned by the internals role; the internals role's privileges they run with (USAGE on each schema, SELECT on the
||| ranked table's scope and order columns, every privilege maintenance takes on the node table) and, where row security
||| governs the ranked table (`authority`'s), its policy over every row for the internals role, so no caller's view
||| hides a row its positions count; each Select callable by its pages' read roles, through the internals schema. A
||| stored relation's rank is kept by its maintenance (its row hook, Apply); a rank over a base table a write program
||| changes is refused (PositionedPageOverWrites) until a write function keeps it.
rankObjects : RootName -> AdviceMode -> (tables : List TableObj) -> (authority : List (DbObject ev)) -> (writes : List (DbObject ev)) -> List RankUse
           -> Outcome (List (DbObject ev))
rankObjects root advice tables authority writes uses =
  andThen (traverseO (typedRankShape tables) (nubBy (\a, b => a.nodes == b.nodes) (map (.shape) uses))) (\shapes => mapOutcome concat (traverseO objectsOf shapes))
  where
    -- a table a write program writes itself (its writer roles' grants); a stored relation's maintenance keeps its
    -- ranks through its row hooks (Plan.Catalogue.rankHooksOf)
    written : QualIdent -> Bool
    written t = any (\o => case o of
      DbGrant WriterRole (GrantInsert _ q _ _) => q == t
      DbGrant WriterRole (GrantUpdate _ q _ _) => q == t
      DbGrant WriterRole (GrantDelete _ q _) => q == t
      _ => False) writes
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    internals : SqlIdent
    internals = spell (InternalsSchema root)
    fnOf : RankShape -> RankFn -> List SqlIdent -> Outcome FunctionObj
    fnOf sh f callers = case decEq (length (rankParams sh f) + outColumns (rankResult sh f) <= 100) True of
      Yes fits => Done (mintRank (rankFnName root advice callers sh f) sh f fits owner callers advice)
      No _ => ice (Unadmitted (AdmittedWidth MParameter (SubjectNode [])))
    governed : QualIdent -> Bool
    governed t = any (\o => case o of { DbRlsEnable u => u == t; _ => False }) authority
    readFns : List RankFn
    readFns = [RankSelect SortAsc, RankSelect SortDesc, RankCount Below, RankCount AtOrBelow]
    objectsOf : RankShape -> Outcome (List (DbObject ev))
    objectsOf sh = if written sh.table then Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented PositionedPageOverWrites)) []) else
      let t = sh.table
          tableCols = map (.name) (sh.scope ++ forget sh.order)
          nodeCols = tableCols ++ [spell (Fixed RankLevel), spell (Fixed RankCount)]
          fenceAndCount = map (.name) (forget sh.order) ++ [spell (Fixed RankCount)]
          readers = rankReadersOf uses sh
          readerIdents = map roleIdent readers
          insName = rankFnName root advice [] sh RankInsert
          delName = rankFnName root advice [] sh RankDelete in
      andThen (rankTable sh) $ \nodes =>
      andThen (fnOf sh RankInsert []) $ \ins =>
      andThen (fnOf sh RankDelete []) $ \del =>
      andThen (fnOf sh (RankApply insName delName) []) $ \app =>
      andThen (traverseO (\f => fnOf sh f readerIdents) readFns) $ \reads =>
      Done ([DbTable nodes, DbGrant InternalsRole (GrantUsage t.schema owner), DbGrant InternalsRole (GrantUsage internals owner)]
            ++ map (\c => DbGrant InternalsRole (GrantSelect t c owner)) tableCols
            ++ map (\c => DbGrant InternalsRole (GrantSelect sh.nodes c owner)) nodeCols
            ++ map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites sh.nodes c owner)) nodeCols
            ++ map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites sh.nodes c owner)) fenceAndCount
            ++ [DbGrant InternalsRole (GrantDelete InternalsWrites sh.nodes owner)]
            ++ (if governed t then [DbRlsPolicy (MkRlsPolicyObj (spell (Content RankTable (contentOf RankTable (bytesFromUtf8 ("rank-policy\n" ++ printQual sh.nodes))))) t ForSelect InternalsRole InternalsCommand owner (SelectUsing (ELit (LitBool True))))] else [])
            ++ [DbFunction ins, DbFunction del, DbFunction app]
            ++ map DbFunction reads ++ map (\r => DbGrant ReadRole (GrantUsage internals r)) readers)

-- ---------------------------------------------------------------------------------------------------------------
-- An installation

-- What lowering the programs builds before the installation's objects: the programs, the catalogue and its robust lock
-- plan, the grizzle roles with their objects, and the write functions.
record Parts where
  constructor MkParts
  catalogue : Catalogue
  robust : RobustPlan catalogue
  programs : List (ProgramSpec (installationEvidence robust))
  roles : DdlRoles
  roleObjects : List (DbObject (installationEvidence robust))
  logins : List (RoleRef LoginRole)
  functions : List (DbObject (installationEvidence robust))
  root : RootName
  ||| Each stored relation's maintenance function.
  maintained : List MaintainedFn
  ||| Each write's commit-time law judges.
  judged : List JudgedFn
  ||| Each write's internals-owned maintenance call helpers (`m__*`).
  maintainHelpers : List MaintainHelper
  ||| Each positioned page's rank index, by its pages' read roles.
  ranks : List RankUse
  ||| ROW-ABI: each relation input's row type and each bundled write's parameter composite, created before every function and judge that takes it.
  rowTypes : List (DbObject (installationEvidence robust))
  ||| Writer roles of bundled (>100 parameter) writes: each needs USAGE on the internals schema to declare unpacked row-array locals.
  bundledWriters : List (RoleRef WriterRole)
  ||| Base tables read directly by load apply functions' law probes, beside each load's writer roles.
  loadReads : List (QualName, List (RoleRef WriterRole))
  ||| Imported law barrier views read by load apply functions' FK probes, beside each load's writer roles.
  loadImportReads : List ((QualName, QualIdent), List (RoleRef WriterRole))
  ||| Imported relations read by each principal's write programs: their writer roles need USAGE on ImportsSchema and
  ||| SELECT on their principal's ConsumerBarrierView.
  writerImports : List (RoleRef WriterRole, UserName, QualName)

||| A role's admission of the programs it serves (those whose roles name it), in the programs' order: every open one by
||| name, and, where any is gated, one read-only statement selecting each gated program's admission term (Admission's
||| GatedOn, the term its call gate prints) as one column, in order, so a role lists every verdict in one round trip
||| (R.admittedAll) by the terms its calls are refused by.
roleAdmissionOf : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> List (ProgramSpec (installationEvidence rp)) -> IdentName -> Outcome RoleAdmission
roleAdmissionOf programs role =
  let served = filter (\p => elem (identUser role) (roleNames p)) programs
      opens = concatMap openName served
      gated = concatMap gatedTerm served in
  case gated of
    Prelude.Nil => Done (AllOpen opens)
    (g :: gs) =>
      let items = map (\(_, c) => SelectExpr c DerivedLabel) (g ::: gs)
          q = selectOnly items
          cols = columns 0 (forget items) in
      mapOutcome (\adv => Batched opens (statementJson (mkStmt q adv [] cols)) (map fst (g ::: gs))) (noRelation {ev = installationEvidence rp} (BodySelect q))
  where
    openName : ProgramSpec (installationEvidence rp) -> List DeclPath
    openName p = case p.admission of
      Open => [p.programPath]
      GatedOn _ => Prelude.Nil
    gatedTerm : ProgramSpec (installationEvidence rp) -> List (DeclPath, SqlExpr 0 NotNull)
    gatedTerm p = case p.admission of
      Open => Prelude.Nil
      GatedOn c => [(p.programPath, c)]
    -- One bool column per gated program, `admitted<i>`, in order.
    columns : Nat -> List x -> List Column
    columns _ Prelude.Nil = Prelude.Nil
    columns i (_ :: xs) = MkColumn ("admitted" ++ show i) (TyBuiltin TBool) :: columns (S i) xs

-- Every planned read and write of an installation lowered, every refusal gathered.
lowerParts : (ls : LogicalSet) -> PolicyViews (SetRoster ls) -> Codebook -> Spelling (SetRoster ls) -> SchemaObjects -> AdviceMode -> {0 ap : AccessProofs (SetRoster ls)} -> (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap)
          -> List (LoadSeeks (schemaOf ls) (catalogueIndexes pc)) -> Outcome Parts
lowerParts ls views cb sp objs advice pc loads =
  let root = schemaRoot (envOf (schemaOf ls))
      ns = sp.catalogue.sqlNames
      env = wireEnvOfWith ns cb (schemaOf ls)
      readWires = readWiresMapOf (schemaOf ls) (admittedOf ls)
      writesByAt = foldl (\m, u => insertWithMap (\_, old => old) (declAt (envOf (schemaOf ls)) (writeDecl u)) u m)
                         emptyMap (admittedWrites (admittedOf ls)) in
      -- The catalogue and its lock plan, the planned catalogue's, built once by the planner.
      andThen (rolesOf' root) (\rs =>
      let uses = rankUsesOf rs (plannedReads pc) in
      andThen (rankRenamesOf root advice objs.tables uses) (\rankRenames =>
      let readsRewritten = map (\rd => case readPage rd of
                                         PositionedPage _ _ => rewriteReadInstalledFns (rewriteRankRef rankRenames) rd
                                         _ => rd) (plannedReads pc)
          readsByAt = mapValues reverse (foldl (\m, pr => insertWithMap (\new, old => new ++ old) (readIR pr).readAt [pr] m) emptyMap readsRewritten) in
      -- Lower stored-relation maintenances in calleesFirst order first, finalizing each maintenance's caller- and
      -- advice-addressed name, then rewrite every write's MaintainCall to those finalized names before lowering writes.
      andThen (lowerMaintenances (schemaOf ls) root sp.catalogue rs advice (plannedWrites pc) rankRenames (plannedMaintenance pc)) (\(maintained, maintRenames) =>
      let writesRewritten = map (rewriteWriteMaintainCalls (rewriteMaintRef root maintRenames)) (plannedWrites pc) in
      andThen (inputRowTypesAndCache env.speller ns) (\(rowTypeObjs, rowCache) =>
      let rowId = rowTypeIdentIn rowCache env.speller ns in
      andThen (both (andThen (gatherAll (lowerRead {rp = plannedRobust pc} (schemaOf ls) readWires env ns rowId root sp.catalogue) (filter (not . isSnapshotBody) readsRewritten)) readSpecs)
              (both (gatherAll (lowerSnapshot {rp = plannedRobust pc} (schemaOf ls) readWires env ns rowId root sp.catalogue readsByAt) (admittedSnapshots (admittedOf ls)))
                    (gatherAll (lowerWrite (schemaOf ls) views writesByAt env ns rowId root sp.catalogue objs (catalogueIndexNames pc) loads rs advice (plannedRobust pc)) writesRewritten))) (\(reads, (snapshots, writes)) =>
      andThen (writeSpecs (map (\(s, _, _, _, _, _) => s) writes)) (\mergedWrites =>
      andThen (loginObjects (schemaOf ls) root rs) (\(logins, loginObjs) =>
        let bundleObjs : List (DbObject (installationEvidence (plannedRobust pc)))
            bundleObjs = map DbComposite (concatMap (\(_, _, _, _, bs, _) => bs) writes)
            allComposites = dedupComposites (rowTypeObjs ++ bundleObjs)
            loadReadList = concatMap (loadReadsOf rs (plannedWrites pc)) loads
            loadImportReadList = concatMap (loadImportReadsOf rs (plannedWrites pc)) loads in
        Done (MkParts (plannedCatalogueOf pc) (plannedRobust pc) (reads ++ snapshots ++ mergedWrites) rs
                (map DbRole (concatMap (\g => [readRoleObj g, writerRoleObj g]) (grizzleRoles rs)) ++ loginObjs) logins
                (the (List (DbObject (installationEvidence (plannedRobust pc)))) (internalsUsage root rs) ++ concatMap (\(_, os, _, _, _, _) => os) writes) root maintained
                (concatMap (\(_, _, js, _, _, _) => js) writes) (concatMap (\(_, _, _, mhs, _, _) => mhs) writes) uses allComposites
                (concatMap (\(_, _, _, _, _, bw) => bw) writes) loadReadList loadImportReadList (writerImportsOf rs)))))))))
  where
    loadReadsOf : {0 v : PolicyViews (SetRoster ls)} -> {0 ip : IndexPlan (schemaOf ls)} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat}
               -> DdlRoles -> List (PlannedWrite {r = SetRoster ls} v ip cat rp) -> LoadSeeks (schemaOf ls) ip -> List (QualName, List (RoleRef WriterRole))
    loadReadsOf rs pws (MkLoadSeeks lp _) =
      let ws = concatMap (\w => if (writeRef w).path == lp.path
                                  then concatMap (\wp => case rolesOf rs (writePrincipal wp) of { Found (_, wr) => [wr]; Missing => [] }) (neToList (writeProofs w))
                                  else []) pws in
      map (\q => (q, ws)) (coresTables lp.cores)
    loadImportReadsOf : {0 v : PolicyViews (SetRoster ls)} -> {0 ip : IndexPlan (schemaOf ls)} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat}
                     -> DdlRoles -> List (PlannedWrite {r = SetRoster ls} v ip cat rp) -> LoadSeeks (schemaOf ls) ip -> List ((QualName, QualIdent), List (RoleRef WriterRole))
    loadImportReadsOf rs pws (MkLoadSeeks lp _) =
      let ws = concatMap (\w => if (writeRef w).path == lp.path
                                  then concatMap (\wp => case rolesOf rs (writePrincipal wp) of { Found (_, wr) => [wr]; Missing => [] }) (neToList (writeProofs w))
                                  else []) pws in
      map (\qv => (qv, ws)) (coresImportTables lp.cores)

    -- A write reading an imported relation is planned once per principal (Plan.Catalogue.planWrite); merge its
    -- per-principal WriteCase / LoadCase specs back into one ProgramSpec dispatching by principal role name.
    writeSpecs : List (ProgramSpec ev) -> Outcome (List (ProgramSpec ev))
    writeSpecs ps = traverseO (\(p, qs) => mergeGroup p qs) (groups ps)
      where
        groups : List (ProgramSpec ev) -> List (ProgramSpec ev, List (ProgramSpec ev))
        groups [] = []
        groups (p :: rest) = case groups rest of
          (q, qs) :: gs => if q.programPath == p.programPath then (p, q :: qs) :: gs else (p, []) :: (q, qs) :: gs
          [] => [(p, [])]

        addCalls : (first : ProgramSpec ev) -> ProgramSpec ev -> Outcome (List (UserName, PreparedSpec ev (length (input first)) WholeInput))
        addCalls first (MkProgramSpec path _ _ ms _ _ _ (WriteCase _ _ _ _ _ calls) _ _) =
          case decEq (length ms) (length (input first)) of
            Yes eq => Done (map (\(u, sp') => (u, rewrite sym eq in sp')) (mapToList calls))
            No _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl path))
        addCalls first (MkProgramSpec path _ _ ms _ _ _ (LoadCase _ _ _ _ calls) _ _) =
          case decEq (length ms) (length (input first)) of
            Yes eq => Done (map (\(u, sp') => (u, rewrite sym eq in sp')) (mapToList calls))
            No _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl path))
        addCalls _ p = ice (TwoWhereOne TwiceArtifact (SubjectDecl p.programPath))

        mergeGroup : ProgramSpec ev -> List (ProgramSpec ev) -> Outcome (ProgramSpec ev)
        mergeGroup p [] = Done p
        mergeGroup p qs = andThen (traverseO (addCalls p) (p :: qs)) (\allCalls =>
          let merged = mapFromList (concat allCalls) in
          case p of
            MkProgramSpec path dig exp ms out src maxB (WriteCase rs bs fp arms cs _) gate adm =>
              Done (MkProgramSpec path dig exp ms out src maxB (WriteCase rs bs fp arms cs merged) gate adm)
            MkProgramSpec path dig exp ms out src maxB (LoadCase cs rs fp arms _) gate adm =>
              Done (MkProgramSpec path dig exp ms out src maxB (LoadCase cs rs fp arms merged) gate adm)
            _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl p.programPath)))

    writerImportsOf : DdlRoles -> List (RoleRef WriterRole, UserName, QualName)
    writerImportsOf rs =
      concatMap (\w => concatMap (\wp =>
        let p = writePrincipal wp in
        case rolesOf rs p of
          Found (_, wr) =>
            concatMap (\t => case t of
              TouchRead q _ => [(wr, p.declName.name, q)]
              _ => []) (writePlan wp).report.readTouches
          Missing => []) (neToList (writeProofs w))) (plannedWrites pc)
    -- A snapshot's body is a read of the snapshot's path: lowered with its snapshot's other bodies (lowerSnapshot),
    -- never as a program of its own.
    isSnapshotBody : PlannedRead {r = SetRoster ls} v q -> Bool
    isSnapshotBody pr = (readRef pr).path.declKind == DeclSnapshot
    -- Every declared principal is a grizzle role, whether or not a program runs as it: Ddl.Access grants each one its
    -- policies (a recipient of a publication holding only its import's view among them), so none is looked up and missed.
    principals : List DeclPath
    principals = map (declPath (envOf (schemaOf ls))) (declarations (envOf (schemaOf ls)) KPrincipal)
    rolesOf' : RootName -> Outcome DdlRoles
    rolesOf' root = grizzleRolesOf root principals
    mutual
      childStmtParams : PlannedChild {r = SetRoster ls} (catalogueIndexes pc) -> List (StmtParam (SetRoster ls))
      childStmtParams (MkPlannedChild _ _ _ _ ps _ _ _ _ kids) = ps ++ childrenStmtParams kids

      childrenStmtParams : List (PlannedChild {r = SetRoster ls} (catalogueIndexes pc)) -> List (StmtParam (SetRoster ls))
      childrenStmtParams [] = []
      childrenStmtParams (c :: cs) = childStmtParams c ++ childrenStmtParams cs

    -- Every statement parameter of a planned read: its own, its keyset after-anchor statement's, and all nested children's.
    allReadParams : PlannedRead {r = SetRoster ls} (proofViews ap) (catalogueIndexes pc) -> List (StmtParam (SetRoster ls))
    allReadParams rd =
      readParams rd
        ++ (case readPage rd of
              KeysetPage after _ => afterParams after
              NoPage => []
              PositionedPage _ _ => [])
        ++ childrenStmtParams (readChildren rd)

    -- Every statement parameter of a planned write: its own, plus any nested children of its read-backs and outcome arms.
    allWriteParams : PlannedWrite {r = SetRoster ls} (proofViews ap) (catalogueIndexes pc) (plannedCatalogueOf pc) (plannedRobust pc)
                  -> List (StmtParam (SetRoster ls))
    allWriteParams w =
      writeParams w
        ++ concatMap (\rb => childrenStmtParams rb.children) (writeReadBacks w)
        ++ concatMap (\rb => childrenStmtParams rb.children) (writePreState w)
        ++ concatMap (\rb => childrenStmtParams rb.children) (writeArms w)

    dedupComposites : List (DbObject ev) -> List (DbObject ev)
    dedupComposites = go emptyMap []
      where
        go : TotalMap QualIdent () -> List (DbObject ev) -> List (DbObject ev) -> List (DbObject ev)
        go _ acc [] = reverse acc
        go seen acc (o@(DbComposite x) :: rest) =
          if memberMap x.name seen then go seen acc rest else go (insertMap x.name () seen) (o :: acc) rest
        go seen acc (o :: rest) = go seen (o :: acc) rest

    -- ROW-ABI: each relation input's row type (rowTypeOf), one per distinct heading among the reads' (including keyset
    -- after-anchor and nested child statements) and writes' sent parameters, created before any function or statement
    -- that takes it, returning the precomputed key -> QualIdent cache so `stmtParamType` hashes each heading once.
    inputRowTypesAndCache : RosterSpell (SetRoster ls) -> SqlNames -> Outcome (List (DbObject ev), TotalMap (List (AttrName, ScalarTy (SetRoster ls))) QualIdent)
    inputRowTypesAndCache n ns =
      let heads = concatMap rowsHeads (concatMap allReadParams (plannedReads pc) ++ concatMap allWriteParams (plannedWrites pc)) in
      go emptyMap emptyMap [] heads
      where
        rowsHeads : StmtParam (SetRoster ls) -> List (Heading (SetRoster ls))
        rowsHeads (RowsArg _ h) = [h]
        rowsHeads _ = []
        go : TotalMap (List (AttrName, ScalarTy (SetRoster ls))) QualIdent -> TotalMap QualIdent () -> List (DbObject ev) -> List (Heading (SetRoster ls))
          -> Outcome (List (DbObject ev), TotalMap (List (AttrName, ScalarTy (SetRoster ls))) QualIdent)
        go cache _ acc [] = Done (reverse acc, cache)
        go cache seenNames acc (h :: hs) =
          let hk = headingKey h in
          case lookupMap hk cache of
            Found _ => go cache seenNames acc hs
            Missing => case rowFields n ns h of
              [] => ice (WasEmpty (EmptyOf MColumn) WholeInstallation)
              (f :: fs) =>
                let ident = spellIn (InternalsSchema ns.root) (Content CompositeType (contentOf CompositeType (rowFieldsBytes (f :: fs))))
                    cache' = insertMap hk ident cache in
                if memberMap ident seenNames
                  then go cache' seenNames acc hs
                  else go cache' (insertMap ident () seenNames) (DbComposite (MkCompositeObj ident (MkNonEmpty f fs)) :: acc) hs
    -- A write's callers reach its function in the internals schema, and a read taking a relation input (at the root,
    -- in a keyset after-anchor statement, or in a nested child) names its row type there (ROW-ABI): USAGE there to each
    -- read role that calls one or runs one.
    internalsUsage : RootName -> DdlRoles -> List (DbObject ev)
    internalsUsage root rs =
      concatMap (\p => case rolesOf rs p of
                         Found (r, _) => [DbGrant ReadRole (GrantUsage (spell (InternalsSchema root)) r)]
                         Missing => [])
        (nub (concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc)
              ++ concatMap (\rd => if any takesRows (allReadParams rd) then map readPrincipal (neToList (readProofs rd)) else [])
                           (plannedReads pc)))
      where
        takesRows : StmtParam (SetRoster ls) -> Bool
        takesRows (RowsArg _ _) = True
        takesRows _ = False

-- The writer roles granted INSERT or UPDATE on a table, each once: the roles that compute its generated columns.
writersOf : QualIdent -> List (DbObject ev) -> List (RoleRef WriterRole)
writersOf t os = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writer os)
  where
    writer : DbObject ev -> List (RoleRef WriterRole)
    writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == t then [w] else []
    writer (DbGrant WriterRole (GrantUpdate _ q _ w)) = if q == t then [w] else []
    writer _ = []

dedupRoleRefs : List (RoleRef k) -> List (RoleRef k)
dedupRoleRefs = nubBy (\a, b => roleIdent a == roleIdent b)

mutual
  helperChildStmts : ChildSpec ev k -> List (Stmt ev)
  helperChildStmts (MkChildSpec _ _ sp _ grand) = sp.statement :: helperChildrenStmts grand

  helperChildrenStmts : List (ChildSpec ev k) -> List (Stmt ev)
  helperChildrenStmts [] = []
  helperChildrenStmts (c :: cs) = helperChildStmts c ++ helperChildrenStmts cs

helperPageStmts : PageSpec ev k -> List (Stmt ev)
helperPageStmts (KeysetSpec f a _) = [f.statement, a.statement]
helperPageStmts (BidirectionalSpec f a l b _) = [f.statement, a.statement, l.statement, b.statement]
helperPageStmts (PositionedSpec at) = [at.statement]

helperRefusalStmts : List (RefusalSpec ev k) -> List (Stmt ev)
helperRefusalStmts = concatMap (\r => case r.violating of
  ViolatingColumn _ => []
  ViolatingPeriod _ => []
  ViolatingFromDetail => []
  ViolatingFromRead sp => [sp.statement])

helperGateStmts : CallGate ev -> List (Stmt ev)
helperGateStmts Ungated = []
helperGateStmts (GatedBy s) = [s]

helperProgStmts : ProgramSpec ev -> List (Stmt ev)
helperProgStmts p =
  helperGateStmts p.gate ++ case p.shape of
    ReadCase _ sp kids _ => sp.statement :: helperChildrenStmts kids
    RoleReadCase _ calls => map (\(_, sp) => sp.statement) (mapToList calls)
    PageCase form kids _ => helperPageStmts form ++ helperChildrenStmts kids
    SnapshotCase bodies _ => concatMap (\b => b.prepared.statement :: helperChildrenStmts b.children) (forget bodies)
    RoleSnapshotCase _ calls =>
      concatMap (\(_, bodies) => concatMap (\b => b.prepared.statement :: helperChildrenStmts b.children) (forget bodies)) (mapToList calls)
    WriteCase rs _ _ _ _ _ => helperRefusalStmts rs
    LoadCase _ rs _ _ _ => helperRefusalStmts rs

stmtCallsKey : ObjKey -> Stmt ev -> Bool
stmtCallsKey k st = case stmtBody st of
  (_ ** body) => elem k (objectRefs (sqlBodyRefs body []))

rolePairsOf : DdlRoles -> List (UserName, (RoleRef ReadRole, RoleRef WriterRole))
rolePairsOf roles = concatMap one (grizzleRoles roles)
  where
    one : GrizzleRole -> List (UserName, (RoleRef ReadRole, RoleRef WriterRole))
    one g = case rolesOf roles g.path of
      Found rw => [(g.path.declName.name, rw)]
      Missing => []

readRolesMapOf : List (UserName, (RoleRef ReadRole, RoleRef WriterRole)) -> TotalMap UserName (List (RoleRef ReadRole))
readRolesMapOf pairs =
  mapValues reverse (foldl (\m, (u, (r, _)) => insertWithMap (\new, old => new ++ old) u [r] m) emptyMap pairs)

||| The installation's helpers, each defined one (Scalar.Helpers' helperDefinition) minted once in its internals schema
||| (Ddl.Function.mintHelper), in Name's order of the helpers, read off what calls it: a computed term's functions
||| (EXECUTE to the writer roles of every relation whose computed term calls it, `authority`'s INSERT and UPDATE grants
||| naming them), and every generated function whose body calls it (Ddl.Graph's calledFunctions: a write function's
||| every statement, its lock statement's key queries among them, EXECUTE to its owner; a psql entry of the `surface`,
||| EXECUTE to the reader owner). Every owner granted EXECUTE on a helper holds USAGE on the internals schema that holds
||| it. Every helper is defined (helperDefinition is total).
helperObjects : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> RootName -> DdlRoles -> List (ProgramSpec ev)
             -> List ImportContract -> (authority : List (DbObject ev)) -> (surface : List (DbObject ev))
             -> (functions : List (DbObject ev)) -> (tables : List (DbObject ev)) -> (domains : List (DbObject ev))
             -> List (DbObject ev)
helperObjects cs render root roles programs contracts authority surface functions tables domains =
  let internals = spell (InternalsSchema root)
      helperKeyOf = \h : Helper => fnKey (spellIn (InternalsSchema root) (Fixed (FixedHelper h)))
      helperKeySet = foldl (\m, h => insertMap (helperKeyOf h) () m) emptyMap allHelpers
      -- Single pass over `authority` to index writers by table (preserving original encounter order)
      writersByTable =
        mapValues (dedupRoleRefs . reverse)
          (foldl (\m, o => case o of
            DbGrant WriterRole (GrantInsert _ q _ w) => insertWithMap (\new, old => Prelude.Types.List.(++) new old) q [w] m
            DbGrant WriterRole (GrantUpdate _ q _ w) => insertWithMap (\new, old => Prelude.Types.List.(++) new old) q [w] m
            _ => m) emptyMap authority)
      rels = map (\r => (computedFns cs r, entriesAt (render.catTable (declName (envOf cs) r)) writersByTable))
                 (declarations (envOf cs) KRelation)
      computedSet = foldl (\m, h => insertMap (helperKeyOf h) () m) emptyMap (concatMap fnHelpers (concatMap fst rels))
      compWritersByKey =
        foldl (\m, (fs, ws) =>
          let hs = foldl (\s, h => insertMap (helperKeyOf h) () s) emptyMap (concatMap fnHelpers fs)
           in foldl (\acc, k => insertWithMap (\new, old => new ++ old) k (reverse ws) acc) m (mapKeys hs)) emptyMap rels
      rolePairs = rolePairsOf roles
      allReadRoles = dedupRoleRefs (map (\(_, (r, _)) => r) rolePairs)
      allWriters = dedupRoleRefs (map (\(_, (_, w)) => w) rolePairs)
      readRolesMap = readRolesMapOf rolePairs
      -- Helper to filter unique helper keys called by a DbObject
      objHelperKeys = \o : DbObject ev =>
        mapKeys (foldl (\m, k => if memberMap k helperKeySet then insertMap k () m else m) emptyMap (calledFunctions o))
      -- Single pass over `functions`
      (ownersRevMap, maintSet) =
        foldl (\(om, ms), o =>
          case o of
            DbWriteFunction w =>
              let ks = objHelperKeys o
                  owner = writeOwnerRef w
               in (foldl (\m, k => insertWithMap (\new, old => Prelude.Types.List.(++) new old) k [owner] m) om ks, ms)
            DbFunction _ =>
              let ks = objHelperKeys o
               in (om, foldl (\m, k => insertMap k () m) ms ks)
            _ => (om, ms)) (emptyMap, emptyMap) functions
      -- Single pass over `tables`
      (tableWritersRevMap, filledSet) =
        foldl (\(tm, fs), o =>
          case o of
            DbTable t =>
              let ks = objHelperKeys o
               in case ks of
                    [] => (tm, fs)
                    _ =>
                      let ws = reverse (entriesAt t.name writersByTable)
                          tm' = foldl (\m, k => insertWithMap (\new, old => Prelude.Types.List.(++) new old) k ws m) tm ks
                          fs' = foldl (\m, k => insertMap k () m) fs ks
                       in (tm', fs')
            _ =>
              let ks = objHelperKeys o
               in (tm, foldl (\m, k => insertMap k () m) fs ks)) (emptyMap, emptyMap) tables
      -- Single pass over `domains`
      domainCalledSet =
        foldl (\m, o => foldl (\acc, k => insertMap k () acc) m (objHelperKeys o)) emptyMap domains
      -- Single pass over `surface`
      (viewReadersRevMap, allPsqlRev, surfacedSet, viewsByKeyRev) =
        foldl (\(vr, pl, sf, vk), o =>
          let vr' = case o of
                      DbGrant PsqlLoginRole (GrantSelect q _ r) => insertWithMap (\new, old => Prelude.Types.List.(++) new old) q [r] vr
                      _ => vr
              pl' = case o of
                      DbRole r@(MkRoleObj _ PsqlLoginRole _) => roleRef r :: pl
                      _ => pl
              ks = objHelperKeys o
              sf' = foldl (\m, k => insertMap k () m) sf ks
              vk' = case (o, ks) of
                      (DbView v, _ :: _) => foldl (\m, k => insertWithMap (\new, old => Prelude.Types.List.(++) new old) k [v.name] m) vk ks
                      _ => vk
           in (vr', pl', sf', vk')) (emptyMap, the (List (RoleRef PsqlLoginRole)) [], emptyMap, emptyMap) surface
      viewReadersMap = mapValues (dedupRoleRefs . reverse) viewReadersRevMap
      allPsqlLogins = dedupRoleRefs (reverse allPsqlRev)
      -- Single pass over `programs`
      readStmtCallersRevMap =
        foldl (\m, p =>
          let pKeys = mapKeys (foldl (\acc, st => case stmtBody st of
                        (_ ** body) => foldl (\a, k => if memberMap k helperKeySet then insertMap k () a else a) acc (objectRefs (sqlBodyRefs body [])))
                        emptyMap (helperProgStmts p))
           in case pKeys of
                [] => m
                _ =>
                  let rs = reverse (concatMap (\u => entriesAt u readRolesMap) (roleNames p))
                   in foldl (\acc, k => insertWithMap (\new, old => Prelude.Types.List.(++) new old) k rs acc) m pKeys) emptyMap programs
      hasReaderOwner = not (isNil surface)
      hasConsumerImports = any (\k => contractConsumer k == root) contracts
      isInstalled = \h : Helper =>
        let k = helperKeyOf h in
        memberMap k computedSet
          || memberMap k surfacedSet
          || not (isNil (entriesAt k ownersRevMap))
          || not (isNil (entriesAt k tableWritersRevMap))
          || not (isNil (entriesAt k readStmtCallersRevMap))
          || memberMap k maintSet
          || memberMap k filledSet
          || memberMap k domainCalledSet
      installed = filter isInstalled allHelpers
      ownersOf = \h : Helper => reverse (entriesAt (helperKeyOf h) ownersRevMap)
      tableWritersOf = \h : Helper => reverse (entriesAt (helperKeyOf h) tableWritersRevMap)
      domainCalledOf = \h : Helper => memberMap (helperKeyOf h) domainCalledSet
      readStmtCallersOf = \h : Helper => dedupRoleRefs (reverse (entriesAt (helperKeyOf h) readStmtCallersRevMap))
      callersOf = \h : Helper =>
        dedupRoleRefs
          (reverse (entriesAt (helperKeyOf h) compWritersByKey)
           ++ ownersOf h ++ tableWritersOf h ++ (if domainCalledOf h then allWriters else []))
      readCallersOf = \h : Helper => dedupRoleRefs (readStmtCallersOf h ++ (if domainCalledOf h then allReadRoles else []))
      readersOf = \h : Helper => if memberMap (helperKeyOf h) surfacedSet || (domainCalledOf h && hasReaderOwner) then [readerOwnerRef root] else []
      psqlCallersOf = \h : Helper =>
        let k = helperKeyOf h
            vs = reverse (entriesAt k viewsByKeyRev)
         in dedupRoleRefs (concatMap (\v => entriesAt v viewReadersMap) vs ++ (if domainCalledOf h then allPsqlLogins else []))
      maintainersOf = \h : Helper =>
        if memberMap (helperKeyOf h) maintSet || domainCalledOf h
          then [roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())]
          else []
      importersOf = \h : Helper => if domainCalledOf h && hasConsumerImports then [importRole root] else []
      helpers = map (\h => DbFunction (mintHelper (spellIn (InternalsSchema root) (Fixed (FixedHelper h))) (helperDefinition h)
                                                  (callersOf h) (readCallersOf h) (readersOf h) (psqlCallersOf h) (maintainersOf h) (importersOf h))) installed
      writerUsage =
        map (\w => DbGrant WriterRole (GrantUsage internals w))
          (dedupRoleRefs (concatMap ownersOf installed ++ concatMap tableWritersOf installed
                          ++ concatMap (\h => if domainCalledOf h then allWriters else []) installed))
      readRoleUsage =
        map (\r => DbGrant ReadRole (GrantUsage internals r))
          (dedupRoleRefs (concatMap (\h => if domainCalledOf h then allReadRoles else []) installed))
      psqlUsage =
        map (\r => DbGrant PsqlLoginRole (GrantUsage internals r))
          (dedupRoleRefs (concatMap psqlCallersOf installed))
      importUsage =
        if any (\h => not (isNil (importersOf h))) installed
          then [DbGrant ImportRole (GrantUsage internals (importRole root))]
          else []
      readerOwnerUsage =
        if any (\h => not (isNil (readersOf h))) installed
          then [DbGrant ReaderOwnerRole (GrantUsage internals (readerOwnerRef root))]
          else []
   in helpers ++ writerUsage ++ readRoleUsage ++ psqlUsage ++ importUsage ++ readerOwnerUsage

||| An installation's objects by layer, the layers in creation order: its roles and logins, its internals
||| (Migrate.AdminFunctions' internalsObjects: the internals schema, role, tables, functions and each login's USAGE), the
||| helpers its computed terms call, its layers' objects (Ddl.Objects, over the planner's index plan and the storage
||| decided once: the schemas, the refinement and enumerated types' domains, the tables, the foreign keys, the indexes),
||| their authority (Ddl.Access: row security, grants and policies, from the policy views the access proofs hold) and the
||| write functions.
public export
record InstallationObjects (0 ev : Evidence) where
  constructor MkInstallationObjects
  roles : List (DbObject ev)
  internals : List (DbObject ev)
  helpers : List (DbObject ev)
  schema : SchemaObjects
  ||| Every clock's head table, its privileges and its stamp function (Ddl.Objects.clockObjects), then every write-once
  ||| lock group's founding table and its privileges (Ddl.Objects.foundingObjects).
  clocks : List (DbObject ev)
  ||| Every watched relation's change table and its privileges (Ddl.Objects.changeObjects), then the watch hub (its
  ||| floor, watch_poll and watch_gc, and its login: Ddl.Objects.hubObjects), before the write functions that append.
  changes : List (DbObject ev)
  ||| Every claim a principal holds: its NOT NULL domain and its reader and writer accessors (Ddl.Claims.claimAccessors),
  ||| after the types they cast to and before the policies and write functions that call them.
  claims : List (DbObject ev)
  authority : List (DbObject ev)
  ||| Each stored relation's maintenance function and the internals role's privileges and policies it runs with
  ||| (maintenanceObjects), after the authority whose row security its policies join.
  maintenance : List (DbObject ev)
  ||| The installation's read-only psql surface (Ddl.Reader: the reader schema and owner, each declared psql login with
  ||| its CONNECTION LIMIT, the owner's column grants and policies, each policy-granted and each released entry), then each
  ||| MCP endpoint's SQL tool's cursor function (Ddl.SqlTool); none for an installation that declares no psql login.
  reader : List (DbObject ev)
  functions : List (DbObject ev)

||| An installation's objects, in creation order.
export
inCreationOrder : InstallationObjects ev -> List (DbObject ev)
inCreationOrder o =
  o.roles ++ o.internals ++ o.helpers ++ map DbSchema o.schema.schemas ++ map DbDomain o.schema.domains
    ++ map sumDbObject o.schema.sums ++ map DbTable o.schema.tables ++ map DbForeignKey o.schema.foreignKeys ++ map DbIndex o.schema.indexes
    ++ o.clocks ++ o.changes ++ o.claims ++ o.authority ++ o.maintenance ++ o.reader ++ o.functions

-- Whether any read of the installation states a gate (its call runs the gate function).
readGatesOf : LogicalSet -> ReadGates
readGatesOf ls = if any gated (logicalPrograms ls) then SomeReadGated else NoReadGated
  where
    gated : LogicalProgram (SetRoster ls) -> Bool
    gated (ReadLogical r) = not (null r.readGates)
    gated (WriteLogical _) = False

-- Every user or internals schema referenced by a type or function inside any lowered SQL statement or SECURITY DEFINER
-- function must grant USAGE to the role that executes it: inlined constant relations (`unnest(ARRAY[...::"s"."T"])`),
-- literal domain/enum casts, and SECURITY INVOKER claim accessors can name types in an ancestor layer schema that holds
-- no table the role queries directly. Deriving missing USAGE grants directly from the lowered SQL/DDL AST guarantees no
-- executing role hits PostgreSQL 42501 ("permission denied for schema ...") on a type or function it names.
referencedSchemaUsage : RootName -> List SqlIdent -> DdlRoles -> List (ProgramSpec ev) -> List (RoleRef WriterRole)
                     -> List (DbObject ev) -> List (DbObject ev) -> List (DbObject ev)
referencedSchemaUsage root userSchemas roles programs bundledWriters claims existing =
  dedup (existingUsage existing) (internalsGrants ++ writerGrants ++ readerOwnerGrants ++ readRoleGrants)
  where
    internals : SqlIdent
    internals = spell (InternalsSchema root)
    knownSchemas : List SqlIdent
    knownSchemas = internals :: userSchemas
    internalsRole : RoleRef InternalsRole
    internalsRole = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    readerOwner : RoleRef ReaderOwnerRole
    readerOwner = readerOwnerRef root

    lookupSchema : CatalogName -> List SqlIdent
    lookupSchema c = case findFirst (\s => catalogName s == c) knownSchemas of
      Found s => [s]
      Missing => []

    schemasOfKeys : List ObjKey -> List SqlIdent
    schemasOfKeys = concatMap (\k => case k of
      TypeRelKey qc => lookupSchema qc.schema
      FunctionKey qc => lookupSchema qc.schema
      _ => [])

    stmtSchemas : Stmt ev -> List SqlIdent
    stmtSchemas st =
      let refs = foldr typeRefs (sqlBodyRefs (snd (stmtBody st)) []) (stmtParams st) in
      schemasOfKeys (objectRefs refs)

    mutual
      childStmts : ChildSpec ev k -> List (Stmt ev)
      childStmts (MkChildSpec _ _ sp _ grand) = sp.statement :: childrenStmts grand

      childrenStmts : List (ChildSpec ev k) -> List (Stmt ev)
      childrenStmts [] = []
      childrenStmts (c :: cs) = childStmts c ++ childrenStmts cs

    pageStmts : PageSpec ev k -> List (Stmt ev)
    pageStmts (KeysetSpec f a _) = [f.statement, a.statement]
    pageStmts (BidirectionalSpec f a l b _) = [f.statement, a.statement, l.statement, b.statement]
    pageStmts (PositionedSpec at) = [at.statement]

    refusalStmts : List (RefusalSpec ev k) -> List (Stmt ev)
    refusalStmts = concatMap (\r => case r.violating of
      ViolatingColumn _ => []
      ViolatingPeriod _ => []
      ViolatingFromDetail => []
      ViolatingFromRead sp => [sp.statement])

    gateStmts : CallGate ev -> List (Stmt ev)
    gateStmts Ungated = []
    gateStmts (GatedBy s) = [s]

    admissionSchemas : Admission -> List SqlIdent
    admissionSchemas Open = []
    admissionSchemas (GatedOn e) = schemasOfKeys (objectRefs (exprRefs e []))

    programSchemas : ProgramSpec ev -> List SqlIdent
    programSchemas p =
      let stmts = gateStmts p.gate ++ case p.shape of
            ReadCase _ sp kids _ => sp.statement :: childrenStmts kids
            RoleReadCase _ calls => map (\(_, sp) => sp.statement) (mapToList calls)
            PageCase form kids _ => pageStmts form ++ childrenStmts kids
            SnapshotCase bodies _ => concatMap (\b => b.prepared.statement :: childrenStmts b.children) (forget bodies)
            RoleSnapshotCase _ calls =>
              concatMap (\(_, bodies) => concatMap (\b => b.prepared.statement :: childrenStmts b.children) (forget bodies)) (mapToList calls)
            WriteCase rs _ _ _ _ calls => map (\(_, sp) => sp.statement) (mapToList calls) ++ refusalStmts rs
            LoadCase _ rs _ _ calls => map (\(_, sp) => sp.statement) (mapToList calls) ++ refusalStmts rs in
      concatMap stmtSchemas stmts ++ admissionSchemas p.admission

    readRoleGrants : List (DbObject ev)
    readRoleGrants =
      let readRolesMap = mapValues reverse (foldl add emptyMap (grizzleRoles roles)) in
      concatMap (\p =>
        let schs = programSchemas p
            rs = concatMap (\u => entriesAt u readRolesMap) (roleNames p) in
        concatMap (\r => map (\s => DbGrant ReadRole (GrantUsage s r)) schs) rs) programs
      where
        add : TotalMap UserName (List (RoleRef ReadRole)) -> GrizzleRole -> TotalMap UserName (List (RoleRef ReadRole))
        add m g = case rolesOf roles g.path of
          Found (r, _) => insertWithMap (\new, old => new ++ old) g.path.declName.name [r] m
          Missing => m

    internalsFnSchemas : DbObject ev -> List SqlIdent
    internalsFnSchemas o@(DbFunction f) = case fnSecurity f of
      DefinerOwnedBy owner _ => if owner == roleIdent internalsRole then schemasOfKeys (objDeps o) else []
      Invoker => []
    internalsFnSchemas _ = []

    -- SECURITY INVOKER claim accessors callable by the internals role run under the internals role's privileges
    -- inside commit-time judges; if an arm-scoped accessor casts directly to a user-schema base type, the internals
    -- role needs USAGE on that schema too.
    internalsClaimSchemas : DbObject ev -> List SqlIdent
    internalsClaimSchemas o@(DbFunction f) =
      if elem (roleIdent internalsRole) (fnCallers f) then schemasOfKeys (objDeps o) else []
    internalsClaimSchemas _ = []

    internalsGrants : List (DbObject ev)
    internalsGrants =
      map (\s => DbGrant InternalsRole (GrantUsage s internalsRole))
        (concatMap internalsFnSchemas existing ++ concatMap internalsClaimSchemas claims)

    writerObjGrants : DbObject ev -> List (DbObject ev)
    writerObjGrants o@(DbWriteFunction wf) =
      let w = writeOwnerRef wf in
      map (\s => DbGrant WriterRole (GrantUsage s w)) (schemasOfKeys (objDeps o))
    writerObjGrants _ = []

    writerGrants : List (DbObject ev)
    writerGrants =
      concatMap writerObjGrants existing
        ++ map (\w => DbGrant WriterRole (GrantUsage internals w)) bundledWriters

    readerOwnerSchemas : DbObject ev -> List SqlIdent
    readerOwnerSchemas o@(DbFunction f) = case fnSecurity f of
      DefinerOwnedBy owner _ => if owner == roleIdent readerOwner then schemasOfKeys (objDeps o) else []
      Invoker => []
    readerOwnerSchemas o@(DbView (MkViewObj _ ReaderBarrierView _ (ReaderOwns r _) _ _)) =
      if roleIdent r == roleIdent readerOwner then schemasOfKeys (objDeps o) else []
    readerOwnerSchemas _ = []

    readerOwnerGrants : List (DbObject ev)
    readerOwnerGrants =
      map (\s => DbGrant ReaderOwnerRole (GrantUsage s readerOwner)) (concatMap readerOwnerSchemas existing)

    existingUsage : List (DbObject ev) -> TotalMap (SqlIdent, SqlIdent) ()
    existingUsage = foldl (\m, o => case o of { DbGrant _ (GrantUsage sch r) => insertMap (sch, roleIdent r) () m; _ => m }) emptyMap

    dedup : TotalMap (SqlIdent, SqlIdent) () -> List (DbObject ev) -> List (DbObject ev)
    dedup initSeen = go initSeen []
      where
        go : TotalMap (SqlIdent, SqlIdent) () -> List (DbObject ev) -> List (DbObject ev) -> List (DbObject ev)
        go _ acc [] = reverse acc
        go seen acc (o@(DbGrant _ (GrantUsage sch r)) :: rest) =
          let key = (sch, roleIdent r) in
          if memberMap key seen then go seen acc rest else go (insertMap key () seen) (o :: acc) rest
        go seen acc (o :: rest) = go seen (o :: acc) rest

-- Every prepared statement and load COPY of `programs`, paired with each executing `ReadRole` (for Ddl.Held.heldBy).
roleStatementsOf : DdlRoles -> List (ProgramSpec ev) -> (List (RoleStmt ev), List RoleCopy)
roleStatementsOf roles programs =
  let readRolesMap = mapValues reverse (foldl add emptyMap (grizzleRoles roles))
      perProg = map (one readRolesMap) programs in
  (concatMap Builtin.fst perProg, concatMap Builtin.snd perProg)
  where
    add : TotalMap UserName (List SqlIdent) -> GrizzleRole -> TotalMap UserName (List SqlIdent)
    add m g = case rolesOf roles g.path of
      Found (r, _) => insertWithMap (\new, old => new ++ old) g.path.declName.name [roleIdent r] m
      Missing => m

    mutual
      childStmts : ChildSpec ev k -> List (Stmt ev)
      childStmts (MkChildSpec _ _ sp _ grand) = sp.statement :: childrenStmts grand

      childrenStmts : List (ChildSpec ev k) -> List (Stmt ev)
      childrenStmts [] = []
      childrenStmts (c :: cs) = childStmts c ++ childrenStmts cs

    pageStmts : PageSpec ev k -> List (Stmt ev)
    pageStmts (KeysetSpec f a _) = [f.statement, a.statement]
    pageStmts (BidirectionalSpec f a l b _) = [f.statement, a.statement, l.statement, b.statement]
    pageStmts (PositionedSpec at) = [at.statement]

    refusalStmts : List (RefusalSpec ev k) -> List (Stmt ev)
    refusalStmts = concatMap (\r => case r.violating of
      ViolatingColumn _ => []
      ViolatingPeriod _ => []
      ViolatingFromDetail => []
      ViolatingFromRead sp => [sp.statement])

    gateStmts : CallGate ev -> List (Stmt ev)
    gateStmts Ungated = []
    gateStmts (GatedBy s) = [s]

    one : TotalMap UserName (List SqlIdent) -> ProgramSpec ev -> (List (RoleStmt ev), List RoleCopy)
    one rmap p =
      let path = p.programPath
          gs = gateStmts p.gate
          forUsers : List UserName -> List (Stmt ev) -> List (RoleStmt ev)
          forUsers us ss = concatMap (\u => concatMap (\r => map (MkRoleStmt r path) ss) (entriesAt u rmap)) us
          forMap : List (UserName, List (Stmt ev)) -> List (RoleStmt ev)
          forMap pairs = concatMap (\(u, ss) => forUsers [u] (gs ++ ss)) pairs in
      case p.shape of
        ReadCase _ sp kids users =>
          (forUsers (map Builtin.fst (mapToList users)) (gs ++ sp.statement :: childrenStmts kids), [])
        RoleReadCase _ calls =>
          (forMap (map (\(u, sp) => (u, [sp.statement])) (mapToList calls)), [])
        PageCase form kids users =>
          (forUsers (map Builtin.fst (mapToList users)) (gs ++ pageStmts form ++ childrenStmts kids), [])
        SnapshotCase bodies users =>
          (forUsers (map Builtin.fst (mapToList users)) (gs ++ concatMap (\b => b.prepared.statement :: childrenStmts b.children) (forget bodies)), [])
        RoleSnapshotCase _ calls =>
          (forMap (map (\(u, bodies) => (u, concatMap (\b => b.prepared.statement :: childrenStmts b.children) (forget bodies))) (mapToList calls)), [])
        WriteCase rs _ _ _ _ calls =>
          (forMap (map (\(u, sp) => (u, sp.statement :: refusalStmts rs)) (mapToList calls)), [])
        LoadCase copies rs _ _ calls =>
          let us = map Builtin.fst (mapToList calls)
              cops = concatMap (\u => concatMap (\r => map (\cp => MkRoleCopy r path cp.table) (forget copies)) (entriesAt u rmap)) us in
          (forMap (map (\(u, sp) => (u, sp.statement :: refusalStmts rs)) (mapToList calls)), cops)

-- ReadRole USAGE and SELECT grants on consumer barrier views that Ddl.Published.bindingsOf emits when the bundle's
-- published objects are assembled (used by lowerWith so Ddl.Held.heldBy verifies standalone lowerings too;
-- Compile.Pipeline re-verifies against the real publishedObjects without synthetic grants).
consumerReadBarrierGrants : RootName -> DdlRoles -> List ImportContract -> List (DbObject ev)
consumerReadBarrierGrants root roles contracts =
  let readRolesMap = mapValues reverse (foldl add emptyMap (grizzleRoles roles)) in
  concatMap (forContract readRolesMap) (filter (\k => contractConsumer k == root) contracts)
  where
    add : TotalMap UserName (List (RoleRef ReadRole)) -> GrizzleRole -> TotalMap UserName (List (RoleRef ReadRole))
    add m g = case rolesOf roles g.path of
      Found (r, _) => insertWithMap (\new, old => new ++ old) g.path.declName.name [r] m
      Missing => m

    forContract : TotalMap UserName (List (RoleRef ReadRole)) -> ImportContract -> List (DbObject ev)
    forContract rmap k =
      concatMap (\(u ** bv) =>
        let q = barrierViewName bv in
        concatMap (\r =>
          DbGrant ReadRole (GrantUsage q.schema r)
          :: concatMap (\col => case identName (attrNameText col.columnName) of
               IsIdentName cn => [DbGrant ReadRole (GrantSelect q (spell (UserColumn cn)) r)]
               NotIdentName _ => []) (contractHeading k)) (entriesAt (identUser u) rmap)) (barrierViews k)

-- USAGE on ImportsSchema and column SELECT on each principal's ConsumerBarrierView for writer roles whose write
-- programs read imported relations.
writerImportGrants : RootName -> List (RoleRef WriterRole, UserName, QualName) -> List ImportContract -> List (DbObject ev)
writerImportGrants root reads contracts =
  let mine = filter (\k => contractConsumer k == root) contracts
      raw = concatMap (grantsFor mine) reads
  in dedupGrants emptyMap emptyMap [] raw
  where
    grantsFor : List ImportContract -> (RoleRef WriterRole, UserName, QualName) -> List (DbObject ev)
    grantsFor cs (wr, pName, rel) =
      concatMap (\k =>
        if contractRelation k /= rel then []
        else concatMap (\(u ** bv) =>
          if identUser u /= pName then []
          else DbGrant WriterRole (GrantUsage (spell (ImportsSchema root)) wr)
               :: concatMap (\col => case identName (attrNameText col.columnName) of
                    IsIdentName cn => [DbGrant WriterRole (GrantSelect (barrierViewName bv) (spell (UserColumn cn)) wr)]
                    NotIdentName _ => []) (contractHeading k)) (barrierViews k)) cs

    dedupGrants : TotalMap (SqlIdent, SqlIdent) () -> TotalMap (QualIdent, SqlIdent, SqlIdent) () -> List (DbObject ev) -> List (DbObject ev) -> List (DbObject ev)
    dedupGrants _ _ acc [] = reverse acc
    dedupGrants seenU seenS acc (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if memberMap key seenU then dedupGrants seenU seenS acc rest else dedupGrants (insertMap key () seenU) seenS (o :: acc) rest
    dedupGrants seenU seenS acc (o@(DbGrant _ (GrantSelect q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenS then dedupGrants seenU seenS acc rest else dedupGrants seenU (insertMap key () seenS) (o :: acc) rest
    dedupGrants seenU seenS acc (o :: rest) = dedupGrants seenU seenS (o :: acc) rest

dedupTables : TotalMap QualIdent () -> List QualIdent -> List QualIdent -> List QualIdent
dedupTables _ acc [] = reverse acc
dedupTables seen acc (t :: ts) =
  if memberMap t seen then dedupTables seen acc ts else dedupTables (insertMap t () seen) (t :: acc) ts

objectsOf : (ls : LogicalSet) -> List (WatchProgram (schemaOf ls)) -> PolicyViews (SetRoster ls) -> DerivedPrivileges -> SchemaObjects -> CatalogRender (SetRoster ls)
         -> InstallerPrivilege -> AdviceMode -> List (ReleasedRead (SetRoster ls)) -> List ImportContract -> (ps : Parts)
         -> Outcome (InstallationObjects (installationEvidence ps.robust))
objectsOf ls watches views privileges schema render installer advice released contracts ps =
  andThen (authorityObjects render ps.roles views privileges advice) (\authority0 =>
  let existingRls = foldl (\m, o => case o of { DbRlsEnable u => insertMap u () m; _ => m }) emptyMap authority0
      missingRls = dedupTables existingRls [] (map (.name) schema.tables)
      -- Default-deny RLS on every user table (including Published-only, Reader-only, and temporarily unqueried tables)
      -- so upgrades or rollbacks that remove a principal's last program never emit DISABLE ROW LEVEL SECURITY.
      authority = map DbRlsEnable missingRls ++ authority0 in
  andThen (clockObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) authority advice) (\heads =>
  andThen (foundingObjects (schemaOf ls) render.sqlNames render authority) (\foundings =>
  let clocks = heads ++ foundings in
  andThen (changeObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) authority watches) (\changeTables =>
  andThen (hubObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) watches advice) (\hub =>
  let changes = changeTables ++ hub in
  andThen (claimAccessors (schemaOf ls) render.sqlNames ps.roles (readGatesOf ls)) (\claims =>
  andThen (readerObjects (schemaOf ls) installer advice render (relationsIR ls) views released contracts) (\surface =>
  andThen (sqlToolObjects (schemaOf ls) ps.root (endpoints (bindingsOf ls))) (\tools =>
  andThen (maintenanceObjects (schemaOf ls) ps.root render authority (authority ++ clocks ++ claims) ps.maintained ps.judged ps.maintainHelpers ps.loadReads ps.loadImportReads) (\maintained =>
  andThen (rankObjects ps.root advice schema.tables authority ps.functions ps.ranks) (\ranked =>
  let maintenance = maintained ++ ranked
      internalsObjs = internalsObjects ps.root ps.logins advice
      helpers = helperObjects (schemaOf ls) render ps.root ps.roles ps.programs contracts authority surface (maintenance ++ ps.functions)
                  (map DbTable schema.tables) (map DbDomain schema.domains ++ map sumDbObject schema.sums)
      writerImpGrants = writerImportGrants ps.root ps.writerImports contracts
      existing = internalsObjs ++ helpers ++ clocks ++ changes ++ claims ++ authority ++ writerImpGrants ++ maintenance ++ surface ++ tools ++ ps.functions
      extraUsage = referencedSchemaUsage ps.root schema.schemas ps.roles ps.programs ps.bundledWriters claims existing in
  Done (MkInstallationObjects ps.roleObjects internalsObjs helpers
          schema clocks changes claims (authority ++ writerImpGrants) (ps.rowTypes ++ maintenance) (surface ++ tools) (extraUsage ++ ps.functions))))))))))))

||| What generating one checked installation writes, lowered from it once: every program's spec (its module value and
||| its prepared statements), every login's spec (its module value and data file), and every DDL object in creation
||| order, the write functions locking as the installation's robust lock plan orders (each object's lock proof is
||| that plan's). Indexed by the installation it was lowered from; only `lower` builds one.
||| What a publisher's own lowering states of its derived publications for their importers: each one's planned read's
||| advice, and the advice at each prefix of its relation's declared key. Minted only from the publisher's planned
||| catalogue (publisherPlansOf), so an importer re-roots the plan its publisher made and never plans its publisher
||| again: a refusal of the publisher's stands in the publisher's answer alone, at the publisher's node.
export
record PublisherPlans where
  constructor MkPublisherPlans
  reads : List (QualName, Advice)
  prefixes : List KeyPrefixAdvice

publisherPlansOf : PlannedCatalogue {r} cs ap -> PublisherPlans
publisherPlansOf pc =
  MkPublisherPlans (map (\d => ((derivedReadPublication d).publication, derivedReadAdvice d)) (plannedPublicationReads pc))
                   (plannedPublicationKeyAdvice pc)

||| An installation of the bundle as an importer reads it: its checked installation and the plans its own lowering made.
||| Minted only from that lowering (publisherOf), so an importer reads no plan its publisher did not make.
export
record Publisher where
  constructor MkPublisher
  installation : CheckedInstallation
  plans : PublisherPlans

export
record LoweredPrograms (0 i : CheckedInstallation) where
  constructor MkLoweredPrograms
  codebook : Codebook
  catalogue : Catalogue
  robust : RobustPlan catalogue
  roles : DdlRoles
  programs : List (ProgramSpec (installationEvidence robust))
  logins : List LoginSpec
  objects : InstallationObjects (installationEvidence robust)
  ||| Each login's endpoints (Lower.Endpoints).
  endpoints : List LoginEndpoints
  ||| Each publication of a derived relation as its source view reads it (Ddl.Published).
  derivedSources : List DerivedSource
  ||| What its importers re-root of its derived publications' planned reads (PublisherPlans).
  published : PublisherPlans

||| An installation as its importers read it: itself and the plans this lowering made of its derived publications.
export
publisherOf : (i : CheckedInstallation) -> LoweredPrograms i -> Publisher
publisherOf i lp = MkPublisher i lp.published

||| The checked installation a publisher holds.
export
publisherInstallation : Publisher -> CheckedInstallation
publisherInstallation = (.installation)

||| The derived publication plans a publisher holds.
export
publisherPlans : Publisher -> PublisherPlans
publisherPlans = (.plans)

||| Each publication of a derived relation as its source view reads it: its planned read's statement and what that reads.
export
loweredDerivedSources : LoweredPrograms i -> List DerivedSource
loweredDerivedSources = (.derivedSources)

||| The codebook it lowered by: the previous one carried to this version, the one the next snapshot stores.
export
loweredCodebook : LoweredPrograms i -> Codebook
loweredCodebook = (.codebook)

||| A lowering's programs.
export
loweredPrograms : (lp : LoweredPrograms i) -> List (ProgramSpec (installationEvidence lp.robust))
loweredPrograms = (.programs)

||| A lowering's logins.
export
loweredLogins : LoweredPrograms i -> List LoginSpec
loweredLogins = (.logins)

||| A lowering's endpoints, by login.
export
loweredEndpoints : LoweredPrograms i -> List LoginEndpoints
loweredEndpoints = (.endpoints)

||| The installation's closed contract members: every login's contract id, each once, in order (N-MIGRATE's one
||| installation contract is the digest of this set; a login's fence still checks its own member).
export
loweredContractMembers : LoweredPrograms i -> List Digest
loweredContractMembers lp = sort (nub (map (\l => l.login.contractId) lp.logins))

||| The catalogue its write functions' locks are proved over.
export
loweredCatalogue : LoweredPrograms i -> Catalogue
loweredCatalogue = (.catalogue)

||| The robust lock plan its write functions lock as.
export
loweredRobust : (lp : LoweredPrograms i) -> RobustPlan (loweredCatalogue lp)
loweredRobust = (.robust)

||| Every DDL object, in creation order.
export
loweredObjects : (lp : LoweredPrograms i) -> List (DbObject (installationEvidence (loweredRobust lp)))
loweredObjects lp = inCreationOrder lp.objects

||| Verify that every installed function, view, prepared statement, and COPY of `lp` plus cross-installation `crossing`
||| objects holds all required privileges against the combined DDL grants (Ddl.Held.heldBy).
export
checkHeldWith : (lp : LoweredPrograms i) -> List (DbObject (installationEvidence (loweredRobust lp))) -> Outcome ()
checkHeldWith lp crossing =
  let (stmts, copies) = roleStatementsOf lp.roles lp.programs in
  heldBy (loweredObjects lp ++ crossing) stmts copies

||| What an installation of a request imports from: the request's import contracts (Check.Published), its foreign-key
||| references, the full set of roots in this same bundle (`bundleRoots`), the installations lowered before it
||| (`members`), and any external published catalogs pinned by digest (`externals`). An installation lowered alone
||| imports nothing.
public export
record BundleImports where
  constructor MkBundleImports
  contracts   : List ImportContract
  ||| The bundle's inclusions into imports' keys, each a foreign key its consumer lays (Ddl.Published).
  references  : List BundleReference
  bundleRoots : List RootName
  members     : List (RootName, Publisher)
  externals   : List ExternalCatalog

||| No import: an installation lowered alone.
export
noBundleImports : BundleImports
noBundleImports = MkBundleImports [] [] [] [] []

-- Each publication of a derived relation the planned catalogue planned, as its source view reads it: its statement and
-- the attributes it reads of each relation. A derived relation stating a gate reads its caller's claims, which a source
-- view's reader (another installation's import role) does not hold: its publication is refused.
derivedSourcesOf : PlannedCatalogue {r} cs ap -> Outcome (List DerivedSource)
derivedSourcesOf pc = traverseO one (plannedPublicationReads pc)
  where
    one : PlannedDerivedRead {r} ForPublication v p -> Outcome DerivedSource
    one d = let e = derivedReadEntry d
                pub = (derivedReadPublication d).publication in
            case e.gates of
              [] => Done (MkDerivedSource pub e.statement (map (\(q, as) => (q, map attributeName as)) (derivedReadColumns d)))
              _ :: _ => notYet [] PublicationOfGated

-- Each release the planned catalogue planned, as the psql surface reads it: its principal and relation, its heading, and
-- its planned read's gates and statement (only together, derivedReadEntry), with the attributes it reads of each table.
releasedReadsOf : PlannedCatalogue {r} cs ap -> List (ReleasedRead r)
releasedReadsOf pc = map one (plannedDerivedReads pc)
  where
    one : PlannedDerivedRead {r} ForRelease v p -> ReleasedRead r
    one d = let rl = derivedReadReleased d
                e = derivedReadEntry d in
            MkReleasedRead (releasedPrincipal rl) (releasedRelation rl) (attributes (derivedReadHead d)) e.gates e.statement
              (derivedReadColumns d)

||| Each import of the consumer `cs`, from the contracts whose consumer it is: each offered principal's barrier view, how
||| its publisher holds its rows (a table, sought by the publisher's index of the publication's declared key the
||| contract's binding is; or a derived relation, read by its publisher's planned publication read, whose advice the
||| reader re-roots, as its publisher's own lowering planned it: PublisherPlans), the import's own key positions, and
||| whether its barrier view omits `security_barrier` (`Barrierless`) or keeps it (`Barriered`).
importViewsOf : (cs : CheckedSchema) -> Codebook -> BundleImports -> Outcome ImportViews
importViewsOf cs conCb b =
  let root = schemaRoot (envOf cs) in
  mapOutcome (MkImportViews root . mapFromList) (traverseO one (filter (\k => contractConsumer k == root) b.contracts))
  where
    liveSlots : List Grizzle.Desc.History.Slot -> List (Nat, String)
    liveSlots = go 0
      where
        go : Nat -> List Grizzle.Desc.History.Slot -> List (Nat, String)
        go _ [] = []
        go i (Grizzle.Desc.History.Live h :: rest) = (i, h) :: go (S i) rest
        go i (Grizzle.Desc.History.Retired :: rest) = go (S i) rest

    setDivergesSlots : List Grizzle.Desc.History.Slot -> Slot (rosterOf (envOf cs)) KEnum -> Bool
    setDivergesSlots pubSlots cEn =
      let cQual = (spellerOf (rosterNames (envOf cs))).slotName cEn in
      case enumCodesOf conCb cQual of
        Missing => True
        Found cc => any (\(pc, h) => case codeOf cc h of { Found c => pc /= c; Missing => True }) (liveSlots pubSlots)

    setDivergesSame : (pubS : CheckedSchema) -> Codebook -> Nat
                   -> ScalarTy (rosterOf (envOf cs)) -> ScalarTy (rosterOf (envOf pubS)) -> Bool
    setDivergesSame _ _ Z _ _ = True
    setDivergesSame pubS pubCb (S fuel) (TyRefinement cRef) pTy =
      setDivergesSame pubS pubCb fuel (refinementBaseTy cs (MkDecl cRef)) pTy
    setDivergesSame pubS pubCb (S fuel) cTy (TyRefinement pRef) =
      setDivergesSame pubS pubCb fuel cTy (refinementBaseTy pubS (MkDecl pRef))
    setDivergesSame pubS pubCb (S _) (TySet cEn) (TySet pEn) =
      let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pEn in
      case enumCodesOf pubCb pQual of
        Missing => True
        Found pc => setDivergesSlots pc.slots cEn
    setDivergesSame pubS pubCb (S fuel) (TySum cSlot) (TySum pSlot) =
      checkArms (neToList (sumArmFields pubS (MkDecl pSlot))) (neToList (sumArmFields cs (MkDecl cSlot)))
      where
        checkFields : List (Name, Typed (rosterOf (envOf pubS))) -> List (Name, Typed (rosterOf (envOf cs))) -> Bool
        checkFields _ [] = False
        checkFields pfs ((cfn, cft) :: rest) =
          let here = case findFirst (\(pfn, _) => pfn.text == cfn.text) pfs of
                Missing => False
                Found (_, pft) => setDivergesSame pubS pubCb fuel cft.ty pft.ty in
          if here then True else checkFields pfs rest

        checkArms : List (Name, List (Name, Typed (rosterOf (envOf pubS))))
                 -> List (Name, List (Name, Typed (rosterOf (envOf cs)))) -> Bool
        checkArms _ [] = False
        checkArms pas ((ch, cfs) :: rest) =
          let here = case findFirst (\(ph, _) => ph.text == ch.text) pas of
                Missing => False
                Found (_, pfs) => checkFields pfs cfs in
          if here then True else checkArms pas rest
    setDivergesSame _ _ _ _ _ = False

    setDivergesExt : Nat -> ScalarTy (rosterOf (envOf cs)) -> ExternalColLayout -> Bool
    setDivergesExt Z _ _ = True
    setDivergesExt (S fuel) (TyRefinement cRef) lay =
      setDivergesExt fuel (refinementBaseTy cs (MkDecl cRef)) lay
    setDivergesExt (S _) (TySet cEn) (ExtColEnum pubSlots) = setDivergesSlots pubSlots cEn
    setDivergesExt (S fuel) (TySum cSlot) (ExtColSum pubArms) =
      checkArms (neToList (sumArmFields cs (MkDecl cSlot)))
      where
        checkFields : List (String, ExternalColLayout) -> List (Name, Typed (rosterOf (envOf cs))) -> Bool
        checkFields _ [] = False
        checkFields pfs ((cfn, cft) :: rest) =
          let here = case findFirst (\(pfn, _) => pfn == cfn.text) pfs of
                Missing => False
                Found (_, pLay) => setDivergesExt fuel cft.ty pLay in
          if here then True else checkFields pfs rest

        checkArms : List (Name, List (Name, Typed (rosterOf (envOf cs)))) -> Bool
        checkArms [] = False
        checkArms ((ch, cfs) :: rest) =
          let here = case findFirst (\pa => pa.handle == ch.text) pubArms of
                Missing => False
                Found pa => case pa.fields of
                  ExtFieldless => False
                  ExtSlotted _ pfs => checkFields pfs cfs in
          if here then True else checkArms rest
    setDivergesExt _ _ _ = False

    divergedFuel : Nat
    divergedFuel = S (S (2 * (declarationCount (envOf cs) KSum + declarationCount (envOf cs) KRefinement)))

    contractConAttrs : ImportContract -> List (Attribute (rosterOf (envOf cs)))
    contractConAttrs k = case relationNamed cs (contractRelation k) of
      Found r => attributes (heading (envOf cs) r)
      Missing => []

    hasDivergedSetSame : (pubS : CheckedSchema) -> Codebook -> Decl (envOf pubS) KRelation -> ImportContract -> Bool
    hasDivergedSetSame pubS pubCb pubRel k =
      let conAttrs = contractConAttrs k
          pubAttrs = attributes (heading (envOf pubS) pubRel)
          colNames = map (\a => attrNameText a.columnName) (contractHeading k) in
      any (\nm => case (findFirst (\a => attrNameText a.attributeName == nm) conAttrs,
                        findFirst (\a => attrNameText a.attributeName == nm) pubAttrs) of
                    (Found ca, Found pa) => setDivergesSame pubS pubCb divergedFuel ca.attributeTy pa.attributeTy
                    _ => False) colNames

    hasDivergedSetExt : ExternalPublication -> ImportContract -> Bool
    hasDivergedSetExt pub k =
      let conAttrs = contractConAttrs k
          extCols = neToList pub.columns
          colNames = map (\a => attrNameText a.columnName) (contractHeading k) in
      any (\nm => case (findFirst (\a => attrNameText a.attributeName == nm) conAttrs,
                        findFirst (\ec => attrNameText ec.column.columnName == nm) extCols) of
                    (Found ca, Found ec) => setDivergesExt divergedFuel ca.attributeTy ec.layout
                    _ => False) colNames

    -- the import's columns, by name, as positions in its heading
    importColumns : ImportContract -> Lookup (List (String, Bits32))
    importColumns k = case relationNamed cs (contractRelation k) of
      Found r => Found (map (\c => (identNameText (columnName cs c), cast (columnPos c))) (neToList (columns cs r)))
      Missing => Missing
    -- a derived publication's planned read, as its publisher's own lowering planned it (PublisherPlans), its advice
    -- re-rootable: one naming a subplan of its own is refused
    -- beside it, the read at each prefix of the relation's declared key (`declared`, its columns' names), the prefix
    -- as positions in the import's heading
    derivedPlan : ImportContract -> PublisherPlans -> List String -> Outcome ImportPlan
    derivedPlan k plans declared =
        let pub = contractPublication k in
        let prefixes = sortBy (comparing bound) (filter (\a => a.publication == pub) plans.prefixes) in
        case (findFirst (\(p, _) => p == pub) plans.reads, importColumns k) of
          (Found (_, advice), Found cols) =>
            let whole = advice.items in
            if any namesSubplan (whole ++ concatMap (\a => a.advice.items) prefixes) then notYet [] DerivedImportWithSubplans
            else mapOutcome (SeeksDerived whole)
                   (traverseO (\a => case traverse (\n => lookup n cols) (take a.bound declared) of
                                       Just ps => Done (MkDerivedSeek ps a.advice.items)
                                       Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k)))))
                              prefixes)
          _ => ice (Missed (LookupDecl (MkDeclPath DeclPublication pub)))
    -- find the key index serving `key` on `rel` (exact column-order match first, then any enforcer index whose
    -- columns are a subset of `key`, such as an `ImpliedByPrimary` superkey or permuted key on a stored derived table)
    findKeyIndex : (s : CheckedSchema) -> (rel : Decl (envOf s) KRelation) -> NonEmpty (Column s rel) -> Lookup (Index s)
    findKeyIndex s rel key =
      let keyPos = map columnPos (neToList key)
          relIxs = filter (\ix => ix.indexRel == rel) (keyIndexesOf s) in
      case findFirst (\ix => map columnPos (neToList ix.indexCols) == keyPos) relIxs of
        Found ix => Found ix
        Missing => findFirst (\ix => all (\c => elem (columnPos c) keyPos) (neToList ix.indexCols)) relIxs

    -- how the publisher holds the publication's rows (same-bundle `b.members` or external catalog `b.externals`)
    -- and whether the consumer's barrier view omits `security_barrier` (`Barrierless`) for PostgreSQL 19 pull-up
    planOf : ImportContract -> Outcome (ImportPlan, ViewBarrier)
    planOf k =
      let bound = map (\a => attrNameText a.columnName) (neToList (contractBinding k)) in
      case findFirst (\m => fst m == contractPublisher k) b.members of
        Found (_, pub) =>
          let pls = installationLogical pub.installation
              ps = schemaOf pls
              psp = storagePlanOf pls in
          case findFirst (\p => declName (envOf ps) p == contractPublication k) (declarations (envOf ps) KPublication) of
            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractPublication k))))
            Found p =>
              let pubRel = publicationRelation ps p
                  relName = declName (envOf ps) pubRel
                  named = \key => map (\c => identNameText (columnName ps c)) (neToList key)
                  tableKeyPlan : Outcome ImportPlan
                  tableKeyPlan =
                    case findFirst (\key => andB (all (\n => elem n bound) (named key)) (length (named key) == length bound)) (neToList (publicationKeys ps p)) of
                      Missing => ice (Missed (LookupMember MKey (SubjectRelation relName)))
                      Found key => case findKeyIndex ps (publicationRelation ps p) key of
                        Found ix =>
                          let ixNames = map (\c => identNameText (columnName ps c)) (neToList ix.indexCols)
                              ordered = ixNames ++ filter (\n => not (elem n ixNames)) (named key) in
                          case importColumns k of
                            Found cols => case traverse (\n => lookup n cols) ordered of
                              Just ps' => mapOutcome (\q => SeeksKey q ps') (indexName ps ix)
                              Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k))))
                            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k))))
                        Missing => ice (Missed (LookupMember MKey (SubjectRelation relName)))
                  tableBarrier : ViewBarrier
                  tableBarrier =
                    if hasDivergedSetSame ps (installationCodebook pub.installation) pubRel k
                      then Barriered
                      else Barrierless in
              case definition ps pubRel of
                DerivedBody _ =>
                  if isStored psp relName
                    then let bar = if isNil (relationGates ps pubRel) then tableBarrier else Barriered in
                         mapOutcome (\pl => (pl, bar)) tableKeyPlan
                    else mapOutcome (\pl => (pl, Barriered))
                           (derivedPlan k pub.plans (map (\c => identNameText (columnName ps c)) (neToList (primaryKey ps pubRel))))
                _ => mapOutcome (\pl => (pl, tableBarrier)) tableKeyPlan
        Missing => case findFirst (\ext => ext.root == contractPublisher k) b.externals of
          Missing => ice (Missed (LookupMember MInstallation WholeInstallation))
          Found ext => case findExternalPublication (contractPublication k) ext of
            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractPublication k))))
            Found pub => case pub.backing of
              ExtDerived pk wholeAdvice prefixAdvices =>
                let declared = map identNameText (neToList pk) in
                case importColumns k of
                  Missing => ice (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k))))
                  Found cols =>
                    let orderedPrefixes = sortBy (comparing (.bound)) prefixAdvices in
                    if any namesSubplan (wholeAdvice ++ concatMap (.advice) orderedPrefixes)
                      then notYet [] DerivedImportWithSubplans
                      else mapOutcome (\ds => (SeeksDerived wholeAdvice ds, Barriered))
                             (traverseO (\a => case traverse (\n => lookup n cols) (take a.bound declared) of
                                                 Just ps' => Done (MkDerivedSeek ps' a.advice)
                                                 Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k)))))
                                        orderedPrefixes)
              ExtBase _ rel _ keyIndexes =>
                let named = \kix : ExternalKeyIndex => map identNameText (neToList kix.columns)
                    extBarrier = if pub.barrier == Barrierless && not (hasDivergedSetExt pub k) then Barrierless else Barriered in
                case findFirst (\kix => andB (all (\n => elem n bound) (named kix)) (length (named kix) == length bound)) keyIndexes of
                  Missing => ice (Missed (LookupMember MKey (SubjectRelation rel)))
                  Found kix => case importColumns k of
                    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k))))
                    Found cols => case traverse (\n => lookup n cols) (named kix) of
                      Just ps' => Done (SeeksKey kix.indexName ps', extBarrier)
                      Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k))))
    one : ImportContract -> Outcome (QualName, ImportBarriers)
    one k = let vs = barrierViews k in
        mapOutcome (\(plan, barrier) => (contractRelation k, MkImportBarriers (contractPublisher k) (contractPublication k)
                  (mapFromList (map (\(u ** v) => (u.identUser, barrierViewName v)) vs)) (contractLawView k) plan barrier)) (planOf k)

||| The front half of an installation's lowering, each part derived once: its imports' views, its constraint plans,
||| storage, access proofs, spelling and planned catalogue, handed to `k`.
planWith : IndexHistory -> (QualName -> Lookup PriorSumLayout) -> (i : CheckedInstallation) -> BundleImports
        -> ((plans : ConstraintPlans) -> (sp : StoragePlan) -> (proofs : AccessProofs (SetRoster (installationLogical i)))
            -> (spelling : Spelling (SetRoster (installationLogical i)))
            -> (pc : PlannedCatalogue {r = SetRoster (installationLogical i)} (schemaOf (installationLogical i)) proofs)
            -> List (LoadSeeks (schemaOf (installationLogical i)) (catalogueIndexes pc)) -> Outcome a)
        -> Outcome a
planWith idxHist priorSums i imports k =
  andThen (importViewsOf (schemaOf (installationLogical i)) (installationCodebook i) imports) (\iv =>
  andThen (entailConstraints (schemaOf (installationLogical i)) (installationLogical i)) (\plans =>
  let sp = storagePlanOf (installationLogical i) in
  andThen (proveAccess plans sp (installationLogical i)) (\proofs =>
  andThen (spellingOfWith priorSums i) (\spelling =>
  -- a load's law probes are demands of the index plan: its laws are built first
  andThen (loadPlansOf (installationLogical i) (installationCodebook i) spelling iv) (\loads =>
  andThen (planCatalogueWith idxHist (installationLogical i) proofs spelling (indexName (schemaOf (installationLogical i))) iv (loadsDemands loads)) (\(pc ** seeks) =>
  k plans sp proofs spelling pc (loadSeeksOf loads seeks)))))))

||| Domains that can refuse an input. Sum domains follow their composites in the DDL, so the
||| scalar domain list alone omits the checks on the active arm and its payload.
loginDomains : SchemaObjects -> List DomainObj
loginDomains schema = schema.domains ++ mapMaybe sumDomain schema.sums
  where
    sumDomain : SumObject -> Maybe DomainObj
    sumDomain (SumDomain domain) = Just domain
    sumDomain (SumComposite _) = Nothing

||| The one lowering of a checked installation with explicit index history (`IndexHistory`) and prior installed sum
||| layouts (`priorSums`): its constraint plans, storage, access proofs, spelling and planned catalogue, each derived
||| once from the installation, then its programs, objects and logins.
export
lowerWithHistory : IndexHistory -> (QualName -> Lookup PriorSumLayout) -> InstallerPrivilege -> AdviceMode -> (i : CheckedInstallation) -> BundleImports -> Outcome (LoweredPrograms i)
lowerWithHistory idxHist priorSums installer advice i imports =
  let cb = installationCodebook i in
  planWith idxHist priorSums i imports (\plans, sp, proofs, spelling, pc, loads =>
  -- the installation's schema objects, once: its tables and domains, which a load's stages read, and its DDL
  andThen (schemaObjects (schemaOf (installationLogical i)) cb spelling.catalogue (catalogueIndexes pc) sp (plannedFills pc)) (\schema =>
  andThen (lowerParts (installationLogical i) (proofViews proofs) cb spelling schema advice pc loads) (\ps =>
  andThen (objectsOf (installationLogical i) (installationWatches i) (proofViews proofs) (cataloguePrivileges pc) schema spelling.catalogue installer advice (releasedReadsOf pc) imports.contracts ps) (\os =>
  let (roleStmts, roleCopies) = roleStatementsOf ps.roles ps.programs in
  andThen (heldBy (inCreationOrder os ++ consumerReadBarrierGrants ps.root ps.roles imports.contracts) roleStmts roleCopies) (\_ =>
  andThen (loginSpecsOf advice (schemaOf (installationLogical i)) (policyCheckOf (installationLogical i)) (claimWireOf (wireEnvOfWith spelling.catalogue.sqlNames cb (schemaOf (installationLogical i)))) (loginDomains os.schema) ps.programs (roleAdmissionOf {rp = ps.robust} ps.programs)) (\logins =>
  andThen (derivedSourcesOf pc) (\derived =>
  let loginProgs = programsForLogins logins ps.programs in
  mapOutcome (\eps => MkLoweredPrograms cb ps.catalogue ps.robust ps.roles ps.programs logins os eps derived (publisherPlansOf pc))
    (loginEndpointsOf (installationLogical i) proofs loginProgs logins))))))))

||| Lowering with explicit index history and no prior sum history.
export
lowerWith : IndexHistory -> InstallerPrivilege -> AdviceMode -> (i : CheckedInstallation) -> BundleImports -> Outcome (LoweredPrograms i)
lowerWith idxHist = lowerWithHistory idxHist (\_ => Missing)

||| Stateless lowering (`FreshIndexes`): identical to `lowerWith FreshIndexes`.
export
lower : InstallerPrivilege -> AdviceMode -> (i : CheckedInstallation) -> BundleImports -> Outcome (LoweredPrograms i)
lower = lowerWith FreshIndexes

||| Plans only the derived publications of a checked installation so that, when an unrelated read or write of this
||| publisher refuses during lowering, its importers can still be planned and checked in the same run (never silently
||| skipped behind the publisher's refusal). Only used for diagnostic refusal gathering after a publisher has refused;
||| normal lowering uses `publisherOf` from the full `lower`.
export
publisherOnly : (i : CheckedInstallation) -> Outcome Publisher
publisherOnly i =
  andThen (entailConstraints (schemaOf (installationLogical i)) (installationLogical i)) (\plans =>
  let sp = storagePlanOf (installationLogical i) in
  andThen (proveAccess plans sp (installationLogical i)) (\proofs =>
  andThen (spellingOf i) (\spelling =>
  mapOutcome (\(reads, prefixes) => MkPublisher i (MkPublisherPlans reads prefixes))
    (planPublicationsOnly (installationLogical i) proofs spelling (indexName (schemaOf (installationLogical i)))))))

||| The DDL of an installation, one statement per object, in its order.
export
installationDdl : List (DbObject ev) -> List String
installationDdl os = map (++ ";") (concatMap (\o => map render (neToList (ddlSql o))) os)

||| Build an installation's exported `grizzle.interface` v1 catalog (`ExternalCatalog`) from its checked installation,
||| planned derived publication advices (`PublisherPlans`), prior installed sum layouts, generation ordinal, and
||| installation contract digest. Returns `Nothing` when the installation declares no publications.
export
buildExternalCatalog : (priorSums : QualName -> Lookup PriorSumLayout) -> (ordinal : Nat) -> (contract : Digest)
                    -> (i : CheckedInstallation) -> PublisherPlans -> Outcome (Maybe ExternalCatalog)
buildExternalCatalog priorSums ordinal contract i plans =
  let ls = installationLogical i
      root = schemaRoot (envOf (schemaOf ls))
      pubs = declarations (envOf (schemaOf ls)) KPublication in
  case pubs of
    [] => Done Nothing
    (p0 :: ps) =>
      let cb = installationCodebook i
          ns = MkSqlNames root namedRel (enumCodeOf cb) priorSums (\_, _ => Missing) InStatement in
      andThen (sumCells ns (schemaOf ls)) (\cells =>
      andThen (traverseO (onePub ls cb cells root) (p0 :: ps)) (\built =>
        case built of
          [] => Done Nothing
          (x :: xs) => Done (Just (MkExternalCatalog root ordinal contract (MkNonEmpty x xs)))))
  where
    namedRel : QualName -> QualIdent
    namedRel q = case (identName q.schema.schemaText, identName q.name.userNameText) of
      (IsIdentName l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent (spell (Variable 4294967295)) (spell (Variable 4294967295))

    keyIndexOf : (s : CheckedSchema) -> (rel : Decl (envOf s) KRelation) -> NonEmpty (Column s rel) -> Outcome ExternalKeyIndex
    keyIndexOf s rel key =
      let keyPos = map columnPos (neToList key)
          relIxs = filter (\ix => ix.indexRel == rel) (keyIndexesOf s)
          found = case findFirst (\ix => map columnPos (neToList ix.indexCols) == keyPos) relIxs of
                    Found ix => Found ix
                    Missing => findFirst (\ix => all (\c => elem (columnPos c) keyPos) (neToList ix.indexCols)) relIxs in
      case found of
        Missing => ice (Missed (LookupMember MKey (SubjectRelation (declName (envOf s) rel))))
        Found ix =>
          let ixNames = neMap (columnName s) ix.indexCols
              ixTexts = map identNameText (neToList ixNames)
              extra = filter (\c => not (elem (identNameText c) ixTexts)) (map (columnName s) (neToList key))
              cols = case ixNames of MkNonEmpty c cs => MkNonEmpty c (cs ++ extra) in
          mapOutcome (MkExternalKeyIndex cols) (indexName s ix)

    dedupKeyIndexes : List ExternalKeyIndex -> List ExternalKeyIndex
    dedupKeyIndexes = nubBy (\a, b => map identNameText (neToList a.columns) == map identNameText (neToList b.columns) && a.indexName == b.indexName)

    onePub : (ls : LogicalSet) -> Codebook -> List (SumCell (rosterOf (envOf (schemaOf ls)))) -> RootName
          -> Decl (envOf (schemaOf ls)) KPublication -> Outcome ExternalPublication
    onePub ls cb cells root p =
      let pubName = declName (envOf (schemaOf ls)) p
          def = publicationDefinition (schemaOf ls) p
          sv = spellIn (PublishedSchema root) (Content SourceContent (sourceViewName root pubName def))
          recs = publicationRecipients (schemaOf ls) p
          closedLaw = closedPublished ls (publicationRelation (schemaOf ls) p) in
      case publicationRef (schemaOf ls) p of
        (hd ** MkRelRef _ _ keys _) =>
          let pCols = publishedColumns (spellerOf (rosterNames (envOf (schemaOf ls)))) (typePin (schemaOf ls)) hd
              attrs = attributes hd in
          andThen (traverseO (\(pc, attr) => mapOutcome (MkExternalColumn pc) (layoutOfScalar (schemaOf ls) cb cells (S (length cells + declarationCount (envOf (schemaOf ls)) KRefinement)) attr.attributeTy)) (zip pCols attrs)) (\extCols =>
          case extCols of
            [] => ice (WasEmpty (EmptyOf MColumn) (SubjectDecl (MkDeclPath DeclPublication pubName)))
            (c0 :: cs) =>
              andThen (backingOf (schemaOf ls) (storagePlanOf ls) p pubName) (\backing =>
                let pubRel = publicationRelation (schemaOf ls) p
                    pubRelName = declName (envOf (schemaOf ls)) pubRel
                    pubBarrier = case definition (schemaOf ls) pubRel of
                      DerivedBody _ =>
                        if isStored (storagePlanOf ls) pubRelName && isNil (relationGates (schemaOf ls) pubRel)
                          then Barrierless
                          else Barriered
                      _ => Barrierless in
                Done (MkExternalPublication pubName def sv (MkNonEmpty c0 cs) keys recs closedLaw backing pubBarrier)))
      where
        backingOf : (s : CheckedSchema) -> StoragePlan -> (p : Decl (envOf s) KPublication) -> QualName -> Outcome ExternalBacking
        backingOf s sp p pubName =
          let relName = declName (envOf s) (publicationRelation s p)
              pk = neMap (columnName s) (primaryKey s (publicationRelation s p))
              tableBacking : Outcome ExternalBacking
              tableBacking =
                mapOutcome (ExtBase (closedBasePublished s (publicationRelation s p)) relName pk . dedupKeyIndexes)
                  (traverseO (keyIndexOf s (publicationRelation s p)) (neToList (publicationKeys s p))) in
          case definition s (publicationRelation s p) of
            DerivedBody _ =>
              if isStored sp relName
                then tableBacking
                else
                  let whole = case findFirst (\(q, _) => q == pubName) plans.reads of
                                Found (_, adv) => adv.items
                                Missing => []
                      prefixes = map (\a => MkExternalPrefixAdvice a.bound a.advice.items)
                                   (sortBy (comparing (.bound)) (filter (\a => a.publication == pubName) plans.prefixes)) in
                  Done (ExtDerived pk whole prefixes)
            _ => tableBacking
