const path = require("path");
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, "dev.db")}`;
}

const { PrismaClient } = require("@prisma/client");

const HAZARD_TYPE = {
  CONFLICT: "CONFLICT",
  PLACE_HAZARD: "PLACE_HAZARD",
  PERSON_ANOMALY: "PERSON_ANOMALY",
  OTHER: "OTHER",
};

const RISK_LEVEL = {
  HIGH: "HIGH",
  MEDIUM: "MEDIUM",
  LOW: "LOW",
  NORMAL: "NORMAL",
};

const HAZARD_SOURCE = {
  GRID_INSPECTION: "GRID_INSPECTION",
  MASS_REPORT: "MASS_REPORT",
  DEPT_TRANSFER: "DEPT_TRANSFER",
  OTHER: "OTHER",
};

const HAZARD_STATUS = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  CONTROLLED: "CONTROLLED",
  RESOLVED: "RESOLVED",
  REBOUND: "REBOUND",
  CLOSED: "CLOSED",
};

const RISK_TREND = {
  UP: "UP",
  DOWN: "DOWN",
  STABLE: "STABLE",
};

const AREAS = [
  "城厢街道",
  "北干街道",
  "蜀山街道",
  "新塘街道",
  "新街街道",
  "宁围街道",
  "闻堰街道",
  "义桥镇",
  "所前镇",
  "衙前镇",
  "瓜沥镇",
  "靖江街道",
];

const prisma = new PrismaClient();

const seedData = [
  {
    hazardNo: "YH202606001",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[0],
    description:
      "城厢街道某小区业主与物业公司因物业费涨价产生激烈矛盾，多次发生围堵物业办公室事件",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: true,
    responsibleUnit: "城厢街道综治办",
    controlMeasures:
      "1. 安排专人24小时稳控；2. 协调住建局、物价局介入调查；3. 组织业主代表与物业公司协商",
    deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "现场走访了解情况，安抚业主情绪",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "张三",
        description:
          "已与5名业主代表谈话，了解诉求主要是物业费涨幅过大且未公示",
      },
      {
        measures: "协调住建局物业科调取收费备案文件",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "李四",
        description: "发现物业公司涨价确实未按规定履行听证程序，已责令暂停涨价",
      },
    ],
  },
  {
    hazardNo: "YH202606002",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[5],
    description:
      "宁围街道某大型超市消防通道被货物堵塞，应急照明设备损坏，存在重大火灾隐患",
    source: HAZARD_SOURCE.MASS_REPORT,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.CONTROLLED,
    isKeyControl: true,
    responsibleUnit: "宁围街道安监站、消防大队",
    controlMeasures:
      "1. 责令立即停业整改；2. 派驻消防员现场盯守；3. 限期3日内完成整改",
    deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "消防大队现场检查，下达整改通知书",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "王五",
        description: "确认3处消防通道堵塞，12个应急灯损坏，已查封部分区域",
      },
      {
        measures: "约谈超市负责人，要求停业整改",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "赵六",
        description: "超市已同意停业，正在组织人员清理通道、更换设备",
      },
      {
        measures: "复查整改进度",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "王五",
        description: "消防通道已疏通，应急照明设备正在更换中，预计明日可完成",
      },
    ],
  },
  {
    hazardNo: "YH202606003",
    type: HAZARD_TYPE.PERSON_ANOMALY,
    area: AREAS[10],
    description: "瓜沥镇某居民有精神病史，近期病情不稳定，多次扬言要报复邻居",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: true,
    responsibleUnit: "瓜沥镇派出所、卫生院",
    controlMeasures:
      "1. 派出所每日巡查；2. 卫生院评估病情；3. 联系家属做好监护；4. 必要时强制送医",
    deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "上门走访，核实情况",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "孙七",
        description:
          "当事人近期确实情绪不稳定，家属称已停药一周，已督促家属尽快送医",
      },
    ],
  },
  {
    hazardNo: "YH202606004",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[2],
    description: "蜀山街道某工地农民工集体讨薪，涉及金额约200万元，人数约50人",
    source: HAZARD_SOURCE.DEPT_TRANSFER,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.RESOLVED,
    isKeyControl: true,
    responsibleUnit: "蜀山街道劳保所、住建局",
    controlMeasures:
      "1. 协调开发商垫付工资；2. 法律援助中心介入；3. 防止群体性事件",
    deadline: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    isResolved: true,
    verifiedBy: "周八",
    verifiedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
    disposalRecords: [
      {
        measures: "现场接访，稳定民工情绪",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "周八",
        description: "民工情绪激动，已承诺3日内解决问题",
      },
      {
        measures: "约谈开发商和包工头",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "吴九",
        description: "开发商同意先行垫付150万元，剩余50万元10日内付清",
      },
      {
        measures: "工资发放现场监督",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "周八",
        description: "150万元工资已发放到52名民工手中，民工情绪稳定",
      },
      {
        measures: "核实结案",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.NORMAL,
        operator: "周八",
        description: "经回访，民工对处理结果满意，剩余工资已按时发放，风险消除",
      },
    ],
  },
  {
    hazardNo: "YH202606005",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[0],
    description: "城厢街道某网吧存在未成年人上网、消防设施缺失问题",
    source: HAZARD_SOURCE.MASS_REPORT,
    riskLevel: RISK_LEVEL.MEDIUM,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: false,
    responsibleUnit: "城厢街道文化站、派出所",
    controlMeasures: "1. 文化部门检查；2. 限期整改；3. 复查验收",
    deadline: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "联合检查",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "郑十",
        description: "发现2名未成年人上网，灭火器过期，已下达整改通知书",
      },
    ],
  },
  {
    hazardNo: "YH202606006",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[0],
    description: "城厢街道某小区邻里之间因噪音问题长期不和，近期发生口角冲突",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.LOW,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: false,
    responsibleUnit: "城厢街道社区居委会",
    controlMeasures: "社区调解",
    deadline: null,
    isResolved: false,
    disposalRecords: [
      {
        measures: "上门调解",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.LOW,
        operator: "钱十一",
        description: "双方已同意协商解决，约定每晚10点后降低噪音",
      },
    ],
  },
  {
    hazardNo: "YH202606007",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[0],
    description: "城厢街道某餐饮店燃气管道老化，存在泄漏风险",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.MEDIUM,
    status: HAZARD_STATUS.PENDING,
    isKeyControl: false,
    responsibleUnit: null,
    controlMeasures: null,
    deadline: null,
    isResolved: false,
    disposalRecords: [],
  },
  {
    hazardNo: "YH202606008",
    type: HAZARD_TYPE.PERSON_ANOMALY,
    area: AREAS[1],
    description: "北干街道某社区矫正人员近期频繁与社会闲散人员接触，定位异常",
    source: HAZARD_SOURCE.DEPT_TRANSFER,
    riskLevel: RISK_LEVEL.MEDIUM,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: false,
    responsibleUnit: "北干街道司法所",
    controlMeasures: "1. 增加见面谈话频次；2. 核实活动轨迹；3. 心理疏导",
    deadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "约谈社区矫正人员",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "冯十二",
        description: "当事人称是与以前的朋友偶然相遇，承诺以后减少接触",
      },
    ],
  },
  {
    hazardNo: "YH202606009",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[10],
    description: "瓜沥镇某村村民因土地征用补偿分配问题产生分歧，准备集体上访",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.REBOUND,
    isKeyControl: true,
    responsibleUnit: "瓜沥镇信访办、司法所",
    controlMeasures: "1. 派人劝阻上访；2. 重新核算补偿分配方案；3. 公示透明",
    deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "第一次调解，达成初步协议",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "陈十三",
        description: "第一次调解后村民表示接受分配方案",
      },
      {
        measures: "风险反弹，部分村民不满",
        riskTrend: RISK_TREND.UP,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "陈十三",
        description: "部分村民认为分配不公，准备组织20人赴区政府上访",
      },
    ],
  },
  {
    hazardNo: "YH202606010",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[3],
    description: "新塘街道某小学周边交通混乱，上下学时段拥堵严重，存在安全隐患",
    source: HAZARD_SOURCE.MASS_REPORT,
    riskLevel: RISK_LEVEL.LOW,
    status: HAZARD_STATUS.CLOSED,
    isKeyControl: false,
    responsibleUnit: "新塘街道交警中队",
    controlMeasures: "1. 设置护学岗；2. 规划临时停车位；3. 错峰放学",
    deadline: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    isResolved: true,
    verifiedBy: "褚十四",
    verifiedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    disposalRecords: [
      {
        measures: "现场调研，制定方案",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.LOW,
        operator: "褚十四",
        description: "已制定交通疏导方案，协调学校实行错峰放学",
      },
      {
        measures: "方案实施，效果良好",
        riskTrend: RISK_TREND.DOWN,
        currentLevel: RISK_LEVEL.NORMAL,
        operator: "褚十四",
        description:
          "护学岗已到位，交通拥堵问题明显改善，经核实风险消除，予以结案",
      },
    ],
  },
  {
    hazardNo: "YH202606011",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[10],
    description:
      "瓜沥镇某企业与周边村民因排污问题产生纠纷，村民阻止企业运输车辆通行",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.MEDIUM,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: false,
    responsibleUnit: "瓜沥镇环保办、综治办",
    controlMeasures: "1. 环保部门检测；2. 协调企业整改；3. 调解纠纷",
    deadline: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "现场阻止冲突，采集水样检测",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "卫十五",
        description: "已劝阻村民拦路行为，水样已送检测，等待结果",
      },
      {
        measures: "检测结果显示轻微超标",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "卫十五",
        description: "COD排放超标0.3倍，已责令企业限期整改",
      },
    ],
  },
  {
    hazardNo: "YH202606012",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[0],
    description: "城厢街道某KTV存在超时经营、噪音扰民问题",
    source: HAZARD_SOURCE.MASS_REPORT,
    riskLevel: RISK_LEVEL.LOW,
    status: HAZARD_STATUS.PENDING,
    isKeyControl: false,
    responsibleUnit: null,
    controlMeasures: null,
    deadline: null,
    isResolved: false,
    disposalRecords: [],
  },
  {
    hazardNo: "YH202606013",
    type: HAZARD_TYPE.PERSON_ANOMALY,
    area: AREAS[10],
    description: "瓜沥镇某涉毒人员近期失联，社区戒毒报到异常",
    source: HAZARD_SOURCE.DEPT_TRANSFER,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: true,
    responsibleUnit: "瓜沥镇派出所、禁毒办",
    controlMeasures: "1. 查找失联人员；2. 核实是否复吸；3. 联系家属",
    deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "联系家属了解情况",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "蒋十六",
        description: "家属称已有3天没见到人，曾在其房间发现疑似吸毒工具",
      },
    ],
  },
  {
    hazardNo: "YH202606014",
    type: HAZARD_TYPE.CONFLICT,
    area: AREAS[5],
    description: "宁围街道某电商园区劳资纠纷，多名员工被拖欠工资3个月",
    source: HAZARD_SOURCE.DEPT_TRANSFER,
    riskLevel: RISK_LEVEL.MEDIUM,
    status: HAZARD_STATUS.PROCESSING,
    isKeyControl: false,
    responsibleUnit: "宁围街道劳保所",
    controlMeasures: "1. 协调企业筹措资金；2. 劳动监察介入",
    deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "约谈企业负责人",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.MEDIUM,
        operator: "沈十七",
        description: "企业因资金链紧张拖欠12名员工工资约80万元，承诺1周内解决",
      },
    ],
  },
  {
    hazardNo: "YH202606015",
    type: HAZARD_TYPE.PLACE_HAZARD,
    area: AREAS[4],
    description: "新街街道某建筑工地脚手架搭设不规范，高空坠物风险",
    source: HAZARD_SOURCE.GRID_INSPECTION,
    riskLevel: RISK_LEVEL.HIGH,
    status: HAZARD_STATUS.CONTROLLED,
    isKeyControl: true,
    responsibleUnit: "新街街道安监站、住建局",
    controlMeasures: "1. 停工整改；2. 全面排查安全隐患；3. 培训教育",
    deadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
    isResolved: false,
    disposalRecords: [
      {
        measures: "下达停工整改通知书",
        riskTrend: RISK_TREND.STABLE,
        currentLevel: RISK_LEVEL.HIGH,
        operator: "韩十八",
        description: "脚手架多处不符合规范，已责令全面停工整改",
      },
    ],
  },
];

async function main() {
  console.log("开始播种数据...");

  for (const data of seedData) {
    const { disposalRecords, ...hazardData } = data;

    const hazard = await prisma.riskHazard.create({
      data: hazardData,
    });

    console.log(
      `创建隐患: ${hazard.hazardNo} - ${hazard.description.slice(0, 30)}...`,
    );

    for (const record of disposalRecords) {
      await prisma.disposalRecord.create({
        data: {
          ...record,
          hazardId: hazard.id,
        },
      });
    }
  }

  console.log("数据播种完成！");
  console.log(`共创建 ${seedData.length} 条风险隐患记录`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
