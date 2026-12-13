module Grizzle.Desc.Ast

import Grizzle.Base.Prelude
import Grizzle.Types

%default total

||| Format identifier and version of the canonical JSON description wire contract.
public export descFormat : String
descFormat = "grizzle.desc"

public export descVersion : Nat
descVersion = 1

-- Sidecars (never hashed)

public export data DeclKind
  = DkSchema | DkDomain | DkRoster | DkVariant | DkRelation | DkLockGroup
  | DkFunction | DkClaims | DkQuery | DkWrite | DkRole | DkLogin
  | DkEndpoint | DkFlow

public export record ExportDesc where
  constructor MkExportDesc
  kind : DeclKind
  name, modulePath, exportName : String

public export record EmitMap where
  constructor MkEmitMap
  exports : List ExportDesc

public export record NodeSpan where
  constructor MkNodeSpan
  node, file, line, column : Nat

public export record SpanTable where
  constructor MkSpanTable
  files : List String
  spans : List NodeSpan

-- Types

public export data ScalarDesc
  = ScBool | ScInt2 | ScInt4 | ScInt8 | ScNatural | ScFloat4 | ScFloat8
  | ScMoney | ScDate | ScInstant | ScUuid | ScBytea | ScSha256 | ScInet | ScCidr

public export data NumericPrecision = NumAny | NumFixed Nat Int64
public export data ByteBound = BytesUnbounded | BytesAtMost Nat
public export data SearchConfig = SearchSimple | SearchEnglish
public export data RosterSubset = RosterEvery | RosterSome (NonEmpty String)

||| Regex patterns and UTF-8 byte cap for a refined text type.
public export record RegexDesc where
  constructor MkRegexDesc
  patterns : List String
  bytes : ByteBound

public export data TypeDesc
  = TyScalar ScalarDesc
  | TyNumeric NumericPrecision
  | TyText RegexDesc
  | TyRange TypeDesc
  | TyVector Nat
  | TySearch SearchConfig
  | TyDomain String
  | TyVariant String
  | TyRoster String RosterSubset
  | TySet String

public export record ColumnDesc where
  constructor MkColumnDesc
  name : String
  ty : TypeDesc

-- Values and expressions

public export data ValueDesc
  = ValText String | ValInteger String | ValDecimal String
  | ValBool Bool | ValTyped TypeDesc String

public export data CompareOp = CmpEq | CmpNe | CmpLt | CmpLe | CmpGt | CmpGe

public export data ComputeFn
  = FnAdd | FnSub | FnMul | FnDiv | FnMod | FnNeg | FnQuot | FnAbs | FnSign
  | FnRound | FnTrunc | FnCeil | FnFloor | FnGcd | FnLcm | FnPower | FnSqrt
  | FnLeast | FnGreatest | FnWidthBucket | FnMinScale | FnLower | FnUpper | FnWidth
  | FnCharLength | FnOctetLength | FnUtf16Length | FnConcat | FnStartsWith
  | FnEndsWith | FnContains | FnMatches | FnTranslate | FnLowerAscii | FnLowercase
  | FnCollapse | FnResolveReference | FnCutBefore | FnCutFrom | FnTrim | FnReplace
  | FnIsXsdPattern | FnParseFloat8 | FnParseNumeric | FnSha256 | FnUtf8Text
  | FnFromBase64 | FnFloatBits | FnCosineDistance | FnTextDocument
  | FnWebsearchMatches | FnPlainMatches | FnWebsearchRank | FnPlainRank
  | FnWebsearchRankCd | FnPlainRankCd | FnUnion | FnIntersection | FnDifference
  | FnCardinality | FnSubset | FnDisjoint | FnSingleton | FnNetWithin
  | FnNetStrictlyWithin | FnNetContains | FnNetStrictlyContains | FnNetOverlaps
  | FnWall | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen

public export data ExprDesc : Type

public export record BindingDesc where
  constructor MkBindingDesc
  field : String
  value : ExprDesc

public export record ArgumentDesc where
  constructor MkArgumentDesc
  name : String
  value : ExprDesc

public export record CaseArmDesc where
  constructor MkCaseArmDesc
  handle : String
  value : ExprDesc

