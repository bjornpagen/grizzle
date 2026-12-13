||| The catalogue's access proofs (architecture 2.12): the principals' views and every program proved for every
||| principal serving it. Endpoints are refused at their nodes by Check.Access in this cut, so no endpoint proof exists
||| to build; the program proofs are what a principal-specific endpoint will be bound to.
module Grizzle.Access.Endpoint

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Access.Views
import Grizzle.Access.Program

%default total

||| A program proved for one principal, at the program's own reference.
public export
record ProvedProgram (0 views : PolicyViews) where
  constructor MkProvedProgram
  principal : DeclPath
  ref : ProgramRef
  access : ProgramAccess views principal ref

||| An endpoint whose every program, in its routes' order, is proved for its principal. No constructor: Check.Access
||| refuses every endpoint in this cut, so no endpoint is proved and Emit.Http's routes are uninhabited until the
||| endpoint proof lands with the endpoint checker (a principal-specific endpoint binds the program proofs above).
export
data EndpointProof : (endpoint : DeclPath) -> (principal : DeclPath) -> (0 programs : List ProgramRef) -> Type where

||| Every app-callable tool of an MCP endpoint whose apps may only read serves a read. No constructor in this cut (no
||| endpoint is proved).
export
data AppsRead : (endpoint : DeclPath) -> Type where

||| What an MCP endpoint's apps may call.
public export
data McpApps : (endpoint : DeclPath) -> Type where
  AppsReadsOnly : (0 ok : AppsRead e) -> McpApps e
  AppsReadsAndWrites : McpApps e

||| Every proof the lowerings and emitters take. Built only by `proveAccess`.
export
record AccessProofs where
  constructor MkAccessProofs
  accessViews : PolicyViews
  programs : TotalMap DeclPath (List (ProvedProgram accessViews))

export
proofViews : AccessProofs -> PolicyViews
proofViews = accessViews

||| Every principal's proof of one program, by the program's path (one function per principal for a write).
public export
data ProofsOf : (0 views : PolicyViews) -> Type where
  ||| The program's proofs, one per principal serving it (none for a program no principal serves).
  ProvedFor : List (ProvedProgram views) -> ProofsOf views
  ||| The path names no program of the catalogue: the caller's bug (an ICE).
  NoSuchProgram : ProofsOf views

export
provedFor : (ap : AccessProofs) -> DeclPath -> ProofsOf ap.accessViews
provedFor ap path = case lookupMap path ap.programs of
  Found ps => ProvedFor ps
  Missing => NoSuchProgram

||| One program for every principal serving it.
proveProgram : CheckedSchema -> CheckedPolicies -> (views : PolicyViews) -> LogicalSet -> LogicalProgram ->
               Outcome (DeclPath, List (ProvedProgram views))
proveProgram cs cp views ls prog =
  mapOutcome (\ps => (programPath prog, ps))
    (gatherAll (\p => mapOutcome (MkProvedProgram p (refOf prog)) (proveFor cs cp views p prog)) (programPrincipals ls prog))

||| The access proofs of a whole catalogue: the views, then every program for every principal serving it, every
||| refusal gathered. A maintenance write of a stored relation is a write no principal's grant covers and this cut
||| does not prove: refused, so none runs unproved.
export
proveAccess : CheckedSchema -> CheckedPolicies -> ConstraintPlans -> StoragePlan -> LogicalSet -> Outcome AccessProofs
proveAccess cs cp _ sp ls =
  andThen (both (buildViews cp ls) (noMaintenance sp.maintenance)) $ \(views, _) =>
  mapOutcome (\proved => MkAccessProofs views (mapFromList proved))
    (gatherAll (proveProgram cs cp views ls) (logicalPrograms ls))
  where
    noMaintenance : List (DeclPath, m) -> Outcome ()
    noMaintenance [] = Done ()
    noMaintenance (_ :: _) =
      Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented "a stored relation's maintenance write (its access proof)")) [])
