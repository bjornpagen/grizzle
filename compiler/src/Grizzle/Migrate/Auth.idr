||| A migration's authorization, as `grizzle migrate new` and `grizzle plan` pass it (docs/engine.md v1,
||| `authorization`): the renames, drops and fills the author states, each with its JSON path in the request, so a
||| refusal of it is located at the argument it came from. Plain data, decoded by Compile.Cli and read by
||| Migrate.Print's `authorize`.
|||
||| The shapes make the contract's forbidden states unrepresentable: a rename is of a relation or of a column within
||| one relation (`RenameTarget`), never across classes or tables; a fill names a column and holds one scalar
||| (`FillValue`). Names are the schema's own unquoted identifiers, which hold no '.', so "<schema>.<table>" and
||| "<schema>.<table>.<column>" parse unambiguously. Compile.Cli refuses at decode what the types still admit: a
||| rename whose two sides are equal, a name given twice in one member, a rename and a drop or fill of one name.
module Grizzle.Migrate.Auth

import Decidable.Equality
import Data.String
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Base.Collections
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.UserName
import Grizzle.Desc.Ast

%default total

||| A relation's names' text, "<schema>.<table>".
export
relationText : QualName -> String
relationText r = r.schema.schemaText ++ "." ++ r.name.userNameText

||| A target's names' text, "<schema>.<table>[.<column>]", as the author wrote it: the key the authorization's
||| checks compare names by.
export
targetText : AnyTarget -> String
targetText (MkTarget (RelTarget r)) = relationText r
targetText (MkTarget (AttrTarget r a)) = relationText r ++ "." ++ a

||| Parse "<schema>.<table>" or "<schema>.<table>.<column>"; any other count of parts, or an empty part, is not a
||| name.
export
parseTarget : String -> Lookup AnyTarget
parseTarget s =
  case forget (split (== '.') s) of
    [sc, t]    => if sc /= ""
                     then mapLookup (\u => MkTarget (RelTarget (MkQualName (MkSchemaName sc) u))) (textUserName t) else Missing
    [sc, t, c] => if sc /= "" && c /= ""
                     then mapLookup (\u => MkTarget (AttrTarget (MkQualName (MkSchemaName sc) u) c)) (textUserName t) else Missing
    _          => Missing

||| What a rename binds: a relation to its new name (another schema allowed), or a column of one relation to its new
||| name within that relation.
public export
data RenameTarget : Type where
  RenameRelationTo : (from : QualName) -> (to : QualName) -> RenameTarget
  RenameColumnTo   : (relation : QualName) -> (from : String) -> (to : String) -> RenameTarget

||| The binding's two names.
export
renameTargets : RenameTarget -> (AnyTarget, AnyTarget)
renameTargets (RenameRelationTo f t) = (MkTarget (RelTarget f), MkTarget (RelTarget t))
renameTargets (RenameColumnTo r f t) = (MkTarget (AttrTarget r f), MkTarget (AttrTarget r t))


public export
record RenameEntry where
  constructor MkRenameEntry
  renameAt : JsonPath
  target   : RenameTarget

||| A drop: a relation or a column the next snapshot loses, data and all.
public export
record DropEntry where
  constructor MkDropEntry
  dropAt : JsonPath
  name   : AnyTarget

||| The value an added NOT NULL column takes in the rows a table already holds, in the column type's input form.
public export
data FillValue : Type where
  FillText    : String -> FillValue
  FillInteger : Integer -> FillValue
  FillBoolean : Bool -> FillValue

public export
record FillEntry where
  constructor MkFillEntry
  fillAt   : JsonPath
  relation : QualName
  column   : String
  value    : FillValue

||| The fill's column.
export
fillTarget : FillEntry -> MigrationTarget ClassAttribute
fillTarget f = AttrTarget f.relation f.column

||| A guarded empty-table reshape: a relation whose columns, types, generated expressions or primary key change in
||| place under an atomic runtime empty-table guard (`LOCK TABLE ... ACCESS EXCLUSIVE` + `IF EXISTS ... RAISE GZ010`).
public export
record ReshapeEntry where
  constructor MkReshapeEntry
  reshapeAt : JsonPath
  relation  : QualName

||| The reshape's relation.
export
reshapeTarget : ReshapeEntry -> MigrationTarget ClassRelation
reshapeTarget r = RelTarget r.relation

