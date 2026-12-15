module Grizzle.Logical.Build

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
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Resolve
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Analysis.Storage
import Grizzle.Logical.Expr
import Grizzle.Logical.Claim
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Sql
import Grizzle.Logical.SumCell
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
import Grizzle.Check.Schema.Position
import Grizzle.Check.Schema.Stamp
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
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Desc -> logical IR. The input is checked (CheckedSchema, CheckedPolicies, AdmittedPrograms): every name a
-- declaration states resolves and every program has the slice's shape. This module is the one typing of the
-- author's terms (the elaborator): a term's type, and every refusal a type makes in a rule (an attribute its atom
-- lacks, an unknown parameter, a comparison of two types, an equality that is not identity, an ordering of an
-- unordered type, a binding of two types), is decided here and refused at the term's node. A decision the checker
-- made that fails here (a name it resolved that the catalogue lacks) is an internal error naming the node; a
-- construct the builder does not lower yet is refused NotImplemented at its node, never a guess.
--
-- Every query enters in nested-relational normal form: one relation per nesting depth of its result, each child read
-- under its parent's row; rules become match regions (Join), their unions FacetUnion, recursion Fix, outermost
-- semijoin and antijoin conjuncts dependent joins over the rule's binding row.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The logical set of a checked installation: its relations (a base relation's write mode, position and checks, a
-- derived relation's body built by the program checker's rule builders, Check.Program), its admitted programs (each
-- built once, by admission's one walk), its policies (each predicate built at its node), its set-wise inclusions'
-- sides, the installation's spelling of catalogue names, and each program's digest.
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
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

export
nameText : Name -> String
nameText (MkName t _) = t

export
qualText : QualName -> String
qualText (MkQualName _ n) = n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ice : String -> Outcome a
ice m = Internal (MkIce ("Logical.Build: " ++ m))

safeInteger : SafeInt -> Integer
safeInteger (MkSafeInt v _) = v
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

lookupMapOr : Ord k => val -> k -> TotalMap k val -> val
lookupMapOr d k m = case lookupMap k m of
  Found x => x
  Missing => d

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
mapVals : TotalMap k val -> List val
mapVals m = map snd (mapToList m)

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lookupOr : String -> Lookup a -> Outcome a
lookupOr _ (Found x) = Done x
lookupOr m Missing = ice m

indexOf : String -> List String -> Lookup Nat
indexOf s xs = go Z xs
  where
    go : Nat -> List String -> Lookup Nat
    go _ [] = Missing
    go n (y :: ys) = if y == s then Found n else go (S n) ys

||| A heading of attributes in any order (sorted by name; a name twice is an internal error: the checker refused it).
export
headingNamed : QualName -> List Attribute -> Outcome Heading
headingNamed q as = case mkHeading q as of
  HeadingOk h => Done h
  AttributeTwice n => ice ("attribute " ++ n ++ " twice in " ++ qualText q)

------------------------------------------------------------------------------------------------------------------------
-- The catalogue: every declaration a program can name, read once from the checked description
------------------------------------------------------------------------------------------------------------------------

||| One relation of the catalogue, base or derived: one record (one relation concept).
public export
record RelEntry where
  constructor MkRelEntry
  entryHeading : Heading
  ||| How each attribute gets its value (a derived relation's are all maintained), by name.
  entryModes : TotalMap String FieldMode
  entryKeys : NonEmpty (NonEmpty Nat)
  entryMode : WriteMode
  entryDefinition : DefinitionDesc
  entryAt : JsonPath

||| What a type name of the description declares, with the layer that declares it.
data TypeEntry : Type where
  ||| A refinement type, and whether its `=` is value identity (its base's, Check.Schema's `equalityIsIdentity`).
  RefinementEntry : SchemaName -> (identity : Bool) -> TypeEntry
  EnumEntry : SchemaName -> OrderState -> TypeEntry
  SumEntry : SchemaName -> List (String, List AttributeDesc) -> TypeEntry

export
record Catalog where
  constructor MkCatalog
  catTypes : TotalMap String TypeEntry
  catRelations : TotalMap String RelEntry
  ||| Every declared function with the layer that declares it.
  catFunctions : TotalMap String (String, FnDesc)
  catClaims : TotalMap String (List AttributeDesc)
  catFirstWriterWins : List String
  catInclusions : List (String, String)

typeEntry : Catalog -> String -> Outcome TypeEntry
typeEntry cat n = lookupOr ("type " ++ n ++ " is not in the catalogue") (lookupMap n (catTypes cat))

mutual
  ||| The scalar type of a Desc type, each named type qualified by the layer that declares it.
  export
  scalarOf : Catalog -> TypeDesc -> Outcome ScalarTy
  scalarOf _ (TypeScalar k) = Done (kindTy k)
  scalarOf _ (TypeNumeric PrecisionAny) = Done (TyNumeric NumericAny)
  scalarOf _ (TypeNumeric PrecisionIntegral) = Done (TyNumeric NumericIntegral)
  scalarOf _ (TypeNumeric (PrecisionFixed p sc)) =
    Done (TyNumeric (NumericFixed (fromInteger (safeInteger p)) (fromInteger (safeInteger sc))))
  scalarOf _ (TypeText _ _) = Done TyText
  scalarOf cat (TypeRange e) = mapOutcome TyRange (scalarOf cat e)
  scalarOf _ (TypeVector d) = Done (TyVector (fromInteger (safeInteger d)))
  scalarOf _ (TypeBytea _ _) = Done TyBytea
  scalarOf _ (TypeSearch c) = Done (TySearch c)
  scalarOf cat (TypeRefinement n) = andThen (typeEntry cat (nameText n)) (\te => case te of
    RefinementEntry l _ => Done (TyRefinement (MkQualName l (nameText n)))
    _ => ice (nameText n ++ " is not a refinement type"))
  scalarOf cat (TypeSum n) = andThen (typeEntry cat (nameText n)) (\te => case te of
    SumEntry l _ => Done (TySum (MkQualName l (nameText n)))
    _ => ice (nameText n ++ " is not a sum type"))
  scalarOf cat (TypeEnum n _) = andThen (typeEntry cat (nameText n)) (\te => case te of
    EnumEntry l o => Done (TyEnum (MkQualName l (nameText n)) o)
    _ => ice (nameText n ++ " is not an enumerated type"))
  scalarOf cat (TypeSet n) = andThen (typeEntry cat (nameText n)) (\te => case te of
    EnumEntry l _ => Done (TySet (MkQualName l (nameText n)))
    _ => ice (nameText n ++ " is not an enumerated type"))

  kindTy : ScalarKind -> ScalarTy
  kindTy ScalarBool = TyBool
  kindTy ScalarInt2 = TyInt2
  kindTy ScalarInt4 = TyInt4
  kindTy ScalarInt8 = TyInt8
  kindTy ScalarNatural = TyNatural
  kindTy ScalarFloat4 = TyFloat4
  kindTy ScalarFloat8 = TyFloat8
  kindTy ScalarMoney = TyMoney
  kindTy ScalarDate = TyDate
  kindTy ScalarTimestamp = TyTimestamp
  kindTy ScalarUuid = TyUuid
  kindTy ScalarSha256 = TySha256
  kindTy ScalarInet = TyInet
  kindTy ScalarCidr = TyCidr

||| A sum type's qualified name.
sumQual : Catalog -> String -> Outcome QualName
sumQual cat n = andThen (typeEntry cat n) (\te => case te of
  SumEntry l _ => Done (MkQualName l n)
  _ => ice (n ++ " is not a sum type"))

writingMode : WritingDesc -> FieldMode
writingMode WritingCaller = Caller
writingMode WritingTransactionTime = TransactionTimestamp
writingMode (WritingComputed _) = Computed
writingMode (WritingPosition _) = Position

-- A heading from attribute descriptions, in the order of their names' bytes.
headingOf : Catalog -> QualName -> List AttributeDesc -> Outcome Heading
headingOf cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : AttributeDesc -> Outcome Attribute
    field (Desc.Ast.MkAttribute n t) = mapOutcome (\ty => MkAttribute (nameText n) ty) (scalarOf cat t)

baseHeading : Catalog -> QualName -> List BaseAttributeDesc -> Outcome Heading
baseHeading cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : BaseAttributeDesc -> Outcome Attribute
    field (MkBaseAttribute n t _) = mapOutcome (\ty => MkAttribute (nameText n) ty) (scalarOf cat t)

-- How each attribute of a definition gets its value, by name.
modesOf : DefinitionDesc -> TotalMap String FieldMode
modesOf (DefinitionBase _ as) = mapFromList (map (\(MkBaseAttribute n _ w) => (nameText n, writingMode w)) (neToList as))
modesOf (DefinitionDerived as _) = mapFromList (map (\(Desc.Ast.MkAttribute n _) => (nameText n, Maintained)) (neToList as))

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Positions of names in a heading, by a map built once per heading.
positionsIn : TotalMap String Nat -> List String -> Lookup (List Nat)
positionsIn _ [] = Found []
positionsIn m (n :: ns) = case lookupMap n m of
  Missing => Missing
  Found p => case positionsIn m ns of
    Found ps => Found (p :: ps)
    Missing => Missing

positionMap : Heading -> TotalMap String Nat
positionMap hd = mapFromList (map (\(i, f) => (attributeName f, i)) (indexed (attributes hd)))

-- A key constraint's attribute names when it is an equality key (a functional dependency); a key with an overlap
-- term (WITHOUT OVERLAPS) is an exclusion constraint, not a functional dependency, so it is no key of the closure.
equalityKey : NonEmpty TermDesc -> Lookup (List String)
equalityKey (MkNonEmpty t ts) = go (t :: ts)
  where
    go : List TermDesc -> Lookup (List String)
    go [] = Found []
    go (TermAttribute n :: rest) = case go rest of
      Found ns => Found (nameText n :: ns)
      Missing => Missing
    go (TermOverlap _ :: _) = Missing

-- The keys of a relation as attribute positions: its primary key, then each equality key constraint over it.
keysOf : Heading -> NonEmpty Name -> List (NonEmpty TermDesc) -> Lookup (NonEmpty (NonEmpty Nat))
keysOf hd (MkNonEmpty k ks) others =
  let m = positionMap hd in
  case (positionsIn m (map nameText (k :: ks)), more m others) of
    (Found (p :: ps), Found rest) => Found (MkNonEmpty (MkNonEmpty p ps) rest)
    _ => Missing
  where
    more : TotalMap String Nat -> List (NonEmpty TermDesc) -> Lookup (List (NonEmpty Nat))
    more _ [] = Found []
    more m (ts :: rest) = case equalityKey ts of
      Missing => more m rest
      Found names => case (positionsIn m names, more m rest) of
        (Found (p :: ps), Found r) => Found (MkNonEmpty p ps :: r)
        _ => Missing

-- Every key constraint by the relation it constrains, in one pass.
keysByRelation : List ConstraintDesc -> TotalMap String (List (NonEmpty TermDesc))
keysByRelation cs = foldl add emptyMap (reverse cs)
  where
    add : TotalMap String (List (NonEmpty TermDesc)) -> ConstraintDesc -> TotalMap String (List (NonEmpty TermDesc))
    add m (MkConstraint _ _ (RuleKey (MkSide rel ts _))) = insertWithMap (++) (nameText rel) [ts] m
    add m _ = m

schemaAt : Nat -> JsonPath
schemaAt i = [AtKey "schemas", AtIndex i]

export
declAt : Nat -> String -> Nat -> JsonPath
declAt s member i = schemaAt s ++ [AtKey member, AtIndex i]

headingFrom : Catalog -> QualName -> DefinitionDesc -> Outcome Heading
headingFrom cat q (DefinitionBase _ as) = baseHeading cat q (neToList as)
headingFrom cat q (DefinitionDerived as _) = headingOf cat q (neToList as)

modeFrom : DefinitionDesc -> WriteMode
modeFrom (DefinitionBase WriteInsertOnly _) = InsertOnly
modeFrom (DefinitionBase (WriteMutable _) _) = Mutable
modeFrom (DefinitionDerived _ _) = Derived

-- The type names a layer declares.
typeEntries : SchemaDesc -> List (String, TypeEntry)
typeEntries sd =
  let l = MkSchemaName (nameText sd.name) in
  map (\r => (nameText r.name, RefinementEntry l (baseIdentity r.base))) sd.refinements
  ++ map (\(MkEnumeration n vs) => (nameText n, EnumEntry l (order vs))) sd.enumerations
  ++ map (\(MkSumType n arms) => (nameText n, SumEntry l (map (\(MkSumArm t as _) => (nameText t, as)) (neToList arms))))
       sd.sums
  where
    order : EnumValuesDesc -> OrderState
    order (ValuesOrdered _) = Ordered
    order (ValuesUnordered _) = Unordered

||| The catalogue of a checked description (names unique per kind, as the checker proved). Relations' headings need
||| every type's layer, so types come first.
export
catalogOf : SemanticDesc -> Outcome Catalog
catalogOf (MkSemanticDesc _ (MkNonEmpty s0 ss)) =
  let layers = indexed (s0 :: ss)
      allConstraints = concatMap (\(_, sd) => sd.constraints) layers
      keys = keysByRelation allConstraints
      cat0 = MkCatalog
        (mapFromList (concatMap (\(_, sd) => typeEntries sd) layers))
        emptyMap
        (mapFromList (concatMap (\(_, sd) => map (\f => (nameText f.name, (nameText sd.name, f))) sd.functions) layers))
        (mapFromList (concatMap (\(_, sd) => map (\c => (nameText c.name, neToList c.attributes)) sd.claims) layers))
        (concatMap fww allConstraints)
        (concatMap incl allConstraints)
  in mapOutcome (\rs => { catRelations := mapFromList rs } cat0)
       (outcomeList (relEntry cat0 keys) (concatMap relsOf layers))
  where
    fww : ConstraintDesc -> List String
    fww (MkConstraint _ _ (RuleFirstWriterWinsKey r)) = [nameText r]
    fww _ = []
    incl : ConstraintDesc -> List (String, String)
    incl (MkConstraint _ _ (RuleInclusion (MkSide f _ _) (MkSide t _ _))) = [(nameText f, nameText t)]
    incl _ = []
    relsOf : (Nat, SchemaDesc) -> List (Nat, Nat, String, RelationDesc)
    relsOf (si, sd) = map (\(ri, r) => (si, ri, nameText sd.name, r)) (indexed sd.relations)
    relEntry : Catalog -> TotalMap String (List (NonEmpty TermDesc)) -> (Nat, Nat, String, RelationDesc)
            -> Outcome (String, RelEntry)
    relEntry cat keys (si, ri, layer, MkRelation n key def) =
      let q = MkQualName (MkSchemaName layer) (nameText n) in
      andThen (headingFrom cat q def) (\hd =>
        case keysOf hd key (lookupMapOr [] (nameText n) keys) of
          Found ks => Done (nameText n, MkRelEntry hd (modesOf def) ks (modeFrom def) def (declAt si "relations" ri))
          Missing => ice ("relation " ++ nameText n ++ " at " ++ show (length (declAt si "relations" ri))
                          ++ ": a key names an attribute its heading lacks"))

||| A catalogue relation's reference with its heading.
public export
record SomeRef where
  constructor MkSomeRef
  refHeading : Heading
  ref : RelRef refHeading

||| A relation of the catalogue by name.
export
catalogRelation : Catalog -> String -> Lookup RelEntry
catalogRelation cat n = lookupMap n (catRelations cat)

export
relRefOf : Catalog -> String -> Outcome SomeRef
relRefOf cat n = case lookupMap n (catRelations cat) of
  Found e => Done (MkSomeRef (entryHeading e) (MkRelRef (relation (entryHeading e)) (entryHeading e) (entryKeys e)))
  Missing => ice ("relation " ++ n ++ " is not in the catalogue")

------------------------------------------------------------------------------------------------------------------------
-- Terms
------------------------------------------------------------------------------------------------------------------------

||| Where a rule's attribute leaves read: a region's atoms (atom i at row base + n - 1 - i), a rule's binding row
||| (atom i's attribute a is the attribute `i:a` of that row), or nowhere (a term outside any rule). Each carries the
||| rule's atoms' headings in the rule's order, which decide whether an attribute is its atom's.
data AttrAt : Type where
  RegionAtoms : (n : Nat) -> (base : Nat) -> (atoms : List Heading) -> AttrAt
  BindingRow : (row : Nat) -> (atoms : List Heading) -> AttrAt
  NoAtoms : AttrAt

||| What a term's leaves read, as positions of its row context and of the relation environment.
record Env where
  constructor MkEnv
  envCat : Catalog
  envLayer : String
  envAttr : AttrAt
  ||| The parent row of a nested relation (ExprOuter).
  envOuter : Lookup Nat
  ||| The checked or written row (ExprField, ExprRow).
  envRow : Lookup Nat
  envParams : TotalMap String ScalarTy
  envRowsParams : TotalMap String Heading
  ||| The recursion's own rows, as a position of the relation environment.
  envSelf : Lookup Nat
  ||| The declaration being built, where a refusal points.
  envAt : JsonPath

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

||| The environment under k more rows pushed onto the row context.
shiftRows : Nat -> Env -> Env
shiftRows k e = { envAttr := attr (envAttr e), envOuter := shiftPos k (envOuter e), envRow := shiftPos k (envRow e) } e
  where
    attr : AttrAt -> AttrAt
    attr (RegionAtoms n b hs) = RegionAtoms n (k + b) hs
    attr (BindingRow r hs) = BindingRow (k + r) hs
    attr NoAtoms = NoAtoms

||| The environment under one more let binding.
shiftLet : Env -> Env
shiftLet e = { envSelf := shiftPos 1 (envSelf e) } e

||| An author's term refused, at the node the environment points at.
refuse : Env -> RefusalKind -> Outcome a
refuse env k = Refused (MkNonEmpty (MkRefusal (InDescription (envAt env)) k) [])

||| A construct of the author's this builder does not lower yet: refused at its node (GZ0090), never guessed.
notYet : Env -> String -> Outcome a
notYet env c = refuse env (NotImplemented c)

||| The environment at a node below its own: its refusals point there.
under : Env -> List JsonSegment -> Env
under env segs = { envAt := envAt env ++ segs } env

flatName : Nat -> String -> String
flatName i a = show i ++ ":" ++ a

-- A term not yet at a type: a literal waits for its context's type.
-- A literal written without a type, waiting for its context's (a typed literal states its own).
data UntypedLit = UText String | UInteger Integer | UDecimal String | UBool Bool

data Term : List Heading -> Type where
  Typed : AnyExpr ctx -> Term ctx
  Untyped : UntypedLit -> Term ctx

untypedLiteral : UntypedLit -> Literal
untypedLiteral (UText s) = LitText s
untypedLiteral (UInteger i) = LitInteger i
untypedLiteral (UDecimal d) = LitDecimal d
untypedLiteral (UBool b) = LitBool b

literalOf : ValueDesc -> Literal
literalOf (ValueText s) = LitText s
literalOf (ValueInteger (MkIntegerText t _)) = LitInteger (cast t)
literalOf (ValueDecimal (MkDecimalText t _)) = LitDecimal t
literalOf (ValueBoolean b) = LitBool b
literalOf (ValueTyped _ s) = LitTyped s

-- A constant row of a heading: one value per attribute (the checker proved the arity).
litRowOf : (fs : List Attribute) -> List ValueDesc -> Outcome (LitRow fs)
litRowOf [] [] = Done LitNil
litRowOf (_ :: fs) (v :: vs) = mapOutcome (LitCons (literalOf v)) (litRowOf fs vs)
litRowOf _ _ = ice "a constant row of another arity than its heading"

-- A literal's type where nothing in its context gives one.
defaultTy : Catalog -> UntypedLit -> ScalarTy
defaultTy _ (UText _) = TyText
defaultTy _ (UInteger _) = TyInt8
defaultTy _ (UDecimal _) = TyNumeric NumericAny
defaultTy _ (UBool _) = TyBool

termTy : Catalog -> Term ctx -> ScalarTy
termTy _ (Typed a) = anyTy a
termTy cat (Untyped v) = defaultTy cat v

isIntegerTy : ScalarTy -> Bool
isIntegerTy TyInt2 = True
isIntegerTy TyInt4 = True
isIntegerTy TyInt8 = True
isIntegerTy TyNatural = True
isIntegerTy _ = False

isFractional : ScalarTy -> Bool
isFractional (TyNumeric _) = True
isFractional TyFloat4 = True
isFractional TyFloat8 = True
isFractional TyMoney = True
isFractional _ = False

-- Whether a literal written without a type can stand at a type: an integer at a numeric type, a decimal at a
-- fractional one, a boolean at bool, a text at anything PostgreSQL reads from text (not bool, not a number). A
-- refinement type's base is its declaration's, so any literal may stand there (the domain's CHECK holds it).
litFits : UntypedLit -> ScalarTy -> Bool
litFits _ (TyRefinement _) = True
litFits (UBool _) TyBool = True
litFits (UBool _) _ = False
litFits (UInteger _) t = isIntegerTy t || isFractional t
litFits (UDecimal _) t = isFractional t
litFits (UText _) t = not (t == TyBool || isIntegerTy t || isFractional t)

-- The type the terms meet at: the first typed term's a literal fits; with no typed term, the widest literal's default
-- (a decimal beside integers is numeric). Order-independent for literals.
unifyTy : Catalog -> List (Term ctx) -> ScalarTy
unifyTy cat ts = case typed ts of
    Found t => t
    Missing => if any isDecimal ts then TyNumeric NumericAny else case ts of
      [] => TyBool
      (t :: _) => termTy cat t
  where
    typed : List (Term ctx) -> Lookup ScalarTy
    typed [] = Missing
    typed (Typed a :: _) = Found (anyTy a)
    typed (_ :: rest) = typed rest
    isDecimal : Term ctx -> Bool
    isDecimal (Untyped (UDecimal _)) = True
    isDecimal _ = False

termAt : (t : ScalarTy) -> Term ctx -> Outcome (Expr ctx t)
termAt t (Untyped v) =
  if litFits v t then Done (ELit t (untypedLiteral v))
  else ice ("a literal of another kind where " ++ scalarTyKey t ++ " was checked")
termAt t (Typed a) = case asTyped t a of
  IsTyped e => Done e
  NotTyped found => ice ("a term of type " ++ scalarTyKey found ++ " where " ++ scalarTyKey t ++ " was checked")

||| A term at a type its author's context demands: one of another type is refused at the environment's node.
termFor : Env -> (t : ScalarTy) -> Term ctx -> Outcome (Expr ctx t)
termFor env t x = let found = termTy (envCat env) x in case x of
  Untyped v => if litFits v t then termAt t x else refuse env (TypeMismatch t found)
  Typed a => if anyTy a == t then termAt t x else refuse env (TypeMismatch t found)

termAny : Catalog -> Term ctx -> AnyExpr ctx
termAny _ (Typed a) = a
termAny cat (Untyped v) = MkAnyExpr (defaultTy cat v) (ELit (defaultTy cat v) (untypedLiteral v))

argsAt : (ts : List ScalarTy) -> List (Term ctx) -> Outcome (Args ctx ts)
argsAt [] [] = Done ArgNil
argsAt (t :: ts) (a :: as) = andThen (termAt t a) (\x => mapOutcome (ArgCons x) (argsAt ts as))
argsAt _ _ = ice "a function applied to the wrong number of arguments"

cmpOf : CompareOp -> CmpOp
cmpOf CompareEq = CmpEq
cmpOf CompareNe = CmpNe
cmpOf CompareLt = CmpLt
cmpOf CompareLe = CmpLe
cmpOf CompareGt = CmpGt
cmpOf CompareGe = CmpGe

-- `op` applied to two terms at one type.
compareAtTy : CmpOp -> (t : ScalarTy) -> Term ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAtTy op t l r =
  let f = FnCompare op t in
  andThen (argsAt (paramList (scalarSig f)) [l, r]) (\as => case asTyped TyBool (MkAnyExpr _ (EApply f as)) of
    IsTyped e => Done e
    NotTyped _ => ice "a comparison not of bool type")

-- `op` applied to two terms at the type they meet at.
compareAt : Catalog -> CmpOp -> Term ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAt cat op l r = compareAtTy op (unifyTy cat [l, r]) l r

||| Whether PostgreSQL's `=` at a type is value identity (what an equality fact needs): never a float's (-0 = 0), a
||| refinement type's by its base (Check.Schema's `baseIdentity`, recorded in the catalogue), and not decided for a
||| range, a vector, a search document, a sum or a set.
eqIdentity : Catalog -> ScalarTy -> Bool
eqIdentity _ TyFloat4 = False
eqIdentity _ TyFloat8 = False
eqIdentity _ (TyRange _) = False
eqIdentity _ (TyVector _) = False
eqIdentity _ (TySearch _) = False
eqIdentity _ (TySum _) = False
eqIdentity _ (TySet _) = False
eqIdentity cat (TyRefinement q) = case lookupMap (qualText q) (catTypes cat) of
  Found (RefinementEntry _ identity) => identity
  _ => False
eqIdentity _ _ = True

isEquality : CmpOp -> Bool
isEquality CmpEq = True
isEquality CmpNe = True
isEquality _ = False

||| The type two operands are compared at: one type (two typed operands of two types are refused), where `=` is
||| identity for an equality, and where PostgreSQL defines the ordering (Scalar.Registry's `fnDefined`, the one rule);
||| a literal operand must fit it.
comparedAt : Env -> CmpOp -> Term ctx -> Term ctx -> Outcome ScalarTy
comparedAt env op l r = case (l, r) of
    (Typed a, Typed b) => if anyTy a == anyTy b then decide (anyTy a) else notYet env "a comparison of two types"
    _ => let t = unifyTy (envCat env) [l, r] in andThen (fits t l) (\_ => andThen (fits t r) (\_ => decide t))
  where
    decide : ScalarTy -> Outcome ScalarTy
    decide t = if isEquality op
      then (if eqIdentity (envCat env) t then Done t else notYet env "an equality of this type")
      else (if fnDefined (FnCompare op t) then Done t else notYet env "an ordering of this type")
    fits : ScalarTy -> Term ctx -> Outcome ()
    fits t (Untyped v) = if litFits v t then Done () else refuse env (TypeMismatch t (defaultTy (envCat env) v))
    fits _ (Typed _) = Done ()

fitting : ScalarTy -> UntypedLit -> Outcome Literal
fitting t v = if litFits v t then Done (untypedLiteral v) else ice ("an in-list value of another kind than " ++ scalarTyKey t)

-- A list element of `in` at the tested term's type: an untyped literal that fits it, or a typed one of that type.
valueAt : Catalog -> ScalarTy -> ValueDesc -> Outcome Literal
valueAt cat t (ValueTyped ty s) = andThen (scalarOf cat ty) (\u =>
  if u == t then Done (LitTyped s) else ice ("an in-list value of type " ++ scalarTyKey u ++ " beside " ++ scalarTyKey t))
valueAt _ t (ValueText x) = fitting t (UText x)
valueAt _ t (ValueInteger (MkIntegerText x _)) = fitting t (UInteger (cast x))
valueAt _ t (ValueDecimal (MkDecimalText x _)) = fitting t (UDecimal x)
valueAt _ t (ValueBoolean b) = fitting t (UBool b)

-- The attribute of a row of the context, by name.
colAt : (ctx : List Heading) -> Nat -> String -> Outcome (AnyExpr ctx)
colAt ctx row a = case lookupRow ctx row of
  RowMissing => ice ("row " ++ show row ++ " is outside the row context")
  RowFound h r => case lookupColNamed h a of
    ColFound t c => Done (MkAnyExpr t (ECol r c))
    ColMissing => ice ("attribute " ++ a ++ " is not in " ++ qualText (relation h))

||| Whether atom i of a rule holds attribute a: refused at the term's node when the rule has no atom i, or its atom
||| lacks the attribute.
atomAttr : Env -> List Heading -> Nat -> String -> Outcome ()
atomAttr env hs i a = case indexList i hs of
  Missing => notYet env "an attribute of an atom the rule does not hold"
  Found h => if elem a (map attributeName (attributes h)) then Done ()
             else refuse env (UnknownAttribute (relation h) a NoNearest)

attrRef : Env -> (ctx : List Heading) -> Nat -> String -> Outcome (AnyExpr ctx)
attrRef env ctx i a = case envAttr env of
  RegionAtoms n b hs => andThen (atomAttr env hs i a) (\_ => colAt ctx (b + minus (minus n i) 1) a)
  BindingRow row hs => andThen (atomAttr env hs i a) (\_ => colAt ctx row (flatName i a))
  NoAtoms => ice ("attribute " ++ a ++ " outside a rule")

claimTy : Catalog -> String -> String -> Outcome ScalarTy
claimTy cat c a = case lookupMap c (catClaims cat) of
  Missing => ice ("claims " ++ c ++ " are not in the catalogue")
  Found as => case filter (\(Desc.Ast.MkAttribute n _) => nameText n == a) as of
    (Desc.Ast.MkAttribute _ t :: _) => scalarOf cat t
    [] => ice ("claims " ++ c ++ " hold no attribute " ++ a)

sumArmAttrs : Catalog -> ScalarTy -> String -> Outcome (List AttributeDesc)
sumArmAttrs cat (TySum q) tag = andThen (typeEntry cat (qualText q)) (\te => case te of
  SumEntry _ arms => case filter (\(t, _) => t == tag) arms of
    ((_, as) :: _) => Done as
    [] => ice ("sum " ++ qualText q ++ " has no tag " ++ tag)
  _ => ice (qualText q ++ " is not a sum type"))
sumArmAttrs _ t _ = ice ("a sum operation on a term of type " ++ scalarTyKey t)

attrTyIn : Catalog -> List AttributeDesc -> String -> Outcome ScalarTy
attrTyIn cat as a = case filter (\(Desc.Ast.MkAttribute n _) => nameText n == a) as of
  (Desc.Ast.MkAttribute _ t :: _) => scalarOf cat t
  [] => ice ("no attribute " ++ a)

fnOf : Catalog -> String -> Outcome FnDesc
fnOf cat n = mapOutcome snd (lookupOr ("function " ++ n ++ " is not in the catalogue") (lookupMap n (catFunctions cat)))

-- The argument types a compute is resolved at: a typed argument's own; a literal's, the first typed sibling's type it
-- fits, else its default (so `substring(text, 1, 3)` resolves at text, int8, int8).
argTypes : Catalog -> List (Term ctx) -> List ScalarTy
argTypes cat ts = map one ts
  where
    sibling : UntypedLit -> List (Term ctx) -> Lookup ScalarTy
    sibling _ [] = Missing
    sibling v (Typed a :: rest) = if litFits v (anyTy a) then Found (anyTy a) else sibling v rest
    sibling v (_ :: rest) = sibling v rest
    one : Term ctx -> ScalarTy
    one (Typed a) = anyTy a
    one (Untyped v) = case sibling v ts of
      Found t => t
      Missing => defaultTy cat v

armsAt : (t : ScalarTy) -> List (String, Term ctx) -> Outcome (List (CaseArm ctx t))
armsAt _ [] = Done []
armsAt t ((tag, v) :: rest) = andThen (termAt t v) (\e => mapOutcome (MkCaseArm tag e ::) (armsAt t rest))

||| Named arguments at their declared parameters' types.
typedNamed : Catalog -> List AttributeDesc -> List (String, Term ctx) -> Outcome (NamedArgs ctx)
typedNamed _ _ [] = Done NamedNil
typedNamed cat ps ((n, v) :: rest) = andThen (attrTyIn cat ps n) (\t =>
  andThen (termAt t v) (\e => mapOutcome (NamedCons n t e) (typedNamed cat ps rest)))

mutual
  ||| A Desc term in a row context, at its own type (a literal stays untyped until its context types it).
  inferTerm : Env -> (ctx : List Heading) -> ExprDesc -> Outcome (Term ctx)
  inferTerm env ctx (ExprAttribute i a) = mapOutcome Typed (attrRef env ctx i (nameText a))
  inferTerm env ctx (ExprOuter a) = case envOuter env of
    Found row => mapOutcome Typed (colAt ctx row (nameText a))
    Missing => ice "a parent attribute outside a nested relation"
  inferTerm env ctx (ExprParam n) = case lookupMap (nameText n) (envParams env) of
    Found t => Done (Typed (MkAnyExpr t (EParam (nameText n) t)))
    Missing => case lookupMap (nameText n) (envRowsParams env) of
      Found _ => notYet env "a relation or pattern parameter as a term"
      Missing => refuse env (UnknownDeclaration DeclQuery (nameText n) NoNearest)
  inferTerm env ctx (ExprClaim c a) =
    mapOutcome (\t => Typed (MkAnyExpr t (EClaim (nameText c) (nameText a) t))) (claimTy (envCat env) (nameText c) (nameText a))
  inferTerm env ctx (ExprField a) = rowAttr env ctx (nameText a)
  inferTerm env ctx (ExprRow a) = rowAttr env ctx (nameText a)
  inferTerm env ctx (ExprLiteral (ValueTyped t s)) =
    mapOutcome (\ty => Typed (MkAnyExpr ty (ELit ty (LitTyped s)))) (scalarOf (envCat env) t)
  inferTerm env ctx (ExprLiteral (ValueText s)) = Done (Untyped (UText s))
  inferTerm env ctx (ExprLiteral (ValueInteger (MkIntegerText t _))) = Done (Untyped (UInteger (cast t)))
  inferTerm env ctx (ExprLiteral (ValueDecimal (MkDecimalText d _))) = Done (Untyped (UDecimal d))
  inferTerm env ctx (ExprLiteral (ValueBoolean b)) = Done (Untyped (UBool b))
  inferTerm _ _ ExprTransactionTime = Done (Typed (MkAnyExpr TyTimestamp ETransactionTime))
  inferTerm env ctx (ExprCompute fn args) = andThen (inferList env ctx args) (\ts =>
    case resolveCompute fn (argTypes (envCat env) ts) of
      Missing => ice ("compute " ++ computeFnText fn ++ " has no signature at its argument types")
      Found f => mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) ts))
  inferTerm env ctx (ExprCompare op l r) =
    andThen (both (inferTerm (under env [AtKey "left"]) ctx l) (inferTerm (under env [AtKey "right"]) ctx r)) (\(l', r') =>
      andThen (comparedAt env (cmpOf op) l' r') (\t => mapOutcome (Typed . MkAnyExpr TyBool) (compareAtTy (cmpOf op) t l' r')))
  inferTerm env ctx (ExprAnd (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (EAnd x' xs'))) (both (boolTerm (under at [AtIndex 0]) ctx x) (boolList at 1 ctx xs))
  inferTerm env ctx (ExprOr (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (EOr x' xs'))) (both (boolTerm (under at [AtIndex 0]) ctx x) (boolList at 1 ctx xs))
  inferTerm env ctx (ExprNot x) = mapOutcome (\x' => Typed (MkAnyExpr TyBool (ENot x'))) (boolTerm (under env [AtKey "arg"]) ctx x)
  inferTerm env ctx (ExprCond p a b) =
    andThen (both (boolTerm (under env [AtKey "pred"]) ctx p) (both (inferTerm (under env [AtKey "whenTrue"]) ctx a) (inferTerm (under env [AtKey "whenFalse"]) ctx b))) (\(p', a', b') =>
      let t = unifyTy (envCat env) [a', b'] in
      andThen (termAt t a') (\x => mapOutcome (\y => Typed (MkAnyExpr t (ECond p' x y))) (termAt t b')))
  inferTerm env ctx (ExprBetween x lo hi) =
    andThen (both (inferTerm env ctx x) (both (inferTerm env ctx lo) (inferTerm env ctx hi))) (\(x', lo', hi') =>
      let t = unifyTy (envCat env) [x', lo', hi'] in
      andThen (compareAtTy CmpGe t x' lo') (\a =>
        mapOutcome (\b => Typed (MkAnyExpr TyBool (EAnd a [b]))) (compareAtTy CmpLe t x' hi')))
  inferTerm env ctx (ExprIn x (MkNonEmpty v vs)) = andThen (inferTerm env ctx x) (\x' =>
    let t = termTy (envCat env) x' in
    andThen (termAt t x') (\e => andThen (valueAt (envCat env) t v) (\l =>
      mapOutcome (\ls => Typed (MkAnyExpr TyBool (EIn e l ls))) (outcomeList (valueAt (envCat env) t) vs))))
  inferTerm env ctx (ExprCast to x) = andThen (both (inferTerm env ctx x) (scalarOf (envCat env) to)) (\(x', target) =>
    let f = FnCast (termTy (envCat env) x') target in
    mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [x']))
  inferTerm env ctx (ExprCall fn args) = andThen (both (fnOf (envCat env) (nameText fn)) (inferNamed env ctx args)) (\(fd, raw) =>
    case fd of
      MkFn _ params (ReturnsScalar rt) _ _ _ => andThen (scalarOf (envCat env) rt) (\t =>
        mapOutcome (\as => Typed (MkAnyExpr t (ECall (nameText fn) t as))) (typedNamed (envCat env) params raw))
      _ => ice ("function " ++ nameText fn ++ " returns rows, read as a scalar"))
  inferTerm env ctx (ExprSumTag x) = andThen (inferTerm env ctx x) (\x' => case termTy (envCat env) x' of
    TySum q => mapOutcome (\e => Typed (MkAnyExpr TyText (ESumTag TyText e))) (termAt (TySum q) x')
    t => ice ("the tag of a term of type " ++ scalarTyKey t))
  inferTerm env ctx (ExprSumAttribute x tag a) = andThen (inferTerm env ctx x) (\x' =>
    let st = termTy (envCat env) x' in
    andThen (sumArmAttrs (envCat env) st (nameText tag)) (\as => andThen (attrTyIn (envCat env) as (nameText a)) (\t =>
      mapOutcome (\e => Typed (MkAnyExpr t (ESumField e (nameText tag) (nameText a) t))) (termAt st x'))))
  inferTerm env ctx (ExprSumMake s tag args) = andThen (both (sumQual (envCat env) (nameText s)) (inferNamed env ctx args)) (\(q, raw) =>
    andThen (sumArmAttrs (envCat env) (TySum q) (nameText tag)) (\as =>
      mapOutcome (\na => Typed (MkAnyExpr (TySum q) (ESumMake (TySum q) (nameText tag) na))) (typedNamed (envCat env) as raw)))
  inferTerm env ctx (ExprCases x (MkNonEmpty a as)) = andThen (both (inferTerm env ctx x) (both (armTerm env ctx a) (armTerms env ctx as))) (\(x', arm0, arms0) =>
    let arms = arm0 :: arms0 in
    let st = termTy (envCat env) x' in
    andThen (termAt st x') (\subject =>
      let t = unifyTy (envCat env) (map snd arms) in
      andThen (armsAt t arms) (\arms' => case arms' of
        (first :: rest) => Done (Typed (MkAnyExpr t (ECases subject first rest)))
        [] => ice "a case analysis with no arm")))
  inferTerm env _ (ExprSemijoin _ _) = notYet env "a semijoin inside a scalar term (only a conjunct is lowered)"
  inferTerm env _ (ExprAntijoin _ _) = notYet env "an antijoin inside a scalar term (only a conjunct is lowered)"
  inferTerm env _ (ExprConstantAt r _ _) = notYet env ("a constant lookup in " ++ nameText r)
  inferTerm env _ (ExprConstantHas r _) = notYet env ("a constant membership in " ++ nameText r)
  inferTerm _ _ ExprValue = ice "a checked value outside a refinement's check"
  inferTerm _ _ (ExprInput _) = ice "a flow input in a program"
  inferTerm _ _ (ExprOutput _) = ice "a flow output in a program"
  inferTerm _ _ ExprElement = ice "a flow element in a program"
  inferTerm _ _ (ExprElementAttribute _) = ice "a flow element in a program"

  rowAttr : Env -> (ctx : List Heading) -> String -> Outcome (Term ctx)
  rowAttr env ctx a = case envRow env of
    Found row => mapOutcome Typed (colAt ctx row a)
    Missing => ice ("attribute " ++ a ++ " of a row outside a guard or policy")

  inferList : Env -> (ctx : List Heading) -> List ExprDesc -> Outcome (List (Term ctx))
  inferList _ _ [] = Done []
  inferList env ctx (x :: xs) = mapOutcome (\(x', xs') => x' :: xs') (both (inferTerm env ctx x) (inferList env ctx xs))

  boolTerm : Env -> (ctx : List Heading) -> ExprDesc -> Outcome (Expr ctx TyBool)
  boolTerm env ctx x = andThen (inferTerm env ctx x) (termFor env TyBool)

  ||| Predicates at positions j, j + 1, ... below a node.
  boolList : Env -> Nat -> (ctx : List Heading) -> List ExprDesc -> Outcome (List (Expr ctx TyBool))
  boolList _ _ _ [] = Done []
  boolList env j ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (boolTerm (under env [AtIndex j]) ctx x) (boolList env (S j) ctx xs))

  inferNamed : Env -> (ctx : List Heading) -> List ArgumentDesc -> Outcome (List (String, Term ctx))
  inferNamed _ _ [] = Done []
  inferNamed env ctx (MkArgument n v :: rest) =
    mapOutcome (\(v', rest') => (nameText n, v') :: rest') (both (inferTerm env ctx v) (inferNamed env ctx rest))

  armTerm : Env -> (ctx : List Heading) -> CaseArmDesc -> Outcome (String, Term ctx)
  armTerm env ctx (MkCaseArm tag v) = mapOutcome (\v' => (nameText tag, v')) (inferTerm env ctx v)

  armTerms : Env -> (ctx : List Heading) -> List CaseArmDesc -> Outcome (List (String, Term ctx))
  armTerms _ _ [] = Done []
  armTerms env ctx (a :: rest) = mapOutcome (\(a', rest') => a' :: rest') (both (armTerm env ctx a) (armTerms env ctx rest))

-- `namedArgs` for atoms' arguments (a call's): inferred, then typed at the parameters.
namedArgs : Env -> (ctx : List Heading) -> List AttributeDesc -> List ArgumentDesc -> Outcome (NamedArgs ctx)
namedArgs env ctx ps args = andThen (inferNamed env ctx args) (typedNamed (envCat env) ps)

||| A Desc term at a demanded type, refused at its node when it has another.
checkTerm : Env -> (ctx : List Heading) -> (t : ScalarTy) -> ExprDesc -> Outcome (Expr ctx t)
checkTerm env ctx t x = andThen (inferTerm env ctx x) (termFor env t)

------------------------------------------------------------------------------------------------------------------------
-- Rules: match regions
------------------------------------------------------------------------------------------------------------------------

record SomeAtom (renv : List Heading) (cenv : List Heading) where
  constructor MkSomeAtom
  atomHeading : Heading
  someAtom : Atom renv cenv atomHeading

record SomeAtoms (renv : List Heading) (cenv : List Heading) where
  constructor MkSomeAtoms
  atomsOut : List Heading
  atomList : Atoms renv cenv atomsOut

||| A relation with its heading.
public export
record RelOut (renv : List Heading) (cenv : List Heading) where
  constructor MkRelOut
  outHeading : Heading
  outRel : Rel renv cenv outHeading

||| A rule's head: a heading the description declares (a derived relation's), or one read off its projection.
data Target : Type where
  Declared : Heading -> Target
  Inferred : QualName -> Target

truthHeading : String -> Heading
truthHeading layer = MkHeading (MkQualName (MkSchemaName layer) "true") [] Refl

atomOf : Env -> (renv : List Heading) -> (cenv : List Heading) -> SourceDesc -> Outcome (SomeAtom renv cenv)
atomOf env _ _ (SourceRelation n) =
  mapOutcome (\(MkSomeRef h r) => MkSomeAtom h (AtomRel r)) (relRefOf (envCat env) (nameText n))
atomOf env _ _ (SourceRelationParam n) = case lookupMap (nameText n) (envRowsParams env) of
  Found h => Done (MkSomeAtom h (AtomRows (nameText n) h))
  Missing => ice ("rows parameter " ++ nameText n ++ " is not declared")
atomOf env renv _ SourceSelf = case envSelf env of
  Found p => case lookupRow renv p of
    RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
    RowMissing => ice "a recursion's own rows outside the relation environment"
  Missing => ice "a recursion's own rows outside a recursive relation"
atomOf env _ cenv (SourceCall fn args) = andThen (fnOf (envCat env) (nameText fn)) (\fd => case fd of
  MkFn _ params (ReturnsRelation hd _) _ _ _ =>
    andThen (headingOf (envCat env) (MkQualName (MkSchemaName (envLayer env)) (nameText fn)) (neToList hd)) (\h =>
      mapOutcome (\as => MkSomeAtom h (AtomCall (nameText fn) h as)) (namedArgs env cenv params args))
  _ => ice ("function " ++ nameText fn ++ " returns a scalar, read as rows"))
atomOf env _ _ (SourceQuery n _) = notYet env ("the named query " ++ nameText n ++ " read as an atom")

buildAtoms : Env -> (renv : List Heading) -> (cenv : List Heading) -> List AtomDesc -> Outcome (SomeAtoms renv cenv)
buildAtoms env renv cenv ds = go (MkSomeAtoms cenv AtomsNil) ds
  where
    go : SomeAtoms renv cenv -> List AtomDesc -> Outcome (SomeAtoms renv cenv)
    go acc [] = Done acc
    go (MkSomeAtoms out as) (MkAtom src _ :: rest) = andThen (atomOf env renv cenv src) (\(MkSomeAtom h a) =>
      go (MkSomeAtoms (h :: out) (AtomsSnoc as a)) rest)

-- An atom's bindings as equality conjuncts over the region (the environment reads the rule's atoms). A binding is an
-- equality: one of an attribute to a term of another type, at a type whose `=` is not identity, or to a literal that
-- does not fit, is refused at the binding's node (`comparedAt`, as a selection's equality).
bindingConjuncts : Env -> (out : List Heading) -> List AtomDesc -> Outcome (List (Expr out TyBool))
bindingConjuncts env out ds = go Z ds
  where
    one : Env -> Nat -> String -> ExprDesc -> Outcome (Expr out TyBool)
    one at i a v = andThen (both (attrRef at out i a) (inferTerm (under at [AtKey "value"]) out v)) (\(lhs, rhs) =>
      let bound = case rhs of
                    Typed b => if anyTy b == anyTy lhs then comparedAt at CmpEq (Typed lhs) rhs
                               else notYet at "a binding of two types"
                    Untyped _ => comparedAt at CmpEq (Typed lhs) rhs in
      andThen bound (\t => compareAtTy CmpEq t (Typed lhs) rhs))
    binds : Nat -> Nat -> List BindingDesc -> Outcome (List (Expr out TyBool))
    binds _ _ [] = Done []
    binds i k (MkBinding a v :: rest) =
      mapOutcome (\(x, xs) => x :: xs)
        (both (one (under env [AtKey "atoms", AtIndex i, AtKey "bindings", AtIndex k]) i (nameText a) v) (binds i (S k) rest))
    go : Nat -> List AtomDesc -> Outcome (List (Expr out TyBool))
    go _ [] = Done []
    go i (MkAtom _ bs :: rest) = mapOutcome (\(xs, ys) => xs ++ ys) (both (binds i Z bs) (go (S i) rest))

-- A selection conjunct: a scalar predicate (with its position in the selection), or a semijoin (True) or antijoin
-- (False) the rule lowers to a dependent join.
data Conjunct = Plain Nat ExprDesc | Correlated Bool SourceDesc (List BindingDesc)

classify : (Nat, ExprDesc) -> Conjunct
classify (_, ExprSemijoin src bs) = Correlated True src bs
classify (_, ExprAntijoin src bs) = Correlated False src bs
classify (j, e) = Plain j e

-- The scalar conjuncts, each a predicate refused at its own node (`node j`, below the environment's).
plains : Env -> (Nat -> List JsonSegment) -> (out : List Heading) -> List Conjunct -> Outcome (List (Expr out TyBool))
plains _ _ _ [] = Done []
plains env node out (Plain j e :: rest) =
  mapOutcome (\(x, xs) => x :: xs) (both (boolTerm (under env (node j)) out e) (plains env node out rest))
plains env node out (_ :: rest) = plains env node out rest

correlateds : List Conjunct -> List (Bool, SourceDesc, List BindingDesc)
correlateds [] = []
correlateds (Correlated b s bs :: rest) = (b, s, bs) :: correlateds rest
correlateds (_ :: rest) = correlateds rest

projFrom : (fs : List Attribute) -> List (String, AnyExpr ctx) -> Outcome (Proj ctx fs)
projFrom [] _ = Done ProjNil
projFrom (f :: fs) named = case filter (\(n, _) => n == attributeName f) named of
  ((_, a) :: _) => case asTyped (attributeTy f) a of
    IsTyped e => mapOutcome (ProjCons e) (projFrom fs named)
    NotTyped t => ice ("attribute " ++ attributeName f ++ " computed at type " ++ scalarTyKey t)
  [] => ice ("no term for attribute " ++ attributeName f)

aggOf : AggregateFn -> AggFn
aggOf AggregateSum = AggSum
aggOf AggregateMean = AggMean
aggOf AggregateMin = AggMin
aggOf AggregateMax = AggMax

-- PostgreSQL's result type of an aggregate over an argument type.
aggResultTy : AggregateFn -> ScalarTy -> ScalarTy
aggResultTy AggregateSum TyInt2 = TyInt8
aggResultTy AggregateSum TyInt4 = TyInt8
aggResultTy AggregateSum TyInt8 = TyNumeric NumericAny
aggResultTy AggregateSum TyNatural = TyNumeric NumericAny
aggResultTy AggregateSum (TyNumeric _) = TyNumeric NumericAny
aggResultTy AggregateMean TyFloat4 = TyFloat8
aggResultTy AggregateMean TyFloat8 = TyFloat8
aggResultTy AggregateMean _ = TyNumeric NumericAny
aggResultTy _ t = t

isAggregating : List ProjectedDesc -> Bool
isAggregating [] = False
isAggregating (MkProjected _ (HeadTerm _) :: rest) = isAggregating rest
isAggregating (_ :: _) = True

-- A head attribute and its term, before a heading is fixed.
data HeadItem : List Heading -> Type where
  KeyItem : String -> AnyExpr ctx -> HeadItem ctx
  CountItem : String -> HeadItem ctx
  AggItem : String -> AggregateFn -> AnyExpr ctx -> HeadItem ctx

headItems : Env -> (out : List Heading) -> Nat -> List ProjectedDesc -> Outcome (List (HeadItem out))
headItems _ _ _ [] = Done []
headItems env out j (MkProjected n h :: rest) = mapOutcome (\(i, is) => i :: is) (both (item h) (headItems env out (S j) rest))
  where
    at : Env
    at = under env [AtKey "projection", AtIndex j, AtKey "head"]
    item : HeadDesc -> Outcome (HeadItem out)
    item (HeadTerm v) = mapOutcome (KeyItem (nameText n) . termAny (envCat env)) (inferTerm (under at [AtKey "value"]) out v)
    item HeadCount = Done (CountItem (nameText n))
    item (HeadAggregate fn a) = mapOutcome (AggItem (nameText n) fn . termAny (envCat env)) (inferTerm (under at [AtKey "arg"]) out a)

itemField : HeadItem ctx -> Attribute
itemField (KeyItem n a) = MkAttribute n (anyTy a)
itemField (CountItem n) = MkAttribute n TyInt8
itemField (AggItem n fn a) = MkAttribute n (aggResultTy fn (anyTy a))

targetHeading : Target -> List (HeadItem ctx) -> Outcome Heading
targetHeading (Declared hd) _ = Done hd
targetHeading (Inferred q) items = headingNamed q (map itemField items)

-- The inner relation of an aggregation: every grouping term (`k:name`) and aggregate argument (`a:name`).
innerNamed : List (HeadItem ctx) -> List (String, AnyExpr ctx)
innerNamed [] = []
innerNamed (KeyItem n a :: rest) = ("k:" ++ n, a) :: innerNamed rest
innerNamed (CountItem _ :: rest) = innerNamed rest
innerNamed (AggItem n _ a :: rest) = ("a:" ++ n, a) :: innerNamed rest

grouping : (ctx : List Heading) -> (fs : List Attribute) -> List (HeadItem out) -> Outcome (Grouping ctx fs)
grouping _ [] _ = Done GroupNil
grouping ctx (f :: fs) items = case filter (named (attributeName f)) items of
    (KeyItem n _ :: _) => andThen (colAt ctx 0 ("k:" ++ n)) (\a => case asTyped (attributeTy f) a of
      IsTyped e => mapOutcome (GroupKey e) (grouping ctx fs items)
      NotTyped _ => ice ("grouping attribute " ++ n ++ " at another type"))
    (CountItem _ :: _) =>
      mapOutcome (GroupAgg AggCount (MkAnyExpr TyInt8 (ELit TyInt8 (LitInteger 1)))) (grouping ctx fs items)
    (AggItem n fn _ :: _) => andThen (colAt ctx 0 ("a:" ++ n)) (\a => mapOutcome (GroupAgg (aggOf fn) a) (grouping ctx fs items))
    [] => ice ("no head term for attribute " ++ attributeName f)
  where
    named : String -> HeadItem out -> Bool
    named s (KeyItem n _) = n == s
    named s (CountItem n) = n == s
    named s (AggItem n _ _) = n == s

||| A rule's head over its region: a projection, or an aggregation over the region's bindings.
buildHead : Env -> (renv : List Heading) -> (cenv : List Heading) -> (out : List Heading) -> Atoms renv cenv out
         -> List (Expr out TyBool) -> Target -> List ProjectedDesc -> SetOrBag -> Outcome (RelOut renv cenv)
buildHead env renv cenv out atoms sel target ps sb = andThen (headItems env out Z ps) (\items =>
  andThen (targetHeading target items) (\hd =>
  if isAggregating ps
    then
      let named = innerNamed items in
      andThen (headingNamed (MkQualName (MkSchemaName (envLayer env)) (qualText (relation hd) ++ ":grouped"))
                 (map (\(n, a) => MkAttribute n (anyTy a)) named)) (\inner =>
      andThen (projFrom (attributes inner) named) (\p =>
        mapOutcome (\g => MkRelOut hd (mkGroupBy hd (mkJoin inner atoms sel p BagHead) g))
          (grouping (inner :: cenv) (attributes hd) items)))
    else mapOutcome (\p => MkRelOut hd (mkJoin hd atoms sel p sb)) (projFrom (attributes hd) (keyed items))))
  where
    keyed : List (HeadItem out) -> List (String, AnyExpr out)
    keyed [] = []
    keyed (KeyItem n a :: rest) = (n, a) :: keyed rest
    keyed (_ :: rest) = keyed rest

||| One semijoin or antijoin conjunct as a dependent join over the current relation (heading `b`): its source atom
||| under the current row, its bindings equalities between the source's attributes and terms over that row.
||| `envB` reads terms over `b :: cenv`.
correlate : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Rel renv cenv b
        -> (Bool, SourceDesc, List BindingDesc) -> Outcome (Rel renv cenv b)
correlate envB renv cenv b cur (semi, src, bs) =
  andThen (atomOf envB renv (b :: cenv) src) (\(MkSomeAtom sh a) =>
    let envI = shiftRows 1 envB in
    andThen (binds envI (sh :: b :: cenv) bs) (\conj =>
      let inner = mkJoin (truthHeading (envLayer envB)) (AtomsSnoc AtomsNil a) conj ProjNil SetHead in
      Done (if semi then mkDJoin DSemi cur inner SemiOut else mkDJoin DAnti cur inner AntiOut)))
  where
    binds : Env -> (out : List Heading) -> List BindingDesc -> Outcome (List (Expr out TyBool))
    binds _ _ [] = Done []
    binds e out (MkBinding at v :: rest) = andThen (colAt out 0 (nameText at)) (\lhs =>
      andThen (inferTerm e out v) (\rhs => andThen (compareAt (envCat e) CmpEq (Typed lhs) rhs) (\eq =>
        mapOutcome (eq ::) (binds e out rest))))

correlateAll : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Rel renv cenv b
         -> List (Bool, SourceDesc, List BindingDesc) -> Outcome (Rel renv cenv b)
correlateAll _ _ _ _ cur [] = Done cur
correlateAll envB renv cenv b cur (c :: cs) = andThen (correlate envB renv cenv b cur c) (\cur' => correlateAll envB renv cenv b cur' cs)

||| A rule as a relation. With no semijoin or antijoin conjunct it is one region; otherwise the region's bindings are
||| one row (`i:a`), each correlated conjunct a dependent join over it, and the head a region over that row.
buildRule : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
         -> Outcome (RelOut renv cenv)
buildRule env renv cenv target (MkRule ads selection projection) sb =
  andThen (buildAtoms env renv cenv ads) (\(MkSomeAtoms out atoms) =>
    let n = atomsCount atoms
        hs = reverse (atomHeadings out n)
        envR = { envAttr := RegionAtoms n 0 hs } (shiftRows n env)
        conj = map classify (indexed selection) in
    andThen (both (bindingConjuncts envR out ads) (plains envR (\j => [AtKey "selection", AtIndex j]) out conj)) (\(bs, ps) =>
      case correlateds conj of
        [] => buildHead envR renv cenv out atoms (bs ++ ps) target (neToList projection) sb
        corr => andThen (flatHeading out n) (\b =>
          andThen (projFrom (attributes b) (flatNamed out n)) (\pb =>
            let cur0 = mkJoin b atoms (bs ++ ps) pb BagHead
                envB = { envAttr := BindingRow 0 hs } (shiftRows 1 env) in
            andThen (correlateAll envB renv cenv b cur0 corr) (\cur =>
              let envF = shiftLet envB
                  single = AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl)) in
              mapOutcome (\(MkRelOut hd body) => MkRelOut hd (mkLet cur body))
                (buildHead envF (b :: renv) cenv (b :: cenv) single [] target (neToList projection) sb))))))
  where
    atomHeadings : List Heading -> Nat -> List Heading
    atomHeadings _ Z = []
    atomHeadings [] _ = []
    atomHeadings (h :: hs) (S k) = h :: atomHeadings hs k
    -- (row, atom index, heading) of each atom: atom i is row n - 1 - i.
    rows : List Heading -> Nat -> List (Nat, Nat, Heading)
    rows hs k = zipWith (\r, h => (r, minus (minus k r) 1, h)) (iterateN k S Z) (atomHeadings hs k)
      where
        iterateN : Nat -> (Nat -> Nat) -> Nat -> List Nat
        iterateN Z _ _ = []
        iterateN (S m) f x = x :: iterateN m f (f x)
    flatHeading : List Heading -> Nat -> Outcome Heading
    flatHeading hs k = headingNamed (MkQualName (MkSchemaName (envLayer env)) "binding")
      (concatMap (\(_, i, h) => map (\f => MkAttribute (flatName i (attributeName f)) (attributeTy f)) (attributes h)) (rows hs k))
    flatNamed : (o : List Heading) -> Nat -> List (String, AnyExpr o)
    flatNamed o k = concatMap (\(r, i, h) => concatMap (\f => case lookupRow o r of
        RowFound rh rix => case lookupColNamed rh (attributeName f) of
          ColFound t c => [(flatName i (attributeName f), MkAnyExpr t (ECol rix c))]
          ColMissing => []
        RowMissing => []) (attributes h)) (rows o k)

------------------------------------------------------------------------------------------------------------------------
-- Relation expressions: nested-relational normal form
------------------------------------------------------------------------------------------------------------------------

||| A read's paging: none, or a page form over its stated order.
public export
data PageSpec : Type where
  Unpaged : PageSpec
  Paged : List (Nat, Logical.Rel.Direction) -> PageForm -> PageSpec

||| A nested plan with its result type.
public export
record SomePlan (renv : List Heading) (cenv : List Heading) where
  constructor MkSomePlan
  planTy : OutTy
  somePlan : NestedPlan renv cenv planTy

record SomeChildren (renv : List Heading) (ctx : List Heading) where
  constructor MkSomeChildren
  kidTys : List OutChild
  kids : Children renv ctx kidTys

-- A relation expression part-built: its root, order, children (read under the root's row) and paging.
record Shaped (renv : List Heading) (cenv : List Heading) where
  constructor MkShaped
  shHeading : Heading
  shRel : Rel renv cenv shHeading
  shOrder : ResultOrder
  shChildren : List (String, Cardinality, SomePlan renv (shHeading :: cenv))
  shPage : PageSpec

childrenOf : List (String, Cardinality, SomePlan renv ctx) -> SomeChildren renv ctx
childrenOf [] = MkSomeChildren [] NoChildren
childrenOf ((n, c, MkSomePlan t p) :: rest) = case childrenOf rest of
  MkSomeChildren tys ks => MkSomeChildren (MkOutChild n c t :: tys) (Child n c p ks)

toPlan : Shaped renv cenv -> SomePlan renv cenv
toPlan (MkShaped h r o cs _) = case childrenOf cs of
  MkSomeChildren tys ks => MkSomePlan (OutNode h tys) (MkNestedPlan r o ks)

dirOf : Desc.Ast.Direction -> Logical.Rel.Direction
dirOf Ascending = Asc
dirOf Descending = Desc

orderCols : Heading -> List OrderingDesc -> Outcome (List (Nat, Logical.Rel.Direction))
orderCols _ [] = Done []
orderCols h (MkOrdering a d :: rest) = case indexOf (nameText a) (map attributeName (attributes h)) of
  Found p => mapOutcome ((p, dirOf d) ::) (orderCols h rest)
  Missing => ice ("an order names " ++ nameText a ++ ", not an attribute of the result")

allAscending : Heading -> List (Nat, Logical.Rel.Direction)
allAscending h = go Z (attributes h)
  where
    go : Nat -> List Attribute -> List (Nat, Logical.Rel.Direction)
    go _ [] = []
    go n (_ :: fs) = (n, Asc) :: go (S n) fs

orderByOf : (h : Heading) -> List (Nat, Logical.Rel.Direction) -> Outcome (OrderBy (h :: cenv))
orderByOf h cols = case keys cols of
    Found (k :: ks) => Done (MkOrderBy k ks)
    Found [] => ice ("an order over " ++ qualText (relation h) ++ " with no attribute")
    Missing => ice "an order names a position outside its heading"
  where
    keys : List (Nat, Logical.Rel.Direction) -> Lookup (List (OrderKey (h :: cenv)))
    keys [] = Found []
    keys ((p, d) :: rest) = case (lookupColAt h p, keys rest) of
      (ColFound t c, Found ks) => Found (MkOrderKey (MkAnyExpr t (ECol (MkRowIx Z Refl) c)) d :: ks)
      _ => Missing

-- A count: an int8 literal, or an int8 parameter (the checker types a count's parameter int8).
countOf : Env -> CountDesc -> Outcome (Expr cenv TyInt8)
countOf _ (CountLiteral n) = Done (ELit TyInt8 (LitInteger (safeInteger n)))
countOf env (CountParam p) = case lookupMap (nameText p) (envParams env) of
  Found TyInt8 => Done (EParam (nameText p) TyInt8)
  Found t => ice ("count parameter " ++ nameText p ++ " of type " ++ scalarTyKey t)
  Missing => ice ("count parameter " ++ nameText p ++ " is not declared")

-- A relation built at a declared heading, read at it (the decision C-CORE's Types gives).
atHeading : (h : Heading) -> RelOut renv cenv -> Lookup (Rel renv cenv h)
atHeading h (MkRelOut h' r) = case sameHeading h' h of
  HeadingsEqual Refl => Found r
  HeadingsDiffer => Missing

-- The arms of a union of rules, every arm at the first arm's heading.
buildArms : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> NonEmpty RuleDesc
         -> Outcome (RelOut renv cenv)
buildArms env renv cenv target (MkNonEmpty r rs) = andThen (buildRule (under env [AtIndex 0]) renv cenv target r SetHead) (\first =>
    andThen (rest (outHeading first) 1 rs) (\others => case others of
      [] => Done first
      (b :: bs) => Done (MkRelOut (outHeading first) (mkFacetUnion (outRel first) b bs))))
  where
    rest : (h : Heading) -> Nat -> List RuleDesc -> Outcome (List (Rel renv cenv h))
    rest _ _ [] = Done []
    rest h j (x :: xs) = andThen (buildRule (under env [AtIndex j]) renv cenv (Declared h) x SetHead) (\o => case atHeading h o of
      Found r' => mapOutcome (r' ::) (rest h (S j) xs)
      Missing => ice "the arms of a union at different headings")

mutual
  ||| A relation expression as a nested plan's parts.
  buildRelExpr : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RelationExprDesc
              -> Outcome (Shaped renv cenv)
  buildRelExpr env renv cenv target (RelRules arms) =
    mapOutcome (\(MkRelOut h r) => MkShaped h r ByResultKey [] Unpaged) (buildArms (under env [AtKey "arms"]) renv cenv target arms)
  buildRelExpr env renv cenv target (RelValues heading tuples) = andThen (headingFor env target heading) (\hd =>
    andThen (outcomeList (litRowOf (attributes hd)) tuples) (\rows =>
      Done (MkShaped hd (mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd rows)) [] (identityProj {ctx = cenv} hd) SetHead)
        ByResultKey [] Unpaged)))
  buildRelExpr env renv cenv target (RelRecursive heading base inductive) = andThen (headingFor env target heading) (\hd =>
    let envI = { envSelf := Found 0 } (shiftLet env) in
    andThen (buildArms (under env [AtKey "base"]) renv cenv (Declared hd) base) (\b =>
      andThen (buildArms (under envI [AtKey "inductive"]) (hd :: renv) cenv (Declared hd) inductive) (\i =>
        case (atHeading hd b, atHeading hd i) of
          (Found br, Found ir) => Done (MkShaped hd (mkFix br ir) ByResultKey [] Unpaged)
          _ => ice "a recursive relation's arms at another heading")))
  buildRelExpr env renv cenv target (RelNest input nm card child) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      let envC = { envOuter := Found 0, envAttr := NoAtoms, envRow := shiftPos 1 (envRow env) } (under env [AtKey "child"])
          q = MkQualName (MkSchemaName (envLayer env)) (qualText (relation (shHeading sh)) ++ "." ++ nameText nm) in
      mapOutcome (\c => { shChildren := shChildren sh ++ [(nameText nm, card, toPlan c)] } sh)
        (buildRelExpr envC renv (shHeading sh :: cenv) (Inferred q) child))
  buildRelExpr env renv cenv target (RelOrder input by) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (orderCols (shHeading sh) (neToList by)) (\cols =>
        mapOutcome (\o => { shRel := mkOrderLimit ExactOrder (shRel sh) o Unlimited, shOrder := ByColumns cols } sh)
          (orderByOf {cenv = cenv} (shHeading sh) cols)))
  buildRelExpr env renv cenv target (RelTake input count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      let cols = case shOrder sh of
                   ByColumns cs => cs
                   ByResultKey => allAscending (shHeading sh) in
      andThen (countOf {cenv = cenv} env count) (\n =>
        mapOutcome (\o => { shRel := mkOrderLimit ExactOrder (shRel sh) o (LimitTo n) } sh)
          (orderByOf {cenv = cenv} (shHeading sh) cols)))
  buildRelExpr env renv cenv target (RelNearest input by count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (orderCols (shHeading sh) [MkOrdering by Ascending]) (\cols =>
        andThen (countOf {cenv = cenv} env count) (\n =>
          mapOutcome (\o => { shRel := mkOrderLimit NearestFirst (shRel sh) o (LimitTo n), shOrder := ByColumns cols } sh)
            (orderByOf {cenv = cenv} (shHeading sh) cols))))
  buildRelExpr env renv cenv target (RelPage input by form) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shOrder := ByColumns cols, shPage := Paged cols form } sh)
        (orderCols (shHeading sh) (neToList by)))

  headingFor : Env -> Target -> NonEmpty AttributeDesc -> Outcome Heading
  headingFor _ (Declared h) _ = Done h
  headingFor env (Inferred q) as = headingOf (envCat env) q (neToList as)

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

andConjuncts : ExprDesc -> List ExprDesc
andConjuncts (ExprAnd (MkNonEmpty x xs)) = andConjuncts x ++ go xs
  where
    go : List ExprDesc -> List ExprDesc
    go [] = []
    go (y :: ys) = andConjuncts y ++ go ys
andConjuncts e = [e]

||| A predicate over one row (its attributes the `field`/`row` leaves) as a relation under that row: its scalar
||| conjuncts a region with no atom, each semijoin or antijoin conjunct a dependent join.
buildRowPred : Env -> (hd : Heading) -> ExprDesc -> Outcome RowPred
buildRowPred env hd e =
  let env0 = { envRow := Found 0, envAttr := NoAtoms, envOuter := Missing } env
      conj = map classify (indexed (andConjuncts e)) in
  andThen (plains env0 (\_ => []) [hd] conj) (\ps =>
    let cur0 = mkJoin (truthHeading (envLayer env)) AtomsNil ps ProjNil SetHead in
    mapOutcome (MkRowPred hd (truthHeading (envLayer env)))
      (correlateAll (shiftRows 1 env0) [] [hd] (truthHeading (envLayer env)) cur0 (correlateds conj)))

-- The predicate that holds of every row.
everyRow : String -> (hd : Heading) -> RowPred
everyRow layer hd = MkRowPred hd (truthHeading layer) (mkJoin (truthHeading layer) AtomsNil [] ProjNil SetHead)

------------------------------------------------------------------------------------------------------------------------
-- Programs
------------------------------------------------------------------------------------------------------------------------

||| A read program: its nested plan over the state, and its paging.
public export
record ReadIR where
  constructor MkReadIR
  readPath : DeclPath
  readAt : JsonPath
  readCardinality : Cardinality
  readParams : List ParamSpec
  readTy : OutTy
  readPlan : NestedPlan [] [] readTy
  readPage : PageSpec

public export
data LogicalProgram : Type where
  ReadLogical : ReadIR -> LogicalProgram
  WriteLogical : WriteIR -> LogicalProgram

export
programPath : LogicalProgram -> DeclPath
programPath (ReadLogical r) = readPath r
programPath (WriteLogical w) = path w

export
programAt : LogicalProgram -> JsonPath
programAt (ReadLogical r) = readAt r
programAt (WriteLogical w) = at w

mutual
  ||| Every relation of a nested plan, each under the rows of its ancestors.
  export
  nestedRoots : (cenv : List Heading) -> (t : OutTy) -> NestedPlan [] cenv t -> List SomeRel
  nestedRoots cenv (OutNode h cs) (MkNestedPlan root _ kids) = MkSomeRel [] cenv h root :: kidRoots (h :: cenv) cs kids

  kidRoots : (ctx : List Heading) -> (cs : List OutChild) -> Children [] ctx cs -> List SomeRel
  kidRoots _ [] NoChildren = []
  kidRoots ctx (MkOutChild _ _ t :: cs) (Child _ _ p ks) = nestedRoots ctx t p ++ kidRoots ctx cs ks

||| Every relation a program evaluates: a read's plan (every nesting depth), a write's inputs, guards and read-backs.
export
programTerms : LogicalProgram -> List SomeRel
programTerms (ReadLogical r) = nestedRoots [] (readTy r) (readPlan r)
programTerms (WriteLogical w) =
  writeReads w ++ concatMap (\(MkReadBack _ t p) => nestedRoots [] t p) (readBacks w)

||| A pass over one relation of a program: the relation replaced, and a log.
public export
0 Visit : Type -> Type
Visit a = {0 cenv : List Heading} -> {0 h : Heading} -> Rel [] cenv h -> Outcome (Rel [] cenv h, List a)

mutual
  travPlan : Visit a -> NestedPlan [] cenv t -> Outcome (NestedPlan [] cenv t, List a)
  travPlan f (MkNestedPlan root o kids) = andThen (f root) (\rr =>
    mapOutcome (\kr => (MkNestedPlan (Builtin.fst rr) o (Builtin.fst kr), Builtin.snd rr ++ Builtin.snd kr)) (travKids f kids))

  travKids : Visit a -> Children [] ctx cs -> Outcome (Children [] ctx cs, List a)
  travKids _ NoChildren = Done (NoChildren, [])
  travKids f (Child n c p ks) = andThen (travPlan f p) (\pr =>
    mapOutcome (\kr => (Child n c (Builtin.fst pr) (Builtin.fst kr), Builtin.snd pr ++ Builtin.snd kr)) (travKids f ks))

travList : (x -> Outcome (x, List a)) -> List x -> Outcome (List x, List a)
travList _ [] = Done ([], [])
travList g (x :: xs) = andThen (g x) (\xr => mapOutcome (\rr => (Builtin.fst xr :: Builtin.fst rr, Builtin.snd xr ++ Builtin.snd rr)) (travList g xs))

travChange : Visit a -> Change -> Outcome (Change, List a)
travChange f (MkChange op th tref ih irel gs asg) = andThen (f irel) (\ir =>
  mapOutcome (\gr => (MkChange op th tref ih (Builtin.fst ir) (Builtin.fst gr) asg, Builtin.snd ir ++ Builtin.snd gr)) (travList guard gs))
  where
    guard : RowPred -> Outcome (RowPred, List a)
    guard (MkRowPred ch ph body) = mapOutcome (\br => (MkRowPred ch ph (Builtin.fst br), Builtin.snd br)) (f body)

travRead : Visit a -> ReadIR -> Outcome (ReadIR, List a)
travRead f (MkReadIR p at card ps ty plan pg) = mapOutcome (\pr => (MkReadIR p at card ps ty (Builtin.fst pr) pg, Builtin.snd pr)) (travPlan f plan)

||| Every relation of a program replaced by a pass, in `programTerms`' order: a read's plan at every nesting depth, a
||| write's inputs and guards, then its read-backs.
export
traverseProgramRels : Visit a -> LogicalProgram -> Outcome (LogicalProgram, List a)
traverseProgramRels f (ReadLogical r) = mapOutcome (\(r', l) => (ReadLogical r', l)) (travRead f r)
traverseProgramRels f (WriteLogical w) =
  andThen (travList stratum (strata w)) (\(ss', l1) =>
    mapOutcome (\(rbs', l2) => (WriteLogical ({ strata := ss', readBacks := rbs' } w), l1 ++ l2))
      (travList readBack (readBacks w)))
  where
    stratum : Stratum -> Outcome (Stratum, List a)
    stratum (MkStratum c cs) = andThen (travChange f c) (\(c', l1) =>
      mapOutcome (\(cs', l2) => (MkStratum c' cs', l1 ++ l2)) (travList (travChange f) cs))
    readBack : ReadBack -> Outcome (ReadBack, List a)
    readBack (MkReadBack n t p) = mapOutcome (\(p', l) => (MkReadBack n t p', l)) (travPlan f p)

paramEnv : Catalog -> String -> JsonPath -> List ParamDesc -> Outcome Env
paramEnv cat layer at ps = andThen (both (outcomeList scalar ps) (outcomeList rows ps)) (\(ss, rs) =>
  Done (MkEnv cat layer NoAtoms Missing Missing (mapFromList (concat ss)) (mapFromList (concat rs)) Missing at))
  where
    scalar : ParamDesc -> Outcome (List (String, ScalarTy))
    scalar (MkParam n (ParamScalar t)) = mapOutcome (\ty => [(nameText n, ty)]) (scalarOf cat t)
    scalar (MkParam n ParamPattern) = Done [(nameText n, TyText)]
    scalar _ = Done []
    rows : ParamDesc -> Outcome (List (String, Heading))
    rows (MkParam n (ParamRelation h)) =
      mapOutcome (\hd => [(nameText n, hd)]) (headingOf cat (MkQualName (MkSchemaName layer) (nameText n)) (neToList h))
    rows _ = Done []

paramSpecs : Env -> List ParamDesc -> List ParamSpec
paramSpecs env [] = []
paramSpecs env (MkParam n (ParamRelation _) :: rest) = case lookupMap (nameText n) (envRowsParams env) of
  Found h => RowsParam (nameText n) h :: paramSpecs env rest
  Missing => paramSpecs env rest
paramSpecs env (MkParam n _ :: rest) = case lookupMap (nameText n) (envParams env) of
  Found t => ScalarParam (nameText n) t :: paramSpecs env rest
  Missing => paramSpecs env rest

export
layerOf : DeclPath -> String
layerOf (MkDeclPath _ (MkQualName (MkSchemaName l) _)) = l

-- A relation expression that must be flat: no nested relation, no paging.
flatRel : Shaped renv cenv -> Outcome (RelOut renv cenv)
flatRel (MkShaped h r _ [] Unpaged) = Done (MkRelOut h r)
flatRel _ = ice "a nested or paged relation where a flat relation is read (the checker admits none)"

export
buildQuery : Catalog -> DeclPath -> JsonPath -> QueryDesc -> Outcome ReadIR
buildQuery cat p at (MkQuery n card params body) = andThen (paramEnv cat (layerOf p) at params) (\env =>
  mapOutcome (\sh => case toPlan sh of
      MkSomePlan ty plan => MkReadIR p at card (paramSpecs env params) ty plan (shPage sh))
    (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body))

------------------------------------------------------------------------------------------------------------------------
-- Update programs
------------------------------------------------------------------------------------------------------------------------

export
changeOpOf : Catalog -> String -> Desc.Ast.ChangeOp -> Logical.Write.ChangeOp
changeOpOf cat rel ChangeInsert = InsertOp (if elem rel (catFirstWriterWins cat) then FirstWriterWins else RefuseConflict)
changeOpOf _ _ ChangePut = PutOp
changeOpOf _ _ ChangeUpdate = UpdateOp
changeOpOf _ _ ChangeDelete = DeleteOp

-- Each attribute of the changed relation from the input row, filled by the database, or kept.
export
assignmentOf : Logical.Write.ChangeOp -> TotalMap String FieldMode -> (input : Heading) -> (fs : List Attribute)
            -> Outcome (Assignment [input] fs)
assignmentOf _ _ _ [] = Done AssignNil
assignmentOf op modes input (f :: fs) = andThen (assignmentOf op modes input fs) (\rest =>
  case lookupColNamed input (attributeName f) of
    ColFound t c => case asTyped (attributeTy f) (MkAnyExpr t (ECol (MkRowIx Z Refl) c)) of
      IsTyped e => Done (AssignFrom e rest)
      NotTyped _ => ice ("input attribute " ++ attributeName f ++ " at another type than its relation's")
    ColMissing => case lookupMap (attributeName f) modes of
      Missing => ice ("attribute " ++ attributeName f ++ " has no writing mode")
      Found md => case (callerWrites md, op) of
        (False, _) => Done (AssignFilled rest)
        (True, InsertOp _) => ice ("an insert gives no " ++ attributeName f)
        (True, PutOp) => ice ("a put gives no " ++ attributeName f)
        (True, _) => Done (AssignKept rest))

buildChange : Env -> ChangeDesc -> Outcome Change
buildChange env (MkChange op rel tuples guards) =
  andThen (relRefOf (envCat env) (nameText rel)) (\(MkSomeRef th tref) =>
    andThen (inputOf tuples) (\(MkRelOut ih irel) =>
      andThen (guardList ih guards) (\gs =>
        let op' = changeOpOf (envCat env) (nameText rel) op
            modes = case catalogRelation (envCat env) (nameText rel) of
                      Found e => entryModes e
                      Missing => emptyMap in
        mapOutcome (MkChange op' th tref ih irel gs) (assignmentOf op' modes ih (attributes th)))))
  where
    inputOf : TuplesDesc -> Outcome (RelOut [] [])
    inputOf (TuplesParam p) = case lookupMap (nameText p) (envRowsParams env) of
      Found h => Done (MkRelOut h (mkJoin h (AtomsSnoc AtomsNil (AtomRows (nameText p) h)) [] (identityProj {ctx = []} h) BagHead))
      Missing => ice ("rows parameter " ++ nameText p ++ " is not declared")
    inputOf (TuplesExpr e) = andThen (buildRelExpr (under env [AtKey "tuples", AtKey "body"]) [] []
      (Inferred (MkQualName (MkSchemaName (envLayer env)) (nameText rel ++ ":input"))) e) flatRel
    guardList : Heading -> List ExprDesc -> Outcome (List RowPred)
    guardList _ [] = Done []
    guardList h (g :: rest) = andThen (buildRowPred env h g) (\p => mapOutcome (p ::) (guardList h rest))

-- Changes in statement order: inserts and puts with every relation before the relations that include it, then
-- updates, then deletes with every relation after the relations that include it.
orderChanges : List (String, String) -> List Change -> List Change
orderChanges incl cs =
  let writes = filter isWrite cs
      updates = filter isUpdate cs
      deletes = filter isDelete cs in
  topo (length writes) writes ++ updates ++ reverse (topo (length deletes) deletes)
  where
    relOf : Change -> String
    relOf c = qualText (relRefName (target c))
    isWrite : Change -> Bool
    isWrite c = case op c of
      InsertOp _ => True
      PutOp => True
      _ => False
    isUpdate : Change -> Bool
    isUpdate c = case op c of
      UpdateOp => True
      _ => False
    isDelete : Change -> Bool
    isDelete c = case op c of
      DeleteOp => True
      _ => False
    -- Whether c must wait for another change of the list: its relation includes another's relation.
    waits : List Change -> Change -> Bool
    waits rest c = any (\o => relOf o /= relOf c && elem (relOf c, relOf o) incl) rest
    -- Kahn's order by fuel (the list's length); a cycle (mutual inclusion) keeps the remaining order.
    topo : Nat -> List Change -> List Change
    topo Z rest = rest
    topo (S k) rest = case break (\c => not (waits rest c)) rest of
      (before, c :: after) => c :: topo k (before ++ after)
      (_, []) => rest

export
buildWrite : Catalog -> DeclPath -> JsonPath -> UpdateProgramDesc -> Outcome WriteIR
buildWrite cat p at (MkUpdateProgram _ mode params (MkNonEmpty c cs) reads _) = andThen (paramEnv cat (layerOf p) at params) (\env =>
  andThen (gatherAll (buildChange env) (c :: cs)) (\changes =>
    andThen (gatherAll (readBack env) reads) (\rbs =>
      let strata = map (\x => MkStratum x []) (orderChanges (catInclusions cat) changes)
          md = case mode of
                 ModeCall => CallMode
                 ModeLoad => LoadMode in
      Done (MkWriteIR p at md (paramSpecs env params) strata rbs))))
  where
    readBack : Env -> ReadBackDesc -> Outcome ReadBack
    readBack env (MkReadBack n body) =
      mapOutcome (\sh => case toPlan sh of MkSomePlan ty plan => MkReadBack (nameText n) ty plan)
        (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body)

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- Policies and relations
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The rows a policy admits: every row, or those its predicate holds of.
public export
data PolicyRows : Type where
  AllRows : PolicyRows
  RowsWhere : RowPred -> PolicyRows

public export
data PolicyArm : Type where
  ReadArm : (cols : List String) -> PolicyRows -> PolicyArm
  InsertArm : PolicyRows -> PolicyArm
  UpdateArm : (cols : List String) -> (usingRows : PolicyRows) -> (checkRows : PolicyRows) -> PolicyArm
  DeleteArm : PolicyRows -> PolicyArm

||| One policy: a principal's authorization view of one relation for one operation.
public export
record BuiltPolicy where
  constructor MkBuiltPolicy
  principal : DeclPath
  policyRelation : QualName
  arm : PolicyArm
  policyAt : JsonPath

buildPolicy : Catalog -> String -> JsonPath -> PolicyDesc -> Outcome BuiltPolicy
buildPolicy cat layer at (MkPolicy pr rel rule) =
  andThen (relRefOf cat (nameText rel)) (\(MkSomeRef h _) =>
    let env = MkEnv cat layer NoAtoms Missing Missing emptyMap emptyMap Missing at
        rows : PolicyTuplesDesc -> Outcome PolicyRows
        rows PolicyAll = Done AllRows
        rows (PolicyWhere e) = mapOutcome RowsWhere (buildRowPred env h e)
        who = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName layer) (nameText pr)) in
    mapOutcome (\a => MkBuiltPolicy who (relation h) a at) (case rule of
      RuleRead (MkNonEmpty a as) u => mapOutcome (ReadArm (map nameText (a :: as))) (rows u)
      RuleInsert c => mapOutcome InsertArm (rows c)
      RuleUpdate (MkNonEmpty a as) u c => andThen (rows u) (\u' => mapOutcome (UpdateArm (map nameText (a :: as)) u') (rows c))
      RuleDelete u => mapOutcome DeleteArm (rows u)))

||| A relation's definition: written rows (its write mode), or a query over other relations.
public export
data Definition : Heading -> Type where
  Extensional : WriteMode -> Definition h
  Intensional : Rel [] [] h -> Definition h

||| One relation of the installation, base or derived: one record.
public export
record RelationIR where
  constructor MkRelationIR
  relName : QualName
  relHeading : Heading
  relKeys : NonEmpty (NonEmpty Nat)
  relDefinition : Definition relHeading
  relAt : JsonPath
  ||| Its tuple constraints, each a predicate over one of its rows (Check.Schema admits them on base relations only).
  relChecks : List (TupleCheck relHeading)

||| The schema's admitted tuple constraints, by the qualified name of the relation each constrains.
tuplesByRelation : CheckedSchema -> TotalMap String (List ResolvedTuple)
tuplesByRelation cs = foldl (\m, t => insertWithMap (++) (qualText t.tupleRel) [t] m) emptyMap (resolvedTuples cs)

||| A tuple constraint's predicate, typed at Boolean over one row of its relation's heading (the checked row, as a
||| policy's), and the proof that it reads that row alone; a stable built-in is refused here, where the terms are
||| typed (Check.Schema refused every other foreign term at its node).
buildTuple : Catalog -> (h : Heading) -> ResolvedTuple -> Outcome (TupleCheck h)
buildTuple cat h t =
  let at = t.tupleAt ++ [AtKey "rule", AtKey "predicate"]
      env = MkEnv cat (schemaText (schema (relation h))) NoAtoms Missing (Found 0) emptyMap emptyMap Missing at in
  andThen (checkTerm env [h] TyBool t.tuplePredicate) (\p => case tupleCheck t.tuplePath t.tupleAt p of
    Right c => Done c
    Left why => Refused (MkNonEmpty (MkRefusal (InDescription at) (TupleNotRowLocal t.tuplePath.declName why)) []))

buildRelation : Catalog -> TotalMap String (List ResolvedTuple) -> RelEntry -> Outcome RelationIR
buildRelation cat tuples (MkRelEntry h _ ks md def at) = case def of
  DefinitionBase _ _ =>
    mapOutcome (MkRelationIR (relation h) h ks (Extensional md) at)
      (gatherAll (buildTuple cat h) (lookupMapOr [] (qualText (relation h)) tuples))
  DefinitionDerived _ body =>
    let env = MkEnv cat (schemaText (schema (relation h))) NoAtoms Missing Missing emptyMap emptyMap Missing at in
    andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared h) body) (\sh => andThen (flatRel sh) (\o => case atHeading h o of
      Found r => Done (MkRelationIR (relation h) h ks (Intensional r) at [])
      Missing => ice ("derived relation " ++ qualText (relation h) ++ " computes another heading")))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How a bound attribute's value is reached from its claim: the claim is the value, or a mapping relation gives it, the
||| target of the one row whose source (its whole key) equals the claim.
public export
data ClaimVia : Type where
  ViaClaim : ClaimVia
  ViaMapping : (mapping : QualName) -> (source : AttrName) -> (target : AttrName) -> ClaimVia

export
Eq ClaimVia where
  ViaClaim == ViaClaim = True
  ViaMapping m s t == ViaMapping m' s' t' = m == m' && s == s' && t == t'
  _ == _ = False

||| One binding of a scope rule: the attribute (by name) of type `ty` equals the claim, through `via`.
public export
record ScopeBinding (0 r : Roster) where
  constructor MkScopeBinding
  attribute : AttrName
  ty : ScalarTy r
  claim : ClaimSpec r
  via : ClaimVia

||| The rows of a relation of heading `h` a policy reaches: every row, those its predicate over `h` holds of, or those
||| whose every scope binding holds.
public export
data PolicyRows : (Heading r) -> Type where
  AllRows : PolicyRows {r} h
  RowsWhere : RowPred {r} h -> PolicyRows h
  RowsScoped : NonEmpty (ScopeBinding r) -> PolicyRows {r} h

||| Where a built policy comes from: a declared policy (at its node, refused there when dead), a scope rule of the
||| principal, or a layer it opens.
public export
data PolicyOrigin = FromPolicy | FromScope | FromOpen

export
Eq PolicyOrigin where
  FromPolicy == FromPolicy = True
  FromScope == FromScope = True
  FromOpen == FromOpen = True
  _ == _ = False

||| One policy: the rows of one relation (its heading's) a principal reaches, for every operation its programs make.
public export
record BuiltPolicy (0 r : Roster) where
  constructor MkBuiltPolicy
  principal : DeclPath
  policyRelation : QualName
  policyHeading : (Heading r)
  rows : PolicyRows {r} policyHeading
  policyAt : JsonPath
  origin : PolicyOrigin

||| One checked policy as the builder lowers it: its principal and relation from its indices, its rows' predicate typed
||| over the relation's heading at its own node.
buildPolicy : (s : CheckedSchema) -> NameTable (envOf s) -> SomePolicy s -> Outcome (BuiltPolicy (rosterOf (envOf s)))
buildPolicy s nt p =
  let h = heading (envOf s) p.relation
      rows : CheckedRows s p.principal p.relation -> Outcome (PolicyRows {r = rosterOf (envOf s)} h)
      rows cr = case rowsView cr of
        AllOf => Done AllRows
        -- typed reading exactly the claims its admission resolved, each p's own
        Restricted w pr hs => mapOutcome RowsWhere
          (buildRowPred (withClaims (heldTermClaims s hs) (declEnv s nt RowRule (declName (envOf s) p.principal).schema w)) h pr) in
  mapOutcome (\rs => MkBuiltPolicy (declPath (envOf s) p.principal) (declName (envOf s) p.relation) h rs (policyAt p.policy) FromPolicy)
    (rows (policyRows p.policy))

-- Whether a relation is a base relation of this installation (written rows: neither derived nor imported).
isBase : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Bool
isBase s r = case definition s r of
  BaseInsertOnly _ => True
  BaseMutable _ _ => True
  DerivedBody _ => False
  ImportedFrom _ => False

||| A scope rule's policies: every base relation holding an attribute of its refinement, each such attribute bound to the
||| claim (through the mapping); the mapping relation itself is reached by its source, bound to the claim.
scopePolicies : (s : CheckedSchema) -> SomeScope s -> List (BuiltPolicy (rosterOf (envOf s)))
scopePolicies s (MkSomeScope p sc) = concatMap one (filter (isBase s) (declarations (envOf s) KRelation))
  where
    spec : ClaimSpec (rosterOf (envOf s))
    spec = heldSpec s (scopeClaim sc)
    attr : {0 r : Decl (envOf s) KRelation} -> Column s r -> AttrName
    attr c = Authored (columnName s c)
    bind : {0 r : Decl (envOf s) KRelation} -> ClaimVia -> Column s r -> ScopeBinding (rosterOf (envOf s))
    bind v c = MkScopeBinding (attr c) (columnType s c) spec v
    via : ClaimVia
    via = case scopeThrough sc of
      ClaimDirect => ViaClaim
      MappedBy m src tgt _ => ViaMapping (declName (envOf s) m) (attr src) (attr tgt)
    bindings : (r : Decl (envOf s) KRelation) -> List (ScopeBinding (rosterOf (envOf s)))
    bindings r = case scopeThrough sc of
      MappedBy m src _ _ => case decEqDecl m r of
        Yes Refl => [bind ViaClaim src]
        No _ => map (bind via) (columnsOfRefinement s (scopeRefinement sc) r)
      ClaimDirect => map (bind via) (columnsOfRefinement s (scopeRefinement sc) r)
    one : Decl (envOf s) KRelation -> List (BuiltPolicy (rosterOf (envOf s)))
    one r = case bindings r of
      [] => []
      (b :: bs) => [MkBuiltPolicy (declPath (envOf s) p) (declName (envOf s) r) (heading (envOf s) r) (RowsScoped (MkNonEmpty b bs)) (scopeAt sc) FromScope]

||| An opened layer's policies: every base relation of the layer no policy or scope rule of the principal reaches, at
||| every row (a scoped relation in an opened layer is refused by the check, so none is here).
openPolicies : (s : CheckedSchema) -> List (BuiltPolicy (rosterOf (envOf s))) -> Opened s -> List (BuiltPolicy (rosterOf (envOf s)))
openPolicies s covered o =
  map (\r => MkBuiltPolicy (declPath (envOf s) o.principal) (declName (envOf s) r) (heading (envOf s) r) AllRows o.at FromOpen)
      (filter (\r => isBase s r && (declName (envOf s) r).schema == o.layer && not (reached r)) (declarations (envOf s) KRelation))
  where
    reached : Decl (envOf s) KRelation -> Bool
    reached r = any (\b => b.principal == declPath (envOf s) o.principal && b.policyRelation == declName (envOf s) r) covered

||| A relation's definition: written rows (its write mode), or a query over other relations.
public export
data Definition : (Heading r) -> Type where
  ||| Written rows, in their write mode, with their position column (the catalogue's Position role). The columns
  ||| PostgreSQL computes from each written row are the catalogue's Computed roles, read there by their consumers.
  Extensional : WriteMode -> Positioning {r} h -> Definition h
  Intensional : Rel {r} [] [] h -> Definition h

||| One relation of the installation, base or derived: its declaration in the checked schema (its name, heading, keys
||| and node are the declaration's, read from it, never a copy), its definition and its tuple constraints, each a
||| predicate over one of its rows, typed once by the check (Check.Catalogue's tupleConstraints).
public export
record RelationIR (0 s : CheckedSchema) where
  constructor MkRelationIR
  relDecl : Decl (envOf s) KRelation
  relDefinition : Definition {r = rosterOf (envOf s)} (heading (envOf s) relDecl)
  relChecks : List (TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) relDecl))

public export
relationName : {s : CheckedSchema} -> RelationIR s -> QualName
relationName rel = declName (envOf s) rel.relDecl

public export
relationHeading : {s : CheckedSchema} -> RelationIR s -> (Heading (rosterOf (envOf s)))
relationHeading rel = heading (envOf s) rel.relDecl

||| Each of its keys as its columns' heading positions, the primary key first.
public export
relationKeys : {s : CheckedSchema} -> RelationIR s -> NonEmpty (NonEmpty Nat)
relationKeys rel = keyPositions s rel.relDecl

public export
relationAt : {s : CheckedSchema} -> RelationIR s -> JsonPath
relationAt rel = declAt (envOf s) rel.relDecl

||| A base relation's position: none, or the column whose role is Position (the catalogue admits at most one: its
||| primary key's last column).
positioningOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (Positioning {r = rosterOf (envOf s)} (heading (envOf s) r))
positioningOf s r = case concatMap one (neToList (columns s r)) of
    [] => Done Unpositioned
    [(c, MkPositionSpec g o)] =>
      mapOutcome Positioned (positionColumn (heading (envOf s) r) (columnName s c) (neMap (columnName s) g) (orderNames o) (declAt (envOf s) r))
    _ => ice (TwoWhereOne TwicePosition (SubjectRelation (declName (envOf s) r)))
  where
    specOf : ColumnRole s r t -> List (PositionSpec s r)
    specOf (Position spec) = [spec]
    specOf _ = []
    one : Column s r -> List (Column s r, PositionSpec s r)
    one c = map (\spec => (c, spec)) (specOf (columnRole s c))
    orderNames : PositionOrder s r -> List UserName
    orderNames Unordered = []
    orderNames (OrderedBy c) = [columnName s c]

||| One relation from its slot: a base relation's write mode, position and tuple checks (each typed once by the
||| check), or a derived relation's body built over its heading. A tuple constraint over a derived relation is
||| refused by the check, so a derived relation carries none here.
buildRelation : (s : CheckedSchema) -> NameTable (envOf s) -> ProgramQueries -> Decl (envOf s) KRelation -> Outcome (List (RelationIR s))
buildRelation s nt qs r = case definition s r of
  DerivedBody d =>
    let env = declEnv s nt (DerivedRule NotRecursive qs) (declName (envOf s) r).schema (declAt (envOf s) r) in
    andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared (declName (envOf s) r) (heading (envOf s) r)) d.body) (\sh =>
      andThen (flatRel sh) (\o => case atHeading (heading (envOf s) r) o of
        Found rel => Done [MkRelationIR r (Intensional rel) []]
        Missing => ice (Mistyping (TwoHeadings (SubjectRelation (declName (envOf s) r))))))
  -- an imported relation is no relation of this installation's logical set: its rows are its publisher's, read
  -- through the bundle's barrier views
  ImportedFrom _ => Done []
  BaseInsertOnly _ => extensional InsertOnly
  BaseMutable _ _ => extensional Mutable
  where
    extensional : WriteMode -> Outcome (List (RelationIR s))
    extensional mode =
      andThen (columnModes s r) (\_ =>
        mapOutcome (\pp => [MkRelationIR r (Extensional mode pp) (map snd (tupleConstraints s r))])
          (positioningOf s r))

||| Which rows of a relation of heading `h` an inclusion's side names: every one, or those its selection picks, the
||| selection typed once as a TupleCheck over one row of `h` (a row-local Boolean term, its proof carried, as a tuple
||| constraint's).
public export
data SideRowsIR : (Heading r) -> Type where
  EveryRowIR : SideRowsIR {r} h
  SelectedIR : TupleCheck {r} h -> SideRowsIR h

||| A set-wise inclusion's two sides as the IR holds them: each relation's heading and the rows of it the side names.
public export
record InclusionSidesIR (0 r : Roster) where
  constructor MkInclusionSidesIR
  childHeading : (Heading r)
  childRows : SideRowsIR {r} childHeading
  parentHeading : (Heading r)
  parentRows : SideRowsIR {r} parentHeading

-- One side's rows: its admitted selection's conjuncts typed by Logical.Typing over one row of `h` at the selection's
-- own node, each refusal at its leaf, the conjunction's RowLocal proof decided once.
buildSideRows : (cat : CheckedSchema) -> DeclPath -> (rel : QualName) -> (h : Heading (rosterOf (envOf cat))) -> SideFilter -> Outcome (SideRowsIR h)
buildSideRows _ _ _ _ EveryRowOf = Done EveryRowIR
buildSideRows cat c rel h (Filtered sel _) =
  mapOutcome SelectedIR
    (typeRowPredicate (typeResolver cat) faults rel h c (ConjunctArray sel.at (neMap rowTerm sel.conjuncts)))
  where
    faults : TermFaults RowScope
    faults = MkTermFaults (\a => UnknownAttribute rel a NoNearest) (TupleNotRowLocal c.declName)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- Every set-wise inclusion's typed sides, by its constraint's path: both sides typed, every refusal of either kept.
buildInclusionSides : (s : CheckedSchema) -> List (SetWiseOf s) -> Outcome (TotalMap DeclPath (InclusionSidesIR (rosterOf (envOf s))))
buildInclusionSides s incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseOf s -> Outcome (DeclPath, InclusionSidesIR (rosterOf (envOf s)))
    one (MkSetWiseOf c p i) =
      let ch = heading (envOf s) c
          ph = heading (envOf s) p in
      mapOutcome (\(cr, pr) => (i.path, MkInclusionSidesIR ch cr ph pr))
        (both (buildSideRows s i.path (declName (envOf s) c) ch i.childRows) (buildSideRows s i.path (declName (envOf s) p) ph i.parentRows))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Every set-wise inclusion's typed sides, by its constraint's path and which of its laws it is: both sides typed, every
-- refusal of either kept.
buildInclusionSides : (s : CheckedSchema) -> List (SetWiseOf s) -> Outcome (TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf s))))
buildInclusionSides s incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseOf s -> Outcome ((DeclPath, SetWiseLaw), InclusionSidesIR (rosterOf (envOf s)))
    one (MkSetWiseOf c p i) =
      let ch = heading (envOf s) c
          ph = heading (envOf s) p in
      mapOutcome (\(cr, pr) => ((i.path, i.law), MkInclusionSidesIR ch cr ph pr))
        (both (buildSideRows s i.path (declName (envOf s) c) ch i.childRows) (buildSideRows s i.path (declName (envOf s) p) ph i.parentRows))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The logical set
------------------------------------------------------------------------------------------------------------------------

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
||| A program with the principals it serves, carried beside it so no pass looks them up: a declared program's are
||| those whose reads or updates name it, a generated program's those of the policies granting it.
public export
record ServedProgram (0 r : Roster) where
  constructor MkServed
  servedProgram : (LogicalProgram r)
  servedBy : List DeclPath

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
||| Every relation, program and policy of an installation, in logical IR, with the checked bindings (principals,
||| endpoints) the later passes read.
export
record LogicalSet where
  constructor MkLogicalSet
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  setRelations : List RelationIR
  setPrograms : List LogicalProgram
  setPolicies : List BuiltPolicy
  ||| Each program's serving principals (those whose reads or updates name it), by the program's name.
  setPrincipals : TotalMap String (List DeclPath)
  setBindings : CheckedBindings

export
relationsIR : LogicalSet -> List RelationIR
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The checked installation it was built from: the catalogue, policies and programs its bindings are indexed by.
  setSchema : CheckedSchema
  setPolicyCheck : CheckedPolicies setSchema
  setAdmitted : AdmittedPrograms setSchema
  setBindings : CheckedBindings setSchema setPolicyCheck setAdmitted
  setRelations : List (RelationIR setSchema)
  setPrograms : List (ServedProgram (rosterOf (envOf setSchema)))
  setPolicies : List (BuiltPolicy (rosterOf (envOf setSchema)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path (Check.Schema's setWiseInclusions).
  setInclusionSides : TotalMap DeclPath (InclusionSidesIR (rosterOf (envOf setSchema)))
=======
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path and which of its laws it is (Check.Schema's
  ||| setWiseInclusions).
  setInclusionSides : TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf setSchema)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path and which of its laws it is (Check.Schema's
  ||| setWiseInclusions).
  setInclusionSides : TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf setSchema)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path and which of its laws it is (Check.Schema's
  ||| setWiseInclusions).
  setInclusionSides : TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf setSchema)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Each released relation's gates, by its path, typed once (Check.Program.releasedGatesOf): its own and every derived
  ||| relation's its body reads, transitively, the set a program reading it inherits; a release reads them before its rows.
  setReleasedGates : TotalMap DeclPath (List (Expr {r = rosterOf (envOf setSchema)} [] TyBool))
  ||| The installation's storage plan (Analysis.Storage), decided once before its programs were checked: every pass after
  ||| reads this one.
  setStorage : StoragePlan

||| The checked schema a logical set was built from.
export
schemaOf : LogicalSet -> CheckedSchema
schemaOf = setSchema

||| The roster every type of a logical set is indexed by: its checked schema's.
public export
0 SetRoster : LogicalSet -> Roster
SetRoster ls = rosterOf (envOf (schemaOf ls))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A set-wise inclusion's typed sides, by its constraint's path. Missing for a path of a set-wise inclusion is the
||| pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : (ls : LogicalSet) -> DeclPath -> Lookup (InclusionSidesIR (SetRoster ls))
inclusionSides s p = lookupMap p (setInclusionSides s)

export
relationsIR : (ls : LogicalSet) -> List (RelationIR (schemaOf ls))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A set-wise inclusion's typed sides, by its constraint's path and which of its laws it is. Missing for a set-wise
||| inclusion is the pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : (ls : LogicalSet) -> DeclPath -> SetWiseLaw -> Lookup (InclusionSidesIR (SetRoster ls))
inclusionSides s p law = lookupMap (p, law) (setInclusionSides s)

export
relationsIR : (ls : LogicalSet) -> List (RelationIR (schemaOf ls))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationsIR = setRelations

||| The derived relations (each with its defining query).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
derivedRelations : LogicalSet -> List RelationIR
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR -> Bool
    intensional r = case relDefinition r of
      Intensional _ => True
      Extensional _ => False

export
logicalPrograms : LogicalSet -> List LogicalProgram
logicalPrograms = setPrograms

export
writePrograms : LogicalSet -> List WriteIR
writePrograms s = concatMap w (setPrograms s)
  where
    w : LogicalProgram -> List WriteIR
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
derivedRelations : (ls : LogicalSet) -> List (RelationIR (schemaOf ls))
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR c -> Bool
    intensional rel = case relDefinition rel of
      Intensional _ => True
      Extensional _ _ => False

export
logicalPrograms : (ls : LogicalSet) -> List (LogicalProgram (SetRoster ls))
logicalPrograms s = map servedProgram (setPrograms s)

||| Every program with the principals it serves.
export
servedPrograms : (ls : LogicalSet) -> List (ServedProgram (SetRoster ls))
servedPrograms = setPrograms

export
writePrograms : (ls : LogicalSet) -> List (WriteIR (SetRoster ls))
writePrograms ls = concatMap w (logicalPrograms ls)
  where
    w : LogicalProgram (SetRoster ls) -> List (WriteIR (SetRoster ls))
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
    w (WriteLogical x) = [x]
    w _ = []

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
builtPolicies : LogicalSet -> List BuiltPolicy
builtPolicies = setPolicies

export
bindingsOf : LogicalSet -> CheckedBindings
bindingsOf = setBindings

||| The principals a program serves.
export
programPrincipals : LogicalSet -> LogicalProgram -> List DeclPath
programPrincipals s p = case programPath p of
  MkDeclPath _ q => lookupMapOr [] (qualText q) (setPrincipals s)

||| A derived relation's definition as one principal reads it: restricted by that principal's read policy on it
||| (a semijoin into the policy's rows); Missing where the principal holds no read policy on it or it is not derived.
export
restrictedDefinition : LogicalSet -> DeclPath -> QualName -> Lookup SomeRel
restrictedDefinition s who rel = case (filter isRel (setRelations s), filter isRead (setPolicies s)) of
    (MkRelationIR _ h _ (Intensional r) _ _ :: _, MkBuiltPolicy _ _ (ReadArm _ rows) _ :: _) => restrict h r rows
    _ => Missing
  where
    isRel : RelationIR -> Bool
    isRel r = eqQualName (relName r) rel
    isRead : BuiltPolicy -> Bool
    isRead (MkBuiltPolicy p q (ReadArm _ _) _) = p == who && eqQualName q rel
    isRead _ = False
    restrict : (h : Heading) -> Rel [] [] h -> PolicyRows -> Lookup SomeRel
    restrict h r AllRows = Found (MkSomeRel [] [] h r)
    restrict h r (RowsWhere (MkRowPred c ph body)) = case sameHeading c h of
      HeadingsEqual Refl => Found (MkSomeRel [] [] h (mkDJoin DSemi r body SemiOut))
      HeadingsDiffer => Missing

||| Every program passed through a pass (the optimizer), each one run and every refusal gathered; relations, policies
||| and bindings kept.
export
traversePrograms : (LogicalProgram -> Outcome LogicalProgram) -> LogicalSet -> Outcome LogicalSet
traversePrograms f s = mapOutcome (\ps => { setPrograms := ps } s) (gatherAll f (setPrograms s))

||| Programs added with the principals each serves (Logical.Crud's generated programs enter here, then take the one
||| pipeline).
export
addPrograms : List (LogicalProgram, List DeclPath) -> LogicalSet -> LogicalSet
addPrograms ps s =
  { setPrograms := setPrograms s ++ map fst ps,
    setPrincipals := foldl add (setPrincipals s) ps } s
  where
    add : TotalMap String (List DeclPath) -> (LogicalProgram, List DeclPath) -> TotalMap String (List DeclPath)
    add m (p, who) = case programPath p of
      MkDeclPath _ q => insertWithMap (++) (qualText q) who m

-- Every declaration's node: `schemas[s].<member>[i]`, by member and name.
declNodes : SemanticDesc -> TotalMap String JsonPath
declNodes (MkSemanticDesc _ (MkNonEmpty s0 ss)) = mapFromList (concatMap layer (indexed (s0 :: ss)))
  where
    layer : (Nat, SchemaDesc) -> List (String, JsonPath)
    layer (si, sd) =
      map (\(i, q) => ("queries/" ++ nameText q.name, declAt si "queries" i)) (indexed sd.queries)
      ++ map (\(i, w) => ("updatePrograms/" ++ nameText w.name, declAt si "updatePrograms" i)) (indexed sd.updatePrograms)

export
policyNodes : SemanticDesc -> List (String, JsonPath, PolicyDesc)
policyNodes (MkSemanticDesc _ (MkNonEmpty s0 ss)) = concatMap layer (indexed (s0 :: ss))
  where
    layer : (Nat, SchemaDesc) -> List (String, JsonPath, PolicyDesc)
    layer (si, sd) = map (\(i, p) => (nameText sd.name, declAt si "policies" i, p)) (indexed sd.policies)

-- Each program name's principals: those whose reads or updates name it.
principalsOf : SemanticDesc -> TotalMap String (List DeclPath)
principalsOf (MkSemanticDesc _ (MkNonEmpty s0 ss)) =
  foldl add emptyMap (concatMap layer (s0 :: ss))
  where
    layer : SchemaDesc -> List (String, DeclPath)
    layer sd = concatMap (\(MkPrincipal n _ rs us _ _) =>
      let who = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName (nameText sd.name)) (nameText n)) in
      map (\r => (nameText r, who)) (rs ++ us)) sd.principals
    add : TotalMap String (List DeclPath) -> (String, DeclPath) -> TotalMap String (List DeclPath)
    add m (k, v) = insertWithMap (++) k [v] m

