const { z } = require("zod");

const HAZARD_TYPE = {
  CONFLICT: "CONFLICT",
  PLACE_HAZARD: "PLACE_HAZARD",
  PERSON_ANOMALY: "PERSON_ANOMALY",
  OTHER: "OTHER",
};

const RISK_LEVEL = {
  HIGH: "HIGH",
  MEDIUM: "MEDIUM",
  LOW: "LOW",
  NORMAL: "NORMAL",
};

const HAZARD_SOURCE = {
  GRID_INSPECTION: "GRID_INSPECTION",
  MASS_REPORT: "MASS_REPORT",
  DEPT_TRANSFER: "DEPT_TRANSFER",
  OTHER: "OTHER",
};

const HAZARD_STATUS = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  CONTROLLED: "CONTROLLED",
  RESOLVED: "RESOLVED",
  REBOUND: "REBOUND",
  CLOSED: "CLOSED",
};

const RISK_TREND = {
  UP: "UP",
  DOWN: "DOWN",
  STABLE: "STABLE",
};

const RESPONSE_LEVEL = {
  LEVEL_1: "LEVEL_1",
  LEVEL_2: "LEVEL_2",
  LEVEL_3: "LEVEL_3",
  LEVEL_4: "LEVEL_4",
};

const RESPONSE_STATUS = {
  PENDING: "PENDING",
  ACTIVE: "ACTIVE",
  ADJUSTING: "ADJUSTING",
  LIFTING: "LIFTING",
  LIFTED: "LIFTED",
};

const PACKAGE_PHASE = {
  EARLY_WARNING: "EARLY_WARNING",
  ON_SITE_DISPOSAL: "ON_SITE_DISPOSAL",
  CONTROL_STABILIZATION: "CONTROL_STABILIZATION",
  POST_DISPOSAL: "POST_DISPOSAL",
  TRACKING_MONITORING: "TRACKING_MONITORING",
};

const ARRIVAL_STATUS = {
  PENDING: "PENDING",
  ARRIVED: "ARRIVED",
  DELAYED: "DELAYED",
};

const createHazardSchema = z.object({
  type: z.enum(Object.values(HAZARD_TYPE)),
  area: z.string().min(1, "区域不能为空"),
  description: z.string().min(1, "风险描述不能为空"),
  source: z.enum(Object.values(HAZARD_SOURCE)),
  riskLevel: z.enum(Object.values(RISK_LEVEL)),
  responsibleUnit: z.string().optional(),
  controlMeasures: z.string().optional(),
  deadline: z.string().optional(),
});

const updateHazardSchema = z.object({
  type: z.enum(Object.values(HAZARD_TYPE)).optional(),
  area: z.string().min(1, "区域不能为空").optional(),
  description: z.string().min(1, "风险描述不能为空").optional(),
  source: z.enum(Object.values(HAZARD_SOURCE)).optional(),
  riskLevel: z.enum(Object.values(RISK_LEVEL)).optional(),
  status: z.enum(Object.values(HAZARD_STATUS)).optional(),
  isKeyControl: z.boolean().optional(),
  responsibleUnit: z.string().optional(),
  controlMeasures: z.string().optional(),
  deadline: z.string().optional(),
  isResolved: z.boolean().optional(),
  verifiedBy: z.string().optional(),
  verifiedAt: z.string().optional(),
});

const createDisposalSchema = z.object({
  hazardId: z.number().int().positive(),
  measures: z.string().min(1, "处置措施不能为空"),
  riskTrend: z.enum(Object.values(RISK_TREND)),
  currentLevel: z.enum(Object.values(RISK_LEVEL)),
  operator: z.string().min(1, "操作人员不能为空"),
  description: z.string().optional(),
  isVerified: z.boolean().optional(),
});

const updateLevelSchema = z.object({
  hazardId: z.number().int().positive(),
  newLevel: z.enum(Object.values(RISK_LEVEL)),
  changeReason: z.string().min(1, "变更原因不能为空"),
  operator: z.string().min(1, "操作人员不能为空"),
});

const resolveHazardSchema = z.object({
  verifiedBy: z.string().min(1, "核实人员不能为空"),
});

