const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "..", "..", "prisma", "dev.db")}`;
}

const express = require("express");
const { PrismaClient } = require("@prisma/client");
const {
  createHazardSchema,
  updateHazardSchema,
  createDisposalSchema,
  updateLevelSchema,
  resolveHazardSchema,
  queryHazardSchema,
  RISK_LEVEL,
  HAZARD_STATUS,
  RISK_TREND,
  RESPONSE_STATUS,
} = require("../validations");
const {
  generateHazardNo,
  formatHazard,
  formatDisposalRecord,
  updateHighRiskAreas,
  checkAndHandleRebound,
  canResolveHazard,
  formatMajorRiskEvent,
  calculateResponseDuration,
  findDuplicateHazard,
  mergeHazard,
  createNewMasterHazard,
  getMasterHazardWhereClause,
} = require("../utils/helpers");
const { RESPONSE_LEVEL_LABEL, RESPONSE_STATUS_LABEL } = require("../constants");

const router = express.Router();
const prisma = new PrismaClient();

router.get("/", async (req, res, next) => {
  try {
    const { includeDuplicates, ...queryParams } = req.query;
    const query = queryHazardSchema.parse(queryParams);
    const { page = 1, pageSize = 10, ...filters } = query;

    const where = {};
    if (filters.type) where.type = filters.type;
    if (filters.riskLevel) where.riskLevel = filters.riskLevel;
    if (filters.status) where.status = filters.status;
    if (filters.area) where.area = { contains: filters.area };
    if (filters.source) where.source = filters.source;
    if (typeof filters.isKeyControl === "boolean")
      where.isKeyControl = filters.isKeyControl;
    if (typeof filters.isMajorRiskEvent === "boolean")
      where.isMajorRiskEvent = filters.isMajorRiskEvent;

    const finalWhere =
      includeDuplicates === "true" ? where : getMasterHazardWhereClause(where);

    const [total, hazards] = await Promise.all([
      prisma.riskHazard.count({ where: finalWhere }),
      prisma.riskHazard.findMany({
        where: finalWhere,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [
          { isMajorRiskEvent: "desc" },
          { isKeyControl: "desc" },
          { riskLevel: "asc" },
          { createdAt: "desc" },
        ],
        include: {
          _count: {
            select: {
              disposalRecords: true,
              majorRiskEvents: true,
              duplicateHazards: true,
            },
          },
        },
      }),
    ]);

    const formattedHazards = hazards.map((h) => ({
      ...formatHazard(h),
      disposalCount: h._count.disposalRecords,
      majorRiskEventCount: h._count.majorRiskEvents,
      duplicateCount: h._count.duplicateHazards,
    }));

    res.json({
      success: true,
      data: {
        list: formattedHazards,
        total,
        deduplicated: includeDuplicates !== "true",
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const hazard = await prisma.riskHazard.findUnique({
      where: { id: parseInt(id) },
      include: {
        disposalRecords: {
          orderBy: { createdAt: "desc" },
        },
        levelChanges: {
          orderBy: { createdAt: "desc" },
        },
        majorRiskEvents: {
          orderBy: { createdAt: "desc" },
          include: {
            _count: {
              select: {
                controlGroups: true,
                situationAssessments: true,
              },
            },
          },
        },
        duplicateHazards: {
          orderBy: { createdAt: "desc" },
        },
        masterHazard: true,
      },
    });

    if (!hazard) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    const formatted = formatHazard(hazard);
    formatted.disposalRecords =
      hazard.disposalRecords.map(formatDisposalRecord);
    formatted.levelChanges = hazard.levelChanges;
    formatted.majorRiskEvents = hazard.majorRiskEvents.map((e) => {
      const event = formatMajorRiskEvent(e);
      return {
        ...event,
        controlGroupCount: e._count?.controlGroups,
        assessmentCount: e._count?.situationAssessments,
        responseDuration: calculateResponseDuration(e.startedAt, e.endedAt),
      };
    });
    formatted.duplicateHazards = hazard.duplicateHazards.map(formatHazard);
    formatted.masterHazard = hazard.masterHazard
      ? formatHazard(hazard.masterHazard)
      : null;

    res.json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const body = createHazardSchema.parse(req.body);

    const duplicateResult = await findDuplicateHazard(
      body.type,
      body.area,
      body.description,
    );

    let result;
    let message;

    if (duplicateResult) {
      result = await mergeHazard(duplicateResult.hazard, body);
      const similarityPct = Math.round(duplicateResult.similarity * 100);
      message = `该隐患与已有记录相似度达${similarityPct}%，已自动合并归集，来源已追加到主记录`;
    } else {
      result = await createNewMasterHazard(body);
      message = "隐患登记成功";
    }

    await updateHighRiskAreas();

    const responseData = {
      ...formatHazard(result.masterHazard),
      merged: result.merged,
      mergeCount: result.mergeCount,
      similarity: duplicateResult?.similarity,
      duplicateHazardNo: result.duplicateHazard?.hazardNo,
    };

    res.status(201).json({
      success: true,
      data: responseData,
      message,
    });
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = updateHazardSchema.parse(req.body);

    const existing = await prisma.riskHazard.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    const updateData = { ...body };
    if (body.deadline) updateData.deadline = new Date(body.deadline);
    if (body.verifiedAt) updateData.verifiedAt = new Date(body.verifiedAt);

    if (body.riskLevel && body.riskLevel !== existing.riskLevel) {
      updateData.isKeyControl =
        body.riskLevel === RISK_LEVEL.HIGH ||
        body.riskLevel === RISK_LEVEL.MEDIUM;
    }

    const hazard = await prisma.riskHazard.update({
      where: { id: parseInt(id) },
      data: updateData,
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatHazard(hazard),
      message: "隐患更新成功",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/disposal", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = createDisposalSchema.parse({
      ...req.body,
      hazardId: parseInt(id),
    });

    const hazard = await prisma.riskHazard.findUnique({
      where: { id: parseInt(id) },
    });

    if (!hazard) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    const reboundResult = await checkAndHandleRebound(
      parseInt(id),
      body.riskTrend,
      body.currentLevel,
      body.operator,
    );

    const result = await prisma.$transaction(async (tx) => {
      const disposalRecord = await tx.disposalRecord.create({
        data: {
          ...body,
          hazardId: parseInt(id),
        },
      });

      const updateData = {
        riskLevel: body.currentLevel,
        status:
          hazard.status === HAZARD_STATUS.PENDING
            ? HAZARD_STATUS.PROCESSING
            : hazard.status === HAZARD_STATUS.REBOUND
              ? HAZARD_STATUS.PROCESSING
              : hazard.status,
      };

      if (reboundResult?.rebound) {
        updateData.status = HAZARD_STATUS.REBOUND;
      }

      await tx.riskHazard.update({
        where: { id: parseInt(id) },
        data: updateData,
      });

      if (hazard.isMajorRiskEvent && body.description) {
        const activeEvent = await tx.majorRiskEvent.findFirst({
          where: {
            hazardId: parseInt(id),
            responseStatus: {
              not: RESPONSE_STATUS.LIFTED,
            },
          },
        });

        if (activeEvent) {
          await tx.majorRiskEvent.update({
            where: { id: activeEvent.id },
            data: {
              riskSituation: body.description,
            },
          });
        }
      }

      return { disposalRecord, updateData };
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatDisposalRecord(result.disposalRecord),
      message: reboundResult?.rebound
        ? "处置记录已登记，注意：风险已反弹！"
        : hazard.isMajorRiskEvent
          ? "处置记录已登记，重大风险事件态势已同步更新"
          : "处置记录登记成功",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/level", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = updateLevelSchema.parse({
      ...req.body,
      hazardId: parseInt(id),
    });

    const hazard = await prisma.riskHazard.findUnique({
      where: { id: parseInt(id) },
    });

    if (!hazard) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    await prisma.riskLevelChange.create({
      data: {
        hazardId: parseInt(id),
        oldLevel: hazard.riskLevel,
        newLevel: body.newLevel,
        changeReason: body.changeReason,
        operator: body.operator,
      },
    });

    const isKeyControl =
      body.newLevel === RISK_LEVEL.HIGH || body.newLevel === RISK_LEVEL.MEDIUM;

    const updatedHazard = await prisma.riskHazard.update({
      where: { id: parseInt(id) },
      data: {
        riskLevel: body.newLevel,
        isKeyControl,
      },
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatHazard(updatedHazard),
      message: "风险等级调整成功",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/resolve", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = resolveHazardSchema.parse(req.body);

    const checkResult = await canResolveHazard(parseInt(id));
    if (!checkResult.canResolve) {
      return res.status(400).json({
        success: false,
        message: checkResult.reason,
      });
    }

    const activeEvent = await prisma.majorRiskEvent.findFirst({
      where: {
        hazardId: parseInt(id),
        responseStatus: {
          not: RESPONSE_STATUS.LIFTED,
        },
      },
    });

    if (activeEvent) {
      return res.status(400).json({
        success: false,
        message: "该隐患存在未解除的重大风险事件，请先解除响应再结案",
      });
    }

    const hazard = await prisma.riskHazard.update({
      where: { id: parseInt(id) },
      data: {
        status: HAZARD_STATUS.CLOSED,
        isResolved: true,
        verifiedBy: body.verifiedBy,
        verifiedAt: new Date(),
      },
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatHazard(hazard),
      message: "隐患已核实消除，结案成功",
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    const existing = await prisma.riskHazard.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    await prisma.$transaction(async (tx) => {
      const events = await tx.majorRiskEvent.findMany({
        where: { hazardId: parseInt(id) },
        select: { id: true },
      });
      const eventIds = events.map((e) => e.id);

      const groups = await tx.stabilityControlGroup.findMany({
        where: { eventId: { in: eventIds } },
        select: { id: true },
      });
      const groupIds = groups.map((g) => g.id);

      await tx.packageResponsibility.deleteMany({
        where: { groupId: { in: groupIds } },
      });
      await tx.stabilityControlGroup.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await tx.riskSituationAssessment.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await tx.responseAdjustment.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await tx.majorRiskEvent.deleteMany({
        where: { hazardId: parseInt(id) },
      });
      await tx.disposalRecord.deleteMany({ where: { hazardId: parseInt(id) } });
      await tx.riskLevelChange.deleteMany({
        where: { hazardId: parseInt(id) },
      });
      await tx.riskHazard.delete({ where: { id: parseInt(id) } });
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      message: "隐患删除成功",
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