||| The logical IR of a checked installation.
export
buildLogical : CheckedSchema -> CheckedPolicies -> AdmittedPrograms -> CheckedBindings -> Outcome LogicalSet
buildLogical cs _ ap cb =
  let desc = checkedDesc cs
      nodes = declNodes desc in
  andThen (catalogOf desc) (\cat =>
    andThen (gatherAll (buildRelation cat (tuplesByRelation cs)) (mapVals (catRelations cat))) (\rels =>
      andThen (gatherAll (query cat nodes) (admittedQueries ap)) (\qs =>
        andThen (gatherAll (write cat nodes) (admittedWrites ap)) (\ws =>
          andThen (gatherAll (\(layer, at, p) => buildPolicy cat layer at p) (policyNodes desc)) (\ps =>
            Done (MkLogicalSet rels (map ReadLogical qs ++ map WriteLogical ws) ps (principalsOf desc) cb))))))
  where
    nodeOf : TotalMap String JsonPath -> String -> JsonPath
    nodeOf nodes k = lookupMapOr [] k nodes
    query : Catalog -> TotalMap String JsonPath -> AdmittedQuery -> Outcome ReadIR
    query cat nodes q = buildQuery cat q.path (nodeOf nodes ("queries/" ++ nameText q.desc.name)) q.desc
    write : Catalog -> TotalMap String JsonPath -> AdmittedWrite -> Outcome WriteIR
    write cat nodes w = buildWrite cat w.path (nodeOf nodes ("updatePrograms/" ++ nameText w.desc.name)) w.desc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
