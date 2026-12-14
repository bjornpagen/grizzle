||| One installation checked whole: its description's schema obligations (Check.Schema), its policies (Check.Access)
||| and programs (Check.Program) side by side, their bindings, and its logical IR (Logical.Build), each run once. The
||| one value every later phase (generate, draft, plan) takes; nothing after it re-checks or re-scans the description.
module Grizzle.Check.Installation

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Codebook
import Grizzle.Desc.History
import Grizzle.Check.Catalogue
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface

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

||| Every refusal of the installation, or the installation checked, given its history. Policies, programs and the
||| codebook carried from the history are decided side by side, so no refusal of one hides another's; bindings and
||| the logical IR follow only when all three hold.
export
checkInstallation : (0 pg : Pg19Assumed) -> History Codebook -> CompileInput -> Outcome CheckedInstallation
checkInstallation pg h i = andThen (checkSchema pg i) (\(s ** adm) =>
  let pol = checkPolicies s adm
      progs = admitPrograms s adm
      codes = nextCodebook (previousCodebook h) s
  in andThen (both pol (both progs codes)) (\(cp, (ap, book)) =>
       andThen (checkBindings adm cp ap) (\cb => andThen (buildLogical s cp ap cb) (\ls =>
         mapOutcome (\st => MkCheckedInstallation ls st book) (checkStamps (schemaOf ls))))))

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

||| What an installation publishes to other installations, derived from its catalogue's publications: each publication
||| offered to each of its recipients, as one PublishedRelation named by the publication's qualified name, carrying the
||| projected heading, the projected keys and the definition's digest. No publication, nothing published.
public export
data Publications : CheckedInstallation -> Type where
  PublishesNothing : Publications i
  Publishes : NonEmpty PublishedRelation -> Publications i

||| The installation's publications, which migrate new's answer states as its interface after a folder and the bundle
||| check resolves each reader's import against. A projection whose heading or keys do not rebuild is an internal error:
||| the catalogue admitted it over its relation's own ascending heading.
export
installationPublishes : (i : CheckedInstallation) -> Outcome (Publications i)
installationPublishes i =
  let s = installationSchema i in
  mapOutcome (\ps => case concat ps of { [] => PublishesNothing; (x :: xs) => Publishes (MkNonEmpty x xs) })
    (gatherAll (offered s) (publications s))
  where
    position : List Attribute -> Attribute -> Lookup Nat
    position as x = go 0 as
      where
        go : Nat -> List Attribute -> Lookup Nat
        go _ [] = Missing
        go k (a :: rest) = if a.attributeName == x.attributeName then Found k else go (S k) rest

    keyAt : List Attribute -> NonEmpty Attribute -> Lookup (NonEmpty Nat)
    keyAt as (MkNonEmpty k ks) = case (position as k, keyRest ks) of
        (Found x, Found xs) => Found (MkNonEmpty x xs)
        _ => Missing
      where
        keyRest : List Attribute -> Lookup (List Nat)
        keyRest [] = Found []
        keyRest (n :: rest) = case (position as n, keyRest rest) of
          (Found x, Found xs) => Found (x :: xs)
          _ => Missing

    offered : (s : CheckedSchema) -> Decl s DeclPublication -> Outcome (List PublishedRelation)
    offered s p =
      let q = declName p
          cols = publicationColumns p in
      case mkHeading q (map (\c => MkAttribute (columnName c) (columnType c)) (neToList cols)) of
        AttributeTwice _ => Internal (MkIce InCheckCatalogue (TwoWhereOne TwiceAttribute (SubjectDecl (declPath p))))
        HeadingOk hd =>
          let keys = neMap (\k => keyAt (attributes hd) (neMap (\c => MkAttribute (columnName c) (columnType c)) k)) (publicationKeys p) in
          case allFound keys of
            Missing => Internal (MkIce InCheckCatalogue (PastItsEnd MKey (SubjectDecl (declPath p))))
            Found ks => Done (map (\(r, u) => Publish r u (publicationDefinition p) (MkRelRef q hd ks))
                                  (neToList (publicationRecipients p)))
      where
        allFound : NonEmpty (Lookup a) -> Lookup (NonEmpty a)
        allFound (MkNonEmpty (Found x) rest) = case foundRest rest of { Found xs => Found (MkNonEmpty x xs); Missing => Missing }
          where
            foundRest : List (Lookup a) -> Lookup (List a)
            foundRest [] = Found []
            foundRest (Found y :: ys) = case foundRest ys of { Found zs => Found (y :: zs); Missing => Missing }
            foundRest (Missing :: _) = Missing
        allFound (MkNonEmpty Missing _) = Missing