||| An installation's declared retirement of its committed generation (its request entry's `retirePredecessor`): none,
||| or the committed generation it retires by ordinal, so an advance whose write functions cannot serve beside the
||| committed ones accepts its own contract alone (the snapshot's window `alone`, why `breaking`).
public export
data RetireDeclaration = NoRetirement | RetiresPredecessor Nat

||| One installation's verdict, as `grizzle plan` answers it (the protocol's Verdict; Migrate.Draft's Admitted, its
||| proofs forgotten): the generation its draft advances to is its first; or its write functions serve beside the
||| committed generation's (its ordinal), so bindings of both may run together; or they cannot (each conflict) and the
||| committed generation retires with the folder, as the installation declared, so its bindings drain before the folder
||| serves.
public export
data GenerationVerdict : Type where
  VerdictFirst : GenerationVerdict
  VerdictBeside : (committed : Nat) -> GenerationVerdict
  VerdictRetiring : (committed : Nat) -> (conflicts : NonEmpty BesideConflict) -> GenerationVerdict

||| One data step of a migration, as its installation's request entry states it (`grizzle migrate new --step`, its
||| input encoded by the program's own codec, so a malformed row is refused before the engine is asked): a call of the
||| write function of the program named `program` that `principal` calls, under the principal's claims (their canonical
||| JSON, as the role's writer prints them), on `args`, each parameter in its type's text input form, in the function's
||| parameter order. A step is a call of a declared program, so it states no SQL and checks no relation whole: it takes
||| the program's own keyed locks and runs its own checks, as a served call does.
public export
record DataStep where
  constructor MkDataStep
  program   : Name
  principal : IdentName
  claims    : PgText
  args      : List PgText

||| A migration's authorization. Every member present (empty when the author states none); `retires` and `steps` are the
||| drafted installation's own declaration and data steps (Compile.Cli reads them from that installation's entry);
||| `contract` is whether the caller explicitly requested contracting an open compatibility window (`--contract`).
public export
record MigrationAuth where
  constructor MkMigrationAuth
  renames  : List RenameEntry
  drops    : List DropEntry
  fills    : List FillEntry
  reshapes : List ReshapeEntry
  retires  : RetireDeclaration
  steps    : List DataStep
  contract : Bool

||| An authorization stating nothing (every member empty, no retirement, no step, expand-only).
public export
noAuthorization : MigrationAuth
noAuthorization = MkMigrationAuth [] [] [] [] NoRetirement [] False

-- Decoding the request's member

refuse : JsonPath -> RefusalKind -> Outcome a
refuse p k = Refused (MkNonEmpty (MkRefusal (InAuthorization p) k) [])

malformed : JsonPath -> AuthMalformed -> Outcome a
malformed p m = refuse p (AuthorizationMalformed m)

lookupMember : String -> List (String, Json) -> Lookup Json
lookupMember _ [] = Missing
lookupMember k ((n, v) :: ms) = if n == k then Found v else lookupMember k ms

||| Each key's value among the members, in the keys' order.
valuesOf : List (String, Json) -> Vect n AuthKey -> Lookup (Vect n Json)
valuesOf _ [] = Found []
valuesOf ms (k :: ks) = case lookupMember (authKey k) ms of
  Found v => case valuesOf ms ks of
    Found vs => Found (v :: vs)
    Missing => Missing
  Missing => Missing

||| An object holding exactly its shape's members, in any order: their values, in the shape's order.
exactly : JsonPath -> (s : AuthShape) -> Json -> Outcome (Vect (length (shapeKeys s)) Json)
exactly p s (JObject ms) =
  if length ms == length (shapeKeys s)
     then case valuesOf ms (fromList (shapeKeys s)) of
            Found vs => Done vs
            Missing => malformed p (NotShape s)
     else malformed p (NotShape s)
exactly p s _ = malformed p (NotShape s)

stringAt : JsonPath -> AuthField -> Json -> Outcome String
stringAt _ _ (JString s) = Done s
stringAt p f _ = malformed (p ++ [AtKey (authKey (fieldKey f))]) (FieldNotString f)

||| Whether a name part is an author's name as Name spells one (letters, digits and '_', within PostgreSQL's
||| identifier length, no reserved prefix).
identifierLike : String -> Bool
identifierLike s = case identName s of
  IsIdentName _    => True
  NotIdentName _ => False

relationLike : QualName -> Bool
relationLike r = identifierLike r.schema.schemaText && identifierLike r.name.userNameText

