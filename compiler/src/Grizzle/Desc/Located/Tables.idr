||| The step tables: every member of every arm of every shape of the wire spec (Grizzle.Desc.Spec) by its named step
||| in Grizzle.Desc.Located, and every object type the description holds by its tag (census class B23). The tables are
||| erased and total with no catch-all clause, so a knot, an arm, a member or an object type added to the spec without
||| its step fails core's build.
module Grizzle.Desc.Located.Tables

import Data.List
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Located

%default total

||| An object type outside every knot, one per type the spec encodes as an object or a sum (Grizzle.Desc.Spec's outer
||| section), the description's own (RawDesc) its root.
public export
data Outer
  = OCheck
  | ORefinement
  | OEnumValues
  | OEnumeration
  | OSumArm
  | OSumType
  | OParamType
  | OParam
  | OQuery
  | OSnapshotBody
  | OSnapshot
  | OClocking
  | OWriteMode
  | OPositionOrder
  | OWriting
  | OSequenceWriting
  | OBaseAttribute
  | OImportSource
  | OImportPin
  | ODerivedKey
  | ODefinition
  | ORelation
  | OTerm
  | OSide
  | OSlots
  | OForeignRootTarget
  | OConstraintRule
  | OConstraint
  | OLocking
  | ORetention
  | OLockGroup
  | OFnReturns
  | OFn
  | OTuples
  | OBranch
  | OChangeTarget
  | OChange
  | OLet
  | OStratum
  | OReadBack
  | OExpected
  | OOutcomeArmKind
  | OOutcomeArm
  | OUpdateProgram
  | OTokenAt
  | OClaimsSource
  | OClaimArm
  | OClaimsShape
  | OClaims
  | OPolicyTuples
  | OPolicy
  | ORelease
  | OScopeThrough
  | OScope
  | OPrincipal
  | OLoginRole
  | OPsqlLogin
  | ORecipient
  | OPublication
  | OWatch
  | OToolUi
  | OConfirmOption
  | OConfirmField
  | OConfirm
  | OTool
  | OSqlTool
  | OCsp
  | OMcpResource
  | OPathSegment
  | OQueryPresence
  | OQueryParam
  | OValidatorTarget
  | ORouteCache
  | OIfMatch
  | ORoute
  | OEndpoint
  | OFlowType
  | OFlowAttribute
  | OElement
  | OTaggedArm
  | OPayloadAttribute
  | OPayload
  | OErrorPayload
  | OAgain
  | ODue
  | OClockEntry
  | OConflict
  | OCommit
  | OFlowRows
  | OFlowRead
  | OKeyedRow
  | OTask
  | OFinish
  | OTaskGroup
  | OCronField
  | OCron
  | OTrigger
  | ORootSource
  | OExclusive
  | OWindow
  | OPrecondition
  | OPremise
  | ORoot
  | OEdge
  | OFlowResource
  | OFlow
  | OSchema
  | OPgSchemaBinding
  | ORaw
  | OMappedRaw
  | OExport
  | OEmitMap

||| The type an outer tag names.
public export
OuterTy : Outer -> Type
OuterTy OCheck = CheckDesc
OuterTy ORefinement = RefinementDesc
OuterTy OEnumValues = EnumValuesDesc
OuterTy OEnumeration = EnumerationDesc
OuterTy OSumArm = SumArmDesc
OuterTy OSumType = SumTypeDesc
OuterTy OParamType = ParamTypeDesc
OuterTy OParam = ParamDesc
OuterTy OQuery = QueryDesc
OuterTy OSnapshotBody = SnapshotBodyDesc
OuterTy OSnapshot = SnapshotDesc
OuterTy OClocking = ClockingDesc
OuterTy OWriteMode = WriteModeDesc
OuterTy OPositionOrder = PositionOrderDesc
OuterTy OWriting = WritingDesc
OuterTy OSequenceWriting = SequenceWritingDesc
OuterTy OBaseAttribute = BaseAttributeDesc
OuterTy OImportSource = ImportSourceDesc
OuterTy OImportPin = ImportPinDesc
OuterTy ODerivedKey = DerivedKeyDesc
OuterTy ODefinition = DefinitionDesc
OuterTy ORelation = RelationDesc
OuterTy OTerm = TermDesc
OuterTy OSide = SideDesc
OuterTy OSlots = SlotsDesc
OuterTy OForeignRootTarget = ForeignRootTargetDesc
OuterTy OConstraintRule = ConstraintRuleDesc
OuterTy OConstraint = ConstraintDesc
OuterTy OLocking = Locking
OuterTy ORetention = RetentionDesc
OuterTy OLockGroup = LockGroupDesc
OuterTy OFnReturns = FnReturnsDesc
OuterTy OFn = FnDesc
OuterTy OTuples = TuplesDesc
OuterTy OBranch = BranchDesc
OuterTy OChangeTarget = ChangeTarget
OuterTy OChange = ChangeDesc
OuterTy OLet = LetDesc
OuterTy OStratum = StratumDesc
OuterTy OReadBack = ReadBackDesc
OuterTy OExpected = ExpectedDesc
OuterTy OOutcomeArmKind = OutcomeArmKindDesc
OuterTy OOutcomeArm = OutcomeArmDesc
OuterTy OUpdateProgram = UpdateProgramDesc
OuterTy OTokenAt = TokenAtDesc
OuterTy OClaimsSource = ClaimsSourceDesc
OuterTy OClaimArm = ClaimArmDesc
OuterTy OClaimsShape = ClaimsShapeDesc
OuterTy OClaims = ClaimsDesc
OuterTy OPolicyTuples = PolicyTuplesDesc
OuterTy OPolicy = PolicyDesc
OuterTy ORelease = ReleaseDesc
OuterTy OScopeThrough = ScopeThroughDesc
OuterTy OScope = ScopeDesc
OuterTy OPrincipal = PrincipalDesc
OuterTy OLoginRole = LoginRoleDesc
OuterTy OPsqlLogin = PsqlLoginDesc
OuterTy ORecipient = RecipientDesc
OuterTy OPublication = PublicationDesc
OuterTy OWatch = WatchDesc
OuterTy OToolUi = ToolUiDesc
OuterTy OConfirmOption = ConfirmOptionDesc
OuterTy OConfirmField = ConfirmFieldDesc
OuterTy OConfirm = ConfirmDesc
OuterTy OTool = ToolDesc
OuterTy OSqlTool = SqlToolDesc
OuterTy OCsp = CspDesc
OuterTy OMcpResource = McpResourceDesc
OuterTy OPathSegment = PathSegmentDesc
OuterTy OQueryPresence = QueryPresenceDesc
OuterTy OQueryParam = QueryParamDesc
OuterTy OValidatorTarget = ValidatorTargetDesc
OuterTy ORouteCache = RouteCacheDesc
OuterTy OIfMatch = IfMatchDesc
OuterTy ORoute = RouteDesc
OuterTy OEndpoint = EndpointDesc
OuterTy OFlowType = FlowTypeDesc
OuterTy OFlowAttribute = FlowAttributeDesc
OuterTy OElement = ElementDesc
OuterTy OTaggedArm = TaggedArmDesc
OuterTy OPayloadAttribute = PayloadAttributeDesc
OuterTy OPayload = PayloadDesc
OuterTy OErrorPayload = ErrorPayloadDesc
OuterTy OAgain = AgainDesc
OuterTy ODue = DueDesc
OuterTy OClockEntry = ClockEntryDesc
OuterTy OConflict = ConflictDesc
OuterTy OCommit = CommitDesc
OuterTy OFlowRows = FlowRowsDesc
OuterTy OFlowRead = FlowReadDesc
OuterTy OKeyedRow = KeyedRowDesc
OuterTy OTask = TaskDesc
OuterTy OFinish = FinishDesc
OuterTy OTaskGroup = TaskGroupDesc
OuterTy OCronField = CronFieldDesc
OuterTy OCron = CronDesc
OuterTy OTrigger = TriggerDesc
OuterTy ORootSource = RootSourceDesc
OuterTy OExclusive = ExclusiveDesc
OuterTy OWindow = WindowDesc
OuterTy OPrecondition = PreconditionDesc
OuterTy OPremise = PremiseDesc
OuterTy ORoot = RootDesc
OuterTy OEdge = EdgeDesc
OuterTy OFlowResource = FlowResourceDesc
OuterTy OFlow = FlowDesc
OuterTy OSchema = SchemaDesc
OuterTy OPgSchemaBinding = PgSchemaBinding
OuterTy ORaw = RawDesc
OuterTy OMappedRaw = MappedRawDesc
OuterTy OExport = Export
OuterTy OEmitMap = EmitMap

||| The arms of an outer tag's shape, as its object's or its arms' signature states them.
public export
0 OuterArms : Outer -> List (List Type)
OuterArms OCheck = checkObj.arms
OuterArms ORefinement = refinementObj.arms
OuterArms OEnumValues = [[List Name], [List Name]]
OuterArms OEnumeration = enumerationObj.arms
OuterArms OSumArm = sumArmObj.arms
OuterArms OSumType = sumTypeObj.arms
OuterArms OParamType = [[TypeDesc], [NonEmpty AttributeDesc]]
OuterArms OParam = paramObj.arms
OuterArms OQuery = queryObj.arms
OuterArms OSnapshotBody = snapshotBodyObj.arms
OuterArms OSnapshot = snapshotObj.arms
OuterArms OClocking = [[], [Name]]
OuterArms OWriteMode = [[ClockingDesc], [Name]]
OuterArms OPositionOrder = [[], [Name]]
OuterArms OWriting = [[], [], [], [ExprDesc], [], [ValueDesc]]
OuterArms OSequenceWriting = [[], [PositionOrderDesc]]
OuterArms OBaseAttribute = baseAttributeObj.arms
OuterArms OImportSource = importSourceObj.arms
OuterArms OImportPin = [[], [Digest]]
OuterArms ODerivedKey = [[], [NonEmpty Name]]
OuterArms ODefinition = DefinitionArms
OuterArms ORelation = relationObj.arms
OuterArms OTerm = [[Name], [Name], [Name], [Name, Name, Name]]
OuterArms OSide = sideObj.arms
OuterArms OSlots = slotsObj.arms
OuterArms OForeignRootTarget = [[Name], [Name]]
OuterArms OConstraintRule = ConstraintRuleArms
OuterArms OConstraint = constraintObj.arms
OuterArms OLocking = [[], [NonEmpty Name]]
OuterArms ORetention = [[], [Name, Name]]
OuterArms OLockGroup = lockGroupObj.arms
OuterArms OFnReturns = [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]
OuterArms OFn = fnObj.arms
OuterArms OTuples = [[Name], [Name], [RelationExprDesc]]
OuterArms OBranch = branchObj.arms
OuterArms OChangeTarget = ChangeTargetArms
OuterArms OChange = changeObj.arms
OuterArms OLet = letObj.arms
OuterArms OStratum = stratumObj.arms
OuterArms OReadBack = readBackObj.arms
OuterArms OExpected = expectedObj.arms
OuterArms OOutcomeArmKind = [[], [ArmPolarity, RefusalStatus], [ArmPolarity]]
OuterArms OOutcomeArm = outcomeArmObj.arms
OuterArms OUpdateProgram = updateProgramObj.arms
OuterArms OTokenAt = [[], [Name]]
OuterArms OClaimsSource = [[TokenAtDesc], []]
OuterArms OClaimArm = claimArmObj.arms
OuterArms OClaimsShape = [[], [NonEmpty ClaimArmDesc]]
OuterArms OClaims = claimsObj.arms
OuterArms OPolicyTuples = policyTuplesObj.arms
OuterArms OPolicy = policyObj.arms
OuterArms ORelease = [[Name], [Name]]
OuterArms OScopeThrough = [[], [Name, Name, Name]]
OuterArms OScope = scopeObj.arms
OuterArms OPrincipal = principalObj.arms
OuterArms OLoginRole = loginRoleObj.arms
OuterArms OPsqlLogin = psqlLoginObj.arms
OuterArms ORecipient = recipientObj.arms
OuterArms OPublication = publicationObj.arms
OuterArms OWatch = watchObj.arms
OuterArms OToolUi = [[], [Name, Visibility], [Visibility]]
OuterArms OConfirmOption = confirmOptionObj.arms
OuterArms OConfirmField = ConfirmFieldArms
OuterArms OConfirm = [[], [List ConfirmFieldDesc, Wording]]
OuterArms OTool = toolObj.arms
OuterArms OSqlTool = sqlToolObj.arms
OuterArms OCsp = cspObj.arms
OuterArms OMcpResource = [[Name, PgText], [Border, CspDesc, Document, Name]]
OuterArms OPathSegment = [[Name], [Name]]
OuterArms OQueryPresence = [[], [PgText]]
OuterArms OQueryParam = queryParamObj.arms
OuterArms OValidatorTarget = validatorTargetObj.arms
OuterArms ORouteCache = routeCacheObj.arms
OuterArms OIfMatch = ifMatchObj.arms
OuterArms ORoute = routeObj.arms
OuterArms OEndpoint = endpointObj.arms
OuterArms OFlowType = flowTypeObj.arms
OuterArms OFlowAttribute = flowAttributeObj.arms
OuterArms OElement = [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]
OuterArms OTaggedArm = taggedArmObj.arms
OuterArms OPayloadAttribute = [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]]
OuterArms OPayload = payloadObj.arms
OuterArms OErrorPayload = errorPayloadObj.arms
OuterArms OAgain = againObj.arms
OuterArms ODue = [[], [SafeInt], [Name]]
OuterArms OClockEntry = clockEntryObj.arms
OuterArms OConflict = conflictObj.arms
OuterArms OCommit = commitObj.arms
OuterArms OFlowRows = flowRowsObj.arms
OuterArms OFlowRead = flowReadObj.arms
OuterArms OKeyedRow = keyedRowObj.arms
OuterArms OTask = taskObj.arms
OuterArms OFinish = finishObj.arms
OuterArms OTaskGroup = taskGroupObj.arms
OuterArms OCronField = cronFieldObj.arms
OuterArms OCron = cronObj.arms
OuterArms OTrigger = [[CronDesc, NonEmpty Name], []]
OuterArms ORootSource = [[], [NonEmpty FlowAttributeDesc, Name]]
OuterArms OExclusive = [[], [Contended, ExprDesc]]
OuterArms OWindow = [[], [SafeInt, SafeInt]]
OuterArms OPrecondition = [[], [NonEmpty Name]]
OuterArms OPremise = [[Name], []]
OuterArms ORoot = rootObj.arms
OuterArms OEdge = edgeObj.arms
OuterArms OFlowResource = flowResourceObj.arms
OuterArms OFlow = flowObj.arms
OuterArms OSchema = schemaObj.arms
OuterArms OPgSchemaBinding = pgSchemaBindingObj.arms
OuterArms ORaw = descriptionObj.arms
OuterArms OMappedRaw = mappedDescriptionObj.arms
OuterArms OExport = ExportArms
OuterArms OEmitMap = emitMapObj.arms

