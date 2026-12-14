||| The schema checker: a description's declarations resolved and its schema obligations decided, every refusal
||| gathered, each at its node's path under `description`.
|||
||| This is the first slice (the generate spine's): declarations unique in their namespace, type references resolved,
||| attributes unique, keys over known attributes within PostgreSQL's 32 columns and its btree index entry, a key text
||| bounded, a mutable relation's key led by its lock group's key, and every pattern in grizzle's grammar. What it does
||| not decide yet it refuses as NotImplemented at the node (a key over a range, vector, search document, set or sum
||| type), and it claims nothing it has not decided.
|||
||| Each feature not decided here has its own module under Grizzle.Check.Schema (Side, Temporal, Derived,
||| TupleConstraint, KeySize, Keys, Inclusion, SetWise, Refinement, Computed, Position), each answering a Verdict: this
||| module routes every construct to its module, refuses with exactly the refusals it declines with, and stores what it
||| accepts in the checked schema without reading the result's shape.
module Grizzle.Check.Schema

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Regex.Product
import Grizzle.Name
import Grizzle.Base.Bytes
import Grizzle.Check.Schema.Verdict
import public Grizzle.Check.Schema.KeySize
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Temporal
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Schema.Keys
import Grizzle.Check.Schema.Inclusion
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Refinement
import public Grizzle.Check.Schema.Computed
import Grizzle.Check.Schema.Position

%default total

--------------------------------------------------------------------------------
-- Paths and refusals
--------------------------------------------------------------------------------

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

neIndexed : NonEmpty a -> List (Nat, a)
neIndexed xs = indexed (neToList xs)

--------------------------------------------------------------------------------
-- Declarations
--------------------------------------------------------------------------------

-- The namespace decides uniqueness. Lookup must still distinguish a relation
-- from a query or update program sharing that namespace.
record Declared where
  constructor MkDeclared
  kind : DeclKind
  layer : SchemaName
  path : JsonPath

Declarations : Type
Declarations = TotalMap (Namespace, String) Declared

lookupDecl : DeclKind -> String -> Declarations -> Lookup JsonPath
lookupDecl k n ds = case lookupMap (declNamespace k, n) ds of
  Found d => if d.kind == k then Found d.path else Missing
  Missing => Missing

-- Keep the first declaration, so every later collision cites the same layer.
Indexing : Type
Indexing = (Declarations, List Refusal)

declare : SchemaName -> DeclKind -> Name -> JsonPath -> Indexing -> Indexing
declare sc k n p (ds, errs) =
  let key = (declNamespace k, n.text) in
  case lookupMap key ds of
    Missing => (insertMap key (MkDeclared k sc p) ds, errs)
    Found d => (ds, refuseAt p (DeclaredTwice k (MkQualName sc n.text) d.layer) :: errs)

endpointName : EndpointDesc -> Name
endpointName (EndpointHttp n _ _ _) = n
endpointName (EndpointMcp n _ _ _ _ _ _ _) = n

-- A policy is identified by its principal, relation and rule. It has no name.
declareLayer : Indexing -> (Nat, SchemaDesc) -> Indexing
declareLayer initial (i, s) =
  let sc = MkSchemaName s.name.text
      here = layerPath i
      members : DeclKind -> String -> List a -> (a -> Name) -> Indexing -> Indexing
      members k field xs getName = go 0 xs
        where
          go : Nat -> List a -> Indexing -> Indexing
          go _ [] state = state
          go j (x :: rest) state =
            go (S j) rest (declare sc k (getName x) (here ++ [AtKey field, AtIndex j]) state)
  in foldl (\state, add => add state) (declare sc DeclSchema s.name here initial)
       [ members DeclRefinement "refinements" s.refinements (.name)
       , members DeclEnumeration "enumerations" s.enumerations (.name)
       , members DeclSum "sums" s.sums (.name)
       , members DeclRelation "relations" s.relations (.name)
       , members DeclConstraint "constraints" s.constraints (.name)
       , members DeclLockGroup "lockGroups" s.lockGroups (.name)
       , members DeclFunction "functions" s.functions (.name)
       , members DeclClaims "claims" s.claims (.name)
       , members DeclQuery "queries" s.queries (.name)
       , members DeclUpdateProgram "updatePrograms" s.updatePrograms (.name)
       , members DeclPrincipal "principals" s.principals (.name)
       , members DeclLoginRole "loginRoles" s.loginRoles (.name)
       , members DeclEndpoint "endpoints" s.endpoints endpointName
       , members DeclFlow "flows" s.flows (.name) ]

--------------------------------------------------------------------------------
-- Names: the one naming rule, and every name derived from a declared one within PostgreSQL's 63 bytes
--------------------------------------------------------------------------------

-- A name PostgreSQL holds: a UserName (the rule's characters, at most 63 bytes), or its refusal.
userNameAt : JsonPath -> String -> Lookup UserName -> List Refusal
userNameAt p n _ = case userName n of
  IsUserName _ => []
  NotUserName _ (NameTooManyBytes _) => [refuseAt p (NameTooLong n)]
  NotUserName _ f => [refuseAt p (NotAUserName n f)]

-- The name as a UserName, when it is one (refused by userNameAt otherwise).
asUser : String -> Lookup UserName
asUser n = case userName n of { IsUserName u => Found u; NotUserName _ _ => Missing }

-- A name PostgreSQL never holds (spelled content-addressed): the rule's characters alone.
nameRuleAt : JsonPath -> String -> List Refusal
nameRuleAt p n = case nameRule n of
  FollowsNameRule => []
  BreaksNameRule f => [refuseAt p (NotAUserName n f)]

-- The names grizzle derives from a declared one, each within 63 bytes, refused at the declaration it comes from.
derivedAt : JsonPath -> String -> List Obj -> List Refusal
derivedAt p n = concatMap (\o => let t = identText (spell o) in
                  if utf8Length t > cast pgMaxIdentifierBytes then [refuseAt p (DerivedNameTooLong n t)] else [])

nameRefusals : SemanticDesc -> List (Nat, SchemaDesc) -> List Refusal
nameRefusals d layers =
  let root = asUser d.root.text in
  (case root of
     Found r => derivedAt [AtKey "root"] d.root.text
                  [InternalsSchema r, MaintainerRole r, PolicyReaderRole r, InternalsRole r]
     Missing => [])
  ++ concatMap (\(i, s) => layerNames root i s) layers
  where
    attributeNames : JsonPath -> Lookup UserName -> List (Nat, Name) -> List Refusal
    attributeNames at t as = concatMap (\(j, a) =>
      let p = at ++ [AtIndex j] in
      userNameAt p a.text (asUser a.text)
      ++ (case (t, asUser a.text) of
            (Found tu, Found au) => derivedAt p a.text [TableConstraint tu (NotNullOf au)]
            _ => [])) as

    layerNames : Lookup UserName -> Nat -> SchemaDesc -> List Refusal
    layerNames root i s =
      let lp = layerPath i
          at : String -> Nat -> JsonPath
          at member j = lp ++ [AtKey member, AtIndex j]
          held : String -> List (Nat, Name) -> List Refusal
          held member xs = concatMap (\(j, n) => userNameAt (at member j) n.text (asUser n.text)) xs
          spelledByContent : String -> List (Nat, Name) -> List Refusal
          spelledByContent member xs = concatMap (\(j, n) => nameRuleAt (at member j) n.text) xs
      in userNameAt lp s.name.text (asUser s.name.text)
         ++ held "refinements" (map (\(j, x) => (j, x.name)) (indexed s.refinements))
         ++ held "enumerations" (map (\(j, x) => (j, x.name)) (indexed s.enumerations))
         ++ held "sums" (map (\(j, x) => (j, x.name)) (indexed s.sums))
         ++ concatMap (\(j, r) =>
              let p = at "relations" j
                  t = asUser r.name.text
              in userNameAt p r.name.text t
                 ++ (case t of { Found tu => derivedAt p r.name.text [Derived PrimaryKeyName (OnUser tu [])]; Missing => [] })
                 ++ (case r.definition of
                       DefinitionBase _ attrs =>
                         attributeNames (p ++ [AtKey "definition", AtKey "attributes"]) t (indexed (map (\a => a.name) (neToList attrs)))
                       DefinitionDerived heading _ =>
                         attributeNames (p ++ [AtKey "definition", AtKey "heading"]) t (indexed (map (\a => a.name) (neToList heading)))))
              (indexed s.relations)
         ++ concatMap (\(j, c) =>
              let p = at "constraints" j
                  k = asUser c.name.text
              in userNameAt p c.name.text k
                 ++ (case (c.rule, k) of
                       (RuleKey side, Found ku) => case asUser side.relation.text of
                         Found tu => derivedAt p c.name.text [Derived UniqueName (OnUser tu [ku])]
                         Missing => []
                       _ => []))
              (indexed s.constraints)
         ++ concatMap (\(j, g) => userNameAt (at "lockGroups" j) g.name.text (asUser g.name.text)
              ++ concatMap (\(k, a) => userNameAt (at "lockGroups" j ++ [AtKey "key", AtIndex k]) a.name.text (asUser a.name.text))
                           (neIndexed g.key))
              (indexed s.lockGroups)
         ++ held "functions" (map (\(j, x) => (j, x.name)) (indexed s.functions))
         ++ concatMap (\(j, c) => userNameAt (at "claims" j) c.name.text (asUser c.name.text)
              ++ concatMap (\(k, a) => userNameAt (at "claims" j ++ [AtKey "attributes", AtIndex k]) a.name.text (asUser a.name.text))
                           (neIndexed c.attributes))
              (indexed s.claims)
         ++ concatMap (\(j, x) => let p = at "principals" j in
              userNameAt p x.name.text (asUser x.name.text)
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt p x.name.text [ReadRole r u, WriterRole r u]
                    _ => []))
              (indexed s.principals)
         ++ concatMap (\(j, x) => let p = at "loginRoles" j in
              userNameAt p x.name.text (asUser x.name.text)
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt p x.name.text [LoginRole r u]
                    _ => []))
              (indexed s.loginRoles)
         ++ spelledByContent "queries" (map (\(j, x) => (j, x.name)) (indexed s.queries))
         ++ spelledByContent "updatePrograms" (map (\(j, x) => (j, x.name)) (indexed s.updatePrograms))

