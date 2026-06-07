const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "..", "prisma", "dev.db")}`;
}

const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");

const hazardRoutes = require("./routes/hazards");
const statisticsRoutes = require("./routes/statistics");
const responsePlanRoutes = require("./routes/responsePlans");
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

const RESPONSE_LEVEL = {
  LEVEL_1: "LEVEL_1",
  LEVEL_2: "LEVEL_2",
  LEVEL_3: "LEVEL_3",
  LEVEL_4: "LEVEL_4",
};

const RESPONSE_LEVEL_LABEL = {
  [RESPONSE_LEVEL.LEVEL_1]: "一级响应",
  [RESPONSE_LEVEL.LEVEL_2]: "二级响应",
  [RESPONSE_LEVEL.LEVEL_3]: "三级响应",
  [RESPONSE_LEVEL.LEVEL_4]: "四级响应",
};

const RESPONSE_STATUS = {
  PENDING: "PENDING",
  ACTIVE: "ACTIVE",
  ADJUSTING: "ADJUSTING",
  LIFTING: "LIFTING",
  LIFTED: "LIFTED",
};

const RESPONSE_STATUS_LABEL = {
  [RESPONSE_STATUS.PENDING]: "待启动",
  [RESPONSE_STATUS.ACTIVE]: "响应中",
  [RESPONSE_STATUS.ADJUSTING]: "调整中",
  [RESPONSE_STATUS.LIFTING]: "待解除",
  [RESPONSE_STATUS.LIFTED]: "已解除",
};

const PACKAGE_PHASE = {
  EARLY_WARNING: "EARLY_WARNING",
  ON_SITE_DISPOSAL: "ON_SITE_DISPOSAL",
  CONTROL_STABILIZATION: "CONTROL_STABILIZATION",
  POST_DISPOSAL: "POST_DISPOSAL",
  TRACKING_MONITORING: "TRACKING_MONITORING",
};

const PACKAGE_PHASE_LABEL = {
  [PACKAGE_PHASE.EARLY_WARNING]: "预警监测环节",
  [PACKAGE_PHASE.ON_SITE_DISPOSAL]: "现场处置环节",
  [PACKAGE_PHASE.CONTROL_STABILIZATION]: "管控稳控环节",
  [PACKAGE_PHASE.POST_DISPOSAL]: "善后处置环节",
  [PACKAGE_PHASE.TRACKING_MONITORING]: "跟踪监测环节",
};

const ARRIVAL_STATUS = {
  PENDING: "PENDING",
  ARRIVED: "ARRIVED",
  DELAYED: "DELAYED",
};

const ARRIVAL_STATUS_LABEL = {
  [ARRIVAL_STATUS.PENDING]: "待到岗",
  [ARRIVAL_STATUS.ARRIVED]: "已到岗",
  [ARRIVAL_STATUS.DELAYED]: "延迟到岗",
};

const RESPONSIBLE_UNITS = [
  "政法委",
  "公安局",
  "信访局",
  "司法局",
  "民政局",
  "人力资源和社会保障局",
  "自然资源局",
  "住房和城乡建设局",
  "交通运输局",
  "市场监督管理局",
  "应急管理局",
  "卫生健康委员会",
  "教育局",
  "生态环境局",
  "城市管理局",
  "消防救援大队",
  "各街道办事处",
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
      responseLevels: Object.entries(RESPONSE_LEVEL).map(([value, key]) => ({
        value,
        label: RESPONSE_LEVEL_LABEL[value],
      })),
      responseStatuses: Object.entries(RESPONSE_STATUS).map(([value, key]) => ({
        value,
        label: RESPONSE_STATUS_LABEL[value],
      })),
      packagePhases: Object.entries(PACKAGE_PHASE).map(([value, key]) => ({
        value,
        label: PACKAGE_PHASE_LABEL[value],
      })),
      arrivalStatuses: Object.entries(ARRIVAL_STATUS).map(([value, key]) => ({
        value,
        label: ARRIVAL_STATUS_LABEL[value],
      })),
      responsibleUnits: RESPONSIBLE_UNITS,
    },
  });
});

app.use("/api/hazards", hazardRoutes);
app.use("/api/statistics", statisticsRoutes);
app.use("/api/response-plans", responsePlanRoutes);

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
║   ├── /api/statistics           - 统计汇总                 ║
║   │   ├── GET  /                - 综合统计                 ║
║   │   ├── GET  /high-risk-areas - 风险高发区               ║
║   │   ├── GET  /key-control     - 重点管控列表             ║
║   │   └── GET  /trend           - 趋势分析                 ║
║   └── /api/response-plans       - 重大风险响应预案         ║
║       ├── GET    /              - 事件列表                 ║
║       ├── GET    /:id           - 事件详情                 ║
║       ├── POST   /escalate      - 隐患升格为重大事件       ║
║       ├── POST   /:id/start     - 启动响应                 ║
║       ├── POST   /control-group - 组建稳控小组             ║
║       ├── GET    /control-group/:id - 小组详情         ║
║       ├── POST   /package-responsibility - 分配包保责任   ║
║       ├── PUT    /package-responsibility/:id/arrival      ║
║       │                            - 更新到岗状态          ║
║       ├── POST   /situation-assessment - 态势研判         ║
║       ├── POST   /adjust-level  - 调整响应级别             ║
║       ├── POST   /lift          - 解除响应                 ║
║       ├── GET    /:id/can-lift  - 检查是否可解除           ║
║       └── DELETE /:id           - 删除事件                 ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  await initializeSystem();
});