builtPolicies : (ls : LogicalSet) -> List (BuiltPolicy (SetRoster ls))
builtPolicies = setPolicies

||| A released relation's gates, by its path: none for a relation released ungated (and for none released).
export
releasedGates : (ls : LogicalSet) -> DeclPath -> List (Expr {r = SetRoster ls} [] TyBool)
releasedGates ls p = lookupMapOr [] p (setReleasedGates ls)

||| The admitted programs a logical set was built from (each query's and update program's node as admitted).
export
admittedOf : (ls : LogicalSet) -> AdmittedPrograms (schemaOf ls)
admittedOf = setAdmitted

||| The checked policies the set was built under: its scope rules among them (Access.Endpoint refuses a program whose
||| parameter reaches a scope's refinement).
export
policyCheckOf : (ls : LogicalSet) -> CheckedPolicies (schemaOf ls)
policyCheckOf = setPolicyCheck

export
bindingsOf : (ls : LogicalSet) -> CheckedBindings (schemaOf ls) (setPolicyCheck ls) (admittedOf ls)
bindingsOf = setBindings

||| Every program passed through a pass (the optimizer), each one run and every refusal gathered; the principals each
||| serves, relations, policies and bindings kept.
export
traversePrograms : (ls : LogicalSet) -> (LogicalProgram (SetRoster ls) -> Outcome (LogicalProgram (SetRoster ls))) -> Outcome LogicalSet
traversePrograms (MkLogicalSet sc pc ad bs rels ps pols sides rg sp) f =
  mapOutcome (\ps' => MkLogicalSet sc pc ad bs rels ps' pols sides rg sp) (gatherAll one ps)
  where
    one : ServedProgram (rosterOf (envOf sc)) -> Outcome (ServedProgram (rosterOf (envOf sc)))
    one (MkServed p who) = mapOutcome (\p' => MkServed p' who) (f p)

-- Each declared program's principals, by the program's path: those whose reads or updates name it. A principal's
-- read of a relation names no program.
servingOf : (s : CheckedSchema) -> TotalMap DeclPath (List DeclPath)
servingOf s = foldl add emptyMap (concatMap one (declarations (envOf s) KPrincipal))
  where
    queryOf : ReadTarget s -> List DeclPath
    queryOf (ReadsQuery q) = [declPath (envOf s) q]
    queryOf (ReadsRelation _) = []
    queryOf (ReadsSnapshot n) = [declPath (envOf s) n]
    one : Decl (envOf s) KPrincipal -> List (DeclPath, DeclPath)
    one d = map (\q => (q, declPath (envOf s) d)) (concatMap queryOf (principalReads s d))
            ++ map (\u => (declPath (envOf s) u, declPath (envOf s) d)) (principalUpdates s d)
    add : TotalMap DeclPath (List DeclPath) -> (DeclPath, DeclPath) -> TotalMap DeclPath (List DeclPath)
    add m (k, v) = insertWithMap (++) k [v] m

||| Every relation of a checked schema in logical IR, its derived relations' bodies resolved through the admission's name
||| table, a named query each reads as an atom unfolded as a program's rule unfolds it, a derived relation the plan stores
||| read as its table: built before any program is checked (a definition reads no program), first under `nothingStored`
||| for the decision, then under the decided plan.
export
buildRelations : (s : CheckedSchema) -> Admission s -> StoragePlan -> Outcome (List (RelationIR s))
buildRelations s adm sp = mapOutcome concat (gatherAll (buildRelation s (admissionNames adm) (programQueries s adm sp)) (declarations (envOf s) KRelation))

||| The derived relations' definitions, as the storage decision reads them.
export
derivedDefinitions : {s : CheckedSchema} -> List (RelationIR s) -> List (DerivedDefinition s)
derivedDefinitions = concatMap one
  where
    one : RelationIR s -> List (DerivedDefinition s)
    one rel = case relDefinition rel of
      Intensional body => [MkDerivedDefinition rel.relDecl body]
      Extensional _ _ => []

||| The installation's one storage plan.
export
storagePlanOf : LogicalSet -> StoragePlan
storagePlanOf = setStorage

||| The logical IR of a checked installation, read from its relations (buildRelations), storage plan, checked policies
||| and admitted programs, its policies' rows resolved through the admission's name table (only the check holds one).
export
buildLogical : (s : CheckedSchema) -> Admission s -> List (RelationIR s) -> StoragePlan -> (pol : CheckedPolicies s)
            -> (progs : AdmittedPrograms s) -> CheckedBindings s pol progs -> Outcome LogicalSet
buildLogical s adm rels sp pol progs cb =
  let serving = servingOf s
      nt = admissionNames adm in
    andThen (mapOutcome (\declared => let ruled = declared ++ concatMap (scopePolicies s) (scopeRules pol) in
                             ruled ++ concatMap (openPolicies s ruled) (openedLayers pol))
               (gatherAll (buildPolicy s nt) (policies pol))) (\ps =>
      andThen (gatherAll (\r => mapOutcome (\gs => (declPath (envOf s) r, gs)) (releasedGatesOf s nt r)) released) (\rg =>
      mapOutcome (\sides => MkLogicalSet s pol progs cb rels (programs serving) ps sides (mapFromList rg) sp)
        (buildInclusionSides s (setWiseOf s))))
  where
    -- every relation some principal releases, each once
    released : List (Decl (envOf s) KRelation)
    released = nubBy (\a, b => case decEqDecl a b of { Yes _ => True; No _ => False })
                 (concatMap (\p => map fst (principalReleases s p)) (declarations (envOf s) KPrincipal))
  where
    served : TotalMap DeclPath (List DeclPath) -> DeclPath -> LogicalProgram (rosterOf (envOf s)) -> ServedProgram (rosterOf (envOf s))
    served serving p prog = MkServed prog (lookupMapOr [] p serving)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- every query, update program and snapshot body, but a query no principal serves that another query reads as an atom: its rules
    -- are built into its readers (Check.Program.queriesRead), a definition and no program of its own
=======
    -- every query, update program and snapshot body, but a query no principal serves that some program reads (a query, a
    -- snapshot body, a derived relation or an update program): its rules are built into its readers
    -- (Check.Program.queriesRead), a definition and no program of its own
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- every query, update program and snapshot body, but a query no principal serves that some program reads (a query, a
    -- snapshot body, a derived relation or an update program): its rules are built into its readers
    -- (Check.Program.queriesRead), a definition and no program of its own
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    -- every query, update program and snapshot body, but a query no principal serves that some program reads (a query, a
    -- snapshot body, a derived relation or an update program): its rules are built into its readers
    -- (Check.Program.queriesRead), a definition and no program of its own
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    programs : TotalMap DeclPath (List DeclPath) -> List (ServedProgram (rosterOf (envOf s)))
    programs serving =
      let inlined = queriesRead progs in
      concatMap (\q => let p = declPath (envOf s) (queryDecl q) in case lookupMapOr [] p serving of
                         [] => if elem p inlined then [] else [served serving p (ReadLogical (queryRead q))]
                         _ => [served serving p (ReadLogical (queryRead q))]) (admittedQueries progs)
      ++ map (\w => served serving (declPath (envOf s) (writeDecl w)) (WriteLogical (writeOf w))) (admittedWrites progs)
      -- each body of a snapshot a read of its own, at the snapshot's path and the body's node, served by the principals
      -- that read the snapshot; the lowering answers a snapshot's bodies together
      ++ concatMap (\a => map (\(_, ir, _, _) => served serving (declPath (envOf s) (snapshotDecl a)) (ReadLogical ir))
                              (neToList (snapshotBodies a))) (admittedSnapshots progs)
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
-- The installation's spelling of catalogue names
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A proof that a catalogue declares no sum type, minted only by `sumFree`.
export
data SumFreeProof : Catalog -> Type where
  MkSumFreeProof : SumFreeProof c

public export
data SumFreeCheck : Catalog -> Type where
  SumFree : (0 free : SumFreeProof c) -> SumFreeCheck c
  HoldsSums : SumFreeCheck c

||| Whether a catalogue declares a sum type.
export
sumFree : (cat : Catalog) -> SumFreeCheck cat
sumFree cat = if any isSum (mapVals (catTypes cat)) then HoldsSums else SumFree MkSumFreeProof
  where
    isSum : TypeEntry -> Bool
    isSum (SumEntry _ _) = True
    isSum _ = False

||| The sum spelling an installation renders with: none, for a catalogue proved free of sum types, or C-DDL's.
public export
data Sums : Catalog -> Type where
  NoSums : (0 free : SumFreeProof c) -> Sums c
  SumsSpelled : SumSpelling -> Sums c

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An author's name as a UserName (the checker refused every other spelling).
authorName : String -> Outcome UserName
authorName s = case userName s of
  IsUserName u => Done u
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotUserName _ _ => ice (s ++ " is not an author's name the checker admits")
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

-- A map from every author name of the catalogue to its spelling, built (and every name validated) once.
nameMap : (UserName -> Obj) -> List String -> Outcome (TotalMap String SqlIdent)
nameMap obj ns = mapOutcome mapFromList (outcomeList (\n => mapOutcome (\u => (n, spell (obj u))) (authorName n)) ns)

-- The spelling of a name the catalogue lacks: unreachable for catalogue-derived terms (every name a term holds came
-- from the catalogue). If it were reached, PostgreSQL refuses the statement: `x_4294967295` is a PL/pgSQL variable
-- name no statement declares and no column has (author names hold no `_`), never another column read instead.
missingName : String -> SqlIdent
missingName _ = spell (Variable 4294967295)

||| The installation's one spelling of catalogue names, shared by every statement lowering and the DDL plan so the SQL
||| and the DDL cannot disagree on a name: tables in their author's schema, attributes, declared functions (arguments
||| in their declared order), statement aliases `g_<n>` (a name class no author's name can be: author names hold no
||| `_`), and the sum spelling. A statement's half (its rows, parameters, claims, stamp) is its lowering's.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
baseRender : (cat : Catalog) -> SqlNames -> Sums cat -> Outcome CatalogRender
baseRender cat names sums =
  let rels = mapVals (catRelations cat)
      relNames = map (\e => qualText (relation (entryHeading e))) rels
      layers = nub (map (\e => schemaText (schema (relation (entryHeading e)))) rels ++ map fst (mapVals (catFunctions cat)))
      attrNames = nub (concatMap (\e => map attributeName (attributes (entryHeading e))) rels)
      fns = mapToList (catFunctions cat) in
  andThen (nameMap UserRelation relNames) (\tables =>
    andThen (nameMap UserSchema layers) (\schemas =>
      andThen (nameMap UserColumn attrNames) (\attrs =>
        andThen (nameMap UserFunction (map fst fns)) (\fnIdents =>
          Done (MkCatalogRender names (table schemas tables) (\a => lookupMapOr (missingName a) a attrs)
            (call schemas fnIdents) (sumRender sums) (\n => spell (Alias (cast n))))))))
  where
    sumRender : Sums c -> SumRender
    sumRender (NoSums _) = NoSumRender
    sumRender (SumsSpelled sp) = SumRendered sp
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
baseRender : (cat : CheckedSchema) -> SqlNames -> Outcome (CatalogRender (rosterOf (envOf cat)))
baseRender cat names =
  let rels = declarations (envOf cat) KRelation
      relNames = map (\r => (declName (envOf cat) r).name) rels
      fns = declarations (envOf cat) KFunction
      -- each declared function by its name: its layer and its arguments' declared order
      fnDecls = mapFromList (map (\f => ((declName (envOf cat) f).name, (schemaText (declName (envOf cat) f).schema, map fst (fnSig (envOf cat) f).args))) fns)
      layers = nub (map (\r => schemaText (declName (envOf cat) r).schema) rels ++ map (\f => schemaText (declName (envOf cat) f).schema) fns) in
  andThen (nameMap UserRelation relNames) (\tables =>
    andThen (nameMap UserSchema layers) (\schemas =>
      andThen (nameMap UserFunction (map (\f => (declName (envOf cat) f).name) fns)) (\fnIdents =>
        Done (MkCatalogRender names (spellerOf (rosterNames (envOf cat))) (table schemas tables) (\a => spell (attrColumn a))
          (call fnDecls schemas fnIdents) (sumSpelling names cat) (\n => spell (Alias (cast n)))))))
  where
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
    ident : TotalMap String SqlIdent -> String -> SqlIdent
    ident m n = lookupMapOr (missingName n) n m
    table : TotalMap String SqlIdent -> TotalMap String SqlIdent -> QualName -> QualIdent
    table schemas tables (MkQualName (MkSchemaName l) n) = MkQualIdent (ident schemas l) (ident tables n)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    argNamed : List (String, SqlExpr NotNull) -> String -> List (SqlExpr NotNull)
    argNamed named a = map Builtin.snd (filter (\p => Builtin.fst p == a) named)
    argOrder : String -> List String
    argOrder f = case lookupMap f (catFunctions cat) of
      Found (_, MkFn _ args _ _ _ _) => map (\(Desc.Ast.MkAttribute n _) => nameText n) args
      Missing => []
    call : TotalMap String SqlIdent -> TotalMap String SqlIdent -> String -> ScalarTy -> List (String, SqlExpr NotNull)
        -> SqlExpr NotNull
    call schemas fnIdents f _ named =
      let layer = case lookupMap f (catFunctions cat) of
                    Found (l, _) => l
                    Missing => ""
          ordered = concatMap (argNamed named) (argOrder f) in
      EFnCall (Installed (MkQualIdent (ident schemas layer) (ident fnIdents f))) ordered
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    argNamed : List (String, SqlExpr ar NotNull) -> String -> List (SqlExpr ar NotNull)
    argNamed named a = map Builtin.snd (filter (\p => Builtin.fst p == a) named)
    call : TotalMap String (String, List String) -> TotalMap String SqlIdent -> TotalMap String SqlIdent -> String -> ScalarTy (rosterOf (envOf cat))
        -> List (String, SqlExpr ar NotNull) -> SqlExpr ar NotNull
    call fnDecls schemas fnIdents f _ named =
      let (layer, order) = lookupMapOr ("", []) f fnDecls
          ordered = concatMap (argNamed named) order in
      EFnCall (Installed (Named (MkQualIdent (ident schemas layer) (ident fnIdents f)))) ordered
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
-- A program's digest
------------------------------------------------------------------------------------------------------------------------