public export data MatchSource
  = SrcRelation String
  | SrcQuery String (List ArgumentDesc)
  | SrcRowsParam String
  | SrcSelf
  | SrcCall String (List ArgumentDesc)

public export data ExprDesc where
  EColumn : Nat -> String -> ExprDesc
  EParent : String -> ExprDesc
  EParam : String -> ExprDesc
  EClaim : String -> String -> ExprDesc
  EValue : ExprDesc
  EField : String -> ExprDesc
  ERow : String -> ExprDesc
  EInput : String -> ExprDesc
  EOutput : String -> ExprDesc
  ELiteral : ValueDesc -> ExprDesc
  ECompute : ComputeFn -> List ExprDesc -> ExprDesc
  ECompare : CompareOp -> ExprDesc -> ExprDesc -> ExprDesc
  EAnd : NonEmpty ExprDesc -> ExprDesc
  EOr : NonEmpty ExprDesc -> ExprDesc
  ENot : ExprDesc -> ExprDesc
  ECond : ExprDesc -> ExprDesc -> ExprDesc -> ExprDesc
  EBetween : ExprDesc -> ExprDesc -> ExprDesc -> ExprDesc
  EIn : ExprDesc -> NonEmpty ValueDesc -> ExprDesc
  ECast : TypeDesc -> ExprDesc -> ExprDesc
  EExists : MatchSource -> List BindingDesc -> ExprDesc
  ENotExists : MatchSource -> List BindingDesc -> ExprDesc
  ECall : String -> List ArgumentDesc -> ExprDesc
  EConstantAt : String -> String -> NonEmpty ExprDesc -> ExprDesc
  EConstantHas : String -> NonEmpty ExprDesc -> ExprDesc
  EVariantTag : ExprDesc -> ExprDesc
  EVariantField : ExprDesc -> String -> String -> ExprDesc
  EVariantMake : String -> String -> List ArgumentDesc -> ExprDesc
  ECases : ExprDesc -> NonEmpty CaseArmDesc -> ExprDesc

-- Refinement types, enumerated types, and sum types

public export data CheckDesc = NoCheck | HasCheck ExprDesc

public export record DomainDesc where
  constructor MkDomainDesc
  name : String
  base : TypeDesc
  check : CheckDesc

public export data RosterHandles
  = DeclaredHandles (NonEmpty String)
  | UnorderedHandles (NonEmpty String)

public export record RosterDesc where
  constructor MkRosterDesc
  name : String
  handles : RosterHandles

public export record VariantArmDesc where
  constructor MkVariantArmDesc
  handle : String
  fields : List ColumnDesc
  check : CheckDesc

public export record VariantDesc where
  constructor MkVariantDesc
  name : String
  arms : NonEmpty VariantArmDesc

-- Queries

public export data ParamTypeDesc
  = PtScalar TypeDesc | PtRows (NonEmpty ColumnDesc) | PtPattern

public export record ParamDesc where
  constructor MkParamDesc
  name : String
  ty : ParamTypeDesc

public export record MatchDesc where
  constructor MkMatchDesc
  source : MatchSource
  bindings : List BindingDesc

public export data AggregateFn = AggSum | AggMean | AggMin | AggMax
public export data HeadDesc = HdTerm ExprDesc | HdCount | HdAggregate AggregateFn ExprDesc

public export record HeadColumnDesc where
  constructor MkHeadColumnDesc
  name : String
  head : HeadDesc

public export record RuleDesc where
  constructor MkRuleDesc
  matches : List MatchDesc
  predicates : List ExprDesc
  head : NonEmpty HeadColumnDesc

public export data CountDesc = CountLit Nat | CountParam String
public export data SortDir = SortAsc | SortDesc
public export data PageForm = PageKeyset | PageBidirectional | PagePositioned

public export record OrderingDesc where
  constructor MkOrderingDesc
  column : String
  direction : SortDir

