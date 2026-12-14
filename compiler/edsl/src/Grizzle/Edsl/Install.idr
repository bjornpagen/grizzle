||| The Idris API's installation: its layers and their declarations, described as one `SemanticDesc` and written as
||| the canonical text `Grizzle.Desc.Encode` writes, the same text the TypeScript API writes for the same
||| declarations. The Idris writer states no spans (the description is identical without them) and no emit map (an
||| Idris program exports no TypeScript module).
module Grizzle.Edsl.Install

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Encoding.Nfc
import Grizzle.Edsl.Type
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint
import Grizzle.Edsl.Write
import Grizzle.Edsl.Access

%default total

||| A declaration of layer `sn`.
public export
data Declaration : (0 sn : SchemaName) -> Type where
  DeclaresRefinement : Refinement sn q -> Declaration sn
  DeclaresEnumeration : Enumeration sn q st -> Declaration sn
  DeclaresSum : SumType sn q -> Declaration sn
  DeclaresRelation : Relation sn wm su h -> Declaration sn
  DeclaresConstraint : Constraint sn -> Declaration sn
  DeclaresLockGroup : LockGroup sn -> Declaration sn
  DeclaresFunction : {0 ah : Heading} -> {0 r : FnShape} -> Fn sn ah r -> Declaration sn
  DeclaresClaims : Claims sn ch -> Declaration sn
  DeclaresPolicy : Policy sn -> Declaration sn
  DeclaresQuery : Query sn p h c -> Declaration sn
  DeclaresUpdateProgram : UpdateProgram sn p -> Declaration sn
  DeclaresPrincipal : Principal sn -> Declaration sn
  DeclaresLoginRole : LoginRole sn -> Declaration sn
  DeclaresEndpoint : Endpoint sn -> Declaration sn

||| A layer and every declaration made on it.
public export
data LayerOf : Type where
  MkLayerOf : {0 sn : SchemaName} -> Layer sn -> List (Declaration sn) -> LayerOf

||| An installation: its root layer, and every other layer the root reaches through bases.
public export
record Installation where
  constructor MkInstallation
  root : LayerOf
  below : List LayerOf

-- One layer's declarations, sorted into the description's members (each a set: Desc.Encode orders them).
record Members where
  constructor MkMembers
  refinements : List (Outcome RefinementDesc)
  enumerations : List (Outcome EnumerationDesc)
  sums : List (Outcome SumTypeDesc)
  relations : List (Outcome RelationDesc)
  constraints : List (Outcome ConstraintDesc)
  lockGroups : List (Outcome LockGroupDesc)
  functions : List (Outcome FnDesc)
  claims : List (Outcome ClaimsDesc)
  policies : List (Outcome PolicyDesc)
  queries : List (Outcome QueryDesc)
  updatePrograms : List (Outcome UpdateProgramDesc)
  principals : List (Outcome PrincipalDesc)
  loginRoles : List (Outcome LoginRoleDesc)
  endpoints : List (Outcome EndpointDesc)

noMembers : Members
noMembers = MkMembers [] [] [] [] [] [] [] [] [] [] [] [] [] []

addDeclaration : Declaration sn -> Members -> Members
addDeclaration (DeclaresRefinement r) m = { refinements $= (refinementDesc r ::) } m
addDeclaration (DeclaresEnumeration e) m = { enumerations $= (enumerationDesc e ::) } m
addDeclaration (DeclaresSum s) m = { sums $= (sumTypeDesc s ::) } m
addDeclaration (DeclaresRelation r) m = { relations $= (relationDesc r ::) } m
addDeclaration (DeclaresConstraint c) m = { constraints $= (constraintDesc c ::) } m
addDeclaration (DeclaresLockGroup g) m = { lockGroups $= (lockGroupDesc g ::) } m
addDeclaration (DeclaresFunction f) m = { functions $= (fnDesc f ::) } m
addDeclaration (DeclaresClaims c) m = { claims $= (claimsDesc c ::) } m
addDeclaration (DeclaresPolicy p) m = { policies $= (policyDesc p ::) } m
addDeclaration (DeclaresQuery q) m = { queries $= (queryDesc q ::) } m
addDeclaration (DeclaresUpdateProgram u) m = { updatePrograms $= (updateProgramDesc u ::) } m
addDeclaration (DeclaresPrincipal p) m = { principals $= (principalDesc p ::) } m
addDeclaration (DeclaresLoginRole l) m = { loginRoles $= (loginRoleDesc l ::) } m
addDeclaration (DeclaresEndpoint e) m = { endpoints $= (endpointDesc e ::) } m

