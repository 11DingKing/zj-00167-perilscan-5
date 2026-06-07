const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "..", "..", "prisma", "dev.db")}`;
}

const express = require("express");
const { PrismaClient } = require("@prisma/client");
const {
  createMajorRiskEventSchema,
  startResponseSchema,
  createControlGroupSchema,
  createPackageResponsibilitySchema,
  updateArrivalStatusSchema,
  createSituationAssessmentSchema,
  adjustResponseLevelSchema,
  liftResponseSchema,
  queryMajorRiskEventSchema,
  RISK_LEVEL,
  HAZARD_STATUS,
  RESPONSE_STATUS,
  RESPONSE_LEVEL,
  ARRIVAL_STATUS,
} = require("../validations");
const {
  HAZARD_TYPE_LABEL,
  RISK_LEVEL_LABEL,
  HAZARD_STATUS_LABEL,
  RESPONSE_LEVEL_LABEL,
  RESPONSE_STATUS_LABEL,
  PACKAGE_PHASE_LABEL,
} = require("../constants");
const {
  generateEventNo,
  formatMajorRiskEvent,
  formatControlGroup,
  formatPackageResponsibility,
  formatSituationAssessment,
  formatResponseAdjustment,
  canLiftResponse,
  calculateResponseDuration,
  updateHighRiskAreas,
} = require("../utils/helpers");

const router = express.Router();
const prisma = new PrismaClient();

router.get("/", async (req, res, next) => {
  try {
    const query = queryMajorRiskEventSchema.parse(req.query);
    const { page = 1, pageSize = 10, ...filters } = query;

    const where = {};
    if (filters.hazardId) where.hazardId = filters.hazardId;
    if (filters.responseLevel) where.responseLevel = filters.responseLevel;
    if (filters.responseStatus) where.responseStatus = filters.responseStatus;
    if (filters.area) {
      where.hazard = {
        area: { contains: filters.area },
      };
    }

    const [total, events] = await Promise.all([
      prisma.majorRiskEvent.count({ where }),
      prisma.majorRiskEvent.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: "desc" }],
        include: {
          hazard: {
            select: {
              hazardNo: true,
              type: true,
              area: true,
              description: true,
              riskLevel: true,
              status: true,
            },
          },
          _count: {
            select: {
              controlGroups: true,
              situationAssessments: true,
              responseAdjustments: true,
            },
          },
        },
      }),
    ]);

    const formattedEvents = events.map((e) => {
      const formatted = formatMajorRiskEvent(e);
      return {
        ...formatted,
        hazardNo: e.hazard?.hazardNo,
        hazardType: e.hazard?.type,
        hazardTypeLabel: HAZARD_TYPE_LABEL[e.hazard?.type],
        hazardArea: e.hazard?.area,
        hazardDescription: e.hazard?.description,
        hazardRiskLevel: e.hazard?.riskLevel,
        hazardRiskLevelLabel: RISK_LEVEL_LABEL[e.hazard?.riskLevel],
        hazardStatus: e.hazard?.status,
        hazardStatusLabel: HAZARD_STATUS_LABEL[e.hazard?.status],
        controlGroupCount: e._count?.controlGroups,
        assessmentCount: e._count?.situationAssessments,
        adjustmentCount: e._count?.responseAdjustments,
        responseDuration: calculateResponseDuration(e.startedAt, e.endedAt),
      };
    });

    res.json({
      success: true,
      data: {
        list: formattedEvents,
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
    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: parseInt(id) },
      include: {
        hazard: {
          select: {
            hazardNo: true,
            type: true,
            area: true,
            description: true,
            riskLevel: true,
            status: true,
            responsibleUnit: true,
            controlMeasures: true,
          },
        },
        controlGroups: {
          orderBy: { createdAt: "asc" },
          include: {
            packageResponsibilities: {
              orderBy: { createdAt: "asc" },
            },
          },
        },
        situationAssessments: {
          orderBy: { createdAt: "desc" },
        },
        responseAdjustments: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    const formatted = formatMajorRiskEvent(event);
    formatted.hazard = {
      ...event.hazard,
      typeLabel: HAZARD_TYPE_LABEL[event.hazard?.type],
      riskLevelLabel: RISK_LEVEL_LABEL[event.hazard?.riskLevel],
      statusLabel: HAZARD_STATUS_LABEL[event.hazard?.status],
    };
    formatted.controlGroups = event.controlGroups.map((g) => {
      const group = formatControlGroup(g);
      group.packageResponsibilities = g.packageResponsibilities.map(
        formatPackageResponsibility,
      );
      return group;
    });
    formatted.situationAssessments = event.situationAssessments.map(
      formatSituationAssessment,
    );
    formatted.responseAdjustments = event.responseAdjustments.map(
      formatResponseAdjustment,
    );
    formatted.responseDuration = calculateResponseDuration(
      event.startedAt,
      event.endedAt,
    );

    res.json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/escalate", async (req, res, next) => {
  try {
    const body = createMajorRiskEventSchema.parse(req.body);

    const hazard = await prisma.riskHazard.findUnique({
      where: { id: body.hazardId },
    });

    if (!hazard) {
      return res.status(404).json({
        success: false,
        message: "隐患不存在",
      });
    }

    if (
      hazard.riskLevel !== RISK_LEVEL.HIGH &&
      hazard.riskLevel !== RISK_LEVEL.MEDIUM
    ) {
      return res.status(400).json({
        success: false,
        message: "只有中高风险隐患才能升格为重大风险事件",
      });
    }

    const existingActiveEvent = await prisma.majorRiskEvent.findFirst({
      where: {
        hazardId: body.hazardId,
        responseStatus: {
          in: [
            RESPONSE_STATUS.PENDING,
            RESPONSE_STATUS.ACTIVE,
            RESPONSE_STATUS.ADJUSTING,
            RESPONSE_STATUS.LIFTING,
          ],
        },
      },
    });

    if (existingActiveEvent) {
      return res.status(400).json({
        success: false,
        message: "该隐患已有未解除的重大风险事件",
      });
    }

    const eventNo = await generateEventNo();

    const event = await prisma.$transaction(async (tx) => {
      const newEvent = await tx.majorRiskEvent.create({
        data: {
          eventNo,
          hazardId: body.hazardId,
          responseLevel: body.responseLevel,
          escalationReason: body.escalationReason,
          riskSituation: body.riskSituation,
          operator: body.operator,
        },
      });

      await tx.riskHazard.update({
        where: { id: body.hazardId },
        data: {
          isMajorRiskEvent: true,
          status: HAZARD_STATUS.PROCESSING,
        },
      });

      return newEvent;
    });

    res.status(201).json({
      success: true,
      data: formatMajorRiskEvent(event),
      message: "重大风险事件升格成功",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/start", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = startResponseSchema.parse(req.body);

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: parseInt(id) },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    if (event.responseStatus !== RESPONSE_STATUS.PENDING) {
      return res.status(400).json({
        success: false,
        message: "只有待启动状态的事件才能启动响应",
      });
    }

    const updatedEvent = await prisma.majorRiskEvent.update({
      where: { id: parseInt(id) },
      data: {
        responseStatus: RESPONSE_STATUS.ACTIVE,
        startedAt: new Date(),
      },
    });

    res.json({
      success: true,
      data: formatMajorRiskEvent(updatedEvent),
      message: `已启动${RESPONSE_LEVEL_LABEL[updatedEvent.responseLevel]}`,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/control-group", async (req, res, next) => {
  try {
    const body = createControlGroupSchema.parse(req.body);

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: body.eventId },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    if (event.responseStatus === RESPONSE_STATUS.LIFTED) {
      return res.status(400).json({
        success: false,
        message: "已解除响应的事件不能再组建稳控小组",
      });
    }

    const group = await prisma.stabilityControlGroup.create({
      data: {
        eventId: body.eventId,
        groupName: body.groupName,
        leadUnit: body.leadUnit,
        memberUnits: JSON.stringify(body.memberUnits),
        groupLeader: body.groupLeader,
        deputyLeaders: body.deputyLeaders
          ? JSON.stringify(body.deputyLeaders)
          : null,
      },
    });

    res.status(201).json({
      success: true,
      data: formatControlGroup(group),
      message: "稳控小组组建成功",
    });
  } catch (error) {
    next(error);
  }
});

router.get("/control-group/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const group = await prisma.stabilityControlGroup.findUnique({
      where: { id: parseInt(id) },
      include: {
        packageResponsibilities: {
          orderBy: { createdAt: "asc" },
        },
        event: {
          select: {
            eventNo: true,
            responseLevel: true,
            responseStatus: true,
          },
        },
      },
    });

    if (!group) {
      return res.status(404).json({
        success: false,
        message: "稳控小组不存在",
      });
    }

    const formatted = formatControlGroup(group);
    formatted.packageResponsibilities = group.packageResponsibilities.map(
      formatPackageResponsibility,
    );
    formatted.event = {
      ...group.event,
      responseLevelLabel: RESPONSE_LEVEL_LABEL[group.event.responseLevel],
      responseStatusLabel: RESPONSE_STATUS_LABEL[group.event.responseStatus],
    };

    res.json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/package-responsibility", async (req, res, next) => {
  try {
    const body = createPackageResponsibilitySchema.parse(req.body);

    const group = await prisma.stabilityControlGroup.findUnique({
      where: { id: body.groupId },
      include: { event: true },
    });

    if (!group) {
      return res.status(404).json({
        success: false,
        message: "稳控小组不存在",
      });
    }

    if (group.event.responseStatus === RESPONSE_STATUS.LIFTED) {
      return res.status(400).json({
        success: false,
        message: "已解除响应的事件不能再分配包保责任",
      });
    }

    const responsibility = await prisma.packageResponsibility.create({
      data: {
        groupId: body.groupId,
        responsibleUnit: body.responsibleUnit,
        responsiblePerson: body.responsiblePerson,
        packagePhase: body.packagePhase,
        packageMeasures: body.packageMeasures,
        arrivalDeadline: new Date(body.arrivalDeadline),
        remarks: body.remarks,
      },
    });

    res.status(201).json({
      success: true,
      data: formatPackageResponsibility(responsibility),
      message: "包保责任分配成功",
    });
  } catch (error) {
    next(error);
  }
});

router.put("/package-responsibility/:id/arrival", async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = updateArrivalStatusSchema.parse(req.body);

    const responsibility = await prisma.packageResponsibility.findUnique({
      where: { id: parseInt(id) },
    });

    if (!responsibility) {
      return res.status(404).json({
        success: false,
        message: "包保责任不存在",
      });
    }

    const updateData = {
      arrivalStatus: body.arrivalStatus,
      remarks: body.remarks,
    };

    if (body.arrivalStatus === ARRIVAL_STATUS.ARRIVED) {
      updateData.arrivedAt = new Date();
    }

    const updated = await prisma.packageResponsibility.update({
      where: { id: parseInt(id) },
      data: updateData,
    });

    res.json({
      success: true,
      data: formatPackageResponsibility(updated),
      message: `到岗状态已更新为${
        body.arrivalStatus === ARRIVAL_STATUS.ARRIVED
          ? "已到岗"
          : body.arrivalStatus === ARRIVAL_STATUS.DELAYED
            ? "延迟到岗"
            : "待到岗"
      }`,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/situation-assessment", async (req, res, next) => {
  try {
    const body = createSituationAssessmentSchema.parse(req.body);

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: body.eventId },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    if (event.responseStatus === RESPONSE_STATUS.LIFTED) {
      return res.status(400).json({
        success: false,
        message: "已解除响应的事件不能再进行态势研判",
      });
    }

    const assessment = await prisma.$transaction(async (tx) => {
      const newAssessment = await tx.riskSituationAssessment.create({
        data: {
          eventId: body.eventId,
          currentLevel: body.currentLevel,
          riskTrend: body.riskTrend,
          assessment: body.assessment,
          suggestions: body.suggestions,
          assessedBy: body.assessedBy,
        },
      });

      await tx.riskHazard.update({
        where: { id: event.hazardId },
        data: {
          riskLevel: body.currentLevel,
        },
      });

      await tx.majorRiskEvent.update({
        where: { id: body.eventId },
        data: {
          riskSituation: body.assessment,
        },
      });

      return newAssessment;
    });

    await updateHighRiskAreas();

    res.status(201).json({
      success: true,
      data: formatSituationAssessment(assessment),
      message: "态势研判已登记",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/adjust-level", async (req, res, next) => {
  try {
    const body = adjustResponseLevelSchema.parse(req.body);

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: body.eventId },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    if (event.responseStatus === RESPONSE_STATUS.LIFTED) {
      return res.status(400).json({
        success: false,
        message: "已解除响应的事件不能再调整响应级别",
      });
    }

    if (event.responseLevel === body.newLevel) {
      return res.status(400).json({
        success: false,
        message: "新响应级别与当前级别相同，无需调整",
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const adjustment = await tx.responseAdjustment.create({
        data: {
          eventId: body.eventId,
          oldLevel: event.responseLevel,
          newLevel: body.newLevel,
          adjustmentReason: body.adjustmentReason,
          operator: body.operator,
        },
      });

      const updatedEvent = await tx.majorRiskEvent.update({
        where: { id: body.eventId },
        data: {
          responseLevel: body.newLevel,
          responseStatus: RESPONSE_STATUS.ACTIVE,
        },
      });

      return { adjustment, updatedEvent };
    });

    res.json({
      success: true,
      data: {
        adjustment: formatResponseAdjustment(result.adjustment),
        event: formatMajorRiskEvent(result.updatedEvent),
      },
      message: `响应级别已从${RESPONSE_LEVEL_LABEL[event.responseLevel]}调整为${RESPONSE_LEVEL_LABEL[body.newLevel]}`,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/lift", async (req, res, next) => {
  try {
    const body = liftResponseSchema.parse(req.body);

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: body.eventId },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    const checkResult = await canLiftResponse(body.eventId);
    if (!checkResult.canLift) {
      return res.status(400).json({
        success: false,
        message: checkResult.reason,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const hazard = await tx.riskHazard.findUnique({
        where: { id: event.hazardId },
        include: {
          disposalRecords: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          majorRiskEvents: {
            where: {
              responseStatus: { not: RESPONSE_STATUS.LIFTED },
              id: { not: body.eventId },
            },
          },
        },
      });

      const targetLevel =
        hazard.disposalRecords[0]?.currentLevel || hazard.riskLevel;
      const isKeyControl =
        targetLevel === RISK_LEVEL.HIGH || targetLevel === RISK_LEVEL.MEDIUM;

      if (isKeyControl) {
        throw new Error("风险等级仍处于中高风险，不能解除管控");
      }

      const updatedEvent = await tx.majorRiskEvent.update({
        where: { id: body.eventId },
        data: {
          responseStatus: RESPONSE_STATUS.LIFTED,
          endedAt: new Date(),
        },
      });

      const hasOtherActiveEvents = hazard.majorRiskEvents.length > 0;

      await tx.riskHazard.update({
        where: { id: event.hazardId },
        data: {
          status: HAZARD_STATUS.CONTROLLED,
          riskLevel: targetLevel,
          isKeyControl: hasOtherActiveEvents ? true : isKeyControl,
          isMajorRiskEvent: hasOtherActiveEvents,
        },
      });

      return updatedEvent;
    });

    await updateHighRiskAreas();

    res.json({
      success: true,
      data: formatMajorRiskEvent(result),
      message: "响应已解除，恢复常态跟踪",
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/can-lift", async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await canLiftResponse(parseInt(id));

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    const event = await prisma.majorRiskEvent.findUnique({
      where: { id: parseInt(id) },
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "重大风险事件不存在",
      });
    }

    await prisma.$transaction(async (tx) => {
      const groups = await tx.stabilityControlGroup.findMany({
        where: { eventId: parseInt(id) },
        select: { id: true },
      });
      const groupIds = groups.map((g) => g.id);

      await tx.packageResponsibility.deleteMany({
        where: { groupId: { in: groupIds } },
      });

      await tx.stabilityControlGroup.deleteMany({
        where: { eventId: parseInt(id) },
      });

      await tx.riskSituationAssessment.deleteMany({
        where: { eventId: parseInt(id) },
      });

      await tx.responseAdjustment.deleteMany({
        where: { eventId: parseInt(id) },
      });

      await tx.majorRiskEvent.delete({
        where: { id: parseInt(id) },
      });

      const remainingActiveEvents = await tx.majorRiskEvent.count({
        where: {
          hazardId: event.hazardId,
          responseStatus: {
            not: RESPONSE_STATUS.LIFTED,
          },
        },
      });

      if (remainingActiveEvents === 0) {
        await tx.riskHazard.update({
          where: { id: event.hazardId },
          data: { isMajorRiskEvent: false },
        });
      }
    });

    res.json({
      success: true,
      message: "重大风险事件已删除",
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