--------------------------------------------------------------------------------
-- Types: references and patterns
--------------------------------------------------------------------------------

mutual
  typeRefusals : Declarations -> JsonPath -> TypeDesc -> List Refusal
  typeRefusals ds p (TypeText patterns _) =
    concatMap (\(j, pat) => case parseRegex pat.flags pat.source of
                 ParsedRegex _ => []
                 RefusedPattern f => [refuseAt (p ++ [AtKey "patterns", AtIndex j]) (PatternRefused pat.source f)])
              (indexed patterns)
  typeRefusals ds p (TypeRange e) = typeRefusals ds (p ++ [AtKey "endpoint"]) e
  typeRefusals ds p (TypeRefinement n) = known ds p DeclRefinement n
  typeRefusals ds p (TypeSum n) = known ds p DeclSum n ++ [refuseAt p (NotImplemented "a sum-typed value")]
  typeRefusals ds p (TypeEnum n _) = known ds p DeclEnumeration n
  typeRefusals ds p (TypeSet n) = known ds p DeclEnumeration n
  typeRefusals _ _ (TypeScalar _) = []
  typeRefusals _ _ (TypeNumeric _) = []
  typeRefusals _ _ (TypeVector _) = []
  typeRefusals _ _ (TypeBytea _ _) = []
  typeRefusals _ _ (TypeSearch _) = []

  known : Declarations -> JsonPath -> DeclKind -> Name -> List Refusal
  known ds p k n = case lookupDecl k n.text ds of
    Found _ => []
    Missing => [refuseAt p (UnknownDeclaration k n.text NoNearest)]

--------------------------------------------------------------------------------
-- Equality as identity (keys are sized by KeySize)
--------------------------------------------------------------------------------

-- A scalar whose `=` is value identity: not a float, whose `=` holds -0 equal to 0 and so loses a value grizzle keeps.
public export
scalarIdentity : ScalarKind -> Bool
scalarIdentity ScalarFloat4 = False
scalarIdentity ScalarFloat8 = False
scalarIdentity _ = True

||| Whether a type's `=` is its btree equality and value identity, a refinement type by its base: what a key and an
||| equality fact need. Floats are not (-0 = 0); ranges, vectors, search documents, sums and sets are not decided here.
public export
baseIdentity : TypeDesc -> Bool
baseIdentity (TypeScalar k) = scalarIdentity k
baseIdentity (TypeNumeric _) = True
baseIdentity (TypeText _ _) = True
baseIdentity (TypeEnum _ _) = True
baseIdentity (TypeRefinement _) = False
baseIdentity (TypeRange _) = False
baseIdentity (TypeVector _) = False
baseIdentity (TypeBytea _ _) = True
baseIdentity (TypeSearch _) = False
baseIdentity (TypeSum _) = False
baseIdentity (TypeSet _) = False

public export
equalityIsIdentity : List RefinementDesc -> TypeDesc -> Bool
equalityIsIdentity rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => baseIdentity r.base
  Missing => False
equalityIsIdentity _ t = baseIdentity t

--------------------------------------------------------------------------------
-- Relations
--------------------------------------------------------------------------------

attributeRefusals : QualName -> JsonPath -> List BaseAttributeDesc -> List Refusal
attributeRefusals rel p attrs =
  concatMap (\(j, a) => if length (filter (\b => b.name.text == a.name.text) attrs) > 1
               then [refuseAt (p ++ [AtKey "definition", AtKey "attributes", AtIndex j]) (DuplicateAttribute rel a.name.text)]
               else []) (indexed attrs)

lockGroupRefusals : List LockGroupDesc -> QualName -> JsonPath -> NonEmpty Name -> Name -> List Refusal
lockGroupRefusals groups rel p key g =
  case findFirst (\l => l.name.text == g.text) groups of
    Missing => [refuseAt (p ++ [AtKey "definition", AtKey "writeMode", AtKey "lockGroup"])
                         (UnknownDeclaration DeclLockGroup g.text NoNearest)]
    Found l =>
      let lead = map (.name.text) (neToList l.key)
          keyed = map (.text) (neToList key)
      in if isPrefixOf lead keyed then [] else [refuseAt (p ++ [AtKey "key"]) (KeyOutsideLockGroup rel g.text)]