all : List (Outcome a) -> Outcome (List a)
all = gatherAll id

layerAt : String -> DeclPath
layerAt n = MkDeclPath DeclSchema (MkQualName (MkSchemaName n) n)

schemaDesc : LayerOf -> Outcome SchemaDesc
schemaDesc (MkLayerOf l decls) =
  let at = layerAt (layerName l)
      m = foldr addDeclaration noMembers decls in
  Done MkSchema
    <**> nameOf at "a schema layer" (layerName l)
    <**> gatherAll (nameOf at "a base layer") (bases l)
    <**> all (refinements m) <**> all (enumerations m) <**> all (sums m) <**> all (relations m)
    <**> all (constraints m) <**> all (lockGroups m) <**> all (functions m) <**> all (claims m)
    <**> all (policies m) <**> all (queries m) <**> all (updatePrograms m) <**> all (principals m)
    <**> all (loginRoles m) <**> Done [] <**> Done [] <**> all (endpoints m) <**> Done [] <**> Done []

-- ---------------------------------------------------------------------------------------------------------------
-- The layer graph: every layer once, every base present, no cycle, every layer reached from the root.

nameAndBases : LayerOf -> (String, List String)
nameAndBases (MkLayerOf l _) = (layerName l, bases l)

-- The first name a list holds twice.
twice : List String -> Lookup String
twice [] = Missing
twice (n :: ns) = if elem n ns then Found n else twice ns

-- Kahn's order over at most `fuel` rounds, each ordering every layer whose bases are ordered; what is left is a cycle.
unordered : (fuel : Nat) -> List String -> List (String, List String) -> List String
unordered Z _ left = map fst left
unordered (S k) done left =
  case partition (\(_, bs) => all (\b => elem b done) bs) left of
    ([], rest) => map fst rest
    (ready, rest) => unordered k (map fst ready ++ done) rest

-- The layers reached from the root through bases, within `fuel` rounds.
reached : (fuel : Nat) -> List (String, List String) -> List String -> List String
reached Z _ seen = seen
reached (S k) graph seen =
  let next = nub (seen ++ concatMap (\(n, bs) => if elem n seen then bs else []) graph) in
  if length next == length seen then seen else reached k graph next

present : List String -> DeclPath -> String -> Outcome ()
present names at b = if elem b names then Done () else refuseAt at (UnknownBaseLayer b)

reachedFromRoot : List String -> String -> Outcome ()
reachedFromRoot seen n = if elem n seen then Done () else refuseAt (layerAt n) (UnreachableLayer n)

layerGraph : String -> List (String, List String) -> Outcome ()
layerGraph root graph =
  let names = map fst graph
      at = layerAt root
      dup = case twice names of
              Missing => Done ()
              Found n => refuseAt (layerAt n) (DeclaredTwice DeclSchema (MkQualName (MkSchemaName n) n) (MkSchemaName n))
      missing = gatherAll (present names at) (concatMap snd graph)
      cycle = case unordered (length graph) [] graph of
                [] => Done ()
                (c :: cs) => refuseAt at (LayerCycle (MkNonEmpty (MkSchemaName c) (map MkSchemaName cs)))
      seen = reached (length graph) graph [root]
      orphans = gatherAll (reachedFromRoot seen) names in
  Done (\_, _, _, _ => ()) <**> dup <**> mapOutcome (const ()) missing <**> cycle <**> mapOutcome (const ()) orphans

-- ---------------------------------------------------------------------------------------------------------------
-- Declarations named once per kind across the description (relations, queries and update programs share one)