public export data QueryBody
  = QbRules (NonEmpty RuleDesc)
  | QbValues (NonEmpty ColumnDesc) (List (List ValueDesc))
  | QbRecursive (NonEmpty ColumnDesc) (NonEmpty RuleDesc) (NonEmpty RuleDesc)
  | QbNested QueryBody String Cardinality QueryBody
  | QbOrder QueryBody (NonEmpty OrderingDesc)
  | QbTake QueryBody CountDesc
  | QbNearest QueryBody String CountDesc
  | QbPage QueryBody (NonEmpty OrderingDesc) PageForm

public export record QueryDesc where
  constructor MkQueryDesc
  name : String
  cardinality : Cardinality
  params : List ParamDesc
  body : QueryBody

-- Relations (base and derived unified)

public export data PositionOrder = PosUnordered | PosBy String

public export data FieldWriting
  = WrCaller | WrCommitTimestamp | WrGenerated ExprDesc
  | WrMaintained | WrMaintainedAgg ValueDesc | WrPosition PositionOrder

public export record FieldDesc where
  constructor MkFieldDesc
  name : String
  ty : TypeDesc
  writing : FieldWriting

public export data MutabilityDesc = MutInsertOnly | MutUpdatable String

public export data Source
  = Base MutabilityDesc (NonEmpty FieldDesc)
  | Derived (NonEmpty ColumnDesc) QueryBody

public export record RelationDesc where
  constructor MkRelationDesc
  name : String
  key : NonEmpty String
  source : Source

-- Integrity constraints, lock groups, and declared functions

public export data TermDesc = TermField String | TermOverlap String
public export data ChildSetOrder = CsOrdered | CsCounted
public export data AggMonoid = MonCount | MonSum | MonOr | MonTwos | MonMax | MonConcat

public export record SideDesc where
  constructor MkSideDesc
  relation : String
  terms : NonEmpty TermDesc
  predicates : List ExprDesc

public export record SlotsDesc where
  constructor MkSlotsDesc
  owner, count : String

public export data ConstraintDesc
  = CUnique SideDesc
  | CContained SideDesc SideDesc
  | CCheck String String ExprDesc
  | CFirstWriterWins String
  | CGaplessCounter String String
  | CChildSet ChildSetOrder SideDesc SlotsDesc
  | CHierarchy SideDesc SlotsDesc (NonEmpty String)
  | CMaintainedAgg SlotsDesc AggMonoid SideDesc SideDesc

public export data FirstInsertMode = FiWriteOnce | FiAny
public export data LockMode = LockKeyed | LockBulk

public export record LockGroupDesc where
  constructor MkLockGroupDesc
  name : String
  key : NonEmpty ColumnDesc
  firstInsert : FirstInsertMode
  locking : LockMode

public export data FnReturnDesc = FnRetScalar TypeDesc | FnRetRows (NonEmpty ColumnDesc)
public export data FnLanguage = LangSql | LangPlPgSql
public export data FnVolatility = VolImmutable | VolStable | VolVolatile

public export record FnDesc where
  constructor MkFnDesc
  name : String
  args : List ColumnDesc
  returns : FnReturnDesc
  language : FnLanguage
  volatility : FnVolatility
  body : String

-- Update programs

public export data RowsDesc = RowsParam String | RowsQuery QueryBody
public export data WriteOp = WopInsert | WopPut | WopUpdate | WopDelete
public export data WriteExecMode = ExecCall | ExecLoad

public export record WriteMemberDesc where
  constructor MkWriteMemberDesc
  op : WriteOp
  relation : String
  rows : RowsDesc
  guards : List ExprDesc

public export record ReadBackDesc where
  constructor MkReadBackDesc
  name : String
  body : QueryBody

public export record WriteDesc where
  constructor MkWriteDesc
  name : String
  mode : WriteExecMode
  params : List ParamDesc
  members : NonEmpty WriteMemberDesc
  reads : List ReadBackDesc

-- Access control

public export data TokenClaimLoc = TokTopLevel | TokClaim String
public export data ClaimsSourceDesc = CsToken TokenClaimLoc | CsAttested
public export data PolicyOp = PopRead | PopInsert | PopUpdate (NonEmpty String) | PopDelete
public export data PolicyRows = PolAll | PolWhere ExprDesc
public export data RoleClaimsDesc = RcAnonymous | RcToken String