-- Every part of a program's canonical key is a self-delimiting token (its length first) or a fixed tag, so the key
-- is a prefix code: two programs have one key exactly when they are one IR.
tk : String -> String
tk s = show (length s) ++ ":" ++ s

nk : Nat -> String
nk n = show n ++ ";"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
headingKey : Heading -> String
headingKey h = fastConcat (tk (qualNameKey (relation h)) :: nk (length (attributes h))
  :: concatMap (\a => [tk (attributeName a), tk (scalarTyKey (attributeTy a))]) (attributes h))

atomKey : Atom renv cenv h -> List String
atomKey (AtomRel (MkRelRef q hd _)) = ["R", tk (qualNameKey q), tk (headingKey hd)]
atomKey (AtomLet hd ix) = ["L", nk (letPos ix), tk (headingKey hd)]
atomKey (AtomRows p hd) = ["W", tk p, tk (headingKey hd)]
atomKey (AtomValues hd rows) = "V" :: tk (headingKey hd) :: nk (length rows) :: map (tk . literalsKey . litRowLiterals) rows
atomKey (AtomCall fn hd args) = ["C", tk fn, tk (headingKey hd), tk (namedArgsKey args)]

atomsKey : Atoms renv cenv out -> List String
atomsKey AtomsNil = ["."]
atomsKey (AtomsSnoc rest a) = "," :: atomKey a ++ atomsKey rest

