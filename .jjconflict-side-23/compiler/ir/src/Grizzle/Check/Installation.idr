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

%default total

||| An installation whose every check holds: built only by checkInstallation. Its logical set carries the one checked
||| catalogue, policies, programs and bindings it was built from, each held once; its stamps are that catalogue's,
||| decided once (Check.Schema.Stamp.checkStamps), each clock with its one head.
export
record CheckedInstallation where
  constructor MkCheckedInstallation
  logical : LogicalSet
  stamps : CheckedStamps (schemaOf logical)

||| Every refusal of the installation, or the installation checked. Policies and programs are checked side by side,
||| so a refused policy never hides a refused program; bindings and the logical IR follow only when both hold.
export
checkInstallation : CompileInput -> Outcome CheckedInstallation
checkInstallation i = andThen (checkSchema i) (\(s ** adm) =>
  case (checkPolicies s adm, admitPrograms s adm) of
    (Done cp, Done ap) =>
      andThen (checkBindings adm cp ap) (\cb => andThen (buildLogical s cp ap cb) (\ls =>
        mapOutcome (MkCheckedInstallation ls) (checkStamps (schemaOf ls))))
    (Internal ice, _) => Internal ice
    (_, Internal ice) => Internal ice
    (Refused a, Refused b) => Refused (a <+> b)
    (Refused a, Done _) => Refused a
    (Done _, Refused b) => Refused b)

export
installationSchema : CheckedInstallation -> CheckedSchema
installationSchema c = schemaOf c.logical

export
installationLogical : CheckedInstallation -> LogicalSet
installationLogical = (.logical)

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
