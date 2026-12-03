import { useAppSettings } from "../../context/AppSettingsContext";

export type LegalDocKind = "terms" | "privacy";

const EFFECTIVE_DATE = "2026年12月2日";
const SUBJECT_NAME = "钢铁智能体";
const CONTACT_EMAIL = String(import.meta.env.VITE_CONTACT_EMAIL || "").trim();
const CONTACT_LINE_ZH = CONTACT_EMAIL ? `如有疑问，请联系：${CONTACT_EMAIL}` : "如有疑问，请联系系统管理员。";
const CONTACT_LINE_EN = CONTACT_EMAIL ? `Questions? Contact: ${CONTACT_EMAIL}` : "Questions? Contact the system administrator.";
const PRIVACY_CONTACT_LINE_ZH = CONTACT_EMAIL
  ? `如需行使权利或有隐私相关问题，请联系：${CONTACT_EMAIL}`
  : "如需行使权利或有隐私相关问题，请联系系统管理员。";
const PRIVACY_CONTACT_LINE_EN = CONTACT_EMAIL
  ? `For privacy questions or to exercise your rights, contact: ${CONTACT_EMAIL}`
  : "For privacy questions or to exercise your rights, contact the system administrator.";

interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "1. 服务说明",
    paragraphs: [
      `${SUBJECT_NAME}（以下简称“本平台”）是一个面向钢铁领域的智能问答与知识管理平台，提供文献上传解析、知识库检索、AI 智能问答、语音输入等功能。`,
    ],
  },
  {
    heading: "2. 账号注册与安全",
    bullets: [
      "您需提供真实信息注册账号，并对账号下的一切活动负责。",
      "请妥善保管账号密码，因您自身原因导致的账号泄露，本平台不承担责任。",
    ],
  },
  {
    heading: "3. 用户行为规范",
    paragraphs: ["您承诺不利用本平台从事以下行为："],
    bullets: [
      "上传违法、侵权、涉密或含病毒的内容；",
      "干扰、破坏平台正常运行或进行未授权访问；",
      "侵犯他人知识产权或个人信息。",
    ],
  },
  {
    heading: "4. AI 生成内容免责",
    bullets: [
      "本平台问答结果由第三方大模型生成，可能存在错误、遗漏或不准确之处，仅供参考，不构成专业（技术/工程/法律等）意见。",
      "您应对依据 AI 结果作出的任何决策自行承担风险。",
    ],
  },
  {
    heading: "5. 知识产权",
    bullets: [
      "您上传的文献/资料的知识产权归您或原权利人所有；您需保证有权上传。",
      "本平台的软件、界面、设计等知识产权归本平台所有。",
      "为向您提供服务之目的，您同意授予本平台一项非独占、有限的许可，用于存储、解析、建立索引、向量化检索，并由本平台委托《隐私政策》所述第三方处理者为提供对应功能进行处理；该许可随您删除内容或注销账号而终止。",
    ],
  },
  {
    heading: "6. 服务可用性与第三方依赖",
    paragraphs: [
      "本服务按“现状”提供，可能因系统维护、版本升级、网络故障或第三方服务（如大模型、语音识别、文档解析等）异常而暂时中断或延迟。我们会尽力减少影响，但不承诺服务不会中断或完全没有错误。",
      "因不可抗力、第三方平台故障或您所在网络、设备原因造成的服务中断或数据延迟，本平台在法律允许的范围内不承担责任。",
    ],
  },
  {
    heading: "7. 责任限制",
    paragraphs: [
      "在法律允许的最大范围内，本平台对因使用/无法使用服务造成的间接损失不承担责任。",
    ],
  },
  {
    heading: "8. 违规处理与账号终止",
    paragraphs: [
      "本平台有权对违反本条款的账号采取警告、限制功能、暂停或封禁等措施，并保留调整或终止服务的权利。",
      "您可以随时停止使用本服务，并在个人中心注销账号；账号注销后的个人信息处理方式见《隐私政策》。",
    ],
  },
  {
    heading: "9. 未成年人使用",
    paragraphs: [
      "本平台面向成年专业用户。若您未满 18 周岁，请在监护人陪同下阅读本条款，并在取得监护人同意后使用本服务。",
    ],
  },
  {
    heading: "10. 条款更新",
    paragraphs: [
      "本条款可能随服务调整而更新。更新后的条款将在本页面公示并标注生效日期；若您继续使用本服务，即视为接受更新后的条款。",
    ],
  },
  {
    heading: "11. 法律适用",
    paragraphs: [
      "本条款适用中华人民共和国法律，争议由本平台所在地法院管辖。",
    ],
  },
  {
    heading: "12. 联系方式",
    paragraphs: [CONTACT_LINE_ZH],
  },
];

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. 我们收集的信息",
    bullets: [
      "账号信息：用户名、密码（加密存储）；",
      "内容信息：您上传的文献、图片、文档；",
      "语音信息：您使用语音输入时的音频（用于识别为文字）；",
      "交互信息：您与 AI 的对话内容、检索记录；",
      "日志信息：IP、访问时间、设备/浏览器等技术日志。",
      "我们仅在实现上述功能所必需的范围内收集信息，不收集与提供服务无关的个人信息。",
    ],
  },
  {
    heading: "2. 我们如何使用信息",
    paragraphs: [
      "用于提供并改进核心服务：文献解析、知识检索、AI 问答、语音转文字，以及保障账号安全和服务稳定。",
    ],
  },
  {
    heading: "3. 第三方共享（重要）",
    paragraphs: [
      "为实现功能，部分数据会传输给以下第三方处理者，仅用于对应功能：",
      "除获得您的单独同意或法律法规另有要求外，我们不会向任何第三方出售您的个人信息。",
    ],
    bullets: [
      "大模型服务商（如 DeepSeek 等）：处理您的对话内容以生成回答；",
      "讯飞开放平台：处理您的语音音频以转写为文字；",
      "文档解析服务：处理您上传的文献以提取内容。",
      "您自行配置的第三方模型或检索服务：如您在个人设置中接入第三方（含境外）对话模型或搜索服务，相关对话内容将发送给对应服务商处理，请在使用前确认其数据处理规则与合规要求。",
    ],
  },
  {
    heading: "4. 信息存储与安全",
    bullets: [
      "数据存储于中国境内服务器；密码采用加密方式保存。",
      "我们采取合理的技术与管理措施保护您的信息安全。",
      "信息保存期限：账号信息与您上传的内容在账号存续期间保存；您注销账号或删除内容后，我们将依法删除或匿名化相关数据。网络日志依法留存不少于六个月。",
      "安全事件处置：如发生个人信息泄露、篡改或丢失等安全事件，我们将及时采取补救措施，并按法律法规要求通知受影响的用户。",
    ],
  },
  {
    heading: "5. 您的权利",
    paragraphs: [
      "您有权访问、更正、删除您的个人信息，或注销账号。注销后我们将依法删除或匿名化您的数据。",
      "您可以撤回对可选信息处理的同意，撤回不影响撤回前基于同意进行的处理；如对个人信息处理有异议，可通过本政策末尾的方式投诉。",
    ],
  },
  {
    heading: "6. Cookie",
    paragraphs: [
      "我们使用必要的 Cookie/本地存储维持登录状态与偏好设置。",
    ],
  },
  {
    heading: "7. 未成年人",
    paragraphs: [
      "本平台主要面向成年专业用户，若您未满 18 岁，请在监护人指导下使用。",
    ],
  },
  {
    heading: "8. 政策更新",
    paragraphs: [
      "本政策如有更新，我们将在页面公示；重大变更会另行提示。",
    ],
  },
  {
    heading: "9. 联系我们",
    paragraphs: [
      "本服务的个人信息处理者为本网站运营者，主体信息见本网站页脚 ICP 备案信息。",
      PRIVACY_CONTACT_LINE_ZH,
    ],
  },
];

