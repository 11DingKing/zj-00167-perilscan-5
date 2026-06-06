-- CreateTable
CREATE TABLE "RiskHazard" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hazardNo" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "isKeyControl" BOOLEAN NOT NULL DEFAULT false,
    "responsibleUnit" TEXT,
    "controlMeasures" TEXT,
    "deadline" DATETIME,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "verifiedBy" TEXT,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DisposalRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hazardId" INTEGER NOT NULL,
    "measures" TEXT NOT NULL,
    "riskTrend" TEXT NOT NULL,
    "currentLevel" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "description" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DisposalRecord_hazardId_fkey" FOREIGN KEY ("hazardId") REFERENCES "RiskHazard" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RiskLevelChange" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hazardId" INTEGER NOT NULL,
    "oldLevel" TEXT NOT NULL,
    "newLevel" TEXT NOT NULL,
    "changeReason" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiskLevelChange_hazardId_fkey" FOREIGN KEY ("hazardId") REFERENCES "RiskHazard" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HighRiskArea" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "area" TEXT NOT NULL,
    "hazardType" TEXT NOT NULL,
    "hazardCount" INTEGER NOT NULL,
    "alertMessage" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "RiskHazard_hazardNo_key" ON "RiskHazard"("hazardNo");

-- CreateIndex
CREATE UNIQUE INDEX "HighRiskArea_area_hazardType_key" ON "HighRiskArea"("area", "hazardType");
