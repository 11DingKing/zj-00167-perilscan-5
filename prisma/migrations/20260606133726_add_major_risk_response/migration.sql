-- CreateTable
CREATE TABLE "MajorRiskEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventNo" TEXT NOT NULL,
    "hazardId" INTEGER NOT NULL,
    "responseLevel" TEXT NOT NULL,
    "responseStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "escalationReason" TEXT NOT NULL,
    "riskSituation" TEXT NOT NULL,
    "startedAt" DATETIME,
    "endedAt" DATETIME,
    "operator" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MajorRiskEvent_hazardId_fkey" FOREIGN KEY ("hazardId") REFERENCES "RiskHazard" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StabilityControlGroup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventId" INTEGER NOT NULL,
    "groupName" TEXT NOT NULL,
    "leadUnit" TEXT NOT NULL,
    "memberUnits" TEXT NOT NULL,
    "groupLeader" TEXT NOT NULL,
    "deputyLeaders" TEXT,
    "establishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StabilityControlGroup_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MajorRiskEvent" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PackageResponsibility" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "groupId" INTEGER NOT NULL,
    "responsibleUnit" TEXT NOT NULL,
    "responsiblePerson" TEXT NOT NULL,
    "packagePhase" TEXT NOT NULL,
    "packageMeasures" TEXT NOT NULL,
    "arrivalDeadline" DATETIME NOT NULL,
    "arrivalStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "arrivedAt" DATETIME,
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PackageResponsibility_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "StabilityControlGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RiskSituationAssessment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventId" INTEGER NOT NULL,
    "assessmentTime" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentLevel" TEXT NOT NULL,
    "riskTrend" TEXT NOT NULL,
    "assessment" TEXT NOT NULL,
    "suggestions" TEXT NOT NULL,
    "assessedBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiskSituationAssessment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MajorRiskEvent" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ResponseAdjustment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventId" INTEGER NOT NULL,
    "oldLevel" TEXT NOT NULL,
    "newLevel" TEXT NOT NULL,
    "adjustmentReason" TEXT NOT NULL,
    "adjustedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operator" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResponseAdjustment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MajorRiskEvent" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RiskHazard" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hazardNo" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "isKeyControl" BOOLEAN NOT NULL DEFAULT false,
    "isMajorRiskEvent" BOOLEAN NOT NULL DEFAULT false,
    "responsibleUnit" TEXT,
    "controlMeasures" TEXT,
    "deadline" DATETIME,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "verifiedBy" TEXT,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_RiskHazard" ("area", "controlMeasures", "createdAt", "deadline", "description", "hazardNo", "id", "isKeyControl", "isResolved", "responsibleUnit", "riskLevel", "source", "status", "type", "updatedAt", "verifiedAt", "verifiedBy") SELECT "area", "controlMeasures", "createdAt", "deadline", "description", "hazardNo", "id", "isKeyControl", "isResolved", "responsibleUnit", "riskLevel", "source", "status", "type", "updatedAt", "verifiedAt", "verifiedBy" FROM "RiskHazard";
DROP TABLE "RiskHazard";
ALTER TABLE "new_RiskHazard" RENAME TO "RiskHazard";
CREATE UNIQUE INDEX "RiskHazard_hazardNo_key" ON "RiskHazard"("hazardNo");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "MajorRiskEvent_eventNo_key" ON "MajorRiskEvent"("eventNo");
