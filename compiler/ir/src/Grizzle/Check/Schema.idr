||| The schema checker: a description's declarations resolved and its schema obligations decided, every refusal
||| gathered, each at its node's path under `description`.
|||
||| This is the first slice (the generate spine's): declarations unique in their namespace, type references resolved,
||| attributes unique, keys over known attributes within PostgreSQL's 32 columns and its btree index entry, a key text
||| bounded, a mutable relation's key led by its lock group's key, and every pattern in grizzle's grammar. What it does
||| not decide yet it refuses as NotImplemented at the node (a key over a range, vector, search document, set or sum
||| type), and it claims nothing it has not decided.
module Grizzle.Check.Schema

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Regex.Product
import Grizzle.Scalar.Registry

%default total

--------------------------------------------------------------------------------
-- Paths and refusals
--------------------------------------------------------------------------------

refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k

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

||| One declaration: its kind, its qualified name and where it stands.
record Declared where
  constructor MkDeclared
  kind : DeclKind
  name : QualName
  path : JsonPath

declarationsOf : Nat -> SchemaDesc -> List Declared
declarationsOf i s =
  let layer = MkSchemaName s.name.text
      at : String -> Nat -> JsonPath
      at member j = layerPath i ++ [AtKey member, AtIndex j]
      decl : DeclKind -> String -> (Nat, Name) -> Declared
      decl k member (j, n) = MkDeclared k (MkQualName layer n.text) (at member j)
  in map (decl DeclRefinement "refinements") (map (\(j, d) => (j, d.name)) (indexed s.refinements))
     ++ map (decl DeclEnumeration "enumerations") (map (\(j, d) => (j, d.name)) (indexed s.enumerations))
     ++ map (decl DeclSum "sums") (map (\(j, d) => (j, d.name)) (indexed s.sums))
     ++ map (decl DeclRelation "relations") (map (\(j, d) => (j, d.name)) (indexed s.relations))
     ++ map (decl DeclLockGroup "lockGroups") (map (\(j, d) => (j, d.name)) (indexed s.lockGroups))
     ++ map (decl DeclQuery "queries") (map (\(j, d) => (j, d.name)) (indexed s.queries))
     ++ map (decl DeclUpdateProgram "updatePrograms") (map (\(j, d) => (j, d.name)) (indexed s.updatePrograms))
     ++ map (decl DeclConstraint "constraints") (map (\(j, d) => (j, d.name)) (indexed s.constraints))
     ++ map (decl DeclClaims "claims") (map (\(j, d) => (j, d.name)) (indexed s.claims))

-- Each declaration a former one of its namespace already names, refused at the later one.
declaredTwice : List Declared -> List Refusal
declaredTwice ds = go [] ds
  where
    clash : Declared -> Declared -> Bool
    clash a b = andB (declNamespace a.kind == declNamespace b.kind) (a.name.name == b.name.name)

    go : List Declared -> List Declared -> List Refusal
    go _ [] = []
    go seen (d :: rest) = case findFirst (clash d) seen of
      Found first => refuseAt d.path (DeclaredTwice d.kind d.name first.name.schema) :: go seen rest
      Missing => go (d :: seen) rest

lookupDecl : DeclKind -> String -> List Declared -> Lookup Declared
lookupDecl k n = findFirst (\d => andB (d.kind == k) (d.name.name == n))

--------------------------------------------------------------------------------
-- Types: references and patterns
--------------------------------------------------------------------------------

mutual
  typeRefusals : List Declared -> JsonPath -> TypeDesc -> List Refusal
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

  known : List Declared -> JsonPath -> DeclKind -> Name -> List Refusal
  known ds p k n = case lookupDecl k n.text ds of
    Found _ => []
    Missing => [refuseAt p (UnknownDeclaration k n.text NoNearest)]

--------------------------------------------------------------------------------
-- Keys: their attributes and their btree index entry
--------------------------------------------------------------------------------

||| The most bytes a datum of a key column takes in an index entry, and its alignment: PostgreSQL's typlen and
||| typalign, a varlena counted with its 4-byte header at its longest, uncompressed.
||| A type's alignment (PostgreSQL's typalign): char, short, int or double.
data Align = Align1 | Align2 | Align4 | Align8

-- The most padding a datum of the alignment takes before it.
alignPad : Align -> Nat
alignPad Align1 = 0
alignPad Align2 = 1
alignPad Align4 = 3
alignPad Align8 = 7

data KeyDatum : Type where
  Datum : (bytes : Nat) -> Align -> KeyDatum
  ||| A text of no byte bound.
  UnboundedText : KeyDatum
  ||| A column the first slice does not size yet.
  Unsized : String -> KeyDatum
  ||| A type reference that resolves to nothing: typeRefusals refuses it, so sizing says nothing more.
  Unresolved : KeyDatum

||| The bound a text type's patterns alone give its values: the longest text all of them match (the product
||| automaton's, so two patterns unbounded alone may bound their intersection), none, or a refused pattern (refused at
||| its own node by typeRefusals).
public export
data PatternsBound : Type where
  PatternsAtMost : Nat -> PatternsBound
  PatternsUnbounded : PatternsBound
  PatternsRefused : PatternsBound

-- The parsed patterns, or Missing when one is refused.
parsedPatterns : List PatternDesc -> Lookup (List Regex)
parsedPatterns [] = Found []
parsedPatterns (pat :: rest) = case parseRegex pat.flags pat.source of
  RefusedPattern _ => Missing
  ParsedRegex r => case parsedPatterns rest of
    Found rs => Found (r :: rs)
    Missing => Missing

export
patternsBound : List PatternDesc -> PatternsBound
patternsBound [] = PatternsUnbounded
patternsBound pats = case parsedPatterns pats of
  Missing => PatternsRefused
  Found rs => case longestBytes rs of
    LongestAtMost n => PatternsAtMost n
    NoMember => PatternsAtMost 0
    NoLongest => PatternsUnbounded
    LongestUndecided => PatternsUnbounded

