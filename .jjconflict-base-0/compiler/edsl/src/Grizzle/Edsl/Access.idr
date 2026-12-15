<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's access declarations: claims declarations, policies (an authorization view of one relation for one
||| principal and operation), principals, login roles, and the HTTP and MCP endpoints that serve a principal's programs.
||| The engine proves every program a principal names inside its policies; these constructors only state them.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's access (the TypeScript API's access of program.ts): principals and their policies, login roles,
||| psql logins, watches, and the MCP and HTTP endpoints serving a principal's programs. Each names the layer it reads
||| (a policy its principal's, a watch its query's) and is placed in it. The engine proves every program a principal
||| names inside its policies; these constructors state them.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module Grizzle.Edsl.Access

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Edsl.Rule
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Edsl.Rule
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Edsl.Rule
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Edsl.Rule
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Edsl.Query
import Grizzle.Edsl.Write

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `claims SessionH Qti (refinementType UserId &&: NoTypes) (SourceToken AtPayload)`: a claims record whose attributes are the
||| heading's, typed.
export
claims :
  (ch : Heading) -> Layer (schema (headingRelation ch)) -> TypeSpecs (headingAttributes ch) -> ClaimsSourceDesc ->
  Claims (schema (headingRelation ch)) ch
claims ch _ types source =
  let q = headingRelation ch
      at = MkDeclPath DeclClaims q
      n = nameOf at "a claims declaration" (name q) in
  MkClaimsDecl n (lift2 (\nm, as => MkClaims nm as source) n (nonEmptyAttributes at "the attributes of a claims record" types))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ---------------------------------------------------------------------------------------------------------------
-- What a principal names

||| A declaration a principal, a tool or a route names, by its description name: a query, an update program, a
||| relation, a claims record.
public export
interface Named (0 a : Type) where
  nameOfDecl : a -> Outcome Name
  usesOfDecl : a -> Uses

public export
Named (Query sn ps h) where
  nameOfDecl = queryName
  usesOfDecl _ = neutral

public export
Named (UpdateProgram sn ps) where
  nameOfDecl = programName
  usesOfDecl _ = neutral

public export
Named (Relation m h) where
  nameOfDecl = relationName
  usesOfDecl r = MkUses [] [] [relationQual r]

public export
Named (Claims sn ch) where
  nameOfDecl = claimsName
  usesOfDecl _ = neutral

namespace Names
  ||| Declarations of any kinds `Named` takes, listed: `[Session, Staff]`, `[itemsByStandard, Item]`.
  public export
  data Names : Type where
    Nil : Names
    (::) : Named a => a -> Names -> Names

namesOf : Names -> List (Outcome Name)
namesOf [] = []
namesOf (x :: rest) = nameOfDecl x :: namesOf rest

namesUses : Names -> Uses
namesUses [] = neutral
namesUses (x :: rest) = usesOfDecl x <+> namesUses rest

||| A derived relation a principal may read beyond its policies' views: guarded or interactive.
public export
data Release : Type where
  MkRelease' : Relation Derived h -> ReleaseKind -> Release

||| `guarded R` (`g.guarded(R)`).
export
guarded : Relation Derived h -> Release
guarded r = MkRelease' r ReleaseGuarded

||| `interactive R` (`g.interactive(R)`).
export
interactive : Relation Derived h -> Release
interactive r = MkRelease' r ReleaseInteractive

releaseDesc : Release -> Outcome ReleaseDesc
releaseDesc (MkRelease' r k) = mapOutcome (\n => MkRelease n k) (relationName r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Principals and policies

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A query a principal may run, or a relation it may read, of any layer the principal's layer reaches (the engine checks
||| the reach): its name, as the description names it.
public export
data Readable : Type where
  ReadsQuery : Query sn p h c -> Readable
  ReadsRelation : Relation sn wm su h -> Readable

readableName : Readable -> Outcome Name
readableName (ReadsQuery q) = queryName q
readableName (ReadsRelation r) = relationName r