||| What checking a relation decided: its refusals, and what each feature module accepted of it.
record RelationCheck where
  constructor MkRelationCheck
  refusals : List Refusal
  floatKeys : List FloatKeyColumn
  computed : List ((QualName, String), ComputedAttribute)
  positions : List ((QualName, String), PositionAttribute)
  derived : List (QualName, DerivedRelation)

||| An attribute the transaction time writes: its relation and name, admitted only when its declared type is
||| timestamp, the type of the database's commit clock, so the attribute's type and its time role are one checked
||| value.
public export
record TransactionTimeAttribute where
  constructor MkTransactionTimeAttribute
  relation : QualName
  attribute : String

-- The transaction time's attribute, refused at the attribute when its declared type is no timestamp.
transactionTimeAttribute : QualName -> (at : JsonPath) -> BaseAttributeDesc -> Verdict TransactionTimeAttribute
transactionTimeAttribute rel at a = case a.type of
  TypeScalar ScalarTimestamp => Accepted (MkTransactionTimeAttribute rel a.name.text)
  _ => declinedAt at (TransactionTimeNotTimestamp rel a.name.text)

-- Each attribute's writing: a caller's or the transaction time's is decided here, a computed one by Computed, a
-- position by Position.
data WritingVerdict
  = WritingDecided
  | WritingTransactionTimeBy (Verdict TransactionTimeAttribute)
  | WritingComputedBy (Verdict ComputedAttribute)
  | WritingPositionBy (Verdict PositionAttribute)

writingRefusals : WritingVerdict -> List Refusal
writingRefusals WritingDecided = []
writingRefusals (WritingTransactionTimeBy v) = verdictRefusals v
writingRefusals (WritingComputedBy v) = verdictRefusals v
writingRefusals (WritingPositionBy v) = verdictRefusals v

relationCheck : Declarations -> List RefinementDesc -> List LockGroupDesc -> List ConstraintDesc -> SchemaName -> JsonPath
             -> RelationDesc -> RelationCheck
relationCheck ds rs groups cs layer p r =
  let rel = MkQualName layer r.name.text in
  case r.definition of
    DefinitionBase mode attrs =>
      let as = neToList attrs
          key = keyCheck rs rel (p ++ [AtKey "key"])
                  (neMap (\k => (k.text, case findFirst (\a => a.name.text == k.text) as of
                                           Found a => Found a.type
                                           Missing => Missing)) r.key)
          writings = map (\(j, a) => let at = p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "writing"] in
                           (a.name.text, case a.writing of
                              WritingCaller => WritingDecided
                              WritingTransactionTime =>
                                WritingTransactionTimeBy (transactionTimeAttribute rel (p ++ [AtKey "definition", AtKey "attributes", AtIndex j]) a)
                              WritingComputed e => WritingComputedBy (checkComputed rel a attrs at e)
                              WritingPosition o => WritingPositionBy (checkPosition rel a attrs r.key (declaredKeysOn cs r.name.text) at o)))
                         (indexed as)
      in MkRelationCheck
           (attributeRefusals rel p as
            ++ concatMap (\(j, a) => typeRefusals ds (p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "type"]) a.type)
                         (indexed as)
            ++ key.refusals
            ++ concatMap (\(_, w) => writingRefusals w) writings
            ++ (case mode of
                  WriteInsertOnly => []
                  WriteMutable g => lockGroupRefusals groups rel p r.key g))
           key.floatKeys
           (concatMap (\(n, w) => case w of { WritingComputedBy v => map (\x => ((rel, n), x)) (acceptedOf v); _ => [] }) writings)
           (concatMap (\(n, w) => case w of { WritingPositionBy v => map (\x => ((rel, n), x)) (acceptedOf v); _ => [] }) writings)
           []
    DefinitionDerived heading body =>
      let v = checkDerived rel r (p ++ [AtKey "definition"]) heading body in
      MkRelationCheck (verdictRefusals v) [] [] [] (map (\x => (rel, x)) (acceptedOf v))

--------------------------------------------------------------------------------
-- Types, compared structurally (a refinement type by its name)
--------------------------------------------------------------------------------

mutual
  export
  typeEq : TypeDesc -> TypeDesc -> Bool
  typeEq (TypeScalar a) (TypeScalar b) = scalarKindText a == scalarKindText b
  typeEq (TypeNumeric PrecisionAny) (TypeNumeric PrecisionAny) = True
  typeEq (TypeNumeric PrecisionIntegral) (TypeNumeric PrecisionIntegral) = True
  typeEq (TypeNumeric (PrecisionFixed p s)) (TypeNumeric (PrecisionFixed q t)) = andB (p == q) (s == t)
  typeEq (TypeText ps a) (TypeText qs b) = andB (patternsEq ps qs) (boundEq a b)
  typeEq (TypeRange a) (TypeRange b) = typeEq a b
  typeEq (TypeVector a) (TypeVector b) = a == b
  typeEq (TypeBytea a ContentOpaque) (TypeBytea b ContentOpaque) = boundEq a b
  typeEq (TypeBytea a ContentUtf8) (TypeBytea b ContentUtf8) = boundEq a b
  typeEq (TypeSearch a) (TypeSearch b) = searchConfigText a == searchConfigText b
  typeEq (TypeRefinement a) (TypeRefinement b) = a == b
  typeEq (TypeSum a) (TypeSum b) = a == b
  typeEq (TypeSet a) (TypeSet b) = a == b
  typeEq (TypeEnum a SubsetEvery) (TypeEnum b SubsetEvery) = a == b
  typeEq (TypeEnum a (SubsetSome xs)) (TypeEnum b (SubsetSome ys)) =
    andB (a == b) (map (.text) (neToList xs) == map (.text) (neToList ys))
  typeEq _ _ = False

  patternsEq : List PatternDesc -> List PatternDesc -> Bool
  patternsEq [] [] = True
  patternsEq (x :: xs) (y :: ys) =
    andB (x.source == y.source) (andB (patternFlagTexts x.flags == patternFlagTexts y.flags) (patternsEq xs ys))
  patternsEq _ _ = False

  boundEq : ByteBoundDesc -> ByteBoundDesc -> Bool
  boundEq BytesUnbounded BytesUnbounded = True
  boundEq (BytesAtMost a) (BytesAtMost b) = a == b
  boundEq _ _ = False

--------------------------------------------------------------------------------
-- Constraints (this slice: keys and inclusion dependencies over attributes)
--------------------------------------------------------------------------------

relationIn : List (Nat, SchemaDesc) -> String -> Lookup (QualName, RelationDesc)
relationIn layers n =
  firstFound (\(_, s) => case findFirst (\r => r.name.text == n) s.relations of
                           Found r => Found (MkQualName (MkSchemaName s.name.text) n, r)
                           Missing => Missing) layers

headingIn : RelationDesc -> List (String, TypeDesc)
headingIn r = case r.definition of
  DefinitionBase _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived heading _ => map (\a => (a.name.text, a.type)) (neToList heading)