anyKey : AnyExpr ctx -> String
anyKey (MkAnyExpr t e) = tk (scalarTyKey t) ++ tk (exprKey e)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
headingKey : RosterSpell r -> (Heading r) -> String
headingKey sp h = fastConcat (nk (length (attributes h))
  :: concatMap (\a => [tk (attrNameText (attributeName a)), tk (spellingText (spellIn sp (attributeTy a)))]) (attributes h))

atomKey : RosterSpell r -> Atom {r} renv cenv h -> List String
atomKey sp (AtomRel (MkRelRef q hd _ _)) = ["R", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomDerived (MkDerivedRef q hd _)) = ["D", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomLet hd ix) = ["L", nk (letPos ix), tk (headingKey sp hd)]
atomKey sp (AtomRows (RowsOfParam p) hd) = ["W", tk p, tk (headingKey sp hd)]
atomKey sp (AtomRows RowsOfParent hd) = ["P", tk (headingKey sp hd)]
atomKey sp (AtomRows (RowsAdded q) hd) = ["A", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomValues hd rows) = "V" :: tk (headingKey sp hd) :: nk (length rows) :: map (tk . rowSpelling . litRowLiterals) rows
atomKey sp (AtomCall fn hd args) = ["C", tk fn, tk (headingKey sp hd), tk (namedSpelling sp args)]

