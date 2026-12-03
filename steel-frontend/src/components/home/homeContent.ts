import type { AppLanguage } from "../../context/AppSettingsContext";

export type PreviewTabId = "multi_agent" | "knowledge_wiki" | "grain_analysis";

export type MarqueeIconKey = "lab" | "langgraph" | "mineru" | "neo4j";

export interface MarqueeItem {
  id: string;
  label: string;
  iconKey: MarqueeIconKey;
  /** Optional custom icon image/SVG path under public/, e.g. "/icons/custom.svg". */
  iconSrc?: string;
  /** Optional full logo lockup for light scheme. */
  logoSrc?: string;
  /** Optional full logo lockup for dark scheme. */
  logoSrcDark?: string;
}

export interface CanvasPreviewNode {
  id: "prod" | "lit" | "design" | "opt" | "summary";
  name: string;
  roleTag: string;
  statusLabel: string;
  duration: string;
  toolCall: string;
  receiptSummary: string;
  col: 1 | 2 | 3 | 4;
  row: "top" | "bottom" | "mid";
}

export interface KnowledgeGroupItem {
  label: string;
  count?: string;
  active?: boolean;
}

export interface KnowledgePreviewCopy {
  windowTitle: string;
  kbName: string;
  kbMeta: string;
  groups: { label: string; items: KnowledgeGroupItem[] }[];
  page: {
    crumb: string;
    title: string;
    meta: string;
    lead: string;
    mid: string;
    tail: string;
    citations: string[];
  };
  stats: { value: string; label: string }[];
}

export interface GrainPreviewMetric {
  label: string;
  value: string;
}

export interface PreviewMicroViewsCopy {
  tabs: { id: PreviewTabId; label: string }[];
  canvas: {
    windowTitle: string;
    runStatus: string;
    prompt: string;
    hint: string;
    nodes: CanvasPreviewNode[];
  };
    rag: KnowledgePreviewCopy;
  grain: {
    windowTitle: string;
    qualityBadge: string;
    originalLabel: string;
    segmentedLabel: string;
    compareLabel: string;
    sliderAriaLabel: string;
    scaleLabel: string;
    metrics: GrainPreviewMetric[];
    distributionTitle: string;
    percentileSummary: string;
    bins: { label: string; count: number; highlight?: boolean }[];
    legend?: { label: string; tone: keyof typeof import("./GrainAnalysisPreview").LEGEND_TONES }[];
    quality?: { label: string; value: string }[];
  };
}

export interface TeamMemberProfile {
  roleBadge: string;
  name: string;
  affiliation: string;
  bio: string;
  tags: string[];
  avatarSrc?: string;
  email?: string;
  linkLabel?: string;
  linkHref?: string;
}

export interface HomePageCopy {
  nav: {
    home: string;
    about: string;
    login: string;
    register: string;
    openMenu: string;
    closeMenu: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    primaryCta: string;
    previewLabel: string;
  };
  marqueeSection: {
    title: string;
    subtitle: string;
    ariaLabel: string;
    items: MarqueeItem[];
  };
  aboutPage: {
    title: string;
    subtitle: string;
    advisor: TeamMemberProfile;
    developer: TeamMemberProfile;
  };
  bottomCta: {
    title: string;
    subtitle: string;
    registerLabel: string;
    loginLabel: string;
  };
  footer: {
    tagline: string;
    terms: string;
    privacy: string;
    icpLabel: string;
    gonganLabel: string;
    contactPrefix: string;
  };
  preview: PreviewMicroViewsCopy;
}

/**
 * Marquee items shown in the homepage horizontal strip.
 * Swap `label`, `iconKey`, or add `iconSrc` (e.g. "/logos/xxx.svg") anytime.
 */