||| An outer tag's shape: its object's, or its inline sum's arms.
public export
outerShape : (o : Outer) -> Shape Outer (OuterTy o) (OuterArms o)
outerShape OCheck = checkObj.shape
outerShape ORefinement = refinementObj.shape
outerShape OEnumValues = Sum enumValuesArms
outerShape OEnumeration = enumerationObj.shape
outerShape OSumArm = sumArmObj.shape
outerShape OSumType = sumTypeObj.shape
outerShape OParamType = Sum paramTypeArms
outerShape OParam = paramObj.shape
outerShape OQuery = queryObj.shape
outerShape OSnapshotBody = snapshotBodyObj.shape
outerShape OSnapshot = snapshotObj.shape
outerShape OClocking = Sum clockingArms
outerShape OWriteMode = Sum writeModeArms
outerShape OPositionOrder = Sum positionOrderArms
outerShape OWriting = Sum writingArms
outerShape OSequenceWriting = Sum sequenceWritingArms
outerShape OBaseAttribute = baseAttributeObj.shape
outerShape OImportSource = importSourceObj.shape
outerShape OImportPin = Sum importPinArms
outerShape ODerivedKey = Sum derivedKeyArms
outerShape ODefinition = Sum definitionArms
outerShape ORelation = relationObj.shape
outerShape OTerm = Sum termArms
outerShape OSide = sideObj.shape
outerShape OSlots = slotsObj.shape
outerShape OForeignRootTarget = Sum foreignRootTargetArms
outerShape OConstraintRule = Sum constraintRuleArms
outerShape OConstraint = constraintObj.shape
outerShape OLocking = Sum lockingArms
outerShape ORetention = Sum retentionArms
outerShape OLockGroup = lockGroupObj.shape
outerShape OFnReturns = Sum returnsArms
outerShape OFn = fnObj.shape
outerShape OTuples = Sum tuplesArms
outerShape OBranch = branchObj.shape
outerShape OChangeTarget = Sum changeTargetArms
outerShape OChange = changeObj.shape
outerShape OLet = letObj.shape
outerShape OStratum = stratumObj.shape
outerShape OReadBack = readBackObj.shape
outerShape OExpected = expectedObj.shape
outerShape OOutcomeArmKind = Sum outcomeArmKindArms
outerShape OOutcomeArm = outcomeArmObj.shape
outerShape OUpdateProgram = updateProgramObj.shape
outerShape OTokenAt = Sum tokenAtArms
outerShape OClaimsSource = Sum claimsSourceArms
outerShape OClaimArm = claimArmObj.shape
outerShape OClaimsShape = Sum claimsShapeArms
outerShape OClaims = claimsObj.shape
outerShape OPolicyTuples = policyTuplesObj.shape
outerShape OPolicy = policyObj.shape
outerShape ORelease = Sum releaseArms
outerShape OScopeThrough = Sum scopeThroughArms
outerShape OScope = scopeObj.shape
outerShape OPrincipal = principalObj.shape
outerShape OLoginRole = loginRoleObj.shape
outerShape OPsqlLogin = psqlLoginObj.shape
outerShape ORecipient = recipientObj.shape
outerShape OPublication = publicationObj.shape
outerShape OWatch = watchObj.shape
outerShape OToolUi = Sum toolUiArms
outerShape OConfirmOption = confirmOptionObj.shape
outerShape OConfirmField = Sum confirmFieldArms
outerShape OConfirm = Sum confirmArms
outerShape OTool = toolObj.shape
outerShape OSqlTool = sqlToolObj.shape
outerShape OCsp = cspObj.shape
outerShape OMcpResource = Sum resourceArms
outerShape OPathSegment = Sum pathSegmentArms
outerShape OQueryPresence = Sum queryPresenceArms
outerShape OQueryParam = queryParamObj.shape
outerShape OValidatorTarget = validatorTargetObj.shape
outerShape ORouteCache = routeCacheObj.shape
outerShape OIfMatch = ifMatchObj.shape
outerShape ORoute = routeObj.shape
outerShape OEndpoint = endpointObj.shape
outerShape OFlowType = flowTypeObj.shape
outerShape OFlowAttribute = flowAttributeObj.shape
outerShape OElement = Sum elementArms
outerShape OTaggedArm = taggedArmObj.shape
outerShape OPayloadAttribute = Sum payloadAttributeArms
outerShape OPayload = payloadObj.shape
outerShape OErrorPayload = errorPayloadObj.shape
outerShape OAgain = againObj.shape
outerShape ODue = Sum dueArms
outerShape OClockEntry = clockEntryObj.shape
outerShape OConflict = conflictObj.shape
outerShape OCommit = commitObj.shape
outerShape OFlowRows = flowRowsObj.shape
outerShape OFlowRead = flowReadObj.shape
outerShape OKeyedRow = keyedRowObj.shape
outerShape OTask = taskObj.shape
outerShape OFinish = finishObj.shape
outerShape OTaskGroup = taskGroupObj.shape
outerShape OCronField = cronFieldObj.shape
outerShape OCron = cronObj.shape
outerShape OTrigger = Sum triggerArms
outerShape ORootSource = Sum rootSourceArms
outerShape OExclusive = Sum exclusiveArms
outerShape OWindow = Sum windowArms
outerShape OPrecondition = Sum preconditionArms
outerShape OPremise = Sum premiseArms
outerShape ORoot = rootObj.shape
outerShape OEdge = edgeObj.shape
outerShape OFlowResource = flowResourceObj.shape
outerShape OFlow = flowObj.shape
outerShape OSchema = schemaObj.shape
outerShape OPgSchemaBinding = pgSchemaBindingObj.shape
outerShape ORaw = descriptionObj.shape
outerShape OMappedRaw = mappedDescriptionObj.shape
outerShape OExport = Sum exportArms
outerShape OEmitMap = emitMapObj.shape

mutual
  ||| An object-typed member names the outer tag whose shape is its object's; a leaf or a knot needs nothing, a list
  ||| what its element needs.
  public export
  Reached : Spec Outer t -> Type
  Reached (SLeaf _) = ()
  Reached (SKnot _) = ()
  Reached (SList _ s) = Reached s
  Reached (SList1 _ s) = Reached s
  Reached (SObj ob) = (o : Outer ** outerShape o ~=~ ob.shape)

  ||| What a shape's members need, one per member in field order.
  public export
  FieldsReached : Fields Outer h ts -> Type
  FieldsReached FNil = ()
  FieldsReached (FMember _ _ s fs) = (Reached s, FieldsReached fs)
  FieldsReached (FKind fs) = FieldsReached fs

||| What a sum's arms' members need, one per arm.
public export
ArmsReached : Arms Outer a tss -> Type
ArmsReached (ALast arm) = FieldsReached arm.fields
ArmsReached (ACons arm rest) = (FieldsReached arm.fields, ArmsReached rest)

||| What a shape's members need: a record's fields', or each arm's.
public export
ShapeReached : Shape Outer a tss -> Type
ShapeReached (Record fs _) = FieldsReached fs
ShapeReached (Sum as) = ArmsReached as