atomsKey : RosterSpell r -> Atoms {r} renv cenv out -> List String
atomsKey sp AtomsNil = ["."]
atomsKey sp (AtomsSnoc rest a) = "," :: atomKey sp a ++ atomsKey sp rest
atomsKey sp (AtomsBuiltin rest b hd) = "," :: builtinKey b ++ atomsKey sp rest
  where
    builtinKey : Builtin {r} ctx h -> List String
    builtinKey (BRest t s) = ["Br", tk (exprSpelling sp t), tk (exprSpelling sp s)]
    builtinKey (BSplit t s) = ["Bs", tk (exprSpelling sp t), tk s.text]
    builtinKey (BSplitLast t s) = ["Bl", tk (exprSpelling sp t), tk s.text]
    builtinKey (BTokens t) = ["Bt", tk (exprSpelling sp t)]
    builtinKey (BSeries l h) = ["Bn", tk (exprSpelling sp l), tk (exprSpelling sp h)]
    builtinKey (BSumArm _ c g _) = ["Ba", tk (exprSpelling sp c), tk g]

anyKey : RosterSpell r -> AnyExpr {r} ctx -> String
anyKey sp (MkAnyExpr t e) = tk (spellingText (spellIn sp t)) ++ tk (exprSpelling sp e)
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

