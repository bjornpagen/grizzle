||| The whole interface of one installation in the exact bundle that checked its grants.
module Grizzle.Check.Dependencies

import Grizzle.Base.Prelude
import Grizzle.Ice
import Grizzle.Types
import Grizzle.Name
import Grizzle.Desc.Interface
import Grizzle.Check.Published

%default total

owner : CheckedBundle -> RootName -> Lookup TargetCatalog
owner b r = findFirst (\c => catalogPublisher c == r) (bundleCatalogs b)

imports : CheckedBundle -> RootName -> List ReadDependency
imports b r = concatMap contractReads (filter (\k => contractConsumer k == r) (bundleContracts b))

||| Absence and a checked owner with no publications are distinct. Both lists are tied to the same bundle.
export
record Dependencies (0 b : CheckedBundle) (0 r : RootName) where
  constructor Resolved
  offers : List PublishedRelation
  demands : List ReadDependency
  0 source : TargetCatalog
  0 present : owner b r = Found source
  0 allOffers : offers = catalogOffers source
  0 allReads : demands = imports b r

export
dependencies : (b : CheckedBundle) -> (r : RootName) -> Either Ice (Dependencies b r)
dependencies b r with (owner b r) proof found
  _ | Missing = Left (MkIce InCheckPublished (Missed (LookupMember MInstallation WholeInstallation)))
  _ | Found c = Right (Resolved (catalogOffers c) (imports b r) c found Refl Refl)

export
publicationsOf : Dependencies b r -> List PublishedRelation
publicationsOf = (.offers)

export
requirementsOf : Dependencies b r -> List ReadDependency
requirementsOf = (.demands)