const MARQUEE_ITEMS_ZH: MarqueeItem[] = [
  {
    id: "dsl",
    label: "数字钢铁全国重点实验室",
    iconKey: "lab",
    logoSrc: "/logos/dsl-logo-light.png",
    logoSrcDark: "/logos/dsl-logo-dark.png",
  },
  {
    id: "langgraph",
    label: "LangGraph",
    iconKey: "langgraph",
    logoSrc: "/logos/langgraph-logo-light.svg",
    logoSrcDark: "/logos/langgraph-logo-dark.svg",
  },
  { id: "neo4j", label: "Neo4j 图谱", iconKey: "neo4j", logoSrc: "/logos/neo4j-logo-light.svg", logoSrcDark: "/logos/neo4j-logo-dark.svg" },
  {
    id: "mineru",
    label: "MinerU 解析",
    iconKey: "mineru",
    logoSrc: "/logos/mineru-logo-light.png",
    logoSrcDark: "/logos/mineru-logo-dark.png",
  },
];

const MARQUEE_ITEMS_EN: MarqueeItem[] = [
  {
    id: "dsl",
    label: "Digital Steel National Key Laboratory",
    iconKey: "lab",
    logoSrc: "/logos/dsl-logo-light.png",
    logoSrcDark: "/logos/dsl-logo-dark.png",
  },
  {
    id: "langgraph",
    label: "LangGraph",
    iconKey: "langgraph",
    logoSrc: "/logos/langgraph-logo-light.svg",
    logoSrcDark: "/logos/langgraph-logo-dark.svg",
  },
  { id: "neo4j", label: "Neo4j Graph", iconKey: "neo4j", logoSrc: "/logos/neo4j-logo-light.svg", logoSrcDark: "/logos/neo4j-logo-dark.svg" },
  {
    id: "mineru",
    label: "MinerU Parser",
    iconKey: "mineru",
    logoSrc: "/logos/mineru-logo-light.png",
    logoSrcDark: "/logos/mineru-logo-dark.png",
  },
];