mutual
  plainDatum : TypeDesc -> KeyDatum
  plainDatum (TypeScalar k) = scalarDatum k
  plainDatum (TypeNumeric (PrecisionFixed p _)) = Datum (8 + 2 * (cast (p.value `div` 4) + 2)) Align4
  plainDatum (TypeNumeric PrecisionAny) = Unsized "a numeric of no precision"
  plainDatum (TypeNumeric PrecisionIntegral) = Unsized "an integral numeric"
  plainDatum (TypeText patterns bytes) = textDatum patterns bytes
  plainDatum (TypeRefinement _) = Unsized "a refinement type over a refinement type"
  plainDatum (TypeEnum _ _) = Datum 4 Align4
  plainDatum (TypeRange _) = Unsized "a range"
  plainDatum (TypeVector _) = Unsized "a vector"
  plainDatum (TypeBytea (BytesAtMost n) _) = Datum (4 + cast n.value) Align4
  plainDatum (TypeBytea BytesUnbounded _) = Unsized "a bytea of no byte bound"
  plainDatum (TypeSearch _) = Unsized "a text search document"
  plainDatum (TypeSum _) = Unsized "a sum type"
  plainDatum (TypeSet _) = Unsized "a set"

  scalarDatum : ScalarKind -> KeyDatum
  scalarDatum ScalarBool = Datum 1 Align1
  scalarDatum ScalarInt2 = Datum 2 Align2
  scalarDatum ScalarInt4 = Datum 4 Align4
  scalarDatum ScalarInt8 = Datum 8 Align8
  scalarDatum ScalarNatural = Datum 8 Align8
  scalarDatum ScalarFloat4 = Datum 4 Align4
  scalarDatum ScalarFloat8 = Datum 8 Align8
  scalarDatum ScalarMoney = Datum 8 Align8
  scalarDatum ScalarDate = Datum 4 Align4
  scalarDatum ScalarTimestamp = Datum 8 Align8
  scalarDatum ScalarUuid = Datum 16 Align1
  scalarDatum ScalarSha256 = Datum 36 Align4
  scalarDatum ScalarInet = Datum 23 Align4
  scalarDatum ScalarCidr = Datum 23 Align4

  -- A text: its stated bound, or the bound its patterns prove, with its varlena header.
  textDatum : List PatternDesc -> ByteBoundDesc -> KeyDatum
  textDatum _ (BytesAtMost n) = Datum (4 + cast n.value) Align4
  textDatum patterns BytesUnbounded = case patternsBound patterns of
    PatternsAtMost m => Datum (4 + m) Align4
    PatternsUnbounded => UnboundedText
    PatternsRefused => Unresolved


||| A refinement type's declaration by its name.
public export
refinementNamed : String -> List RefinementDesc -> Lookup RefinementDesc
refinementNamed _ [] = Missing
refinementNamed n (r :: rs) = if r.name.text == n then Found r else refinementNamed n rs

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

||| A Desc scalar kind's type.
export
scalarKindTy : ScalarKind -> ScalarTy
scalarKindTy ScalarBool = TyBool
scalarKindTy ScalarInt2 = TyInt2
scalarKindTy ScalarInt4 = TyInt4
scalarKindTy ScalarInt8 = TyInt8
scalarKindTy ScalarNatural = TyNatural
scalarKindTy ScalarFloat4 = TyFloat4
scalarKindTy ScalarFloat8 = TyFloat8
scalarKindTy ScalarMoney = TyMoney
scalarKindTy ScalarDate = TyDate
scalarKindTy ScalarTimestamp = TyTimestamp
scalarKindTy ScalarUuid = TyUuid
scalarKindTy ScalarSha256 = TySha256
scalarKindTy ScalarInet = TyInet
scalarKindTy ScalarCidr = TyCidr

-- A key column's datum: a refinement type's by its base.
keyDatum : List RefinementDesc -> TypeDesc -> KeyDatum
keyDatum rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => plainDatum r.base
  Missing => Unresolved
keyDatum _ t = plainDatum t

-- The name of the widest sized column.
widestName : List (Name, Nat, Align) -> String
widestName xs = go "" 0 xs
  where
    go : String -> Nat -> List (Name, Nat, Align) -> String
    go best _ [] = best
    go best w ((k, b, _) :: rest) = if b > w then go k.text b rest else go best w rest

-- A count as a Bits32, held at the greatest Bits32 past it (so a comparison with a limit stays right).
saturate : Nat -> Bits32
saturate n = let i = the Integer (cast n) in if i > 4294967295 then 4294967295 else fromInteger i

-- A float, or a refinement type over one.
isFloat : TypeDesc -> Bool
isFloat (TypeScalar ScalarFloat4) = True
isFloat (TypeScalar ScalarFloat8) = True
isFloat _ = False

isFloatBased : List RefinementDesc -> TypeDesc -> Bool
isFloatBased rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => isFloat r.base
  Missing => False
isFloatBased _ t = isFloat t

-- The entry's bytes in its worst column order: the 8-byte index tuple header, each datum after at most its
-- alignment's padding, the whole MAXALIGNed to 8.
entryBytes : List (Nat, Align) -> Nat
entryBytes cols =
  let raw = cast pgIndexTupleHeaderBytes + sum (map (\(b, a) => b + alignPad a) cols)
      r = (the Integer (cast raw)) `mod` 8
  in if r == 0 then raw else raw + cast (8 - r)

