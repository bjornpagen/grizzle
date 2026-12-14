||| An installation's cross-installation objects, read off its checked publications and the bundle's import contracts
||| (Neon barrier-1 verdicts Q1-Q3, Q5): a publisher reads its own relation through a source view its publisher role
||| owns, one per publication in its published schema, offered by SELECT to each recipient installation's import role
||| alone; a consumer reads a source view through one barrier view per principal and import in its imports schema, owned
||| by its import role and read by that principal's read role alone. No role of one installation holds a privilege on
||| another installation's relation, and no principal holds one on another principal's view.
module Grizzle.Ddl.Published

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Check.Catalogue
import Grizzle.Check.Published
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Outcomes

%default total

||| An installation's cross-installation objects in the three phases of a bundle's install (verdict Q3): every
||| installation's local objects first (its publisher and import roles, its published and imports schemas, its source
||| views), then every publisher's offers (its grants to the recipients' import roles, which the recipients' locals
||| created), then every consumer's bindings (its barrier views over the offered sources, and their grants). A teardown
||| runs the phases in reverse, never by CASCADE.
public export
record PublishedObjects (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkPublishedObjects
  local : List (DbObject lockEv)
  offers : List (DbObject lockEv)
  bindings : List (DbObject lockEv)

-- Where a name is read from: a relation's layer or its own name (or a publication's), one of its columns, or an
-- imported relation's attribute, each named under the relation it belongs to.
data NameSource : Type where
  LayerOf : QualName -> NameSource
  NameOf : QualName -> NameSource
  ColumnOf : {0 s : CheckedSchema} -> {0 r : Decl s DeclRelation} -> QualName -> Column s r -> NameSource
  AttributeOf : QualName -> Attribute -> NameSource

-- The name rule's verdict on a name read under relation `q`: an author's name, or an internal error.
verdict : QualName -> UserNameCheck -> Outcome UserName
verdict _ (IsUserName u) = Done u
verdict q (NotUserName _ _) = Internal (MkIce InDdlPublished (Unadmitted (AdmittedName (SubjectRelation q))))

-- A name the checker admitted as an author's; one that is none reaching DDL is an internal error.
admitted : NameSource -> Outcome UserName
admitted (LayerOf q) = verdict q (userName q.schema.schemaText)
admitted (NameOf q) = verdict q (userName q.name)
admitted (ColumnOf q c) = verdict q (userName (columnName c))
admitted (AttributeOf q a) = verdict q (userName a.attributeName)

-- A view reading `columns` of `source` as themselves, each by its own name.
projecting : QualIdent -> NonEmpty UserName -> SelectStmt 0
projecting source columns =
  let g = spell (Alias 0)
      item = \c => SelectExpr (ECol g (spell (UserColumn c))) (Labelled (spell (UserColumn c)))
      MkNonEmpty c cs = columns in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs) [FromTable source g] NoWhere [] NoHaving))
    [] NoLimit NoOffset

-- SELECT on each of a relation's columns, and USAGE on its schema, to one role. A role reading several relations of
-- one schema is given its USAGE once (`onceEach`).
reading : QualIdent -> NonEmpty UserName -> RoleRef k -> List (GrantObj k)
reading q columns r =
  GrantUsage q.schema r :: map (\c => GrantSelect q (spell (UserColumn c)) r) (neToList columns)

-- Grants as objects.
granted : {k : RoleKind} -> List (GrantObj k) -> List (DbObject lockEv)
granted = map (DbGrant k)

-- A phase's objects with each USAGE grant kept once: the same schema's USAGE to the same role is one privilege.
onceEach : List (DbObject lockEv) -> List (DbObject lockEv)
onceEach = go []
  where
    go : List (SqlIdent, SqlIdent) -> List (DbObject lockEv) -> List (DbObject lockEv)
    go _ [] = []
    go seen (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if elem key seen then go seen rest else o :: go (key :: seen) rest
    go seen (o :: rest) = o :: go seen rest

-- One publication's source view, in its publisher's published schema, and what the publisher role reads it over.
record Source where
  constructor MkSource
  view : QualIdent
  columns : NonEmpty UserName
  recipients : List RootName

sourceOf : RootName -> (s : CheckedSchema) -> Decl s DeclPublication -> Outcome (Source, List (DbObject lockEv))
sourceOf root s p =
  let rel = declName (publicationRelation p)
      pub = declName p in
  andThen (admitted (LayerOf rel)) (\layer =>
  andThen (admitted (NameOf rel)) (\table =>
  andThen (admitted (NameOf pub)) (\name =>
  andThen (traverseO (admitted . ColumnOf rel) (neToList (publicationColumns p))) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation pub)))
    c :: cs =>
      let columns = MkNonEmpty c cs
          base = spellIn (UserSchema layer) (UserRelation table)
          view = spellIn (PublishedSchema root) (SourceView name)
          owner = publisherRole root
          recipients = nub (map fst (neToList (publicationRecipients p))) in
      let reach = reading base columns owner in
      Done ( MkSource view columns recipients
           , granted reach
             ++ [DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) (projecting base columns))] )))))

-- One import's barrier views, one per principal it is offered to, each read by that principal's read role alone.
bindingsOf : ImportContract -> Outcome (List (DbObject lockEv))
bindingsOf k =
  andThen (either Internal Done (barrierViews k)) (\views =>
  andThen (admitted (NameOf (contractPublication k))) (\pub =>
  andThen (traverseO (admitted . AttributeOf (contractRelation k)) (contractHeading k)) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
    c :: cs =>
      let columns = MkNonEmpty c cs
          source = spellIn (PublishedSchema (contractPublisher k)) (SourceView pub)
          owner = importRole (contractConsumer k) in
      Done (concatMap (\(u ** v) =>
              DbView (MkViewObj (barrierViewName v) ConsumerBarrierView (ImporterOwns owner (reading source columns owner)) (projecting source columns))
              :: granted (reading (barrierViewName v) columns (principalRole (principalRead (contractConsumer k) u))))
            views))))

||| An installation's cross-installation objects: its publications' source views and offers, and the barrier views of
||| the bundle's contracts it consumes (`contracts`, every contract of the bundle; this installation's are those whose
||| consumer it is). An installation that neither publishes nor imports has none.
export
publishedObjects : RootName -> CheckedSchema -> List ImportContract -> Outcome (PublishedObjects lockEv)
publishedObjects root s contracts =
  let mine = filter (\k => contractConsumer k == root) contracts in
  andThen (traverseO (sourceOf root s) (publications s)) (\sources =>
  andThen (traverseO bindingsOf mine) (\bound =>
  let publisherLocal = case sources of
        [] => []
        _ :: _ => [DbRole (publisherRoleObj root), DbSchema (spell (PublishedSchema root))] ++ concatMap snd sources
      importLocal = case mine of
        [] => []
        _ :: _ => [DbRole (importRoleObj root), DbSchema (spell (ImportsSchema root))]
      offers = concatMap (\(src, _) =>
                 concatMap (\r => granted (reading src.view src.columns (importRole r))) src.recipients) sources
  in Done (MkPublishedObjects (onceEach (publisherLocal ++ importLocal)) (onceEach offers) (onceEach (concat bound)))))
