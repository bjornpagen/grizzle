<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's installation: its layers and their declarations, described as one `SemanticDesc` and written as
||| the canonical text `Grizzle.Desc.Encode` writes, the same text the TypeScript API writes for the same
||| declarations. The Idris writer states no spans (the description is identical without them) and no emit map (an
||| Idris program exports no TypeScript module).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's installation: a top layer, the layers it reaches through its bases, and the readers it describes
||| (the TypeScript API's exported programs and access), described as one `SemanticDesc` and written as the canonical
||| text `Grizzle.Desc.Encode` writes, the text the TypeScript API writes for the same declarations (desc-of.ts).
|||
||| Each member is placed in the layer listing it (its type says which); each reader in the layer it names; each named
||| type a description reaches in the layer its qualified name states, which must be the lowest layer reaching it (as
||| the TypeScript API places it), or it is refused. Every relation a declaration names must be listed by a layer the
||| declaration's layer reaches. The Idris writer states no spans and no emit map.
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
module Grizzle.Edsl.Install

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Encoding.Nfc
import Grizzle.Edsl.Type
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint
import Grizzle.Edsl.Write
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Json
import Grizzle.Encoding.Nfc
import Grizzle.Edsl.Type
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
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
import Grizzle.Edsl.Access

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
    <**> all (loginRoles m) <**> all (endpoints m) <**> Done []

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An installation: its top layer and the readers it describes.
public export
data Installation : Type where
  MkInstallation : Layer sn -> Readers -> Installation

-- ---------------------------------------------------------------------------------------------------------------
-- The layers

||| A layer as the description walks it: its name, its bases' names, its members.
record Walked where
  constructor MkWalked
  walkedName : String
  walkedBases : List String
  walkedMembers : List Declared

-- Every layer at or below a layer, each once by name, each after its bases (a layer value cannot name itself through
-- its bases, so the walk ends: it is structural on the layer).
mutual
  walk : List Walked -> AnyLayer -> List Walked
  walk seen (MkAnyLayer (MkLayerDecl sn bs ms)) =
    if any (\w => walkedName w == schemaText sn) seen then seen
    else walkBases seen bs ++ [MkWalked (schemaText sn) (baseNames bs) ms]

  walkBases : List Walked -> List AnyLayer -> List Walked
  walkBases acc [] = acc
  walkBases acc (b :: bs) = walkBases (walk acc b) bs

  baseNames : List AnyLayer -> List String
  baseNames [] = []
  baseNames (MkAnyLayer (MkLayerDecl sn _ _) :: rest) = schemaText sn :: baseNames rest

-- The names of the layers at or below `n`.
closure : List Walked -> String -> List String
closure ws n = go (length ws) [n] [n]
  where
    basesOf : String -> List String
    basesOf x = concatMap walkedBases (filter (\w => walkedName w == x) ws)
    go : Nat -> List String -> List String -> List String
    go Z seen _ = seen
    go (S k) seen [] = seen
    go (S k) seen frontier =
      let next = filter (\b => not (elem b seen)) (nub (concatMap basesOf frontier)) in
      go k (seen ++ next) next

layerPath : String -> DeclPath
layerPath n = MkDeclPath DeclSchema (MkQualName (MkSchemaName n) n)

-- ---------------------------------------------------------------------------------------------------------------
-- Placing

||| A declaration in the layer it is placed in.
record Placed where
  constructor MkPlaced
  placedLayer : String
  placedDecl : Declared

declLayer : Declared -> String
declLayer d = case schema (declName (declAt d)) of MkSchemaName s => s

-- Each reader in the layer it names, which must be one of the installation's.
placeReader : List Walked -> Declared -> Outcome Placed
placeReader ws d =
  let l = declLayer d in
  if any (\w => walkedName w == l) ws then Done (MkPlaced l d)
  else refuseAt (declAt d) (UnknownDeclaration DeclSchema l NoNearest)

-- Every relation a declaration names is listed by a layer its own reaches.
relationsReached : List Walked -> List QualName -> Placed -> Outcome ()
relationsReached ws listed (MkPlaced l d) =
  let reach = closure ws l in
  mapOutcome (const ()) (gatherAll (\q => case q of
    MkQualName (MkSchemaName s) n =>
      if elem s reach && any (\x => x == q) listed then Done ()
      else refuseAt (declAt d) (UnknownDeclaration DeclRelation (s ++ "." ++ n) NoNearest)) (nub (usedRelations (declUses d))))

-- ---------------------------------------------------------------------------------------------------------------
-- Named types, by reach

-- Every type a declaration reaches, through the types that reach others (a type's declaration holds the ones it
-- reaches, so the walk is structural).
reachedTypes : List TypeDecl -> List TypeDecl
reachedTypes [] = []
reachedTypes (t@(MkTypeDecl _ _ _ rs) :: ts) = t :: reachedTypes rs ++ reachedTypes ts

typeKey : TypeDecl -> (Bits8, String, String)
typeKey t = case typeQual t of MkQualName (MkSchemaName s) n => (declKindIndex (typeKind t), s, n)

-- Each type reached, with the layers reaching it.
typeReach : List Placed -> List (TypeDecl, List String)
typeReach placed = foldl add [] (concatMap (\(MkPlaced l d) => map (\t => (t, l)) (reached d)) placed)
  where
    reached : Declared -> List TypeDecl
    reached d = reachedTypes (usedTypes (declUses d))
    add : List (TypeDecl, List String) -> (TypeDecl, String) -> List (TypeDecl, List String)
    add [] (t, l) = [(t, [l])]
    add ((u, ls) :: rest) (t, l) =
      if typeKey u == typeKey t then (u, if elem l ls then ls else ls ++ [l]) :: rest else (u, ls) :: add rest (t, l)

-- A type's description node, as a one-layer schema's canonical text: what two declarations of one name compare.
typeText : TypeNode -> String
typeText node =
  let n = MkName "t" Refl
      s = MkSchema n noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] in
  printJson (schemaJson (withNode node s))
  where
    withNode : TypeNode -> SchemaDesc -> SchemaDesc
    withNode (NodeRefinement r) s = { refinements := [r] } s
    withNode (NodeEnumeration e) s = { enumerations := [e] } s
    withNode (NodeSum x) s = { sums := [x] } s

