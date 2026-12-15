||| An installation's cross-installation objects, read off its checked publications and the bundle's import contracts
||| (Neon barrier-1 verdicts Q1-Q3, Q5): a publisher reads its own relation through a source view its publisher role
||| owns, one per publication in its published schema; a consumer's import role is offered SELECT on the source view of
||| each publication it imports (the imported columns alone), and the consumer reads it through one barrier view per
||| principal and import in its imports schema, owned by its import role and read by that principal's read role alone.
||| No role of one installation holds a privilege on another installation's relation, and no principal holds one on
||| another principal's view.
|||
||| Each installation's objects depend only on its own and its publishers': the offer is the consumer's object (a grant
||| on its publisher's source view to the import role the consumer creates, made only for an import contract the bundle
||| check derived from the publisher's publication), so a bundle installs as every installation's own part, publishers
||| before their readers, in one transaction (Migrate.Coordinated).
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
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Published
import Grizzle.Desc.Interface
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Outcomes

%default total

-- Where a name is read from: a relation's layer or its own name (or a publication's), or an imported relation's
-- attribute, each named under the relation it belongs to. A publication's columns are the checked catalogue's, names
-- by construction.
data NameSource : Type where
  LayerOf : QualName -> NameSource
  NameOf : QualName -> NameSource
  AttributeOf : QualName -> PublishedColumn -> NameSource

-- The name rule's verdict on a name read under relation `q`: an author's name, or an internal error.
verdict : QualName -> UserNameCheck -> Outcome UserName
verdict _ (IsUserName u) = Done u
verdict q (NotUserName _ _) = Internal (MkIce InDdlPublished (Unadmitted (AdmittedName (SubjectRelation q))))

-- A name the checker admitted as an author's; one that is none reaching DDL is an internal error.
admitted : NameSource -> Outcome UserName
admitted (LayerOf q) = verdict q (userName q.schema.schemaText)
admitted (NameOf q) = verdict q (userName q.name)
admitted (AttributeOf q a) = verdict q (userName (attrNameText a.columnName))

-- A view reading `columns` of `source`, aliased `g`, as themselves, each by its own name.
projecting : SqlIdent -> QualIdent -> NonEmpty UserName -> SelectStmt 0
projecting g source columns =
  let item = \c => SelectExpr (ECol g (spell (UserColumn c))) (Labelled (spell (UserColumn c)))
      MkNonEmpty c cs = columns in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs) [FromTable (Named source) g] NoWhere [] NoHaving))
    [] NoLimit NoOffset

-- SELECT on each of a relation's columns, and USAGE on its schema, to one role. A role reading several relations of
-- one schema is given its USAGE once (`onceEach`).
reading : QualIdent -> NonEmpty UserName -> RoleRef k -> List (GrantObj k)
reading q columns r =
  GrantUsage q.schema r :: map (\c => GrantSelect q (spell (UserColumn c)) r) (neToList columns)

-- Grants as objects.
granted : {k : RoleKind} -> List (GrantObj k) -> List (DbObject ev)
granted = map (DbGrant k)