||| Every member of every arm of every knot, by its named step: a knot, an arm or a member added to the spec without
||| its step leaves a case uncovered, and a step that walks another member is a type mismatch.
0 knotSteps : (k : Knot) -> Exhaustive (knotShape k)
knotSteps KArgument FZ FZ = \[n, v] => argumentName {n} {v}
knotSteps KArgument FZ (FS FZ) = \[n, v] => argumentValue {n} {v}
knotSteps KArmSpawns FZ FZ = \[ss, t] => armSpawnsSpawns {ss} {t}
knotSteps KArmSpawns FZ (FS FZ) = \[ss, t] => armSpawnsTag {ss} {t}
knotSteps KAtom FZ FZ = \[bs, s] => atomBindings {bs} {s}
knotSteps KAtom FZ (FS FZ) = \[bs, s] => atomSource {bs} {s}
knotSteps KAttribute FZ FZ = \[n, t] => attributeName {n} {t}
knotSteps KAttribute FZ (FS FZ) = \[n, t] => attributeType {n} {t}
knotSteps KBinding FZ FZ = \[a, v] => bindingAttribute {a} {v}
knotSteps KBinding FZ (FS FZ) = \[a, v] => bindingValue {a} {v}
knotSteps KByteBound (FS FZ) FZ = \[b] => atMostBytes {b}
knotSteps KByteBound (FS (FS FZ)) FZ = \[fs] => besideFields {fs}
knotSteps KCaseArm FZ FZ = \[t, v] => caseArmTag {t} {v}
knotSteps KCaseArm FZ (FS FZ) = \[t, v] => caseArmValue {t} {v}
knotSteps KCount FZ FZ = \[n] => countLiteral {n}
knotSteps KCount (FS FZ) FZ = \[n] => countParamName {n}
knotSteps KEnumSubset (FS FZ) FZ = \[vs] => someValues {vs}
knotSteps KExpr FZ FZ = \[a, n] => attributeAtom {a} {n}
knotSteps KExpr FZ (FS FZ) = \[a, n] => attributeAttribute {a} {n}
knotSteps KExpr (FS FZ) FZ = \[n] => outerAttribute {n}
knotSteps KExpr (FS (FS FZ)) FZ = \[n] => paramName {n}
knotSteps KExpr (FS (FS (FS FZ))) FZ = \[a, c] => claimAttribute {a} {c}
knotSteps KExpr (FS (FS (FS FZ))) (FS FZ) = \[a, c] => claimClaims {a} {c}
knotSteps KExpr (FS (FS (FS (FS (FS FZ))))) FZ = \[n] => fieldAttribute {n}
knotSteps KExpr (FS (FS (FS (FS (FS (FS FZ)))))) FZ = \[n] => rowAttribute {n}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ = \[n] => inputAttribute {n}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) FZ = \[n] => outputAttribute {n}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) FZ = \[n] => elementAttribute {n}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) FZ = \[v] => literalValue {v}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) FZ = \[as, fn] => computeArgs {as} {fn}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) (FS FZ) = \[as, fn] => computeFn {as} {fn}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) FZ = \[l, op, r] => compareLeft {l} {op} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) (FS FZ) = \[l, op, r] => compareOp {l} {op} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) (FS (FS FZ)) = \[l, op, r] => compareRight {l} {op} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))) FZ = \[as] => andArgs {as}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))) FZ = \[as] => orArgs {as}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))) FZ = \[a] => notArg {a}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) FZ = \[p, f, t] => condPred {p} {f} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) (FS FZ) = \[p, f, t] => condWhenFalse {p} {f} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) (FS (FS FZ)) = \[p, f, t] => condWhenTrue {p} {f} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))) FZ = \[a, hi, lo] => betweenArg {a} {hi} {lo}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))) (FS FZ) = \[a, hi, lo] => betweenHigh {a} {hi} {lo}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))) (FS (FS FZ)) = \[a, hi, lo] => betweenLow {a} {hi} {lo}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))) FZ = \[a, vs] => inArg {a} {vs}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))) (FS FZ) = \[a, vs] => inValues {a} {vs}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))) FZ = \[a, t] => castArg {a} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))) (FS FZ) = \[a, t] => castTo {a} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))) FZ = \[bs, s] => semijoinBindings {bs} {s}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))) (FS FZ) = \[bs, s] => semijoinSource {bs} {s}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))) FZ = \[bs, s] => antijoinBindings {bs} {s}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))) (FS FZ) = \[bs, s] => antijoinSource {bs} {s}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))) FZ = \[as, f] => callArgs {as} {f}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))) (FS FZ) = \[as, f] => callFunction {as} {f}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))) FZ = \[a, k, r] => constantAtAttribute {a} {k} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))) (FS FZ) = \[a, k, r] => constantAtKey {a} {k} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))) (FS (FS FZ)) = \[a, k, r] => constantAtRelation {a} {k} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))) FZ = \[k, r] => constantHasKey {k} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))) (FS FZ) = \[k, r] => constantHasRelation {k} {r}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))))) FZ = \[a] => sumTagArg {a}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))))) FZ = \[a, n, t] => sumAttributeArg {a} {n} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))))) (FS FZ) = \[a, n, t] => sumAttributeAttribute {a} {n} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))))) (FS (FS FZ)) = \[a, n, t] => sumAttributeTag {a} {n} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))))))) FZ = \[as, s, t] => sumMakeAttributes {as} {s} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))))))) (FS FZ) = \[as, s, t] => sumMakeSum {as} {s} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))))))) (FS (FS FZ)) = \[as, s, t] => sumMakeTag {as} {s} {t}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))))))) FZ = \[as, s] => casesArms {as} {s}
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))))))))))) (FS FZ) = \[as, s] => casesSubject {as} {s}
knotSteps KHead FZ FZ = \[v] => headTermValue {v}
knotSteps KHead (FS (FS (FS FZ))) FZ = \[a, f] => headAggregateArg {a} {f}
knotSteps KHead (FS (FS (FS FZ))) (FS FZ) = \[a, f] => headAggregateFn {a} {f}
knotSteps KNumericPrecision (FS (FS FZ)) FZ = \[p, s] => fixedPrecision {p} {s}
knotSteps KNumericPrecision (FS (FS FZ)) (FS FZ) = \[p, s] => fixedScale {p} {s}
knotSteps KOrdering FZ FZ = \[a, d] => orderingAttribute {a} {d}
knotSteps KOrdering FZ (FS FZ) = \[a, d] => orderingDirection {a} {d}
knotSteps KPattern FZ FZ = \[f, s] => patternFlags {f} {s}
knotSteps KPattern FZ (FS FZ) = \[f, s] => patternSource {f} {s}
knotSteps KProjected FZ FZ = \[h, n] => projectedHead {h} {n}
knotSteps KProjected FZ (FS FZ) = \[h, n] => projectedName {h} {n}
knotSteps KRelation FZ FZ = \[rs] => rulesArms {rs}
knotSteps KRelation (FS FZ) FZ = \[MkValuesBody h o ts] => relValuesBody {h} {o} {ts}
knotSteps KRelation (FS (FS FZ)) FZ = \[b, h, i] => recursiveBase {b} {h} {i}
knotSteps KRelation (FS (FS FZ)) (FS FZ) = \[b, h, i] => recursiveHeading {b} {h} {i}
knotSteps KRelation (FS (FS FZ)) (FS (FS FZ)) = \[b, h, i] => recursiveInductive {b} {h} {i}
knotSteps KRelation (FS (FS (FS FZ))) FZ = \[c, ch, i, n] => nestCardinality {c} {ch} {i} {n}
knotSteps KRelation (FS (FS (FS FZ))) (FS FZ) = \[c, ch, i, n] => nestChild {c} {ch} {i} {n}
knotSteps KRelation (FS (FS (FS FZ))) (FS (FS FZ)) = \[c, ch, i, n] => nestInput {c} {ch} {i} {n}
knotSteps KRelation (FS (FS (FS FZ))) (FS (FS (FS FZ))) = \[c, ch, i, n] => nestName {c} {ch} {i} {n}
knotSteps KRelation (FS (FS (FS (FS FZ)))) FZ = \[by, i] => orderBy {by} {i}
knotSteps KRelation (FS (FS (FS (FS FZ)))) (FS FZ) = \[by, i] => orderInput {by} {i}
knotSteps KRelation (FS (FS (FS (FS (FS FZ))))) FZ = \[c, i] => takeCount {c} {i}
knotSteps KRelation (FS (FS (FS (FS (FS FZ))))) (FS FZ) = \[c, i] => takeInput {c} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS FZ)))))) FZ = \[by, c, i] => nearestBy {by} {c} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS FZ)))))) (FS FZ) = \[by, c, i] => nearestCount {by} {c} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS FZ)))))) (FS (FS FZ)) = \[by, c, i] => nearestInput {by} {c} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ = \[by, f, i] => pageBy {by} {f} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS FZ) = \[by, f, i] => pageFormOf {by} {f} {i}
knotSteps KRelation (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS (FS FZ)) = \[by, f, i] => pageInput {by} {f} {i}
knotSteps KRowsArgument FZ FZ = \[n, v] => rowsArgumentName {n} {v}
knotSteps KRowsArgument FZ (FS FZ) = \[n, v] => rowsArgumentValue {n} {v}
knotSteps KRule FZ FZ = \[as, p, s] => ruleAtoms {as} {p} {s}
knotSteps KRule FZ (FS FZ) = \[as, p, s] => ruleProjection {as} {p} {s}
knotSteps KRule FZ (FS (FS FZ)) = \[as, p, s] => ruleSelection {as} {p} {s}
knotSteps KSource FZ FZ = \[n] => sourceRelationName {n}
knotSteps KSource (FS FZ) FZ = \[bs, n, rs] => sourceQueryBind {bs} {n} {rs}
knotSteps KSource (FS FZ) (FS FZ) = \[bs, n, rs] => sourceQueryName {bs} {n} {rs}
knotSteps KSource (FS FZ) (FS (FS FZ)) = \[bs, n, rs] => sourceQueryRows {bs} {n} {rs}
knotSteps KSource (FS (FS FZ)) FZ = \[n] => sourceRelationParamName {n}
knotSteps KSource (FS (FS (FS FZ))) FZ = \[n] => sourceLetName {n}
knotSteps KSource (FS (FS (FS (FS (FS FZ))))) FZ = \[as, f] => sourceCallArgs {as} {f}
knotSteps KSource (FS (FS (FS (FS (FS FZ))))) (FS FZ) = \[as, f] => sourceCallFunction {as} {f}
knotSteps KSource (FS (FS (FS (FS (FS (FS FZ)))))) FZ = \[p, t] => restPrefix {p} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS FZ)))))) (FS FZ) = \[p, t] => restText {p} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ = \[h, l] => seriesHigh {h} {l}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS FZ) = \[h, l] => seriesLow {h} {l}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) FZ = \[s, t] => splitSeparator {s} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS FZ) = \[s, t] => splitText {s} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) FZ = \[s, t] => splitLastSeparator {s} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) (FS FZ) = \[s, t] => splitLastText {s} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) FZ = \[t] => tokensText {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) FZ = \[r] => sourceAddedRelation {r}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) FZ = \[c, t] => sourceSumArmCell {c} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS FZ) = \[c, t] => sourceSumArmTag {c} {t}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) FZ = \[r] => sourceRequestRoot {r}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) FZ = \[f, r] => sourceRequestSequenceField {r} {f}
knotSteps KSource (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) (FS FZ) = \[f, r] => sourceRequestSequenceRoot {r} {f}
knotSteps KSpawn FZ FZ = \[i, t] => spawnOneInput {i} {t}
knotSteps KSpawn FZ (FS FZ) = \[i, t] => spawnOneTarget {i} {t}
knotSteps KSpawn (FS FZ) FZ = \[i, o, s, t] => spawnEachInput {i} {o} {s} {t}
knotSteps KSpawn (FS FZ) (FS FZ) = \[i, o, s, t] => spawnEachOf {i} {o} {s} {t}
knotSteps KSpawn (FS FZ) (FS (FS FZ)) = \[i, o, s, t] => spawnEachSequence {i} {o} {s} {t}
knotSteps KSpawn (FS FZ) (FS (FS (FS FZ))) = \[i, o, s, t] => spawnEachTarget {i} {o} {s} {t}
knotSteps KSpawn (FS (FS FZ)) FZ = \[as, a] => spawnByArmArms {as} {a}
knotSteps KSpawn (FS (FS FZ)) (FS FZ) = \[as, a] => spawnByArmAttribute {as} {a}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) FZ = \[p] => numericPrecision {p}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))) FZ = \[b, ps] => textBytes {b} {ps}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))) (FS FZ) = \[b, ps] => textPatterns {b} {ps}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))) FZ = \[e] => rangeEndpoint {e}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))) FZ = \[d] => vectorDimensions {d}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) FZ = \[b, c] => byteaBytes {b} {c}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) (FS FZ) = \[b, c] => byteaContent {b} {c}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))) FZ = \[c] => searchConfiguration {c}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))) FZ = \[n] => refinementTypeName {n}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))) FZ = \[n] => sumTypeName {n}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))) FZ = \[n, o] => enumTypeName {n} {o}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))))) (FS FZ) = \[n, o] => enumTypeOnly {n} {o}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))) FZ = \[e] => setTypeEnumeration {e}
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FZ))))))))))))))))))))))))) FZ = \[fs] => patternTypeFlags {fs}
knotSteps KValue FZ FZ = \[t] => valueTextText {t}
knotSteps KValue (FS FZ) FZ = \[i] => valueIntegerText {i}
knotSteps KValue (FS (FS FZ)) FZ = \[d] => valueDecimalText {d}
knotSteps KValue (FS (FS (FS FZ))) FZ = \[b] => valueBooleanValue {b}
knotSteps KValue (FS (FS (FS (FS FZ)))) FZ = \[x, t] => shapeStep (knotShape KValue)
  (There $ There $ There $ There $ Here [x, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MKind MHere)
knotSteps KValue (FS (FS (FS (FS FZ)))) (FS FZ) = \[x, t] => shapeStep (knotShape KValue)
  (There $ There $ There $ There $ Here [x, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MKind $ MThere MHere)
knotSteps KByteBound FZ FZ impossible
knotSteps KByteContent FZ FZ impossible
knotSteps KByteContent (FS FZ) FZ impossible
knotSteps KEnumSubset FZ FZ impossible
knotSteps KExpr (FS (FS (FS (FS FZ)))) FZ impossible
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) FZ impossible
knotSteps KExpr (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) FZ impossible
knotSteps KHead (FS FZ) FZ impossible
knotSteps KHead (FS (FS FZ)) FZ impossible
knotSteps KNumericPrecision FZ FZ impossible
knotSteps KNumericPrecision (FS FZ) FZ impossible
knotSteps KSource (FS (FS (FS (FS FZ)))) FZ impossible
knotSteps KType FZ FZ impossible
knotSteps KType (FS FZ) FZ impossible
knotSteps KType (FS (FS FZ)) FZ impossible
knotSteps KType (FS (FS (FS FZ))) FZ impossible
knotSteps KType (FS (FS (FS (FS FZ)))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS FZ))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS FZ)))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) FZ impossible
knotSteps KType (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))))))))) FZ impossible