-- A relation's key refusals, over its declared attributes (a base relation's `attributes`, a derived one's `heading`:
-- the member names where they stand).
keyRefusals : List RefinementDesc -> QualName -> JsonPath -> String -> List AttributeDesc -> NonEmpty Name -> List Refusal
keyRefusals rs rel p member attrs key =
  -- Every refusal stands at an object: one attribute's at its declaration, the key's as a whole and an attribute the
  -- relation does not declare at the relation.
  let attrAt : Nat -> JsonPath
      attrAt i = p ++ [AtKey "definition", AtKey member, AtIndex i]
      found = map (\(j, k) => (j, k, findFirst (\(_, a) => a.name.text == k.text) (indexed attrs))) (neIndexed key)
      unknown = concatMap (\(j, k, l) => case l of
                  Found _ => []
                  Missing => [refuseAt p (UnknownAttribute rel k.text NoNearest)]) found
      repeated = concatMap (\(j, k, l) => case l of
                   Found (i, _) => if any (\x => x.text == k.text) (take j (neToList key))
                                     then [refuseAt (attrAt i) (KeyRepeatsAttribute rel k.text)] else []
                   Missing => []) found
      count = neLength key
      tooMany = case checkBool (pgIndexMaxKeys < saturate count) of
                  IsTrue past => [refuseAt p (KeyTooManyAttributes rel (saturate count) pgIndexMaxKeys past)]
                  IsFalse _ => []
      datums = concatMap (\(j, k, l) => case l of
                 Found (i, a) => if any (\x => x.text == k.text) (take j (neToList key)) then [] else [(i, k, keyDatum rs a.type)]
                 Missing => []) found
      floats = concatMap (\(j, k, l) => case l of
                 Found (i, a) => if andB (isFloatBased rs a.type) (not (any (\x => x.text == k.text) (take j (neToList key))))
                              then [refuseAt (attrAt i) (NotImplemented ("a key over the float " ++ k.text ++ " (-0 and 0 are one value of =)"))]
                              else []
                 Missing => []) found
      sizing = concatMap (\(i, k, d) => case d of
                 UnboundedText => [refuseAt (attrAt i) (UnboundedKeyText rel k.text)]
                 Unsized what => [refuseAt (attrAt i) (NotImplemented ("a key over " ++ what))]
                 Datum _ _ => []
                 Unresolved => []) datums
      sized = concatMap (\(_, k, d) => case d of { Datum b a => [(k, b, a)]; _ => [] }) datums
      bytes = entryBytes (map (\(_, b, a) => (b, a)) sized)
      tooWide = if null sizing
                  then (case checkBool (pgBtreeMaxItemBytes < saturate bytes) of
                          IsTrue past => [refuseAt p (KeyTooWide rel (widestName sized) (saturate bytes) pgBtreeMaxItemBytes past)]
                          IsFalse _ => [])
                  else []
  in unknown ++ repeated ++ tooMany ++ floats ++ sizing ++ tooWide

--------------------------------------------------------------------------------
-- Relations
--------------------------------------------------------------------------------

attributeRefusals : QualName -> JsonPath -> List BaseAttributeDesc -> List Refusal
attributeRefusals rel p attrs =
  concatMap (\(j, a) => if length (filter (\b => b.name.text == a.name.text) attrs) > 1
               then [refuseAt (p ++ [AtKey "definition", AtKey "attributes", AtIndex j]) (DuplicateAttribute rel a.name.text)]
               else []) (indexed attrs)

lockGroupRefusals : List Declared -> List LockGroupDesc -> QualName -> JsonPath -> NonEmpty Name -> Name -> List Refusal
lockGroupRefusals ds groups rel p key g =
  case findFirst (\l => l.name.text == g.text) groups of
    Missing => [refuseAt (p ++ [AtKey "definition", AtKey "writeMode"])
                         (UnknownDeclaration DeclLockGroup g.text NoNearest)]
    Found l =>
      let lead = map (.name.text) (neToList l.key)
          keyed = map (.text) (neToList key)
      in if isPrefixOf lead keyed then [] else [refuseAt p (KeyOutsideLockGroup rel g.text)]

--------------------------------------------------------------------------------
-- What a definition reads: the relations and queries its sources, semijoins and constant lookups name
--------------------------------------------------------------------------------

||| A definition a definition reads, by its namespace: a relation and a query of one name are two definitions.
public export
data DefRef = RefRelation String | RefQuery String

public export
Eq DefRef where
  RefRelation a == RefRelation b = a == b
  RefQuery a == RefQuery b = a == b
  _ == _ = False

mutual
  readsOfExpr : ExprDesc -> List DefRef
  readsOfExpr (ExprCompute _ args) = readsOfExprs args
  readsOfExpr (ExprCompare _ l r) = readsOfExpr l ++ readsOfExpr r
  readsOfExpr (ExprAnd (MkNonEmpty x xs)) = readsOfExpr x ++ readsOfExprs xs
  readsOfExpr (ExprOr (MkNonEmpty x xs)) = readsOfExpr x ++ readsOfExprs xs
  readsOfExpr (ExprNot x) = readsOfExpr x
  readsOfExpr (ExprCond x a b) = readsOfExpr x ++ readsOfExpr a ++ readsOfExpr b
  readsOfExpr (ExprBetween x a b) = readsOfExpr x ++ readsOfExpr a ++ readsOfExpr b
  readsOfExpr (ExprIn x _) = readsOfExpr x
  readsOfExpr (ExprCast _ x) = readsOfExpr x
  readsOfExpr (ExprSemijoin src bs) = readsOfSource src ++ readsOfBindings bs
  readsOfExpr (ExprAntijoin src bs) = readsOfSource src ++ readsOfBindings bs
  readsOfExpr (ExprCall _ args) = readsOfArgs args
  readsOfExpr (ExprConstantAt r _ (MkNonEmpty x xs)) = RefRelation r.text :: readsOfExpr x ++ readsOfExprs xs
  readsOfExpr (ExprConstantHas r (MkNonEmpty x xs)) = RefRelation r.text :: readsOfExpr x ++ readsOfExprs xs
  readsOfExpr (ExprSumTag x) = readsOfExpr x
  readsOfExpr (ExprSumAttribute x _ _) = readsOfExpr x
  readsOfExpr (ExprSumMake _ _ args) = readsOfArgs args
  readsOfExpr (ExprCases x (MkNonEmpty a as)) = readsOfExpr x ++ readsOfArm a ++ readsOfArms as
  readsOfExpr _ = []

  readsOfExprs : List ExprDesc -> List DefRef
  readsOfExprs [] = []
  readsOfExprs (x :: xs) = readsOfExpr x ++ readsOfExprs xs

  readsOfArgs : List ArgumentDesc -> List DefRef
  readsOfArgs [] = []
  readsOfArgs (MkArgument _ v :: xs) = readsOfExpr v ++ readsOfArgs xs

  readsOfBindings : List BindingDesc -> List DefRef
  readsOfBindings [] = []
  readsOfBindings (MkBinding _ v :: xs) = readsOfExpr v ++ readsOfBindings xs

  readsOfArm : CaseArmDesc -> List DefRef
  readsOfArm (MkCaseArm _ v) = readsOfExpr v

  readsOfArms : List CaseArmDesc -> List DefRef
  readsOfArms [] = []
  readsOfArms (a :: as) = readsOfArm a ++ readsOfArms as

  readsOfSource : SourceDesc -> List DefRef
  readsOfSource (SourceRelation n) = [RefRelation n.text]
  readsOfSource (SourceQuery n args) = RefQuery n.text :: readsOfArgs args
  readsOfSource (SourceCall _ args) = readsOfArgs args
  readsOfSource _ = []