-- A side's plain attribute terms, or Missing when one is an overlap term (Temporal's).
attributeTerms : NonEmpty TermDesc -> Lookup (NonEmpty String)
attributeTerms (MkNonEmpty t ts) = case (term t, go ts) of
    (Found a, Found as) => Found (MkNonEmpty a as)
    _ => Missing
  where
    term : TermDesc -> Lookup String
    term (TermAttribute n) = Found n.text
    term (TermOverlap _) = Missing

    go : List TermDesc -> Lookup (List String)
    go [] = Found []
    go (x :: rest) = case (term x, go rest) of { (Found a, Found as) => Found (a :: as); _ => Missing }

-- A side resolved, or its refusals.
data SideCheck : Type where
  SideOk : ResolvedSide -> SideCheck
  SideRefused : List Refusal -> SideCheck

-- Each element with its index.
neIndexedNe : NonEmpty a -> NonEmpty (Nat, a)
neIndexedNe (MkNonEmpty x xs) = MkNonEmpty (0, x) (map (\(j, y) => (S j, y)) (indexed xs))

-- A side's attribute terms, each with its heading position and type, or each unknown one refused at its term.
plainColumns : QualName -> RelationDesc -> JsonPath -> NonEmpty String -> Verdict (NonEmpty SideColumn)
plainColumns rel r p as =
  let positions = map (\(j, (n, t)) => (n, (the Bits32 (cast j), t))) (indexed (headingIn r)) in
  allAccepted (neMap (\(j, a) => case lookupAssoc a positions of
                         Found (k, t) => Accepted (MkSideColumn a k t)
                         Missing => declinedAt (p ++ [AtKey "terms", AtIndex j]) (UnknownAttribute rel a NoNearest))
                     (neIndexedNe as))