aggTag : AggFn -> String
aggTag AggCount = "c"
aggTag AggSum = "s"
aggTag AggMean = "m"
aggTag AggMin = "<"
aggTag AggMax = ">"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
groupingKey : Grouping ctx fs -> List String
groupingKey GroupNil = ["."]
groupingKey (GroupKey e rest) = "k" :: tk (exprKey e) :: groupingKey rest
groupingKey (GroupAgg fn a rest) = "a" :: aggTag fn :: anyKey a :: groupingKey rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
groupingKey : RosterSpell r -> Grouping {r} ctx fs -> List String
groupingKey sp GroupNil = ["."]
groupingKey sp (GroupKey e rest) = "k" :: tk (exprSpelling sp e) :: groupingKey sp rest
groupingKey sp (GroupAgg fn {a = t} e _ rest) = "a" :: aggTag fn :: anyKey sp (MkAnyExpr t e) :: groupingKey sp rest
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

dirTag : Logical.Rel.Direction -> String
dirTag Asc = "+"
dirTag Desc = "-"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
orderKey : OrderBy ctx -> List String
orderKey (MkOrderBy k ks) = nk (S (length ks)) :: concatMap (\(MkOrderKey a d) => [anyKey a, dirTag d]) (k :: ks)

limitKey : Limit cenv -> List String
limitKey Unlimited = ["u"]
limitKey (LimitTo e) = ["t", tk (exprKey e)]

