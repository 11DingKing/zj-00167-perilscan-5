const express = require("express");
const { PrismaClient } = require("@prisma/client");
const path = require("path");
const cors = require("cors");

const hazardRoutes = require("../src/routes/hazards");
const statisticsRoutes = require("../src/routes/statistics");
const responsePlanRoutes = require("../src/routes/responsePlans");

const TEST_PREFIX = "TEST_AUTO_";

function getTestPrisma() {
  return new PrismaClient({
    datasources: {
      db: {
        url: process.env.DATABASE_URL,
      },
    },
  });
}

function createTestApp(prisma) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      message: "社会治安风险隐患管理系统运行正常",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/hazards", hazardRoutes);
  app.use("/api/statistics", statisticsRoutes);
  app.use("/api/response-plans", responsePlanRoutes);

  app.use((err, req, res, next) => {
    console.error("Test Error:", err);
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
    res.status(500).json({
      success: false,
      message: "服务器内部错误",
      error: err.message,
    });
  });

  return app;
}

function generateTestDescription(base) {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `${TEST_PREFIX}${base}_${timestamp}_${random}`;
}

async function cleanupTestData(prisma) {
  const testRecords = await prisma.riskHazard.findMany({
    where: {
      description: {
        startsWith: TEST_PREFIX,
      },
    },
    select: { id: true },
  });

  const testIds = testRecords.map((r) => r.id);

  if (testIds.length > 0) {
    await prisma.$transaction(async (tx) => {
      const events = await tx.majorRiskEvent.findMany({
        where: { hazardId: { in: testIds } },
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
        where: { hazardId: { in: testIds } },
      });
      await tx.disposalRecord.deleteMany({ where: { hazardId: { in: testIds } } });
      await tx.riskLevelChange.deleteMany({
        where: { hazardId: { in: testIds } },
      });
      await tx.riskHazard.deleteMany({ where: { id: { in: testIds } } });
    });
  }

  const highRiskAreasToDelete = await prisma.highRiskArea.findMany({
    where: {
      alertMessage: {
        contains: TEST_PREFIX,
      },
    },
    select: { area: true, hazardType: true },
  });

  for (const area of highRiskAreasToDelete) {
    await prisma.highRiskArea.delete({
      where: {
        area_hazardType: {
          area: area.area,
          hazardType: area.hazardType,
        },
      },
    });
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  getTestPrisma,
  createTestApp,
  generateTestDescription,
  cleanupTestData,
  delay,
  TEST_PREFIX,
};
