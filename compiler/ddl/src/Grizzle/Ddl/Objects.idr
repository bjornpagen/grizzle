module Grizzle.Ddl.Objects

-- The schema's DDL objects: a schema per layer, a NOT NULL domain per refinement type (the type of write-function
-- parameters and composite fields), a heap table per base relation with its primary key, keys, the CHECKs of its
-- columns' types (named from the column and the check, so a column or a refinement changes online), a native foreign
-- key per inclusion dependency onto a key, and an index per planned index. What it does not build yet it refuses at
-- its node (NotImplemented), never a partial object: inclusions onto non-key targets, text patterns, fixed-precision
-- numerics, computed attributes, stored derived relations, sum, enumeration, range, vector, search types, functions.

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Object

%default total

-- Outcomes ------------------------------------------------------------------------------------------------------------

notYet : JsonPath -> String -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : String -> Outcome a
ice m = Internal (MkIce m)

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

-- A declared name as a PostgreSQL identifier, or its refusal at the declaration.
userAt : JsonPath -> String -> Outcome UserName
userAt p s = case userName s of
  IsUserName u                => Done u
  NotUserName _ (TooLong _)   => refuseAt p (NameTooLong s)
  NotUserName _ ReservedPrefix => refuseAt p (ReservedName s EngineIdentifier)
  NotUserName _ _             => notYet p ("the name " ++ s)

-- A name refused at its own declaration if Name cannot spell it: reaching DDL unspellable is an internal error.
user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
  NotUserName _ _ => ice ("a name refused at its declaration reached DDL: " ++ s)

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ []        = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

-- Every refusal of every element, or all their results.
gather : List (Outcome (List b)) -> Outcome (List b)
gather []        = Done []
gather (o :: os) = mapOutcome (\(x, y) => x ++ y) (both o (gather os))

indexedFrom : Nat -> List a -> List (Nat, a)
indexedFrom _ []        = []
indexedFrom i (x :: xs) = (i, x) :: indexedFrom (S i) xs

indexed : List a -> List (Nat, a)
indexed = indexedFrom 0

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

-- Types ---------------------------------------------------------------------------------------------------------------

-- A type on a table: its base type, the checks it states (tag, predicate) and where they come from.
record Resolved where
  constructor MkResolved
  base   : SqlType
  checks : List (String, CheckPred)
  origin : CheckOrigin

scalarType : JsonPath -> ScalarKind -> Outcome SqlType
scalarType _ ScalarBool      = Done (TyBuiltin TBool)
scalarType _ ScalarInt2      = Done (TyBuiltin TInt2)
scalarType _ ScalarInt4      = Done (TyBuiltin TInt4)
scalarType _ ScalarInt8      = Done (TyBuiltin TInt8)
scalarType _ ScalarFloat4    = Done (TyBuiltin TFloat4)
scalarType _ ScalarFloat8    = Done (TyBuiltin TFloat8)
scalarType _ ScalarDate      = Done (TyBuiltin TDate)
scalarType _ ScalarTimestamp = Done (TyBuiltin TTimestamptz)
scalarType _ ScalarUuid      = Done (TyBuiltin TUuid)
scalarType _ ScalarBytea     = Done (TyBuiltin TBytea)
scalarType _ ScalarInet      = Done (TyBuiltin TInet)
scalarType _ ScalarCidr      = Done (TyBuiltin TCidr)
scalarType p k               = notYet p ("the scalar type " ++ scalarKindText k)

-- Text is NFC always; its byte bound, when it has one, is a CHECK too.
textChecks : ByteBoundDesc -> List (String, CheckPred)
textChecks BytesUnbounded  = [("nfc", NfcCheck)]
textChecks (BytesAtMost n) = [("bytes", ByteBoundCheck (integerToNat n.value)), ("nfc", NfcCheck)]

-- Every refinement type by name: its layer and its own path.
Refinements : Type
Refinements = TotalMap String (String, JsonPath, RefinementDesc)