readsOfHead : HeadDesc -> List DefRef
readsOfHead (HeadTerm v) = readsOfExpr v
readsOfHead HeadCount = []
readsOfHead (HeadAggregate _ v) = readsOfExpr v

readsOfRule : RuleDesc -> List DefRef
readsOfRule r = concatMap (\a => readsOfSource a.source ++ readsOfBindings a.bindings) r.atoms
                ++ readsOfExprs r.selection ++ concatMap (\p => readsOfHead p.head) (neToList r.projection)

readsOfRelExpr : RelationExprDesc -> List DefRef
readsOfRelExpr (RelRules arms) = concatMap readsOfRule (neToList arms)
readsOfRelExpr (RelValues _ _) = []
readsOfRelExpr (RelRecursive _ b i) = concatMap readsOfRule (neToList b) ++ concatMap readsOfRule (neToList i)
readsOfRelExpr (RelNest x _ _ c) = readsOfRelExpr x ++ readsOfRelExpr c
readsOfRelExpr (RelOrder x _) = readsOfRelExpr x
readsOfRelExpr (RelTake x _) = readsOfRelExpr x
readsOfRelExpr (RelNearest x _ _) = readsOfRelExpr x
readsOfRelExpr (RelPage x _ _) = readsOfRelExpr x

-- Every definition that can take part in a cycle: each derived relation and each query, with what it reads. A derived
-- relation reading itself by name is its own fixpoint, as storage orders it, and no edge here; a query has no such
-- fixpoint (its recursion is a recursive relation's `self`), so its every read is an edge.
definitionGraph : List (Nat, SchemaDesc) -> List (DefRef, List DefRef)
definitionGraph layers =
  concatMap (\(_, s) => concatMap (\r => case r.definition of
                 DefinitionDerived _ body => [(RefRelation r.name.text, filter (/= RefRelation r.name.text) (readsOfRelExpr body))]
                 DefinitionBase _ _ => []) s.relations
               ++ map (\q => (RefQuery q.name.text, readsOfRelExpr q.body)) s.queries) layers

||| Whether a definition reaches itself: a breadth-first walk bounded by the definitions' count, each round adding at
||| least one new definition or stopping. A definition only reaching a cycle is not in it.
export
inCycle : Eq a => List (a, List a) -> a -> Bool
inCycle g n = go (length g) (succs n) []
  where
    succs : a -> List a
    succs m = concatMap snd (filter (\(k, _) => k == m) g)
    go : Nat -> List a -> List a -> Bool
    go _ [] _ = False
    go Z _ _ = False
    go (S k) frontier seen =
      if elem n frontier then True
      else let seen' = seen ++ frontier
               next = filter (\m => not (elem m seen')) (concatMap succs frontier)
           in go k (nub next) seen'

-- A base relation attribute's type: a sum is admitted there (stored as its tag beside one relation per arm with fields,
-- NULL-free), wherever else a sum-typed value stays refused (typeRefusals).
attributeTypeRefusals : List Declared -> JsonPath -> TypeDesc -> List Refusal
attributeTypeRefusals ds p (TypeSum n) = known ds p DeclSum n
attributeTypeRefusals ds p t = typeRefusals ds p t

-- A sum type's declaration: each tag once, each arm's fields once each and of types that resolve (a sum nested in an
-- arm is refused as a sum-typed value), and no arm predicate yet.
sumRefusals : List Declared -> SchemaName -> JsonPath -> SumTypeDesc -> List Refusal
sumRefusals ds layer p sd =
  let q = MkQualName layer sd.name.text
      arms = neToList sd.arms
  in concatMap (\(j, arm) =>
       let ap = p ++ [AtKey "arms", AtIndex j]
       in (if any (\b => b.tag.text == arm.tag.text) (take j arms) then [refuseAt ap (DuplicateAttribute q arm.tag.text)] else [])
          ++ concatMap (\(k, a) =>
               let fp = ap ++ [AtKey "attributes", AtIndex k]
               in (if any (\b => b.name.text == a.name.text) (take k arm.attributes)
                     then [refuseAt fp (DuplicateAttribute q a.name.text)] else [])
                  ++ typeRefusals ds (fp ++ [AtKey "type"]) a.type) (indexed arm.attributes)
          ++ (case arm.check of
                CheckNone => []
                CheckPredicate _ => [refuseAt (ap ++ [AtKey "check"]) (NotImplemented "a sum arm's predicate")]))
     (indexed arms)

relationRefusals : List Declared -> List RefinementDesc -> List LockGroupDesc -> SchemaName -> JsonPath -> RelationDesc
                -> List Refusal
relationRefusals ds rs groups layer p r =
  let rel = MkQualName layer r.name.text in
  case r.definition of
    DefinitionBase mode attrs =>
      let as = neToList attrs in
      attributeRefusals rel p as
      ++ concatMap (\(j, a) => attributeTypeRefusals ds (p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "type"]) a.type)
                   (indexed as)
      ++ keyRefusals rs rel p "attributes" (map (\a => MkAttribute a.name a.type) as) r.key
      ++ concatMap (\(j, a) => let at = p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "writing"] in
                     case a.writing of
                       WritingCaller => []
                       WritingTransactionTime => []
                       WritingComputed _ => [refuseAt at (NotImplemented "a computed attribute")]
                       WritingPosition _ => [refuseAt at (NotImplemented "a position attribute")])
                   (indexed as)
      ++ (case mode of
            WriteInsertOnly => []
            WriteMutable g => lockGroupRefusals ds groups rel p r.key g)
    -- A derived relation's declaration: its heading's attributes once each, of types that resolve, and its key within
    -- them, sized like a base relation's (an index over its rows, stored or not, holds it). Its body is the
    -- elaborator's (Logical.Build), which types it against this heading and refuses at its nodes.
    DefinitionDerived heading _ =>
      let hs = neToList heading in
      concatMap (\(j, a) => if any (\b => b.name.text == a.name.text) (take j hs)
                   then [refuseAt (p ++ [AtKey "definition", AtKey "heading", AtIndex j]) (DuplicateAttribute rel a.name.text)]
                   else []) (indexed hs)
      ++ concatMap (\(j, a) => typeRefusals ds (p ++ [AtKey "definition", AtKey "heading", AtIndex j, AtKey "type"]) a.type)
                   (indexed hs)
      ++ keyRefusals rs rel p "heading" hs r.key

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