typePath : TypeDecl -> DeclPath
typePath t = MkDeclPath (typeKind t) (typeQual t)

-- Two reached declarations of one kind, layer and name describe one type, or are refused.
sameTypes : List TypeDecl -> Outcome ()
sameTypes ts = mapOutcome (const ()) (gatherAll check (pairs ts))
  where
    pairs : List TypeDecl -> List (TypeDecl, TypeDecl)
    pairs [] = []
    pairs (t :: rest) = map (\u => (t, u)) (filter (\u => typeKey u == typeKey t) rest) ++ pairs rest
    check : (TypeDecl, TypeDecl) -> Outcome ()
    check (t, u) = andThen (both (typeNode t) (typeNode u)) (\(a, b) =>
      if typeText a == typeText b then Done ()
      else refuseAt (typePath u) (DeclaredTwice (typeKind u) (typeQual u) (schema (typeQual t))))

-- The lowest of the layers reaching a type, the one every other reaches; it must be the layer the type states.
placeType : List Walked -> (TypeDecl, List String) -> Outcome (String, TypeNode)
placeType ws (t, ls) =
  let stated = case schema (typeQual t) of MkSchemaName s => s
      tn = name (typeQual t)
      lowest = filter (\l => all (\m => elem l (closure ws m)) ls) ls in
  case lowest of
    [l] => if l == stated then mapOutcome (\node => (l, node)) (typeNode t)
           else refuseAt (typePath t) (UnknownDeclaration (typeKind t) (stated ++ "." ++ tn) (NearestName (l ++ "." ++ tn)))
    _ => refuseAt (typePath t) (UnknownDeclaration (typeKind t) (stated ++ "." ++ tn) NoNearest)