-- A base type and the checks it states. A refinement over a refinement is not built yet, so no chain (and no cycle)
-- unfolds; a refinement's own unbuilt parts are refused once, at the refinement (domainOf).
resolveBase : JsonPath -> TypeDesc -> Outcome Resolved
resolveBase p (TypeScalar k)                 = mapOutcome (\t => MkResolved t [] FromAttributeType) (scalarType p k)
resolveBase _ (TypeNumeric PrecisionAny)     = Done (MkResolved (TyBuiltin TNumeric) [] FromAttributeType)
resolveBase _ (TypeNumeric PrecisionIntegral) = Done (MkResolved (TyBuiltin TNumeric) [("integral", IntegralCheck)] FromAttributeType)
resolveBase p (TypeNumeric (PrecisionFixed _ _)) = notYet p "a fixed-precision numeric"
resolveBase _ (TypeText [] b)                = Done (MkResolved (TyBuiltin TText) (textChecks b) FromAttributeType)
resolveBase p (TypeText (_ :: _) _)          = notYet p "a text pattern"
resolveBase p (TypeRefinement _)             = notYet p "a refinement type over a refinement type"
resolveBase p (TypeRange _)                  = notYet p "a range type"
resolveBase p (TypeVector _)                 = notYet p "a vector type"
resolveBase p (TypeSearch _)                 = notYet p "a text search type"
resolveBase p (TypeSum _)                    = notYet p "a sum-typed value"
resolveBase p (TypeEnum _ _)                 = notYet p "an enumeration-typed value"
resolveBase p (TypeSet _)                    = notYet p "a set-typed value"

refinementQual : String -> String -> Outcome QualIdent
refinementQual layer name = andThen (user layer) (\l => mapOutcome (\u => spellIn (UserSchema l) (UserRelation u)) (user name))

-- An attribute's type. A refinement resolves through its declaration; if its declaration is refused (domainOf
-- refuses it at its own node) the attribute adds no refusal of its own, so each fault is reported once.
resolve : Refinements -> JsonPath -> TypeDesc -> Outcome Resolved
resolve rs p (TypeRefinement n) = case lookupMap n.text rs of
  Found (layer, rp, r) => case (r.check, resolveBase (rp ++ [AtKey "base"]) r.base) of
    (CheckNone, Done res) => mapOutcome (\q => { origin := FromRefinement q } res) (refinementQual layer n.text)
    (CheckNone, Internal e) => Internal e
    _ => Done (MkResolved (TyBuiltin TText) [] FromAttributeType)
  Missing => ice ("a checked refinement type not declared: " ++ n.text)
resolve _ p t = resolveBase p t

-- Domains -------------------------------------------------------------------------------------------------------------

domainOf : JsonPath -> String -> RefinementDesc -> Outcome DomainObj
domainOf p layer r =
  let checkRefusal = case r.check of
        CheckNone => Done ()
        CheckPredicate _ => notYet (p ++ [AtKey "check"]) "a refinement type's predicate" in
  mapOutcome snd (both checkRefusal
    (andThen (userAt (p ++ [AtKey "name"]) r.name.text) (\u => andThen (resolveBase (p ++ [AtKey "base"]) r.base) (\res =>
     andThen (refinementQual layer r.name.text) (\q =>
      mapOutcome (\cs => MkDomainObj q res.base cs)
        (traverseO (\(tag, pr) => mapOutcome (\t => MkNamedCheck (spell (Derived CheckName (OnUser u [t]))) pr) (user tag))
          res.checks))))))

-- Tables --------------------------------------------------------------------------------------------------------------

keyShape : List SqlIdent -> Outcome KeyShape
keyShape [] = ice "a key of no columns"
keyShape (c :: cs) with ((neLength (MkNonEmpty c cs) <= 32)) proof p
  _ | True  = Done (PlainKey (MkNonEmpty c cs) p)
  _ | False = ice "a key of more than 32 columns"

record Column where
  constructor MkColumn
  obj    : ColumnObj
  checks : List TableConstraint

columnOf : Refinements -> UserName -> JsonPath -> BaseAttributeDesc -> Outcome Column
columnOf rs t p a =
  andThen (userAt (p ++ [AtKey "name"]) a.name.text) (\c => andThen (resolve rs (p ++ [AtKey "type"]) a.type) (\res =>
    let col = spell (UserColumn c)
        nn  = spell (Derived NotNullName (OnUser t [c]))
        checks = \tagged => traverseO (\(tag, pr) => mapOutcome (\g => ColumnCheck (spell (Derived CheckName (OnUser t [c, g]))) col res.origin pr) (user tag)) tagged in
    case a.writing of
      WritingCaller          => mapOutcome (MkColumn (StoredColumn col res.base nn Supplied)) (checks res.checks)
      WritingTransactionTime => mapOutcome (MkColumn (StoredColumn col res.base nn Supplied)) (checks res.checks)
      WritingComputed _      => notYet (p ++ [AtKey "writing"]) "a computed attribute"
      WritingPosition _      => notYet (p ++ [AtKey "writing"]) "a position attribute"))

