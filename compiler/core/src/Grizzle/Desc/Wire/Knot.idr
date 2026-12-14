||| The description's knots: its recursive nodes and the nodes inside them, each encoded by a hand-written
||| structurally recursive encoder (Grizzle.Desc.Spec) and read through its spec. Closed.
module Grizzle.Desc.Wire.Knot

import Grizzle.Desc.Ast

%default total

public export
data Knot
  = KType | KNumericPrecision | KByteBound | KByteContent | KEnumSubset | KPattern | KAttribute | KValue
  | KExpr | KBinding | KArgument | KRowsArgument | KCaseArm | KSource
  | KRelation | KRule | KAtom | KProjected | KHead | KOrdering | KCount
  | KSpawn | KArmSpawns

public export
KnotTy : Knot -> Type
KnotTy KType = TypeDesc
KnotTy KNumericPrecision = NumericPrecisionDesc
KnotTy KByteBound = ByteBoundDesc
KnotTy KByteContent = ByteContent
KnotTy KEnumSubset = EnumSubsetDesc
KnotTy KPattern = PatternDesc
KnotTy KAttribute = AttributeDesc
KnotTy KValue = ValueDesc
KnotTy KExpr = ExprDesc
KnotTy KBinding = BindingDesc
KnotTy KArgument = ArgumentDesc
KnotTy KRowsArgument = RowsArgumentDesc
KnotTy KCaseArm = CaseArmDesc
KnotTy KSource = SourceDesc
KnotTy KRelation = RelationExprDesc
KnotTy KRule = RuleDesc
KnotTy KAtom = AtomDesc
KnotTy KProjected = ProjectedDesc
KnotTy KHead = HeadDesc
KnotTy KOrdering = OrderingDesc
KnotTy KCount = CountDesc
KnotTy KSpawn = SpawnDesc
KnotTy KArmSpawns = ArmSpawnsDesc