public export record ClaimsDesc where
  constructor MkClaimsDesc
  name : String
  fields : NonEmpty ColumnDesc
  source : ClaimsSourceDesc

public export record PolicyDesc where
  constructor MkPolicyDesc
  role, relation : String
  op : PolicyOp
  rows : PolicyRows

public export record RoleDesc where
  constructor MkRoleDesc
  name : String
  claims : RoleClaimsDesc
  reads, writes : List String

public export record LoginDesc where
  constructor MkLoginDesc
  name : String
  roles : NonEmpty String
  connections, slaMillis : Nat

-- Endpoints (MCP and HTTP)

public export data Visibility = VisModel | VisApp | VisBoth
public export data ToolUi = UiNone | UiApp String Visibility | UiViewless Visibility
public export data AppBorder = BorderPrefers | BorderNone
public export data HttpMethod = HttpGet | HttpPost

public export record ToolDesc where
  constructor MkToolDesc
  program : String
  ui : ToolUi

public export record CspDesc where
  constructor MkCspDesc
  connect, resource, frame, baseUri : List String

public export data ResourceDesc
  = ResText String String
  | ResApp String String CspDesc AppBorder

public export record McpDesc where
  constructor MkMcpDesc
  name, login, role, description : String
  tools : NonEmpty ToolDesc
  resources : List ResourceDesc

public export record RouteDesc where
  constructor MkRouteDesc
  method : HttpMethod
  path, program : String

public export record HttpDesc where
  constructor MkHttpDesc
  name, login, role : String
  routes : NonEmpty RouteDesc

public export data EndpointDesc = EndpointMcp McpDesc | EndpointHttp HttpDesc

-- den flows

public export data PayloadDesc = PayHeading (NonEmpty ColumnDesc) | PayVariant String
public export data RetryDesc = RetryUntilSettled | RetryAttempts Nat
public export data ScopeFinish = FinishAll
public export data TriggerDesc = TrigSchedule String | TrigCall

public export record SpawnDesc where
  constructor MkSpawnDesc
  step : String
  input : NonEmpty ArgumentDesc

public export record ArmSpawnsDesc where
  constructor MkArmSpawnsDesc
  handle : String
  spawns : List SpawnDesc

public export data SpawnsDesc
  = SpawnsAlways (List SpawnDesc)
  | SpawnsByArm (NonEmpty ArmSpawnsDesc)

public export record StepDesc where
  constructor MkStepDesc
  name : String
  input : NonEmpty ColumnDesc
  output : PayloadDesc
  retry : RetryDesc

public export record ScopeDesc where
  constructor MkScopeDesc
  name : String
  input : NonEmpty ColumnDesc
  start : List SpawnDesc
  finish : ScopeFinish

public export record RootDesc where
  constructor MkRootDesc
  name : String
  trigger : TriggerDesc
  start : List SpawnDesc

public export record EdgeDesc where
  constructor MkEdgeDesc
  from, to : String
  spawns : SpawnsDesc

public export record FlowDesc where
  constructor MkFlowDesc
  name : String
  steps : List StepDesc
  scopes : List ScopeDesc
  roots : List RootDesc
  edges : List EdgeDesc

-- Schema layers, semantic description, and compile input

public export record SchemaDesc where
  constructor MkSchemaDesc
  name : String
  bases : List String
  domains : List DomainDesc
  rosters : List RosterDesc
  variants : List VariantDesc
  relations : List RelationDesc
  constraints : List ConstraintDesc
  lockGroups : List LockGroupDesc
  functions : List FnDesc
  claims : List ClaimsDesc
  policies : List PolicyDesc
  queries : List QueryDesc
  writes : List WriteDesc
  roles : List RoleDesc
  logins : List LoginDesc
  endpoints : List EndpointDesc
  flows : List FlowDesc

||| Span-free description of an installation; alone hashed for identity.
public export record SemanticDesc where
  constructor MkSemanticDesc
  root : String
  schemas : NonEmpty SchemaDesc

public export record CompileInput where
  constructor MkCompileInput
  desc : SemanticDesc
  spans : SpanTable
  emit : EmitMap

-- MAP-CHANGE: added import Grizzle.Base.Prelude
