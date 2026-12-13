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

||| A program's access proofs for one principal, sealed with what they prove: its constructors are this module's
||| alone, so no caller pairs a proof with a plan or report the proof did not produce (Lower.Write states the old
||| images' filters and the handoffs' read-back filters from the plan).
export
data ProgramAccess : (principal : DeclPath) -> ProgramRef -> Type where
  ReadAccess : (0 ok : ReadsWithin p path d) -> ReadReport -> ProgramAccess p (MkProgramRef path d)
  WatchAccess : (0 ok : StreamSafe p path d) -> ReadReport -> ProgramAccess p (MkProgramRef path d)
  WriteAccess : (0 within : WritesWithin p path d) -> (0 noEscalation : NoEscalation p path d) ->
                (0 cascades : CascadeWithin p path d) -> (0 readBacks : ReadBackWithin p path d) ->
                (0 counts : WriteCountSafe p path d) -> (0 channel : ErrorChannelWithin p path d) ->
                WritePlan -> List (ChannelEntry p) -> ProgramAccess p (MkProgramRef path d)

||| What a sealed proof carries, by the program's kind.
public export
data AccessPayload : (principal : DeclPath) -> Type where
  ReadPayload : ReadReport -> AccessPayload p
  WatchPayload : ReadReport -> AccessPayload p
  WritePayload : WritePlan -> List (ChannelEntry p) -> AccessPayload p

export
payloadOf : ProgramAccess p ref -> AccessPayload p
payloadOf (ReadAccess _ r) = ReadPayload r
payloadOf (WatchAccess _ r) = WatchPayload r
payloadOf (WriteAccess _ _ _ _ _ _ plan entries) = WritePayload plan entries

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

||| One program's decision for one principal, indexed by the program's own reference: a proof for this program, never
||| another's.
public export
data ProgramDecision : (principal : DeclPath) -> (0 ref : ProgramRef) -> Type where
  ProgramProved : ProgramAccess p ref -> ProgramDecision p ref
  ProgramRefused : RefusalKind -> ProgramDecision p ref
  ||| The engine's bug (an ICE): a principal without views, an ON CONFLICT key its relation lacks.
  ProgramInternal : String -> ProgramDecision p ref

refused : (principal : DeclPath) -> (program : DeclPath) -> Refusing -> ProgramDecision principal ref
refused principal program (ByAccess why) = ProgramRefused (AccessRefused principal program why)
refused _ _ (ByNotYet what) = ProgramRefused (NotImplemented what)
refused _ _ (ByUnknownPrincipal _) = ProgramInternal "a principal serving a program has no views"

||| Proves one program for one principal, every proof indexed by the program's own path and digest.
export
proveFor : CheckedSchema -> CheckedPolicies -> PolicyViews -> (principal : DeclPath) -> (prog : LogicalProgram) ->
           ProgramDecision principal (MkProgramRef (programPath prog) (programDigest prog))
proveFor cs cp views principal (ReadLogical ir) = case readsWithin cs views principal ir of
  ReadsProved ok report => ProgramProved (ReadAccess ok report)
  ReadsRefused why => refused principal (programPath (ReadLogical ir)) why
-- A watch's stream proofs (events for rows moving into or out of view, the fan-out over ACL changes) come with the
-- real module.
proveFor _ _ _ _ (WatchLogical _) = ProgramRefused (NotImplemented "a watch")
proveFor cs cp views principal (WriteLogical ir) = case writesWithin cs views principal ir of
  WritesRefused why => refused principal (programPath (WriteLogical ir)) why
  WritesProved w n c b k plan => case errorChannelWithin cs cp views principal ir of
    ChannelsRefused why => ProgramRefused (AccessRefused principal (programPath (WriteLogical ir)) why)
    ChannelsUnknownPrincipal => ProgramInternal "a principal serving a program has no views"
    ChannelsInternal why => ProgramInternal why
    ChannelsProved e entries => ProgramProved (WriteAccess w n c b k e plan entries)