-- A side: its relation, then its selection (Side), then its terms (attributes here, overlap terms by Temporal).
sideCheck : List (Nat, SchemaDesc) -> JsonPath -> SideDesc -> SideCheck
sideCheck layers p s = case relationIn layers s.relation.text of
  Missing => SideRefused [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation s.relation.text NoNearest)]
  Found (rel, r) =>
    let rows = case s.whereConjuncts of
                 [] => Accepted AllRows
                 (c :: cs) => case checkSelection rel r (p ++ [AtKey "where"]) (MkNonEmpty c cs) of
                   Accepted sel => Accepted (SelectedRows sel)
                   Declined rs => Declined rs
    in case rows of
         Declined rs => SideRefused (neToList rs)
         Accepted rows' => case attributeTerms s.terms of
           Found as => case plainColumns rel r p as of
             Accepted cols => SideOk (MkResolvedSide rel r cols rows' AttributesOnly)
             Declined rs => SideRefused (neToList rs)
           Missing => case checkTemporalTerms rel r (p ++ [AtKey "terms"]) s.terms of
             Accepted t => SideOk (MkResolvedSide rel r (sideColumns t) rows' (WithOverlap t))
             Declined rs => SideRefused (neToList rs)

-- An attribute a tuple constraint's predicate reads: one its row holds.
rowAttribute : QualName -> List String -> JsonPath -> Name -> List Refusal
rowAttribute rel hd p a = if elem a.text hd then [] else [refuseAt (p ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]

-- The relation a source reads, by name (`self` is the constraint's own relation).
sourceName : QualName -> SourceDesc -> String
sourceName _ (SourceRelation n) = n.text
sourceName _ (SourceQuery n _) = n.text
sourceName _ (SourceRelationParam n) = n.text
sourceName rel SourceSelf = rel.name
sourceName _ (SourceCall n _) = n.text

-- A tuple constraint's predicate is a table CHECK: every term it reads is an attribute of its own row, a literal, or
-- a built-in function of those (Build refuses a stable one once the terms are typed). Each other term is refused at
-- its node, naming what it reads; an attribute the row does not hold is refused as unknown.
mutual
  rowLocalRefusals : (constraint : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
                  -> List Refusal
  rowLocalRefusals c rel hd p (ExprField a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprRow a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprLiteral _) = []
  rowLocalRefusals c rel hd p (ExprParam _) = [refuseAt p (TupleNotRowLocal c ReadsParameter)]
  rowLocalRefusals c rel hd p (ExprClaim _ _) = [refuseAt p (TupleNotRowLocal c ReadsClaim)]
  rowLocalRefusals c rel hd p ExprTransactionTime = [refuseAt p (TupleNotRowLocal c ReadsTransactionTime)]
  rowLocalRefusals c rel hd p (ExprAttribute _ _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p (ExprOuter _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p ExprValue = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprInput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprOutput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p ExprElement = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprElementAttribute _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprCall f _) = [refuseAt p (TupleNotRowLocal c (CallsFunction f.text))]
  rowLocalRefusals c rel hd p (ExprSemijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprAntijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprCompute _ args) = rowLocalList c rel hd (p ++ [AtKey "args"]) 0 args
  rowLocalRefusals c rel hd p (ExprCompare _ l r) =
    rowLocalRefusals c rel hd (p ++ [AtKey "left"]) l ++ rowLocalRefusals c rel hd (p ++ [AtKey "right"]) r
  rowLocalRefusals c rel hd p (ExprAnd (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprOr (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprNot x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCond x a b) =
    rowLocalRefusals c rel hd (p ++ [AtKey "pred"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenTrue"]) a
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenFalse"]) b
  rowLocalRefusals c rel hd p (ExprBetween x lo hi) =
    rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "low"]) lo
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "high"]) hi
  rowLocalRefusals c rel hd p (ExprIn x _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCast _ x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprConstantAt _ _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprConstantHas _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprSumTag x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumAttribute x _ _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumMake _ _ args) = rowLocalArgs c rel hd (p ++ [AtKey "attributes"]) 0 args
  rowLocalRefusals c rel hd p (ExprCases x (MkNonEmpty a as)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "subject"]) x ++ rowLocalArm c rel hd (p ++ [AtKey "arms"]) 0 a
      ++ rowLocalArms c rel hd (p ++ [AtKey "arms"]) 1 as

  rowLocalList : QualName -> QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  rowLocalList _ _ _ _ _ [] = []
  rowLocalList c rel hd p i (x :: xs) = rowLocalRefusals c rel hd (p ++ [AtIndex i]) x ++ rowLocalList c rel hd p (S i) xs

  rowLocalArgs : QualName -> QualName -> List String -> JsonPath -> Nat -> List ArgumentDesc -> List Refusal
  rowLocalArgs _ _ _ _ _ [] = []
  rowLocalArgs c rel hd p i (MkArgument _ v :: xs) =
    rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v ++ rowLocalArgs c rel hd p (S i) xs

  rowLocalArms : QualName -> QualName -> List String -> JsonPath -> Nat -> List CaseArmDesc -> List Refusal
  rowLocalArms _ _ _ _ _ [] = []
  rowLocalArms c rel hd p i (x :: xs) = rowLocalArm c rel hd p i x ++ rowLocalArms c rel hd p (S i) xs

  rowLocalArm : QualName -> QualName -> List String -> JsonPath -> Nat -> CaseArmDesc -> List Refusal
  rowLocalArm c rel hd p i (MkCaseArm _ v) = rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v

-- An insert-only base relation: an inclusion dependency between two is a native FOREIGN KEY PostgreSQL checks itself.
insertOnlyBase : RelationDesc -> Bool
insertOnlyBase r = case r.definition of
  DefinitionBase WriteInsertOnly _ => True
  _ => False

-- A refinement type of no predicate as its base (its values are its base's), a predicated one itself (its values are
-- fewer: never read as its base), any other type itself.
unrefined : List RefinementDesc -> TypeDesc -> TypeDesc
unrefined rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => case r.check of
    CheckNone => r.base
    CheckPredicate _ => TypeRefinement n
  Missing => TypeRefinement n
unrefined _ t = t

-- A text's patterns as IR with a superset of its byte bound (n bytes are at most n code points), or Missing when a
-- pattern is refused. No pattern and no bound: the search language of every text, Eps's.
leftLanguage : List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
leftLanguage pats bound = case parsedPatterns pats of
  Missing => Missing
  Found ps =>
    let byteBound = case bound of
          BytesAtMost n => [seqOf [Bol, repeatOf (Chars textUniverse) 0 (UpTo (countOf n.value)), Eol]]
          BytesUnbounded => case patternsBound pats of
            PatternsAtMost m => [seqOf [Bol, repeatOf (Chars textUniverse) 0 (UpTo (countOf (cast m))), Eol]]
            _ => []
    in Found (case ps ++ byteBound of { [] => [Eps]; xs => xs })

-- Whether every value of the first type is a value of the second: equal types; an enumeration's subset inside its
-- superset (by injection); a natural inside int8; a text whose language (its patterns and byte bound) lies inside the
-- other's.
export
typeWithin : List RefinementDesc -> TypeDesc -> TypeDesc -> Bool
typeWithin rs f t =
  if typeEq f t then True
  else case (unrefined rs f, unrefined rs t) of
    (TypeEnum a sa, TypeEnum b sb) => andB (a.text == b.text) (subsetWithin sa sb)
    -- a natural is an int8 of at least 0
    (TypeScalar ScalarNatural, TypeScalar ScalarInt8) => True
    (TypeText fps fb, TypeText tps tb) => case leftLanguage fps fb of
      Missing => False
      Found ls => andB (boundWithin fps fb tb) (all (\q => case parseRegex q.flags q.source of
                                                       ParsedRegex r => case intersectionWithin ls r of { Included => True; _ => False }
                                                       RefusedPattern _ => False) tps)
    (f', t') => typeEq f' t'
  where
    subsetWithin : EnumSubsetDesc -> EnumSubsetDesc -> Bool
    subsetWithin _ SubsetEvery = True
    subsetWithin (SubsetSome xs) (SubsetSome ys) = all (\x => elem x.text (map (.text) (neToList ys))) (neToList xs)
    subsetWithin SubsetEvery (SubsetSome _) = False

    boundWithin : List PatternDesc -> ByteBoundDesc -> ByteBoundDesc -> Bool
    boundWithin _ _ BytesUnbounded = True
    boundWithin _ (BytesAtMost n) (BytesAtMost m) = n.value <= m.value
    boundWithin pats BytesUnbounded (BytesAtMost m) = case patternsBound pats of
      PatternsAtMost k => cast k <= m.value
      _ => False

||| When an inclusion dependency is enforced: by a native FOREIGN KEY at each statement, or by a set-wise check at
||| commit.
public export
data InclusionEnforcement = Immediate | AtCommit

||| What an inclusion dependency does to the tuples it names when their referenced tuple goes.
public export
data InclusionAction = RestrictChildren | CascadeChildren

||| An admitted inclusion dependency, its sides resolved once, where they are checked: each child attribute's position
||| (in its relation's declared attribute order, columnNamesOf's) paired with the parent attribute's it lands on, in the
||| constraint's declared order, repeats kept.
public export
record ResolvedInclusion where
  constructor MkResolvedInclusion
  path : DeclPath
  child : QualName
  parent : QualName
  pairs : NonEmpty (Bits32, Bits32)
  ||| The same pairs by attribute name, as the error channel and the DDL print them.
  columns : NonEmpty (String, String)
  enforcement : InclusionEnforcement
  action : InclusionAction

-- Pairs two sides of the same length (checked before), the shorter's length otherwise.
zipNe : NonEmpty a -> NonEmpty b -> NonEmpty (a, b)
zipNe (MkNonEmpty a as) (MkNonEmpty b bs) = MkNonEmpty (a, b) (zip as bs)

-- A constraint's check: its refusals, or the inclusion dependency it admits.
||| A tuple constraint the checker admitted: its declaration, the base relation it constrains, where it stands, and its
||| predicate (every term of it its row's, checked by rowLocalRefusals; Logical.Build types it).
public export
record ResolvedTuple where
  constructor MkResolvedTuple
  tuplePath : DeclPath
  tupleRel : QualName
  tupleAt : JsonPath
  tuplePredicate : ExprDesc

data ConstraintCheck
  = ConstraintRefused (List Refusal)
  | InclusionAdmitted ResolvedInclusion
  | TupleAdmitted ResolvedTuple
  | KeyAdmitted DeclaredKey
  | SetWiseAdmitted SetWiseInclusion
  | DerivedTupleAdmitted (DeclPath, DerivedTuple)

constraintRefusalsOf : ConstraintCheck -> List Refusal
constraintRefusalsOf (ConstraintRefused rs) = rs
constraintRefusalsOf _ = []

admittedOf : ConstraintCheck -> List ResolvedInclusion
admittedOf (InclusionAdmitted i) = [i]
admittedOf _ = []

tupleOf : ConstraintCheck -> List ResolvedTuple
tupleOf (TupleAdmitted t) = [t]
tupleOf _ = []

declaredKeyOf : ConstraintCheck -> List DeclaredKey
declaredKeyOf (KeyAdmitted k) = [k]
declaredKeyOf _ = []

setWiseOf : ConstraintCheck -> List SetWiseInclusion
setWiseOf (SetWiseAdmitted i) = [i]
setWiseOf _ = []

derivedTupleOf : ConstraintCheck -> List (DeclPath, DerivedTuple)
derivedTupleOf (DerivedTupleAdmitted t) = [t]
derivedTupleOf _ = []

fromVerdict : (a -> ConstraintCheck) -> Verdict a -> ConstraintCheck
fromVerdict f (Accepted x) = f x
fromVerdict _ (Declined rs) = ConstraintRefused (neToList rs)

-- A constraint's path, by its layer and name.
constraintPath : SchemaName -> ConstraintDesc -> DeclPath
constraintPath l k = MkDeclPath DeclConstraint (MkQualName l k.name.text)

-- A declared key constraint: its side, then Keys.
checkKeyConstraint : List (Nat, SchemaDesc) -> List RefinementDesc -> SchemaName -> JsonPath -> ConstraintDesc -> SideDesc
                  -> ConstraintCheck
checkKeyConstraint layers refs l p k s =
  let rp = p ++ [AtKey "rule"] in
  case sideCheck layers (rp ++ [AtKey "side"]) s of
    SideRefused rs => ConstraintRefused rs
    SideOk side => fromVerdict KeyAdmitted (declaredKey (constraintPath l k) refs rp side)

||| An inclusion dependency's two sides agree: as many attributes, and each child attribute's values within its parent
||| attribute's type. Every inclusion is held to it before it is routed (a native FOREIGN KEY or SetWise), so no
||| set-wise check ever compares sides of other arities or types. Its refusals, at the rule's node.
export
sidesAlignRefusals : List RefinementDesc -> (rule : JsonPath) -> ResolvedSide -> ResolvedSide -> List Refusal
sidesAlignRefusals refs rp f t =
  let fas = map (.attribute) (neToList f.columns)
      fts = map (.type) (neToList f.columns)
      tts = map (.type) (neToList t.columns)
  in if length fts /= length tts
       then [refuseAt rp (InclusionDependencyArity (length fts) (length tts))]
       else concatMap (\(fa, (ft, tt)) => if typeWithin refs ft tt then [] else [refuseAt rp (InclusionDependencyTypes f.relation t.relation fa)])
                      (zip fas (zip fts tts))

-- An inclusion dependency between two plain sides of insert-only base relations, its sides aligned: a native FOREIGN
-- KEY when its target is a key (Inclusion.inclusionTarget), else checked at commit by probing an index leading with
-- its target attributes.
nativeInclusion : List RefinementDesc -> List DeclaredKey -> DeclPath -> JsonPath -> ResolvedSide -> ResolvedSide
               -> (aligned : List Refusal) -> ConstraintCheck
nativeInclusion refs keys path rp f t aligned =
  let tts = map (.type) (neToList t.columns)
      onKey = case inclusionTarget keys t of
                TargetPrimaryKey => True
                TargetDeclaredKey _ => True
                TargetUnkeyed => False
      fr = f.relation
      tr = t.relation
      -- sides of other arities say nothing of the target's index; sides of one arity refuse every type and the index
      unindexed = if orB (neLength f.columns /= neLength t.columns) (orB onKey (probeIndexFits refs tts)) then []
                  else [refuseAt (rp ++ [AtKey "to"]) (InclusionDependencyUnindexed fr tr)]
  in
  case aligned ++ unindexed of
    [] => InclusionAdmitted (MkResolvedInclusion path fr tr
                               (zipNe (neMap (.position) f.columns) (neMap (.position) t.columns))
                               (zipNe (neMap (.attribute) f.columns) (neMap (.attribute) t.columns))
                               (if onKey then Immediate else AtCommit) RestrictChildren)
    rs => ConstraintRefused rs

-- Every constraint but a declared key (checkKeyConstraint), given every admitted declared key.
checkConstraint : List (Nat, SchemaDesc) -> List RefinementDesc -> List DeclaredKey -> SchemaName -> JsonPath
               -> ConstraintDesc -> ConstraintCheck
checkConstraint layers refs keys l p k =
  let rp = p ++ [AtKey "rule"] in
  case k.rule of
    RuleKey s => checkKeyConstraint layers refs l p k s
    RuleInclusion f t => case (sideCheck layers (rp ++ [AtKey "from"]) f, sideCheck layers (rp ++ [AtKey "to"]) t) of
      (SideOk fs, SideOk ts) =>
        let aligned = sidesAlignRefusals refs rp fs ts in
        if andB (andB (plainSide fs) (insertOnlyBase fs.desc)) (andB (plainSide ts) (insertOnlyBase ts.desc))
          then nativeInclusion refs keys (constraintPath l k) rp fs ts aligned
          else case aligned of
            [] => fromVerdict SetWiseAdmitted (checkSetWise (constraintPath l k) refs rp fs ts)
            rs => ConstraintRefused rs
      (x, y) => ConstraintRefused (sideRefusals x ++ sideRefusals y)
    RuleTuple r pr => case relationIn layers r.text of
      Missing => ConstraintRefused [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionDerived _ _ =>
          fromVerdict (\t => DerivedTupleAdmitted (constraintPath l k, t))
            (checkDerivedTuple (constraintPath l k) rel rd rp (rp ++ [AtKey "relation"]) pr)
        DefinitionBase _ _ =>
          let c = MkQualName l k.name.text in
          case rowLocalRefusals c rel (map fst (headingIn rd)) (rp ++ [AtKey "predicate"]) pr of
            [] => TupleAdmitted (MkResolvedTuple (MkDeclPath DeclConstraint c) rel p pr)
            rs => ConstraintRefused rs
    RuleDenial _ => ConstraintRefused [refuseAt rp (NotImplemented "denial constraint")]
    _ => ConstraintRefused [refuseAt rp (NotImplemented "a constraint other than a key or an inclusion dependency")]
  where
    sideRefusals : SideCheck -> List Refusal
    sideRefusals (SideRefused rs) = rs
    sideRefusals _ = []

-- A description's constraints, in order: its declared keys first decided (Keys), then every other constraint given
-- the admitted ones.
data Pass = KeyDecided ConstraintCheck | Pending SchemaName JsonPath ConstraintDesc

checkConstraints : List (Nat, SchemaDesc) -> List RefinementDesc -> List ConstraintCheck
checkConstraints layers refs =
  let firstPass = concatMap (\(i, s) => map (\(j, k) =>
                      let l = MkSchemaName s.name.text
                          p = layerPath i ++ [AtKey "constraints", AtIndex j]
                      in case k.rule of
                           RuleKey side => KeyDecided (checkKeyConstraint layers refs l p k side)
                           _ => Pending l p k) (indexed s.constraints)) layers
      keys = concatMap (\x => case x of { KeyDecided c => declaredKeyOf c; Pending _ _ _ => [] }) firstPass
  in map (\x => case x of
             KeyDecided c => c
             Pending l p k => checkConstraint layers refs keys l p k) firstPass

--------------------------------------------------------------------------------
-- The checked schema
--------------------------------------------------------------------------------

||| A relation's key, its attributes by position in the relation's declared attribute order (columnNamesOf's), in the
||| key's order.
public export
record ResolvedKey where
  constructor MkResolvedKey
  keyPath : DeclPath
  keyRelation : QualName
  keyColumns : NonEmpty Bits32

-- Every element found, or Missing.
foundAll : List (Lookup a) -> Lookup (List a)
foundAll [] = Found []
foundAll (Found x :: rest) = case foundAll rest of { Found xs => Found (x :: xs); Missing => Missing }
foundAll (Missing :: _) = Missing

-- A relation's primary key by heading position. Missing is the checker's own bug: relationRefusals refuses a key
-- attribute its heading lacks, so an admitted schema resolves every key.
resolveKey : QualName -> RelationDesc -> Outcome ResolvedKey
resolveKey q r =
  let positions = map (\(j, (n, _)) => (n, the Bits32 (cast j))) (indexed (headingIn r))
  in case r.key of
       MkNonEmpty k ks => case (lookupAssoc k.text positions, foundAll (map (\x => lookupAssoc x.text positions) ks)) of
         (Found c, Found cs) => Done (MkResolvedKey (MkDeclPath DeclRelation q) q (MkNonEmpty c cs))
         _ => Internal (MkIce ("checkSchema admitted a key of \{q.schema.schemaText}.\{q.name} its heading lacks"))

-- Every relation's resolved key, in declaration order.
resolveKeys : List (Nat, SchemaDesc) -> Outcome (List ResolvedKey)
resolveKeys layers = go (concatMap (\(_, s) => map (\r => (MkQualName (MkSchemaName s.name.text) r.name.text, r)) s.relations) layers)
  where
    go : List (QualName, RelationDesc) -> Outcome (List ResolvedKey)
    go [] = Done []
    go ((q, r) :: rest) = andThen (resolveKey q r) (\k => andThen (go rest) (\ks => Done (k :: ks)))

||| A description whose schema obligations hold: built only by checkSchema.
export
record CheckedSchema where
  constructor MkCheckedSchema
  desc : SemanticDesc
  declared : Declarations
  inclusions : List ResolvedInclusion
  keys : List ResolvedKey
  tuples : List ResolvedTuple
  -- What each feature module accepted, stored by its node's identity, its shape the module's own.
  floatKeys : List FloatKeyColumn
  computed : List ((QualName, String), ComputedAttribute)
  positions : List ((QualName, String), PositionAttribute)
  derived : List (QualName, DerivedRelation)
  declaredKeyList : List DeclaredKey
  setWise : List SetWiseInclusion
  derivedTuples : List (DeclPath, DerivedTuple)
  refinementPredicates : List (QualName, RefinementPredicate)

export
checkedDesc : CheckedSchema -> SemanticDesc
checkedDesc = (.desc)

allLayers : SemanticDesc -> List (Nat, SchemaDesc)
allLayers d = neIndexed d.schemas

||| Every schema refusal of the description, or its checked schema.
export
checkSchema : SemanticDesc -> Outcome CheckedSchema
checkSchema d =
  let layers = allLayers d
      (ds, duplicates) = foldl declareLayer (emptyMap, []) layers
      rs = concatMap (\(_, s) => s.refinements) layers
      groups = concatMap (\(_, s) => s.lockGroups) layers
      relations = concatMap (\(i, s) => map (\(j, r) =>
                    relationCheck ds rs groups s.constraints (MkSchemaName s.name.text) (layerPath i ++ [AtKey "relations", AtIndex j]) r)
                    (indexed s.relations)) layers
      predicates = concatMap (\(i, s) => concatMap (\(j, r) => case r.check of
                     CheckNone => []
                     CheckPredicate e =>
                       let q = MkQualName (MkSchemaName s.name.text) r.name.text in
                       [(q, checkRefinementPredicate q r (layerPath i ++ [AtKey "refinements", AtIndex j, AtKey "check"]) e)])
                     (indexed s.refinements)) layers
      constraints = checkConstraints layers rs
      refusals =
        reverse duplicates
        ++ nameRefusals d layers
        ++ concatMap (.refusals) relations
        ++ concatMap (\(i, s) => concatMap (\(j, r) =>
             typeRefusals ds (layerPath i ++ [AtKey "refinements", AtIndex j, AtKey "base"]) r.base)
             (indexed s.refinements)) layers
        ++ concatMap (\(_, v) => verdictRefusals v) predicates
        ++ concatMap (\(i, s) => map (\(j, _) =>
             refuseAt (layerPath i ++ [AtKey "sums", AtIndex j]) (NotImplemented "a sum type")) (indexed s.sums)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, g) => concatMap (\(k, a) =>
             typeRefusals ds (layerPath i ++ [AtKey "lockGroups", AtIndex j, AtKey "key", AtIndex k, AtKey "type"]) a.type)
             (neIndexed g.key)) (indexed s.lockGroups)) layers
        ++ concatMap (\(i, s) => map (\(j, _) =>
             refuseAt (layerPath i ++ [AtKey "claims", AtIndex j]) (NotImplemented "a claims declaration")) (indexed s.claims)) layers
        ++ concatMap constraintRefusalsOf constraints
  in case refusals of
       [] => andThen (resolveKeys layers) (\ks => Done (MkCheckedSchema d ds (concatMap admittedOf constraints) ks
                                                          (concatMap tupleOf constraints)
                                                          (concatMap (.floatKeys) relations)
                                                          (concatMap (.computed) relations)
                                                          (concatMap (.positions) relations)
                                                          (concatMap (.derived) relations)
                                                          (concatMap declaredKeyOf constraints)
                                                          (concatMap setWiseOf constraints)
                                                          (concatMap derivedTupleOf constraints)
                                                          (concatMap (\(q, v) => map (\x => (q, x)) (acceptedOf v)) predicates)))
       (x :: xs) => Refused (MkNonEmpty x xs)

||| Every key column over a float KeySize admitted.
export
floatKeyColumns : CheckedSchema -> List FloatKeyColumn
floatKeyColumns c = c.floatKeys

||| Every computed attribute Computed admitted, by relation and attribute.
export
computedAttributes : CheckedSchema -> List ((QualName, String), ComputedAttribute)
computedAttributes c = c.computed

||| Every position attribute Position admitted, by relation and attribute.
export
positionAttributes : CheckedSchema -> List ((QualName, String), PositionAttribute)
positionAttributes c = c.positions

||| Every derived relation Derived admitted, by its name.
export
derivedRelations : CheckedSchema -> List (QualName, DerivedRelation)
derivedRelations c = c.derived

||| Every declared key Keys admitted, in declaration order.
export
declaredKeys : CheckedSchema -> List DeclaredKey
declaredKeys c = c.declaredKeyList

||| Every set-wise inclusion dependency SetWise admitted, in declaration order.
export
setWiseInclusions : CheckedSchema -> List SetWiseInclusion
setWiseInclusions c = c.setWise

||| Every tuple constraint over a derived relation TupleConstraint admitted, by its constraint's path.
export
derivedTuples : CheckedSchema -> List (DeclPath, DerivedTuple)
derivedTuples c = c.derivedTuples

||| Every refinement predicate Refinement admitted, by its refinement type's name.
export
refinementPredicates : CheckedSchema -> List (QualName, RefinementPredicate)
refinementPredicates c = c.refinementPredicates

relationOf : CheckedSchema -> QualName -> Lookup RelationDesc
relationOf c q = firstFound (\s => if s.name.text == q.schema.schemaText
                                      then findFirst (\r => r.name.text == q.name) s.relations
                                      else Missing) (neToList c.desc.schemas)

||| A relation's columns in heading order (the canonical order of its attributes).
export
columnNamesOf : CheckedSchema -> QualName -> List String
columnNamesOf c q = case relationOf c q of
  Found r => case r.definition of
    DefinitionBase _ attrs => map (.name.text) (neToList attrs)
    DefinitionDerived heading _ => map (.name.text) (neToList heading)
  Missing => []

||| Whether a relation's rows are taken by a lock group, by the key columns its key leads with.
public export
data LockGroupKey : Type where
  InLockGroup : (cols : List String) -> LockGroupKey
  NoLockGroup : LockGroupKey

export
lockGroupKeyOf : CheckedSchema -> QualName -> LockGroupKey
lockGroupKeyOf c q = case relationOf c q of
  Found r => case r.definition of
    DefinitionBase (WriteMutable g) _ =>
      case firstFound (\s => findFirst (\l => l.name.text == g.text) s.lockGroups) (neToList c.desc.schemas) of
        Found l => InLockGroup (map (.name.text) (neToList l.key))
        Missing => NoLockGroup
    _ => NoLockGroup
  Missing => NoLockGroup

||| A relation by its name (names are unique across layers within their namespace), with its qualified name.
export
relationNamed : CheckedSchema -> String -> Lookup (QualName, RelationDesc)
relationNamed c n =
  firstFound (\s => case findFirst (\r => r.name.text == n) s.relations of
                      Found r => Found (MkQualName (MkSchemaName s.name.text) n, r)
                      Missing => Missing) (neToList c.desc.schemas)

||| A relation's attributes, by name and type, in heading order.
export
headingOf : RelationDesc -> List (String, TypeDesc)
headingOf r = case r.definition of
  DefinitionBase _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived heading _ => map (\a => (a.name.text, a.type)) (neToList heading)

||| A named declaration's path under the description, including a layer's own path.
export
declarationPath : CheckedSchema -> DeclKind -> String -> Lookup JsonPath
declarationPath c k n = lookupDecl k n c.declared

||| Whether a declaration of the kind and name stands in the schema.
export
isDeclared : CheckedSchema -> DeclKind -> String -> Bool
isDeclared c k n = isFound (declarationPath c k n)

||| A constraint as a relation's error channel reads it (this slice: keys and inclusion dependencies).
public export
data SchemaConstraint : Type where
  KeyOf : (constraint : DeclPath) -> (cols : List String) -> SchemaConstraint
  InclusionOut : (constraint : DeclPath) -> (parent : QualName) -> (pairs : List (String, String)) -> SchemaConstraint
  InclusionIn : (constraint : DeclPath) -> (child : QualName) -> (pairs : List (String, String)) -> InclusionAction -> SchemaConstraint
  DenseSequenceOf : (constraint : DeclPath) -> (groupCols : List String) -> SchemaConstraint
  TupleOf : (constraint : DeclPath) -> SchemaConstraint

||| Every admitted inclusion dependency, its sides resolved, in declaration order.
export
resolvedInclusions : CheckedSchema -> List ResolvedInclusion
resolvedInclusions c = c.inclusions

||| A relation's keys, its primary key first. Missing: no relation of that name.
export
resolvedKeys : CheckedSchema -> QualName -> Lookup (NonEmpty ResolvedKey)
resolvedKeys c q = case findFirst (\k => k.keyRelation == q) c.keys of
  Found k => Found (MkNonEmpty k [])
  Missing => Missing

||| Every tuple constraint the checker admitted, in declaration order.
export
resolvedTuples : CheckedSchema -> List ResolvedTuple
resolvedTuples c = c.tuples

||| A relation's constraints: its primary key, its declared keys, and the inclusion dependencies out of and into it.
export
relationConstraints : CheckedSchema -> QualName -> List SchemaConstraint
relationConstraints c q = case relationOf c q of
  Found r => KeyOf (MkDeclPath DeclRelation q) (map (.text) (neToList r.key)) :: concatMap side c.inclusions
               ++ map (\t => TupleOf t.tuplePath) (filter (\t => t.tupleRel == q) c.tuples)
  Missing => []
  where
    side : ResolvedInclusion -> List SchemaConstraint
    side i = (if i.child == q then [InclusionOut i.path i.parent (neToList i.columns)] else [])
             ++ (if i.parent == q then [InclusionIn i.path i.child (map (\(a, b) => (b, a)) (neToList i.columns)) i.action] else [])

-- The computed attribute Computed admitted for a relation's attribute.
computedOf : CheckedSchema -> QualName -> String -> Lookup ComputedAttribute
computedOf c q a = lookupBy (\(k, _) => andB (fst k == q) (snd k == a)) c.computed
  where
    lookupBy : (((QualName, String), ComputedAttribute) -> Bool) -> List ((QualName, String), ComputedAttribute)
            -> Lookup ComputedAttribute
    lookupBy f xs = case findFirst f xs of { Found (_, x) => Found x; Missing => Missing }

||| Whether a column is a computed SHA-256 over injectively framed columns (Computed.digestOf).
export
digestSources : CheckedSchema -> QualName -> String -> DigestSources
digestSources c q a = case computedOf c q a of
  Found x => digestOf x
  Missing => NotDigest

||| A type's refusals in the schema: its references resolved, its patterns in the grammar.
export
typeRefusalsIn : CheckedSchema -> JsonPath -> TypeDesc -> List Refusal
typeRefusalsIn c p t = typeRefusals c.declared p t

||| The declared row bounds of the schema's relation-returning functions, by name: the most rows a call returns.
export
record CallBounds where
  constructor MkCallBounds
  bounds : List (String, Nat)

||| Every declared function row bound. Desc v2's function declares none, so this is empty, and Check.Program refuses
||| every call (a function with no declared bound has no sound bound, so a call to it is refused, never admitted).
export
declaredCallBounds : CheckedSchema -> CallBounds
declaredCallBounds _ = MkCallBounds []

||| A function's declared row bound, by its name as a call spells it. Missing for an admitted call is the engine's own
||| bug: the checker refuses every call to a function that declares none.
export
callRowBound : CallBounds -> String -> Lookup Nat
callRowBound b n = lookupAssoc n b.bounds

||| An admitted inclusion dependency's enforcement, by its constraint's path: Immediate when its target attributes are the
||| target's primary key (a native FOREIGN KEY, NOT DEFERRABLE, C-DDL); AtCommit when they are not, checked by probing an
||| index that leads with them (FK option 1). Missing: no admitted inclusion dependency of that path.
export
inclusionEnforcementOf : CheckedSchema -> DeclPath -> Lookup InclusionEnforcement
inclusionEnforcementOf c k = case findFirst (\i => i.path == k) c.inclusions of
  Found i => Found i.enforcement
  Missing => Missing

||| A computed attribute's input attributes, by relation and attribute (Computed.inputsOf). Missing: not computed.
export
computedInputs : CheckedSchema -> QualName -> String -> Lookup (List String)
computedInputs c q a = case computedOf c q a of
  Found x => Found (inputsOf x)
  Missing => Missing

||| What bounds a column's value in UTF-8 bytes: not a text, a text of at most n bytes (stated, or proved by its
||| patterns), or a text of no byte bound (exactly what key sizing refuses as UnboundedKeyText).
public export
data TextBound = NotText | BytesAtMostOf Nat | NoByteBound

-- A type's text bound, a refinement type by its base.
baseTextBound : TypeDesc -> TextBound
baseTextBound (TypeText _ (BytesAtMost n)) = BytesAtMostOf (cast n.value)
baseTextBound (TypeText patterns BytesUnbounded) = case patternsBound patterns of
  PatternsAtMost m => BytesAtMostOf m
  PatternsUnbounded => NoByteBound
  PatternsRefused => NoByteBound
baseTextBound _ = NotText

textBoundOfType : List RefinementDesc -> TypeDesc -> TextBound
textBoundOfType rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => baseTextBound r.base
  Missing => NotText
textBoundOfType _ t = baseTextBound t

||| A column's text bound, by relation and attribute. Missing: no such column.
export
textBoundOf : CheckedSchema -> QualName -> String -> Lookup TextBound
textBoundOf c q a = case relationOf c q of
  Found r => case lookupAssoc a (headingOf r) of
    Found t => Found (textBoundOfType (concatMap (.refinements) (neToList c.desc.schemas)) t)
    Missing => Missing
  Missing => Missing
