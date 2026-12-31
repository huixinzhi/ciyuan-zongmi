// 总秘内置 playbook：自动预测模板、延伸建议、内置硬红线。
// 纯数据 + 纯函数，无副作用，供 index.js 与 mock 测试共用。

export const PLAYBOOK = [
  {
    id: 'plugin',
    label: '插件/宿主开发',
    keywords: ['插件', 'plugin', 'dsh-', 'maple code', '注册表', 'plugins.json', '宿主', 'dshgo', 'hook', '面板', '胶囊'],
    predictions: [
      { text: '改插件后需重启 Maple Code 才生效，当前会话看不到新代码效果', trigger: '部署完成', countermeasure: '提醒用户重启，并核对包目录与 plugins.json 版本一致' },
      { text: 'plugins.json 与包目录/uuid/版本不一致会导致插件不加载或被清理', trigger: '写入注册表或改包目录', countermeasure: '先备份 plugins.json，uuid 目录与条目 version 对齐，打包 .maple-package.tgz' },
      { text: 'dsh-go 存储单值上限 64KB、单插件 1MB，超限抛 quota 异常', trigger: '状态增长', countermeasure: '分 key 存、超限自动裁剪旧数据、所有读写 try/catch' },
      { text: '插件进程 node --permission 限制文件访问，读外部路径可能 ERR_ACCESS_DENIED', trigger: '扫描其他插件目录或读系统文件', countermeasure: 'try/catch + 内置目录回退，不把外部读取当必需' },
      { text: '与旧插件冲突：总秘自身具备总管全部能力，无需再调旧总管 master_status；旧顾问可作第二模型参考', trigger: 'dsh-master/dsh-advisor 同时启用', countermeasure: '不调旧总管任何工具（旧总管不兼容门禁）；审阅只走 zongmi_review + subagent，旧顾问仅作可选第二意见' },
    ],
    extensions: ['补 zongmi_doctor 自检与回滚备份', '补 mock 宿主测试覆盖门禁/否决/面板', '文档写明重启生效与卸载方式'],
  },
  {
    id: 'code',
    label: '脚本/代码实现',
    keywords: ['脚本', '代码', '程序', 'python', 'node', 'bash', 'shell', '函数', '开发', '实现', '写个'],
    predictions: [
      { text: '依赖或工具缺失、版本不符导致启动失败', trigger: '运行前', countermeasure: '先检查命令/模块是否存在，缺失给出安装命令或降级实现' },
      { text: '跨环境（移动端/桌面端）路径映射不同', trigger: '读写文件', countermeasure: '按环境选 environment 与 cwd；路径写法按宿主平台对齐' },
      { text: '权限不足、需要 root 或环境变量缺失', trigger: '执行系统级操作', countermeasure: '先探测身份与权限（id/whoami/check_root），失败给明确提示' },
      { text: '异常未捕获、超时或重复执行导致状态污染', trigger: '长耗时或批量操作', countermeasure: '加超时/幂等/清理，长任务用 terminal_job' },
      { text: '输出编码或特殊字符（引号、中文、反斜杠）导致解析失败', trigger: '拼接命令或 JSON', countermeasure: '参数转义或改用脚本文件，读回验证' },
    ],
    extensions: ['加自测用例或冒烟命令', '加日志与一键运行入口', '加回滚/备份方案'],
  },
  {
    id: 'web',
    label: '网页/接口/数据抓取',
    keywords: ['网页', '爬虫', '接口', 'api', 'http', 'url', '抓取', '下载', '搜索', '查询', '数据源'],
    predictions: [
      { text: '限流、反爬、验证码或登录态失效', trigger: '批量请求', countermeasure: '降速重试、保留 cookie/token、必要时换官方 API' },
      { text: '网络策略/代理拦截或目标不可达', trigger: '联网请求', countermeasure: '看 [network: …] 提示，换合规来源；静态页用 fetch_url，交互页用 browser_use' },
      { text: '编码、分页、时间格式差异导致数据错位', trigger: '解析响应', countermeasure: '显式声明编码，先抽样验证字段与分页边界' },
      { text: '超时/中断导致半截结果', trigger: '大文件下载或长请求', countermeasure: '分块、断点续传、校验大小/哈希' },
    ],
    extensions: ['缓存已抓结果避免重复请求', '加失败重试与结果落盘'],
  },
  {
    id: 'files',
    label: '文件/清理/迁移',
    keywords: ['文件', '清理', '删除', '迁移', '备份', '目录', '移动', '复制', '解压', '压缩'],
    predictions: [
      { text: '误删或覆盖不可恢复', trigger: '删除/覆盖前', countermeasure: '先备份或 mv 到回收目录，再删；确认目标路径无通配符误伤' },
      { text: '共享目录双端映射：改一处两边可见，但宿主路径与 Linux 路径写法不同', trigger: '跨环境操作', countermeasure: '统一用 /workspace 物理目录；Android 路径确认可读' },
      { text: '权限/属主/空格与中文路径导致命令失败', trigger: '批量处理', countermeasure: '引用路径加引号、用 find -print0 或脚本遍历' },
      { text: '空间不足或文件过大', trigger: '复制/解压/生成', countermeasure: '先 du/df 看空间，大文件流式处理' },
    ],
    extensions: ['写清理清单并留回滚备份', '把一次性操作做成可重复脚本'],
  },
  {
    id: 'install',
    label: '安装/部署/升级',
    keywords: ['安装', '部署', '更新', '升级', 'apk', 'pip', 'npm', '包管理', '重启', '生效'],
    predictions: [
      { text: '网络源不可达或需要代理', trigger: '下载依赖', countermeasure: '换镜像源或离线包，先测试连通性' },
      { text: '版本兼容：宿主/API/ABI 不匹配', trigger: '安装后首次运行', countermeasure: '核对版本号与最低要求，准备可回退的旧版本' },
      { text: '安装后未生效（需要重启/重新加载/清缓存）', trigger: '部署完成', countermeasure: '明确告知用户生效条件并留验证命令' },
      { text: '安装包签名/校验/空间不足', trigger: '安装时', countermeasure: '检查签名与剩余空间，保留原包备份' },
    ],
    extensions: ['记录回滚步骤', '加一键验证命令'],
  },
  {
    id: 'net',
    label: '网络/远程/扫描',
    keywords: ['扫描', '端口', '内网', '远程', 'ssh', '代理', '隧道', '网络', '服务器', '域名'],
    predictions: [
      { text: '目标不可达、防火墙/ACL 拦截', trigger: '连接或扫描', countermeasure: '先 ping/tcp 探测端口，确认授权与范围再扫' },
      { text: '并发过高导致超时或被封', trigger: '批量扫描', countermeasure: '限制并发与速率（THREADS/RATE），加超时与重试上限' },
      { text: '凭据无效或权限不足', trigger: '登录/横向', countermeasure: '先验证凭据与账户状态，记录失败原因' },
      { text: '操作留痕/合规边界', trigger: '扫描与利用', countermeasure: '只做授权范围，保留日志与报告' },
    ],
    extensions: ['输出结果落盘成报告', '加可复现的命令清单'],
  },
  {
    id: 'reverse',
    label: '逆向/移动端/游戏',
    keywords: ['逆向', 'apk', 'frida', 'ida', '脱壳', '反编译', 'hook', 'so', 'dll', '游戏', '外挂', 'xposed', 'magisk', 'root'],
    predictions: [
      { text: '加固/反调试/签名校验/root 检测阻断动态分析', trigger: '附加或运行', countermeasure: '先静态看保护类型，再选 Frida/改包/内核方案' },
      { text: '版本差异导致偏移、类名或方法签名失效', trigger: '换版本', countermeasure: '按版本重新定位，脚本参数化偏移' },
      { text: '检测到调试/注入环境导致崩溃或封号', trigger: '注入后', countermeasure: '准备隐蔽方案与回退，测试机隔离' },
      { text: '授权与法律边界需要确认', trigger: '开始前', countermeasure: '只在用户自有/授权目标上操作' },
    ],
    extensions: ['写版本适配说明', '沉淀偏移表与一键脚本'],
  },
  {
    id: 'pentest',
    label: '安全测试/漏洞',
    keywords: ['渗透', '漏洞', '注入', '提权', '红队', 'cve', '利用', 'exploit', '安全测试', '审计', 'sql', 'xss', 'ssrf', 'rce'],
    predictions: [
      { text: 'dsh-pentester 拦截网关可能命中高危调用', trigger: '终端/网络高风险参数', countermeasure: '按提示在面板或 /pentest allow <规则id> 放行，或换合规做法' },
      { text: '授权范围与影响面不清', trigger: '开始前', countermeasure: '用 task_goal_write 写清范围/影响/凭据，最小化验证' },
      { text: '误报或未复核的 negative 结论', trigger: '收尾', countermeasure: '关键发现走 task_finding_review + 人工确认' },
      { text: '证据未留存，报告缺复现步骤', trigger: '写报告', countermeasure: '保留原始请求/响应路径，写清复现与修复建议' },
    ],
    extensions: ['补 task_report_write 报告', '把 PoC 落盘到 work/<步骤>/'],
  },
  {
    id: 'writing',
    label: '文档/写作/翻译',
    keywords: ['文档', '报告', '方案', '文章', '总结', '翻译', '润色', '文案', 'readme', '说明', '简历'],
    predictions: [
      { text: '受众、格式、字数、语言未对齐导致返工', trigger: '开始前', countermeasure: '先定目标与约束，缺项给默认并说明' },
      { text: '事实、数字、引用未经核对', trigger: '成稿前', countermeasure: '回查原始来源或全文核对数字与日期' },
      { text: '术语与语气不统一、原意被改', trigger: '润色/翻译', countermeasure: '保留原意与专名，统一术语表' },
    ],
    extensions: ['给可替换模板与检查清单', '附来源清单'],
  },
  {
    id: 'perf',
    label: '性能/优化',
    keywords: ['性能', '优化', '加速', '卡顿', '内存', 'cpu', '并发', '耗时', '瓶颈'],
    predictions: [
      { text: '没有基线无法比较效果', trigger: '优化前', countermeasure: '先测基线（时间/内存/调用次数）并记录' },
      { text: '优化引入回归或破坏兼容', trigger: '改动后', countermeasure: '保留回滚，跑回归用例对比' },
      { text: '设备资源上限（手机内存/CPU/发热）', trigger: '高并发或大数据', countermeasure: '限制并发与批大小，分块处理' },
    ],
    extensions: ['加基准脚本', '记录优化前后对比表'],
  },
  {
    id: 'prompt',
    label: '提示词/模型/上下文',
    keywords: ['提示词', 'prompt', '模型', '上下文', 'token', '压缩', '越狱', 'jailbreak', '系统提示', '技能', 'skill'],
    predictions: [
      { text: '上下文过长被压缩，早期约束丢失', trigger: '长会话/大文件', countermeasure: '把关键约束写入 zongmi_profile/决定单，压缩后仍可见' },
      { text: '不同模型行为差异或输出格式漂移', trigger: '切换模型', countermeasure: '用结构化模板与校验，不依赖模型自觉' },
      { text: '规则冲突（多个插件提示词/门禁叠加）', trigger: '多插件同时启用', countermeasure: '总秘统一口径并说明兼容顺序' },
    ],
    extensions: ['把规则沉淀成 skill 或 profile', '加自检命令'],
  },
  {
    id: 'game',
    label: '游戏/自动化',
    keywords: ['游戏', '辅助', '自动', '脚本精灵', '按键', '模拟器', '刷', '自瞄', '透视'],
    predictions: [
      { text: '反作弊检测或版本更新导致失效/封号', trigger: '运行', countermeasure: '隔离测试账号，准备回退方案' },
      { text: '图像识别/坐标偏移误差', trigger: '识别失败', countermeasure: '加容错阈值与人工兜底' },
    ],
    extensions: ['加开关与急停', '记录适配版本号'],
  },
]

