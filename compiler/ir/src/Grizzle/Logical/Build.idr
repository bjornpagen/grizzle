module Grizzle.Logical.Build

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
import Grizzle.Check.Schema.Position
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256

%default total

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

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

export
nameText : Name -> String
nameText (MkName t _) = t

export
qualText : QualName -> String
qualText (MkQualName _ n) = n

ice : String -> Outcome a
ice m = Internal (MkIce ("Logical.Build: " ++ m))

safeInteger : SafeInt -> Integer
safeInteger (MkSafeInt v _) = v

lookupMapOr : Ord k => val -> k -> TotalMap k val -> val
lookupMapOr d k m = case lookupMap k m of
  Found x => x
  Missing => d

mapVals : TotalMap k val -> List val
mapVals m = map snd (mapToList m)

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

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
data CatTypeEntry : Type where
  ||| A refinement type, and whether its `=` is value identity (its base's, Check.Schema's `equalityIsIdentity`).
  RefinementEntry : SchemaName -> (identity : Bool) -> CatTypeEntry
  EnumEntry : SchemaName -> OrderState -> CatTypeEntry
  SumEntry : SchemaName -> List (String, List AttributeDesc) -> CatTypeEntry

export
record Catalog where
  constructor MkCatalog
  catTypes : TotalMap String CatTypeEntry
  catRelations : TotalMap String RelEntry
  ||| Every declared function with the layer that declares it.
  catFunctions : TotalMap String (String, FnDesc)
  catClaims : TotalMap String (List AttributeDesc)
  catFirstWriterWins : List String

catTypeEntry : Catalog -> String -> Outcome CatTypeEntry
catTypeEntry cat n = lookupOr ("type " ++ n ++ " is not in the catalogue") (lookupMap n (catTypes cat))

