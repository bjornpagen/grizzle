||| One installation checked whole: its description's schema obligations (Check.Schema), its policies (Check.Access)
||| and programs (Check.Program) side by side, their bindings, and its logical IR (Logical.Build), each run once. The
||| one value every later phase (generate, draft, plan) takes; nothing after it re-checks or re-scans the description.
module Grizzle.Check.Installation

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Codebook
import Grizzle.Desc.History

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
previousCodebook : History -> Codebook
previousCodebook Fresh = emptyCodebook
previousCodebook (Installed c) = c

||| Every refusal of the installation, or the installation checked, given its history. Policies, programs and the
||| codebook carried from the history are decided side by side, so no refusal of one hides another's; bindings and
||| the logical IR follow only when all three hold.
export
checkInstallation : History -> CompileInput -> Outcome CheckedInstallation
checkInstallation h i = andThen (checkSchema i) (\(s ** adm) =>
  let pol = checkPolicies s adm
      progs = admitPrograms s adm
      codes = nextCodebook (previousCodebook h) s
  in closeWith (gathered pol <+> gathered progs <+> gathered codes) $ case (pol, progs, codes) of
       (Done cp, Done ap, Done book) =>
         andThen (checkBindings adm cp ap) (\cb => andThen (buildLogical s cp ap cb) (\ls =>
           mapOutcome (\st => MkCheckedInstallation ls st book) (checkStamps (schemaOf ls))))
       _ => Internal (MkIce "Check.Installation: an installation refused with no refusal"))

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

||| A declaration's node, by kind and name, from the catalogue's slots.
export
installationDeclarationPath : CheckedInstallation -> DeclKind -> String -> Lookup JsonPath
installationDeclarationPath c k n = mapLookup declAt (lookupDecl (installationSchema c) k n)

||| Every clock of the installation with its one head (its head table's key types and stamp domain), each clock once.
export
installationClockHeads : (c : CheckedInstallation)
                      -> List (clk : Clock (installationSchema c) ** ClockHead (installationSchema c) clk)
installationClockHeads c = clockHeads c.stamps

||| Every stamped column of the installation, with its clock, key and source.
export
installationStamps : (c : CheckedInstallation) -> List (Stamped (installationSchema c))
installationStamps c = stampedColumns c.stamps

||| What an installation publishes to other installations, derived from its catalogue: no declaration kind of the
||| description (Desc.Ast) states a publication, so a checked installation publishes nothing, and its interface record
||| after a folder is none. An arm carrying publications lands with the declaration that states them.
public export
data Publications : CheckedInstallation -> Type where
  PublishesNothing : Publications i

||| The installation's publications, which migrate new's answer states as its interface after a folder.
export
installationPublishes : (i : CheckedInstallation) -> Publications i
installationPublishes _ = PublishesNothing
