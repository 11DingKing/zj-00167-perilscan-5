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
  HAZARD_TYPE,
  RISK_LEVEL,
  HAZARD_SOURCE,
  HAZARD_STATUS,
  RISK_TREND,
};