mutual
  ||| The scalar type of a Desc type, each named type qualified by the layer that declares it.
  export
  catScalarOf : Catalog -> TypeDesc -> Outcome ScalarTy
  catScalarOf _ (TypeScalar k) = Done (kindTy k)
  catScalarOf _ (TypeNumeric PrecisionAny) = Done (TyNumeric NumericAny)
  catScalarOf _ (TypeNumeric PrecisionIntegral) = Done (TyNumeric NumericIntegral)
  catScalarOf _ (TypeNumeric (PrecisionFixed p sc)) =
    Done (TyNumeric (NumericFixed (fromInteger (safeInteger p)) (fromInteger (safeInteger sc))))
  catScalarOf _ (TypeText _ _) = Done TyText
  catScalarOf cat (TypeRange e) = mapOutcome TyRange (catScalarOf cat e)
  catScalarOf _ (TypeVector d) = Done (TyVector (fromInteger (safeInteger d)))
  catScalarOf _ (TypeBytea _ _) = Done TyBytea
  catScalarOf _ (TypeSearch c) = Done (TySearch c)
  catScalarOf cat (TypeRefinement n) = andThen (catTypeEntry cat (nameText n)) (\te => case te of
    RefinementEntry l _ => Done (TyRefinement (MkQualName l (nameText n)))
    _ => ice (nameText n ++ " is not a refinement type"))
  catScalarOf cat (TypeSum n) = andThen (catTypeEntry cat (nameText n)) (\te => case te of
    SumEntry l _ => Done (TySum (MkQualName l (nameText n)))
    _ => ice (nameText n ++ " is not a sum type"))
  catScalarOf cat (TypeEnum n _) = andThen (catTypeEntry cat (nameText n)) (\te => case te of
    EnumEntry l o => Done (TyEnum (MkQualName l (nameText n)) o)
    _ => ice (nameText n ++ " is not an enumerated type"))
  catScalarOf cat (TypeSet n) = andThen (catTypeEntry cat (nameText n)) (\te => case te of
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
catSumQual : Catalog -> String -> Outcome QualName
catSumQual cat n = andThen (catTypeEntry cat n) (\te => case te of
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
    field (Desc.Ast.MkAttribute n t) = mapOutcome (\ty => MkAttribute (nameText n) ty) (catScalarOf cat t)

baseHeading : Catalog -> QualName -> List BaseAttributeDesc -> Outcome Heading
baseHeading cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : BaseAttributeDesc -> Outcome Attribute
    field (MkBaseAttribute n t _) = mapOutcome (\ty => MkAttribute (nameText n) ty) (catScalarOf cat t)

-- How each attribute of a definition gets its value, by name.
modesOf : DefinitionDesc -> TotalMap String FieldMode
modesOf (DefinitionBase _ as) = mapFromList (map (\(MkBaseAttribute n _ w) => (nameText n, writingMode w)) (neToList as))
modesOf (DefinitionDerived as _) = mapFromList (map (\(Desc.Ast.MkAttribute n _) => (nameText n, Maintained)) (neToList as))

export
indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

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

-- The closure assumes each key holds on every row. A key with a selection only constrains matching rows.
keysByRelation : List ConstraintDesc -> TotalMap String (List (NonEmpty TermDesc))
keysByRelation cs = foldl add emptyMap (reverse cs)
  where
    add : TotalMap String (List (NonEmpty TermDesc)) -> ConstraintDesc -> TotalMap String (List (NonEmpty TermDesc))
    add m (MkConstraint _ _ (RuleKey (MkSide rel ts []))) = insertWithMap (++) (nameText rel) [ts] m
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
typeEntries : SchemaDesc -> List (String, CatTypeEntry)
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
  in mapOutcome (\rs => { catRelations := mapFromList rs } cat0)
       (outcomeList (relEntry cat0 keys) (concatMap relsOf layers))
  where
    fww : ConstraintDesc -> List String
    fww (MkConstraint _ _ (RuleFirstWriterWinsKey r)) = [nameText r]
    fww _ = []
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

||| What a program's term leaves read (Logical.Typing's TermEnv: the catalogue's types, the program's atoms, rows,
||| parameters and node), with the recursion's own rows as a position of the relation environment.
record Env where
  constructor MkEnv
  term : TermEnv
  envCat : Catalog
  ||| The recursion's own rows, as a position of the relation environment.
  envSelf : Lookup Nat

envLayer : Env -> String
envLayer e = e.term.layer

envAttr : Env -> AttrAt
envAttr e = e.term.atoms

envOuter : Env -> Lookup Nat
envOuter e = e.term.outer

envRow : Env -> Lookup Nat
envRow e = e.term.row

envParams : Env -> TotalMap String ScalarTy
envParams e = e.term.params

envRowsParams : Env -> TotalMap String Heading
envRowsParams e = e.term.rowsParams

envAt : Env -> JsonPath
envAt e = e.term.at

||| The catalogue's types as the term typer asks for them.
catalogResolver : Catalog -> TypeResolver
catalogResolver cat = MkTypeResolver (catScalarOf cat) entry fn claims
  where
    attrTy : AttributeDesc -> Outcome (String, ScalarTy)
    attrTy (Desc.Ast.MkAttribute n t) = mapOutcome (\st => (nameText n, st)) (catScalarOf cat t)
    found : Outcome a -> Lookup a
    found (Done x) = Found x
    found _ = Missing
    entry : String -> Lookup TypeEntry
    entry n = case lookupMap n (catTypes cat) of
      Missing => Missing
      Found (RefinementEntry l i) => Found (RefinementType l i)
      Found (EnumEntry l o) => Found (EnumType l o)
      Found (SumEntry l arms) =>
        found (mapOutcome (SumType l) (outcomeList (\(t, as) => mapOutcome (\fs => (t, fs)) (outcomeList attrTy as)) arms))
    fn : String -> Lookup FunctionSig
    fn n = case lookupMap n (catFunctions cat) of
      Missing => Missing
      Found (l, MkFn _ params (ReturnsScalar rt) _ _ _) =>
        found (andThen (outcomeList attrTy params) (\ps => mapOutcome (MkFunctionSig ps . ReturnsScalarTy) (catScalarOf cat rt)))
      Found (l, MkFn _ params (ReturnsRelation hd _) _ _ _) =>
        found (andThen (outcomeList attrTy params) (\ps =>
          mapOutcome (MkFunctionSig ps . ReturnsRows) (headingOf cat (MkQualName (MkSchemaName l) n) (neToList hd))))
    claims : String -> Lookup (List (String, ScalarTy))
    claims c = case lookupMap c (catClaims cat) of
      Missing => Missing
      Found as => found (outcomeList attrTy as)

||| A program's term faults. A program's row is the checker's (an attribute it lacks is never typed here), and every
||| leaf a program may not read was refused by the checker at its node, so one reaching the typer is refused as a
||| construct not lowered.
programFaults : TermFaults
programFaults = MkTermFaults (\a => NotImplemented ("an attribute " ++ a ++ " its row lacks"))
                             (\_ => NotImplemented "a term reading what its program does not hold")

||| A program's environment, as Logical.Typing's TermEnv in a program.
mkEnv : Catalog -> String -> AttrAt -> Lookup Nat -> Lookup Nat -> TotalMap String ScalarTy -> TotalMap String Heading
     -> Lookup Nat -> JsonPath -> Env
mkEnv cat layer atoms o r ps rps self at =
  MkEnv (MkTermEnv InProgram (catalogResolver cat) programFaults layer atoms o r Missing ps rps at) cat self

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

||| The environment under k more rows pushed onto the row context.
shiftRows : Nat -> Env -> Env
shiftRows k e = { term := Typing.shiftRows k e.term } e

||| The environment under one more let binding.
shiftLet : Env -> Env
shiftLet e = { envSelf := shiftPos 1 (envSelf e) } e

||| An author's term refused, at the node the environment points at.
refuse : Env -> RefusalKind -> Outcome a
refuse env k = Typing.refuse env.term k

||| A construct of the author's this builder does not lower yet: refused at its node (GZ0090), never guessed.
notYet : Env -> String -> Outcome a
notYet env c = Typing.notYet env.term c

||| The environment at a node below its own: its refusals point there.
under : Env -> List JsonSegment -> Env
under env segs = { term := Typing.under env.term segs } env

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
atomOf env _ cenv (SourceCall fn args) = case lookupMap (nameText fn) (catFunctions (envCat env)) of
  Missing => ice ("function " ++ nameText fn ++ " is not in the catalogue")
  Found (_, MkFn _ params (ReturnsRelation hd _) _ _ _) =>
    andThen (headingOf (envCat env) (MkQualName (MkSchemaName (envLayer env)) (nameText fn)) (neToList hd)) (\h =>
      andThen (outcomeList typedParam params) (\ps =>
        mapOutcome (\as => MkSomeAtom h (AtomCall (nameText fn) h as)) (namedArgs env.term cenv ps args)))
  Found _ => ice ("function " ++ nameText fn ++ " returns a scalar, read as rows")
  where
    typedParam : AttributeDesc -> Outcome (String, ScalarTy)
    typedParam (Desc.Ast.MkAttribute n t) = mapOutcome (\st => (nameText n, st)) (catScalarOf (envCat env) t)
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
    one at i a v = andThen (both (attrRef at.term out i a) (inferRaw (under at [AtKey "value"]).term out v)) (\(lhs, rhs) =>
      let bound = case rhs of
                    Typed b => if anyTy b == anyTy lhs then comparedAt at.term CmpEq (Typed lhs) rhs
                               else notYet at "a binding of two types"
                    Untyped _ => comparedAt at.term CmpEq (Typed lhs) rhs in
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
  mapOutcome (\(x, xs) => x :: xs) (both (boolTerm (under env (node j)).term out e) (plains env node out rest))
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
    item (HeadTerm v) = mapOutcome (KeyItem (nameText n) . termAny env.term.resolver) (inferRaw (under at [AtKey "value"]).term out v)
    item HeadCount = Done (CountItem (nameText n))
    item (HeadAggregate fn a) = mapOutcome (AggItem (nameText n) fn . termAny env.term.resolver) (inferRaw (under at [AtKey "arg"]).term out a)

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
      andThen (inferRaw e.term out v) (\rhs => andThen (compareAt e.term.resolver CmpEq (Typed lhs) rhs) (\eq =>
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
        envR = { term.atoms := RegionAtoms n 0 hs } (shiftRows n env)
        conj = map classify (indexed selection) in
    andThen (both (bindingConjuncts envR out ads) (plains envR (\j => [AtKey "selection", AtIndex j]) out conj)) (\(bs, ps) =>
      case correlateds conj of
        [] => buildHead envR renv cenv out atoms (bs ++ ps) target (neToList projection) sb
        corr => andThen (flatHeading out n) (\b =>
          andThen (projFrom (attributes b) (flatNamed out n)) (\pb =>
            let cur0 = mkJoin b atoms (bs ++ ps) pb BagHead
                envB = { term.atoms := BindingRow 0 hs } (shiftRows 1 env) in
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

||| A read's paging: none, or a page form. A page's key is its root's ResultOrder (the order its rows leave the
||| database in), stated once on the root's NestedPlan, so the page and the result can never order differently.
public export
data PageSpec : Type where
  Unpaged : PageSpec
  Paged : PageForm -> PageSpec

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

||| The order a read's result leaves the database in, as an OrderBy over its heading: its declared columns, or (ByResultKey)
||| every attribute ascending, the canonical result order. The one source of a result's ORDER BY: RelTake reads it, and
||| the planner orders a ByResultKey root by it.
export
resultOrderBy : (h : Heading) -> ResultOrder -> Outcome (OrderBy (h :: cenv))
resultOrderBy h (ByColumns cs) = orderByOf h cs
resultOrderBy h ByResultKey = orderByOf h (allAscending h)

||| A read's root as it leaves the database: ordered by its result order (resultOrderBy), unless it already is one
||| order and limit (an ordered, taken or nearest read). Every NestedPlan root a read or a read-back holds is built
||| so; the planner drops the ORDER BY of a root it proves holds at most one row (Opt.Rules).
export
orderedRoot : {h : Heading} -> ResultOrder -> Rel [] [] h -> Outcome (Rel [] [] h)
orderedRoot _ r@(OrderLimit _ _ _ _ _) = Done r
orderedRoot o r = mapOutcome (\ob => mkOrderLimit ExactOrder r ob Unlimited) (resultOrderBy h o)

-- A read's shape with its root ordered as it leaves the database.
orderedShape : Shaped [] [] -> Outcome (Shaped [] [])
orderedShape sh = mapOutcome (\r => { shRel := r } sh) (orderedRoot (shOrder sh) (shRel sh))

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
      let envC = { term.outer := Found 0, term.atoms := NoAtoms, term.row := shiftPos 1 (envRow env) } (under env [AtKey "child"])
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
      andThen (countOf {cenv = cenv} env count) (\n =>
        mapOutcome (\o => { shRel := mkOrderLimit ExactOrder (shRel sh) o (LimitTo n) } sh)
          (resultOrderBy {cenv = cenv} (shHeading sh) (shOrder sh))))
  buildRelExpr env renv cenv target (RelNearest input by count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (orderCols (shHeading sh) [MkOrdering by Ascending]) (\cols =>
        andThen (countOf {cenv = cenv} env count) (\n =>
          mapOutcome (\o => { shRel := mkOrderLimit NearestFirst (shRel sh) o (LimitTo n), shOrder := ByColumns cols } sh)
            (orderByOf {cenv = cenv} (shHeading sh) cols))))
  buildRelExpr env renv cenv target (RelPage input by form) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shOrder := ByColumns cols, shPage := Paged form } sh)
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
  let env0 = { term.row := Found 0, term.atoms := NoAtoms, term.outer := Missing } env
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
  Done (mkEnv cat layer NoAtoms Missing Missing (mapFromList (concat ss)) (mapFromList (concat rs)) Missing at))
  where
    scalar : ParamDesc -> Outcome (List (String, ScalarTy))
    scalar (MkParam n (ParamScalar t)) = mapOutcome (\ty => [(nameText n, ty)]) (catScalarOf cat t)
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
    (andThen (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body) orderedShape))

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
      -- a computed attribute the input gives is the database's to fill, the given value checked against it
      IsTyped e => case lookupMap (attributeName f) modes of
        Found Computed => Done (AssignChecked e rest)
        _ => Done (AssignFrom e rest)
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
||| Every relation an inclusion dependency the checker admitted makes wait for another (its child for its parent): a
||| native one's (resolvedInclusions) and a set-wise one's, a selected side's included (setWiseInclusions), by name.
||| Read off the checked schema, never off the description's constraints.
export
record InclusionOrder where
  constructor MkInclusionOrder
  waitsForOf : List (String, String)

||| Each (child, parent) of the order: the child's changes wait for the parent's.
export
waitsFor : InclusionOrder -> List (String, String)
waitsFor = (.waitsForOf)

export
inclusionOrderOf : CheckedSchema -> InclusionOrder
inclusionOrderOf cs =
  MkInclusionOrder (map (\i => (qualText i.child, qualText i.parent)) (resolvedInclusions cs)
                    ++ map (\i => (qualText i.child, qualText i.parent)) (setWiseInclusions cs))

orderChanges : InclusionOrder -> List Change -> List Change
orderChanges (MkInclusionOrder incl) cs =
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
buildWrite : Catalog -> InclusionOrder -> DeclPath -> JsonPath -> UpdateProgramDesc -> Outcome WriteIR
buildWrite cat order p at (MkUpdateProgram _ mode params (MkNonEmpty c cs) reads _) = andThen (paramEnv cat (layerOf p) at params) (\env =>
  andThen (gatherAll (buildChange env) (c :: cs)) (\changes =>
    andThen (gatherAll (readBack env) reads) (\rbs =>
      let strata = map (\x => MkStratum x []) (orderChanges order changes)
          md = case mode of
                 ModeCall => CallMode
                 ModeLoad => LoadMode in
      Done (MkWriteIR p at md (paramSpecs env params) strata rbs))))
  where
    readBack : Env -> ReadBackDesc -> Outcome ReadBack
    readBack env (MkReadBack n body) =
      mapOutcome (\sh => case toPlan sh of MkSomePlan ty plan => MkReadBack (nameText n) ty plan)
        (andThen (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body)
                 orderedShape)

------------------------------------------------------------------------------------------------------------------------
-- Policies and relations
------------------------------------------------------------------------------------------------------------------------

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
    let env = mkEnv cat layer NoAtoms Missing Missing emptyMap emptyMap Missing at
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
  ||| Written rows, and the columns PostgreSQL computes from each written row.
  Extensional : WriteMode -> ComputedColumns h -> Positioning h -> Definition h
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
      env = mkEnv cat (schemaText (schema (relation h))) NoAtoms Missing (Found 0) emptyMap emptyMap Missing at in
  andThen (typeTerm env.term [h] TyBool t.tuplePredicate) (\p => case tupleCheck t.tuplePath t.tupleAt p of
    Right c => Done c
    Left why => Refused (MkNonEmpty (MkRefusal (InDescription at) (TupleNotRowLocal t.tuplePath.declName why)) []))

||| The schema's admitted computed attributes, by the qualified name of their relation, each with its attribute's name.
computedByRelation : CheckedSchema -> TotalMap String (List (String, ComputedAttribute))
computedByRelation cs =
  foldl (\m, ((q, a), c) => insertWithMap (++) (qualText q) [(a, c)] m) emptyMap (computedAttributes cs)

||| A base relation's computed columns: each admitted computed attribute's term typed at its attribute's type over one
||| stored row (the checked row, as a tuple constraint's), then proved row-local and total (Logical.Computed).
buildComputed : Catalog -> (h : Heading) -> TotalMap String FieldMode -> List (String, ComputedAttribute)
             -> Outcome (ComputedColumns h)
buildComputed _ _ _ [] = Done NoComputed
buildComputed cat h modes (c :: cs) =
  andThen (storedRow h modes) (\s => mapOutcome (\(x, xs) => WithComputed s (MkNonEmpty x xs)) (both (column s c) (gatherAll (column s) cs)))
  where
    column : (s : StoredRow h) -> (String, ComputedAttribute) -> Outcome (ComputedColumn s)
    column s (a, c) =
      let at = computedAt c ++ [AtKey "expr"]
          env = mkEnv cat (schemaText (schema (relation h))) NoAtoms Missing (Found 0) emptyMap emptyMap Missing at in
      andThen (catScalarOf cat (computedType c)) (\t =>
        andThen (typeTerm env.term [storedOf s] t (computedExpr c)) (computedColumn (relation h) a at t))

||| The schema's admitted position attributes, by the qualified name of their relation, each with its attribute's name.
positionsByRelation : CheckedSchema -> TotalMap String (List (String, PositionAttribute))
positionsByRelation cs =
  foldl (\m, ((q, a), p) => insertWithMap (++) (qualText q) [(a, p)] m) emptyMap (positionAttributes cs)

||| A base relation's position: none, or the one the checker admitted (the primary key's last attribute, so a
||| relation has at most one; a second is the checker's own bug).
buildPositioning : (h : Heading) -> List (String, PositionAttribute) -> Outcome (Positioning h)
buildPositioning _ [] = Done Unpositioned
buildPositioning h [(a, p)] = mapOutcome Positioned (positionColumn h a (positionGroup p) (orderedBy (positionOrder p)) (positionAt p))
  where
    orderedBy : PositionOrder -> List String
    orderedBy GroupUnordered = []
    orderedBy (GroupOrderedBy b) = [b]
buildPositioning h _ = ice ("two positions in " ++ qualText (relation h))

buildRelation : Catalog -> TotalMap String (List ResolvedTuple) -> TotalMap String (List (String, ComputedAttribute))
             -> TotalMap String (List (String, PositionAttribute)) -> RelEntry -> Outcome RelationIR
buildRelation cat tuples computed positions (MkRelEntry h modes ks md def at) = case def of
  DefinitionBase _ _ =>
    let rel = qualText (relation h) in
    andThen (both (buildComputed cat h modes (lookupMapOr [] rel computed))
                  (both (buildPositioning h (lookupMapOr [] rel positions)) (gatherAll (buildTuple cat h) (lookupMapOr [] rel tuples))))
      (\(cc, pp, checks) => Done (MkRelationIR (relation h) h ks (Extensional md cc pp) at checks))
  DefinitionDerived _ body => case lookupMapOr [] (qualText (relation h)) tuples of
    (t :: _) => ice ("the tuple constraint " ++ t.tuplePath.declName.name ++ " as a table CHECK of the derived relation "
                     ++ qualText (relation h) ++ " (Check.Schema admits a tuple constraint over a base relation alone)")
    [] =>
     let env = mkEnv cat (schemaText (schema (relation h))) NoAtoms Missing Missing emptyMap emptyMap Missing at in
     andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared h) body) (\sh => andThen (flatRel sh) (\o => case atHeading h o of
      Found r => Done (MkRelationIR (relation h) h ks (Intensional r) at [])
      Missing => ice ("derived relation " ++ qualText (relation h) ++ " computes another heading")))

