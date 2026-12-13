||| A program's access proofs for one principal: a read or page (`ReadsWithin`), a watch (`StreamSafe`), a write or
||| load (`WritesWithin`, `NoEscalation`, `CascadeWithin`, `ReadBackWithin`, `WriteCountSafe`, `ErrorChannelWithin`),
||| each indexed by the principal, the program's path and the digest of the optimized IR it was proved over (the one
||| the lowered program carries).
module Grizzle.Access.Program

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Access.Views
import Grizzle.Access.ReadWrite
import Grizzle.Access.ErrorChannel

%default total

public export
record ProgramRef where
  constructor MkProgramRef
  path : DeclPath
  digest : Digest

||| A program's access proofs for one principal, by its kind.
public export
data ProgramAccess : (principal : DeclPath) -> ProgramRef -> Type where
  ReadAccess : (0 ok : ReadsWithin p path d) -> ReadReport -> ProgramAccess p (MkProgramRef path d)
  WatchAccess : (0 ok : StreamSafe p path d) -> ReadReport -> ProgramAccess p (MkProgramRef path d)
  WriteAccess : (0 within : WritesWithin p path d) -> (0 noEscalation : NoEscalation p path d) ->
                (0 cascades : CascadeWithin p path d) -> (0 readBacks : ReadBackWithin p path d) ->
                (0 counts : WriteCountSafe p path d) -> (0 channel : ErrorChannelWithin p path d) ->
                WritePlan -> List (ChannelEntry p) -> ProgramAccess p (MkProgramRef path d)

||| Whether a proved program writes.
export
writes : ProgramAccess p ref -> Bool
writes (ReadAccess _ _) = False
writes (WatchAccess _ _) = False
writes (WriteAccess _ _ _ _ _ _ _ _) = True

||| A program proved for one principal.
public export
record ProvedFor (principal : DeclPath) where
  constructor MkProvedFor
  ref : ProgramRef
  access : ProgramAccess principal ref

||| A program proved for some principal; lowering looks it up by the program's path.
public export
record ProvedProgram where
  constructor MkProvedProgram
  principal : DeclPath
  proved : ProvedFor principal

public export
data ProgramDecision : (principal : DeclPath) -> Type where
  ProgramProved : ProvedFor p -> ProgramDecision p
  ProgramRefused : RefusalKind -> ProgramDecision p
  ||| The principal has no views: the pipeline's bug (an ICE).
  ProgramInternal : String -> ProgramDecision p

decided : DeclPath -> DeclPath -> Refusing -> ProgramDecision p
decided principal path (ByAccess why) = ProgramRefused (AccessRefused principal path why)
decided _ _ (ByNotYet what) = ProgramRefused (NotImplemented what)
decided _ _ (ByUnknownPrincipal _) = ProgramInternal "a principal serving a program has no views"

||| Proves one program for one principal, every proof indexed by the program's own path and digest.
export
proveFor : CheckedSchema -> CheckedPolicies -> PolicyViews -> (principal : DeclPath) -> LogicalProgram ->
           ProgramDecision principal
proveFor cs cp views principal prog = case prog of
  ReadLogical ir => case readsWithin cs views principal ir of
    ReadsProved ok report => ProgramProved (MkProvedFor (MkProgramRef _ _) (ReadAccess ok report))
    ReadsRefused why => decided principal (programPath prog) why
  -- A watch's stream proofs (events for rows moving into or out of view, the fan-out over ACL changes) come with the
  -- real module.
  WatchLogical _ => ProgramRefused (NotImplemented "a watch")
  WriteLogical ir => case writesWithin cs views principal ir of
    WritesRefused why => decided principal (programPath prog) why
    WritesProved w n c b k plan => case errorChannelWithin cs cp views principal ir of
      ChannelsRefused why => ProgramRefused (AccessRefused principal (programPath prog) why)
      ChannelsUnknownPrincipal => ProgramInternal "a principal serving a program has no views"
      ChannelsProved e entries => ProgramProved (MkProvedFor (MkProgramRef _ _) (WriteAccess w n c b k e plan entries))
