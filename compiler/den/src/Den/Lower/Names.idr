||| Den.Lower.Names: every name den mints for a flow, as closed sums. A name is the flow's stem followed by one word
||| of a sum, so a name is never spelt by string concatenation at a use site: the lowering and the programs name a
||| relation, an enumeration, a constraint or a program by its constructor, and `mint` is the one site that spells it.
|||
||| The census is by construction: within a namespace the words are distinct (`relationWordsDistinct` and the others,
||| proved by `Refl` over the whole sum, so a new constructor whose word repeats one fails to compile), and stems are
||| pairwise prefix-free (Den.Check's `DistinctStems`), so two names den mints in one namespace are equal only when
||| their flow and constructor are. A name past PostgreSQL's 63 bytes is refused at the flow (`NameTooLong`).
module Den.Lower.Names

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Types

%default total

||| den's relations of a flow's attempts (slice 1): a root's record, its tasks, each task's claims, each claim's one
||| end, a task's one result, the next attempt an end that is not a result queues, and a task's spent ends counted
||| (derived, the retry ladder's input). Relations and programs share
||| the namespace `ProgramsAndRelations`, so relation words are nouns and program words are verbs.
public export
data DenRelation = RRoot | RTask | RClaim | RAttemptEnd | RResult | RRequeue | RSpent | RAdmission | RPending | RScope | RMember

public export
denRelations : List DenRelation
denRelations = [RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue, RSpent, RAdmission, RPending, RScope, RMember]

public export
relationWord : DenRelation -> String
relationWord RRoot = "Root"
relationWord RTask = "Task"
relationWord RClaim = "Claim"
relationWord RAttemptEnd = "AttemptEnd"
relationWord RResult = "Result"
relationWord RRequeue = "Requeue"
relationWord RSpent = "Spent"
relationWord RAdmission = "Admission"
relationWord RPending = "Pending"
relationWord RScope = "Scope"
relationWord RMember = "Member"

||| den's enumerated types of a flow: its task kinds, its root kinds, and how an attempt ended.
public export
data DenEnumeration = ETaskKind | ERootKind | EHow | EAdmission | EScopeKind

public export
denEnumerations : List DenEnumeration
denEnumerations = [ETaskKind, ERootKind, EHow, EAdmission, EScopeKind]

public export
enumerationWord : DenEnumeration -> String
enumerationWord ETaskKind = "TaskKind"
enumerationWord ERootKind = "RootKind"
enumerationWord EHow = "How"
enumerationWord EAdmission = "AdmissionOutcome"
enumerationWord EScopeKind = "ScopeKind"

||| den's named constraints of a flow's attempts. Each is named so a program can classify the one it raised by name
||| (Den.Lower.Schema's `conflicts`), never by the relation it stands on.
public export
data DenConstraint
  = CTaskOfRoot | CClaimOfTask | CClaimAfterEnd | CClaimLease | CEndOfClaim | CResultOfEnd | CRequeueOfEnd
  | CRequeueNext | CRootAdmitted | CScopeOfRoot | CScopeParent | CScopeFinish | CMemberOfTask | CMemberOfScope | CResultKind

public export
denConstraints : List DenConstraint
denConstraints =
  [ CTaskOfRoot, CClaimOfTask, CClaimAfterEnd, CClaimLease, CEndOfClaim, CResultOfEnd, CRequeueOfEnd, CRequeueNext
  , CRootAdmitted, CScopeOfRoot, CScopeParent, CScopeFinish, CMemberOfTask, CMemberOfScope, CResultKind ]

public export
constraintWord : DenConstraint -> String
constraintWord CTaskOfRoot = "TaskOfRoot"
constraintWord CClaimOfTask = "ClaimOfTask"
constraintWord CClaimAfterEnd = "ClaimAfterEnd"
constraintWord CClaimLease = "ClaimLease"
constraintWord CEndOfClaim = "EndOfClaim"
constraintWord CResultOfEnd = "ResultOfEnd"
constraintWord CRequeueOfEnd = "RequeueOfEnd"
constraintWord CRequeueNext = "RequeueNext"
constraintWord CRootAdmitted = "RootAdmitted"
constraintWord CScopeOfRoot = "ScopeOfRoot"
constraintWord CScopeParent = "ScopeParent"
constraintWord CScopeFinish = "ScopeFinish"
constraintWord CMemberOfTask = "MemberOfTask"
constraintWord CMemberOfScope = "MemberOfScope"
constraintWord CResultKind = "ResultKind"

||| den's fixed programs of a flow: claim a task's next attempt, fail the claimed attempt, requeue it: spent (due at
||| the retry ladder's rung), or transient, later or fenced (due after the delay asked); lapse an attempt whose lease
||| ran out; admit pending requests; and spawn each root's finish once nothing of it is unfinished. A done end is each
||| task kind's own commit (`<stem>Commit<Kind>[<Tag>]`, Programs), which records its output and spawns its edges.
public export
data DenProgram = PClaim | PFail | PSpend | PRequeue | PLapse | PAdmit | PFinish

public export
denPrograms : List DenProgram
denPrograms = [PClaim, PFail, PSpend, PRequeue, PLapse, PAdmit, PFinish]

public export
programWord : DenProgram -> String
programWord PClaim = "ClaimAttempt"
programWord PFail = "FailAttempt"
programWord PSpend = "SpendAttempt"
programWord PRequeue = "RequeueAttempt"
programWord PLapse = "LapseAttempt"
programWord PAdmit = "AdmitRoots"
programWord PFinish = "FinishScopes"

||| Every word of a list distinct, ignoring case, as PostgreSQL compares an unquoted identifier.
||| A word as PostgreSQL compares an unquoted identifier: ASCII letters in lower case.
public export
caseless : String -> String
caseless s = pack (map toLower (unpack s))

public export
distinctWords : List String -> Bool
distinctWords [] = True
distinctWords (w :: ws) = if occurs ws then False else distinctWords ws
  where
    occurs : List String -> Bool
    occurs [] = False
    occurs (v :: vs) = if caseless v == caseless w then True else occurs vs

-- Each census list holds every constructor of its sum: the match is total, so a new constructor fails to compile
-- until it joins its list, and so its word joins the distinctness proofs below.
export
inRelations : (r : DenRelation) -> Elem r Names.denRelations
inRelations RRoot = Here
inRelations RTask = There Here
inRelations RClaim = There (There Here)
inRelations RAttemptEnd = There (There (There Here))
inRelations RResult = There (There (There (There Here)))
inRelations RRequeue = There (There (There (There (There Here))))
inRelations RSpent = There (There (There (There (There (There Here)))))
inRelations RAdmission = There (There (There (There (There (There (There Here))))))
inRelations RPending = There (There (There (There (There (There (There (There Here)))))))
inRelations RScope = There (There (There (There (There (There (There (There (There Here))))))))
inRelations RMember = There (There (There (There (There (There (There (There (There (There Here)))))))))

export
inEnumerations : (e : DenEnumeration) -> Elem e Names.denEnumerations
inEnumerations ETaskKind = Here
inEnumerations ERootKind = There Here
inEnumerations EHow = There (There Here)
inEnumerations EAdmission = There (There (There Here))
inEnumerations EScopeKind = There (There (There (There Here)))

export
inConstraints : (c : DenConstraint) -> Elem c Names.denConstraints
inConstraints CTaskOfRoot = Here
inConstraints CClaimOfTask = There Here
inConstraints CClaimAfterEnd = There (There Here)
inConstraints CClaimLease = There (There (There Here))
inConstraints CEndOfClaim = There (There (There (There Here)))
inConstraints CResultOfEnd = There (There (There (There (There Here))))
inConstraints CRequeueOfEnd = There (There (There (There (There (There Here)))))
inConstraints CRequeueNext = There (There (There (There (There (There (There Here))))))
inConstraints CRootAdmitted = There (There (There (There (There (There (There (There Here)))))))
inConstraints CScopeOfRoot = There (There (There (There (There (There (There (There (There Here))))))))
inConstraints CScopeParent = There (There (There (There (There (There (There (There (There (There Here)))))))))
inConstraints CScopeFinish = There (There (There (There (There (There (There (There (There (There (There Here))))))))))
inConstraints CMemberOfTask = There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))
inConstraints CMemberOfScope = There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))
inConstraints CResultKind = There (There (There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))))