const ZH_COPY: HomePageCopy = {
  nav: {
    home: "首页",
    about: "关于我们",
    login: "登录",
    register: "注册",
    openMenu: "打开导航菜单",
    closeMenu: "关闭导航菜单",
  },
  hero: {
    eyebrow: "AI 驱动的钢铁材料研发工作台",
    title: "让钢铁研发更聪明",
    subtitle: "从文献证据到热处理工艺决策，多智能体在同一条对话里检索、推演、验证，每个结论都可追溯。",
    primaryCta: "立即开始使用",
    previewLabel: "工作台微界面预览",
  },
  marqueeSection: {
    title: "钢铁智能体 打通研发全链路",
    subtitle: "数字钢铁全国重点实验室的领域积累，联合 LangGraph 编排、Neo4j 图谱与 MinerU 解析，支撑从论文到工艺的每一步。",
    ariaLabel: "集成工具与核心引擎走马灯",
    items: MARQUEE_ITEMS_ZH,
  },
  aboutPage: {
    title: "钢铁智能体研发团队",
    subtitle: "来自东北大学数字钢铁全国重点实验室，专注钢铁材料机理与人工智能的交叉研究",
    advisor: {
      roleBadge: "指导教师 · Advisor",
      name: "吴思炜",
      affiliation: "东北大学  数字钢铁全国重点实验室  副教授",
      bio: "东北大学材料加工工程博士，现任东北大学副教授，主讲本科与研究生《机器学习》及《智能制造》课程，兼任《Journal of Iron and Steel, International》《钢铁研究学报》《冶金自动化》《轧钢》青年编委。长期深耕数据驱动与机理模型融合的冶金流程智能化研发，主持国家重点研发计划子课题、国家自然科学基金青年基金及多家大型钢铁企业产线工艺优化系统研发。",
      tags: ["工业数据挖掘与机器学习", "冶金流程智能化模型", "组织性能预测与工艺优化"],
      avatarSrc: "/home/advisor-wu.jpg",
      email: "wusiwei@ral.neu.edu.cn",
      linkLabel: "教师主页",
      linkHref: "http://www.ral.neu.edu.cn/2022/0301/c4410a210124/pagem.htm",
    },
    developer: {
      roleBadge: "核心研发 · Developer",
      name: "苏天龙",
      affiliation: "东北大学  数字钢铁全国重点实验室  材料工程硕士研究生",
      bio: "本硕均就读于东北大学，现为数字钢铁全国重点实验室材料工程硕士研究生。聚焦“大语言模型 + 物理冶金约束 + 机器学习”的钢铁材料智能设计研究，承担耐磨钢性能预测与 RAG 工艺智能优化研发，并参与鞍钢硅钢数字化原位分析中试系统开发。已发表 SCI 论文 2 篇（第一作者、学生第三作者各 1 篇），另有第二作者论文 1 篇在投，获授权国家软件著作权 2 项。",
      tags: ["耐磨钢热轧-热处理工艺设计智能体", "成分—工艺—性能预测与工艺优化"],
      avatarSrc: "/home/developer-su.jpg",
      email: "sutianlong@mails.neu.edu.cn",
    },
  },
  bottomCta: {
    title: "进入钢铁智能体工作台",
    subtitle: "登录或注册账号，开始你的多智能体研发与工艺寻优体验。",
    registerLabel: "注册",
    loginLabel: "立即登录",
  },
  footer: {
    tagline: "面向钢铁材料研发与生产的智能体协同平台",
    terms: "《服务条款》",
    privacy: "《隐私政策》",
    icpLabel: "冀ICP备2026010950号-2",
    gonganLabel: "冀公网安备13012502000102号",
    contactPrefix: "联系邮箱：",
  },
  preview: {
    tabs: [
      { id: "multi_agent", label: "多智能体协同" },
      { id: "knowledge_wiki", label: "知识库与 Wiki" },
      { id: "grain_analysis", label: "金相组织识别" },
    ],
    canvas: {
      windowTitle: "多智能体协作画布 · DAG 调度",
      runStatus: "已验收",
      prompt: "挑选耐磨钢基准样本，在延伸率 ≥ 16% 条件下最大化抗拉强度，并给出冶金解释。",
      hint: "点击画布节点查看对应专家的工具回执与耗时",
      nodes: [
        {
          id: "prod",
          name: "生产数据专家",
          roleTag: "选样基准",
          statusLabel: "已完成",
          duration: "1.4s",
          toolCall: "prepare_wear_resistant_baseline",
          receiptSummary: "检索实测样本 #WR-400，锁定成分基准与数据库工艺窗口（plan_ref_01）。",
          col: 1,
          row: "top",
        },
        {
          id: "lit",
          name: "文献证据专家",
          roleTag: "RAG + 图谱",
          statusLabel: "已完成",
          duration: "2.1s",
          toolCall: "knowledge_search / neo4j_query",
          receiptSummary: "提取 4 条热处理工艺边界原句及 Evidence 节点引用，交由下游核验。",
          col: 1,
          row: "bottom",
        },
        {
          id: "design",
          name: "材料设计审查",
          roleTag: "约束审查",
          statusLabel: "已审查",
          duration: "1.8s",
          toolCall: "prepare_wear_resistant_baseline(review)",
          receiptSummary: "核对奥氏体化温度上限与回火窗口，生成冻结版 reviewed_plan_ref。",
          col: 2,
          row: "mid",
        },
        {
          id: "opt",
          name: "工艺优化专家",
          roleTag: "NSGA-II 寻优",
          statusLabel: "回算通过",
          duration: "3.6s",
          toolCall: "optimize_process(job_id)",
          receiptSummary: "求解推荐方案：淬火 890°C + 回火 210°C，抗拉 1582 MPa，延伸率 16.8%。",
          col: 3,
          row: "mid",
        },
        {
          id: "summary",
          name: "主智能体汇总",
          roleTag: "独立验收",
          statusLabel: "验收通过",
          duration: "0.9s",
          toolCall: "report_wear_resistant_design",
          receiptSummary: "独立核验所有性能硬约束与来源引用无误，输出完整工艺报告与试样建议。",
          col: 4,
          row: "mid",
        },
      ],
    },
    rag: {
      windowTitle: "知识库工作区 · Wiki 页面",
      kbName: "耐磨钢工艺知识库",
      kbMeta: "23 篇文献 · 156 个分块",
      groups: [
        {
          label: "文档",
          items: [
            { label: "Nb-Ti 微合金化耐磨钢析出强化机理分析.pdf", count: "12 页" },
            { label: "回火工艺对韧塑性的影响.pdf", count: "8 页" },
            { label: "… 共 23 篇" },
          ],
        },
        {
          label: "Wiki 页面",
          items: [
            { label: "奥氏体化与回火工艺窗口", active: true },
            { label: "析出强化机制" },
            { label: "低温回火与脆性" },
            { label: "… 共 8 篇" },
          ],
        },
        { label: "FAQ", items: [{ label: "3 条问答" }] },
        { label: "知识图谱", items: [{ label: "耐磨钢 · 128 节点 · 356 关系" }] },
      ],
      page: {
        crumb: "知识库 / Wiki / 工艺窗口",
        title: "奥氏体化与回火工艺窗口",
        meta: "来源 12 篇文献 · 最后更新 11 月 30 日",
        lead: "奥氏体化温度过高会导致原奥氏体晶粒粗化，使低温冲击韧性与延伸率下降；将淬火温度控制在 880–900°C 可兼顾淬透性与细晶组织",
        mid: "微量 Nb/Ti 在热机械轧制与回火阶段析出的纳米级碳氮化物通过钉扎晶界抑制长大，带来显著析出强化，同时保持 16% 以上延伸率",
        tail: "低温回火窗口建议控制在 180–240°C，以避免粗大碳化物引起的脆性开裂。",
        citations: ["[1]", "[2]", "[3]"],
      },
      stats: [
        { value: "23", label: "篇文献" },
        { value: "156", label: "个分块" },
        { value: "8", label: "个 Wiki 页面" },
        { value: "3", label: "条 FAQ" },
      ],
    },
    grain: {
      windowTitle: "金相显微组织识别 · 真实样本实测对比",
      qualityBadge: "PASS · 可报告等级",
      originalLabel: "原图视场",
      segmentedLabel: "晶界分割图",
      compareLabel: "对比视图",
      sliderAriaLabel: "拖动对比金相原图与晶界分割结果",
      scaleLabel: "20 µm",
      metrics: [
        { label: "标尺设定", value: "20 µm" },
        { label: "等效晶粒度", value: "G 10.0" },
        { label: "完整 / 总晶粒数", value: "58 / 102" },
        { label: "中位粒径 (d50)", value: "13.7 µm" },
      ],
      legend: [
        { label: "完整晶粒", tone: "green" },
        { label: "被边界截断晶粒", tone: "red" },
        { label: "未识别区域", tone: "blue" },
      ],
      quality: [
        { label: "边界完整度", value: "98.2%" },
        { label: "误分割率", value: "1.3%" },
      ],
      distributionTitle: "晶粒度等级分布",
      percentileSummary: "D10 5.9 · D50 13.7 · D90 28.7 µm",
      bins: [
        { label: "7", count: 4 },
        { label: "7.5", count: 3 },
        { label: "8", count: 8 },
        { label: "8.5", count: 5 },
        { label: "9", count: 5 },
        { label: "9.5", count: 4 },
        { label: "10", count: 6, highlight: true },
        { label: "10.5", count: 5 },
        { label: "11", count: 2 },
        { label: "11.5", count: 8 },
        { label: "12+", count: 8 },
      ],
    },
  },
};