const queryHazardSchema = z.object({
  type: z.enum(Object.values(HAZARD_TYPE)).optional(),
  riskLevel: z.enum(Object.values(RISK_LEVEL)).optional(),
  status: z.enum(Object.values(HAZARD_STATUS)).optional(),
  area: z.string().optional(),
  source: z.enum(Object.values(HAZARD_SOURCE)).optional(),
  isKeyControl: z.preprocess((val) => {
    if (val === "true") return true;
    if (val === "false") return false;
    return val;
  }, z.boolean().optional()),
  isMajorRiskEvent: z.preprocess((val) => {
    if (val === "true") return true;
    if (val === "false") return false;
    return val;
  }, z.boolean().optional()),
  page: z.preprocess(
    (val) => (val ? parseInt(val) : undefined),
    z.number().int().positive().optional(),
  ),
  pageSize: z.preprocess(
    (val) => (val ? parseInt(val) : undefined),
    z.number().int().positive().optional(),
  ),
});

const createMajorRiskEventSchema = z.object({
  hazardId: z.number().int().positive(),
  responseLevel: z.enum(Object.values(RESPONSE_LEVEL)),
  escalationReason: z.string().min(1, "升格原因不能为空"),
  riskSituation: z.string().min(1, "风险态势描述不能为空"),
  operator: z.string().min(1, "操作人员不能为空"),
});

const startResponseSchema = z.object({
  operator: z.string().min(1, "操作人员不能为空"),
});

const createControlGroupSchema = z.object({
  eventId: z.number().int().positive(),
  groupName: z.string().min(1, "小组名称不能为空"),
  leadUnit: z.string().min(1, "牵头单位不能为空"),
  memberUnits: z.array(z.string()).min(1, "成员单位不能为空"),
  groupLeader: z.string().min(1, "组长不能为空"),
  deputyLeaders: z.array(z.string()).optional(),
});

const createPackageResponsibilitySchema = z.object({
  groupId: z.number().int().positive(),
  responsibleUnit: z.string().min(1, "责任单位不能为空"),
  responsiblePerson: z.string().min(1, "责任人不能为空"),
  packagePhase: z.enum(Object.values(PACKAGE_PHASE)),
  packageMeasures: z.string().min(1, "包保措施不能为空"),
  arrivalDeadline: z.string().min(1, "到岗时限不能为空"),
  remarks: z.string().optional(),
});

const updateArrivalStatusSchema = z.object({
  arrivalStatus: z.enum(Object.values(ARRIVAL_STATUS)),
  remarks: z.string().optional(),
});

const createSituationAssessmentSchema = z.object({
  eventId: z.number().int().positive(),
  currentLevel: z.enum(Object.values(RISK_LEVEL)),
  riskTrend: z.enum(Object.values(RISK_TREND)),
  assessment: z.string().min(1, "研判结论不能为空"),
  suggestions: z.string().min(1, "应对建议不能为空"),
  assessedBy: z.string().min(1, "研判人员不能为空"),
});

const adjustResponseLevelSchema = z.object({
  eventId: z.number().int().positive(),
  newLevel: z.enum(Object.values(RESPONSE_LEVEL)),
  adjustmentReason: z.string().min(1, "调整原因不能为空"),
  operator: z.string().min(1, "操作人员不能为空"),
});

const liftResponseSchema = z.object({
  eventId: z.number().int().positive(),
  liftReason: z.string().min(1, "解除原因不能为空"),
  operator: z.string().min(1, "操作人员不能为空"),
});

const queryMajorRiskEventSchema = z.object({
  hazardId: z.preprocess(
    (val) => (val ? parseInt(val) : undefined),
    z.number().int().positive().optional(),
  ),
  responseLevel: z.enum(Object.values(RESPONSE_LEVEL)).optional(),
  responseStatus: z.enum(Object.values(RESPONSE_STATUS)).optional(),
  area: z.string().optional(),
  page: z.preprocess(
    (val) => (val ? parseInt(val) : undefined),
    z.number().int().positive().optional(),
  ),
  pageSize: z.preprocess(
    (val) => (val ? parseInt(val) : undefined),
    z.number().int().positive().optional(),
  ),
});

module.exports = {
  createHazardSchema,
  updateHazardSchema,
  createDisposalSchema,
  updateLevelSchema,
  resolveHazardSchema,
  queryHazardSchema,
  createMajorRiskEventSchema,
  startResponseSchema,
  createControlGroupSchema,
  createPackageResponsibilitySchema,
  updateArrivalStatusSchema,
  createSituationAssessmentSchema,
  adjustResponseLevelSchema,
  liftResponseSchema,
  queryMajorRiskEventSchema,
  HAZARD_TYPE,
  RISK_LEVEL,
  HAZARD_SOURCE,
  HAZARD_STATUS,
  RISK_TREND,
  RESPONSE_LEVEL,
  RESPONSE_STATUS,
  PACKAGE_PHASE,
  ARRIVAL_STATUS,
};