export
inPrograms : (p : DenProgram) -> Elem p Names.denPrograms
inPrograms PClaim = Here
inPrograms PFail = There Here
inPrograms PSpend = There (There Here)
inPrograms PRequeue = There (There (There Here))
inPrograms PLapse = There (There (There (There Here)))
inPrograms PAdmit = There (There (There (There (There Here))))
inPrograms PFinish = There (There (There (There (There (There Here)))))

-- The census: relations and programs share a namespace, so their words together are distinct.
export
relationAndProgramWordsDistinct : Names.distinctWords (map Names.relationWord Names.denRelations ++ map Names.programWord Names.denPrograms) = True
relationAndProgramWordsDistinct = Refl

export
enumerationWordsDistinct : Names.distinctWords (map Names.enumerationWord Names.denEnumerations) = True
enumerationWordsDistinct = Refl

export
constraintWordsDistinct : Names.distinctWords (map Names.constraintWord Names.denConstraints) = True
constraintWordsDistinct = Refl

||| The lock group of every root's graph, one per installation (not under a stem): keyed by the root, written once a
||| key (a retired root's graph never recurs).
public export
rootLockGroup : Name
rootLockGroup = MkName "DenRoot" Refl

||| PostgreSQL's longest identifier, NAMEDATALEN - 1 bytes.
nameBytes : Nat
nameBytes = 63

||| A flow's name for a word: its stem, then the word. A name past 63 bytes is refused at the flow's node; a minted
||| name is never empty (a stem is a `Name`), so `EmptyName` is the engine's own fault.
mint : (at : JsonPath) -> (stem : Name) -> (word : String) -> Outcome Name
mint at stem w =
  let text = stem.text ++ w in
  if utf8Length text > nameBytes then Refused (MkNonEmpty (MkRefusal (InDescription at) (NameTooLong text)) [])
  else case mkName text of
    IsName n => Done n
    EmptyName => Internal (MkIce ("den minted an empty name from the stem " ++ stem.text))

||| Every name of one flow, minted once (`mintNames`, its one maker: the constructor is private), so the lowering and
||| its programs read them and never spell one.
export
record FlowNames where
  constructor MkFlowNames
  relationOf  : DenRelation -> Name
  enumerationOf: DenEnumeration -> Name
  constraintOf: DenConstraint -> Name
  programOf   : DenProgram -> Name

-- Each sum's names, minted one by one and handed out by a total match on the constructor, so no lookup can miss.

relationNames : JsonPath -> Name -> Outcome (DenRelation -> Name)
relationNames at s =
  let m = \r => mint at s (relationWord r) in
  both (both (m RRoot) (m RTask)) (both (both (m RClaim) (m RAttemptEnd)) (both (m RResult) (both (m RRequeue) (both (m RSpent) (both (m RAdmission) (both (m RPending) (both (m RScope) (m RMember))))))))
  `andThen` \((a, b), ((c, d), (e, (f, (g, (h, (i, (j, k)))))))) => Done (\r => case r of
    RRoot => a; RTask => b; RClaim => c; RAttemptEnd => d; RResult => e; RRequeue => f; RSpent => g; RAdmission => h
    RPending => i; RScope => j; RMember => k)

enumerationNames : JsonPath -> Name -> Outcome (DenEnumeration -> Name)
enumerationNames at s =
  let m = \e => mint at s (enumerationWord e) in
  both (m ETaskKind) (both (m ERootKind) (both (m EHow) (both (m EAdmission) (m EScopeKind))))
  `andThen` \(a, (b, (c, (d, x)))) => Done (\e => case e of
    ETaskKind => a; ERootKind => b; EHow => c; EAdmission => d; EScopeKind => x)

constraintNames : JsonPath -> Name -> Outcome (DenConstraint -> Name)
constraintNames at s =
  let m = \c => mint at s (constraintWord c) in
  both (both (both (m CTaskOfRoot) (m CClaimOfTask)) (both (m CClaimAfterEnd) (m CClaimLease)))
       (both (both (m CEndOfClaim) (m CResultOfEnd)) (both (m CRequeueOfEnd) (both (m CRequeueNext) (both (m CRootAdmitted)
         (both (both (m CScopeOfRoot) (m CScopeParent)) (both (m CScopeFinish) (both (m CMemberOfTask) (both (m CMemberOfScope) (m CResultKind)))))))))
  `andThen` \(((a, b), (c, d)), ((e, f), (g, (h, (i, ((j, l), (n, (o, (q, r))))))))) => Done (\k => case k of
    CTaskOfRoot => a; CClaimOfTask => b; CClaimAfterEnd => c; CClaimLease => d; CEndOfClaim => e
    CResultOfEnd => f; CRequeueOfEnd => g; CRequeueNext => h; CRootAdmitted => i
    CScopeOfRoot => j; CScopeParent => l; CScopeFinish => n; CMemberOfTask => o; CMemberOfScope => q
    CResultKind => r)

programNames : JsonPath -> Name -> Outcome (DenProgram -> Name)
programNames at s =
  let m = \p => mint at s (programWord p) in
  both (both (m PClaim) (m PFinish)) (both (both (m PFail) (m PSpend)) (both (m PRequeue) (both (m PLapse) (m PAdmit))))
  `andThen` \((a, b), ((c, s), (d, (e, g)))) => Done (\p => case p of
    PClaim => a; PFinish => b; PFail => c; PSpend => s; PRequeue => d; PLapse => e; PAdmit => g)

export
mintNames : (at : JsonPath) -> (stem : Name) -> Outcome FlowNames
mintNames at s =
  both (both (relationNames at s) (enumerationNames at s)) (both (constraintNames at s) (programNames at s))
  `andThen` \((r, e), (c, p)) => Done (MkFlowNames r e c p)

export
(.relation) : FlowNames -> DenRelation -> Name
(.relation) = relationOf

export
(.enumeration) : FlowNames -> DenEnumeration -> Name
(.enumeration) = enumerationOf

export
(.constraint) : FlowNames -> DenConstraint -> Name
(.constraint) = constraintOf

export
(.program) : FlowNames -> DenProgram -> Name
(.program) = programOf

-- Requests ------------------------------------------------------------------------------------------------------------

||| The word a root kind's request program begins with, after the stem: `<stem>Request<Root>`, one per commanded root.
public export
requestWord : String
requestWord = "Request"

||| No word of den's fixed relations and programs begins with the request word (ignoring case), so a request program's
||| name (`<stem>Request<Root>`) is none of theirs, whatever its root kind is called: the census of the shared
||| namespace extends to every root kind's request.
export
requestWordFresh : all (\w => not (isPrefixOf (unpack (Names.caseless Names.requestWord)) (unpack (Names.caseless w))))
                       (map Names.relationWord Names.denRelations ++ map Names.programWord Names.denPrograms) = True
requestWordFresh = Refl

||| A commanded root kind's request program's name, `<stem>Request<Root>`, refused past 63 bytes at the flow's node.
export
mintRequest : (at : JsonPath) -> (stem : Name) -> (root : Name) -> Outcome Name
mintRequest at stem root = mint at stem (requestWord ++ root.text)

||| A commanded root kind's request relation's name, `<stem><Root>Request`, refused past 63 bytes at the flow's node.
export
mintRequestRelation : (at : JsonPath) -> (stem : Name) -> (root : Name) -> Outcome Name
mintRequestRelation at stem root = mint at stem (root.text ++ requestWord)

||| A task kind's input relation's name, `<stem><Task>Input`, and its inclusion's, `<stem><Task>InputOfTask`, each
||| refused past 63 bytes at the flow's node.
export
mintTaskInput : (at : JsonPath) -> (stem : Name) -> (task : Name) -> Outcome (Name, Name)
mintTaskInput at stem task = both (mint at stem (task.text ++ "Input")) (mint at stem (task.text ++ "InputOfTask"))



||| A camelCase field name with its first letter upper-cased, so it composes into a PascalCase name.
export
capitalised : Name -> String
capitalised n = case unpack n.text of
  [] => ""
  (c :: cs) => pack (toUpper c :: cs)

||| A name den composes for a flow from an author's kind, field, tag or read (inputs, outputs, arms, sequences, commits,
||| reads, tagged fields' enumerations and every constraint of these), `<stem><parts>`, refused past 63 bytes at the
||| flow's node. Composition is not injective (no separator, PascalCase boundaries shift), so injectivity is not claimed
||| here: every name of a flow, fixed or composed, passes its namespace's census (Programs.distinctNames: relations,
||| programs, queries and enumerations in one, as PostgreSQL's types and relations share pg_type; constraints in
||| another), compared as PostgreSQL compares unquoted identifiers, two that meet refused as Twice.
export
mintComposed : (at : JsonPath) -> (stem : Name) -> (parts : String) -> Outcome Name
mintComposed at stem parts = mint at stem parts
