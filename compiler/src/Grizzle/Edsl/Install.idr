||| The Idris API's installation: a top layer, the layers it reaches through its bases, and the readers it describes
||| (the TypeScript API's exported programs and access), described as one `SemanticDesc` and written as the canonical
||| text `Grizzle.Desc.Encode` writes, the text the TypeScript API writes for the same declarations (desc-of.ts).
|||
||| Each member is placed in the layer listing it (its type says which); each reader in the layer it names; each named
||| type a description reaches in the layer its qualified name states, which must be the lowest layer reaching it (as
||| the TypeScript API places it), or it is refused. Every relation a declaration names must be listed by a layer the
||| declaration's layer reaches. The Idris writer states no spans and no emit map.
module Grizzle.Edsl.Install

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Json
import Grizzle.Encoding.Nfc
import Grizzle.Edsl.Type
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Access

%default total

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
  walkedUser : UserName
  walkedBases : List String
  walkedMembers : List Declared

-- Every layer at or below a layer, each once by name, each after its bases (a layer value cannot name itself through
-- its bases, so the walk ends: it is structural on the layer).
mutual
  walk : List Walked -> AnyLayer -> List Walked
  walk seen (MkAnyLayer (MkLayerDecl sn ln bs ms)) =
    if any (\w => walkedName w == schemaText sn) seen then seen
    else walkBases seen bs ++ [MkWalked (schemaText sn) ln (baseNames bs) ms]

  walkBases : List Walked -> List AnyLayer -> List Walked
  walkBases acc [] = acc
  walkBases acc (b :: bs) = walkBases (walk acc b) bs

  baseNames : List AnyLayer -> List String
  baseNames [] = []
  baseNames (MkAnyLayer (MkLayerDecl sn _ _ _) :: rest) = schemaText sn :: baseNames rest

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

layerPath : SchemaName -> UserName -> DeclPath
layerPath sn n = MkDeclPath DeclSchema (MkQualName sn n)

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
      else refuseAt (declAt d) (UnknownDeclaration DeclRelation (s ++ "." ++ n.userNameText) NoNearest)) (nub (usedRelations (declUses d))))

-- ---------------------------------------------------------------------------------------------------------------
-- Named types, by reach

-- Every type a declaration reaches, through the types that reach others (a type's declaration holds the ones it
-- reaches, so the walk is structural).
reachedTypes : List TypeDecl -> List TypeDecl
reachedTypes [] = []
reachedTypes (t@(MkTypeDecl _ _ _ rs) :: ts) = t :: reachedTypes rs ++ reachedTypes ts

typeKey : TypeDecl -> (Bits8, String, UserName)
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
      tn = (name (typeQual t)).userNameText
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
  let at = layerPath (MkSchemaName (walkedName w)) (walkedUser w)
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
    key : Placed -> (Bits8, UserName)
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
  let self = MkWalked (schemaText (layerSchema top)) (layerName top) (baseNames (layerBases top)) (layerMembers top)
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
        (nameOf (layerPath (layerSchema top) (layerName top)) BearsSchemaLayer (schemaText (layerSchema top)))
        (schemaOf self ns ts) (gatherAll (\w => schemaOf w ns ts) (filter (\w => walkedName w /= walkedName self) ws)))
      -- the walk reaches each layer once, through bases that are layer values (no cycle, none missing), so they stack
      (\layers => case stackLayers layers of
         Right d => Done d
         Left _ => Internal (MkIce InEdsl (Missed (LookupMember MLayer WholeInstallation))))))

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

-- Every text the author wrote into the description is NFC: grizzle refuses a text that is not, never normalizes it.
allNfc : DeclPath -> String -> Outcome String
allNfc at text = case filter (\s => not (isNfc s)) (outsideString (unpack text)) of
  [] => Done text
  (s :: _) => refuseAt at (LiteralNotNfc s)

||| The installation's description as its canonical text (docs/desc.md section 1); a text in it that is not NFC is
||| refused.
export
emitDesc : Installation -> Outcome String
emitDesc i@(MkInstallation top _) = andThen (mapOutcome encodeDesc (describe i)) (allNfc (layerPath (layerSchema top) (layerName top)))