onDelete : InclusionAction -> OnDelete
onDelete CascadeChildren  = Cascade
onDelete RestrictChildren = NoAction

pairsShape : List (SqlIdent, SqlIdent) -> OnDelete -> Outcome RefShape
pairsShape [] _ = ice "a foreign key of no columns"
pairsShape (x :: xs) act with ((neLength (MkNonEmpty x xs) <= 32)) proof p
  _ | True  = Done (PlainRef (MkNonEmpty x xs) p act)
  _ | False = ice "a foreign key of more than 32 columns"

-- Whether every column of one list is in another.
subsetOf : List String -> List String -> Bool
subsetOf xs ys = all (\x => elem x ys) xs

-- A constraint's node in the description, where its refusal stands.
constraintPath : CheckedSchema -> DeclPath -> Outcome JsonPath
constraintPath cs k = case firstFound at (indexed (neToList (checkedDesc cs).schemas)) of
    Found p => Done p
    Missing => ice ("a checked constraint not declared: " ++ k.declName.name)
  where
    at : (Nat, SchemaDesc) -> Lookup JsonPath
    at (i, s) = case findFirst (\(_, c) => s.name.text == k.declName.schema.schemaText && c.name.text == k.declName.name) (indexed s.constraints) of
      Found (j, _) => Found (layerPath i ++ [AtKey "constraints", AtIndex j])
      Missing      => Missing

-- The relation's declared keys beyond its primary key, and its foreign keys to its parents. A key whose columns hold
-- the primary key's (or an earlier key's) is implied and emits nothing; a foreign key is named from its inclusion
-- dependency, so two dependencies over one column list are two constraints.
constraintsOf : CheckedSchema -> QualName -> UserName -> QualIdent -> List String
             -> Outcome (List TableConstraint, List ForeignKeyObj)
constraintsOf cs q t tq pk = go [pk] (relationConstraints cs q)
  where
    foreignKey : List (List String) -> ResolvedInclusion -> List SchemaConstraint -> Outcome (List TableConstraint, List ForeignKeyObj)
    go : List (List String) -> List SchemaConstraint -> Outcome (List TableConstraint, List ForeignKeyObj)
    go _ [] = Done ([], [])
    go seen (KeyOf _ cols :: rest) =
      if any (\k => subsetOf k cols) seen then go seen rest
      else andThen (traverseO user cols) (\us => andThen (keyShape (map (spell . UserColumn) us)) (\shape =>
             mapOutcome (\(ks, fs) => (UniqueKey (spell (Derived UniqueName (OnUser t us))) shape :: ks, fs)) (go (cols :: seen) rest)))
    go seen (InclusionOut k _ _ :: rest) = case findFirst (\i => i.path == k) (resolvedInclusions cs) of
      Found i => case i.enforcement of
        Immediate => foreignKey seen i rest
        -- No native key can reference a non-key target (42830): a constraint check probes an index at commit (not built).
        AtCommit  => mapOutcome snd (both (andThen (constraintPath cs k) (\p => the (Outcome ()) (notYet p
                       ("an inclusion dependency onto a non-key target, checked at commit: " ++ k.declName.name)))) (go seen rest))
      Missing => ice ("an inclusion dependency the checker did not resolve: " ++ k.declName.name)
    go seen (InclusionIn _ _ _ _ :: rest)   = go seen rest
    go seen (DenseSequenceOf _ _ :: rest)    = ice "a dense sequence reached DDL (Check.Schema refuses it)"
    go seen (TupleOf _ :: rest)              = ice "a tuple constraint reached DDL (Check.Schema refuses it)"

    foreignKey seen i rest =
      andThen (traverseO (\(c, pc) => andThen (user c) (\cu => mapOutcome (\pu => (cu, pu)) (user pc))) (neToList i.columns)) (\ups =>
      andThen (user i.parent.schema.schemaText) (\ps => andThen (user i.parent.name) (\pn =>
      andThen (user i.path.declName.name) (\kn =>
      andThen (pairsShape (map (\(cu, pu) => (spell (UserColumn cu), spell (UserColumn pu))) ups) (onDelete i.action)) (\shape =>
        mapOutcome (\(ks, fs) =>
          (ks, MkForeignKeyObj (spell (Derived ForeignKeyName (OnUser t [kn]))) tq
                  (spellIn (UserSchema ps) (UserRelation pn)) shape :: fs)) (go seen rest))))))