sideAttributes : SideDesc -> Lookup (List String)
sideAttributes s = go (neToList s.terms)
  where
    go : List TermDesc -> Lookup (List String)
    go [] = Found []
    go (TermAttribute n :: rest) = case go rest of { Found as => Found (n.text :: as); Missing => Missing }
    go (TermOverlap _ :: _) = Missing

relationIn : List (Nat, SchemaDesc) -> String -> Lookup (QualName, RelationDesc)
relationIn layers n =
  firstFound (\(_, s) => case findFirst (\r => r.name.text == n) s.relations of
                           Found r => Found (MkQualName (MkSchemaName s.name.text) n, r)
                           Missing => Missing) layers

headingIn : RelationDesc -> List (String, TypeDesc)
headingIn r = case r.definition of
  DefinitionBase _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived heading _ => map (\a => (a.name.text, a.type)) (neToList heading)

noRepeats : List String -> Bool
noRepeats [] = True
noRepeats (x :: xs) = andB (not (elem x xs)) (noRepeats xs)

-- Whether the attributes are the key's, each once, in some order.
keyPermutation : List String -> List String -> Bool
keyPermutation as ks = andB (length as == length ks) (andB (noRepeats as) (all (\a => elem a ks) as))

sameSet : List String -> List String -> Bool
sameSet a b = andB (all (\x => elem x b) a) (all (\x => elem x a) b)

||| Which of a side's tuples a constraint speaks about: all of them, or those its conjuncts hold for (docs/desc.md's
||| `where`, over the side's own attributes).
public export
data Selection = WholeRelation | Where (NonEmpty ExprDesc)

mutual
  ||| A selection conjunct's refusals: the selection language is comparisons, membership, conjunction, disjunction and
  ||| negation over the side's own attributes and literals. Its typing is the expression elaborator's, where the
  ||| selection is elaborated into the check that enforces it; this checks its names and its constructs.
  export
  selectionRefusals : QualName -> List String -> JsonPath -> ExprDesc -> List Refusal
  selectionRefusals rel attrs p (ExprField a) = if elem a.text attrs then [] else [refuseAt p (UnknownAttribute rel a.text NoNearest)]
  selectionRefusals _ _ _ (ExprLiteral _) = []
  selectionRefusals rel attrs p (ExprCompare _ l r) =
    selectionRefusals rel attrs (p ++ [AtKey "left"]) l ++ selectionRefusals rel attrs (p ++ [AtKey "right"]) r
  selectionRefusals rel attrs p (ExprIn a _) = selectionRefusals rel attrs (p ++ [AtKey "arg"]) a
  selectionRefusals rel attrs p (ExprNot a) = selectionRefusals rel attrs (p ++ [AtKey "arg"]) a
  selectionRefusals rel attrs p (ExprAnd (MkNonEmpty x xs)) =
    selectionRefusals rel attrs (p ++ [AtKey "args", AtIndex 0]) x ++ selectionArgs rel attrs p 1 xs
  selectionRefusals rel attrs p (ExprOr (MkNonEmpty x xs)) =
    selectionRefusals rel attrs (p ++ [AtKey "args", AtIndex 0]) x ++ selectionArgs rel attrs p 1 xs
  selectionRefusals _ _ p _ =
    [refuseAt p (NotImplemented "a selection term other than an attribute, a literal, a comparison, in, and, or or not")]

  selectionArgs : QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  selectionArgs _ _ _ _ [] = []
  selectionArgs rel attrs p i (x :: xs) =
    selectionRefusals rel attrs (p ++ [AtKey "args", AtIndex i]) x ++ selectionArgs rel attrs p (S i) xs

-- A side's relation, its attributes and their types, or its refusals.
data SideCheck : Type where
  ||| The side's relation, each attribute with its heading position and type, in the side's order, and its selection.
  SideOk : QualName -> NonEmpty (String, Bits32, TypeDesc) -> Selection -> RelationDesc -> SideCheck
  SideRefused : List Refusal -> SideCheck

