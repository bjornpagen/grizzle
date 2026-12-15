||| One installation checked whole: its description's schema obligations (Check.Schema), its policies (Check.Access)
||| and programs (Check.Program) side by side, their bindings, and its logical IR (Logical.Build), each run once. The
||| one value every later phase (generate, draft, plan) takes; nothing after it re-checks or re-scans the description.
module Grizzle.Check.Installation

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import public Grizzle.Logical.Arm
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Codebook
import Grizzle.Desc.History
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Catalogue
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Check.Schema.KeySize
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Input
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Check.Watch
import Grizzle.Logical.Program
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Check.Watch
import Grizzle.Logical.Program
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Check.Watch
import Grizzle.Logical.Program
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| An installation whose every check holds: built only by checkInstallation. Its logical set carries the one checked
||| catalogue, policies, programs and bindings it was built from, each held once; its stamps are that catalogue's,
||| decided once (Check.Schema.Stamp.checkStamps), each clock with its one head; its codebook is the installation's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| codes carried to this version (Check.Codebook.nextCodebook over its history's), decided once.
=======
||| codes carried to this version (Check.Codebook.nextCodebook over its history's), decided once; its watches are its
||| catalogue's, each checked once over the read its query built (Check.Watch.checkWatch), the closed set every change
||| table and every write's appends derive from.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| codes carried to this version (Check.Codebook.nextCodebook over its history's), decided once; its watches are its
||| catalogue's, each checked once over the read its query built (Check.Watch.checkWatch), the closed set every change
||| table and every write's appends derive from.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| codes carried to this version (Check.Codebook.nextCodebook over its history's), decided once; its watches are its
||| catalogue's, each checked once over the read its query built (Check.Watch.checkWatch), the closed set every change
||| table and every write's appends derive from.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record CheckedInstallation where
  constructor MkCheckedInstallation
  logical : LogicalSet
  stamps : CheckedStamps (schemaOf logical)
  codebook : Codebook
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  checkedWatches : List (WatchProgram (schemaOf logical))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  checkedWatches : List (WatchProgram (schemaOf logical))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  checkedWatches : List (WatchProgram (schemaOf logical))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The codebook an installation's history holds: none yet for a fresh one, its committed snapshot's once installed.
previousCodebook : History Codebook -> Codebook
previousCodebook Fresh = emptyCodebook
previousCodebook (Installed c) = c

||| Whether a derived relation's whole row fits one btree entry (Check.Schema.KeySize's sizing of its declared heading's
||| types), as a table keyed by its whole row must.
rowFitOf : (0 pg : Pg19Assumed) -> SemanticDesc -> QualName -> RowFit
rowFitOf pg d q =
  let layers = neToList (layerList d)
      refs = concatMap (.refinements) layers in
  case concatMap (\l => if l.name.text == q.schema.schemaText then filter (\r => r.name.text == q.name) l.relations else []) layers of
    (MkRelation _ (DefinitionDerived _ hd _ _) :: _) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      if probeIndexFits (keyLimits pg) refs (map (.type) (neToList hd)) then RowFits else RowTooWide
=======
      if probeIndexFits (keyLimits pg) (MkKeyTypes refs (concatMap (.sums) layers)) (map (.type) (neToList hd)) then RowFits else RowTooWide
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      if probeIndexFits (keyLimits pg) (MkKeyTypes refs (concatMap (.sums) layers)) (map (.type) (neToList hd)) then RowFits else RowTooWide
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      if probeIndexFits (keyLimits pg) (MkKeyTypes refs (concatMap (.sums) layers)) (map (.type) (neToList hd)) then RowFits else RowTooWide
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => RowTooWide

||| A checked schema's relations in logical IR and its one storage plan (Analysis.Storage), decided before any program is
||| checked: each derived definition built first, reading every derived relation through its definition (it reads no
||| program), then the decision over them and the programs' descriptions, then the relations again, each definition
||| reading a stored relation as its table.
export
planStorage : (0 pg : Pg19Assumed) -> SemanticDesc -> (s : CheckedSchema) -> Admission s
           -> Outcome (List (RelationIR s), StoragePlan)