const EN_COPY: HomePageCopy = {
  nav: {
    home: "Home",
    about: "About Us",
    login: "Sign in",
    register: "Sign up",
    openMenu: "Open navigation menu",
    closeMenu: "Close navigation menu",
  },
  hero: {
    eyebrow: "AI-Driven Platform for Steel R&D",
    title: "Smarter Steel R&D",
    subtitle: "From literature evidence to heat-treatment decisions, multiple agents retrieve, reason, and verify in a single conversation—with every conclusion traceable.",
    primaryCta: "Get Started",
    previewLabel: "Interactive workbench preview",
  },
  marqueeSection: {
    title: "Steel Agent Connects Your Entire R&D Stack",
    subtitle: "Grounded in the Digital Steel National Key Laboratory, together with LangGraph orchestration, Neo4j graphs, and MinerU parsing—supporting every step from paper to process.",
    ariaLabel: "Integrated tools and engines marquee",
    items: MARQUEE_ITEMS_EN,
  },
  aboutPage: {
    title: "Steel Agent R&D Team",
    subtitle: "From the State Key Laboratory of Digital Steel at Northeastern University, focused on AI for steel materials research.",
    advisor: {
      roleBadge: "Faculty Advisor",
      name: "Siwei Wu",
      affiliation: "Associate Professor, State Key Laboratory of Digital Steel, Northeastern University",
      bio: "Ph.D. in Materials Processing Engineering from Northeastern University and Associate Professor teaching Machine Learning and Intelligent Manufacturing. Serves on youth editorial boards including Journal of Iron and Steel, International and Journal of Iron and Steel Research. Leads National Key R&D Program sub-projects, NSFC Youth Fund research, and industrial hot-rolling process optimization deployments.",
      tags: ["Industrial Data Mining & ML", "Intelligent Metallurgy Models", "Process Optimization"],
      avatarSrc: "/home/advisor-wu.jpg",
      email: "wusiwei@ral.neu.edu.cn",
      linkLabel: "Faculty Profile",
      linkHref: "http://www.ral.neu.edu.cn/2022/0301/c4410a210124/pagem.htm",
    },
    developer: {
      roleBadge: "Core Developer",
      name: "Tianlong Su",
      affiliation: "M.Eng. Candidate in Materials Engineering, State Key Laboratory of Digital Steel, Northeastern University",
      bio: "B.Eng. and M.Eng. candidate at Northeastern University, State Key Laboratory of Digital Steel. Research focuses on intelligent steel design combining large language models, physical metallurgy constraints, and machine learning—leading wear-resistant steel property prediction and RAG-guided process optimization, and contributing to Ansteel's digital in-situ silicon steel pilot system. Published two SCI papers (one first-author and one student third-author), with one second-author manuscript under review, and holds two granted software copyrights.",
      tags: ["Wear-resistant steel hot-rolling & heat-treatment process design agent", "Composition–process–property prediction and process optimization"],
      avatarSrc: "/home/developer-su.jpg",
      email: "sutianlong@mails.neu.edu.cn",
    },
  },
  bottomCta: {
    title: "Ready to Enter Steel Agent?",
    subtitle: "Sign in or create an account to launch multi-agent R&D and process optimization.",
    registerLabel: "Sign up",
    loginLabel: "Sign in",
  },
  footer: {
    tagline: "AI-driven multi-agent platform for steel materials R&D",
    terms: "Terms of Service",
    privacy: "Privacy Policy",
    icpLabel: "冀ICP备2026010950号-2",
    gonganLabel: "冀公网安备13012502000102号",
    contactPrefix: "Contact: ",
  },
  preview: {
    tabs: [
      { id: "multi_agent", label: "Multi-Agent" },
      { id: "knowledge_wiki", label: "KB & Wiki" },
      { id: "grain_analysis", label: "Grain Analysis" },
    ],
    canvas: {
      windowTitle: "Multi-Agent Canvas · Live DAG",
      runStatus: "Verified",
      prompt: "Select a wear-resistant baseline, maximize tensile strength with elongation >= 16%, and explain the metallurgy.",
      hint: "Click any node on the canvas to inspect its tool receipt and execution time",
      nodes: [
        {
          id: "prod",
          name: "Production Data",
          roleTag: "Baseline",
          statusLabel: "Done",
          duration: "1.4s",
          toolCall: "prepare_wear_resistant_baseline",
          receiptSummary: "Selected sample #WR-400 and locked measured composition & plant bounds (plan_ref_01).",
          col: 1,
          row: "top",
        },
        {
          id: "lit",
          name: "Literature Evidence",
          roleTag: "RAG + Graph",
          statusLabel: "Done",
          duration: "2.1s",
          toolCall: "knowledge_search / neo4j_query",
          receiptSummary: "Extracted 4 heat-treatment limit excerpts linked to Evidence nodes for design audit.",
          col: 1,
          row: "bottom",
        },
        {
          id: "design",
          name: "Materials Design",
          roleTag: "Boundary Audit",
          statusLabel: "Reviewed",
          duration: "1.8s",
          toolCall: "prepare_wear_resistant_baseline(review)",
          receiptSummary: "Validated austenitizing upper limits & tempering window, issuing frozen reviewed_plan_ref.",
          col: 2,
          row: "mid",
        },
        {
          id: "opt",
          name: "Process Optimizer",
          roleTag: "NSGA-II",
          statusLabel: "Passed",
          duration: "3.6s",
          toolCall: "optimize_process(job_id)",
          receiptSummary: "Solved schedule: 890°C quench + 210°C temper, UTS 1582 MPa, elongation 16.8%.",
          col: 3,
          row: "mid",
        },
        {
          id: "summary",
          name: "Supervisor Summary",
          roleTag: "Acceptance",
          statusLabel: "Accepted",
          duration: "0.9s",
          toolCall: "report_wear_resistant_design",
          receiptSummary: "Verified strict property margins and source citations, delivering final engineering report.",
          col: 4,
          row: "mid",
        },
      ],
    },
    rag: {
      windowTitle: "Knowledge Workspace · Wiki Page",
      kbName: "Wear-resistant Steel Knowledge Base",
      kbMeta: "23 papers · 156 chunks",
      groups: [
        {
          label: "Documents",
          items: [
            { label: "Nb–Ti microalloyed wear steel precipitation.pdf", count: "12 pp" },
            { label: "Tempering effect on toughness and ductility.pdf", count: "8 pp" },
            { label: "… 23 papers total" },
          ],
        },
        {
          label: "Wiki pages",
          items: [
            { label: "Austenitizing and tempering windows", active: true },
            { label: "Precipitation strengthening" },
            { label: "Low-temperature tempering brittleness" },
            { label: "… 8 pages total" },
          ],
        },
        { label: "FAQ", items: [{ label: "3 Q&A entries" }] },
        { label: "Knowledge graph", items: [{ label: "Wear steel · 128 nodes · 356 edges" }] },
      ],
      page: {
        crumb: "Knowledge base / Wiki / Process windows",
        title: "Austenitizing and tempering windows",
        meta: "12 sources · updated Nov 30",
        lead: "Excessive austenitizing temperature coarsens prior austenite grains and lowers low-temperature impact toughness and elongation; holding the quench window at 880–900°C balances hardenability with a fine-grained structure",
        mid: "Nanoscale Nb/Ti carbonitrides precipitated during rolling and tempering pin grain boundaries and suppress growth, strengthening the steel while keeping elongation above 16%",
        tail: "A low-temperature tempering window of 180–240°C is recommended to avoid brittle cracking from coarse carbides.",
        citations: ["[1]", "[2]", "[3]"],
      },
      stats: [
        { value: "23", label: "papers" },
        { value: "156", label: "chunks" },
        { value: "8", label: "Wiki pages" },
        { value: "3", label: "FAQ" },
      ],
    },
    grain: {
      windowTitle: "Metallographic Grain Analysis · Real Micrograph Split",
      qualityBadge: "PASS · Reportable Grade",
      originalLabel: "Original",
      segmentedLabel: "Segmented",
      compareLabel: "Split View",
      sliderAriaLabel: "Drag to compare original micrograph with segmented grain boundaries",
      scaleLabel: "20 µm",
      metrics: [
        { label: "Scale Calibration", value: "20 µm" },
        { label: "Grain Grade", value: "G 10.0" },
        { label: "Complete / Total", value: "58 / 102" },
        { label: "Median d50", value: "13.7 µm" },
      ],
      legend: [
        { label: "Complete grains", tone: "green" },
        { label: "Boundary-cut grains", tone: "red" },
        { label: "Unrecognized areas", tone: "blue" },
      ],
      quality: [
        { label: "Boundary integrity", value: "98.2%" },
        { label: "Mis-segmentation", value: "1.3%" },
      ],
      distributionTitle: "ASTM Grade Distribution",
      percentileSummary: "D10 5.9 · D50 13.7 · D90 28.7 µm",
      bins: [
        { label: "7", count: 4 },
        { label: "7.5", count: 3 },
        { label: "8", count: 8 },
        { label: "8.5", count: 5 },
        { label: "9", count: 5 },
        { label: "9.5", count: 4 },
        { label: "10", count: 6, highlight: true },
        { label: "10.5", count: 5 },
        { label: "11", count: 2 },
        { label: "11.5", count: 8 },
        { label: "12+", count: 8 },
      ],
    },
  },
};

export function getHomePageCopy(language: AppLanguage): HomePageCopy {
  return language === "en" ? EN_COPY : ZH_COPY;
}