const DOC_META: Record<LegalDocKind, { title: string; sections: LegalSection[] }> = {
  terms: { title: `${SUBJECT_NAME} 服务条款`, sections: TERMS_SECTIONS },
  privacy: { title: `${SUBJECT_NAME} 隐私政策`, sections: PRIVACY_SECTIONS },
};

const ENGLISH_COPY: Record<string, string> = {
  "钢铁智能体 服务条款": "Steel Agent Terms of Service",
  "钢铁智能体 隐私政策": "Steel Agent Privacy Policy",
  "生效日期：2026年12月2日": "Effective date: December 2, 2026",
  "1. 服务说明": "1. Service description",
  "2. 账号注册与安全": "2. Account registration and security",
  "3. 用户行为规范": "3. User conduct",
  "4. AI 生成内容免责": "4. AI-generated content disclaimer",
  "5. 知识产权": "5. Intellectual property",
  "7. 责任限制": "7. Limitation of liability",
  "6. 服务可用性与第三方依赖": "6. Service availability and third-party dependencies",
  "8. 违规处理与账号终止": "8. Violations and account termination",
  "9. 未成年人使用": "9. Minors",
  "10. 条款更新": "10. Updates to these terms",
  "11. 法律适用": "11. Governing law",
  "12. 联系方式": "12. Contact",
  "1. 我们收集的信息": "1. Information we collect",
  "2. 我们如何使用信息": "2. How we use information",
  "3. 第三方共享（重要）": "3. Third-party sharing (important)",
  "4. 信息存储与安全": "4. Information storage and security",
  "5. 您的权利": "5. Your rights",
  "6. Cookie": "6. Cookies",
  "7. 未成年人": "7. Minors",
  "8. 政策更新": "8. Policy updates",
  "9. 联系我们": "9. Contact us",
  "钢铁智能体（以下简称“本平台”）是一个面向钢铁领域的智能问答与知识管理平台，提供文献上传解析、知识库检索、AI 智能问答、语音输入等功能。": "Steel Agent (the \"Platform\") is an intelligent Q&A and knowledge management platform for the steel industry. It provides literature upload and parsing, knowledge base search, AI Q&A, and voice input.",
  "您需提供真实信息注册账号，并对账号下的一切活动负责。": "You must provide truthful information when creating an account and are responsible for all activity under it.",
  "请妥善保管账号密码，因您自身原因导致的账号泄露，本平台不承担责任。": "Keep your account password secure. The Platform is not responsible for disclosure caused by your own actions.",
  "您承诺不利用本平台从事以下行为：": "You agree not to use the Platform for any of the following:",
  "上传违法、侵权、涉密或含病毒的内容；": "Uploading illegal, infringing, confidential, or malicious content;",
  "干扰、破坏平台正常运行或进行未授权访问；": "Interfering with normal operation or attempting unauthorized access;",
  "侵犯他人知识产权或个人信息。": "Infringing another person's intellectual property or personal information.",
  "本平台问答结果由第三方大模型生成，可能存在错误、遗漏或不准确之处，仅供参考，不构成专业（技术/工程/法律等）意见。": "Answers are generated by third-party large models and may contain errors or omissions. They are for reference only and are not professional technical, engineering, or legal advice.",
  "您应对依据 AI 结果作出的任何决策自行承担风险。": "You assume all risks for decisions made based on AI results.",
  "您上传的文献/资料的知识产权归您或原权利人所有；您需保证有权上传。": "You or the original rights holder retain the intellectual property in uploaded literature and materials; you must have the right to upload them.",
  "本平台的软件、界面、设计等知识产权归本平台所有。": "The Platform owns the intellectual property in its software, interface, and design.",
  "在法律允许的最大范围内，本平台对因使用/无法使用服务造成的间接损失不承担责任。": "To the maximum extent permitted by law, the Platform is not liable for indirect losses caused by using or being unable to use the service.",
  "本平台有权对违规账号采取警告、限制或封禁措施，并保留调整或终止服务的权利。": "The Platform may warn, restrict, or suspend accounts that violate these terms and reserves the right to change or terminate the service.",
  "本条款适用中华人民共和国法律，争议由本平台所在地法院管辖。": "These terms are governed by the laws of the People's Republic of China. Disputes are subject to the courts where the Platform is located.",
  [CONTACT_LINE_ZH]: CONTACT_LINE_EN,
  "用于提供并改进核心服务：文献解析、知识检索、AI 问答、语音转文字，以及保障账号安全和服务稳定。": "We use this information to provide and improve core services, including literature parsing, knowledge search, AI Q&A, speech-to-text, account security, and service stability.",
  "为实现功能，部分数据会传输给以下第三方处理者，仅用于对应功能：": "To provide these features, some data is sent to the following third-party processors only for the stated purposes:",
  "大模型服务商（如 DeepSeek 等）：处理您的对话内容以生成回答；": "Large-model providers (such as DeepSeek): process conversation content to generate answers;",
  "讯飞开放平台：处理您的语音音频以转写为文字；": "iFlytek Open Platform: processes voice audio for transcription;",
  "文档解析服务：处理您上传的文献以提取内容。": "Document parsing services: process uploaded literature to extract content.",
  "数据存储于中国境内服务器；密码采用加密方式保存。": "Data is stored on servers in China, and passwords are stored in encrypted form.",
  "我们采取合理的技术与管理措施保护您的信息安全。": "We use reasonable technical and administrative measures to protect your information.",
  "您有权访问、更正、删除您的个人信息，或注销账号。注销后我们将依法删除或匿名化您的数据。": "You may access, correct, or delete your personal information, or close your account. After closure, we will delete or anonymize your data as required by law.",
  "我们使用必要的 Cookie/本地存储维持登录状态与偏好设置。": "We use necessary cookies and local storage to maintain sign-in status and preferences.",
  "本平台主要面向成年专业用户，若您未满 18 岁，请在监护人指导下使用。": "The Platform is intended for adult professional users. If you are under 18, use it under a guardian's guidance.",
  "本政策如有更新，我们将在页面公示；重大变更会另行提示。": "We will publish policy updates on this page and separately notify you of material changes.",
  [PRIVACY_CONTACT_LINE_ZH]: PRIVACY_CONTACT_LINE_EN,
  "为向您提供服务之目的，您同意授予本平台一项非独占、有限的许可，用于存储、解析、建立索引、向量化检索，并由本平台委托《隐私政策》所述第三方处理者为提供对应功能进行处理；该许可随您删除内容或注销账号而终止。": "To provide the service, you grant the Platform a non-exclusive, limited license to store, parse, index, and vectorize your content and to have the third-party processors described in the Privacy Policy handle it for the corresponding features. This license ends when you delete the content or close your account.",
  "本服务按“现状”提供，可能因系统维护、版本升级、网络故障或第三方服务（如大模型、语音识别、文档解析等）异常而暂时中断或延迟。我们会尽力减少影响，但不承诺服务不会中断或完全没有错误。": "The service is provided \"as is\" and may be interrupted or delayed by maintenance, upgrades, network failures, or third-party services (large models, speech recognition, document parsing, etc.). We work to minimize impact but do not guarantee uninterrupted or error-free service.",
  "因不可抗力、第三方平台故障或您所在网络、设备原因造成的服务中断或数据延迟，本平台在法律允许的范围内不承担责任。": "To the extent permitted by law, the Platform is not liable for interruptions or data delays caused by force majeure, third-party platform failures, or your own network or devices.",
  "本平台有权对违反本条款的账号采取警告、限制功能、暂停或封禁等措施，并保留调整或终止服务的权利。": "The Platform may warn, restrict, suspend, or ban accounts that violate these terms and reserves the right to change or terminate the service.",
  "您可以随时停止使用本服务，并在个人中心注销账号；账号注销后的个人信息处理方式见《隐私政策》。": "You may stop using the service at any time and close your account in your profile; how personal information is handled after closure is described in the Privacy Policy.",
  "本平台面向成年专业用户。若您未满 18 周岁，请在监护人陪同下阅读本条款，并在取得监护人同意后使用本服务。": "The service is intended for adult professional users. If you are under 18, read these terms with your guardian and use the service only with their consent.",
  "本条款可能随服务调整而更新。更新后的条款将在本页面公示并标注生效日期；若您继续使用本服务，即视为接受更新后的条款。": "These terms may be updated as the service changes. Updated terms are published on this page with an effective date; continued use of the service means you accept them.",
  "我们仅在实现上述功能所必需的范围内收集信息，不收集与提供服务无关的个人信息。": "We collect only the information necessary for the features above and do not collect personal information unrelated to the service.",
  "除获得您的单独同意或法律法规另有要求外，我们不会向任何第三方出售您的个人信息。": "We do not sell your personal information to any third party without your separate consent or unless required by law.",
  "您自行配置的第三方模型或检索服务：如您在个人设置中接入第三方（含境外）对话模型或搜索服务，相关对话内容将发送给对应服务商处理，请在使用前确认其数据处理规则与合规要求。": "Third-party models or search services you configure: if you connect a third-party (including overseas) chat model or search service in your settings, conversation content is sent to that provider; please check its data-processing rules and compliance requirements before use.",
  "信息保存期限：账号信息与您上传的内容在账号存续期间保存；您注销账号或删除内容后，我们将依法删除或匿名化相关数据。网络日志依法留存不少于六个月。": "Retention: account information and uploaded content are kept while your account exists. After you close your account or delete content, we will delete or anonymize the data as required by law. Network logs are retained for at least six months as required.",
  "安全事件处置：如发生个人信息泄露、篡改或丢失等安全事件，我们将及时采取补救措施，并按法律法规要求通知受影响的用户。": "Security incidents: if personal information is leaked, altered, or lost, we will promptly take remedial measures and notify affected users as required by law.",
  "您可以撤回对可选信息处理的同意，撤回不影响撤回前基于同意进行的处理；如对个人信息处理有异议，可通过本政策末尾的方式投诉。": "You may withdraw consent to optional processing; withdrawal does not affect processing already carried out based on that consent. If you object to how your information is handled, you can complain through the contact details at the end of this policy.",
  "本服务的个人信息处理者为本网站运营者，主体信息见本网站页脚 ICP 备案信息。": "The personal information processor for this service is the operator of this website; the entity details are shown in the ICP filing information in the site footer.",
};