||| A derived relation a principal may read beyond its policies' views, guarded or interactive.
public export
data Release : Type where
  ReleaseOf : Relation sn Derived su h -> ReleaseKind -> Release

releaseDesc : Release -> Outcome ReleaseDesc
releaseDesc (ReleaseOf r k) = mapOutcome (\n => MkRelease n k) (relationName r)

||| A claims record a principal reads (a principal reading none is anonymous).
public export
data PrincipalClaims : Type where
  ReadsClaims : Claims sn ch -> PrincipalClaims

principalClaimsName : PrincipalClaims -> Outcome Name
principalClaimsName (ReadsClaims c) = claimsName c

||| A principal of a layer.
public export
record Principal (0 sn : SchemaName) where
  constructor MkPrincipalDecl
  principalName : Outcome Name
  principalDesc : Outcome PrincipalDesc

||| An update program a principal may run.
public export
data Updates : Type where
  MkUpdates : UpdateProgram sn p -> Updates

||| `principal Qti "author" [ReadsClaims Session] [ReadsQuery itemsByStandard] [MkUpdates align] [] []`.
export
principal :
  {sn : SchemaName} -> Layer sn -> String -> List PrincipalClaims -> List Readable -> List Updates ->
  List Release -> List Readable -> Principal sn
principal _ s cl reads updates releases hidden =
  let at = MkDeclPath DeclPrincipal (MkQualName sn s)
      n = nameOf at "a principal" s in
  MkPrincipalDecl n
    (lift3 (\nm, c, (rs, (us, (rel, hid))) => MkPrincipal nm c rs us rel hid) n (gatherAll principalClaimsName cl)
      (both (gatherAll readableName reads)
        (both (gatherAll (\(MkUpdates u) => programName u) updates)
          (both (gatherAll releaseDesc releases) (gatherAll readableName hidden)))))

||| A policy's tuples: every tuple, or those meeting a predicate over the tuple and the principal's claims.
public export
data PolicyTuples : (0 h : Heading) -> Type where
  AllTuples : PolicyTuples h
  TuplesWhere : Expr (InPolicy h) TyBool -> PolicyTuples h

tuplesDesc : PolicyTuples h -> Outcome PolicyTuplesDesc
tuplesDesc AllTuples = Done PolicyAll
tuplesDesc (TuplesWhere e) = mapOutcome PolicyWhere (exprDesc e)

||| A policy of a layer: an authorization view of one relation for one principal and operation.
public export
record Policy (0 sn : SchemaName) where
  constructor MkPolicyDecl
  policyDesc : Outcome PolicyDesc

policy : Principal ps -> Relation rs wm su h -> Outcome PolicyRuleDesc -> Policy sn
policy p r rule = MkPolicyDecl (lift3 MkPolicy (principalName p) (relationName r) rule)

||| The tuples a principal may read, and which of their attributes; declared on layer `sn`, its principal and relation
||| of any layer `sn` reaches (the engine checks the reach).
export
readPolicy : Layer sn -> Principal ps -> Relation rs wm su h -> ColSet h names -> PolicyTuples h -> Policy sn
readPolicy _ p r attrs visible = policy p r (mapOutcome (RuleRead (colSetNames attrs)) (tuplesDesc visible))

||| The tuples a principal may insert (into a base relation).
export
insertPolicy : Layer sn -> Principal ps -> Relation rs wm su h -> (0 _ : Inserts wm) -> PolicyTuples h -> Policy sn
insertPolicy _ p r _ admitted = policy p r (mapOutcome RuleInsert (tuplesDesc admitted))

||| The tuples a principal may update (from `visible`, into `admitted`), and the attributes it may change.
export
updatePolicy :
  Layer sn -> Principal ps -> Relation rs Mutable su h -> ColSet h names -> PolicyTuples h -> PolicyTuples h -> Policy sn
updatePolicy _ p r attrs visible admitted = policy p r (lift2 (RuleUpdate (colSetNames attrs)) (tuplesDesc visible) (tuplesDesc admitted))