sideCheck : List (Nat, SchemaDesc) -> JsonPath -> SideDesc -> SideCheck
sideCheck layers p s = case relationIn layers s.relation.text of
  Missing => SideRefused [refuseAt p (UnknownDeclaration DeclRelation s.relation.text NoNearest)]
  Found (rel, r) =>
    case sideAttributes s of
      Missing => SideRefused [refuseAt p (NotImplemented "a temporal (overlap) term")]
      Found as =>
        let heading = headingIn r
            typed = map (\a => (a, lookupAssoc a (map (\(j, (n, t)) => (n, (the Bits32 (cast j), t))) (indexed heading)))) as
            unknown = concatMap (\(j, (a, t)) => case t of
                        Found _ => []
                        Missing => [refuseAt (p ++ [AtKey "terms", AtIndex j]) (UnknownAttribute rel a NoNearest)]) (indexed typed)
                      ++ concatMap (\(j, a) => if elem a (take j as) then [refuseAt (p ++ [AtKey "terms", AtIndex j]) (DuplicateAttribute rel a)] else [])
                           (indexed as)
                      ++ concatMap (\(j, e) => selectionRefusals rel (map fst heading) (p ++ [AtKey "where", AtIndex j]) e)
                           (indexed s.whereConjuncts)
            selection = case s.whereConjuncts of { [] => WholeRelation; (e :: es) => Where (MkNonEmpty e es) }
        in case concatMap (\(a, t) => case t of { Found (j, x) => [(a, j, x)]; Missing => [] }) typed of
             (c :: cs) => if null unknown then SideOk rel (MkNonEmpty c cs) selection r else SideRefused unknown
             [] => SideRefused unknown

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

-- A refinement type's base (an admitted refinement states no predicate), any other type itself.
unrefined : List RefinementDesc -> TypeDesc -> TypeDesc
unrefined rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => r.base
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
-- superset (by injection); a text whose language (its patterns and byte bound) lies inside the other's.
export
typeWithin : List RefinementDesc -> TypeDesc -> TypeDesc -> Bool
typeWithin rs f t =
  if typeEq f t then True
  else case (unrefined rs f, unrefined rs t) of
    (TypeEnum a sa, TypeEnum b sb) => andB (a.text == b.text) (subsetWithin sa sb)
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

-- Whether an index leading with the target's attributes can exist: their btree entry fits, so the inclusion is checked
-- by probing it (FK option 1).
export
probeIndexFits : List RefinementDesc -> List TypeDesc -> Bool
probeIndexFits rs ts =
  let datums = map (keyDatum rs) ts
      sized = concatMap (\d => case d of { Datum b a => [(b, a)]; _ => [] }) datums
  in andB (length sized == length datums) (entryBytes sized <= cast pgBtreeMaxItemBytes)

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
  ||| The child tuples the dependency holds, and the parent tuples they land in.
  childSelection : Selection
  parentSelection : Selection
  enforcement : InclusionEnforcement
  action : InclusionAction
  ||| The constraint's rule in the description, where a refusal of what enforces it stands.
  at : JsonPath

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

constraintRefusalsOf : ConstraintCheck -> List Refusal
constraintRefusalsOf (ConstraintRefused rs) = rs
constraintRefusalsOf (InclusionAdmitted _) = []
constraintRefusalsOf (TupleAdmitted _) = []

admittedOf : ConstraintCheck -> List ResolvedInclusion
admittedOf (ConstraintRefused _) = []
admittedOf (InclusionAdmitted i) = [i]
admittedOf (TupleAdmitted _) = []

tupleOf : ConstraintCheck -> List ResolvedTuple
tupleOf (TupleAdmitted t) = [t]
tupleOf _ = []