const PRIVACY_INFO_EN = [
  "Account information: username and password (stored encrypted);",
  "Content information: literature, images, and documents you upload;",
  "Voice information: audio submitted through voice input for transcription;",
  "Interaction information: your AI conversations and search records;",
  "Log information: IP address, access time, device, browser, and other technical logs.",
];

export function legalDocTitle(doc: LegalDocKind, language: string) {
  const meta = DOC_META[doc];
  return language === "en" ? ENGLISH_COPY[meta.title] || meta.title : meta.title;
}

export function LegalDocsContent({ doc }: { doc: LegalDocKind }) {
  const { language } = useAppSettings();
  const meta = DOC_META[doc];
  const copy = (value: string) => {
    if (language !== "en") return value;
    const normalized = value.replace(/\s+/g, " ").trim();
    return ENGLISH_COPY[value] || ENGLISH_COPY[normalized] || value;
  };
  return (
    <article data-i18n-ignore="true" className="mx-auto max-w-[760px]">
      <h1 className="text-2xl font-bold tracking-tight text-[var(--home-ink)] [text-wrap:balance]">{copy(meta.title)}</h1>
      <p className="mt-2 text-sm text-[var(--home-muted)]">{copy(`生效日期：${EFFECTIVE_DATE}`)}</p>
      <div className="mt-8 text-[15px] leading-relaxed text-[var(--home-muted)]">
        {meta.sections.map((section) => (
          <section key={section.heading} className="mb-6 last:mb-0">
            <h2 className="mb-2 text-base font-semibold text-[var(--home-ink)] [text-wrap:balance]">{copy(section.heading)}</h2>
            {section.paragraphs?.map((text, index) => <p key={index} className="mb-2 last:mb-0">{copy(text)}</p>)}
            {section.bullets && (
              <ul className="ml-5 list-disc space-y-1.5 marker:text-[var(--home-border)]">
                {(language === "en" && doc === "privacy" && section.heading === "1. 我们收集的信息" ? PRIVACY_INFO_EN : section.bullets.map(copy)).map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
