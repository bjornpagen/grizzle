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
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName

%default total

-- Where a name is read from: a relation's layer or its own name (or a publication's), or an imported relation's
-- attribute, each named under the relation it belongs to. A publication's columns are the checked catalogue's, names
-- by construction.
data NameSource : Type where
  LayerOf : QualName -> NameSource
  NameOf : QualName -> NameSource
  AttributeOf : QualName -> PublishedColumn -> NameSource

-- The name rule's verdict on a name read under relation `q`: an author's name, or an internal error.
verdict : QualName -> IdentNameCheck -> Outcome IdentName
verdict _ (IsIdentName u) = Done u
verdict q (NotIdentName _) = Internal (MkIce InDdlPublished (Unadmitted (AdmittedName (SubjectRelation q))))

-- A name the checker admitted as an author's; one that is none reaching DDL is an internal error.
admitted : NameSource -> Outcome IdentName
admitted (LayerOf q) = verdict q (identName q.schema.schemaText)
admitted (NameOf q) = verdict q (identName q.name.userNameText)
admitted (AttributeOf q a) = verdict q (identName (attrNameText a.columnName))

-- A view reading `columns` of `source`, aliased `g`, as themselves, each by its own name.
projecting : SqlIdent -> QualIdent -> NonEmpty IdentName -> SelectStmt 0
projecting g source columns =
  let item = \c => SelectExpr (ECol g (spell (UserColumn c))) (Labelled (spell (UserColumn c)))
      MkNonEmpty c cs = columns in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs) [FromTable (Named source) g] NoWhere [] NoHaving))
    [] NoLimit NoOffset

-- SELECT on each of a relation's columns, and USAGE on its schema, to one role. A role reading several relations of
-- one schema is given its USAGE once (`onceEach`).
reading : QualIdent -> NonEmpty IdentName -> RoleRef k -> List (GrantObj k)
reading q columns r =
  GrantUsage q.schema r :: map (\c => GrantSelect q (spell (UserColumn c)) r) (neToList columns)

-- Grants as objects.
granted : {k : RoleKind} -> List (GrantObj k) -> List (DbObject ev)
granted = map (DbGrant k)

-- A phase's objects deduplicated: USAGE once per (schema, role), column SELECT once per (table, column, role),
-- and an RLS policy once per (table, policy name) when multiple publications share an underlying table.
onceEach : List (DbObject ev) -> List (DbObject ev)
onceEach = go [] [] []
  where
    go : List (SqlIdent, SqlIdent) -> List (QualIdent, SqlIdent, SqlIdent) -> List (QualIdent, SqlIdent)
      -> List (DbObject ev) -> List (DbObject ev)
    go _ _ _ [] = []
    go seenU seenS seenP (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if elem key seenU then go seenU seenS seenP rest else o :: go (key :: seenU) seenS seenP rest
    go seenU seenS seenP (o@(DbGrant _ (GrantSelect q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if elem key seenS then go seenU seenS seenP rest else o :: go seenU (key :: seenS) seenP rest
    go seenU seenS seenP (o@(DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) :: rest) =
      let key = (t, n) in
      if elem key seenP then go seenU seenS seenP rest else o :: go seenU seenS (key :: seenP) rest
    go seenU seenS seenP (o :: rest) = o :: go seenU seenS seenP rest

-- The publisher role's FOR SELECT RLS policy on a table a source view reads: <root>__publisher is NOBYPASSRLS, so
-- without an explicit policy PostgreSQL's RLS default-deny hides every row of an RLS-enabled table from cross-root
-- reads. Named `publisher__published__policy` in the table's constraint namespace (principals use program operations,
-- never `published`).
publisherPolicy : IdentName -> QualIdent -> RoleRef PublisherRole -> DbObject ev
publisherPolicy table base owner =
  DbRlsPolicy (MkRlsPolicyObj
    (spell (TableConstraint table (PolicyOf (identLit (userNameLit "publisher")) (identLit (userNameLit "published")))))
    base ForSelect PublisherRole ReadsAsPublisher owner (SelectUsing (ELit (LitBool True))))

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

-- The publisher role's grants and RLS read policy on one table a derived publication's body reads.
readsOf : RoleRef PublisherRole -> (QualName, List AttrName) -> Outcome (List (GrantObj PublisherRole), List (DbObject ev))
readsOf owner (q, as) =
  andThen (admitted (LayerOf q)) (\layer =>
  andThen (admitted (NameOf q)) (\table =>
  case concatMap (\a => case a of { Authored u => [u]; Positional _ _ => [] }) as of
    [] => Done ([], [])
    c :: cs =>
      let base = spellIn (UserSchema layer) (UserRelation table) in
      Done (reading base (MkNonEmpty c cs) owner, [publisherPolicy table base owner])))

-- One publication's source view at its current definition (named by its content: Check.Published.sourceViewName), in
-- its publisher's published schema, the publisher role's grants that the view's creation reads through (on its relation's
-- published columns, or a derived relation's underlying read tables), and its FOR SELECT RLS policy on each table read.
sourceOf : RootName -> (s : CheckedSchema) -> List DerivedSource -> Decl (envOf s) KPublication -> Outcome (List (DbObject ev))
sourceOf root s derived p =
  let r = publicationRelation s p
      rel = declName (envOf s) r
      pub = declName (envOf s) p
      columns = neMap (Grizzle.Check.Catalogue.columnName s) (publicationColumns s p)
      owner = publisherRole root in
  let view = spellIn (PublishedSchema root) (Content SourceContent (sourceViewName root pub (publicationDefinition s p))) in
  case definition s r of
    DerivedBody _ => case findFirst (\d => d.publication == pub) derived of
      Found d =>
        andThen (mapOutcome (\xs => (concatMap Builtin.fst xs, concatMap Builtin.snd xs)) (traverseO (readsOf owner) d.reads)) (\(reach, policies) =>
          Done (granted reach ++ policies ++ [DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) d.body)]))
      Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication pub))))
    _ =>
      andThen (admitted (LayerOf rel)) (\layer =>
      andThen (admitted (NameOf rel)) (\table =>
      let base = spellIn (UserSchema layer) (UserRelation table)
          reach = reading base columns owner in
      Done (granted reach ++ [publisherPolicy table base owner, DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) (projecting (spell (Alias 0)) base columns))])))