||| Every member of every arm of every outer object, by its named step, as knotSteps is for the knots.
0 outerSteps : (o : Outer) -> Exhaustive (outerShape o)
outerSteps OCheck (FS FZ) FZ = \[p] => checkPredicateAt {p}
outerSteps ORefinement FZ FZ = \[b, c, n] => refinementBase {r = MkRefinement n b c}
outerSteps ORefinement FZ (FS FZ) = \[b, c, n] => refinementCheck {r = MkRefinement n b c}
outerSteps ORefinement FZ (FS (FS FZ)) = \[b, c, n] => refinementName {r = MkRefinement n b c}
outerSteps OEnumValues FZ FZ = \[vs] => valuesOrderedValues {vs}
outerSteps OEnumValues (FS FZ) FZ = \[vs] => valuesUnorderedValues {vs}
outerSteps OEnumeration FZ FZ = \[n, v] => enumerationName {e = MkEnumeration n v}
outerSteps OEnumeration FZ (FS FZ) = \[n, v] => enumerationValues {e = MkEnumeration n v}
outerSteps OSumArm FZ FZ = \[as, c, t] => sumArmAttributes {a = MkSumArm t as c}
outerSteps OSumArm FZ (FS FZ) = \[as, c, t] => sumArmCheck {a = MkSumArm t as c}
outerSteps OSumArm FZ (FS (FS FZ)) = \[as, c, t] => sumArmTag {a = MkSumArm t as c}
outerSteps OSumType FZ FZ = \[as, n, t] => sumTypeArms {s = MkSumType n t as}
outerSteps OSumType FZ (FS FZ) = \[as, n, t] => sumTypeNameAt {s = MkSumType n t as}
outerSteps OSumType FZ (FS (FS FZ)) = \[as, n, t] => sumTypeTags {s = MkSumType n t as}
outerSteps OParamType FZ FZ = \[t] => paramScalarType {t}
outerSteps OParamType (FS FZ) FZ = \[h] => paramRelationHeading {h}
outerSteps OParam FZ FZ = \[n, t] => paramNameAt {p = MkParam n t}
outerSteps OParam FZ (FS FZ) = \[n, t] => paramTypeAt {p = MkParam n t}
outerSteps OQuery FZ FZ = \[b, c, g, n, ps, pr, sc] => queryBody {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS FZ) = \[b, c, g, n, ps, pr, sc] => queryCardinality {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS (FS FZ)) = \[b, c, g, n, ps, pr, sc] => queryGates {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS (FS (FS FZ))) = \[b, c, g, n, ps, pr, sc] => queryName {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS (FS (FS (FS FZ)))) = \[b, c, g, n, ps, pr, sc] => queryParams {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS (FS (FS (FS (FS FZ))))) = \[b, c, g, n, ps, pr, sc] => queryPremise {q = MkQuery n c ps b g sc pr}
outerSteps OQuery FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[b, c, g, n, ps, pr, sc] => queryScans {q = MkQuery n c ps b g sc pr}
outerSteps OSnapshotBody FZ FZ = \[b0, c, n, sc] => snapshotBodyRelation {b = MkSnapshotBody n c b0 sc}
outerSteps OSnapshotBody FZ (FS FZ) = \[b0, c, n, sc] => snapshotBodyCardinality {b = MkSnapshotBody n c b0 sc}
outerSteps OSnapshotBody FZ (FS (FS FZ)) = \[b0, c, n, sc] => snapshotBodyName {b = MkSnapshotBody n c b0 sc}
outerSteps OSnapshotBody FZ (FS (FS (FS FZ))) = \[b0, c, n, sc] => snapshotBodyScans {b = MkSnapshotBody n c b0 sc}
outerSteps OSnapshot FZ FZ = \[bs, n, ps] => snapshotBodies {s = MkSnapshot n ps bs}
outerSteps OSnapshot FZ (FS FZ) = \[bs, n, ps] => snapshotNameAt {s = MkSnapshot n ps bs}
outerSteps OSnapshot FZ (FS (FS FZ)) = \[bs, n, ps] => snapshotParams {s = MkSnapshot n ps bs}
outerSteps OClocking (FS FZ) FZ = \[g] => clockUnderGroupLockGroup {g}
outerSteps OWriteMode FZ FZ = \[c] => writeInsertOnlyClock {c}
outerSteps OWriteMode (FS FZ) FZ = \[g] => writeMutableLockGroup {g}
outerSteps OPositionOrder (FS FZ) FZ = \[a] => positionByAttribute {a}
outerSteps OWriting (FS (FS (FS FZ))) FZ = \[e] => writingComputedExpr {e}
outerSteps OWriting (FS (FS (FS (FS (FS FZ))))) FZ = \[v] => writingAccumulatedStart {v}
outerSteps OSequenceWriting (FS FZ) FZ = \[o] => sequencePositionOrder {o}
outerSteps OBaseAttribute FZ FZ = \[n, t, w] => baseAttributeName {a = MkBaseAttribute n t w}
outerSteps OBaseAttribute FZ (FS FZ) = \[n, t, w] => baseAttributeType {a = MkBaseAttribute n t w}
outerSteps OBaseAttribute FZ (FS (FS FZ)) = \[n, t, w] => baseAttributeWriting {a = MkBaseAttribute n t w}
outerSteps OImportSource FZ FZ = \[d, i, p, s0] => importSourceDefinition {s = MkImportSource i s0 p d}
outerSteps OImportSource FZ (FS FZ) = \[d, i, p, s0] => importSourceInstallation {s = MkImportSource i s0 p d}
outerSteps OImportSource FZ (FS (FS FZ)) = \[d, i, p, s0] => importSourcePublication {s = MkImportSource i s0 p d}
outerSteps OImportSource FZ (FS (FS (FS FZ))) = \[d, i, p, s0] => importSourcePublicationSchema {s = MkImportSource i s0 p d}
outerSteps OImportPin (FS FZ) FZ = \[d] => importPinPinnedDigest {d}
outerSteps ODerivedKey (FS FZ) FZ = \[as] => derivedKeyDeclaredAttributes {as}
outerSteps ODefinition FZ FZ = \[as, k, m] => definitionBaseAttributes {as} {k} {m}
outerSteps ODefinition FZ (FS FZ) = \[as, k, m] => definitionBaseKey {as} {k} {m}
outerSteps ODefinition FZ (FS (FS FZ)) = \[as, k, m] => definitionBaseWriteMode {as} {k} {m}
outerSteps ODefinition (FS FZ) FZ = \[b, g, h, k] => definitionDerivedBody {b} {g} {h} {k}
outerSteps ODefinition (FS FZ) (FS FZ) = \[b, g, h, k] => definitionDerivedGates {b} {g} {h} {k}
outerSteps ODefinition (FS FZ) (FS (FS FZ)) = \[b, g, h, k] => definitionDerivedHeading {b} {g} {h} {k}
outerSteps ODefinition (FS FZ) (FS (FS (FS FZ))) = \[b, g, h, k] => definitionDerivedKey {b} {g} {h} {k}
outerSteps ODefinition (FS (FS FZ)) FZ = \[h, k, s] => definitionImportedHeading {h} {k} {s}
outerSteps ODefinition (FS (FS FZ)) (FS FZ) = \[h, k, s] => definitionImportedKey {h} {k} {s}
outerSteps ODefinition (FS (FS FZ)) (FS (FS FZ)) = \[h, k, s] => definitionImportedSource {h} {k} {s}
outerSteps ORelation FZ FZ = \[d, n] => relationDefinition {r = MkRelation n d}
outerSteps ORelation FZ (FS FZ) = \[d, n] => relationNameAt {r = MkRelation n d}
outerSteps OTerm FZ FZ = \[a] => termAttributeAttribute {a}
outerSteps OTerm (FS FZ) FZ = \[a] => termOverlapAttribute {a}
outerSteps OTerm (FS (FS FZ)) FZ = \[a] => termPredAttribute {a}
outerSteps OTerm (FS (FS (FS FZ))) FZ = \[a, f, t] => termSumFieldAttribute {a} {t} {f}
outerSteps OTerm (FS (FS (FS FZ))) (FS FZ) = \[a, f, t] => termSumFieldField {a} {t} {f}
outerSteps OTerm (FS (FS (FS FZ))) (FS (FS FZ)) = \[a, f, t] => termSumFieldTag {a} {t} {f}
outerSteps OSide FZ FZ = \[r, t, w] => sideRelation {s = MkSide r t w}
outerSteps OSide FZ (FS FZ) = \[r, t, w] => sideTerms {s = MkSide r t w}
outerSteps OSide FZ (FS (FS FZ)) = \[r, t, w] => sideWhere {s = MkSide r t w}
outerSteps OSlots FZ FZ = \[c, o] => slotsCount {s = MkSlots o c}
outerSteps OSlots FZ (FS FZ) = \[c, o] => slotsOwner {s = MkSlots o c}
outerSteps OForeignRootTarget FZ FZ = \[p] => foreignRootTargetProgram {p}
outerSteps OForeignRootTarget (FS FZ) FZ = \[p] => foreignRootTargetPrincipal {p}
outerSteps OConstraintRule FZ FZ = \[s] => ruleKeySide {s}
outerSteps OConstraintRule (FS FZ) FZ = \[f, t] => ruleInclusionFrom {f} {t}
outerSteps OConstraintRule (FS FZ) (FS FZ) = \[f, t] => ruleInclusionTo {f} {t}
outerSteps OConstraintRule (FS (FS FZ)) FZ = \[p, r] => ruleTuplePredicate {p} {r}
outerSteps OConstraintRule (FS (FS FZ)) (FS FZ) = \[p, r] => ruleTupleRelation {p} {r}
outerSteps OConstraintRule (FS (FS (FS FZ))) FZ = \[v] => ruleDenialViolations {v}
outerSteps OConstraintRule (FS (FS (FS (FS FZ)))) FZ = \[r] => ruleFirstWriterWinsKeyRelation {r}
outerSteps OConstraintRule (FS (FS (FS (FS (FS FZ))))) FZ = \[a, r, w] => ruleDenseSequenceAttribute {a} {r} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS FZ))))) (FS FZ) = \[a, r, w] => ruleDenseSequenceRelation {a} {r} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS FZ))))) (FS (FS FZ)) = \[a, r, w] => ruleDenseSequenceWriting {a} {r} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS FZ)))))) FZ = \[m, s, w] => ruleSequenceMember {m} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS FZ)))))) (FS FZ) = \[m, s, w] => ruleSequenceSlots {m} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS FZ)))))) (FS (FS FZ)) = \[m, s, w] => ruleSequenceWriting {m} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ = \[m, r, s, w] => ruleHierarchyMember {m} {r} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS FZ) = \[m, r, s, w] => ruleHierarchyRoot {m} {r} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS (FS FZ)) = \[m, r, s, w] => ruleHierarchySlots {m} {r} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS (FS (FS FZ))) = \[m, r, s, w] => ruleHierarchyWriting {m} {r} {s} {w}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) FZ = \[e, f, m, s] => ruleFoldEnd {e} {f} {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS FZ) = \[e, f, m, s] => ruleFoldFamily {e} {f} {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS (FS FZ)) = \[e, f, m, s] => ruleFoldMonoid {e} {f} {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS (FS (FS FZ))) = \[e, f, m, s] => ruleFoldStep {e} {f} {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) FZ = \[m, s] => ruleCountedMember {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) (FS FZ) = \[m, s] => ruleCountedSlots {m} {s}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) FZ = \[c, g, r] => ruleErasableLinkColumns {c} {g} {r}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) (FS FZ) = \[c, g, r] => ruleErasableLinkLockGroup {c} {g} {r}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) (FS (FS FZ)) = \[c, g, r] => ruleErasableLinkRelation {c} {g} {r}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) FZ = \[b, g] => ruleEraseGuardBlocker {b} {g}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) (FS FZ) = \[b, g] => ruleEraseGuardLockGroup {b} {g}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) FZ = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetLockScope {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS FZ) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxGrowth {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS FZ)) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxHeapFetches {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS FZ))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxIndexSeeks {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS (FS FZ)))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxMaterializations {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS (FS (FS FZ))))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxStatements {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS (FS (FS (FS FZ)))))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxTrips {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetMaxUnboundedPasses {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) = \[ls, mg, mh, mi, mm, ms, mt, mu, p] => ruleActionBudgetProgram {p} {mt} {mi} {mh} {mg} {mu} {mm} {ms} {ls}
outerSteps OConstraintRule (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) FZ = \[t] => ruleNoForeignRootTarget {t}
outerSteps OConstraint FZ FZ = \[d, n, r] => constraintDisclosure {c = MkConstraint n d r}
outerSteps OConstraint FZ (FS FZ) = \[d, n, r] => constraintName {c = MkConstraint n d r}
outerSteps OConstraint FZ (FS (FS FZ)) = \[d, n, r] => constraintRuleAt {c = MkConstraint n d r}
outerSteps OLocking (FS FZ) FZ = \[b] => lockingBulkBy {b}
outerSteps ORetention (FS FZ) FZ = \[b, i] => retentionErasableBy {b} {i}
outerSteps ORetention (FS FZ) (FS FZ) = \[b, i] => retentionErasableIdentity {b} {i}
outerSteps OLockGroup FZ FZ = \[f, k, l, n, r] => lockGroupFirstInsert {g = MkLockGroup n k f l r}
outerSteps OLockGroup FZ (FS FZ) = \[f, k, l, n, r] => lockGroupKey {g = MkLockGroup n k f l r}
outerSteps OLockGroup FZ (FS (FS FZ)) = \[f, k, l, n, r] => lockGroupLocking {g = MkLockGroup n k f l r}
outerSteps OLockGroup FZ (FS (FS (FS FZ))) = \[f, k, l, n, r] => lockGroupName {g = MkLockGroup n k f l r}
outerSteps OLockGroup FZ (FS (FS (FS (FS FZ)))) = \[f, k, l, n, r] => lockGroupRetention {g = MkLockGroup n k f l r}
outerSteps OFnReturns FZ FZ = \[t] => returnsScalarType {t}
outerSteps OFnReturns (FS FZ) FZ = \[h, r] => returnsRelationHeading {h} {r}
outerSteps OFnReturns (FS FZ) (FS FZ) = \[h, r] => returnsRelationRows {h} {r}
outerSteps OFn FZ FZ = \[a, b, l, n, r, v] => fnArgs {f = MkFn n a r l v b}
outerSteps OFn FZ (FS FZ) = \[a, b, l, n, r, v] => fnBody {f = MkFn n a r l v b}
outerSteps OFn FZ (FS (FS FZ)) = \[a, b, l, n, r, v] => fnLanguage {f = MkFn n a r l v b}
outerSteps OFn FZ (FS (FS (FS FZ))) = \[a, b, l, n, r, v] => fnName {f = MkFn n a r l v b}
outerSteps OFn FZ (FS (FS (FS (FS FZ)))) = \[a, b, l, n, r, v] => fnReturns {f = MkFn n a r l v b}
outerSteps OFn FZ (FS (FS (FS (FS (FS FZ))))) = \[a, b, l, n, r, v] => fnVolatility {f = MkFn n a r l v b}
outerSteps OTuples FZ FZ = \[n] => tuplesParamName {n}
outerSteps OTuples (FS FZ) FZ = \[n] => tuplesLetName {n}
outerSteps OTuples (FS (FS FZ)) FZ = \[b] => tuplesExprBody {b}
outerSteps OBranch FZ FZ = \[g, t] => branchGuards {b = MkBranchDesc t g}
outerSteps OBranch FZ (FS FZ) = \[g, t] => branchTuples {b = MkBranchDesc t g}
outerSteps OChange FZ FZ = \[b, o, r] => changeBranches {c = MkChange o r b}
outerSteps OChange FZ (FS FZ) = \[b, o, r] => changeOpAt {c = MkChange o r b}
outerSteps OChange FZ (FS (FS FZ)) = \[b, o, r] => changeTarget {c = MkChange o r b}
outerSteps OChangeTarget FZ FZ = \[n] => targetRelationName {n}
outerSteps OChangeTarget (FS FZ) FZ = \[r] => targetRequestRoot {r}
outerSteps OChangeTarget (FS (FS FZ)) FZ = \[f, r] => targetRequestSequenceField {r} {f}
outerSteps OChangeTarget (FS (FS FZ)) (FS FZ) = \[f, r] => targetRequestSequenceRoot {r} {f}
outerSteps OLet FZ FZ = \[b, n] => letBody {l = MkLetDesc n b}
outerSteps OLet FZ (FS FZ) = \[b, n] => letName {l = MkLetDesc n b}
outerSteps OStratum FZ FZ = \[c, l] => stratumChanges {s = MkStratumDesc l c}
outerSteps OStratum FZ (FS FZ) = \[c, l] => stratumLets {s = MkStratumDesc l c}
outerSteps OReadBack FZ FZ = \[b, n] => readBackBody {r = MkReadBack n b}
outerSteps OReadBack FZ (FS FZ) = \[b, n] => readBackName {r = MkReadBack n b}
outerSteps OExpected FZ FZ = \[a, c, s] => expectedArm {e = MkExpected c a s}
outerSteps OExpected FZ (FS FZ) = \[a, c, s] => expectedConstraint {e = MkExpected c a s}
outerSteps OExpected FZ (FS (FS FZ)) = \[a, c, s] => expectedStatus {e = MkExpected c a s}
outerSteps OOutcomeArmKind (FS FZ) FZ = \[p, s] => outcomeArmKindRefusedPolarity {p} {s}
outerSteps OOutcomeArmKind (FS FZ) (FS FZ) = \[p, s] => outcomeArmKindRefusedStatus {p} {s}
outerSteps OOutcomeArmKind (FS (FS FZ)) FZ = \[p] => outcomeArmKindUnchangedPolarity {p}
outerSteps OOutcomeArm FZ FZ = \[n, b, k] => outcomeArmName {a = MkOutcomeArm n b k}
outerSteps OOutcomeArm FZ (FS FZ) = \[n, b, k] => outcomeArmBody {a = MkOutcomeArm n b k}
outerSteps OOutcomeArm FZ (FS (FS FZ)) = \[n, b, k] => outcomeArmKind {a = MkOutcomeArm n b k}
outerSteps OUpdateProgram FZ FZ = \[e, g, m, n, o, p, r, c] => updateProgramExpected {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS FZ) = \[e, g, m, n, o, p, r, c] => updateProgramGates {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS FZ)) = \[e, g, m, n, o, p, r, c] => updateProgramMode {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS (FS FZ))) = \[e, g, m, n, o, p, r, c] => updateProgramName {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS (FS (FS FZ)))) = \[e, g, m, n, o, p, r, c] => updateProgramOutcome {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS (FS (FS (FS FZ))))) = \[e, g, m, n, o, p, r, c] => updateProgramParams {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[e, g, m, n, o, p, r, c] => updateProgramReads {u = MkUpdateProgram n m p c r e g o}
outerSteps OUpdateProgram FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[e, g, m, n, o, p, r, c] => updateProgramStrata {u = MkUpdateProgram n m p c r e g o}
outerSteps OTokenAt (FS FZ) FZ = \[c] => tokenAtClaim {c}
outerSteps OClaimsSource FZ FZ = \[a] => sourceTokenAt {a}
outerSteps OClaimArm FZ FZ = \[as, n] => claimArmAttributes {a = MkClaimArm n as}
outerSteps OClaimArm FZ (FS FZ) = \[as, n] => claimArmName {a = MkClaimArm n as}
outerSteps OClaimsShape (FS FZ) FZ = \[xs] => claimsShapeArmsAt {xs}
outerSteps OClaims FZ FZ = \[a, n, h, s] => claimsAttributes {c = MkClaims n a h s}
outerSteps OClaims FZ (FS FZ) = \[a, n, h, s] => claimsName {c = MkClaims n a h s}
outerSteps OClaims FZ (FS (FS FZ)) = \[a, n, h, s] => claimsShape {c = MkClaims n a h s}
outerSteps OClaims FZ (FS (FS (FS FZ))) = \[a, n, h, s] => claimsSource {c = MkClaims n a h s}
outerSteps OPolicyTuples FZ FZ = \[p] => policyAdmitsPredicate {p}
outerSteps OPolicyTuples (FS (FS FZ)) FZ = \[p] => policyWherePredicate {p}
outerSteps OPolicy FZ FZ = \[p0, r, u] => policyPrincipal {p = MkPolicy p0 r u}
outerSteps OPolicy FZ (FS FZ) = \[p0, r, u] => policyRelation {p = MkPolicy p0 r u}
outerSteps OPolicy FZ (FS (FS FZ)) = \[p0, r, u] => policyRowsAt {p = MkPolicy p0 r u}
outerSteps ORelease FZ FZ = \[r0] => releaseRelation {r = MkRelease r0 ReleaseGuarded}
outerSteps ORelease (FS FZ) FZ = \[r0] => releaseRelation {r = MkRelease r0 ReleaseInteractive}
outerSteps OPrincipal FZ FZ = \[c, h, n, o, r, l, q, sc, u] => principalClaims {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS FZ) = \[c, h, n, o, r, l, q, sc, u] => principalHiddenReads {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS FZ)) = \[c, h, n, o, r, l, q, sc, u] => principalName {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS FZ))) = \[c, h, n, o, r, l, q, sc, u] => principalOpens {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS (FS FZ)))) = \[c, h, n, o, r, l, q, sc, u] => principalReads {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS (FS (FS FZ))))) = \[c, h, n, o, r, l, q, sc, u] => principalReleases {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[c, h, n, o, r, l, q, sc, u] => principalRequests {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[c, h, n, o, r, l, q, sc, u] => principalScopes {p = MkPrincipal n c r u l h q sc o}
outerSteps OPrincipal FZ (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) = \[c, h, n, o, r, l, q, sc, u] => principalUpdates {p = MkPrincipal n c r u l h q sc o}
outerSteps OScope FZ FZ = \[a, c, r, t] => scopeAttribute {s = MkScope r c a t}
outerSteps OScope FZ (FS FZ) = \[a, c, r, t] => scopeClaims {s = MkScope r c a t}
outerSteps OScope FZ (FS (FS FZ)) = \[a, c, r, t] => scopeRefinement {s = MkScope r c a t}
outerSteps OScope FZ (FS (FS (FS FZ))) = \[a, c, r, t] => scopeThrough {s = MkScope r c a t}
outerSteps OScopeThrough (FS FZ) FZ = \[r, s, t] => throughRelation {r} {s} {t}
outerSteps OScopeThrough (FS FZ) (FS FZ) = \[r, s, t] => throughSource {r} {s} {t}
outerSteps OScopeThrough (FS FZ) (FS (FS FZ)) = \[r, s, t] => throughTarget {r} {s} {t}
outerSteps OLoginRole FZ FZ = \[c, n, p, s] => loginRoleConnections {l = MkLoginRole n p c s}
outerSteps OLoginRole FZ (FS FZ) = \[c, n, p, s] => loginRoleName {l = MkLoginRole n p c s}
outerSteps OLoginRole FZ (FS (FS FZ)) = \[c, n, p, s] => loginRolePrincipals {l = MkLoginRole n p c s}
outerSteps OLoginRole FZ (FS (FS (FS FZ))) = \[c, n, p, s] => loginRoleSlaMillis {l = MkLoginRole n p c s}
outerSteps OPsqlLogin FZ FZ = \[c, n, p, t] => psqlLoginConnections {l = MkPsqlLogin n p c t}
outerSteps OPsqlLogin FZ (FS FZ) = \[c, n, p, t] => psqlLoginName {l = MkPsqlLogin n p c t}
outerSteps OPsqlLogin FZ (FS (FS FZ)) = \[c, n, p, t] => psqlLoginPrincipals {l = MkPsqlLogin n p c t}
outerSteps OPsqlLogin FZ (FS (FS (FS FZ))) = \[c, n, p, t] => psqlLoginStatementTimeoutMillis {l = MkPsqlLogin n p c t}
outerSteps ORecipient FZ FZ = \[i, p] => recipientInstallation {r = MkRecipient i p}
outerSteps ORecipient FZ (FS FZ) = \[i, p] => recipientPrincipal {r = MkRecipient i p}
outerSteps OPublication FZ FZ = \[a, n, rs, r] => publicationAttributes {p = MkPublication n r a rs}
outerSteps OPublication FZ (FS FZ) = \[a, n, rs, r] => publicationName {p = MkPublication n r a rs}
outerSteps OPublication FZ (FS (FS FZ)) = \[a, n, rs, r] => publicationRecipients {p = MkPublication n r a rs}
outerSteps OPublication FZ (FS (FS (FS FZ))) = \[a, n, rs, r] => publicationRelation {p = MkPublication n r a rs}
outerSteps OWatch FZ FZ = \[f, n, q] => watchFreshnessMillis {w = MkWatch n q f}
outerSteps OWatch FZ (FS FZ) = \[f, n, q] => watchName {w = MkWatch n q f}
outerSteps OWatch FZ (FS (FS FZ)) = \[f, n, q] => watchQuery {w = MkWatch n q f}
outerSteps OToolUi (FS FZ) FZ = \[r, v] => uiAppResource {r} {v}
outerSteps OToolUi (FS FZ) (FS FZ) = \[r, v] => uiAppVisibility {r} {v}
outerSteps OToolUi (FS (FS FZ)) FZ = \[v] => uiViewlessVisibility {v}
outerSteps OConfirmOption FZ FZ = \[t, v] => confirmOptionTitle {o = MkConfirmOption v t}
outerSteps OConfirmOption FZ (FS FZ) = \[t, v] => confirmOptionValue {o = MkConfirmOption v t}
outerSteps OConfirmField FZ FZ = \[d, n, t] => fieldBooleanDescription {d} {n} {t}
outerSteps OConfirmField FZ (FS FZ) = \[d, n, t] => fieldBooleanName {d} {n} {t}
outerSteps OConfirmField FZ (FS (FS FZ)) = \[d, n, t] => fieldBooleanTitle {d} {n} {t}
outerSteps OConfirmField (FS FZ) FZ = \[d, n, t] => fieldTextDescription {d} {n} {t}
outerSteps OConfirmField (FS FZ) (FS FZ) = \[d, n, t] => fieldTextName {d} {n} {t}
outerSteps OConfirmField (FS FZ) (FS (FS FZ)) = \[d, n, t] => fieldTextTitle {d} {n} {t}
outerSteps OConfirmField (FS (FS FZ)) FZ = \[d, n, o, t] => fieldChoiceDescription {d} {n} {o} {t}
outerSteps OConfirmField (FS (FS FZ)) (FS FZ) = \[d, n, o, t] => fieldChoiceName {d} {n} {o} {t}
outerSteps OConfirmField (FS (FS FZ)) (FS (FS FZ)) = \[d, n, o, t] => fieldChoiceOptions {d} {n} {o} {t}
outerSteps OConfirmField (FS (FS FZ)) (FS (FS (FS FZ))) = \[d, n, o, t] => fieldChoiceTitle {d} {n} {o} {t}
outerSteps OConfirm (FS FZ) FZ = \[fs, m] => confirmElicitFields {fs} {m}
outerSteps OConfirm (FS FZ) (FS FZ) = \[fs, m] => confirmElicitMessage {fs} {m}
outerSteps OTool FZ FZ = \[c, p, t0, u] => toolConfirm {t = MkTool p t0 c u}
outerSteps OTool FZ (FS FZ) = \[c, p, t0, u] => toolProgram {t = MkTool p t0 c u}
outerSteps OTool FZ (FS (FS FZ)) = \[c, p, t0, u] => toolTitle {t = MkTool p t0 c u}
outerSteps OTool FZ (FS (FS (FS FZ))) = \[c, p, t0, u] => toolUi {t = MkTool p t0 c u}
outerSteps OSqlTool FZ FZ = \[a, b, l] => sqlToolAudit {q = MkSqlTool l b a}
outerSteps OSqlTool FZ (FS FZ) = \[a, b, l] => sqlToolBudget {q = MkSqlTool l b a}
outerSteps OSqlTool FZ (FS (FS FZ)) = \[a, b, l] => sqlToolLogin {q = MkSqlTool l b a}
outerSteps OCsp FZ FZ = \[b, bs, c0, cs, f, fs, r, rs] => cspBaseUri {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS FZ) = \[b, bs, c0, cs, f, fs, r, rs] => cspBaseUriSettings {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS FZ)) = \[b, bs, c0, cs, f, fs, r, rs] => cspConnect {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS (FS FZ))) = \[b, bs, c0, cs, f, fs, r, rs] => cspConnectSettings {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS (FS (FS FZ)))) = \[b, bs, c0, cs, f, fs, r, rs] => cspFrame {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS (FS (FS (FS FZ))))) = \[b, bs, c0, cs, f, fs, r, rs] => cspFrameSettings {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[b, bs, c0, cs, f, fs, r, rs] => cspResource {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OCsp FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[b, bs, c0, cs, f, fs, r, rs] => cspResourceSettings {c = MkCsp c0 r f b cs rs fs bs}
outerSteps OMcpResource FZ FZ = \[n, t] => resourceTextName {n} {t}
outerSteps OMcpResource FZ (FS FZ) = \[n, t] => resourceTextText {n} {t}
outerSteps OMcpResource (FS FZ) FZ = \[b, c, h, n] => resourceAppBorder {b} {c} {h} {n}
outerSteps OMcpResource (FS FZ) (FS FZ) = \[b, c, h, n] => resourceAppCsp {b} {c} {h} {n}
outerSteps OMcpResource (FS FZ) (FS (FS FZ)) = \[b, c, h, n] => resourceAppHtml {b} {c} {h} {n}
outerSteps OMcpResource (FS FZ) (FS (FS (FS FZ))) = \[b, c, h, n] => resourceAppName {b} {c} {h} {n}
outerSteps OPathSegment FZ FZ = \[t] => pathLiteralText {t}
outerSteps OPathSegment (FS FZ) FZ = \[n] => pathParamName {n}
outerSteps OQueryPresence (FS FZ) FZ = \[v] => queryDefaultedValue {v}
outerSteps OQueryParam FZ FZ = \[n, p, pr] => queryParamName {q = MkQueryParam n p pr}
outerSteps OQueryParam FZ (FS FZ) = \[n, p, pr] => queryParamParam {q = MkQueryParam n p pr}
outerSteps OQueryParam FZ (FS (FS FZ)) = \[n, p, pr] => queryParamPresence {q = MkQueryParam n p pr}
outerSteps OValidatorTarget (FS FZ) FZ = \[b] => validatorBodyName {b}
outerSteps ORouteCache (FS (FS FZ)) FZ = \[s] => cachePrivateMaxAgeSeconds {s}
outerSteps ORouteCache (FS (FS (FS (FS FZ)))) FZ = \[p, mf, sf, t] => cacheValidatorParam {p} {sf} {mf} {t}
outerSteps ORouteCache (FS (FS (FS (FS FZ)))) (FS FZ) = \[p, mf, sf, t] => cacheValidatorMatched {p} {sf} {mf} {t}
outerSteps ORouteCache (FS (FS (FS (FS FZ)))) (FS (FS FZ)) = \[p, mf, sf, t] => cacheValidatorStamp {p} {sf} {mf} {t}
outerSteps ORouteCache (FS (FS (FS (FS FZ)))) (FS (FS (FS FZ))) = \[p, mf, sf, t] => cacheValidatorTarget {p} {sf} {mf} {t}
outerSteps OIfMatch (FS FZ) FZ = \[n] => ifMatchParamName {n}
outerSteps ORoute FZ FZ = \[c, im, m, pa, pr, q, s] => routeCache {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS FZ) = \[c, im, m, pa, pr, q, s] => routeIfMatch {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS (FS FZ)) = \[c, im, m, pa, pr, q, s] => routeMethod {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS (FS (FS FZ))) = \[c, im, m, pa, pr, q, s] => routePath {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS (FS (FS (FS FZ)))) = \[c, im, m, pa, pr, q, s] => routeProgram {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS (FS (FS (FS (FS FZ))))) = \[c, im, m, pa, pr, q, s] => routeQuery {r = MkRoute c im m pa pr q s}
outerSteps ORoute FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[c, im, m, pa, pr, q, s] => routeStatus {r = MkRoute c im m pa pr q s}
outerSteps OEndpoint FZ FZ = \[a, d, n, rs, qs, t, ts] => endpointMcpApps {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS FZ) = \[a, d, n, rs, qs, t, ts] => endpointMcpDescription {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS (FS FZ)) = \[a, d, n, rs, qs, t, ts] => endpointMcpName {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS (FS (FS FZ))) = \[a, d, n, rs, qs, t, ts] => endpointMcpResources {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS (FS (FS (FS FZ)))) = \[a, d, n, rs, qs, t, ts] => endpointMcpSqlTools {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS (FS (FS (FS (FS FZ))))) = \[a, d, n, rs, qs, t, ts] => endpointMcpTitle {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[a, d, n, rs, qs, t, ts] => endpointMcpTools {a} {d} {n} {rs} {qs} {t} {ts}
outerSteps OEndpoint (FS FZ) FZ = \[l, n, p, rs] => endpointHttpLoginRole {l} {n} {p} {rs}
outerSteps OEndpoint (FS FZ) (FS FZ) = \[l, n, p, rs] => endpointHttpName {l} {n} {p} {rs}
outerSteps OEndpoint (FS FZ) (FS (FS FZ)) = \[l, n, p, rs] => endpointHttpPrincipal {l} {n} {p} {rs}
outerSteps OEndpoint (FS FZ) (FS (FS (FS FZ))) = \[l, n, p, rs] => endpointHttpRoutes {l} {n} {p} {rs}
outerSteps OFlowType FZ FZ = \[t] => flowTypeOfType {t}
outerSteps OFlowType (FS FZ) FZ = \[vs] => flowTypeValuesValues {vs}
outerSteps OFlowAttribute FZ FZ = \[n, t] => flowAttributeName {a = MkFlowAttribute n t}
outerSteps OFlowAttribute FZ (FS FZ) = \[n, t] => flowAttributeType {a = MkFlowAttribute n t}
outerSteps OElement FZ FZ = \[t] => elementValueType {t}
outerSteps OElement (FS FZ) FZ = \[as] => elementTupleAttributes {as}
outerSteps OTaggedArm FZ FZ = \[as, t] => taggedArmAttributes {a = MkTaggedArm t as}
outerSteps OTaggedArm FZ (FS FZ) = \[as, t] => taggedArmTag {a = MkTaggedArm t as}
outerSteps OPayloadAttribute FZ FZ = \[n, t] => payloadFlatName {n} {t}
outerSteps OPayloadAttribute FZ (FS FZ) = \[n, t] => payloadFlatType {n} {t}
outerSteps OPayloadAttribute (FS FZ) FZ = \[e, n] => payloadSequenceElement {e} {n}
outerSteps OPayloadAttribute (FS FZ) (FS FZ) = \[e, n] => payloadSequenceName {e} {n}
outerSteps OPayloadAttribute (FS (FS FZ)) FZ = \[as, n] => payloadTaggedArms {as} {n}
outerSteps OPayloadAttribute (FS (FS FZ)) (FS FZ) = \[as, n] => payloadTaggedName {as} {n}
outerSteps OPayload FZ FZ = \[as] => payloadAttributes {p = MkPayload as}
outerSteps OErrorPayload (FS FZ) FZ = \[p] => errorPayloadPayload {p}
outerSteps ODue (FS FZ) FZ = \[m] => dueAfterMillis {m}
outerSteps ODue (FS (FS FZ)) FZ = \[a] => dueAtAttribute {a}
outerSteps OClockEntry FZ FZ = \[p, r] => clockEntryParam {c = MkClockEntry p r}
outerSteps OClockEntry FZ (FS FZ) = \[p, r] => clockEntryResolution {c = MkClockEntry p r}
outerSteps OConflict FZ FZ = \[a, e] => conflictArm {c = MkConflict a e}
outerSteps OConflict FZ (FS FZ) = \[a, e] => conflictEnd {c = MkConflict a e}
outerSteps OCommit (FS FZ) FZ = \[c, cf, u] => commitThroughClock {c} {cf} {u}
outerSteps OCommit (FS FZ) (FS FZ) = \[c, cf, u] => commitThroughConflicts {c} {cf} {u}
outerSteps OCommit (FS FZ) (FS (FS FZ)) = \[c, cf, u] => commitThroughUpdateProgram {c} {cf} {u}
outerSteps OFlowRows FZ FZ = \[p, s, t] => flowRowsParam {r = MkFlowRows p s t}
outerSteps OFlowRows FZ (FS FZ) = \[p, s, t] => flowRowsSequence {r = MkFlowRows p s t}
outerSteps OFlowRows FZ (FS (FS FZ)) = \[p, s, t] => flowRowsTuple {r = MkFlowRows p s t}
outerSteps OFlowRead FZ FZ = \[b, n, q, rs] => flowReadBind {r = MkFlowRead n q b rs}
outerSteps OFlowRead FZ (FS FZ) = \[b, n, q, rs] => flowReadName {r = MkFlowRead n q b rs}
outerSteps OFlowRead FZ (FS (FS FZ)) = \[b, n, q, rs] => flowReadQuery {r = MkFlowRead n q b rs}
outerSteps OFlowRead FZ (FS (FS (FS FZ))) = \[b, n, q, rs] => flowReadRows {r = MkFlowRead n q b rs}
outerSteps OKeyedRow FZ FZ = \[k, r] => keyedRowKey {a = MkKeyedRow r k}
outerSteps OKeyedRow FZ (FS FZ) = \[k, r] => keyedRowRelation {a = MkKeyedRow r k}
outerSteps OTask FZ FZ = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskAwaits {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FZ)) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskCommit {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FZ))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskDue {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FZ)))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskError {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FZ))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskFounded {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FZ)))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskInput {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FZ))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskName {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FS (FZ)))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskOutput {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FS (FS (FZ))))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskReads {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FZ)))))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskRetry {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FZ))))))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskUses {t = MkTask n i o e r aw fo u re w d c}
outerSteps OTask FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FZ)))))))))))) = \[aw, c, d, e, fo, i, n, o, r, re, u, w] => taskWaits {t = MkTask n i o e r aw fo u re w d c}
outerSteps OFinish FZ FZ = \[c, e, o, r, re, u, w] => finishCommit {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS FZ) = \[c, e, o, r, re, u, w] => finishError {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS (FS FZ)) = \[c, e, o, r, re, u, w] => finishOutput {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS (FS (FS FZ))) = \[c, e, o, r, re, u, w] => finishReads {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS (FS (FS (FS FZ)))) = \[c, e, o, r, re, u, w] => finishRetry {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS (FS (FS (FS (FS FZ))))) = \[c, e, o, r, re, u, w] => finishUses {f = MkFinish r o e u re w c}
outerSteps OFinish FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[c, e, o, r, re, u, w] => finishWaits {f = MkFinish r o e u re w c}
outerSteps OTaskGroup FZ FZ = \[f, i, n, s] => taskGroupFinish {g = MkTaskGroup n i s f}
outerSteps OTaskGroup FZ (FS FZ) = \[f, i, n, s] => taskGroupInput {g = MkTaskGroup n i s f}
outerSteps OTaskGroup FZ (FS (FS FZ)) = \[f, i, n, s] => taskGroupName {g = MkTaskGroup n i s f}
outerSteps OTaskGroup FZ (FS (FS (FS FZ))) = \[f, i, n, s] => taskGroupStart {g = MkTaskGroup n i s f}
outerSteps OCronField (FS FZ) FZ = \[vs] => cronAtValues {vs}
outerSteps OCron FZ FZ = \[dm, dw, h, mi, mo] => cronDayOfMonth {c = MkCron mi h dm mo dw}
outerSteps OCron FZ (FS FZ) = \[dm, dw, h, mi, mo] => cronDayOfWeek {c = MkCron mi h dm mo dw}
outerSteps OCron FZ (FS (FS FZ)) = \[dm, dw, h, mi, mo] => cronHour {c = MkCron mi h dm mo dw}
outerSteps OCron FZ (FS (FS (FS FZ))) = \[dm, dw, h, mi, mo] => cronMinute {c = MkCron mi h dm mo dw}
outerSteps OCron FZ (FS (FS (FS (FS FZ)))) = \[dm, dw, h, mi, mo] => cronMonth {c = MkCron mi h dm mo dw}
outerSteps OTrigger FZ FZ = \[c, m] => triggerScheduleCron {c} {m}
outerSteps OTrigger FZ (FS FZ) = \[c, m] => triggerScheduleMembers {c} {m}
outerSteps ORootSource (FS FZ) FZ = \[k, q] => rootDerivedKey {k} {q}
outerSteps ORootSource (FS FZ) (FS FZ) = \[k, q] => rootDerivedQuery {k} {q}
outerSteps OExclusive (FS FZ) FZ = \[c, k] => exclusiveContended {c} {k}
outerSteps OExclusive (FS FZ) (FS FZ) = \[c, k] => exclusiveKey {c} {k}
outerSteps OWindow (FS FZ) FZ = \[c, o] => windowUtcHoursCloses {c} {o}
outerSteps OWindow (FS FZ) (FS FZ) = \[c, o] => windowUtcHoursOpens {c} {o}
outerSteps OPrecondition (FS FZ) FZ = \[fs] => preconditionIdleFlows {fs}
outerSteps OPremise FZ FZ = \[r] => premiseHeldRelation {r}
outerSteps ORoot FZ FZ = \[e, f, i, n, p, s, st, t, w] => rootExclusive {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS FZ) = \[e, f, i, n, p, s, st, t, w] => rootFinish {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS FZ)) = \[e, f, i, n, p, s, st, t, w] => rootInput {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS FZ))) = \[e, f, i, n, p, s, st, t, w] => rootName {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS (FS FZ)))) = \[e, f, i, n, p, s, st, t, w] => rootPrecondition {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS (FS (FS FZ))))) = \[e, f, i, n, p, s, st, t, w] => rootSourceAt {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[e, f, i, n, p, s, st, t, w] => rootStart {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[e, f, i, n, p, s, st, t, w] => rootTrigger {r = MkRoot n t s i st f e w p}
outerSteps ORoot FZ (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) = \[e, f, i, n, p, s, st, t, w] => rootWindow {r = MkRoot n t s i st f e w p}
outerSteps OEdge FZ FZ = \[f, n, s, t] => edgeFrom {e = MkEdge n f t s}
outerSteps OEdge FZ (FS FZ) = \[f, n, s, t] => edgeName {e = MkEdge n f t s}
outerSteps OEdge FZ (FS (FS FZ)) = \[f, n, s, t] => edgeSpawns {e = MkEdge n f t s}
outerSteps OEdge FZ (FS (FS (FS FZ))) = \[f, n, s, t] => edgeTo {e = MkEdge n f t s}
outerSteps OFlowResource FZ FZ = \[n, s] => flowResourceName {r = MkFlowResource n s}
outerSteps OFlowResource FZ (FS FZ) = \[n, s] => flowResourceSeats {r = MkFlowResource n s}
outerSteps OFlow FZ FZ = \[e, g, n, p, r, ro, t, w] => flowEdges {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS FZ) = \[e, g, n, p, r, ro, t, w] => flowGroups {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS FZ)) = \[e, g, n, p, r, ro, t, w] => flowName {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS (FS FZ))) = \[e, g, n, p, r, ro, t, w] => flowPauseHandles {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS (FS (FS FZ)))) = \[e, g, n, p, r, ro, t, w] => flowResources {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS (FS (FS (FS FZ))))) = \[e, g, n, p, r, ro, t, w] => flowRoots {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[e, g, n, p, r, ro, t, w] => flowTasks {f = MkFlow n w t g ro e r p}
outerSteps OFlow FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[e, g, n, p, r, ro, t, w] => flowWriter {f = MkFlow n w t g ro e r p}
outerSteps OSchema FZ FZ = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaBases {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS FZ) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaClaims {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS FZ)) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaConstraints {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS FZ))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaEndpoints {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS FZ)))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaEnumerations {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS FZ))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaFlows {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS FZ)))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaFunctions {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS FZ))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaLockGroups {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaLoginRoles {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaNameAt {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaPolicies {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaPrincipals {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaPsqlLogins {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaPublications {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaQueries {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaRefinements {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaRelations {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaSnapshots {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaSums {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaUpdatePrograms {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OSchema FZ (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))))))))) = \[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] => schemaWatches {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w}
outerSteps OPgSchemaBinding FZ FZ = \[l, p] => pgSchemaBindingLayer {b = MkPgSchemaBinding l p}
outerSteps OPgSchemaBinding FZ (FS FZ) = \[l, p] => pgSchemaBindingPgSchema {b = MkPgSchemaBinding l p}
outerSteps ORaw FZ FZ = \[n, ss] => rawRoot {r = MkRawDesc n ss}
outerSteps ORaw FZ (FS FZ) = \[n, ss] => rawSchemas {r = MkRawDesc n ss}
outerSteps OMappedRaw FZ FZ = \[bs, n, ss] => mappedRawPgSchemas {r = MkMappedRawDesc bs n ss}
outerSteps OMappedRaw FZ (FS FZ) = \[bs, n, ss] => mappedRawRoot {r = MkMappedRawDesc bs n ss}
outerSteps OMappedRaw FZ (FS (FS FZ)) = \[bs, n, ss] => mappedRawSchemas {r = MkMappedRawDesc bs n ss}
outerSteps OExport FZ FZ = \[e, m, n] => exportExport {x = MkExport DeclSchema Refl n m e}
outerSteps OExport FZ (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclSchema Refl n m e}
outerSteps OExport FZ (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclSchema Refl n m e}
outerSteps OExport (FS FZ) FZ = \[e, m, n] => exportExport {x = MkExport DeclRefinement Refl n m e}
outerSteps OExport (FS FZ) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclRefinement Refl n m e}
outerSteps OExport (FS FZ) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclRefinement Refl n m e}
outerSteps OExport (FS (FS FZ)) FZ = \[e, m, n] => exportExport {x = MkExport DeclEnumeration Refl n m e}
outerSteps OExport (FS (FS FZ)) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclEnumeration Refl n m e}
outerSteps OExport (FS (FS FZ)) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclEnumeration Refl n m e}
outerSteps OExport (FS (FS (FS FZ))) FZ = \[e, m, n] => exportExport {x = MkExport DeclSum Refl n m e}
outerSteps OExport (FS (FS (FS FZ))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclSum Refl n m e}
outerSteps OExport (FS (FS (FS FZ))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclSum Refl n m e}
outerSteps OExport (FS (FS (FS (FS FZ)))) FZ = \[e, m, n] => exportExport {x = MkExport DeclRelation Refl n m e}
outerSteps OExport (FS (FS (FS (FS FZ)))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclRelation Refl n m e}
outerSteps OExport (FS (FS (FS (FS FZ)))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclRelation Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS FZ))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclLockGroup Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS FZ))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclLockGroup Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS FZ))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclLockGroup Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS FZ)))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclFunction Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS FZ)))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclFunction Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS FZ)))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclFunction Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS FZ))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclClaims Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclClaims Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS FZ))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclClaims Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclQuery Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclQuery Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclQuery Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclUpdateProgram Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclUpdateProgram Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclUpdateProgram Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclPrincipal Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclPrincipal Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclPrincipal Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclLoginRole Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclLoginRole Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclLoginRole Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclEndpoint Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclEndpoint Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclEndpoint Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclFlow Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclFlow Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ))))))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclFlow Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) FZ = \[e, m, n] => exportExport {x = MkExport DeclSnapshot Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) (FS FZ) = \[e, m, n] => exportModule {x = MkExport DeclSnapshot Refl n m e}
outerSteps OExport (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS (FS FZ)))))))))))))) (FS (FS FZ)) = \[e, m, n] => exportNameAt {x = MkExport DeclSnapshot Refl n m e}
outerSteps OEmitMap FZ FZ = \[es] => emitMapExports {m = MkEmitMap es}
outerSteps OAgain FZ FZ impossible
outerSteps OAgain (FS FZ) FZ impossible
outerSteps OCheck FZ FZ impossible
outerSteps OClaimsSource (FS FZ) FZ impossible
outerSteps OClaimsShape FZ FZ impossible
outerSteps OClocking FZ FZ impossible
outerSteps OCommit FZ FZ impossible
outerSteps OConfirm FZ FZ impossible
outerSteps OCronField FZ FZ impossible
outerSteps OImportPin FZ FZ impossible
outerSteps ODerivedKey FZ FZ impossible
outerSteps ODue FZ FZ impossible
outerSteps OErrorPayload FZ FZ impossible
outerSteps OExclusive FZ FZ impossible
outerSteps OPolicyTuples (FS FZ) FZ impossible
outerSteps OScopeThrough FZ FZ impossible
outerSteps OPositionOrder FZ FZ impossible
outerSteps OPrecondition FZ FZ impossible
outerSteps OPremise (FS FZ) FZ impossible
outerSteps OLocking FZ FZ impossible
outerSteps ORetention FZ FZ impossible
outerSteps ORootSource FZ FZ impossible
outerSteps OSequenceWriting FZ FZ impossible
outerSteps OTokenAt FZ FZ impossible
outerSteps OTrigger (FS FZ) FZ impossible
outerSteps OToolUi FZ FZ impossible
outerSteps OWindow FZ FZ impossible
outerSteps OWriting FZ FZ impossible
outerSteps OWriting (FS FZ) FZ impossible
outerSteps OWriting (FS (FS FZ)) FZ impossible
outerSteps OWriting (FS (FS (FS (FS FZ)))) FZ impossible