planStorage pg d s adm =
  andThen (buildRelations s adm nothingStored) (\unstored =>
  andThen (decideStorage s adm (rowFitOf pg d) (derivedDefinitions unstored)) (\sp =>
    mapOutcome (\rels => (rels, sp)) (buildRelations s adm sp)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Every refusal of the installation, or the installation checked, given its history. Policies, programs and the
||| codebook carried from the history are decided side by side, so no refusal of one hides another's; bindings and
||| the logical IR follow only when all three hold.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The installation's declared functions' volatility by name, as a watch's plan calls them (Check.Watch).
volatilityOf : (s : CheckedSchema) -> Admission s -> FunctionVolatility
volatilityOf s adm f =
  findFirst (\d => (snd (functionNode adm d)).name.text == f) (declarations (envOf s) KFunction)
    `bindLookup` (\d => Found (snd (functionNode adm d)).volatility)
  where
    bindLookup : Lookup a -> (a -> Lookup b) -> Lookup b
    bindLookup (Found x) k = k x
    bindLookup Missing _ = Missing

||| Every watch of the installation, each checked over the read its query built, every refusal gathered.
checkWatches : (ls : LogicalSet) -> FunctionVolatility -> Outcome (List (WatchProgram (schemaOf ls)))
checkWatches ls vol = gatherAll one (declarations (envOf (schemaOf ls)) KWatch)
  where
    readOf : DeclPath -> List (LogicalProgram (SetRoster ls)) -> Lookup (ReadIR (SetRoster ls))
    readOf _ [] = Missing
    readOf p (ReadLogical r :: rest) = if readPath r == p then Found r else readOf p rest
    readOf p (WriteLogical _ :: rest) = readOf p rest

    one : Decl (envOf (schemaOf ls)) KWatch -> Outcome (WatchProgram (schemaOf ls))
    one w =
      let q = declPath (envOf (schemaOf ls)) (watchQuery (schemaOf ls) w) in
      case readOf q (logicalPrograms ls) of
        Found r => checkWatch (schemaOf ls) vol w r
        Missing => Internal (MkIce InCheckWatch (Missed (LookupDecl q)))

||| Each change table's key, (transaction, route columns...), fits one btree entry (Check.Schema.KeySize), or the
||| refusals of every watch whose scan binds a column of its relation: a route column whose values no key can hold (a
||| text of no byte bound, a float, an entry past PostgreSQL's limit) is UnrepresentableKey at the watch, as the key it
||| would need is at a relation. The transaction is sized as an int8 (xid8's width and alignment).
changeKeysFit : (0 pg : Pg19Assumed) -> SemanticDesc -> (s : CheckedSchema) -> List (WatchProgram s) -> Outcome ()
changeKeysFit pg d s ws =
  case concatMap refusalsOf (watchedRelations ws) of
    [] => Done ()
    (r :: rs) => Refused (MkNonEmpty r rs)
  where
    keyTypes : KeyTypes
    keyTypes = MkKeyTypes (concatMap (.refinements) (neToList (layerList d))) (concatMap (.sums) (neToList (layerList d)))

    -- a watched column's type as the description states it, read by the column's own checked name
    attributeType : (r : Decl (envOf s) KRelation) -> Column s r -> Lookup TypeDesc
    attributeType r c =
      let q = declName (envOf s) r in
      case concatMap (\l => if l.name.text == q.schema.schemaText then filter (\x => x.name.text == q.name) l.relations else []) (neToList (layerList d)) of
        (MkRelation _ (DefinitionBase _ _ as) :: _) => case findFirst (\x => x.name.text == userNameText (columnName s c)) (neToList as) of
          Found x => Found x.type
          Missing => Missing
        _ => Missing

    binds : (r : Decl (envOf s) KRelation) -> WatchProgram s -> Bool
    binds r w = case watchFootprint w of
      ClosedRowsOnly => False
      Scans ss => any (\(MkScan r' rt) => r == r' && case rt of { Whole => False; Bound _ => True }) (neToList ss)

    refusalsOf : ChangeRelation s -> List Refusal
    refusalsOf (MkChangeRelation r cols) =
      let q = declName (envOf s) r
          key = MkNonEmpty (fixedText XactColumn, Found (TypeScalar ScalarInt8))
                  (map (\c => (userNameText (columnName s c), attributeType r c)) cols) in
      concatMap (\w => if binds r w then keyRefusals (keyLimits pg) keyTypes q (declAt (envOf s) (watchDecl w)) key else []) ws

||| Every refusal of the installation, or the installation checked, given its history. Policies, programs and the
||| codebook carried from the history are decided side by side, so no refusal of one hides another's; bindings and
||| the logical IR follow only when all three hold, and its watches over the logical IR.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
checkInstallation : (0 pg : Pg19Assumed) -> History Codebook -> DenNodes -> CompileInput -> Outcome CheckedInstallation
checkInstallation pg h dens i = andThen (checkSchema pg i) (\(s ** adm) =>
  let pol = checkPolicies s adm
      codes = nextCodebook (previousCodebook h) s
  in andThen (planStorage pg i.description s adm) (\(rels, sp) =>
     andThen (both pol (both (admitPrograms s dens adm sp) codes)) (\(cp, (ap, book)) =>
       andThen (checkBindings adm cp ap) (\cb => andThen (buildLogical s adm rels sp cp ap cb) (\ls =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         mapOutcome (\st => MkCheckedInstallation ls st book) (checkStamps (schemaOf ls)))))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         andThen (checkWatches ls (volatilityOf s adm)) (\ws =>
         andThen (changeKeysFit pg i.description (schemaOf ls) ws) (\() =>
         mapOutcome (\st => MkCheckedInstallation ls st book ws) (checkStamps (schemaOf ls)))))))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
installationSchema : CheckedInstallation -> CheckedSchema
installationSchema c = schemaOf c.logical

export
installationLogical : CheckedInstallation -> LogicalSet
installationLogical = (.logical)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The installation's watches, each checked once.
export
installationWatches : (c : CheckedInstallation) -> List (WatchProgram (schemaOf (installationLogical c)))
installationWatches c = c.checkedWatches

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The installation's codebook: its history's codes carried to this version, each enumeration's live labels and retired
||| codes, the one every literal, domain CHECK and wire codec reads.
export
installationCodebook : CheckedInstallation -> Codebook
installationCodebook = (.codebook)

||| Every clock of the installation with its one head (its head table's key types and stamp domain), each clock once.
export
installationClockHeads : (c : CheckedInstallation)
                      -> List (clk : Clock (installationSchema c) ** ClockHead (installationSchema c) clk)
installationClockHeads c = clockHeads c.stamps

||| Every stamped column of the installation, with its clock, key and source.
export
installationStamps : (c : CheckedInstallation) -> List (Stamped (installationSchema c))
installationStamps c = stampedColumns c.stamps

||| What an installation publishes to other installations, derived from its catalogue's publications: each publication
||| offered to each of its recipients, as one PublishedRelation named by the publication's qualified name, carrying the
||| projected heading, the projected keys and the definition's digest. No publication, nothing published.
public export
data Publications : CheckedInstallation -> Type where
  PublishesNothing : Publications i
  Publishes : NonEmpty PublishedRelation -> Publications i

||| The installation's publications, which migrate new's answer states as its interface after a folder and the bundle
||| check resolves each reader's import against. Every recipient gets the same checked projection.
export
installationPublishes : (i : CheckedInstallation) -> Outcome (Publications i)
installationPublishes i =
  case concatMap (offered (installationSchema i)) (declarations (envOf (installationSchema i)) KPublication) of
    [] => Done PublishesNothing
    (x :: xs) => Done (Publishes (MkNonEmpty x xs))
  where
    offered : (s : CheckedSchema) -> Decl (envOf s) KPublication -> List PublishedRelation
    offered s p = case publicationRef s p of
      (hd ** MkRelRef q _ keys _) =>
        let ref = MkPublishedRef q (publishedColumns (spellerOf (rosterNames (envOf s))) (typePin s) hd) keys in
        map (\(r, u) => Publish r u (publicationDefinition s p) ref) (neToList (publicationRecipients s p))