nonEmptyColumns : List ColumnObj -> Outcome (NonEmpty ColumnObj)
nonEmptyColumns []        = ice "a relation of no attributes"
nonEmptyColumns (c :: cs) = Done (MkNonEmpty c cs)

-- A base relation's table and foreign keys.
baseTable : CheckedSchema -> Refinements -> String -> JsonPath -> RelationDesc -> NonEmpty BaseAttributeDesc
         -> Outcome (TableObj, List ForeignKeyObj)
baseTable cs rs layer p r attrs =
  andThen (user layer) (\l => andThen (userAt (p ++ [AtKey "name"]) r.name.text) (\t =>
    let tq = spellIn (UserSchema l) (UserRelation t)
        pk = map (.text) (neToList r.key) in
    andThen (gather (map (\(i, a) => mapOutcome (\x => [x]) (columnOf rs t (p ++ [AtKey "definition", AtKey "attributes", AtIndex i]) a)) (indexed (neToList attrs)))) (\cols =>
    andThen (nonEmptyColumns (map (.obj) cols)) (\objs =>
    andThen (traverseO (\n => mapOutcome (spell . UserColumn) (user n)) pk) (\pkCols => andThen (keyShape pkCols) (\pkShape =>
    mapOutcome (\(keys, fks) =>
        (MkTableObj tq Logged objs (spell (Derived PrimaryKeyName (OnUser t [])), pkShape) (keys ++ concatMap (.checks) cols), fks))
      (constraintsOf cs (MkQualName (MkSchemaName layer) r.name.text) t tq pk)))))))

-- Indexes -------------------------------------------------------------------------------------------------------------

-- A planned index, its columns by heading position; a key's index is the key constraint's own.
btree : SqlIdent -> QualIdent -> List IndexKey -> Outcome IndexObj
btree _ _ [] = ice "an index of no columns"
btree n tq (k :: ks) with ((neLength (MkNonEmpty k ks) + length (the (List SqlIdent) []) <= 32)) proof p
  _ | True  = Done (MkIndexObj n tq (BtreeIndex NonUniqueIndex (MkNonEmpty k ks) [] p) AllRows)
  _ | False = ice "an index of more than 32 columns"

-- An index's key columns, by name, from their heading positions.
indexColumns : CheckedSchema -> Index -> Outcome (List UserName)
indexColumns cs (MkIndex q positions _) =
  let names = columnNamesOf cs q in
  traverseO (\i => case indexList (cast i) names of { Found n => user n; Missing => ice "an index column past its heading" }) (neToList positions)

||| An index's name as CREATE INDEX spells it, the one plan advice names: a planned index's, or a key's index (the
||| primary key constraint's, which PostgreSQL names its index after).
export
indexName : CheckedSchema -> Index -> Outcome QualIdent
indexName cs ix@(MkIndex q _ kind) =
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    case kind of
      KeyIndex => Done (spellIn (UserSchema l) (Derived PrimaryKeyName (OnUser t [])))
      PlannedIndex _ => mapOutcome (\us => spellIn (UserSchema l) (Derived IndexName (OnUser t us))) (indexColumns cs ix)))

||| Every planned index's name, spelled once per installation, aligned with the plan's index list.
public export
data IndexNames : List Index -> Type where
  NoNames   : IndexNames []
  NameFirst : QualIdent -> IndexNames ixs -> IndexNames (ix :: ixs)

||| Spells every index of the plan, or refuses/fails once, before any lowering runs.
export
indexNames : CheckedSchema -> (ixs : List Index) -> Outcome (IndexNames ixs)
indexNames _  []          = Done NoNames
indexNames cs (ix :: ixs) = andThen (indexName cs ix) (\n => mapOutcome (NameFirst n) (indexNames cs ixs))

||| An index of the plan's name: total, by the index's membership in the plan's list (the proof is its position).
export
nameOf : IndexNames ixs -> (ix : Index) -> Elem ix ixs -> QualIdent
nameOf (NameFirst n _)  _  Here      = n
nameOf (NameFirst _ ns) ix (There p) = nameOf ns ix p

