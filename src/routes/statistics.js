const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "..", "..", "prisma", "dev.db")}`;
}

const express = require("express");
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

const {
  HAZARD_TYPE,
  RISK_LEVEL,
  HAZARD_STATUS,
  HAZARD_SOURCE,
  RESPONSE_LEVEL,
  RESPONSE_STATUS,
} = require("../validations");
const {
  updateHighRiskAreas,
  calculateResponseDuration,
  getMasterHazardWhereClause,
  calculateKeyControlOnTimeRate,
} = require("../utils/helpers");
const { RESPONSE_LEVEL_LABEL, RESPONSE_STATUS_LABEL } = require("../constants");

const router = express.Router();
const prisma = new PrismaClient();

router.get("/", async (req, res, next) => {
  try {
    const masterWhere = getMasterHazardWhereClause();
    const [
      allHazards,
      allHazardsWithDuplicates,
      keyControlHazards,
      highRiskAreas,
      majorRiskEvents,
    ] = await Promise.all([
      prisma.riskHazard.findMany({ where: masterWhere }),
      prisma.riskHazard.findMany(),
      prisma.riskHazard.findMany({
        where: getMasterHazardWhereClause({ isKeyControl: true }),
      }),
      prisma.highRiskArea.findMany({
        orderBy: { hazardCount: "desc" },
      }),
      prisma.majorRiskEvent.findMany({
        include: {
          hazard: {
            select: {
              area: true,
              type: true,
            },
          },
        },
      }),
    ]);

    const typeStats = {};
    Object.values(HAZARD_TYPE).forEach((type) => {
      typeStats[type] = {
        count: allHazards.filter((h) => h.type === type).length,
        label: HAZARD_TYPE_LABEL[type],
      };
    });

    const levelStats = {};
    Object.values(RISK_LEVEL).forEach((level) => {
      levelStats[level] = {
        count: allHazards.filter((h) => h.riskLevel === level).length,
        label: RISK_LEVEL_LABEL[level],
      };
    });

    const sourceStats = {};
    Object.values(HAZARD_SOURCE).forEach((source) => {
      sourceStats[source] = {
        count: allHazards.filter((h) => {
          const sources = JSON.parse(h.allSources || "[]");
          return sources.includes(source);
        }).length,
        label: HAZARD_SOURCE_LABEL[source],
      };
    });

    const statusStats = {};
    Object.values(HAZARD_STATUS).forEach((status) => {
      statusStats[status] = {
        count: allHazards.filter((h) => h.status === status).length,
        label: HAZARD_STATUS_LABEL[status],
      };
    });

    const areaStats = {};
    allHazards.forEach((h) => {
      if (!areaStats[h.area]) {
        areaStats[h.area] = { area: h.area, count: 0, typeBreakdown: {} };
      }
      areaStats[h.area].count++;
      areaStats[h.area].typeBreakdown[h.type] =
        (areaStats[h.area].typeBreakdown[h.type] || 0) + 1;
    });
    const areaDistribution = Object.values(areaStats)
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        ...item,
        typeBreakdown: Object.entries(item.typeBreakdown).map(
          ([type, count]) => ({
            type,
            typeLabel: HAZARD_TYPE_LABEL[type],
            count,
          }),
        ),
      }));

    const now = new Date();
    const onTimeRateResult = calculateKeyControlOnTimeRate(
      keyControlHazards,
      now,
    );

    const resolvedCount = allHazards.filter(
      (h) => h.status === HAZARD_STATUS.CLOSED,
    ).length;
    const totalResolvable = allHazards.filter(
      (h) => h.status !== HAZARD_STATUS.PENDING,
    ).length;
    const resolutionRate =
      totalResolvable > 0
        ? Math.round((resolvedCount / totalResolvable) * 100)
        : 0;

    const pendingCount = allHazards.filter(
      (h) => h.status === HAZARD_STATUS.PENDING,
    ).length;
    const processingCount = allHazards.filter(
      (h) => h.status === HAZARD_STATUS.PROCESSING,
    ).length;
    const controlledCount = allHazards.filter(
      (h) => h.status === HAZARD_STATUS.CONTROLLED,
    ).length;
    const resolvedClosedCount = allHazards.filter(
      (h) =>
        h.status === HAZARD_STATUS.RESOLVED ||
        h.status === HAZARD_STATUS.CLOSED,
    ).length;
    const reboundCount = allHazards.filter(
      (h) => h.status === HAZARD_STATUS.REBOUND,
    ).length;

    const duplicateCount = allHazardsWithDuplicates.length - allHazards.length;

    const formattedHighRiskAreas = highRiskAreas.map((area) => ({
      ...area,
      hazardTypeLabel: HAZARD_TYPE_LABEL[area.hazardType] || area.hazardType,
    }));

    const majorRiskEventCount = majorRiskEvents.length;
    const activeMajorRiskEvents = majorRiskEvents.filter(
      (e) => e.responseStatus !== RESPONSE_STATUS.LIFTED,
    ).length;
    const liftedMajorRiskEvents = majorRiskEvents.filter(
      (e) => e.responseStatus === RESPONSE_STATUS.LIFTED,
    ).length;
    const liftRate =
      majorRiskEventCount > 0
        ? Math.round((liftedMajorRiskEvents / majorRiskEventCount) * 100)
        : 0;

    const responseLevelStats = {};
    Object.values(RESPONSE_LEVEL).forEach((level) => {
      const events = majorRiskEvents.filter((e) => e.responseLevel === level);
      const totalDuration = events.reduce((sum, e) => {
        if (e.startedAt) {
          return sum + calculateResponseDuration(e.startedAt, e.endedAt);
        }
        return sum;
      }, 0);
      const avgDuration =
        events.length > 0 ? Math.round(totalDuration / events.length) : 0;
      responseLevelStats[level] = {
        count: events.length,
        label: RESPONSE_LEVEL_LABEL[level],
        totalDuration,
        avgDuration,
        activeCount: events.filter(
          (e) => e.responseStatus !== RESPONSE_STATUS.LIFTED,
        ).length,
        liftedCount: events.filter(
          (e) => e.responseStatus === RESPONSE_STATUS.LIFTED,
        ).length,
      };
    });

    const responseStatusStats = {};
    Object.values(RESPONSE_STATUS).forEach((status) => {
      responseStatusStats[status] = {
        count: majorRiskEvents.filter((e) => e.responseStatus === status)
          .length,
        label: RESPONSE_STATUS_LABEL[status],
      };
    });

    const majorRiskAreaStats = {};
    majorRiskEvents.forEach((e) => {
      const area = e.hazard?.area;
      if (!area) return;
      if (!majorRiskAreaStats[area]) {
        majorRiskAreaStats[area] = { area, count: 0, activeCount: 0 };
      }
      majorRiskAreaStats[area].count++;
      if (e.responseStatus !== RESPONSE_STATUS.LIFTED) {
        majorRiskAreaStats[area].activeCount++;
      }
    });
    const majorRiskAreaDistribution = Object.values(majorRiskAreaStats)
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        ...item,
        liftRate:
          item.count > 0
            ? Math.round(((item.count - item.activeCount) / item.count) * 100)
            : 0,
      }));

    const responseTimeliness = majorRiskEvents
      .filter(
        (e) =>
          e.responseStatus === RESPONSE_STATUS.LIFTED &&
          e.startedAt &&
          e.endedAt,
      )
      .map((e) => ({
        eventNo: e.eventNo,
        responseLevel: e.responseLevel,
        responseLevelLabel: RESPONSE_LEVEL_LABEL[e.responseLevel],
        duration: calculateResponseDuration(e.startedAt, e.endedAt),
        area: e.hazard?.area,
      }))
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10);

    res.json({
      success: true,
      data: {
        overview: {
          totalCount: allHazards.length,
          totalCountWithDuplicates: allHazardsWithDuplicates.length,
          duplicateCount,
          deduplicated: true,
          keyControlCount: keyControlHazards.length,
          pendingCount,
          processingCount,
          controlledCount,
          resolvedCount: resolvedClosedCount,
          reboundCount,
          resolutionRate,
          keyControlOnTimeRate: onTimeRateResult.rate,
          keyControlOnTimeDetail: {
            onTimeCount: onTimeRateResult.onTimeCount,
            dueCount: onTimeRateResult.dueCount,
            pendingDueCount: onTimeRateResult.pendingDueCount,
            totalKeyControl: onTimeRateResult.totalCount,
          },
          majorRiskEventCount,
          activeMajorRiskEvents,
          liftedMajorRiskEvents,
          majorRiskLiftRate: liftRate,
        },
        typeStats,
        levelStats,
        sourceStats,
        statusStats,
        areaDistribution,
        highRiskAreas: formattedHighRiskAreas,
        highRiskAreaCount: formattedHighRiskAreas.length,
        majorRiskStats: {
          responseLevelStats,
          responseStatusStats,
          areaDistribution: majorRiskAreaDistribution,
          responseTimeliness,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/high-risk-areas", async (req, res, next) => {
  try {
    await updateHighRiskAreas();

    const areas = await prisma.highRiskArea.findMany({
      orderBy: { hazardCount: "desc" },
    });

    const formattedAreas = areas.map((area) => ({
      ...area,
      hazardTypeLabel: HAZARD_TYPE_LABEL[area.hazardType] || area.hazardType,
    }));

    res.json({
      success: true,
      data: formattedAreas,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/key-control", async (req, res, next) => {
  try {
    const { page = 1, pageSize = 10, includeDuplicates } = req.query;
    const pageNum = parseInt(page);
    const size = parseInt(pageSize);

    const where =
      includeDuplicates === "true"
        ? { isKeyControl: true }
        : getMasterHazardWhereClause({ isKeyControl: true });

    const [total, hazards] = await Promise.all([
      prisma.riskHazard.count({ where }),
      prisma.riskHazard.findMany({
        where,
        skip: (pageNum - 1) * size,
        take: size,
        orderBy: [{ riskLevel: "asc" }, { deadline: "asc" }],
        include: {
          _count: {
            select: {
              disposalRecords: true,
              duplicateHazards: true,
            },
          },
        },
      }),
    ]);

    const now = new Date();
    const overdueCount = hazards.filter(
      (h) =>
        h.deadline &&
        h.deadline < now &&
        h.status !== HAZARD_STATUS.CLOSED &&
        h.status !== HAZARD_STATUS.RESOLVED,
    ).length;

    const formattedHazards = hazards.map((h) => {
      const isOverdue =
        h.deadline &&
        h.deadline < now &&
        h.status !== HAZARD_STATUS.CLOSED &&
        h.status !== HAZARD_STATUS.RESOLVED;
      const daysRemaining = h.deadline
        ? Math.ceil((h.deadline - now) / (1000 * 60 * 60 * 24))
        : null;

      const allSourcesArray = JSON.parse(h.allSources || "[]");
      const allSourceLabels = allSourcesArray.map(
        (s) => HAZARD_SOURCE_LABEL[s] || s,
      );

      return {
        id: h.id,
        hazardNo: h.hazardNo,
        type: h.type,
        typeLabel: HAZARD_TYPE_LABEL[h.type],
        area: h.area,
        description: h.description,
        riskLevel: h.riskLevel,
        riskLevelLabel: RISK_LEVEL_LABEL[h.riskLevel],
        status: h.status,
        statusLabel: HAZARD_STATUS_LABEL[h.status],
        responsibleUnit: h.responsibleUnit,
        controlMeasures: h.controlMeasures,
        deadline: h.deadline,
        isOverdue,
        daysRemaining,
        disposalCount: h._count.disposalRecords,
        duplicateCount: h._count.duplicateHazards,
        allSources: allSourcesArray,
        allSourceLabels,
      };
    });

    res.json({
      success: true,
      data: {
        list: formattedHazards,
        total,
        deduplicated: includeDuplicates !== "true",
        page: pageNum,
        pageSize: size,
        totalPages: Math.ceil(total / size),
        overdueCount,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/trend", async (req, res, next) => {
  try {
    const { includeDuplicates } = req.query;
    const where =
      includeDuplicates === "true" ? {} : getMasterHazardWhereClause();

    const allHazards = await prisma.riskHazard.findMany({
      where,
      include: {
        disposalRecords: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    const last30Days = [];
    for (let i = 29; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      last30Days.push(date);
    }

    const dailyStats = last30Days.map((date) => {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      const registered = allHazards.filter(
        (h) => h.createdAt >= date && h.createdAt < nextDay,
      ).length;

      const disposed = allHazards.filter((h) =>
        h.disposalRecords.some(
          (d) => d.createdAt >= date && d.createdAt < nextDay,
        ),
      ).length;

      const resolved = allHazards.filter(
        (h) => h.verifiedAt && h.verifiedAt >= date && h.verifiedAt < nextDay,
      ).length;

      return {
        date: date.toISOString().split("T")[0],
        registered,
        disposed,
        resolved,
      };
    });

    res.json({
      success: true,
      data: dailyStats,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