||| The tuples a principal may delete.
export
deletePolicy : Layer sn -> Principal ps -> Relation rs Mutable su h -> PolicyTuples h -> Policy sn
deletePolicy _ p r visible = policy p r (mapOutcome RuleDelete (tuplesDesc visible))

-- ---------------------------------------------------------------------------------------------------------------
-- Login roles and endpoints

||| A login role of a layer: the principals it may take, its connection budget and its calls' SLA.
public export
record LoginRole (0 sn : SchemaName) where
  constructor MkLoginRoleDecl
  loginRoleName : Outcome Name
  loginRoleDesc : Outcome LoginRoleDesc

||| A principal of any layer, for a login role's list.
public export
data AnyPrincipal : Type where
  MkAnyPrincipal : Principal ps -> AnyPrincipal

anyPrincipalName : AnyPrincipal -> Outcome Name
anyPrincipalName (MkAnyPrincipal p) = principalName p

export
loginRole : {sn : SchemaName} -> Layer sn -> String -> NonEmpty AnyPrincipal -> Nat -> Nat -> LoginRole sn
loginRole _ s ps conns sla =
  let at = MkDeclPath DeclLoginRole (MkQualName sn s)
      n = nameOf at "a login role" s in
  MkLoginRoleDecl n
    (lift3 (\nm, pns, (c, m) => MkLoginRole nm pns c m) n (gatherNE anyPrincipalName ps)
      (both (safeOf at "connection budget" (natToInteger conns)) (safeOf at "SLA in milliseconds" (natToInteger sla))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A principal reading layer `sn`: the claims its callers bring and what it may call.
public export
record Principal (0 q : QualName) where
  constructor MkPrincipalDecl
  principalName : Outcome Name
  principalDecl : Declared

public export
Named (Principal q) where
  nameOfDecl = principalName
  usesOfDecl _ = neutral

||| `principal "author" Qti [Session, Staff] [itemsByStandard] [align] [] []` (`g.principal`): its claims records, what it
||| reads (queries and relations), its update programs, its releases and its hidden reads; its policies are `policy`
||| declarations, and it states no scope rule and opens no layer.
export
principal : {q : QualName} -> Layer (schema q) -> Names -> Names -> Names -> List Release -> Names -> Principal q
principal _ cl reads updates releases hidden =
  let at = pathOf DeclPrincipal q
      n = nameOf at BearsPrincipal (name q) in
  MkPrincipalDecl n
    (MkDecl at
      (Done (\nm, c, rs, us, rel, hid => NodePrincipal (MkPrincipal nm c rs us rel hid [] [] []))
        <**> n <**> gatherAll id (namesOf cl) <**> gatherAll id (namesOf reads) <**> gatherAll id (namesOf updates)
        <**> gatherAll releaseDesc releases <**> gatherAll id (namesOf hidden))
      (namesUses reads <+> namesUses hidden))

||| A policy's tuples: every tuple (`g.allTuples`), or those meeting a predicate over the tuple, its joins and the
||| claims (`g.tuplesWhere`).
public export
data PolicyTuples : (0 h : RelHeading) -> Type where
  AllTuples : PolicyTuples h
  TuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h

export
allTuples : PolicyTuples h
allTuples = AllTuples

export
tuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h
tuplesWhere = TuplesWhere

policyTuplesDesc : DeclPath -> PolicyTuples h -> Outcome PolicyTuplesDesc
policyTuplesDesc _ AllTuples = Done PolicyAll
policyTuplesDesc at (TuplesWhere p) = mapOutcome PolicyWhere (exprDesc at (p PolicyRow))

policyTuplesUses : PolicyTuples h -> Uses
policyTuplesUses AllTuples = neutral
policyTuplesUses (TuplesWhere p) = uses (built (p PolicyRow))

||| A policy: the rows of one relation one principal reaches (`g.policy`), placed in its principal's layer.
public export
record Policy (0 sn : SchemaName) where
  constructor MkPolicyDecl
  policyDecl : Declared

||| `policy Author Item allTuples`: the rows of Item Author reaches, for every operation its programs make.
export
policy : {q : QualName} -> Principal q -> Relation m h -> PolicyTuples h -> Policy (schema q)
policy p r rows =
  let at = pathOf DeclPolicy (MkQualName (schema q) "") in
  MkPolicyDecl
    (MkDecl at (lift3 (\pn, rn, ru => NodePolicy (MkPolicy pn rn ru)) (principalName p) (relationName r) (policyTuplesDesc at rows))
      (MkUses [] [] [relationQual r] <+> policyTuplesUses rows))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and watches

||| A login role reading layer `sn`: the principals it serves, its most connections and its calls' deadline.
public export
record LoginRole (0 q : QualName) where
  constructor MkLoginRoleDecl
  loginRoleName : Outcome Name
  loginRoleDecl : Declared

principalNames : DeclPath -> Names -> Outcome (NonEmpty Name)
principalNames at ps = andThen (gatherAll id (namesOf ps)) (\ns => case ns of
  [] => refuseAt at (NothingGiven LoginPrincipals)
  (p :: rest) => Done (MkNonEmpty p rest))

||| `loginRole "web" Qti [author] 20 2000` (`g.loginRole`): its most connections and its calls' deadline in
||| milliseconds, each a positive safe integer by proof.
export
loginRole :
  {q : QualName} -> Layer (schema q) -> Names -> (connections, slaMillis : Integer) ->
  {auto 0 pool : isPositiveSafe connections = True} -> {auto 0 latency : isPositiveSafe slaMillis = True} -> LoginRole q
loginRole _ ps connections slaMillis {pool} {latency} =
  let at = pathOf DeclLoginRole q
      n = nameOf at BearsLoginRole (name q) in
  MkLoginRoleDecl n
    (MkDecl at
      (lift2 (\nm, pns => NodeLoginRole (MkLoginRole nm pns (MkPositiveInt connections pool) (MkPositiveInt slaMillis latency)))
        n (principalNames at ps))
      neutral)

||| A psql login reading layer `sn` (`g.psqlLogin`): a login for a person at a psql prompt (or an MCP endpoint's SQL
||| tool), reading as each principal, its most sessions at once a positive safe integer by proof.
public export
record PsqlLogin (0 q : QualName) where
  constructor MkPsqlLoginDecl
  psqlLoginName : Outcome Name
  psqlLoginDecl : Declared

export
psqlLogin : {q : QualName} -> Layer (schema q) -> Names -> (connections : Integer) -> {auto 0 pool : isPositiveSafe connections = True}
         -> PsqlLogin q
psqlLogin _ ps connections {pool} =
  let at = pathOf DeclPsqlLogin q
      n = nameOf at BearsPsqlLogin (name q) in
  MkPsqlLoginDecl n
    (MkDecl at (lift2 (\nm, pns => NodePsqlLogin (MkPsqlLogin nm pns (MkPositiveInt connections pool))) n (principalNames at ps))
      neutral)

||| A watch (`g.watch`): a query its readers re-read at most every `freshnessMillis` milliseconds, in its query's layer.
public export
record Watch (0 q : QualName) where
  constructor MkWatchDecl
  watchDecl : Declared

export
watch :
  {q : QualName} -> Query qq ps h -> {auto 0 placed : schema qq = schema q} -> (freshnessMillis : Integer) ->
  {auto 0 fresh : isPositiveSafe freshnessMillis = True} -> Watch q
watch qry freshnessMillis =
  let at = pathOf DeclWatch q in
  MkWatchDecl
    (MkDecl at
      (lift3 (\nm, qn, f => NodeWatch (MkWatch nm qn f)) (nameOf at BearsWatch (name q)) (queryName qry)
        (safeOf at LiteralWatchFreshness freshnessMillis))
      neutral)

-- ---------------------------------------------------------------------------------------------------------------
-- Endpoints
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A program an endpoint runs: a query or an update program.
public export
data Program : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  QueryProgram : Query sn p h c -> Program
  UpdateProgramOf : UpdateProgram sn p -> Program
=======
  QueryProgram : Query sn ps h -> Program
  UpdateProgramOf : UpdateProgram sn ps -> Program
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  QueryProgram : Query sn ps h -> Program
  UpdateProgramOf : UpdateProgram sn ps -> Program
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  QueryProgram : Query sn ps h -> Program
  UpdateProgramOf : UpdateProgram sn ps -> Program
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  QueryProgram : Query sn ps h -> Program
  UpdateProgramOf : UpdateProgram sn ps -> Program
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

programNameOf : Program -> Outcome Name
programNameOf (QueryProgram q) = queryName q
programNameOf (UpdateProgramOf u) = programName u

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A field a confirmation form asks, by its name, title and description: a yes or no, a text, or one of its options.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What `tool` and `route` take as their program.
public export
interface IsProgram (0 a : Type) where
  programOf : a -> Program

public export
IsProgram (Query sn ps h) where
  programOf = QueryProgram

public export
IsProgram (UpdateProgram sn ps) where
  programOf = UpdateProgramOf

||| A field a confirmation form asks: a yes or no, a text, or one of its options.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data ConfirmField : Type where
  BooleanField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
  TextField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ChoiceField : (name : String) -> (title : String) -> (description : String) -> NonEmpty ConfirmOptionDesc ->
                ConfirmField

||| Whether a person confirms each call of a tool: no, or by a form stating a message and asking its fields in order.
public export
data Confirm : Type where
  Unconfirmed : Confirm
  Elicit : (message : String) -> List ConfirmField -> Confirm

confirmDesc : DeclPath -> Confirm -> Outcome ConfirmDesc
confirmDesc _ Unconfirmed = Done ConfirmNone
confirmDesc at (Elicit m fs) = mapOutcome (ConfirmElicit m) (gatherAll field fs)
  where
    field : ConfirmField -> Outcome ConfirmFieldDesc
    field (BooleanField n t d) = mapOutcome (\x => FieldBoolean x t d) (nameOf at "a confirmation field" n)
    field (TextField n t d) = mapOutcome (\x => FieldText x t d) (nameOf at "a confirmation field" n)
    field (ChoiceField n t d os) = mapOutcome (\x => FieldChoice x t d os) (nameOf at "a confirmation field" n)

||| An MCP tool: a program, its title, whether a person confirms each call, and the view it shows.
public export
data Tool : Type where
  MkToolOf : Program -> (title : String) -> Confirm -> ToolUiDesc -> Tool

||| An HTTP route: a path and a program; a GET runs a query, a POST any program.
public export
data Route : Type where
  GetRoute : String -> Query sn p h c -> Route
  PostRoute : String -> Program -> Route
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ChoiceField : (name : String) -> (title : String) -> (description : String) -> NonEmpty ConfirmOptionDesc -> ConfirmField

||| Whether a person confirms each call of a tool: no (`g.unconfirmed`), or by a form (`g.elicit`), which only a
||| write's tool takes.
public export
data Confirm : Program -> Type where
  Unconfirmed : Confirm p
  Elicit : (message : String) -> List ConfirmField -> Confirm (UpdateProgramOf u)

confirmDesc : DeclPath -> Confirm p -> Outcome ConfirmDesc
confirmDesc _ Unconfirmed = Done ConfirmNone
confirmDesc at (Elicit m fs) =
  andThen (gatherAll field fs) (\ds =>
    mapOutcome (const (ConfirmElicit m ds)) (distinctAttributes at (map fieldName fs)))
  where
    fieldName : ConfirmField -> String
    fieldName (BooleanField n _ _) = n
    fieldName (TextField n _ _) = n
    fieldName (ChoiceField n _ _ _) = n
    field : ConfirmField -> Outcome ConfirmFieldDesc
    field (BooleanField n t d) = mapOutcome (\x => FieldBoolean x t d) (nameOf at BearsConfirmationField n)
    field (TextField n t d) = mapOutcome (\x => FieldText x t d) (nameOf at BearsConfirmationField n)
    field (ChoiceField n t d os) =
      lift2 (\x, _ => FieldChoice x t d os) (nameOf at BearsConfirmationField n)
        (distinctAttributes at (map value (neToList os)))

export
unconfirmed : Confirm p
unconfirmed = Unconfirmed

export
noView : ToolUiDesc
noView = UiNone

||| An MCP tool (`g.tool`): a program, its title, whether a person confirms each call, and the view it shows.
public export
data Tool : Type where
  MkTool' : (p : Program) -> (title : String) -> Confirm p -> ToolUiDesc -> Tool

export
tool : IsProgram a => (prog : a) -> (title : String) -> Confirm (programOf prog) -> ToolUiDesc -> Tool
tool prog = MkTool' (programOf prog)

||| A read-only SQL tool of an MCP endpoint (`g.sqlTool`), named by the psql login its statements run under, its
||| answer's budget in characters (a positive safe integer by proof), and the update program that audits each call first.
public export
data SqlTool : Type where
  MkSqlTool' : {0 q, sn : QualName} -> {0 ps : RelHeading} -> PsqlLogin q -> (budget : Integer) -> (0 positive : isPositiveSafe budget = True)
             -> UpdateProgram sn ps -> SqlTool

export
sqlTool : {0 q, sn : QualName} -> {0 ps : RelHeading} -> PsqlLogin q -> (budget : Integer) -> {auto 0 positive : isPositiveSafe budget = True}
       -> (audit : UpdateProgram sn ps) -> SqlTool
sqlTool l b {positive} a = MkSqlTool' l b positive a

||| What an MCP endpoint's apps may call (`g.appsRead`, `g.appsReadAndWrite`).
public export
appsRead : Apps
appsRead = AppsReads

public export
appsReadAndWrite : Apps
appsReadAndWrite = AppsReadsAndWrites

||| An endpoint reading layer `sn`.
public export
record Endpoint (0 q : QualName) where
  constructor MkEndpointDecl
  endpointDecl : Declared

||| `mcp "qti" Qti "QTI items" "..." appsReadAndWrite [tools] [sqlTools] []` (`g.mcp`): at least one tool, each run on
||| every login whose principal serves its program.
export
mcp :
  {q : QualName} -> Layer (schema q) -> (title : String) ->
  (description : String) -> Apps -> List Tool -> List SqlTool -> List McpResourceDesc -> Endpoint q
mcp _ title description apps tools sqlTools resources =
  let at = pathOf DeclEndpoint q
      sqlToolDesc = \(MkSqlTool' l b ok a) => lift2 (\ln, an => MkSqlTool ln (MkPositiveInt b ok) an) (psqlLoginName l) (programName a)
      toolDesc = \(MkTool' prog ti c ui) => lift2 (\pn, cd => MkTool pn ti cd ui) (programNameOf prog) (confirmDesc at c)
      built = case tools of
                [] => refuseAt at (NothingGiven McpEndpointTools)
                (t :: rest) => gatherNE toolDesc (MkNonEmpty t rest) in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, ts, qs => NodeEndpoint (EndpointMcp nm title description apps ts qs resources))
        <**> nameOf at BearsEndpoint (name q) <**> built
        <**> gatherAll sqlToolDesc sqlTools)
      neutral)

||| An HTTP route: its path (its segments, each a literal or a parameter of the program by name), a GET running a
||| query, a POST any program (`g.route(g.GET, program, (p) => [...])`).
public export
data Route : Type where
  GetRoute : NonEmpty PathSegmentDesc -> Query sn ps h -> Route
  PostRoute : NonEmpty PathSegmentDesc -> Program -> Route

export
get : NonEmpty PathSegmentDesc -> Query sn ps h -> Route
get = GetRoute

export
post : IsProgram a => NonEmpty PathSegmentDesc -> a -> Route
post path prog = PostRoute path (programOf prog)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

routeDesc : Route -> Outcome RouteDesc
routeDesc (GetRoute path q) = mapOutcome (MkRoute MethodGet path) (queryName q)
routeDesc (PostRoute path prog) = mapOutcome (MkRoute MethodPost path) (programNameOf prog)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An endpoint of a layer.
public export
record Endpoint (0 sn : SchemaName) where
  constructor MkEndpointDecl
  endpointDesc : Outcome EndpointDesc

||| An MCP endpoint serving `tools` (and `resources`) to `principal` through `loginRole`.
export
mcp :
  {sn : SchemaName} -> Layer sn -> String -> (title : String) -> LoginRole lr -> Principal ps -> (description : String) ->
  Apps -> NonEmpty Tool -> List McpResourceDesc -> Endpoint sn
mcp _ s title lr p description apps tools resources =
  let at = MkDeclPath DeclEndpoint (MkQualName sn s) in
  MkEndpointDecl
    (lift3 (\nm, (l, pr), ts => EndpointMcp nm title l pr description apps ts resources)
      (nameOf at "an endpoint" s) (both (loginRoleName lr) (principalName p))
      (gatherNE (\(MkToolOf prog ti c ui) => lift2 (\pn, cd => MkTool pn ti cd ui) (programNameOf prog) (confirmDesc at c)) tools))

||| An HTTP endpoint serving `routes` to `principal` through `loginRole`.
export
http :
  {sn : SchemaName} -> Layer sn -> String -> LoginRole lr -> Principal ps -> NonEmpty Route -> Endpoint sn
http _ s lr p routes =
  let at = MkDeclPath DeclEndpoint (MkQualName sn s) in
  MkEndpointDecl
    (lift3 (\nm, (l, pr), rs => EndpointHttp nm l pr rs)
      (nameOf at "an endpoint" s) (both (loginRoleName lr) (principalName p))
      (gatherNE routeDesc routes))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| `http "api" Shop Web Buyer [get "/orders" myOrders]` (`g.http`): at least one route.
export
http : {q : QualName} -> Layer (schema q) -> LoginRole lr -> Principal ps -> List Route -> Endpoint q
http _ lr p routes =
  let at = pathOf DeclEndpoint q
      built = case routes of
                [] => refuseAt at (NothingGiven HttpEndpointRoutes)
                (r :: rest) => gatherNE routeDesc (MkNonEmpty r rest) in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, l, pr, rs => NodeEndpoint (EndpointHttp nm l pr rs))
        <**> nameOf at BearsEndpoint (name q) <**> loginRoleName lr <**> principalName p <**> built)
      neutral)