-- A phase's objects with each USAGE grant kept once: the same schema's USAGE to the same role is one privilege.
onceEach : List (DbObject ev) -> List (DbObject ev)
onceEach = go []
  where
    go : List (SqlIdent, SqlIdent) -> List (DbObject ev) -> List (DbObject ev)
    go _ [] = []
    go seen (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if elem key seen then go seen rest else o :: go (key :: seen) rest
    go seen (o :: rest) = o :: go seen rest

||| A publication of a derived relation as its source view reads it: the derived relation's every row read as its owner
||| (Plan.Catalogue's planned publication read, its statement and the attributes it reads of each relation). Its statement
||| selects the relation's whole heading, ordered as planned (PostgreSQL 19 flattens it into the barrier view's body subplan
||| all the same, its relations there under their own aliases, so its advice re-roots there); the importer's grant is on the
||| published columns alone.
public export
record DerivedSource where
  constructor MkDerivedSource
  publication : QualName
  body : SelectStmt 0
  reads : List (QualName, List AttrName)

-- The publisher role's grants on one relation a derived publication's body reads: the attributes it reads of it.
readsOf : RoleRef PublisherRole -> (QualName, List AttrName) -> Outcome (List (GrantObj PublisherRole))
readsOf owner (q, as) =
  andThen (admitted (LayerOf q)) (\layer =>
  andThen (admitted (NameOf q)) (\table =>
  case concatMap (\a => case a of { Authored u => [u]; Positional _ _ => [] }) as of
    [] => Done []
    c :: cs => Done (reading (spellIn (UserSchema layer) (UserRelation table)) (MkNonEmpty c cs) owner)))

-- One publication's source view, in its publisher's published schema, and the publisher role's grants that the view's
-- creation reads through: on its relation's published columns, or (a derived relation's) on what its planned read reads.
sourceOf : RootName -> (s : CheckedSchema) -> List DerivedSource -> Decl (envOf s) KPublication -> Outcome (List (DbObject ev))
sourceOf root s derived p =
  let r = publicationRelation s p
      rel = declName (envOf s) r
      pub = declName (envOf s) p
      columns = neMap (Grizzle.Check.Catalogue.columnName s) (publicationColumns s p)
      owner = publisherRole root in
  andThen (admitted (NameOf pub)) (\name =>
  let view = spellIn (PublishedSchema root) (SourceView name) in
  case definition s r of
    DerivedBody _ => case findFirst (\d => d.publication == pub) derived of
      Found d =>
        andThen (mapOutcome concat (traverseO (readsOf owner) d.reads)) (\reach =>
          Done (granted reach ++ [DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) d.body)]))
      Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication pub))))
    _ =>
      andThen (admitted (LayerOf rel)) (\layer =>
      andThen (admitted (NameOf rel)) (\table =>
      let base = spellIn (UserSchema layer) (UserRelation table)
          reach = reading base columns owner in
      Done (granted reach ++ [DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) (projecting (spell (Alias 0)) base columns))]))))

-- One import's offer and barrier views: its import role's USAGE and SELECT on the imported columns of its publisher's
-- source view (the reach every barrier view's creation reads through), and one barrier view per principal it is
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- offered to, each read by that principal's read role alone. Each view's body reads the source view aliased by the
=======
-- offered to, named by its read edge (Check.Published.readViewName: never the import's local name), each read by that principal's read role alone. Each view's body reads the source view aliased by the
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- offered to, named by its read edge (Check.Published.readViewName: never the import's local name), each read by that principal's read role alone. Each view's body reads the source view aliased by the
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- offered to, named by its read edge (Check.Published.readViewName: never the import's local name), each read by that principal's read role alone. Each view's body reads the source view aliased by the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- barrier view's own name, so the subplan PostgreSQL plans the publisher's relation in is named by it (Plan.Project
-- advises that scan as g__0 there).
bindingsOf : ImportContract -> Outcome (List (DbObject ev))
bindingsOf k =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (either Internal Done (barrierViews k)) (\views =>
=======
  let views = barrierViews k in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let views = barrierViews k in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let views = barrierViews k in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (admitted (NameOf (contractPublication k))) (\pub =>
  andThen (traverseO (admitted . AttributeOf (contractRelation k)) (contractHeading k)) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
    c :: cs =>
      let columns = MkNonEmpty c cs
          source = spellIn (PublishedSchema (contractPublisher k)) (SourceView pub)
          owner = importRole (contractConsumer k)
          offer = reading source columns owner in
      Done (granted offer
            ++ concatMap (\(u ** v) =>
                 DbView (MkViewObj (barrierViewName v) ConsumerBarrierView (ImporterOwns owner offer) (projecting (barrierViewName v).name source columns))
                 :: granted (reading (barrierViewName v) columns (principalRole (principalRead (contractConsumer k) u))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
               views))))
=======
               views)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
               views)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
               views)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An installation's cross-installation objects: its publications' source views (with its publisher role and published
||| schema), and for the bundle's contracts it consumes (`contracts`, every contract of the bundle; this installation's
||| are those whose consumer it is) its import role, imports schema, offers and barrier views. Each USAGE grant once. An
||| installation that neither publishes nor imports has none.
export
publishedObjects : RootName -> CheckedSchema -> List DerivedSource -> List ImportContract -> Outcome (List (DbObject ev))
publishedObjects root s derived contracts =
  let mine = filter (\k => contractConsumer k == root) contracts in
  andThen (traverseO (sourceOf root s derived) (declarations (envOf s) KPublication)) (\sources =>
  andThen (traverseO bindingsOf mine) (\bound =>
  let publisher = case sources of
        [] => []
        _ :: _ => [DbRole (publisherRoleObj root), DbSchema (spell (PublishedSchema root))] ++ concat sources
      importer = case mine of
        [] => []
        _ :: _ => [DbRole (importRoleObj root), DbSchema (spell (ImportsSchema root))] ++ concat bound
  in Done (onceEach (publisher ++ importer))))
