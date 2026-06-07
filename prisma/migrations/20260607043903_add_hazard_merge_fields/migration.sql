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
    "allSources" TEXT NOT NULL DEFAULT '[]',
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
    "similarityHash" TEXT,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "masterHazardId" INTEGER,
    "mergedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RiskHazard_masterHazardId_fkey" FOREIGN KEY ("masterHazardId") REFERENCES "RiskHazard" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RiskHazard" ("area", "controlMeasures", "createdAt", "deadline", "description", "hazardNo", "id", "isKeyControl", "isMajorRiskEvent", "isResolved", "responsibleUnit", "riskLevel", "source", "status", "type", "updatedAt", "verifiedAt", "verifiedBy") SELECT "area", "controlMeasures", "createdAt", "deadline", "description", "hazardNo", "id", "isKeyControl", "isMajorRiskEvent", "isResolved", "responsibleUnit", "riskLevel", "source", "status", "type", "updatedAt", "verifiedAt", "verifiedBy" FROM "RiskHazard";
DROP TABLE "RiskHazard";
ALTER TABLE "new_RiskHazard" RENAME TO "RiskHazard";
CREATE UNIQUE INDEX "RiskHazard_hazardNo_key" ON "RiskHazard"("hazardNo");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
