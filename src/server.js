const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");

const hazardRoutes = require("./routes/hazards");
const statisticsRoutes = require("./routes/statistics");
const { updateHighRiskAreas } = require("./utils/helpers");

const HAZARD_TYPE = {
  CONFLICT: "CONFLICT",
  PLACE_HAZARD: "PLACE_HAZARD",
  PERSON_ANOMALY: "PERSON_ANOMALY",
  OTHER: "OTHER",
};

const HAZARD_TYPE_LABEL = {
  [HAZARD_TYPE.CONFLICT]: "矛盾积案",
  [HAZARD_TYPE.PLACE_HAZARD]: "重点场所安全隐患",
  [HAZARD_TYPE.PERSON_ANOMALY]: "重点人员异常动向",
  [HAZARD_TYPE.OTHER]: "其他隐患",
};

const RISK_LEVEL = {
  HIGH: "HIGH",
  MEDIUM: "MEDIUM",
  LOW: "LOW",
  NORMAL: "NORMAL",
};

const RISK_LEVEL_LABEL = {
  [RISK_LEVEL.HIGH]: "高风险",
  [RISK_LEVEL.MEDIUM]: "中风险",
  [RISK_LEVEL.LOW]: "低风险",
  [RISK_LEVEL.NORMAL]: "一般",
};

const HAZARD_SOURCE = {
  GRID_INSPECTION: "GRID_INSPECTION",
  MASS_REPORT: "MASS_REPORT",
  DEPT_TRANSFER: "DEPT_TRANSFER",
  OTHER: "OTHER",
};

const HAZARD_SOURCE_LABEL = {
  [HAZARD_SOURCE.GRID_INSPECTION]: "网格排查",
  [HAZARD_SOURCE.MASS_REPORT]: "群众举报",
  [HAZARD_SOURCE.DEPT_TRANSFER]: "部门移交",
  [HAZARD_SOURCE.OTHER]: "其他来源",
};

const HAZARD_STATUS = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  CONTROLLED: "CONTROLLED",
  RESOLVED: "RESOLVED",
  REBOUND: "REBOUND",
  CLOSED: "CLOSED",
};

const HAZARD_STATUS_LABEL = {
  [HAZARD_STATUS.PENDING]: "待处置",
  [HAZARD_STATUS.PROCESSING]: "处置中",
  [HAZARD_STATUS.CONTROLLED]: "管控中",
  [HAZARD_STATUS.RESOLVED]: "已化解",
  [HAZARD_STATUS.REBOUND]: "已反弹",
  [HAZARD_STATUS.CLOSED]: "已结案",
};

const RISK_TREND = {
  UP: "UP",
  DOWN: "DOWN",
  STABLE: "STABLE",
};

const RISK_TREND_LABEL = {
  [RISK_TREND.UP]: "上升",
  [RISK_TREND.DOWN]: "下降",
  [RISK_TREND.STABLE]: "平稳",
};

const AREAS = [
  "城厢街道",
  "北干街道",
  "蜀山街道",
  "新塘街道",
  "新街街道",
  "宁围街道",
  "闻堰街道",
  "义桥镇",
  "所前镇",
  "衙前镇",
  "瓜沥镇",
  "靖江街道",
];

const prisma = new PrismaClient();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "社会治安风险隐患管理系统运行正常",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/constants", (req, res) => {
  res.json({
    success: true,
    data: {
      hazardTypes: Object.entries(HAZARD_TYPE).map(([value, key]) => ({
        value,
        label: HAZARD_TYPE_LABEL[value],
      })),
      riskLevels: Object.entries(RISK_LEVEL).map(([value, key]) => ({
        value,
        label: RISK_LEVEL_LABEL[value],
      })),
      hazardSources: Object.entries(HAZARD_SOURCE).map(([value, key]) => ({
        value,
        label: HAZARD_SOURCE_LABEL[value],
      })),
      hazardStatuses: Object.entries(HAZARD_STATUS).map(([value, key]) => ({
        value,
        label: HAZARD_STATUS_LABEL[value],
      })),
      riskTrends: Object.entries(RISK_TREND).map(([value, key]) => ({
        value,
        label: RISK_TREND_LABEL[value],
      })),
      areas: AREAS,
    },
  });
});

app.use("/api/hazards", hazardRoutes);
app.use("/api/statistics", statisticsRoutes);

app.use((err, req, res, next) => {
  console.error("Error:", err);

  if (err.name === "ZodError") {
    return res.status(400).json({
      success: false,
      message: "参数验证失败",
      errors: err.errors.map((e) => ({
        path: e.path.join("."),
        message: e.message,
      })),
    });
  }

  if (err.code === "P2002") {
    return res.status(400).json({
      success: false,
      message: "数据唯一性冲突，可能已存在相同记录",
    });
  }

  if (err.code === "P2025") {
    return res.status(404).json({
      success: false,
      message: "记录不存在",
    });
  }

  res.status(500).json({
    success: false,
    message: "服务器内部错误",
    error: process.env.NODE_ENV === "development" ? err.message : undefined,
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "接口不存在",
  });
});

async function initializeSystem() {
  try {
    console.log("正在初始化系统...");

    await updateHighRiskAreas();

    const count = await prisma.riskHazard.count();
    console.log(`系统初始化完成，当前共有 ${count} 条风险隐患记录`);
  } catch (error) {
    console.error("系统初始化失败:", error);
  }
}

app.listen(PORT, async () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   社会治安风险隐患管理系统服务端已启动                     ║
║                                                           ║
║   服务地址: http://localhost:${PORT}                        ║
║                                                           ║
║   API 接口:                                               ║
║   ├── GET  /api/health          - 健康检查                 ║
║   ├── GET  /api/constants       - 常量枚举                 ║
║   ├── /api/hazards              - 风险隐患管理             ║
║   │   ├── GET    /              - 查询列表                 ║
║   │   ├── GET    /:id           - 查询详情                 ║
║   │   ├── POST   /              - 登记隐患                 ║
║   │   ├── PUT    /:id           - 更新隐患                 ║
║   │   ├── DELETE /:id           - 删除隐患                 ║
║   │   ├── POST   /:id/disposal  - 登记处置                 ║
║   │   ├── POST   /:id/level     - 调整等级                 ║
║   │   └── POST   /:id/resolve   - 核实结案                 ║
║   └── /api/statistics           - 统计汇总                 ║
║       ├── GET  /                - 综合统计                 ║
║       ├── GET  /high-risk-areas - 风险高发区               ║
║       ├── GET  /key-control     - 重点管控列表             ║
║       └── GET  /trend           - 趋势分析                 ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  await initializeSystem();
});
