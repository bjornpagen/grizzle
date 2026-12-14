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

%default total

||| An installation whose every check holds: built only by checkInstallation. Its logical set carries the one checked
||| catalogue, policies, programs and bindings it was built from, each held once; its stamps are that catalogue's,
||| decided once (Check.Schema.Stamp.checkStamps), each clock with its one head; its codebook is the installation's
||| codes carried to this version (Check.Codebook.nextCodebook over its history's), decided once.
export
record CheckedInstallation where
  constructor MkCheckedInstallation
  logical : LogicalSet
  stamps : CheckedStamps (schemaOf logical)
  codebook : Codebook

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
      if probeIndexFits (keyLimits pg) refs (map (.type) (neToList hd)) then RowFits else RowTooWide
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

||| Every refusal of the installation, or the installation checked, given its history. Policies, programs and the
||| codebook carried from the history are decided side by side, so no refusal of one hides another's; bindings and
||| the logical IR follow only when all three hold. Each admission pass's refusal is carried back to the
||| author's node (Catalogue.admitted: the check reads the description its erasures expanded).
export
checkInstallation : (0 pg : Pg19Assumed) -> History Codebook -> DenNodes -> CompileInput -> Outcome CheckedInstallation
checkInstallation pg h dens i = andThen (checkSchema pg i) (\(s ** adm) =>
  let pol = admitted adm (checkPolicies s adm)
      codes = nextCodebook (previousCodebook h) s
  in andThen (admitted adm (planStorage pg i.description s adm)) (\(rels, sp) =>
     andThen (both pol (both (admitted adm (admitPrograms s dens adm sp)) codes)) (\(cp, (ap, book)) =>
       andThen (admitted adm (checkBindings adm cp ap)) (\cb => andThen (admitted adm (buildLogical s adm rels sp cp ap cb)) (\ls =>
         mapOutcome (\st => MkCheckedInstallation ls st book) (checkStamps (schemaOf ls)))))))

export
installationSchema : CheckedInstallation -> CheckedSchema
installationSchema c = schemaOf c.logical

export
installationLogical : CheckedInstallation -> LogicalSet
installationLogical = (.logical)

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