indexOf : CheckedSchema -> Index -> Outcome (List IndexObj)
indexOf _ (MkIndex _ _ KeyIndex) = Done []
indexOf cs ix@(MkIndex q _ (PlannedIndex _)) =
  andThen (indexColumns cs ix) (\us => andThen (indexName cs ix) (\n =>
  andThen (user q.schema.schemaText) (\l => andThen (user q.name) (\t =>
    mapOutcome (\i => [i])
      (btree n.name (spellIn (UserSchema l) (UserRelation t)) (map (\u => KeyColumn (spell (UserColumn u)) DefaultOpClass) us))))))

-- The schema's objects ------------------------------------------------------------------------------------------------

public export
record SchemaObjects where
  constructor MkSchemaObjects
  schemas     : List SqlIdent
  domains     : List DomainObj
  tables      : List TableObj
  foreignKeys : List ForeignKeyObj
  indexes     : List IndexObj

-- A relation's objects: a base relation's table and foreign keys; a derived relation computed or elided has none (a
-- computed one's view comes from lowering).
relationObjects : CheckedSchema -> StoragePlan -> Refinements -> String -> JsonPath -> RelationDesc
               -> Outcome (List TableObj, List ForeignKeyObj)
relationObjects cs sp rs layer p r = case r.definition of
  DefinitionBase _ attrs => mapOutcome (\(t, fks) => ([t], fks)) (baseTable cs rs layer p r attrs)
  DefinitionDerived _ _ => case storageOf sp (MkQualName (MkSchemaName layer) r.name.text) of
    Found (Stored _)   => notYet p "a stored derived relation"
    Found (Computed _) => Done ([], [])
    Found (Elided _)   => Done ([], [])
    Missing            => ice ("a derived relation storage did not decide: " ++ r.name.text)

-- What a layer declares that this module does not build yet, refused at its node.
unbuilt : JsonPath -> SchemaDesc -> List (Outcome ())
unbuilt p s =
  map (\(j, _) => notYet (p ++ [AtKey "enumerations", AtIndex j]) "an enumeration type") (indexed s.enumerations)
    ++ map (\(j, _) => notYet (p ++ [AtKey "sums", AtIndex j]) "a sum type") (indexed s.sums)
    ++ map (\(j, _) => notYet (p ++ [AtKey "functions", AtIndex j]) "a declared function") (indexed s.functions)

layerObjects : CheckedSchema -> StoragePlan -> Refinements -> (Nat, SchemaDesc)
            -> Outcome (List SqlIdent, List DomainObj, List TableObj, List ForeignKeyObj)
layerObjects cs sp rs (i, s) =
  let p = layerPath i
      unbuiltO = gather (map (mapOutcome (const (the (List ()) []))) (unbuilt p s))
      domainsO = gather (map (\(j, r) => mapOutcome (\d => [d]) (domainOf (p ++ [AtKey "refinements", AtIndex j]) s.name.text r)) (indexed s.refinements))
      relsO = gather (map (\(j, r) => mapOutcome (\x => [x]) (relationObjects cs sp rs s.name.text (p ++ [AtKey "relations", AtIndex j]) r)) (indexed s.relations)) in
  andThen (both unbuiltO (both domainsO relsO)) (\(_, ds, rels) =>
    mapOutcome (\l => ([spell (UserSchema l)], ds, concatMap fst rels, concatMap snd rels)) (userAt (p ++ [AtKey "name"]) s.name.text))

||| Every DDL object of the schema itself, typed by kind; a construct not built yet is refused at its node.
export
schemaObjects : CheckedSchema -> IndexPlan -> StoragePlan -> Outcome SchemaObjects
schemaObjects cs ip sp =
  let layers = indexed (neToList (checkedDesc cs).schemas)
      rs = mapFromList (concatMap (\(i, s) => map (\(j, r) => (r.name.text, (s.name.text, layerPath i ++ [AtKey "refinements", AtIndex j], r))) (indexed s.refinements)) layers) in
  andThen (gather (map (\l => mapOutcome (\x => [x]) (layerObjects cs sp rs l)) layers)) (\parts =>
  mapOutcome (\ixs => MkSchemaObjects (concatMap (\(a, _, _, _) => a) parts) (concatMap (\(_, b, _, _) => b) parts)
                        (concatMap (\(_, _, c, _) => c) parts) (concatMap (\(_, _, _, d) => d) parts) (concat ixs))
    (traverseO (indexOf cs) ip.indexes))