checkConstraint : List (Nat, SchemaDesc) -> SchemaName -> JsonPath -> ConstraintDesc -> ConstraintCheck
checkConstraint layers l p k =
  let rp = p ++ [AtKey "rule"] in
  case k.rule of
    RuleKey s => case sideCheck layers (rp ++ [AtKey "side"]) s of
      SideRefused rs => ConstraintRefused rs
      SideOk _ _ _ _ => ConstraintRefused [refuseAt rp (NotImplemented "a declared key beside the primary key")]
    RuleInclusion f t => case (sideCheck layers (rp ++ [AtKey "from"]) f, sideCheck layers (rp ++ [AtKey "to"]) t) of
      (SideOk fr fcols fsel frel, SideOk tr tcols tsel trel) =>
        let fas = map (\(a, _, _) => a) (neToList fcols)
            fts = map (\(_, _, t) => t) (neToList fcols)
            tas = map (\(a, _, _) => a) (neToList tcols)
            tts = map (\(_, _, t) => t) (neToList tcols)
            onKey = keyPermutation tas (map (.text) (neToList trel.key))
        in
        if not (andB (insertOnlyBase frel) (insertOnlyBase trel))
          then ConstraintRefused [refuseAt rp (NotImplemented "an inclusion dependency over a mutable or derived relation (a set-wise check)")]
        else if any isSum (fts ++ tts)
          then ConstraintRefused [refuseAt rp (NotImplemented "an inclusion dependency over a sum-typed attribute")]
        else if length fts /= length tts
          then ConstraintRefused [refuseAt rp (InclusionDependencyArity (length fts) (length tts))]
        else case concatMap (\(fa, (ft, tt)) => if typeWithin refs ft tt then [] else [refuseAt rp (InclusionDependencyTypes fr tr fa)])
                       (zip fas (zip fts tts))
             ++ (if orB onKey (probeIndexFits refs tts) then []
                 else [refuseAt (rp ++ [AtKey "to"]) (InclusionDependencyUnindexed fr tr)]) of
          [] => InclusionAdmitted (MkResolvedInclusion (MkDeclPath DeclConstraint (MkQualName l k.name.text)) fr tr
                                     (zipNe (neMap (\(_, j, _) => j) fcols) (neMap (\(_, j, _) => j) tcols))
                                     (zipNe (neMap (\(a, _, _) => a) fcols) (neMap (\(a, _, _) => a) tcols))
                                     fsel tsel (enforcement onKey fsel tsel) RestrictChildren rp)
          rs => ConstraintRefused rs
      (x, y) => ConstraintRefused (sideRefusals x ++ sideRefusals y)
    RuleTuple r pr => case relationIn layers r.text of
      Missing => ConstraintRefused [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionDerived _ _ =>
          ConstraintRefused [refuseAt (rp ++ [AtKey "relation"]) (NotImplemented "a tuple constraint over a derived relation")]
        DefinitionBase _ _ =>
          let c = MkQualName l k.name.text in
          case rowLocalRefusals c rel (map fst (headingIn rd)) (rp ++ [AtKey "predicate"]) pr of
            [] => TupleAdmitted (MkResolvedTuple (MkDeclPath DeclConstraint c) rel p pr)
            rs => ConstraintRefused rs
    RuleDenial _ => ConstraintRefused [refuseAt rp (NotImplemented "denial constraint")]
    _ => ConstraintRefused [refuseAt rp (NotImplemented "a constraint other than a key or an inclusion dependency")]
  where
    refs : List RefinementDesc
    refs = concatMap (\(_, s) => s.refinements) layers

    isSum : TypeDesc -> Bool
    isSum (TypeSum _) = True
    isSum _ = False

    -- A native FOREIGN KEY holds every child tuple to a parent key: only an unselected dependency onto the key is one.
    enforcement : Bool -> Selection -> Selection -> InclusionEnforcement
    enforcement True WholeRelation WholeRelation = Immediate
    enforcement _ _ _ = AtCommit

    sideRefusals : SideCheck -> List Refusal
    sideRefusals (SideRefused rs) = rs
    sideRefusals _ = []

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

||| The key the analysis may trust, by attribute name: a base relation's declared primary key, which its table enforces;
||| a derived relation's whole heading, the key every relation (a set) has. A derived relation's declared key is the
||| author's claim, checked but unproved here: it reaches the analysis only once storage enforces it or its definition
||| proves it (a verified key, BOUNDS-6), never as declared.
export
trustedKey : RelationDesc -> NonEmpty Name
trustedKey r = case r.definition of
  DefinitionBase _ _ => r.key
  DefinitionDerived heading _ => neMap (.name) heading

-- A relation's trusted key by heading position. Missing is the checker's own bug: relationRefusals refuses a key
-- attribute its heading lacks, so an admitted schema resolves every key.
resolveKey : QualName -> RelationDesc -> Outcome ResolvedKey
resolveKey q r =
  let positions = map (\(j, (n, _)) => (n, the Bits32 (cast j))) (indexed (headingIn r))
  in case trustedKey r of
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

-- A claims declaration's refusals: each field's type resolves and is one whose `=` is value identity and leakproof
-- (every such built-in comparison is, AxLeakproofCatalog), so a policy binding a row's attribute to a claim by equality
-- reveals rows by that equality alone; a field is named once.
claimsRefusals : List Declared -> List RefinementDesc -> List EnumerationDesc -> SchemaName -> JsonPath -> ClaimsDesc
              -> List Refusal
claimsRefusals ds rs es layer p c = concatMap one (neIndexed c.attributes)
  where
    -- The scalar type a claim's `=` is at, a refinement by its base: Missing for one no claim compares by.
    eqTy : TypeDesc -> Lookup ScalarTy
    eqTy (TypeScalar k) = Found (scalarKindTy k)
    eqTy (TypeNumeric PrecisionAny) = Found (TyNumeric NumericAny)
    eqTy (TypeNumeric PrecisionIntegral) = Found (TyNumeric NumericIntegral)
    eqTy (TypeNumeric (PrecisionFixed pr sc)) = Found (TyNumeric (NumericFixed (fromInteger pr.value) (fromInteger sc.value)))
    eqTy (TypeText _ _) = Found TyText
    eqTy (TypeBytea _ _) = Found TyBytea
    eqTy (TypeEnum n _) = case (lookupDecl DeclEnumeration n.text ds, findFirst (\e => e.name.text == n.text) es) of
      (Found d, Found e) => Found (TyEnum d.name (case e.values of { ValuesOrdered _ => Ordered; ValuesUnordered _ => Unordered }))
      _ => Missing
    eqTy _ = Missing
    -- A claim is compared by `=`, which must be value identity and leakproof (Scalar.Registry's leakproofCmp, the one
    -- list, AxLeakproofCatalog), so a claim-bound policy reveals rows by that equality alone.
    claimEq : TypeDesc -> Bool
    claimEq t = andB (equalityIsIdentity rs t) (case eqTy (unrefined rs t) of { Found ty => leakproofCmp ty; Missing => False })
    one : (Nat, AttributeDesc) -> List Refusal
    one (k, a) =
      let ap = p ++ [AtKey "attributes", AtIndex k]
          twice = if elem a.name.text (map (\x => x.name.text) (take k (neToList c.attributes)))
                    then [refuseAt ap (DuplicateAttribute (MkQualName layer c.name.text) a.name.text)]
                    else []
      in twice ++ case typeRefusals ds (ap ++ [AtKey "type"]) a.type of
           [] => if claimEq a.type then []
                 else [refuseAt (ap ++ [AtKey "type"]) (NotImplemented "a claim of a type whose = is not value identity and leakproof (a float, a numeric, a range, a vector, a search, a sum or a set)")]
           xs => xs

||| A description whose schema obligations hold: built only by checkSchema.
export
record CheckedSchema where
  constructor MkCheckedSchema
  desc : SemanticDesc
  declared : List Declared
  inclusions : List ResolvedInclusion
  keys : List ResolvedKey
  tuples : List ResolvedTuple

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
      ds = concatMap (\(i, s) => declarationsOf i s) layers
      rs = concatMap (\(_, s) => s.refinements) layers
      groups = concatMap (\(_, s) => s.lockGroups) layers
      graph = definitionGraph layers
      constraints = concatMap (\(i, s) => map (\(j, k) =>
                      checkConstraint layers (MkSchemaName s.name.text) (layerPath i ++ [AtKey "constraints", AtIndex j]) k)
                      (indexed s.constraints)) layers
      refusals =
        declaredTwice ds
        ++ concatMap (\(i, s) => concatMap (\(j, r) =>
             relationRefusals ds rs groups (MkSchemaName s.name.text) (layerPath i ++ [AtKey "relations", AtIndex j]) r)
             (indexed s.relations)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, r) => case r.definition of
             DefinitionDerived _ _ =>
               if inCycle graph (RefRelation r.name.text)
                 then [refuseAt (layerPath i ++ [AtKey "relations", AtIndex j, AtKey "definition"])
                         (NotImplemented ("mutual recursion through " ++ r.name.text ++ " (state the fixpoint as one recursive relation)"))]
                 else []
             DefinitionBase _ _ => []) (indexed s.relations)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, q) =>
             if inCycle graph (RefQuery q.name.text)
               then [refuseAt (layerPath i ++ [AtKey "queries", AtIndex j])
                       (NotImplemented ("a query reading itself through " ++ q.name.text ++ " (state the fixpoint as one recursive relation)"))]
               else []) (indexed s.queries)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, r) =>
             typeRefusals ds (layerPath i ++ [AtKey "refinements", AtIndex j, AtKey "base"]) r.base)
             (indexed s.refinements)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, r) => case r.check of
             CheckNone => []
             CheckPredicate _ => [refuseAt (layerPath i ++ [AtKey "refinements", AtIndex j, AtKey "check"]) (NotImplemented "a refinement type's predicate")])
             (indexed s.refinements)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, sd) =>
             sumRefusals ds (MkSchemaName s.name.text) (layerPath i ++ [AtKey "sums", AtIndex j]) sd) (indexed s.sums)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, g) => concatMap (\(k, a) =>
             typeRefusals ds (layerPath i ++ [AtKey "lockGroups", AtIndex j, AtKey "key", AtIndex k, AtKey "type"]) a.type)
             (neIndexed g.key)) (indexed s.lockGroups)) layers
        ++ concatMap (\(i, s) => concatMap (\(j, c) =>
             claimsRefusals ds rs (concatMap (\(_, l) => l.enumerations) layers) (MkSchemaName s.name.text) (layerPath i ++ [AtKey "claims", AtIndex j]) c) (indexed s.claims)) layers
        ++ concatMap constraintRefusalsOf constraints
  in case refusals of
       [] => andThen (resolveKeys layers) (\ks => Done (MkCheckedSchema d ds (concatMap admittedOf constraints) ks (concatMap tupleOf constraints)))
       (x :: xs) => Refused (MkNonEmpty x xs)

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