-- ---------------------------------------------------------------------------------------------------------------
-- The description

record Members where
  constructor MkMembers
  refinements : List RefinementDesc
  enumerations : List EnumerationDesc
  sums : List SumTypeDesc
  relations : List RelationDesc
  constraints : List ConstraintDesc
  lockGroups : List LockGroupDesc
  functions : List FnDesc
  claims : List ClaimsDesc
  policies : List PolicyDesc
  queries : List QueryDesc
  updatePrograms : List UpdateProgramDesc
  principals : List PrincipalDesc
  loginRoles : List LoginRoleDesc
  psqlLogins : List PsqlLoginDesc
  endpoints : List EndpointDesc
  watches : List WatchDesc

noMembers : Members
noMembers = MkMembers [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []

addNode : DeclNode -> Members -> Members
addNode (NodeRelation x) m = { relations $= (++ [x]) } m
addNode (NodeConstraint x) m = { constraints $= (++ [x]) } m
addNode (NodeLockGroup x) m = { lockGroups $= (++ [x]) } m
addNode (NodeFunction x) m = { functions $= (++ [x]) } m
addNode (NodeClaims x) m = { claims $= (++ [x]) } m
addNode (NodeQuery x) m = { queries $= (++ [x]) } m
addNode (NodeUpdateProgram x) m = { updatePrograms $= (++ [x]) } m
addNode (NodePrincipal x) m = { principals $= (++ [x]) } m
addNode (NodePolicy x) m = { policies $= (++ [x]) } m
addNode (NodeLoginRole x) m = { loginRoles $= (++ [x]) } m
addNode (NodePsqlLogin x) m = { psqlLogins $= (++ [x]) } m
addNode (NodeWatch x) m = { watches $= (++ [x]) } m
addNode (NodeEndpoint x) m = { endpoints $= (++ [x]) } m

addType : TypeNode -> Members -> Members
addType (NodeRefinement x) m = { refinements $= (++ [x]) } m
addType (NodeEnumeration x) m = { enumerations $= (++ [x]) } m
addType (NodeSum x) m = { sums $= (++ [x]) } m

schemaOf : Walked -> List (String, DeclNode) -> List (String, TypeNode) -> Outcome SchemaDesc
schemaOf w nodes types =
  let at = layerPath (walkedName w)
      m = foldl (\acc, (_, t) => addType t acc) (foldl (\acc, (_, d) => addNode d acc) noMembers
            (filter (\(l, _) => l == walkedName w) nodes)) (filter (\(l, _) => l == walkedName w) types) in
  lift2 (\n, bs => MkSchema n (nameSet bs) (refinements m) (enumerations m) (sums m) (relations m) (constraints m) (lockGroups m)
           (functions m) (claims m) (policies m) (queries m) [] (updatePrograms m) (principals m) (loginRoles m)
           (psqlLogins m) [] (endpoints m) [] (watches m))
    (nameOf at BearsSchemaLayer (walkedName w)) (gatherAll (nameOf at BearsBaseLayer) (walkedBases w))

-- Two declarations of one kind and name are refused, naming the first's layer (constraints and policies aside: the
-- TypeScript API names a policy by nothing, and a constraint by its relation's scope).
declaredOnce : List Placed -> Outcome ()
declaredOnce ps = mapOutcome (const ()) (gatherAll id (repeats [] (filter named ps)))
  where
    named : Placed -> Bool
    named (MkPlaced _ d) = case declKind (declAt d) of
      DeclConstraint => False
      DeclPolicy => False
      DeclWatch => False
      DeclPsqlLogin => False
      _ => True
    key : Placed -> (Bits8, String)
    key (MkPlaced _ d) = (declKindIndex (declKind (declAt d)), name (declName (declAt d)))
    firstOf : Placed -> List Placed -> Lookup String
    firstOf _ [] = Missing
    firstOf p (q :: qs) = if key q == key p then Found (placedLayer q) else firstOf p qs
    repeats : List Placed -> List Placed -> List (Outcome ())
    repeats _ [] = []
    repeats seen (p :: rest) = case firstOf p (reverse seen) of
      Missing => repeats (p :: seen) rest
      Found first =>
        refuseAt (declAt (placedDecl p)) (DeclaredTwice (declKind (declAt (placedDecl p))) (declName (declAt (placedDecl p))) (MkSchemaName first))
          :: repeats seen rest

||| The installation's description, every refusal of every declaration, placement and reach gathered.
export
describe : Installation -> Outcome SemanticDesc
describe (MkInstallation top readers) =
  let self = MkWalked (schemaText (layerSchema top)) (baseNames (layerBases top)) (layerMembers top)
      below = walkBases [self] (layerBases top)
      ws = below
      members = concatMap (\w => map (MkPlaced (walkedName w)) (walkedMembers w)) ws
      readersPlaced = gatherAll (placeReader ws) (readerDecls readers) in
  andThen readersPlaced (\rs =>
    let placed = members ++ rs
        listed = map (\(MkPlaced _ d) => declName (declAt d)) (filter (\(MkPlaced _ d) => declKind (declAt d) == DeclRelation) members)
        reachedTs = typeReach placed
        nodes = gatherAll (\(MkPlaced l d) => mapOutcome (\n => (l, n)) (declNode d)) placed
        types = gatherAll (placeType ws) reachedTs
        checks = Done (\_, _, _ => ())
                   <**> declaredOnce placed
                   <**> mapOutcome (const ()) (gatherAll (relationsReached ws listed) placed)
                   <**> sameTypes (concatMap (\(MkPlaced _ d) => reachedTypes (usedTypes (declUses d))) placed) in
    andThen (lift3 (\ns, ts, _ => (ns, ts)) nodes types checks) (\(ns, ts) =>
      andThen (lift3 (\_, s, more => MkNonEmpty s more)
        (nameOf (layerPath (schemaText (layerSchema top))) BearsSchemaLayer (schemaText (layerSchema top)))
        (schemaOf self ns ts) (gatherAll (\w => schemaOf w ns ts) (filter (\w => walkedName w /= walkedName self) ws)))
      -- the walk reaches each layer once, through bases that are layer values (no cycle, none missing), so they stack
      (\layers => case stackLayers layers of
         Right d => Done d
         Left _ => Internal (MkIce InEdsl (Missed (LookupMember MLayer WholeInstallation))))))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Every text the author wrote into the description (names, literals, descriptions, bodies, paths) is NFC: grizzle
-- refuses a text that is not, never normalizes it.
=======
-- Every text the author wrote into the description is NFC: grizzle refuses a text that is not, never normalizes it.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- Every text the author wrote into the description is NFC: grizzle refuses a text that is not, never normalizes it.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- Every text the author wrote into the description is NFC: grizzle refuses a text that is not, never normalizes it.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- Every text the author wrote into the description is NFC: grizzle refuses a text that is not, never normalizes it.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
allNfc : DeclPath -> String -> Outcome String
allNfc at text = case filter (\s => not (isNfc s)) (outsideString (unpack text)) of
  [] => Done text
  (s :: _) => refuseAt at (LiteralNotNfc s)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The installation's description as its canonical text (docs/desc.md section 1), the text whose digest is the
||| installation's identity; a text in it that is not NFC is refused.
export
emitDesc : Installation -> Outcome String
emitDesc i@(MkInstallation r _) =
  andThen (mapOutcome encodeDesc (describe i)) (allNfc (layerAt (fst (nameAndBases r))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The installation's description as its canonical text (docs/desc.md section 1); a text in it that is not NFC is
||| refused.
export
emitDesc : Installation -> Outcome String
emitDesc i@(MkInstallation top _) = andThen (mapOutcome encodeDesc (describe i)) (allNfc (layerPath (schemaText (layerSchema top))))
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