||| Every object-typed member of every outer shape names its outer tag: an object type added to the spec stands in
||| no tag, so no member reaches it and the reach fails.
0 outerReach : (o : Outer) -> ShapeReached (outerShape o)
outerReach OCheck = ((), ((), ()))
outerReach ORefinement = ((), ((OCheck ** Refl), ((), ())))
outerReach OEnumValues = (((), ()), ((), ()))
outerReach OEnumeration = ((), ((OEnumValues ** Refl), ()))
outerReach OSumArm = ((), ((OCheck ** Refl), ((), ())))
outerReach OSumType = ((OSumArm ** Refl), ((), ((), ())))
outerReach OParamType = (((), ()), ((), ()))
outerReach OParam = ((), ((OParamType ** Refl), ()))
outerReach OQuery = ((), ((), ((), ((), ((OParam ** Refl), ((OPremise ** Refl), ((), ())))))))
outerReach OSnapshotBody = ((), ((), ((), ((), ()))))
outerReach OSnapshot = ((OSnapshotBody ** Refl), ((), ((OParam ** Refl), ())))
outerReach OClocking = ((), ((), ()))
outerReach OWriteMode = (((OClocking ** Refl), ()), ((), ()))
outerReach OPositionOrder = ((), ((), ()))
outerReach OWriting = ((), ((), ((), (((), ()), ((), ((), ()))))))
outerReach OSequenceWriting = ((), ((OPositionOrder ** Refl), ()))
outerReach OBaseAttribute = ((), ((), ((OWriting ** Refl), ())))
outerReach OImportSource = ((OImportPin ** Refl), ((), ((), ((), ()))))
outerReach OImportPin = ((), ((), ()))
outerReach ODerivedKey = ((), ((), ()))
outerReach ODefinition = (((OBaseAttribute ** Refl), ((), ((OWriteMode ** Refl), ()))), (((), ((), ((), ((ODerivedKey ** Refl), ())))), ((), ((), ((OImportSource ** Refl), ())))))
outerReach ORelation = ((ODefinition ** Refl), ((), ()))
outerReach OTerm = (((), ()), (((), ()), (((), ()), ((), ((), ((), ()))))))
outerReach OSide = ((), ((OTerm ** Refl), ((), ())))
outerReach OSlots = ((), ((), ()))
outerReach OForeignRootTarget = (((), ()), ((), ()))
outerReach OConstraintRule =
  ( ((OSide ** Refl), ())
  , ( ((OSide ** Refl), ((OSide ** Refl), ()))
    , ( ((), ((), ()))
      , ( ((), ())
        , ( ((), ())
          , ( ((), ((), ((OSequenceWriting ** Refl), ())))
            , ( ((OSide ** Refl), ((OSlots ** Refl), ((OSequenceWriting ** Refl), ())))
              , ( ((OSide ** Refl), ((), ((OSlots ** Refl), ((OSequenceWriting ** Refl), ()))))
                , ( ((OSide ** Refl), ((), ((), ((OSide ** Refl), ()))))
                  , ( ((OSide ** Refl), ((OSlots ** Refl), ()))
                    , ( ((), ((), ((), ())))
                      , ( ((OSide ** Refl), ((), ()))
                        , ( ((), ((), ((), ((), ((), ((), ((), ((), ((), ())))))))))
                          , ((OForeignRootTarget ** Refl), ()) ) ) ) ) ) ) ) ) ) ) ) ) )