||| Whether a declaration of the kind and name stands in the schema.
export
isDeclared : CheckedSchema -> DeclKind -> String -> Bool
isDeclared c k n = isFound (lookupDecl k n c.declared)

||| A constraint as a relation's error channel reads it (this slice: keys and inclusion dependencies).
public export
data SchemaConstraint : Type where
  KeyOf : (constraint : DeclPath) -> (cols : List String) -> SchemaConstraint
  InclusionOut : (constraint : DeclPath) -> (parent : QualName) -> (pairs : List (String, String)) -> SchemaConstraint
  InclusionIn : (constraint : DeclPath) -> (child : QualName) -> (pairs : List (String, String)) -> InclusionAction -> SchemaConstraint
  DenseSequenceOf : (constraint : DeclPath) -> (groupCols : List String) -> SchemaConstraint
  TupleOf : (constraint : DeclPath) -> SchemaConstraint
  ||| An inclusion dependency no native FOREIGN KEY states (a selected side, or a target that is not the parent's key):
  ||| a check at commit does, probing an index that leads with the target's attributes.
  CommitInclusionOf : (constraint : DeclPath) -> (child : QualName) -> (parent : QualName)
                     -> (pairs : List (String, String)) -> (at : JsonPath) -> SchemaConstraint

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
  Found r => KeyOf (MkDeclPath DeclRelation q) (map (.text) (neToList (trustedKey r))) :: concatMap side c.inclusions
               ++ map (\t => TupleOf t.tuplePath) (filter (\t => t.tupleRel == q) c.tuples)
  Missing => []
  where
    side : ResolvedInclusion -> List SchemaConstraint
    side i = case i.enforcement of
      Immediate =>
        (if i.child == q then [InclusionOut i.path i.parent (neToList i.columns)] else [])
        ++ (if i.parent == q then [InclusionIn i.path i.child (map (\(a, b) => (b, a)) (neToList i.columns)) i.action] else [])
      _ => if orB (i.child == q) (i.parent == q) then [CommitInclusionOf i.path i.child i.parent (neToList i.columns) i.at] else []

||| Whether a computed attribute is SHA-256 over injectively framed columns (this slice proves none).
public export
data DigestSources : Type where
  Sha256Of : (cols : List String) -> DigestSources
  NotDigest : DigestSources

export
digestSources : CheckedSchema -> QualName -> String -> DigestSources
digestSources _ _ _ = NotDigest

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

||| A computed attribute's input attributes, by relation and attribute. The first slice refuses computed attributes, so
||| every attribute answers Missing (not computed).
export
computedInputs : CheckedSchema -> QualName -> String -> Lookup (List String)
computedInputs _ _ _ = Missing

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
