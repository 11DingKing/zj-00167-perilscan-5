const path = require("path");
const TEST_DB_PATH = path.join(__dirname, "..", "prisma", "test-fullflow.db");
process.env.DATABASE_URL = `file:${TEST_DB_PATH}`;

const fs = require("fs");
const { execSync } = require("child_process");

function initTestDatabase() {
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }

  execSync(
    `DATABASE_URL="file:${TEST_DB_PATH}" npx prisma migrate deploy --schema=./prisma/schema.prisma`,
    {
      stdio: "inherit",
      cwd: path.join(__dirname, ".."),
    },
  );
}

initTestDatabase();

const request = require("supertest");
const { PrismaClient } = require("@prisma/client");

const {
  getTestPrisma,
  createTestApp,
  generateTestDescription,
  cleanupTestData,
} = require("./testHelper");

const {
  RISK_LEVEL,
  HAZARD_STATUS,
  HAZARD_SOURCE,
  HAZARD_TYPE,
  RISK_TREND,
} = require("../src/validations");

const prisma = getTestPrisma();
const app = createTestApp(prisma);

describe("隐患全流程闭环测试：从冒头到清除", () => {
  let hazardId;
  let testDescription;

  beforeAll(async () => {
    testDescription = generateTestDescription("全流程测试隐患");
  });

  afterAll(async () => {
    await cleanupTestData(prisma);
    await prisma.$disconnect();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  test("步骤1：网格排查登记一条隐患", async () => {
    const hazardData = {
      type: HAZARD_TYPE.CONFLICT,
      area: "城厢街道",
      description: testDescription,
      source: HAZARD_SOURCE.GRID_INSPECTION,
      riskLevel: RISK_LEVEL.LOW,
    };

    const response = await request(app)
      .post("/api/hazards")
      .send(hazardData);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("隐患登记成功");

    const hazard = response.body.data;
    hazardId = hazard.id;

    expect(hazard.type).toBe(HAZARD_TYPE.CONFLICT);
    expect(hazard.typeLabel).toBe("矛盾积案");
    expect(hazard.area).toBe("城厢街道");
    expect(hazard.description).toBe(testDescription);
    expect(hazard.source).toBe(HAZARD_SOURCE.GRID_INSPECTION);
    expect(hazard.sourceLabel).toBe("网格排查");
    expect(hazard.riskLevel).toBe(RISK_LEVEL.LOW);
    expect(hazard.riskLevelLabel).toBe("低风险");
    expect(hazard.status).toBe(HAZARD_STATUS.PENDING);
    expect(hazard.statusLabel).toBe("待处置");
    expect(hazard.isKeyControl).toBe(false);
    expect(hazard.hazardNo).toBeDefined();
    expect(hazard.allSources).toContain(HAZARD_SOURCE.GRID_INSPECTION);
  });

  test("步骤2：按危害程度定级纳入重点管控，指定责任单位和处置时限", async () => {
    const deadline = new Date();
    deadline.setDate(deadline.getDate() + 7);

    const updateData = {
      riskLevel: RISK_LEVEL.MEDIUM,
      responsibleUnit: "城厢街道办事处",
      controlMeasures: "安排专人24小时盯防，每日上报处置进度",
      deadline: deadline.toISOString(),
    };

    const response = await request(app)
      .put(`/api/hazards/${hazardId}`)
      .send(updateData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("隐患更新成功");

    const hazard = response.body.data;
    expect(hazard.riskLevel).toBe(RISK_LEVEL.MEDIUM);
    expect(hazard.riskLevelLabel).toBe("中风险");
    expect(hazard.isKeyControl).toBe(true);
    expect(hazard.responsibleUnit).toBe("城厢街道办事处");
    expect(hazard.controlMeasures).toBe("安排专人24小时盯防，每日上报处置进度");
    expect(hazard.deadline).toBeDefined();

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.isKeyControl).toBe(true);
    expect(detail.status).toBe(HAZARD_STATUS.PENDING);
  });

  test("步骤3：处置中风险等级先升后降留下痕迹 - 首次处置风险上升", async () => {
    const disposalData = {
      measures: "现场处置中，发现涉及人员情绪激动，有扩大事态风险",
      riskTrend: RISK_TREND.UP,
      currentLevel: RISK_LEVEL.HIGH,
      operator: "张警官",
      description: "调解过程中双方发生口角，局势升级",
    };

    const response = await request(app)
      .post(`/api/hazards/${hazardId}/disposal`)
      .send(disposalData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const disposalRecord = response.body.data;
    expect(disposalRecord.measures).toBe(disposalData.measures);
    expect(disposalRecord.riskTrend).toBe(RISK_TREND.UP);
    expect(disposalRecord.riskTrendLabel).toBe("上升");
    expect(disposalRecord.currentLevel).toBe(RISK_LEVEL.HIGH);
    expect(disposalRecord.currentLevelLabel).toBe("高风险");
    expect(disposalRecord.operator).toBe("张警官");

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.riskLevel).toBe(RISK_LEVEL.HIGH);
    expect(detail.riskLevelLabel).toBe("高风险");
    expect(detail.status).toBe(HAZARD_STATUS.PROCESSING);
    expect(detail.statusLabel).toBe("处置中");
    expect(detail.isKeyControl).toBe(true);
    expect(detail.disposalRecords.length).toBe(1);
    expect(detail.disposalRecords[0].riskTrend).toBe(RISK_TREND.UP);
  });

  test("步骤4：处置中风险等级先升后降留下痕迹 - 第二次处置风险仍高", async () => {
    const disposalData = {
      measures: "增派警力，协调多方力量进行联合处置",
      riskTrend: RISK_TREND.STABLE,
      currentLevel: RISK_LEVEL.HIGH,
      operator: "李队长",
      description: "协调综治、司法、社区等多部门联合介入",
    };

    const response = await request(app)
      .post(`/api/hazards/${hazardId}/disposal`)
      .send(disposalData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.riskLevel).toBe(RISK_LEVEL.HIGH);
    expect(detail.status).toBe(HAZARD_STATUS.PROCESSING);
    expect(detail.disposalRecords.length).toBe(2);
    expect(detail.disposalRecords[0].riskTrend).toBe(RISK_TREND.STABLE);
  });

  test("步骤5：处置中风险等级先升后降留下痕迹 - 第三次处置风险开始下降", async () => {
    const disposalData = {
      measures: "双方情绪稳定，达成初步和解意向",
      riskTrend: RISK_TREND.DOWN,
      currentLevel: RISK_LEVEL.MEDIUM,
      operator: "张警官",
      description: "经过多轮调解，双方态度有所缓和",
    };

    const response = await request(app)
      .post(`/api/hazards/${hazardId}/disposal`)
      .send(disposalData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.riskLevel).toBe(RISK_LEVEL.MEDIUM);
    expect(detail.riskLevelLabel).toBe("中风险");
    expect(detail.status).toBe(HAZARD_STATUS.PROCESSING);
    expect(detail.disposalRecords.length).toBe(3);
    expect(detail.disposalRecords[0].riskTrend).toBe(RISK_TREND.DOWN);
    expect(detail.isKeyControl).toBe(true);
  });

  test("步骤6：处置中风险等级先升后降留下痕迹 - 风险继续下降", async () => {
    const disposalData = {
      measures: "签署和解协议，落实后续跟踪措施",
      riskTrend: RISK_TREND.DOWN,
      currentLevel: RISK_LEVEL.LOW,
      operator: "李队长",
      description: "双方已签署书面和解协议，约定后续跟进",
    };

    const response = await request(app)
      .post(`/api/hazards/${hazardId}/disposal`)
      .send(disposalData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.riskLevel).toBe(RISK_LEVEL.LOW);
    expect(detail.riskLevelLabel).toBe("低风险");
    expect(detail.status).toBe(HAZARD_STATUS.PROCESSING);
    expect(detail.disposalRecords.length).toBe(4);
  });

  test("步骤7：验证风险等级变更痕迹完整", async () => {
    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;

    expect(detail.disposalRecords.length).toBe(4);

    const levels = detail.disposalRecords.map(r => r.currentLevel).reverse();
    const trends = detail.disposalRecords.map(r => r.riskTrend).reverse();

    expect(levels).toEqual([
      RISK_LEVEL.HIGH,
      RISK_LEVEL.HIGH,
      RISK_LEVEL.MEDIUM,
      RISK_LEVEL.LOW,
    ]);

    expect(trends).toEqual([
      RISK_TREND.UP,
      RISK_TREND.STABLE,
      RISK_TREND.DOWN,
      RISK_TREND.DOWN,
    ]);

    const operators = detail.disposalRecords.map(r => r.operator).reverse();
    expect(operators).toContain("张警官");
    expect(operators).toContain("李队长");
  });

  test("步骤8：风险降到可控后，最后一次处置记录核实通过", async () => {
    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    const lastDisposalId = detail.disposalRecords[0].id;

    await prisma.disposalRecord.update({
      where: { id: lastDisposalId },
      data: { isVerified: true },
    });

    const verifyResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const verifiedDetail = verifyResponse.body.data;
    expect(verifiedDetail.disposalRecords[0].isVerified).toBe(true);
    expect(verifiedDetail.riskLevel).toBe(RISK_LEVEL.LOW);
  });

  test("步骤9：核实通过解除管控结案", async () => {
    const resolveData = {
      verifiedBy: "王主任",
    };

    const response = await request(app)
      .post(`/api/hazards/${hazardId}/resolve`)
      .send(resolveData);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("隐患已核实消除，结案成功");

    const hazard = response.body.data;
    expect(hazard.status).toBe(HAZARD_STATUS.CLOSED);
    expect(hazard.statusLabel).toBe("已结案");
    expect(hazard.isResolved).toBe(true);
    expect(hazard.verifiedBy).toBe("王主任");
    expect(hazard.verifiedAt).toBeDefined();

    const detailResponse = await request(app)
      .get(`/api/hazards/${hazardId}`);

    const detail = detailResponse.body.data;
    expect(detail.status).toBe(HAZARD_STATUS.CLOSED);
    expect(detail.isResolved).toBe(true);
    expect(detail.disposalRecords.length).toBe(4);
    expect(detail.disposalRecords[0].isVerified).toBe(true);
  });

  test("步骤10：最终状态验证 - 隐患状态、管控级别、处置记录完整", async () => {
    const response = await request(app)
      .get(`/api/hazards/${hazardId}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const hazard = response.body.data;

    expect(hazard.status).toBe(HAZARD_STATUS.CLOSED);
    expect(hazard.statusLabel).toBe("已结案");
    expect(hazard.isResolved).toBe(true);
    expect(hazard.riskLevel).toBe(RISK_LEVEL.LOW);
    expect(hazard.riskLevelLabel).toBe("低风险");
    expect(hazard.isKeyControl).toBe(true);
    expect(hazard.verifiedBy).toBe("王主任");
    expect(hazard.verifiedAt).toBeDefined();

    expect(hazard.disposalRecords.length).toBe(4);

    const firstDisposal = hazard.disposalRecords[hazard.disposalRecords.length - 1];
    expect(firstDisposal.riskTrend).toBe(RISK_TREND.UP);
    expect(firstDisposal.currentLevel).toBe(RISK_LEVEL.HIGH);

    const lastDisposal = hazard.disposalRecords[0];
    expect(lastDisposal.riskTrend).toBe(RISK_TREND.DOWN);
    expect(lastDisposal.currentLevel).toBe(RISK_LEVEL.LOW);
    expect(lastDisposal.isVerified).toBe(true);

    const levelSequence = hazard.disposalRecords
      .slice()
      .reverse()
      .map(r => r.currentLevel);
    expect(levelSequence).toEqual([
      RISK_LEVEL.HIGH,
      RISK_LEVEL.HIGH,
      RISK_LEVEL.MEDIUM,
      RISK_LEVEL.LOW,
    ]);

    const trendSequence = hazard.disposalRecords
      .slice()
      .reverse()
      .map(r => r.riskTrend);
    expect(trendSequence).toEqual([
      RISK_TREND.UP,
      RISK_TREND.STABLE,
      RISK_TREND.DOWN,
      RISK_TREND.DOWN,
    ]);
  });
});
