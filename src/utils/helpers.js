const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "..", "..", "prisma", "dev.db")}`;
}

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
  RESPONSE_LEVEL,
  RESPONSE_STATUS,
  PACKAGE_PHASE,
  ARRIVAL_STATUS,
} = require("../validations");

const {
  RESPONSE_LEVEL_LABEL,
  RESPONSE_STATUS_LABEL,
  PACKAGE_PHASE_LABEL,
  ARRIVAL_STATUS_LABEL,
} = require("../constants");

const prisma = new PrismaClient();

const HIGH_RISK_THRESHOLD = 3;

function getMasterHazardWhereClause(additionalWhere = {}) {
  return {
    ...additionalWhere,
    isDuplicate: false,
    masterHazardId: null,
  };
}

async function generateHazardNo() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");

  const prefix = `YH${year}${month}`;

  const allHazards = await prisma.riskHazard.findMany({
    where: {
      hazardNo: {
        startsWith: prefix,
      },
    },
    select: { hazardNo: true },
  });

  let maxSequence = 0;
  for (const h of allHazards) {
    const seqStr = h.hazardNo.slice(prefix.length);
    const seq = parseInt(seqStr, 10);
    if (!isNaN(seq) && seq > maxSequence) {
      maxSequence = seq;
    }
  }

  const sequence = maxSequence + 1;
  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

function formatHazard(hazard) {
  if (!hazard) return null;
  const allSourcesArray = JSON.parse(hazard.allSources || "[]");
  const allSourceLabels = allSourcesArray.map(
    (s) => HAZARD_SOURCE_LABEL[s] || s,
  );
  return {
    ...hazard,
    typeLabel: HAZARD_TYPE_LABEL[hazard.type] || hazard.type,
    riskLevelLabel: RISK_LEVEL_LABEL[hazard.riskLevel] || hazard.riskLevel,
    sourceLabel: HAZARD_SOURCE_LABEL[hazard.source] || hazard.source,
    statusLabel: HAZARD_STATUS_LABEL[hazard.status] || hazard.status,
    allSources: allSourcesArray,
    allSourceLabels,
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
    where: getMasterHazardWhereClause({
      status: {
        in: [
          HAZARD_STATUS.PENDING,
          HAZARD_STATUS.PROCESSING,
          HAZARD_STATUS.REBOUND,
        ],
      },
      isResolved: false,
    }),
    select: {
      area: true,
      type: true,
      riskLevel: true,
    },
  });

  const areaTypeCount = {};
  const areaTypeHighCount = {};

  hazards.forEach((h) => {
    const key = `${h.area}|${h.type}`;
    areaTypeCount[key] = (areaTypeCount[key] || 0) + 1;

    if (h.riskLevel === RISK_LEVEL.HIGH || h.riskLevel === RISK_LEVEL.MEDIUM) {
      areaTypeHighCount[key] = (areaTypeHighCount[key] || 0) + 1;
    }
  });

  const existingAreas = await prisma.highRiskArea.findMany();
  const existingKeys = new Set(
    existingAreas.map((a) => `${a.area}|${a.hazardType}`),
  );

  const newHighRiskAreas = [];
  const updatedAreas = [];
  const removedKeys = new Set(existingKeys);

  for (const [key, count] of Object.entries(areaTypeCount)) {
    const [area, hazardType] = key.split("|");
    const highCount = areaTypeHighCount[key] || 0;

    if (count >= HIGH_RISK_THRESHOLD) {
      const alertMessage =
        highCount > 0
          ? `${area}近期${HAZARD_TYPE_LABEL[hazardType] || hazardType}达${count}起，其中中高风险${highCount}起，属于风险高发区，请加强巡防！`
          : `${area}近期${HAZARD_TYPE_LABEL[hazardType] || hazardType}达${count}起，属于风险高发区，请加强巡防！`;

      if (existingKeys.has(key)) {
        updatedAreas.push({
          where: { area_hazardType: { area, hazardType } },
          data: {
            hazardCount: count,
            alertMessage,
          },
        });
        removedKeys.delete(key);
      } else {
        newHighRiskAreas.push({
          area,
          hazardType,
          hazardCount: count,
          alertMessage,
        });
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const update of updatedAreas) {
      await tx.highRiskArea.update(update);
    }

    if (newHighRiskAreas.length > 0) {
      await tx.highRiskArea.createMany({
        data: newHighRiskAreas,
      });
    }

    for (const key of removedKeys) {
      const [area, hazardType] = key.split("|");
      await tx.highRiskArea.delete({
        where: { area_hazardType: { area, hazardType } },
      });
    }
  });

  return {
    added: newHighRiskAreas,
    updated: updatedAreas,
    removed: Array.from(removedKeys),
  };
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

async function generateEventNo() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  const prefix = `FX${year}${month}${day}`;

  const lastEvent = await prisma.majorRiskEvent.findFirst({
    where: {
      eventNo: {
        startsWith: prefix,
      },
    },
    orderBy: {
      eventNo: "desc",
    },
  });

  let sequence = 1;
  if (lastEvent) {
    const lastSeq = parseInt(lastEvent.eventNo.slice(prefix.length));
    sequence = lastSeq + 1;
  }

  return `${prefix}${String(sequence).padStart(3, "0")}`;
}

function formatMajorRiskEvent(event) {
  if (!event) return null;
  return {
    ...event,
    responseLevelLabel:
      RESPONSE_LEVEL_LABEL[event.responseLevel] || event.responseLevel,
    responseStatusLabel:
      RESPONSE_STATUS_LABEL[event.responseStatus] || event.responseStatus,
  };
}

function formatControlGroup(group) {
  if (!group) return null;
  let memberUnitsArray = [];
  try {
    memberUnitsArray = JSON.parse(group.memberUnits);
  } catch {
    memberUnitsArray = group.memberUnits ? [group.memberUnits] : [];
  }
  let deputyLeadersArray = [];
  try {
    if (group.deputyLeaders) {
      deputyLeadersArray = JSON.parse(group.deputyLeaders);
    }
  } catch {
    deputyLeadersArray = group.deputyLeaders ? [group.deputyLeaders] : [];
  }
  return {
    ...group,
    memberUnits: memberUnitsArray,
    deputyLeaders: deputyLeadersArray,
  };
}

function formatPackageResponsibility(responsibility) {
  if (!responsibility) return null;
  return {
    ...responsibility,
    packagePhaseLabel:
      PACKAGE_PHASE_LABEL[responsibility.packagePhase] ||
      responsibility.packagePhase,
    arrivalStatusLabel:
      ARRIVAL_STATUS_LABEL[responsibility.arrivalStatus] ||
      responsibility.arrivalStatus,
  };
}

function formatSituationAssessment(assessment) {
  if (!assessment) return null;
  return {
    ...assessment,
    currentLevelLabel:
      RISK_LEVEL_LABEL[assessment.currentLevel] || assessment.currentLevel,
    riskTrendLabel:
      RISK_TREND_LABEL[assessment.riskTrend] || assessment.riskTrend,
  };
}

function formatResponseAdjustment(adjustment) {
  if (!adjustment) return null;
  return {
    ...adjustment,
    oldLevelLabel:
      RESPONSE_LEVEL_LABEL[adjustment.oldLevel] || adjustment.oldLevel,
    newLevelLabel:
      RESPONSE_LEVEL_LABEL[adjustment.newLevel] || adjustment.newLevel,
  };
}

async function canLiftResponse(eventId) {
  const event = await prisma.majorRiskEvent.findUnique({
    where: { id: eventId },
    include: {
      situationAssessments: {
        orderBy: { createdAt: "desc" },
        take: 2,
      },
      controlGroups: {
        include: {
          packageResponsibilities: true,
        },
      },
      hazard: {
        select: {
          riskLevel: true,
          status: true,
          disposalRecords: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });

  if (!event) return { canLift: false, reason: "事件不存在" };

  if (event.responseStatus === RESPONSE_STATUS.LIFTED) {
    return { canLift: false, reason: "响应已解除" };
  }

  if (
    event.hazard.riskLevel !== RISK_LEVEL.LOW &&
    event.hazard.riskLevel !== RISK_LEVEL.NORMAL
  ) {
    return {
      canLift: false,
      reason: "隐患当前风险等级未降到可控级别（低风险/一般）",
    };
  }

  const recentAssessments = event.situationAssessments;
  if (recentAssessments.length < 2) {
    return { canLift: false, reason: "需要至少2次连续态势研判" };
  }

  const allNormal = recentAssessments.every(
    (a) =>
      a.currentLevel === RISK_LEVEL.NORMAL && a.riskTrend === RISK_TREND.DOWN,
  );

  if (!allNormal) {
    return {
      canLift: false,
      reason: "近2次研判结果未满足连续下降至一般级别",
    };
  }

  const lastDisposal = event.hazard.disposalRecords[0];
  if (!lastDisposal || !lastDisposal.isVerified) {
    return {
      canLift: false,
      reason: "最后一次处置记录未核实通过，不能解除管控",
    };
  }

  if (
    lastDisposal.currentLevel !== RISK_LEVEL.LOW &&
    lastDisposal.currentLevel !== RISK_LEVEL.NORMAL
  ) {
    return {
      canLift: false,
      reason: "最后一次处置记录风险等级未降到可控级别",
    };
  }

  const allArrived = event.controlGroups.every((group) =>
    group.packageResponsibilities.every(
      (pr) => pr.arrivalStatus === ARRIVAL_STATUS.ARRIVED,
    ),
  );

  if (!allArrived) {
    return { canLift: false, reason: "存在未到岗的包保责任" };
  }

  return { canLift: true };
}

function calculateResponseDuration(startedAt, endedAt) {
  if (!startedAt) return 0;
  const end = endedAt || new Date();
  const diffMs = end - startedAt;
  return Math.round(diffMs / (1000 * 60 * 60));
}

function generateSimilarityHash(type, area, description) {
  const cleanDesc = description
    .toLowerCase()
    .replace(/[^\u4e00-\u9fa5a-z0-9]/g, "")
    .slice(0, 100);
  let hash = 0;
  const str = `${type}|${area}|${cleanDesc}`;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
}

function calculateTextSimilarity(text1, text2) {
  const clean1 = text1.toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]/g, "");
  const clean2 = text2.toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]/g, "");

  if (clean1 === clean2) return 1;
  if (clean1.length === 0 || clean2.length === 0) return 0;

  const set1 = new Set();
  const set2 = new Set();
  const ngramSize = 2;

  for (let i = 0; i <= clean1.length - ngramSize; i++) {
    set1.add(clean1.slice(i, i + ngramSize));
  }
  for (let i = 0; i <= clean2.length - ngramSize; i++) {
    set2.add(clean2.slice(i, i + ngramSize));
  }

  let intersection = 0;
  for (const gram of set1) {
    if (set2.has(gram)) intersection++;
  }

  const union = set1.size + set2.size - intersection;
  return union > 0 ? intersection / union : 0;
}

async function findDuplicateHazard(type, area, description, excludeId = null) {
  const similarityHash = generateSimilarityHash(type, area, description);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const candidates = await prisma.riskHazard.findMany({
    where: {
      type,
      area,
      isDuplicate: false,
      masterHazardId: null,
      createdAt: { gte: thirtyDaysAgo },
      id: excludeId ? { not: excludeId } : undefined,
      OR: [{ similarityHash }, { similarityHash: null }],
    },
  });

  let bestMatch = null;
  let bestScore = 0;
  const SIMILARITY_THRESHOLD = 0.7;

  for (const candidate of candidates) {
    const score = calculateTextSimilarity(description, candidate.description);
    if (score > bestScore && score >= SIMILARITY_THRESHOLD) {
      bestScore = score;
      bestMatch = candidate;
    }
  }

  return bestMatch ? { hazard: bestMatch, similarity: bestScore } : null;
}

async function mergeHazard(masterHazard, newHazardData) {
  const existingSources = JSON.parse(masterHazard.allSources || "[]");
  const newSource = newHazardData.source;

  const allSources = existingSources.includes(newSource)
    ? existingSources
    : [...existingSources, newSource];

  if (!existingSources.includes(masterHazard.source)) {
    allSources.unshift(masterHazard.source);
  }

  const highestLevel = [masterHazard.riskLevel, newHazardData.riskLevel].sort(
    (a, b) => {
      const levelOrder = { HIGH: 0, MEDIUM: 1, LOW: 2, NORMAL: 3 };
      return levelOrder[a] - levelOrder[b];
    },
  )[0];

  const isKeyControl =
    highestLevel === RISK_LEVEL.HIGH || highestLevel === RISK_LEVEL.MEDIUM;

  const earliestDeadline =
    masterHazard.deadline && newHazardData.deadline
      ? masterHazard.deadline < new Date(newHazardData.deadline)
        ? masterHazard.deadline
        : new Date(newHazardData.deadline)
      : masterHazard.deadline || newHazardData.deadline
        ? new Date(newHazardData.deadline || masterHazard.deadline)
        : null;

  const duplicateHazard = await prisma.riskHazard.create({
    data: {
      ...newHazardData,
      hazardNo: await generateHazardNo(),
      isDuplicate: true,
      masterHazardId: masterHazard.id,
      mergedAt: new Date(),
      allSources: JSON.stringify([newSource]),
      similarityHash: generateSimilarityHash(
        newHazardData.type,
        newHazardData.area,
        newHazardData.description,
      ),
      isKeyControl,
      status: isKeyControl ? HAZARD_STATUS.PROCESSING : HAZARD_STATUS.PENDING,
      deadline: newHazardData.deadline
        ? new Date(newHazardData.deadline)
        : null,
    },
  });

  const updatedMaster = await prisma.riskHazard.update({
    where: { id: masterHazard.id },
    data: {
      allSources: JSON.stringify(allSources),
      riskLevel: highestLevel,
      isKeyControl,
      deadline: earliestDeadline,
      responsibleUnit:
        masterHazard.responsibleUnit || newHazardData.responsibleUnit,
      controlMeasures:
        masterHazard.controlMeasures || newHazardData.controlMeasures,
      similarityHash: generateSimilarityHash(
        masterHazard.type,
        masterHazard.area,
        masterHazard.description,
      ),
    },
  });

  return {
    masterHazard: updatedMaster,
    duplicateHazard,
    merged: true,
    mergeCount: allSources.length,
  };
}

async function createNewMasterHazard(hazardData) {
  const similarityHash = generateSimilarityHash(
    hazardData.type,
    hazardData.area,
    hazardData.description,
  );

  const isKeyControl =
    hazardData.riskLevel === RISK_LEVEL.HIGH ||
    hazardData.riskLevel === RISK_LEVEL.MEDIUM;
  const status = isKeyControl
    ? HAZARD_STATUS.PROCESSING
    : HAZARD_STATUS.PENDING;

  const hazard = await prisma.riskHazard.create({
    data: {
      ...hazardData,
      hazardNo: await generateHazardNo(),
      isKeyControl,
      status,
      isDuplicate: false,
      masterHazardId: null,
      allSources: JSON.stringify([hazardData.source]),
      similarityHash,
      deadline: hazardData.deadline ? new Date(hazardData.deadline) : null,
    },
  });

  return { masterHazard: hazard, merged: false, mergeCount: 1 };
}

function calculateKeyControlOnTimeRate(keyControlHazards, now = new Date()) {
  const dueHazards = keyControlHazards.filter((h) => {
    if (!h.deadline) return false;
    if (h.deadline > now) return false;
    return true;
  });

  if (dueHazards.length === 0) {
    return {
      rate: 0,
      onTimeCount: 0,
      dueCount: 0,
      totalCount: keyControlHazards.length,
    };
  }

  const onTimeCount = dueHazards.filter((h) => {
    if (
      h.status === HAZARD_STATUS.CLOSED ||
      h.status === HAZARD_STATUS.RESOLVED
    ) {
      return h.verifiedAt ? h.verifiedAt <= h.deadline : true;
    }
    return false;
  }).length;

  const rate = Math.round((onTimeCount / dueHazards.length) * 100);

  return {
    rate,
    onTimeCount,
    dueCount: dueHazards.length,
    totalCount: keyControlHazards.length,
    pendingDueCount: dueHazards.length - onTimeCount,
  };
}

module.exports = {
  generateHazardNo,
  formatHazard,
  formatDisposalRecord,
  updateHighRiskAreas,
  checkAndHandleRebound,
  canResolveHazard,
  HIGH_RISK_THRESHOLD,
  generateEventNo,
  formatMajorRiskEvent,
  formatControlGroup,
  formatPackageResponsibility,
  formatSituationAssessment,
  formatResponseAdjustment,
  canLiftResponse,
  calculateResponseDuration,
  generateSimilarityHash,
  calculateTextSimilarity,
  findDuplicateHazard,
  mergeHazard,
  createNewMasterHazard,
  getMasterHazardWhereClause,
  calculateKeyControlOnTimeRate,
};