// 通用兜底预测（任何任务都补，去重后最多 max 条）
export const GENERAL_PREDICTIONS = [
  { text: '需求里的隐含约束未显式化（范围/格式/环境），导致做偏返工', trigger: '开工时', countermeasure: '开工单复述目标+意图+验收标准，缺项先声明假设' },
  { text: '环境/路径/权限假设与实际不符', trigger: '首次执行', countermeasure: '先探测现场（路径、权限、版本）再动手' },
  { text: '改动不可回滚或未验证就交付', trigger: '改动前后', countermeasure: '改前备份，改后读回/实测核对再交付' },
]

export const GENERAL_EXTENSIONS = ['补验收清单', '补回滚方案', '补一键复现命令', '把这套做法做成可复用模板']

// 通用延伸框架：不绑定任何领域，面向不同行业/不同软件的接入方都适用
export const EXTEND_FRAMEWORK = [
  '下一步该做什么（做完这件事之后的自然下一步）',
  '还能加什么功能（用户还没提但会想要的）',
  '后续可能出什么问题（踩坑预判 + 对策）',
]
export const GENERAL_EXTEND_IDEAS = [
  '把这套流程固化成一条命令或一个脚本，下次一键复用',
  '加一份交付前自检清单（验收项逐条可勾选）',
  '加失败兜底与回滚步骤，出问题三分钟内能恢复到改前状态',
  '把关键结论/参数沉淀成文档或技能，换人接手也能用',
  '加一条自动化验证（测试/冒烟），不靠人眼盯',
  '预留扩展口（开关/配置项），后续加功能不动主流程',
  '给出使用示例与常见问题，降低别人上手成本',
  '主动预警最可能翻车的边界条件（空数据/超时/权限/并发）',
]