-- One import's offer and barrier views: its import role's USAGE and SELECT on the imported columns of its publisher's
-- source view (the reach every barrier view's creation reads through), and one barrier view per principal it is
-- offered to, named by its read edge (Check.Published.readViewName: never the import's local name), each read by that principal's read role alone. Each view's body reads the source view aliased by the
-- barrier view's own name, so the subplan PostgreSQL plans the publisher's relation in is named by it (Plan.Project
-- advises that scan as g__0 there).
bindingsOf : ImportContract -> Outcome (List (DbObject ev))
bindingsOf k =
  let views = barrierViews k in
  andThen (traverseO (admitted . AttributeOf (contractRelation k)) (contractHeading k)) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
    c :: cs =>
      let columns = MkNonEmpty c cs
          source = contractSource k
          owner = importRole (contractConsumer k)
          offer = reading source columns owner
          lawBinding = case contractLawView k of
            Nothing => []
            Just lv => [DbView (MkViewObj lv ConsumerBarrierView (ImporterOwns owner offer) (projecting lv.name source columns))] in
      Done (granted offer
            ++ concatMap (\(u ** v) =>
                 DbView (MkViewObj (barrierViewName v) ConsumerBarrierView (ImporterOwns owner offer) (projecting (barrierViewName v).name source columns))
                 :: granted (reading (barrierViewName v) columns (principalRole (principalRead (contractConsumer k) u))))
               views
            ++ lawBinding))

-- One inclusion into an import's key as its foreign key: on the child's table, named by its constraint as a native
-- inclusion's is (ConstraintName.foreignKeyIdent), onto the publisher's relation's primary key, NO ACTION, so
-- PostgreSQL refuses a child row naming no published row and a DELETE (or key change) of a published row a child names,
-- whoever runs it (23503), and a DROP of a referenced column (2BP01).
referenceOf : BundleReference -> Outcome (DbObject ev)
referenceOf b =
  andThen (admitted (LayerOf (referenceChild b))) (\cl =>
  andThen (admitted (NameOf (referenceChild b))) (\cn =>
  andThen (admitted (LayerOf (referenceTarget b))) (\pl =>
  andThen (admitted (NameOf (referenceTarget b))) (\pn =>
  andThen (admitted (NameOf (referenceConstraint b))) (\kn =>
  andThen (pairsShape (neMap (\(c, p) => (spell (UserColumn c), spell (UserColumn p))) (referencePairs b)) NoAction) (\shape =>
    Done (DbForeignKey (MkForeignKeyObj (foreignKeyIdent cn kn) (spellIn (UserSchema cl) (UserRelation cn))
                          (spellIn (UserSchema pl) (UserRelation pn)) shape))))))))

||| An installation's cross-installation objects: its publications' source views (with its publisher role and published
||| schema), for the bundle's contracts it consumes (`contracts`, every contract of the bundle; this installation's
||| are those whose consumer it is) its import role, imports schema, offers and barrier views, and the foreign key of
||| each inclusion of its own into an import's key (`references`, the bundle's; this installation's those it consumes).
||| Each USAGE grant once. An installation that neither publishes nor imports has none.
export
publishedObjects : RootName -> CheckedSchema -> List DerivedSource -> List ImportContract -> List BundleReference -> Outcome (List (DbObject ev))
publishedObjects root s derived contracts references =
  let mine = filter (\k => contractConsumer k == root) contracts in
  andThen (traverseO (sourceOf root s derived) (declarations (envOf s) KPublication)) (\sources =>
  andThen (traverseO referenceOf (filter (\b => referenceConsumer b == root) references)) (\keys =>
  andThen (traverseO bindingsOf mine) (\bound =>
  let publisher = case sources of
        [] => []
        _ :: _ => [DbRole (publisherRoleObj root), DbSchema (spell (PublishedSchema root))] ++ concat sources
      importer = case mine of
        [] => []
        _ :: _ => [DbRole (importRoleObj root), DbSchema (spell (ImportsSchema root))] ++ concat bound
  in Done (onceEach (publisher ++ importer ++ keys)))))