outerReach OConstraint = ((), ((), ((OConstraintRule ** Refl), ())))
outerReach OLocking = ((), ((), ()))
outerReach ORetention = ((), ((), ((), ())))
outerReach OLockGroup = ((), ((), ((OLocking ** Refl), ((), ((ORetention ** Refl), ())))))
outerReach OFnReturns = (((), ()), ((), ((), ())))
outerReach OFn = ((), ((), ((), ((), ((OFnReturns ** Refl), ((), ()))))))
outerReach OTuples = (((), ()), (((), ()), ((), ())))
outerReach OBranch = ((), ((OTuples ** Refl), ()))
outerReach OChangeTarget = (((), ()), (((), ()), ((), ((), ()))))
outerReach OChange = ((OBranch ** Refl), ((), ((OChangeTarget ** Refl), ())))
outerReach OLet = ((), ((), ()))
outerReach OStratum = ((OChange ** Refl), ((OLet ** Refl), ()))
outerReach OReadBack = ((), ((), ()))
outerReach OExpected = ((), ((), ((), ())))
outerReach OOutcomeArmKind = ((), (((), ((), ())), ((), ())))
outerReach OOutcomeArm = ((), ((), ((OOutcomeArmKind ** Refl), ())))
outerReach OUpdateProgram = ((OExpected ** Refl), ((), ((), ((), ((OOutcomeArm ** Refl), ((OParam ** Refl), ((OReadBack ** Refl), ((OStratum ** Refl), ()))))))))
outerReach OTokenAt = ((), ((), ()))
outerReach OClaimsSource = (((OTokenAt ** Refl), ()), ())
outerReach OClaimArm = ((), ((), ()))
outerReach OClaimsShape = ((), ((OClaimArm ** Refl), ()))
outerReach OClaims = ((), ((), ((OClaimsShape ** Refl), ((OClaimsSource ** Refl), ()))))
outerReach OPolicyTuples = (((), ()), ((), ((), ())))
outerReach OPolicy = ((), ((), ((OPolicyTuples ** Refl), ())))
outerReach ORelease = (((), ()), ((), ()))
outerReach OScopeThrough = ((), ((), ((), ((), ()))))
outerReach OScope = ((), ((), ((), ((OScopeThrough ** Refl), ()))))
outerReach OPrincipal = ((), ((), ((), ((), ((), ((ORelease ** Refl), ((), ((OScope ** Refl), ((), ())))))))))
outerReach OLoginRole = ((), ((), ((), ((), ()))))
outerReach OPsqlLogin = ((), ((), ((), ((), ()))))
outerReach ORecipient = ((), ((), ()))
outerReach OPublication = ((), ((), ((ORecipient ** Refl), ((), ()))))
outerReach OWatch = ((), ((), ((), ())))
outerReach OToolUi = ((), (((), ((), ())), ((), ())))
outerReach OConfirmOption = ((), ((), ()))
outerReach OConfirmField = (((), ((), ((), ()))), (((), ((), ((), ()))), ((), ((), ((OConfirmOption ** Refl), ((), ()))))))
outerReach OConfirm = ((), ((OConfirmField ** Refl), ((), ())))
outerReach OTool = ((OConfirm ** Refl), ((), ((), ((OToolUi ** Refl), ()))))
outerReach OSqlTool = ((), ((), ((), ())))
outerReach OCsp = ((), ((), ((), ((), ((), ((), ((), ((), ()))))))))
outerReach OMcpResource = (((), ((), ())), ((), ((OCsp ** Refl), ((), ((), ())))))
outerReach OPathSegment = (((), ()), ((), ()))
outerReach OQueryPresence = ((), ((), ()))
outerReach OQueryParam = ((), ((), ((OQueryPresence ** Refl), ())))
outerReach OValidatorTarget = ((), ((), ()))
outerReach ORouteCache = ((), ((), (((), ()), ((), ((), ((), ((), ((OValidatorTarget ** Refl), ()))))))))
outerReach OIfMatch = ((), ((), ()))
outerReach ORoute = ((ORouteCache ** Refl), ((OIfMatch ** Refl), ((), ((OPathSegment ** Refl), ((), ((OQueryParam ** Refl), ((), ())))))))
outerReach OEndpoint = (((), ((), ((), ((OMcpResource ** Refl), ((OSqlTool ** Refl), ((), ((OTool ** Refl), ()))))))), ((), ((), ((), ((ORoute ** Refl), ())))))
outerReach OFlowType = (((), ()), ((), ()))
outerReach OFlowAttribute = ((), ((OFlowType ** Refl), ()))
outerReach OElement = (((OFlowType ** Refl), ()), ((OFlowAttribute ** Refl), ()))
outerReach OTaggedArm = ((OFlowAttribute ** Refl), ((), ()))
outerReach OPayloadAttribute = (((), ((OFlowType ** Refl), ())), (((OElement ** Refl), ((), ())), ((OTaggedArm ** Refl), ((), ()))))
outerReach OPayload = ((OPayloadAttribute ** Refl), ())
outerReach OErrorPayload = ((), ((OPayload ** Refl), ()))
outerReach OAgain = ((), ())
outerReach ODue = ((), (((), ()), ((), ())))
outerReach OClockEntry = ((), ((), ()))
outerReach OConflict = ((), ((), ()))
outerReach OCommit = ((), ((OClockEntry ** Refl), ((OConflict ** Refl), ((), ()))))
outerReach OFlowRows = ((), ((), ((), ())))
outerReach OFlowRead = ((), ((), ((), ((OFlowRows ** Refl), ()))))
outerReach OKeyedRow = ((), ((), ()))
outerReach OTask = ((OKeyedRow ** Refl), ((OCommit ** Refl), ((ODue ** Refl), ((OErrorPayload ** Refl), ((OKeyedRow ** Refl), ((OPayload ** Refl), ((), ((OPayload ** Refl), ((OFlowRead ** Refl), ((OAgain ** Refl), ((), ((OAgain ** Refl), ()))))))))))))
outerReach OFinish = ((OCommit ** Refl), ((OErrorPayload ** Refl), ((OPayload ** Refl), ((), ((OAgain ** Refl), ((), ((OAgain ** Refl), ())))))))
outerReach OTaskGroup = ((OFinish ** Refl), ((OPayload ** Refl), ((), ((), ()))))
outerReach OCronField = ((), ((), ()))
outerReach OCron = ((OCronField ** Refl), ((OCronField ** Refl), ((OCronField ** Refl), ((OCronField ** Refl), ((OCronField ** Refl), ())))))
outerReach OTrigger = (((OCron ** Refl), ((), ())), ())
outerReach ORootSource = ((), ((OFlowAttribute ** Refl), ((), ())))
outerReach OExclusive = ((), ((), ((), ())))
outerReach OWindow = ((), ((), ((), ())))
outerReach OPrecondition = ((), ((), ()))
outerReach OPremise = (((), ()), ())
outerReach ORoot = ((OExclusive ** Refl), ((OFinish ** Refl), ((OPayload ** Refl), ((), ((OPrecondition ** Refl), ((ORootSource ** Refl), ((), ((OTrigger ** Refl), ((OWindow ** Refl), ())))))))))
outerReach OEdge = ((), ((), ((), ((), ()))))
outerReach OFlowResource = ((), ((), ()))
outerReach OFlow = ((OEdge ** Refl), ((OTaskGroup ** Refl), ((), ((), ((OFlowResource ** Refl), ((ORoot ** Refl), ((OTask ** Refl), ((), ()))))))))
outerReach OSchema = ((), ((OClaims ** Refl), ((OConstraint ** Refl), ((OEndpoint ** Refl), ((OEnumeration ** Refl), ((OFlow ** Refl), ((OFn ** Refl), ((OLockGroup ** Refl), ((OLoginRole ** Refl), ((), ((OPolicy ** Refl), ((OPrincipal ** Refl), ((OPsqlLogin ** Refl), ((OPublication ** Refl), ((OQuery ** Refl), ((ORefinement ** Refl), ((ORelation ** Refl), ((OSnapshot ** Refl), ((OSumType ** Refl), ((OUpdateProgram ** Refl), ((OWatch ** Refl), ())))))))))))))))))))))
outerReach OPgSchemaBinding = ((), ((), ()))
outerReach ORaw = ((), ((OSchema ** Refl), ()))
outerReach OMappedRaw = ((OPgSchemaBinding ** Refl), ((), ((OSchema ** Refl), ())))
outerReach OExport = (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), (((), ((), ((), ()))), ((), ((), ((), ())))))))))))))))))
outerReach OEmitMap = ((OExport ** Refl), ())