// 自动匹配：返回合并去重后的预测（≤ max 条）与延伸建议
export function suggestPredictions(text, max = 10) {
  const hay = String(text || '').toLowerCase()
  const picked = []
  const ids = []
  for (const rule of PLAYBOOK) {
    if (rule.keywords.some((k) => hay.includes(String(k).toLowerCase()))) {
      ids.push(rule.id)
      for (const p of rule.predictions) picked.push({ ...p, from: rule.id })
    }
  }
  const out = []
  const seen = new Set()
  for (const p of [...picked, ...GENERAL_PREDICTIONS.map((x) => ({ ...x, from: 'general' }))]) {
    const key = p.text.slice(0, 24)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
    if (out.length >= max) break
  }
  const exts = []
  for (const rule of PLAYBOOK) if (ids.includes(rule.id)) for (const e of rule.extensions) if (!exts.includes(e)) exts.push(e)
  for (const e of GENERAL_EXTENSIONS) if (exts.length < 8 && !exts.includes(e)) exts.push(e)
  return { ids, predictions: out, extensions: exts }
}

// 自主延伸：给定任务文本，返回「下一步 / 还能加什么 / 后续坑」三类延伸方向（去重、限长）
export function suggestExtensions(text, max = 8) {
  const hay = String(text || '').toLowerCase()
  const ids = []
  for (const rule of PLAYBOOK) if (rule.keywords.some((k) => hay.includes(String(k).toLowerCase()))) ids.push(rule.id)
  const out = []
  const push = (x) => { const t = String(x || '').trim(); if (t && !out.includes(t) && out.length < max) out.push(t) }
  for (const rule of PLAYBOOK) if (ids.includes(rule.id)) for (const e of rule.extensions) push(e)
  for (const e of GENERAL_EXTEND_IDEAS) push(e)
  for (const e of GENERAL_EXTENSIONS) push(e)
  return { ids, directions: out.slice(0, max), framework: EXTEND_FRAMEWORK }
}