declaredOnce : List SchemaDesc -> Outcome ()
declaredOnce schemas = mapOutcome (const ()) (gatherAll id (repeats [] (concatMap namesOf schemas)))
  where
    namesOf : SchemaDesc -> List (DeclKind, String, String)
    namesOf sd =
      let layerN = text (name sd) in
      map (\r => (DeclRefinement, text (name r), layerN)) (refinements sd)
      ++ map (\e => (DeclEnumeration, text (name e), layerN)) (enumerations sd)
      ++ map (\x => (DeclSum, text (name x), layerN)) (sums sd)
      ++ map (\r => (DeclRelation, text (name r), layerN)) (relations sd)
      ++ map (\q => (DeclRelation, text (name q), layerN)) (queries sd)
      ++ map (\u => (DeclRelation, text (name u), layerN)) (updatePrograms sd)
      ++ map (\g => (DeclLockGroup, text (name g), layerN)) (lockGroups sd)
      ++ map (\f => (DeclFunction, text (name f), layerN)) (functions sd)
      ++ map (\c => (DeclClaims, text (name c), layerN)) (claims sd)
      ++ map (\p => (DeclPrincipal, text (name p), layerN)) (principals sd)
      ++ map (\l => (DeclLoginRole, text (name l), layerN)) (loginRoles sd)
    sameKind : (DeclKind, String, String) -> (DeclKind, String, String) -> Bool
    sameKind (k1, n1, _) (k2, n2, _) = declKindIndex k1 == declKindIndex k2 && n1 == n2
    -- The layer of the first declaration of `d`'s kind and name among `seen`.
    firstLayer : (DeclKind, String, String) -> List (DeclKind, String, String) -> Lookup String
    firstLayer _ [] = Missing
    firstLayer d (e@(_, _, l) :: es) = if sameKind d e then Found l else firstLayer d es
    -- Each declaration after the first of its kind and name, refused naming the first's layer.
    repeats : List (DeclKind, String, String) -> List (DeclKind, String, String) -> List (Outcome ())
    repeats _ [] = []
    repeats seen (d@(k, n, l) :: rest) =
      case firstLayer d (reverse seen) of
        Missing => repeats (d :: seen) rest
        Found first =>
          refuseAt (MkDeclPath k (MkQualName (MkSchemaName l) n))
            (DeclaredTwice k (MkQualName (MkSchemaName l) n) (MkSchemaName first))
          :: repeats seen rest

||| The installation's description, every refusal of every declaration and of the layer graph gathered.
export
describe : Installation -> Outcome SemanticDesc
describe (MkInstallation r below) =
  let rootName = fst (nameAndBases r)
      graph = map nameAndBases (r :: below)
      described = gatherNE schemaDesc (MkNonEmpty r below) in
  Done (\_, sds, _ => MkSemanticDesc (name (neHead sds)) sds)
    <**> layerGraph rootName graph
    <**> described
    <**> andThen described (declaredOnce . neToList)

-- The JSON strings of a canonical text, as written: escapes are ASCII, so a string is NFC exactly when its written
-- form is.
mutual
  outsideString : List Char -> List String
  outsideString [] = []
  outsideString ('"' :: cs) = insideString [] cs
  outsideString (_ :: cs) = outsideString cs

  insideString : List Char -> List Char -> List String
  insideString acc [] = [pack (reverse acc)]
  insideString acc ('\\' :: c :: cs) = insideString (c :: '\\' :: acc) cs
  insideString acc ('"' :: cs) = pack (reverse acc) :: outsideString cs
  insideString acc (c :: cs) = insideString (c :: acc) cs

-- Every text the author wrote into the description (names, literals, descriptions, bodies, paths) is NFC: grizzle
-- refuses a text that is not, never normalizes it.
allNfc : DeclPath -> String -> Outcome String
allNfc at text = case filter (\s => not (isNfc s)) (outsideString (unpack text)) of
  [] => Done text
  (s :: _) => refuseAt at (LiteralNotNfc s)

||| The installation's description as its canonical text (docs/desc.md section 1), the text whose digest is the
||| installation's identity; a text in it that is not NFC is refused.
export
emitDesc : Installation -> Outcome String
emitDesc i@(MkInstallation r _) =
  andThen (mapOutcome encodeDesc (describe i)) (allNfc (layerAt (fst (nameAndBases r))))
