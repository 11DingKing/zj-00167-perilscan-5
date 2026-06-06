const { PrismaClient } = require("@prisma/client");

const HAZARD_TYPE_LABEL = {
  CONFLICT: "矛盾积案",
  PLACE_HAZARD: "重点场所安全隐患",
  PERSON_ANOMALY: "重点人员异常动向",
  OTHER: "其他隐患",
};

const RISK_LEVEL_LABEL = {
  HIGH: "高风险",
  MEDIUM: "中风险",
  LOW: "低风险",
  NORMAL: "一般",
};

const HAZARD_SOURCE_LABEL = {
  GRID_INSPECTION: "网格排查",
  MASS_REPORT: "群众举报",
  DEPT_TRANSFER: "部门移交",
  OTHER: "其他来源",
};

const HAZARD_STATUS_LABEL = {
  PENDING: "待处置",
  PROCESSING: "处置中",
  CONTROLLED: "管控中",
  RESOLVED: "已化解",
  REBOUND: "已反弹",
  CLOSED: "已结案",
};

const RISK_TREND_LABEL = {
  UP: "上升",
  DOWN: "下降",
  STABLE: "平稳",
};

const {
  HAZARD_TYPE,
  RISK_LEVEL,
  HAZARD_STATUS,
  RISK_TREND,
} = require("../validations");

const prisma = new PrismaClient();

const HIGH_RISK_THRESHOLD = 3;

async function generateHazardNo() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");

  const prefix = `YH${year}${month}`;

  const lastHazard = await prisma.riskHazard.findFirst({
    where: {
      hazardNo: {
        startsWith: prefix,
      },
    },
    orderBy: {
      hazardNo: "desc",
    },
  });

  let sequence = 1;
  if (lastHazard) {
    const lastSeq = parseInt(lastHazard.hazardNo.slice(prefix.length));
    sequence = lastSeq + 1;
  }

  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

function formatHazard(hazard) {
  if (!hazard) return null;
  return {
    ...hazard,
    typeLabel: HAZARD_TYPE_LABEL[hazard.type] || hazard.type,
    riskLevelLabel: RISK_LEVEL_LABEL[hazard.riskLevel] || hazard.riskLevel,
    sourceLabel: HAZARD_SOURCE_LABEL[hazard.source] || hazard.source,
    statusLabel: HAZARD_STATUS_LABEL[hazard.status] || hazard.status,
  };
}

function formatDisposalRecord(record) {
  if (!record) return null;
  return {
    ...record,
    riskTrendLabel: RISK_TREND_LABEL[record.riskTrend] || record.riskTrend,
    currentLevelLabel:
      RISK_LEVEL_LABEL[record.currentLevel] || record.currentLevel,
  };
}

async function updateHighRiskAreas() {
  const hazards = await prisma.riskHazard.findMany({
    where: {
      status: {
        notIn: ["CLOSED", "RESOLVED"],
      },
    },
    select: {
      area: true,
      type: true,
    },
  });

  const areaTypeCount = {};
  hazards.forEach((h) => {
    const key = `${h.area}|${h.type}`;
    areaTypeCount[key] = (areaTypeCount[key] || 0) + 1;
  });

  await prisma.highRiskArea.deleteMany({});

  const highRiskAreas = [];
  for (const [key, count] of Object.entries(areaTypeCount)) {
    if (count >= HIGH_RISK_THRESHOLD) {
      const [area, hazardType] = key.split("|");
      highRiskAreas.push({
        area,
        hazardType,
        hazardCount: count,
        alertMessage: `${area}近期${HAZARD_TYPE_LABEL[hazardType] || hazardType}达${count}起，属于风险高发区，请加强巡防！`,
      });
    }
  }

  if (highRiskAreas.length > 0) {
    await prisma.highRiskArea.createMany({
      data: highRiskAreas,
    });
  }

  return highRiskAreas;
}

async function checkAndHandleRebound(hazardId, newTrend, newLevel, operator) {
  const hazard = await prisma.riskHazard.findUnique({
    where: { id: hazardId },
    include: {
      levelChanges: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!hazard) return null;

  if (newTrend === RISK_TREND.UP && hazard.status === HAZARD_STATUS.RESOLVED) {
    await prisma.riskHazard.update({
      where: { id: hazardId },
      data: {
        status: HAZARD_STATUS.REBOUND,
        isResolved: false,
        riskLevel: newLevel,
        isKeyControl:
          newLevel === RISK_LEVEL.HIGH || newLevel === RISK_LEVEL.MEDIUM,
      },
    });

    await prisma.riskLevelChange.create({
      data: {
        hazardId,
        oldLevel: hazard.riskLevel,
        newLevel,
        changeReason: "风险反弹，重新升级管控",
        operator,
      },
    });

    return { rebound: true, message: "风险已反弹，已重新升级管控" };
  }

  return { rebound: false };
}

async function canResolveHazard(hazardId) {
  const hazard = await prisma.riskHazard.findUnique({
    where: { id: hazardId },
    include: {
      disposalRecords: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!hazard) return { canResolve: false, reason: "隐患不存在" };

  if (
    hazard.riskLevel !== RISK_LEVEL.NORMAL &&
    hazard.riskLevel !== RISK_LEVEL.LOW
  ) {
    return { canResolve: false, reason: "风险未降到可控级别，需继续处置" };
  }

  const lastRecord = hazard.disposalRecords[0];
  if (!lastRecord || !lastRecord.isVerified) {
    return { canResolve: false, reason: "最后一次处置记录未核实，无法结案" };
  }

  return { canResolve: true };
}

module.exports = {
  generateHazardNo,
  formatHazard,
  formatDisposalRecord,
  updateHighRiskAreas,
  checkAndHandleRebound,
  canResolveHazard,
  HIGH_RISK_THRESHOLD,
};
