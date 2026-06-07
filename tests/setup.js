const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const TEST_DB_PATH = path.join(__dirname, "..", "prisma", "test.db");

function setTestDatabaseEnv() {
  process.env.DATABASE_URL = `file:${TEST_DB_PATH}`;
}

async function setupTestDatabase() {
  setTestDatabaseEnv();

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

  const testPrisma = new PrismaClient({
    datasources: {
      db: {
        url: `file:${TEST_DB_PATH}`,
      },
    },
  });

  await testPrisma.$connect();
  return testPrisma;
}

async function cleanupTestDatabase(prisma) {
  if (prisma) {
    await prisma.$disconnect();
  }
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }
}

module.exports = {
  setTestDatabaseEnv,
  setupTestDatabase,
  cleanupTestDatabase,
  TEST_DB_PATH,
};
