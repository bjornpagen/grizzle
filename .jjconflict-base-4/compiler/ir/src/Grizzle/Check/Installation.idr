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

%default total

||| An installation whose every check holds: built only by checkInstallation. Its logical set carries the one checked
||| catalogue, policies, programs and bindings it was built from, each held once.
export
record CheckedInstallation where
  constructor MkCheckedInstallation
  logical : LogicalSet

||| Every refusal of the installation, or the installation checked. Policies and programs are checked side by side,
||| so a refused policy never hides a refused program; bindings and the logical IR follow only when both hold.
export
checkInstallation : CompileInput -> Outcome CheckedInstallation
checkInstallation i = andThen (checkSchema i) (\(s ** adm) =>
  case (checkPolicies s adm, admitPrograms s adm) of
    (Done cp, Done ap) =>
      andThen (checkBindings adm cp ap) (\cb => mapOutcome MkCheckedInstallation (buildLogical s cp ap cb))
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