||| Which rows of a relation of heading `h` an inclusion's side names: every one, or those its selection picks, the
||| selection typed once as a TupleCheck over one row of `h` (a row-local Boolean term, its proof carried, as a tuple
||| constraint's).
public export
data SideRowsIR : Heading -> Type where
  EveryRowIR : SideRowsIR h
  SelectedIR : TupleCheck h -> SideRowsIR h

||| A set-wise inclusion's two sides as the IR holds them: each relation's heading and the rows of it the side names.
public export
record InclusionSidesIR where
  constructor MkInclusionSidesIR
  childHeading : Heading
  childRows : SideRowsIR childHeading
  parentHeading : Heading
  parentRows : SideRowsIR parentHeading

-- One side's rows: its admitted selection's conjuncts typed by Logical.Typing over one row of `h` at the selection's
-- own node, each refusal at its leaf, the conjunction's RowLocal proof decided once.
buildSideRows : Catalog -> DeclPath -> (h : Heading) -> SideFilter -> Outcome (SideRowsIR h)
buildSideRows _ _ _ EveryRowOf = Done EveryRowIR
buildSideRows cat c h (Filtered sel _) =
  mapOutcome SelectedIR
    (typeRowPredicate (catalogResolver cat) faults h c sel.at (neMap rowTerm sel.conjuncts))
  where
    faults : TermFaults
    faults = MkTermFaults (\a => UnknownAttribute (relation h) a NoNearest) (TupleNotRowLocal c.declName)

-- Every set-wise inclusion's typed sides, by its constraint's path: both sides typed, every refusal of either kept.
buildInclusionSides : Catalog -> List SetWiseInclusion -> Outcome (TotalMap DeclPath InclusionSidesIR)
buildInclusionSides cat incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseInclusion -> Outcome (DeclPath, InclusionSidesIR)
    one i = case (catalogRelation cat (qualText i.child), catalogRelation cat (qualText i.parent)) of
      (Found ce, Found pe) =>
        mapOutcome (\(cr, pr) => (i.path, MkInclusionSidesIR (entryHeading ce) cr (entryHeading pe) pr))
          (both (buildSideRows cat i.path (entryHeading ce) i.childRows) (buildSideRows cat i.path (entryHeading pe) i.parentRows))
      _ => ice ("a set-wise inclusion over a relation the catalogue lacks: " ++ i.path.declName.name)

------------------------------------------------------------------------------------------------------------------------
-- The logical set
------------------------------------------------------------------------------------------------------------------------

||| Every relation, program and policy of an installation, in logical IR, with the checked bindings (principals,
||| endpoints) the later passes read.
export
record LogicalSet where
  constructor MkLogicalSet
  setRelations : List RelationIR
  setPrograms : List LogicalProgram
  setPolicies : List BuiltPolicy
  ||| Each program's serving principals (those whose reads or updates name it), by the program's name.
  setPrincipals : TotalMap String (List DeclPath)
  setBindings : CheckedBindings
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path (Check.Schema's setWiseInclusions).
  setInclusionSides : TotalMap DeclPath InclusionSidesIR

||| A set-wise inclusion's typed sides, by its constraint's path. Missing for a path of a set-wise inclusion is the
||| pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : LogicalSet -> DeclPath -> Lookup InclusionSidesIR
inclusionSides s p = lookupMap p (setInclusionSides s)

export
relationsIR : LogicalSet -> List RelationIR
relationsIR = setRelations

||| The derived relations (each with its defining query).
export
derivedRelations : LogicalSet -> List RelationIR
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR -> Bool
    intensional r = case relDefinition r of
      Intensional _ => True
      Extensional _ _ _ => False

export
logicalPrograms : LogicalSet -> List LogicalProgram
logicalPrograms = setPrograms

export
writePrograms : LogicalSet -> List WriteIR
writePrograms s = concatMap w (setPrograms s)
  where
    w : LogicalProgram -> List WriteIR
    w (WriteLogical x) = [x]
    w _ = []

export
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
      nodes = declNodes desc
      order = inclusionOrderOf cs in
  andThen (catalogOf desc) (\cat =>
    andThen (gatherAll (buildRelation cat (tuplesByRelation cs) (computedByRelation cs) (positionsByRelation cs)) (mapVals (catRelations cat))) (\rels =>
      andThen (gatherAll (query cat nodes) (admittedQueries ap)) (\qs =>
        andThen (gatherAll (write cat order nodes) (admittedWrites ap)) (\ws =>
          andThen (gatherAll (\(layer, at, p) => buildPolicy cat layer at p) (policyNodes desc)) (\ps =>
            mapOutcome (MkLogicalSet rels (map ReadLogical qs ++ map WriteLogical ws) ps (principalsOf desc) cb)
              (buildInclusionSides cat (setWiseInclusions cs)))))))
  where
    nodeOf : TotalMap String JsonPath -> String -> JsonPath
    nodeOf nodes k = lookupMapOr [] k nodes
    query : Catalog -> TotalMap String JsonPath -> AdmittedQuery -> Outcome ReadIR
    query cat nodes q = buildQuery cat q.path (nodeOf nodes ("queries/" ++ nameText q.desc.name)) q.desc
    write : Catalog -> InclusionOrder -> TotalMap String JsonPath -> AdmittedWrite -> Outcome WriteIR
    write cat order nodes w = buildWrite cat order w.path (nodeOf nodes ("updatePrograms/" ++ nameText w.desc.name)) w.desc

------------------------------------------------------------------------------------------------------------------------
-- The installation's spelling of catalogue names
------------------------------------------------------------------------------------------------------------------------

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
    isSum : CatTypeEntry -> Bool
    isSum (SumEntry _ _) = True
    isSum _ = False

||| The sum spelling an installation renders with: none, for a catalogue proved free of sum types, or C-DDL's.
public export
data Sums : Catalog -> Type where
  NoSums : (0 free : SumFreeProof c) -> Sums c
  SumsSpelled : SumSpelling -> Sums c

-- An author's name as a UserName (the checker refused every other spelling).
authorName : String -> Outcome UserName
authorName s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => ice (s ++ " is not an author's name the checker admits")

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
    ident : TotalMap String SqlIdent -> String -> SqlIdent
    ident m n = lookupMapOr (missingName n) n m
    table : TotalMap String SqlIdent -> TotalMap String SqlIdent -> QualName -> QualIdent
    table schemas tables (MkQualName (MkSchemaName l) n) = MkQualIdent (ident schemas l) (ident tables n)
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

------------------------------------------------------------------------------------------------------------------------
-- A program's digest
------------------------------------------------------------------------------------------------------------------------

-- Every part of a program's canonical key is a self-delimiting token (its length first) or a fixed tag, so the key
-- is a prefix code: two programs have one key exactly when they are one IR.
tk : String -> String
tk s = show (length s) ++ ":" ++ s

nk : Nat -> String
nk n = show n ++ ";"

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

aggTag : AggFn -> String
aggTag AggCount = "c"
aggTag AggSum = "s"
aggTag AggMean = "m"
aggTag AggMin = "<"
aggTag AggMax = ">"

groupingKey : Grouping ctx fs -> List String
groupingKey GroupNil = ["."]
groupingKey (GroupKey e rest) = "k" :: tk (exprKey e) :: groupingKey rest
groupingKey (GroupAgg fn a rest) = "a" :: aggTag fn :: anyKey a :: groupingKey rest

dirTag : Logical.Rel.Direction -> String
dirTag Asc = "+"
dirTag Desc = "-"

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
pageKey (Paged f) = ["p", tk (pageFormText f)]

assignmentKey : Assignment ctx fs -> List String
assignmentKey AssignNil = ["."]
assignmentKey (AssignFrom e rest) = "f" :: tk (exprKey e) :: assignmentKey rest
assignmentKey (AssignFilled rest) = "d" :: assignmentKey rest
assignmentKey (AssignChecked e rest) = "c" :: tk (exprKey e) :: assignmentKey rest
assignmentKey (AssignKept rest) = "k" :: assignmentKey rest

opKey : Logical.Write.ChangeOp -> String
opKey (InsertOp RefuseConflict) = "i"
opKey (InsertOp FirstWriterWins) = "f"
opKey PutOp = "p"
opKey UpdateOp = "u"
opKey DeleteOp = "d"

changeKey : Change -> List String
changeKey (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey th) :: tk (headingKey ih) :: relKey input
  ++ nk (length gs) :: concatMap (\(MkRowPred c ph b) => tk (headingKey c) :: tk (headingKey ph) :: relKey b) gs
  ++ assignmentKey asg

pathKey : DeclPath -> String
pathKey (MkDeclPath k q) = nk (cast (declKindIndex k)) ++ tk (qualNameKey q)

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

||| A program's digest: the domain-separated SHA-256 of its canonical key. The access proofs and the lowered
||| program are indexed by it (taken after optimization, so it names the IR that runs).
export
programDigest : LogicalProgram -> Digest
programDigest p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey p))