-- ---------------------------------------------------------------------------------------------------------------
-- Readers

||| What names the layer it reads: a query, an update program, a principal, a policy, a login role, a psql login, a
||| watch, an endpoint. Its declaration's qualified name holds that layer.
public export
interface Reader (0 a : Type) where
  readerDecl : a -> Declared

public export
Reader (Query sn ps h) where
  readerDecl = queryDecl

public export
Reader (UpdateProgram sn ps) where
  readerDecl = programDecl

public export
Reader (Principal q) where
  readerDecl = principalDecl

public export
Reader (Policy sn) where
  readerDecl = policyDecl

public export
Reader (LoginRole q) where
  readerDecl = loginRoleDecl

public export
Reader (PsqlLogin q) where
  readerDecl = psqlLoginDecl

public export
Reader (Watch q) where
  readerDecl = watchDecl

public export
Reader (Endpoint q) where
  readerDecl = endpointDecl

namespace Readers
  ||| The readers an installation describes (the TypeScript API's exported programs and access): `[itemsByStandard,
  ||| align, Author]`.
  public export
  data Readers : Type where
    Nil : Readers
    (::) : Reader a => a -> Readers -> Readers

export
readerDecls : Readers -> List Declared
readerDecls [] = []
readerDecls (r :: rest) = readerDecl r :: readerDecls rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
