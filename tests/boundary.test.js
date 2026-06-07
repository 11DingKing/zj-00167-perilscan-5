const path = require("path");
const TEST_DB_PATH = path.join(__dirname, "..", "prisma", "test-boundary.db");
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

const { HIGH_RISK_THRESHOLD } = require("../src/utils/helpers");

const prisma = getTestPrisma();
const app = createTestApp(prisma);

describe("边界条件测试", () => {
  afterAll(async () => {
    await cleanupTestData(prisma);
    await prisma.$disconnect();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  describe("边界1：风险等级未降到可控（LOW/NORMAL）不许解除管控结案", () => {
    let highRiskHazardId;
    let mediumRiskHazardId;

    test("创建高风险隐患并完成处置流程（但风险等级仍为 HIGH）", async () => {
      const desc = generateTestDescription("边界1_高风险测试");
      const hazardData = {
        type: HAZARD_TYPE.PLACE_HAZARD,
        area: "北干街道",
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.HIGH,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      highRiskHazardId = response.body.data.id;
      expect(response.body.data.riskLevel).toBe(RISK_LEVEL.HIGH);
      expect(response.body.data.isKeyControl).toBe(true);

      const disposalData = {
        measures: "已采取临时管控措施，但隐患未完全消除",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "赵警官",
        description: "风险仍较高，需持续关注",
        isVerified: true,
      };

      const disposalResponse = await request(app)
        .post(`/api/hazards/${highRiskHazardId}/disposal`)
        .send(disposalData);

      expect(disposalResponse.status).toBe(200);

      const detailResponse = await request(app)
        .get(`/api/hazards/${highRiskHazardId}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });
    });

    test("验证：风险等级为 HIGH 时，调用结案接口应拒绝", async () => {
      const detailBefore = await request(app)
        .get(`/api/hazards/${highRiskHazardId}`);
      expect(detailBefore.body.data.riskLevel).toBe(RISK_LEVEL.HIGH);
      expect(detailBefore.body.data.disposalRecords[0].isVerified).toBe(true);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${highRiskHazardId}/resolve`)
        .send({ verifiedBy: "陈主任" });

      expect(resolveResponse.status).toBe(400);
      expect(resolveResponse.body.success).toBe(false);
      expect(resolveResponse.body.message).toBe("风险未降到可控级别，需继续处置");

      const detailAfter = await request(app)
        .get(`/api/hazards/${highRiskHazardId}`);
      expect(detailAfter.body.data.status).not.toBe(HAZARD_STATUS.CLOSED);
      expect(detailAfter.body.data.isResolved).toBe(false);
    });

    test("创建中风险隐患并完成处置流程（但风险等级仍为 MEDIUM）", async () => {
      const desc = generateTestDescription("边界1_中风险测试");
      const hazardData = {
        type: HAZARD_TYPE.PERSON_ANOMALY,
        area: "蜀山街道",
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.MEDIUM,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      mediumRiskHazardId = response.body.data.id;
      expect(response.body.data.riskLevel).toBe(RISK_LEVEL.MEDIUM);

      const disposalData = {
        measures: "已落实管控措施，人员情绪基本稳定",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "钱警官",
        description: "风险有所缓解，但仍需关注",
      };

      const disposalResponse = await request(app)
        .post(`/api/hazards/${mediumRiskHazardId}/disposal`)
        .send(disposalData);

      expect(disposalResponse.status).toBe(200);

      const detailResponse = await request(app)
        .get(`/api/hazards/${mediumRiskHazardId}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });
    });

    test("验证：风险等级为 MEDIUM 时，调用结案接口应拒绝", async () => {
      const detailBefore = await request(app)
        .get(`/api/hazards/${mediumRiskHazardId}`);
      expect(detailBefore.body.data.riskLevel).toBe(RISK_LEVEL.MEDIUM);
      expect(detailBefore.body.data.disposalRecords[0].isVerified).toBe(true);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${mediumRiskHazardId}/resolve`)
        .send({ verifiedBy: "陈主任" });

      expect(resolveResponse.status).toBe(400);
      expect(resolveResponse.body.success).toBe(false);
      expect(resolveResponse.body.message).toBe("风险未降到可控级别，需继续处置");

      const detailAfter = await request(app)
        .get(`/api/hazards/${mediumRiskHazardId}`);
      expect(detailAfter.body.data.status).not.toBe(HAZARD_STATUS.CLOSED);
      expect(detailAfter.body.data.isResolved).toBe(false);
    });

    test("验证：风险等级降到 LOW 后，可以正常结案", async () => {
      const disposalData = {
        measures: "已彻底消除隐患，相关人员已妥善安置",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "钱警官",
        description: "风险已完全可控",
      };

      const disposalResponse = await request(app)
        .post(`/api/hazards/${mediumRiskHazardId}/disposal`)
        .send(disposalData);

      expect(disposalResponse.status).toBe(200);

      const detailResponse = await request(app)
        .get(`/api/hazards/${mediumRiskHazardId}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });

      const detailBefore = await request(app)
        .get(`/api/hazards/${mediumRiskHazardId}`);
      expect(detailBefore.body.data.riskLevel).toBe(RISK_LEVEL.LOW);
      expect(detailBefore.body.data.disposalRecords[0].isVerified).toBe(true);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${mediumRiskHazardId}/resolve`)
        .send({ verifiedBy: "陈主任" });

      expect(resolveResponse.status).toBe(200);
      expect(resolveResponse.body.success).toBe(true);
      expect(resolveResponse.body.data.status).toBe(HAZARD_STATUS.CLOSED);
      expect(resolveResponse.body.data.isResolved).toBe(true);
    });
  });

  describe("边界2：结案前最后一次处置记录未核实通过不许结案", () => {
    let unverifiedHazardId;

    test("创建隐患并完成处置流程（但最后处置记录未核实）", async () => {
      const desc = generateTestDescription("边界2_未核实测试");
      const hazardData = {
        type: HAZARD_TYPE.OTHER,
        area: "新塘街道",
        description: desc,
        source: HAZARD_SOURCE.MASS_REPORT,
        riskLevel: RISK_LEVEL.LOW,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      unverifiedHazardId = response.body.data.id;

      const disposalData = {
        measures: "已完成处置，隐患已消除",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "孙警官",
        description: "现场核查完毕，隐患已清除",
        isVerified: false,
      };

      const disposalResponse = await request(app)
        .post(`/api/hazards/${unverifiedHazardId}/disposal`)
        .send(disposalData);

      expect(disposalResponse.status).toBe(200);

      const detailResponse = await request(app)
        .get(`/api/hazards/${unverifiedHazardId}`);
      expect(detailResponse.body.data.disposalRecords[0].isVerified).toBe(false);
    });

    test("验证：最后处置记录未核实时，调用结案接口应拒绝", async () => {
      const detailBefore = await request(app)
        .get(`/api/hazards/${unverifiedHazardId}`);
      expect(detailBefore.body.data.riskLevel).toBe(RISK_LEVEL.LOW);
      expect(detailBefore.body.data.disposalRecords[0].isVerified).toBe(false);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${unverifiedHazardId}/resolve`)
        .send({ verifiedBy: "周主任" });

      expect(resolveResponse.status).toBe(400);
      expect(resolveResponse.body.success).toBe(false);
      expect(resolveResponse.body.message).toBe("最后一次处置记录未核实，无法结案");

      const detailAfter = await request(app)
        .get(`/api/hazards/${unverifiedHazardId}`);
      expect(detailAfter.body.data.status).not.toBe(HAZARD_STATUS.CLOSED);
      expect(detailAfter.body.data.isResolved).toBe(false);
    });

    test("验证：核实最后处置记录后，可以正常结案", async () => {
      const detailResponse = await request(app)
        .get(`/api/hazards/${unverifiedHazardId}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });

      const detailBefore = await request(app)
        .get(`/api/hazards/${unverifiedHazardId}`);
      expect(detailBefore.body.data.disposalRecords[0].isVerified).toBe(true);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${unverifiedHazardId}/resolve`)
        .send({ verifiedBy: "周主任" });

      expect(resolveResponse.status).toBe(200);
      expect(resolveResponse.body.success).toBe(true);
      expect(resolveResponse.body.data.status).toBe(HAZARD_STATUS.CLOSED);
      expect(resolveResponse.body.data.isResolved).toBe(true);
    });
  });

  describe("边界3：同一区域同类隐患达到阈值自动标记为风险高发区", () => {
    const TEST_AREA = "新街街道";
    const TEST_TYPE = HAZARD_TYPE.CONFLICT;
    const createdHazardIds = [];

    test(`验证阈值：${HIGH_RISK_THRESHOLD} 条`, async () => {
      expect(HIGH_RISK_THRESHOLD).toBe(3);
    });

    test(`创建第 1 条同区域同类型隐患，未达到阈值，不应标记为高发区`, async () => {
      const desc = generateTestDescription("边界3_高发区测试1");
      const hazardData = {
        type: TEST_TYPE,
        area: TEST_AREA,
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.LOW,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      createdHazardIds.push(response.body.data.id);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      expect(highRiskAreasResponse.status).toBe(200);
      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );
      expect(match).toBeUndefined();
    });

    test(`创建第 2 条同区域同类型隐患，仍未达到阈值，不应标记为高发区`, async () => {
      const desc = generateTestDescription("边界3_高发区测试2");
      const hazardData = {
        type: TEST_TYPE,
        area: TEST_AREA,
        description: desc,
        source: HAZARD_SOURCE.MASS_REPORT,
        riskLevel: RISK_LEVEL.MEDIUM,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      createdHazardIds.push(response.body.data.id);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      expect(highRiskAreasResponse.status).toBe(200);
      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );
      expect(match).toBeUndefined();
    });

    test(`创建第 ${HIGH_RISK_THRESHOLD} 条同区域同类型隐患，达到阈值，应自动标记为高发区`, async () => {
      const desc = generateTestDescription("边界3_高发区测试3");
      const hazardData = {
        type: TEST_TYPE,
        area: TEST_AREA,
        description: desc,
        source: HAZARD_SOURCE.DEPT_TRANSFER,
        riskLevel: RISK_LEVEL.HIGH,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      createdHazardIds.push(response.body.data.id);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      expect(highRiskAreasResponse.status).toBe(200);
      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );

      expect(match).toBeDefined();
      expect(match.area).toBe(TEST_AREA);
      expect(match.hazardType).toBe(TEST_TYPE);
      expect(match.hazardTypeLabel).toBe("矛盾积案");
      expect(match.hazardCount).toBe(HIGH_RISK_THRESHOLD);
      expect(match.alertMessage).toContain(TEST_AREA);
      expect(match.alertMessage).toContain(String(HIGH_RISK_THRESHOLD));
      expect(match.alertMessage).toContain("风险高发区");
    });

    test(`创建第 4 条同区域同类型隐患，高发区计数应更新为 4`, async () => {
      const desc = generateTestDescription("边界3_高发区测试4");
      const hazardData = {
        type: TEST_TYPE,
        area: TEST_AREA,
        description: desc,
        source: HAZARD_SOURCE.OTHER,
        riskLevel: RISK_LEVEL.MEDIUM,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      createdHazardIds.push(response.body.data.id);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      expect(highRiskAreasResponse.status).toBe(200);
      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );

      expect(match).toBeDefined();
      expect(match.hazardCount).toBe(4);
      expect(match.alertMessage).toContain("4起");
    });

    test("验证：不同区域的同类隐患不影响", async () => {
      const desc = generateTestDescription("边界3_不同区域测试");
      const hazardData = {
        type: TEST_TYPE,
        area: "宁围街道",
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.LOW,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      const highRiskAreas = highRiskAreasResponse.body.data;
      const testAreaMatch = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );
      expect(testAreaMatch.hazardCount).toBe(4);

      const otherAreaMatch = highRiskAreas.find(
        (a) => a.area === "宁围街道" && a.hazardType === TEST_TYPE,
      );
      expect(otherAreaMatch).toBeUndefined();
    });

    test("验证：同区域不同类型隐患不影响", async () => {
      const desc = generateTestDescription("边界3_不同类型测试");
      const hazardData = {
        type: HAZARD_TYPE.PLACE_HAZARD,
        area: TEST_AREA,
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.LOW,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      const highRiskAreas = highRiskAreasResponse.body.data;
      const conflictMatch = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );
      expect(conflictMatch.hazardCount).toBe(4);

      const placeMatch = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === HAZARD_TYPE.PLACE_HAZARD,
      );
      expect(placeMatch).toBeUndefined();
    });

    test("验证：隐患结案后，从待处置队列移除，高发区计数应减少", async () => {
      const hazardToResolve = createdHazardIds[0];

      const disposalData = {
        measures: "已完成处置，隐患已消除",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "李警官",
        description: "纠纷已调解完毕",
      };

      await request(app)
        .post(`/api/hazards/${hazardToResolve}/disposal`)
        .send(disposalData);

      const detailResponse = await request(app)
        .get(`/api/hazards/${hazardToResolve}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });

      const resolveResponse = await request(app)
        .post(`/api/hazards/${hazardToResolve}/resolve`)
        .send({ verifiedBy: "王主任" });

      expect(resolveResponse.status).toBe(200);
      expect(resolveResponse.body.data.status).toBe(HAZARD_STATUS.CLOSED);

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );

      expect(match).toBeDefined();
      expect(match.hazardCount).toBe(3);
    });

    test("验证：全部隐患结案后，风险高发区标记应自动解除", async () => {
      for (let i = 1; i < createdHazardIds.length; i++) {
        const hazardId = createdHazardIds[i];

        const hazard = await prisma.riskHazard.findUnique({
          where: { id: hazardId },
        });

        if (hazard.status === HAZARD_STATUS.CLOSED) continue;

        const disposalData = {
          measures: "已完成处置，隐患已消除",
          riskTrend: RISK_TREND.DOWN,
          currentLevel: RISK_LEVEL.LOW,
          operator: "李警官",
          description: "隐患已妥善处理",
        };

        await request(app)
          .post(`/api/hazards/${hazardId}/disposal`)
          .send(disposalData);

        const detailResponse = await request(app)
          .get(`/api/hazards/${hazardId}`);
        const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

        await prisma.disposalRecord.update({
          where: { id: lastDisposalId },
          data: { isVerified: true },
        });

        await request(app)
          .post(`/api/hazards/${hazardId}/resolve`)
          .send({ verifiedBy: "王主任" });
      }

      const highRiskAreasResponse = await request(app)
        .get("/api/statistics/high-risk-areas");

      const highRiskAreas = highRiskAreasResponse.body.data;
      const match = highRiskAreas.find(
        (a) => a.area === TEST_AREA && a.hazardType === TEST_TYPE,
      );

      expect(match).toBeUndefined();
    });
  });

  describe("边界4：综合验证 - 风险高且未核实双重检查", () => {
    let doubleCheckHazardId;

    test("创建高风险隐患，未核实处置记录，结案应被拒绝（高风险）", async () => {
      const desc = generateTestDescription("边界4_双重检查测试");
      const hazardData = {
        type: HAZARD_TYPE.CONFLICT,
        area: "闻堰街道",
        description: desc,
        source: HAZARD_SOURCE.GRID_INSPECTION,
        riskLevel: RISK_LEVEL.HIGH,
      };

      const response = await request(app)
        .post("/api/hazards")
        .send(hazardData);

      expect(response.status).toBe(201);
      doubleCheckHazardId = response.body.data.id;

      const disposalData = {
        measures: "初步处置",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "郑警官",
        isVerified: false,
      };

      await request(app)
        .post(`/api/hazards/${doubleCheckHazardId}/disposal`)
        .send(disposalData);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${doubleCheckHazardId}/resolve`)
        .send({ verifiedBy: "吴主任" });

      expect(resolveResponse.status).toBe(400);
      expect(resolveResponse.body.success).toBe(false);
      expect(resolveResponse.body.message).toBe("风险未降到可控级别，需继续处置");
    });

    test("风险降到低，但仍未核实，结案应被拒绝（未核实）", async () => {
      const disposalData = {
        measures: "进一步处置，风险下降",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "郑警官",
        isVerified: false,
      };

      await request(app)
        .post(`/api/hazards/${doubleCheckHazardId}/disposal`)
        .send(disposalData);

      const resolveResponse = await request(app)
        .post(`/api/hazards/${doubleCheckHazardId}/resolve`)
        .send({ verifiedBy: "吴主任" });

      expect(resolveResponse.status).toBe(400);
      expect(resolveResponse.body.success).toBe(false);
      expect(resolveResponse.body.message).toBe("最后一次处置记录未核实，无法结案");
    });

    test("风险降到低且已核实，可以正常结案", async () => {
      const detailResponse = await request(app)
        .get(`/api/hazards/${doubleCheckHazardId}`);
      const lastDisposalId = detailResponse.body.data.disposalRecords[0].id;

      await prisma.disposalRecord.update({
        where: { id: lastDisposalId },
        data: { isVerified: true },
      });

      const resolveResponse = await request(app)
        .post(`/api/hazards/${doubleCheckHazardId}/resolve`)
        .send({ verifiedBy: "吴主任" });

      expect(resolveResponse.status).toBe(200);
      expect(resolveResponse.body.success).toBe(true);
      expect(resolveResponse.body.data.status).toBe(HAZARD_STATUS.CLOSED);
      expect(resolveResponse.body.data.isResolved).toBe(true);
    });
  });
});