mutual
  relKey : Rel renv cenv h -> List String
  relKey (Join hd atoms sel p sb _) =
    "J" :: tk (headingKey hd) :: atomsKey atoms ++ nk (length sel) :: map (tk . exprKey) sel
    ++ [tk (projKey p), case sb of { SetHead => "s"; BagHead => "b" }]
  relKey (GroupBy hd input g _) = "G" :: tk (headingKey hd) :: relKey input ++ groupingKey g
  relKey (OrderLimit md input o lim _) =
    "O" :: (case md of { ExactOrder => "e"; NearestFirst => "n" }) :: relKey input ++ orderKey o ++ limitKey lim
  relKey (FacetUnion a b rest _) = "U" :: nk (length rest) :: relKey a ++ relKey b ++ relsKey rest
  relKey (Fix base arm _) = "F" :: relKey base ++ relKey arm
  relKey (Let bound body _) = "T" :: relKey bound ++ relKey body
  relKey (DJoin _ left right out _) = "D" :: doutKey out ++ relKey left ++ relKey right

  relsKey : List (Rel renv cenv h) -> List String
  relsKey [] = []
  relsKey (r :: rs) = relKey r ++ relsKey rs

  doutKey : DOut k cenv l r h -> List String
  doutKey SemiOut = ["s"]
  doutKey AntiOut = ["a"]
  doutKey (InnerOut hd p) = ["i", tk (headingKey hd), tk (projKey p)]
  doutKey (OneOut hd p) = ["o", tk (headingKey hd), tk (projKey p)]

resultOrderKey : ResultOrder -> List String
resultOrderKey ByResultKey = ["k"]
resultOrderKey (ByColumns cs) = "c" :: nk (length cs) :: concatMap (\(p, d) => [nk p, dirTag d]) cs

mutual
  planKey : NestedPlan renv cenv t -> List String
  planKey (MkNestedPlan root o kids) = "P" :: relKey root ++ resultOrderKey o ++ kidsKey kids

  kidsKey : Children renv ctx cs -> List String
  kidsKey NoChildren = ["."]
  kidsKey (Child n c p ks) = "," :: tk n :: (case c of { One => "1"; Many => "*" }) :: planKey p ++ kidsKey ks

paramKey : ParamSpec -> List String
paramKey (ScalarParam n t) = ["s", tk n, tk (scalarTyKey t)]
paramKey (RowsParam n h) = ["r", tk n, tk (headingKey h)]

pageKey : PageSpec -> List String
pageKey Unpaged = ["u"]
pageKey (Paged cs f) = "p" :: tk (pageFormText f) :: resultOrderKey (ByColumns cs)

assignmentKey : Assignment ctx fs -> List String
assignmentKey AssignNil = ["."]
assignmentKey (AssignFrom e rest) = "f" :: tk (exprKey e) :: assignmentKey rest
assignmentKey (AssignFilled rest) = "d" :: assignmentKey rest
assignmentKey (AssignKept rest) = "k" :: assignmentKey rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
orderKey : RosterSpell r -> OrderBy {r} ctx -> List String
orderKey sp (MkOrderBy k ks) = nk (S (length ks)) :: concatMap (\(MkOrderKey {tp} a d) => [anyKey sp (MkAnyExpr tp a), dirTag d]) (k :: ks)

limitKey : RosterSpell r -> Limit {r} cenv -> List String
limitKey sp Unlimited = ["u"]
limitKey sp (LimitTo e) = ["t", tk (exprSpelling sp e)]

mutual
  relKey : RosterSpell r -> Rel {r} renv cenv h -> List String
  relKey sp (Join hd atoms sel p sb _) =
    "J" :: tk (headingKey sp hd) :: atomsKey sp atoms ++ nk (length sel) :: map (tk . exprSpelling sp) sel
    ++ [tk (projSpelling sp p), case sb of { SetHead => "s"; BagHead => "b" }]
  relKey sp (GroupBy hd input g _) = "G" :: tk (headingKey sp hd) :: relKey sp input ++ groupingKey sp g
  relKey sp (OrderLimit input spec _) =
    "O" :: (case spec of { ExactOrder _ _ => "e"; NearestFirst _ _ => "n" }) :: relKey sp input
    ++ orderKey sp (specOrder spec) ++ limitKey sp (specLimit spec)
  relKey sp (FacetUnion a b rest _) = "U" :: nk (length rest) :: relKey sp a ++ relKey sp b ++ relsKey sp rest
  relKey sp (Fix base arm _) = "F" :: relKey sp base ++ relKey sp arm
  relKey sp (Let bound body _) = "T" :: relKey sp bound ++ relKey sp body
  relKey sp (DJoin _ left right out _) = "D" :: doutKey sp out ++ relKey sp left ++ relKey sp right

  relsKey : RosterSpell r -> List (Rel {r} renv cenv h) -> List String
  relsKey sp [] = []
  relsKey sp (x :: rs) = relKey sp x ++ relsKey sp rs

  doutKey : RosterSpell r -> DOut {r} k cenv l rh h -> List String
  doutKey sp SemiOut = ["s"]
  doutKey sp AntiOut = ["a"]
  doutKey sp (InnerOut hd p) = ["i", tk (headingKey sp hd), tk (projSpelling sp p)]
  doutKey sp (MarkOut hd p) = ["m", tk (headingKey sp hd), tk (projSpelling sp p)]

resultOrderKey : ResultOrder {r} h -> List String
resultOrderKey ByResultKey = ["k"]
resultOrderKey (ByColumns cs) =
  "c" :: nk (length (neToList cs)) :: concatMap (\(MkColOrder c d) => [nk (colPos c), dirTag d]) (neToList cs)

mutual
  planKey : RosterSpell r -> NestedPlan {r} renv cenv t -> List String
  planKey sp (MkNestedPlan root o kids) = "P" :: relKey sp root ++ resultOrderKey o ++ kidsKey sp kids

  kidsKey : RosterSpell r -> Children {r} renv ctx cs -> List String
  kidsKey sp NoChildren = ["."]
  kidsKey sp (Child n c p ks) = "," :: tk n :: (case c of { One => "1"; AtLeastOne => "+"; Many => "*" }) :: planKey sp p ++ kidsKey sp ks

paramKey : RosterSpell r -> (ParamSpec r) -> List String
paramKey sp (ScalarParam n t) = ["s", tk n, tk (spellingText (spellIn sp t))]
paramKey sp (RowsParam n h) = ["r", tk n, tk (headingKey sp h)]

pageKey : PageSpec -> List String
pageKey Unpaged = ["u"]
pageKey (Paged f) = ["p", tk (wireWord pageFormWords f)]

-- A stamp's source as key tokens: its clock (a lock group's, or a relation's own child clock) and its clock key.
stampFillKey : StampFill -> List String
stampFillKey (MkStampFill (GroupClockName g) k) = ["g", tk g.schema.schemaText, tk g.name] ++ map tk (neToList k)
stampFillKey (MkStampFill (ChildClockName r c) k) = ["c", tk r.schema.schemaText, tk r.name, tk c] ++ map tk (neToList k)

assignmentKey : RosterSpell r -> Assignment {r} ctx fs -> List String
assignmentKey sp AssignNil = ["."]
assignmentKey sp (AssignFrom e rest) = "f" :: tk (exprSpelling sp e) :: assignmentKey sp rest
assignmentKey sp (AssignFilled rest) = "d" :: assignmentKey sp rest
assignmentKey sp (AssignStamped fill rest) = "s" :: (stampFillKey fill ++ assignmentKey sp rest)
assignmentKey sp (AssignChecked e rest) = "c" :: tk (exprSpelling sp e) :: assignmentKey sp rest
assignmentKey sp (AssignNow _ rest) = "n" :: assignmentKey sp rest
assignmentKey sp (AssignKept rest) = "k" :: assignmentKey sp rest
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

opKey : Logical.Write.ChangeOp -> String
opKey (InsertOp RefuseConflict) = "i"
opKey (InsertOp FirstWriterWins) = "f"
opKey PutOp = "p"
opKey UpdateOp = "u"
opKey DeleteOp = "d"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

changeKey : Change -> List String
changeKey (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey th) :: tk (headingKey ih) :: relKey input
  ++ nk (length gs) :: concatMap (\(MkRowPred c ph b) => tk (headingKey c) :: tk (headingKey ph) :: relKey b) gs
  ++ assignmentKey asg
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
opKey DeleteUnderOp = "du"

changeKey : RosterSpell r -> (Change r ls) -> List String
changeKey sp (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey sp th) :: tk (headingKey sp ih) :: relKey sp input
  ++ nk (length gs) :: concatMap (\(MkRowPred ph b) => tk (headingKey sp ih) :: tk (headingKey sp ph) :: relKey sp b) gs
  ++ assignmentKey sp asg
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

pathKey : DeclPath -> String
pathKey (MkDeclPath k q) = nk (cast (declKindIndex k)) ++ tk (qualNameKey q)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readKey : String -> ReadIR -> List String
readKey tag (MkReadIR p _ card ps _ plan pg) =
  tag :: pathKey p :: (case card of { One => "1"; Many => "*" }) :: nk (length ps) :: concatMap paramKey ps
  ++ planKey plan ++ pageKey pg

||| A program's canonical key: its path and its whole IR, a prefix code (equal keys, equal programs).
export
programKey : LogicalProgram -> String
programKey (ReadLogical r) = fastConcat (readKey "r" r)
programKey (WriteLogical (MkWriteIR p _ md ps strata rbs)) = fastConcat
  ("u" :: pathKey p :: (case md of { CallMode => "c"; LoadMode => "l" }) :: nk (length ps) :: concatMap paramKey ps
   ++ nk (length strata) :: concatMap (\st => nk (length (stratumChanges st)) :: concatMap changeKey (stratumChanges st)) strata
   ++ nk (length rbs) :: concatMap (\(MkReadBack n _ plan) => tk n :: planKey plan) rbs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readKey : RosterSpell r -> String -> (ReadIR r) -> List String
readKey sp tag (MkReadIR p _ card ps _ plan pg gs _ _) =
  tag :: pathKey p :: (case card of { One => "1"; AtLeastOne => "+"; Many => "*" }) :: nk (length ps) :: concatMap (paramKey sp) ps
  ++ planKey sp plan ++ pageKey pg
  -- an ungated read's key is its key before gates existed, so its digest stands
  ++ (case gs of { [] => []; (_ :: _) => "g" :: nk (length gs) :: map (tk . exprSpelling sp) gs })

||| A program's canonical key: its path and its whole IR, a prefix code (equal keys, equal programs).
export
programKey : RosterSpell r -> (LogicalProgram r) -> String
programKey sp (ReadLogical r) = fastConcat (readKey sp "r" r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
programKey sp (WriteLogical (MkWriteIR p _ md ps le lts strata rbs gs _ _ es ans)) = fastConcat
=======
programKey sp (WriteLogical (MkWriteIR p _ md ps le lts strata rbs gs _ es ans)) = fastConcat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
programKey sp (WriteLogical (MkWriteIR p _ md ps le lts strata rbs gs _ es ans)) = fastConcat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
programKey sp (WriteLogical (MkWriteIR p _ md ps le lts strata rbs gs _ es ans)) = fastConcat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ("u" :: pathKey p :: (case md of { CallMode => "c"; LoadMode => "l" }) :: nk (length ps) :: concatMap (paramKey sp) ps
   -- a program of no let keys as before lets existed, so its digest (and every contract id over it) stands
   ++ (case letsInOrder lts of
         [] => []
         ls@(_ :: _) => "l" :: nk (length ls) :: concatMap (\l => nk l.letStratum :: tk (headingKey sp l.letHeading) :: relKey sp l.letBody) ls)
   ++ strataKey strata
   ++ nk (length rbs) :: concatMap (\(MkReadBack n _ plan) => tk (userNameText n) :: planKey sp plan) rbs
   -- an ungated program's key is its key before gates existed, so its digest (and every contract id over it) stands
   ++ (case gs of { [] => []; (_ :: _) => "g" :: nk (length gs) :: map (tk . exprSpelling sp) gs })
   -- a program expecting no conflict keys as before expected conflicts existed
   ++ (case es of
         [] => []
         (_ :: _) => "e" :: nk (length es) :: concatMap (\e => [tk (userNameText (armTagName e.arm)), nk (finToNat e.constraint.slotIx), nk (length (neToList e.sites))]
                                                          ++ map nk (neToList e.sites)) es)
   -- a program answering its commit keys as before outcome arms existed (its writer only types its arms' names)
   ++ (case ans of
         AnswersCommit => []
         AnswersArms as l _ => "o" :: nk (length as) :: concatMap (\a => tk (userNameText (armTagName a.arm)) :: tk (headingKey sp a.armHead) :: relKey sp a.armRel) (as ++ [l])))
  where
    -- each change marked as one statement
    changesKey : List (Change r le) -> List String
    changesKey = concatMap (\c => nk 1 :: changeKey sp c)
    -- a program of one stratum keys as its changes alone, as before strata were admitted, so its digest (and every
    -- contract id over it) stands; one of more strata states each stratum's count
    strataKey : List (Stratum r le) -> List String
    strataKey [st] = nk (length (stratumChanges st)) :: changesKey (stratumChanges st)
    strataKey sts = "S" :: nk (length sts) :: concatMap (\st => nk (length (stratumChanges st)) :: changesKey (stratumChanges st)) sts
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

||| A program's digest: the domain-separated SHA-256 of its canonical key. The access proofs and the lowered
||| program are indexed by it (taken after optimization, so it names the IR that runs).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
programDigest : LogicalProgram -> Digest
programDigest p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey p))
=======
programDigest : RosterSpell r -> (LogicalProgram r) -> Digest
programDigest sp p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey sp p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
programDigest : RosterSpell r -> (LogicalProgram r) -> Digest
programDigest sp p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey sp p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
programDigest : RosterSpell r -> (LogicalProgram r) -> Digest
programDigest sp p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey sp p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
programDigest : RosterSpell r -> (LogicalProgram r) -> Digest
programDigest sp p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey sp p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
