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
} = require("../validations");
const {
  generateHazardNo,
  formatHazard,
  formatDisposalRecord,
  updateHighRiskAreas,
  checkAndHandleRebound,
  canResolveHazard,
} = require("../utils/helpers");

const router = express.Router();
const prisma = new PrismaClient();

router.get("/", async (req, res, next) => {
  try {
    const query = queryHazardSchema.parse(req.query);
    const { page = 1, pageSize = 10, ...filters } = query;

    const where = {};
    if (filters.type) where.type = filters.type;
    if (filters.riskLevel) where.riskLevel = filters.riskLevel;
    if (filters.status) where.status = filters.status;
    if (filters.area) where.area = { contains: filters.area };
    if (filters.source) where.source = filters.source;
    if (typeof filters.isKeyControl === "boolean")
      where.isKeyControl = filters.isKeyControl;

    const [total, hazards] = await Promise.all([
      prisma.riskHazard.count({ where }),
      prisma.riskHazard.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [
          { isKeyControl: "desc" },
          { riskLevel: "asc" },
          { createdAt: "desc" },
        ],
        include: {
          _count: {
            select: { disposalRecords: true },
          },
        },
      }),
    ]);

    const formattedHazards = hazards.map((h) => ({
      ...formatHazard(h),
      disposalCount: h._count.disposalRecords,
    }));

    res.json({
      success: true,
      data: {
        list: formattedHazards,
        total,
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

    const hazardNo = await generateHazardNo();

    const isKeyControl =
      body.riskLevel === RISK_LEVEL.HIGH ||
      body.riskLevel === RISK_LEVEL.MEDIUM;
    const status = isKeyControl
      ? HAZARD_STATUS.PROCESSING
      : HAZARD_STATUS.PENDING;

    const data = {
      ...body,
      hazardNo,
      isKeyControl,
      status,
      deadline: body.deadline ? new Date(body.deadline) : null,
    };

    const hazard = await prisma.riskHazard.create({ data });

    await updateHighRiskAreas();

    res.status(201).json({
      success: true,
      data: formatHazard(hazard),
      message: "隐患登记成功",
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

    const disposalRecord = await prisma.disposalRecord.create({
      data: {
        ...body,
        hazardId: parseInt(id),
      },
    });

    const updateData = {
      riskLevel: body.currentLevel,
      status:
        body.riskTrend === RISK_TREND.DOWN &&
        body.currentLevel === RISK_LEVEL.NORMAL
          ? HAZARD_STATUS.RESOLVED
          : hazard.status === HAZARD_STATUS.PENDING
            ? HAZARD_STATUS.PROCESSING
            : hazard.status,
    };

    if (reboundResult?.rebound) {
      updateData.status = HAZARD_STATUS.REBOUND;
    }

    await prisma.riskHazard.update({
      where: { id: parseInt(id) },
      data: updateData,
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatDisposalRecord(disposalRecord),
      message: reboundResult?.rebound
        ? "处置记录已登记，注意：风险已反弹！"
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

    await prisma.$transaction([
      prisma.disposalRecord.deleteMany({ where: { hazardId: parseInt(id) } }),
      prisma.riskLevelChange.deleteMany({ where: { hazardId: parseInt(id) } }),
      prisma.riskHazard.delete({ where: { id: parseInt(id) } }),
    ]);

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