partsLike : AnyTarget -> Bool
partsLike (MkTarget (RelTarget r)) = relationLike r
partsLike (MkTarget (AttrTarget r c)) = relationLike r && identifierLike c

nameAt : JsonPath -> String -> Outcome AnyTarget
nameAt p s =
  case parseTarget s of
    Found q => if partsLike q then Done q else malformed p (NotIdentifiers s)
    Missing => malformed p (NotQualified s)

arrayAt : JsonPath -> AuthMember -> Json -> Outcome (List (JsonPath, Json))
arrayAt p _ (JArray xs) = Done (indexed 0 xs)
  where
    indexed : Nat -> List Json -> List (JsonPath, Json)
    indexed _ [] = []
    indexed i (x :: rest) = (p ++ [AtIndex i], x) :: indexed (S i) rest
arrayAt p m _ = malformed p (MemberNotArray m)

relationIsNotAttribute : Not (ClassRelation = ClassAttribute)
relationIsNotAttribute Refl impossible

attributeIsNotRelation : Not (ClassAttribute = ClassRelation)
attributeIsNotRelation Refl impossible

||| A rename's two names bound, or refused: to itself, across classes, or an attribute into another relation.
renameOf : JsonPath -> AnyTarget -> AnyTarget -> Outcome RenameEntry
renameOf p f@(MkTarget (RelTarget a)) (MkTarget (RelTarget b)) =
  if a == b then refuse p (RenameToItself f) else Done (MkRenameEntry p (RenameRelationTo a b))
renameOf p f@(MkTarget (AttrTarget r a)) (MkTarget (AttrTarget s b)) = case decEq r s of
  Yes Refl => if a == b then refuse p (RenameToItself f) else Done (MkRenameEntry p (RenameColumnTo r a b))
  No differ => refuse p (RenameAcrossRelations r a s b differ)
renameOf p (MkTarget f@(RelTarget _)) (MkTarget t@(AttrTarget _ _)) = refuse p (RenameAcrossClasses f t relationIsNotAttribute)
renameOf p (MkTarget f@(AttrTarget _ _)) (MkTarget t@(RelTarget _)) = refuse p (RenameAcrossClasses f t attributeIsNotRelation)

renameEntry : (JsonPath, Json) -> Outcome RenameEntry
renameEntry (p, j) =
  exactly p ShapeRename j `andThen` \vs => case vs of
    [from, to] =>
      both (stringAt p FieldFrom from `andThen` nameAt (p ++ [AtKey (authKey KeyFrom)]))
           (stringAt p FieldTo to `andThen` nameAt (p ++ [AtKey (authKey KeyTo)])) `andThen` \(f, t) =>
      renameOf p f t

dropEntry : (JsonPath, Json) -> Outcome DropEntry
dropEntry (p, JString s) = mapOutcome (MkDropEntry p) (nameAt p s)
dropEntry (p, _) = malformed p DropNotString

fillValue : JsonPath -> MigrationTarget ClassAttribute -> Json -> Outcome FillValue
fillValue p c (JString s) =
  if any (== '\0') (unpack s) then malformed p (FillHoldsNul c)
  else Done (FillText s)
fillValue _ _ (JInt i)    = Done (FillInteger i)
fillValue _ _ (JBool b)   = Done (FillBoolean b)
fillValue p c _           = refuse p (FillNotScalar c)

fillEntry : (JsonPath, Json) -> Outcome FillEntry
fillEntry (p, j) =
  exactly p ShapeFill j `andThen` \vs => case vs of
    [column, v] =>
      let at = p ++ [AtKey (authKey KeyColumn)] in
      (stringAt p FieldColumn column `andThen` nameAt at) `andThen` \q => case q of
        MkTarget (AttrTarget r c) => mapOutcome (MkFillEntry p r c) (fillValue (p ++ [AtKey "value"]) (AttrTarget r c) v)
        MkTarget (RelTarget r) => malformed at (FillOfRelation (RelTarget r))

reshapeEntry : (JsonPath, Json) -> Outcome ReshapeEntry
reshapeEntry (p, JString s) =
  nameAt p s `andThen` \q => case q of
    MkTarget (RelTarget r) => Done (MkReshapeEntry p r)
    MkTarget (AttrTarget r c) => malformed p (ReshapeOfAttribute (AttrTarget r c))
reshapeEntry (p, _) = malformed p ReshapeNotString