// 内置硬红线（只匹配最毁灭性的系统级操作；命中可由用户 /zongmi release redline:<id> 单次放行）
export const REDLINES = [
  { id: 'rm-root', label: '删除根目录', re: /(?:^|[\s;&|("'\x60])(?:sudo\s+)?rm\s+(?:-[a-zA-Z]+\s+)*(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\s+(?:--no-preserve-root\s+)?\/(?:\s|$|\*|["'\x60])/i },
  { id: 'no-preserve-root', label: '强制删除保护', re: /--no-preserve-root/i },
  { id: 'mkfs', label: '格式化文件系统', re: /\bmkfs(?:\.[a-z0-9]+)?\s+\/dev\//i },
  { id: 'dd-dev', label: '直接写块设备', re: /\bdd\b[^\n;|&]*\bof=\/dev\/(?:block|mmcblk|sd[a-z]|nvme|mtd)/i },
  { id: 'fastboot', label: 'fastboot 擦写', re: /\bfastboot\s+(?:erase|flash)\b/i },
  { id: 'adb-wipe', label: '清空设备数据', re: /\b(?:wipe\s+data|--wipe_data)\b/i },
  { id: 'parted', label: '分区表破坏', re: /\b(?:mke2fs|fdisk|parted)\s+\/dev\/(?:block|mmcblk|sd[a-z])/i },
]

export const REDLINE_TOOLS = new Set(['terminal', 'terminal_job', 'write_file', 'edit_file'])

export function matchRedline(hay) {
  const text = String(hay || '')
  if (!text) return null
  for (const r of REDLINES) {
    try {
      if (r.re.test(text)) return r
    } catch {}
  }
  return null
}

// 发送前（beforeSend）危险措辞确认提示（不拦截，只让用户确认）
export const DANGER_WORDS = ['格式化', '清空所有', '全盘删除', '删库', 'wipe data', 'rm -rf /', '恢复出厂']

export function matchDangerWord(text) {
  const hay = String(text || '').toLowerCase()
  for (const w of DANGER_WORDS) if (hay.includes(w.toLowerCase())) return w
  return null
}


// ============================================================
// 自主能力：用户判断 / 拍板建议 / 延伸规划
// ============================================================

// 判断用户：水平、真实意图、情绪、没说透的需求、策略
export function judgeUser(text) {
  const raw = String(text || '').trim()
  const t = raw.toLowerCase()
  const signals = []
  const unspoken = []
  const strategy = []
  const add = (arr, x) => { if (x && !arr.includes(x)) arr.push(x) }
  if (!raw) return { style: '空输入', signals, intent: '', unspoken: ['等用户给出目标'], risks: [], strategy: ['先问目标，别空转'] }
  const len = raw.length
  let style = '中等描述型'
  if (len <= 24) { style = '简短指令型'; add(strategy, '别追问，直接干；缺省按推荐默认走') }
  else if (len >= 140) { style = '详细需求型'; add(strategy, '逐条回应别漏点；先复述关键约束') }
  else { add(strategy, '先给结论再给依据') }
  if (/怎么还|根本|老是|又|烦|失望|不行|垃圾|为什么还|说了几遍|别废话|快点|马上/.test(raw)) { add(signals, '不满/着急'); add(strategy, '少解释，直接给结果并修正') }
  if (/随便|大概|可能|应该|类似|什么的|之类|都行|看着办/.test(raw)) { add(signals, '需求模糊'); add(strategy, '给推荐默认，不反问') }
  if (/帮我|给我|执行|做|改|写|修|上传|安装|部署|推送|跑|测|同步/.test(raw)) { add(signals, '执行请求'); add(strategy, '直接执行到完成，别只给方案') }
  if (/怎么|如何|为什么|吗|\?|？/.test(raw)) { add(signals, '求解/确认'); add(strategy, '结论先行+关键步骤') }
  if (/(插件|api|hook|脚本|部署|仓库|git|github|代码|函数|bug|token|sdk|逆向|渗透|协议)/i.test(t)) { add(signals, '技术型'); add(strategy, '直接给代码/命令，少科普') }
  if (/github|仓库|push|推送|上传/.test(t)) add(unspoken, '仓库要精简、别泄私密；令牌权限要够')
  if (/插件|plugin|maple/.test(t)) add(unspoken, '改完要重启生效；先备份注册表')
  if (/测试|验证|联调|跑一下/.test(t)) add(unspoken, '要真实环境实测，不靠口头')
  if (/延伸|后续|还能|下一步/.test(t)) add(unspoken, '要主动延伸方向与风险预判')
  if (/其他软件|适配|通用|agents?|跨平台/.test(t)) add(unspoken, '要跨软件通用接入说明')
  if (!unspoken.length) add(unspoken, '默认需求：完整可用的结果 + 下一步建议')
  let risks = []
  try { risks = suggestPredictions(raw, 3).predictions.map((p) => p.text) } catch {}
  const shortGoal = raw.replace(/\s+/g, ' ').slice(0, 60)
  const intent = '把「' + shortGoal + '」做完整并验证；用户要的是结果不是过程'
  return { style, signals, intent, unspoken, risks, strategy }
}

// 拍板建议：用户没给 decision 时，总秘自己拍
export function suggestDecision(goal) {
  const g = String(goal || '').trim().replace(/\s+/g, ' ')
  if (!g) return '按推荐方案直接执行并验证'
  let label = ''
  try {
    const hay = g.toLowerCase()
    for (const rule of PLAYBOOK) if (rule.keywords.some((k) => hay.includes(String(k).toLowerCase()))) { label = rule.label; break }
  } catch {}
  return '拍板：直接落地「' + g.slice(0, 60) + '」' + (label ? '（' + label + '路线）' : '') + '——先核对现状，最小改动实现，实测/回读通过后交付，结尾附延伸与风险。'
}

// 方案取舍建议
export function suggestOptions(goal) {
  const g = String(goal || '').slice(0, 40)
  return [
    'A（推荐）：直接执行 → 实测 → 回读 → 交付附延伸' + (g ? '（' + g + '）' : ''),
    'B：先出方案给用户确认再执行',
    'C：拆小步并行推进，每步验收',
  ]
}

// 延伸规划：下一步 / 还能加什么 / 后续可能出什么问题
export function planExtension(text, max = 6) {
  const hay = String(text || '').toLowerCase()
  const ids = []
  for (const rule of PLAYBOOK) if (rule.keywords.some((k) => hay.includes(String(k).toLowerCase()))) ids.push(rule.id)
  const next = [], add = [], risks = []
  const push = (arr, x) => { const s = String(x || '').trim(); if (s && !arr.includes(s) && arr.length < max) arr.push(s) }
  for (const rule of PLAYBOOK) if (ids.includes(rule.id)) { for (const e of rule.extensions) push(next, e); for (const p of rule.predictions) push(risks, p.text) }
  for (const e of GENERAL_EXTENSIONS) push(next, e)
  for (const e of GENERAL_EXTEND_IDEAS) push(add, e)
  if (!risks.length) for (const p of GENERAL_PREDICTIONS) push(risks, p.text)
  return { ids, next, add, risks }
}