||| The text a member's target is compared by.
memberKey : (m : AuthMember) -> AuthMemberTarget m -> String
memberKey AuthRenames t = targetText t
memberKey AuthDrops t = targetText t
memberKey AuthFills t = targetText (MkTarget t)
memberKey AuthReshapes t = targetText (MkTarget t)

||| A name given twice within one member's `names` (each with its path), the later one refused. O(n log n).
twice : (m : AuthMember) -> List (JsonPath, AuthMemberTarget m) -> List Refusal
twice m = go emptyMap
  where
    go : TotalMap String () -> List (JsonPath, AuthMemberTarget m) -> List Refusal
    go _ [] = []
    go seen ((p, n) :: rest) =
      let k = memberKey m n in
      if memberMap k seen
         then MkRefusal (InAuthorization p) (AuthorizationNameTwice m n) :: go seen rest
         else go (insertMap k () seen) rest

setOf : List String -> TotalMap String ()
setOf xs = mapFromList (map (\x => (x, ())) xs)

||| Drops name the previous snapshot (a column by its table's previous name), fills the next, a relation rename one of
||| each, a column rename its table by the next name. Each name is carried into the space it is compared in: a
||| dropped column's table forward through the relation renames, so a column is never both dropped and filled or
||| renamed, and a column rename's table back to its previous name. They conflict when: a relation is both dropped and
||| renamed, or dropped while a column of it is renamed;
||| a column is dropped and renamed, or dropped and filled; a filled column is a column rename's `to`; a dropped
||| relation keeps a column dropped or filled (unless another relation is renamed to its name). O(n log n) in the
||| entries.
conflicts : MigrationAuth -> List Refusal
conflicts a =
  let relRenames = concatMap (\e => case e.target of
                                      RenameRelationTo f t => [(relationText f, relationText t)]
                                      RenameColumnTo _ _ _ => []) a.renames
      forward = mapFromList relRenames
      fwd = \r => case lookupMap r forward of { Found t => t; Missing => r }
      backward = mapFromList (map (\(f, t) => (t, f)) relRenames)
      bwd = \r => case lookupMap r backward of { Found f => f; Missing => r }
      relFroms = setOf (map fst relRenames)
      relTos = setOf (map snd relRenames)
      colFroms = setOf (concatMap (\e => case e.target of
                                          RenameColumnTo r f _ => [relationText r ++ "." ++ f]
                                          RenameRelationTo _ _ => []) a.renames)
      colTos = setOf (concatMap (\e => case e.target of
                                        RenameColumnTo r _ t => [relationText r ++ "." ++ t]
                                        RenameRelationTo _ _ => []) a.renames)
      -- The previous names of the tables a column rename names by their next: a dropped relation is a previous name.
      colRenameTables = setOf (concatMap (\e => case e.target of
                                                 RenameColumnTo r _ _ => [bwd (relationText r)]
                                                 RenameRelationTo _ _ => []) a.renames)
      droppedRels = setOf (concatMap (\d => case d.name of
                                              MkTarget (RelTarget r) => [relationText r]
                                              MkTarget (AttrTarget _ _) => []) a.drops)
      droppedCols = setOf (concatMap (\d => case d.name of
                                              MkTarget (AttrTarget r c) => [fwd (relationText r) ++ "." ++ c]
                                              MkTarget (RelTarget _) => []) a.drops)
      reshapedRels = setOf (map (\r => relationText r.relation) a.reshapes)
      goneUnderName = \r => memberMap r droppedRels && not (memberMap r relTos)
      refuse = \p, c => MkRefusal (InAuthorization p) (AuthorizationConflict c) in
  concatMap (\d => case d.name of
                     MkTarget (RelTarget r) =>
                       let rel = relationText r in
                       if memberMap rel relFroms then [refuse d.dropAt (RenamedAndDropped d.name)]
                       else if memberMap rel colRenameTables then [refuse d.dropAt (DroppedWithAttributeRenamed (RelTarget r))]
                       else []
                     MkTarget (AttrTarget r c) =>
                       let rel = relationText r in
                       if memberMap (fwd rel ++ "." ++ c) colFroms then [refuse d.dropAt (RenamedAndDropped d.name)]
                       else if memberMap rel droppedRels then [refuse d.dropAt (WithinDropped (AttrTarget r c))]
                       else if memberMap rel reshapedRels then [refuse d.dropAt (WithinReshaped (AttrTarget r c))]
                       else []) a.drops
  ++ concatMap (\f => let n = targetText (MkTarget (fillTarget f)) in
                      if memberMap n colTos then [refuse f.fillAt (RenamedAndFilled (fillTarget f))]
                      else if memberMap n droppedCols then [refuse f.fillAt (DroppedAndFilled (fillTarget f))]
                      else if goneUnderName (relationText f.relation) then [refuse f.fillAt (WithinDropped (fillTarget f))]
                      else if memberMap (relationText f.relation) reshapedRels then [refuse f.fillAt (WithinReshaped (fillTarget f))]
                      else []) a.fills
  ++ concatMap (\r => let rel = relationText r.relation in
                      if memberMap rel droppedRels then [refuse r.reshapeAt (DroppedAndReshaped (reshapeTarget r))]
                      else if memberMap rel relFroms || memberMap rel relTos || memberMap rel colRenameTables
                        then [refuse r.reshapeAt (RenamedAndReshaped (reshapeTarget r))]
                      else []) a.reshapes

boolAt : JsonPath -> Json -> Outcome Bool
boolAt _ (JBool b) = Done b
boolAt p _ = malformed p ContractNotBoolean

authorizationMembers : JsonPath -> Json -> Outcome (Bool, Json, Json, Json, Json)
authorizationMembers p (JObject ms) =
  let hasC = lookupMember (authKey KeyContract) ms
      hasSh = lookupMember (authKey KeyReshapes) ms
      extra : Nat
      extra = (case hasC of { Found _ => 1; Missing => 0 }) + (case hasSh of { Found _ => 1; Missing => 0 }) in
  if length ms == 3 + extra
    then case valuesOf ms [KeyRenames, KeyDrops, KeyFills] of
      Found [renames, drops, fills] =>
        let reshapesJson = case hasSh of { Found s => s; Missing => JArray [] } in
        case hasC of
          Missing => Done (False, renames, drops, fills, reshapesJson)
          Found c => mapOutcome (\b => (b, renames, drops, fills, reshapesJson)) (boolAt (p ++ [AtKey (authKey KeyContract)]) c)
      Missing => malformed p (NotShape ShapeAuthorization)
    else malformed p (NotShape ShapeAuthorization)
authorizationMembers p _ = malformed p (NotShape ShapeAuthorization)

||| Decode the request's `authorization` member (paths relative to it, as InAuthorization locates them):
||| `{renames:[{from,to}], drops:[name], fills:[{column,value}]}` with optional `contract: boolean` (default `False`)
||| and optional `reshapes: [relation]` (default `[]`).
||| Refuses, each at its entry: a malformed member or name, a rename across classes (GZ1006) or relations (GZ1014),
||| a rename to itself, a non-scalar fill (GZ1008), a name twice within one member, a name both renamed and dropped,
||| filled or reshaped.
export
decodeAuthorization : Json -> Outcome MigrationAuth
decodeAuthorization j =
  let p = the JsonPath [] in
  authorizationMembers p j `andThen` \(contract, renames, drops, fills, reshapes) =>
    both (arrayAt (p ++ [AtKey (authKey KeyRenames)]) AuthRenames renames `andThen` gatherAll renameEntry)
         (both (arrayAt (p ++ [AtKey (authKey KeyDrops)]) AuthDrops drops `andThen` gatherAll dropEntry)
               (both (arrayAt (p ++ [AtKey (authKey KeyFills)]) AuthFills fills `andThen` gatherAll fillEntry)
                     (arrayAt (p ++ [AtKey (authKey KeyReshapes)]) AuthReshapes reshapes `andThen` gatherAll reshapeEntry)))
    `andThen` \(rs, (ds, (fs, shs))) =>
    let a = MkMigrationAuth rs ds fs shs NoRetirement [] contract
        problems = twice AuthRenames (map (\e => (e.renameAt ++ [AtKey "from"], fst (renameTargets e.target))) rs)
                   ++ twice AuthRenames (map (\e => (e.renameAt ++ [AtKey "to"], snd (renameTargets e.target))) rs)
                   ++ twice AuthDrops (map (\d => (d.dropAt, d.name)) ds)
                   ++ twice AuthFills (map (\f => (f.fillAt, fillTarget f)) fs)
                   ++ twice AuthReshapes (map (\r => (r.reshapeAt, reshapeTarget r)) shs)
                   ++ conflicts a in
    case problems of
      [] => Done a
      (r :: more) => Refused (MkNonEmpty r more)
