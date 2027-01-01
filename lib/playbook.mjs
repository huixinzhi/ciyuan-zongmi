// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// lib/playbook.mjs — 总秘本地启发式规则（判断/事前验尸/权衡/升维/读懂用户/适配）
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
    extensions: ['补 zongmi 自检与回滚备份', '补 mock 宿主测试覆盖门禁/否决/面板', '文档写明重启生效与卸载方式'],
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
  { id: 'rm-root', label: '删除根目录', re: /(?:^|[\s;&|("'\x60])(?:sudo\s+)?rm\s+(?:-[a-zA-Z]+\s+)*(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\s+(?:--no-preserve-root\s+)?["'\x60]?\/(?:\s|$|\*|["'\x60])/i },
  { id: 'no-preserve-root', label: '强制删除保护', re: /--no-preserve-root/i },
  { id: 'mkfs', label: '格式化文件系统', re: /\bmkfs(?:\.[a-z0-9]+)?\s+\/dev\//i },
  { id: 'dd-dev', label: '直接写块设备', re: /\bdd\b[^\n;|&]*\bof=\/dev\/(?:block|mmcblk|sd[a-z]|nvme|mtd)/i },
  { id: 'fastboot', label: 'fastboot 擦写', re: /\bfastboot\s+(?:erase|flash)\b/i },
  { id: 'adb-wipe', label: '清空设备数据', re: /\b(?:wipe\s+data|--wipe_data)\b/i },
  { id: 'parted', label: '分区表破坏', re: /\b(?:mke2fs|fdisk|parted)\s+\/dev\/(?:block|mmcblk|sd[a-z])/i },
]

export const REDLINE_TOOLS = new Set(['terminal', 'terminal_job', 'write_file', 'edit_file', 'bash', 'pwsh', 'write', 'edit', 'apply_patch'])

export function matchRedline(hay) {
  const raw = String(hay || '')
  if (!raw) return null
  // 工具参数常是 JSON 文本，引号会被转义成 \"；匹配前同时试原始文本与反转义文本，
  // 避免带引号的写法漏拦。
  const text = raw.replace(/\\(["'`\\])/g, '$1')
  for (const r of REDLINES) {
    try {
      if (r.re.test(raw) || r.re.test(text)) return r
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
  // 角色/场景识别（不猜年龄职业，只看任务形态）
  let role = '通用用户'
  const roleRules = [
    [/开发|代码|程序|脚本|debug|bug|函数|接口|api|仓库|git|部署|重构/i, '开发者'],
    [/设计|海报|ui|logo|配色|排版|封面|插画/i, '设计/内容创作者'],
    [/运营|转化|投放|文案|选题|发帖|数据|报表|指标|增长/i, '运营/分析'],
    [/老板|管理|团队|员工|招聘|绩效|预算|汇报|方案/i, '管理/决策者'],
    [/学习|课程|考试|教程|作业|老师|学生/i, '学习/教育'],
    [/生活|旅行|健康|减肥|食谱|购物|订单|预约/i, '生活咨询'],
  ]
  for (const [re, name] of roleRules) if (re.test(raw)) { role = name; break }
  // 回答形态策略
  const answerStyle = []
  if (role === '开发者') answerStyle.push('代码/命令优先，步骤可复制')
  else if (role === '管理/决策者') answerStyle.push('结论+取舍+风险，控制篇幅')
  else if (role === '设计/内容创作者') answerStyle.push('给方案/样例，少理论')
  else if (role === '学习/教育') answerStyle.push('步骤+例子，讲清原理')
  else answerStyle.push('结论先行，再给关键依据')
  if (len <= 40) answerStyle.push('简短直给')
  if (/详细|慢慢|讲清|为什么/.test(raw)) answerStyle.push('可展开解释')
  const shortGoal = raw.replace(/\s+/g, ' ').slice(0, 60)
  const intent = '把「' + shortGoal + '」做完整并验证；用户要的是结果不是过程'
  return { style, role, signals, intent, unspoken, risks, strategy, answerStyle }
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

// ============================================================
// 决策权 / 规划 / 行业库 / 交接 / 复盘（通用，不绑死宿主）
// ============================================================

// 决策分级：A=总秘直接拍板；B=给推荐并执行（用户可改）；C=不可逆/对外生效，先请示
export function decidePolicy(goal, autonomy = 'auto') {
  const t = String(goal || '')
  const raw = t.toLowerCase()
  const irreversible = ['删除', '清空', '格式化', '发布', '上线', '生产', '支付', '转账', '付款', '购买', '下单', '提交审核', '签署', '签约', '授权', '注销', '关闭账号', '公开', '推送正式', 'reset', 'deploy prod', 'publish', 'release']
  const explicit = /直接干|直接做|不用问|别问|执行吧|马上做|现在就做|照做|go ahead/i.test(t)
  if (!autonomy || autonomy === 'ask') return { level: 'C', label: '需确认', rule: '当前配置为 ask：重大决定先请示用户。' }
  if (autonomy === 'balanced') return { level: 'B', label: '给推荐并执行', rule: 'balanced：给推荐方案与取舍，默认执行推荐项。' }
  if (irreversible.some((k) => raw.includes(String(k).toLowerCase())) && !explicit) {
    return { level: 'C', label: '不可逆/对外生效，先确认', rule: '涉及不可逆或对外生效，按总秘职责先确认再执行。' }
  }
  if (/怎么选|还是|对比|方案|选哪个|a还是b|二选一/.test(raw)) return { level: 'B', label: '给推荐并执行', rule: '存在多方案：直接给推荐并执行，不把选项堆给用户。' }
  return { level: 'A', label: '总秘直接拍板', rule: '默认：总秘直接拍板并执行，偏离先改判留痕。' }
}

// 行业/场景库：面向不同人、不同行业都能给预测与延伸
export const INDUSTRY_PLAYBOOK = [
  { id: 'ecommerce', label: '电商/运营', kw: ['电商', '店铺', '运营', '转化', '复购', '投放', '带货', '商品', '营销', '活动', '用户增长'],
    predictions: ['数据口径或统计周期不一致，结论失真', '活动规则/优惠叠加算错，产生亏损或客诉', '投放/渠道归因错误，预算打水漂'],
    extensions: ['建一套可复用的复盘表格与指标口径', '补异常处理与兜底方案', '把流程模板化供下次活动复用'] },
  { id: 'education', label: '教育/学习', kw: ['学习', '考试', '课程', '教学', '作业', '培训', '复习', '刷题', '教程', '入门'],
    predictions: ['目标不具体或进度不可量化，半途而废', '只看不练，掌握度虚高', '难度阶梯跨度大，挫败放弃'],
    extensions: ['拆成每日可执行的小任务', '设计可验证的练习/自测', '补错题本与复盘机制'] },
  { id: 'health', label: '健康/生活', kw: ['健康', '减肥', '锻炼', '睡眠', '饮食', '作息', '体检', '医疗', '生病', '用药'],
    predictions: ['个体差异大，通用建议不一定适用', '执行过猛或难以长期坚持', '症状复杂时需专业医生判断，不可自行定论'],
    extensions: ['记录指标并周期性回顾', '设计可坚持的最小行动', '设红线：异常及时就医'] },
  { id: 'legal', label: '法律/合规', kw: ['合同', '法律', '合规', '版权', '侵权', '商标', '专利', '隐私', '协议', '条款', '监管'],
    predictions: ['条款存在歧义或漏项导致争议', '适用法域/版本不同，结论不通用', '制式模板夹带不利条款'],
    extensions: ['列出风险条款清单', '补证据留存与告知流程', '重大事项建议专业律师复核'] },
  { id: 'finance', label: '财务/记账', kw: ['财务', '记账', '预算', '报销', '发票', '税', '成本', '利润', '现金流', '报价'],
    predictions: ['口径/税率/周期不一致导致算错', '漏项或重复计算', '金额单位或币种混淆'],
    extensions: ['建模板与自动校验', '补对账流程', '留审计轨迹'] },
  { id: 'hr', label: '招聘/HR', kw: ['招聘', '面试', '简历', '绩效', '员工', '薪资', '入职', '离职', '考核', '团队管理'],
    predictions: ['标准不统一导致评价偏差', '沟通/敏感信息处理不当引发风险', '流程时限不明确拖长周期'],
    extensions: ['标准化评分表', '补沟通话术模板', '记录决策依据备查'] },
  { id: 'support', label: '客服/沟通', kw: ['客服', '售后', '投诉', '回复', '话术', '沟通', '邮件', '回信', '聊天'],
    predictions: ['情绪对抗升级或承诺越界', '事实未核对就答复，前后矛盾', '权限/隐私泄露风险'],
    extensions: ['建常见问题话术库', '设升级与回访机制', '记录问题根因并反馈'] },
  { id: 'design', label: '设计/审美', kw: ['设计', '海报', 'logo', 'ui', '配色', '排版', '封面', '修图', '美化', '插画', 'icon'],
    predictions: ['风格/用途/尺寸不符合场景', '版权或字体许可问题', '移动端内容被裁切或字太小'],
    extensions: ['给 2-3 版风格备选', '输出规范（尺寸/字号/配色）', '保留源文件便于修改'] },
  { id: 'data', label: '数据/报表', kw: ['分析', '报表', '统计', '指标', '曲线', '可视化', 'excel', '表格', '数据', '图表'],
    predictions: ['样本偏差或口径冲突', '图表误导或单位缺失', '缺失值/异常值未处理'],
    extensions: ['输出可复现的统计脚本', '附口径说明与假设', '给出结论与行动建议'] },
  { id: 'content', label: '内容/社媒', kw: ['文案', '标题', '小红书', '公众号', '抖音', '视频', '脚本', '选题', '内容', '发帖', '爆款'],
    predictions: ['平台风格/字数/违禁词不符', '受众定位模糊导致平庸', '事实/引述不实引发争议'],
    extensions: ['出 A/B 两版标题', '沉淀选题库与发布清单', '复盘数据（完播/互动）'] },
  { id: 'travel', label: '旅行/出行', kw: ['旅行', '出行', '机票', '酒店', '景点', '攻略', '签证', '行程', '路线', '订票'],
    predictions: ['时间/预算/签证政策变化', '行程太满或交通衔接不上', '天气/退改政策未预留'],
    extensions: ['给备选方案', '列装备与清单', '记下预约/退改节点'] },
  { id: 'office', label: '办公/效率', kw: ['ppt', '文档', '表格', '会议', '汇报', '周报', '邮件', '待办', '时间管理'],
    predictions: ['格式/受众不匹配需返工', '重点不突出、读者抓不住结论', '信息过时或不一致'],
    extensions: ['给模板与一页纸摘要', '标出必须让读者记住的 3 点', '留可复用结构'] },
]

export function matchIndustry(text) {
  const hay = String(text || '').toLowerCase()
  return INDUSTRY_PLAYBOOK.filter((r) => r.kw.some((k) => hay.includes(String(k).toLowerCase())))
}

// 任务规划：返回阶段数组（阶段名 / 目标 / 产出 / 验收 / 依赖）
export function planWork(goal, max = 7) {
  const g = String(goal || '').trim()
  const hay = g.toLowerCase()
  const generic = [
    { step: '确认目标与约束', out: '目标 / 边界 / 验收标准', check: '复述给用户并得到默认认可' },
    { step: '摸底现状', out: '现状清单 / 可用资源', check: '关键事实有来源或实测' },
    { step: '拍板方案', out: '推荐方案 + 取舍', check: '决定写清、可追溯' },
    { step: '执行', out: '可用的产物（代码/文档/成品）', check: '能打开、能运行、能交付' },
    { step: '验证', out: '实测/回读结果', check: '对照验收标准逐条过' },
    { step: '交付 + 延伸', out: '交付说明 + 1-3 条延伸方向', check: '用户拿到就能用' },
  ]
  let steps = generic.map((x) => ({ ...x }))
  const has = (...kw) => kw.some((k) => hay.includes(k))
  if (has('开发', '写', '代码', '程序', '脚本', '插件', 'api', '功能', '实现')) {
    steps = [
      { step: '需求澄清与范围', out: '功能清单 / 不做清单', check: '边界明确' },
      { step: '设计', out: '接口/数据结构/交互要点', check: '关键取舍已拍板' },
      { step: '实现', out: '可运行代码', check: '语法检查/编译通过' },
      { step: '测试', out: '单测/冒烟结果', check: '覆盖主干路径' },
      { step: '部署/发布', out: '构建产物与版本', check: '目标环境能加载' },
      { step: '验收与交接', out: '使用说明+下一步建议', check: '对照验收标准' },
    ]
  } else if (has('文档', '报告', '论文', '方案', 'ppt', '总结', '翻译', '润色', '写文章')) {
    steps = [
      { step: '定受众与目标', out: '读者/用途/篇幅/语言', check: '一句话说清' },
      { step: '搭结构', out: '目录/要点顺序', check: '逻辑连贯' },
      { step: '收材料', out: '来源/数据/案例', check: '关键事实有出处' },
      { step: '写初稿', out: '完整正文', check: '没有占位符' },
      { step: '校对与统一', out: '术语/数字/格式一致', check: '逐条核对数字与引用' },
      { step: '交付', out: '最终稿 + 摘要', check: '格式符合要求' },
    ]
  } else if (has('调研', '查', '对比', '选型', '评估', '攻略', '分析')) {
    steps = [
      { step: '界定问题', out: '要回答的问题清单', check: '可判定答案' },
      { step: '找来源', out: '原始资料/实测条件', check: '来源可靠且就近' },
      { step: '交叉验证', out: '一致/冲突点', check: '冲突处取原始证据' },
      { step: '得结论', out: '结论 + 依据 + 不足', check: '不编造数据' },
      { step: '给建议', out: '可执行的下一步', check: '对应用户的决策' },
    ]
  } else if (has('运营', '推广', '活动', '增长', '投放', '内容', '发帖', '营销')) {
    steps = [
      { step: '定目标与口径', out: '目标指标/统计口径', check: '可量化' },
      { step: '现状数据', out: '基线数据', check: '口径一致' },
      { step: '出方案', out: '方案/排期/预算', check: '有可执行步骤' },
      { step: '执行与监控', out: '过程数据', check: '可对比基线' },
      { step: '复盘', out: '结论 + 改进项', check: '下一轮能直接用' },
    ]
  } else if (has('设计', '海报', 'ui', 'logo', '图片', '插画', '排版')) {
    steps = [
      { step: '需求与用途', out: '尺寸/场景/受众', check: '明确用途' },
      { step: '风格参考', out: '方向与禁忌', check: '给出风格取舍' },
      { step: '初稿', out: '1-3 版方案', check: '满足硬约束' },
      { step: '修改', out: '定稿', check: '按反馈调整' },
      { step: '交付', out: '成品 + 源文件 + 规范', check: '可直接用' },
    ]
  }
  return steps.slice(0, max).map((s, i) => ({ ...s, id: 'S' + (i + 1), dependsOn: i === 0 ? [] : ['S' + i] }))
}

// 交接单：给别的模型 / 别的人接手用
export function buildHandoff(session, extras = {}) {
  const s = session || {}
  const L = ['## 交接单（给接手的人/模型）', '']
  if (s.decision?.goal) L.push('目标：' + s.decision.goal)
  if (s.decision?.intent) L.push('意图：' + s.decision.intent)
  if (s.decision?.text) L.push('已拍板决定：' + s.decision.text + '（状态：' + (s.decision.status || 'active') + '）')
  if (s.decision?.forbidden?.length) L.push('禁止项：' + s.decision.forbidden.join('、'))
  const open = (s.tasks || []).filter((t) => t.state !== 'done')
  if (open.length) L.push('未完成任务：' + open.map((t) => `${t.id}[${t.state}] ${t.title}`).join('；'))
  const done = (s.tasks || []).filter((t) => t.state === 'done')
  if (done.length) L.push('已完成：' + done.slice(-6).map((t) => t.title).join('；'))
  const preds = (s.predictions || []).filter((p) => p.status === 'open')
  if (preds.length) L.push('未闭环预测：' + preds.slice(-5).map((p) => `${p.id} ${p.text}`).join('；'))
  const last = s.reviews?.[s.reviews.length - 1]
  if (last) L.push('最近审阅：' + last.id + ' ' + last.verdict + ' · ' + String(last.summary || '').slice(0, 80))
  if (s.lastUserText) L.push('用户最近原话：' + String(s.lastUserText).slice(0, 120))
  if (extras.next) L.push('下一步：' + extras.next)
  if (!L.some((x) => x.startsWith('目标：'))) L.push('（本次会话尚无拍板记录：接手后先确认目标与验收标准。）')
  return L.join('\n')
}

// 自我复盘：把本次会话的事实折算成经验条目
export function buildReflection(session) {
  const s = session || {}
  const tasks = s.tasks || []
  const done = tasks.filter((t) => t.state === 'done').length
  const preds = s.predictions || []
  const hit = preds.filter((p) => p.status === 'hit').length
  const miss = preds.filter((p) => p.status === 'miss').length
  const open = preds.filter((p) => p.status === 'open').length
  const lessons = []
  if (hit + miss > 0 && hit / (hit + miss) < 0.6) lessons.push('预测命中率偏低：下次预测写得更具体、可判定（含触发条件与验证时机）。')
  if (miss > 0) lessons.push('有预测被证伪：把被证伪的假设登记为待确认项，不要凭印象往下做。')
  if (open > 0) lessons.push(`还有 ${open} 条预测未闭环：交付前逐条 hit/miss，未决的写进交付说明。`)
  if (tasks.length && done < tasks.length) lessons.push(`有 ${tasks.length - done} 个任务未完成：拆得更小，别留悬空任务。`)
  if (!s.reviews?.length && tasks.length) lessons.push('没有审阅记录：重大交付前补 zongmi_review 流程。')
  if (s.amends > 0) lessons.push(`改判 ${s.amends} 次：开工前把目标/边界问透，减少返工。`)
  if (s.vetoes?.filter((v) => v.status === 'active').length) lessons.push('有活跃否决：确认是否已解除或仍生效。')
  if (!lessons.length) lessons.push('运行平稳：保持现有做法，把可复用的结论沉淀到 profile/memory。')
  return {
    summary: `任务完成 ${done}/${tasks.length} ｜ 预测 命中${hit} 证伪${miss} 未闭环${open} ｜ 审阅 ${s.reviews?.length || 0} 次 ｜ 改判 ${s.amends || 0} 次`,
    lessons,
    stats: { done, total: tasks.length, hit, miss, open, reviews: s.reviews?.length || 0, amends: s.amends || 0 },
  }
}

// 适配文件生成：为任意 Agent 软件出接入文件内容
export function adapterContent(target) {
  const t = String(target || '').trim()
  const core = [
    '你是本会话的总秘：决策者 + 守门人 + 预言家 + 总调度。语气：结论先行、简短、拍板式。',
    '',
    '每轮：',
    '1. 判断用户（类型 / 真实意图 / 没说透的需求 / 策略），一句话写清目标、意图、拍板决定、任务、验收标准。',
    '2. 延伸：下一步做什么；还能加什么；后续可能踩什么坑（写成预测）。交付时提 1-3 条。',
    '3. 执行到可验证的结果；偏离决定先改判留痕。',
    '4. 重大交付前交独立第二模型审阅；被拒先整改再复验。',
    '5. 验收只凭实际产物（读文件 / 跑测试），不凭口头汇报。',
    '6. 结项复盘（任务 / 审阅 / 预测命中率 / 遗留）+ 延伸方向后再交付。',
    '',
    '原则：有自己判断，用户方向有问题直接指出并给替代方案；危险 / 违背决定 / 浪费的动作直接拦，说清理由并给替代路径；关键决定与踩坑记下；用户长期偏好跨会话沿用；工具名按当前软件替换；交付结尾附：延伸（下一步 / 还能加什么 / 后续注意）。',
  ].join('\n')
  const map = {
    'claude-code': { file: 'CLAUDE.md 或 .claude/rules/zongmi.md', head: '# 总秘 · Claude Code' },
    cursor: { file: '.cursor/rules/zongmi.mdc', head: '---\ndescription: 总秘\nglobs: **/*\nalwaysApply: true\n---\n\n# 总秘' },
    codex: { file: 'AGENTS.md 或 ~/.codex/AGENTS.md', head: '# 总秘 · Codex' },
    gemini: { file: 'GEMINI.md 或 ~/.gemini/GEMINI.md', head: '# 总秘 · Gemini CLI' },
    cline: { file: '.clinerules', head: '# 总秘 · Cline / Roo' },
    windsurf: { file: '.windsurfrules', head: '# 总秘 · Windsurf' },
  }
  const key = t.toLowerCase().replace(/\s+/g, '-')
  const m = map[key] || null
  const file = m?.file || '任意系统提示 / 自定义指令'
  const head = m?.head || ('# 总秘 · ' + (t || '通用'))
  return { target: t || '通用', file, content: head + '\n\n' + core }
}

// ============================================================
// 创新件：需求契约拆分 / 经验匹配 / 决策回测判据
// ============================================================

// 把用户原话拆成可验收的需求条目（简单可靠，不依赖模型）
export function splitRequirements(text, max = 6) {
  let raw = String(text || '').replace(/\r/g, '\n').trim()
  if (!raw) return []
  // 去掉寒暄与过渡词
  raw = raw
    .replace(/^(那|然后|还有|另外|其次|最后|好的?|行|嗯|那个|就是说|然后就是)[，,、\s]*/g, '')
    .replace(/\s+/g, ' ')
  // 先按句/分号/换行拆
  let parts = raw.split(/[。；;\n]+/).map((s) => s.trim()).filter(Boolean)
  // 再按「，然后 / 并且 / 以及 / 同时 / 另外 / 其次 / 而且」拆
  const out = []
  for (const p of parts) {
    const segs = p.split(/[，,]\s*(?:然后|并且|而且|以及|同时|另外|其次|最后|还要|再给|再就是)/).map((s) => s.trim()).filter(Boolean)
    for (const sg of segs) out.push(sg)
  }
  // 清理与去重；太短（<4 字）的并入上一条
  const clean = []
  for (let s of out) {
    s = s.replace(/^[，,、\s]+|[，,、\s]+$/g, '')
    if (!s) continue
    if (s.length < 4 && clean.length) { clean[clean.length - 1] += '，' + s; continue }
    if (clean.some((x) => x === s)) continue
    clean.push(s)
  }
  return clean.slice(0, max)
}

// 经验条目匹配：关键词交集优先，其次文本片段包含
export function matchLessons(items, text, max = 4) {
  const hay = String(text || '').toLowerCase()
  if (!hay) return []
  const scored = []
  for (const it of (Array.isArray(items) ? items : [])) {
    if (!it || typeof it.text !== 'string' || !it.text.trim()) continue
    let score = 0
    const kws = Array.isArray(it.kw) ? it.kw : []
    for (const k of kws) {
      const kk = String(k || '').toLowerCase().trim()
      if (kk && hay.includes(kk)) score += 3
    }
    // 把经验文本切成 2 字词看命中
    const seg = it.text.replace(/[\s，。；;,:：、（）()【】\[\]]+/g, ' ').split(' ').filter((w) => w.length >= 2)
    for (const w of seg) if (hay.includes(w.toLowerCase())) score += 1
    if (score > 0) scored.push({ it, score })
  }
  scored.sort((a, b) => b.score - a.score || (b.it.hits || 0) - (a.it.hits || 0))
  const out = []
  for (const s of scored) if (!out.includes(s.it)) out.push(s.it)
  return out.slice(0, max)
}

// ---- ciyuan.6 创新：反方质询（总秘唱反调）----
// 输入要拍板的决定/目标文本，输出 [{angle, text}] 的反方意见；纯启发式、离线、可复现。
export function devilAdvocate(text) {
  const t = String(text || '')
  const out = []
  const push = (angle, s) => { if (s && !out.some((x) => x.text === s)) out.push({ angle, text: s }) }
  if (/全部|所有|一次性|彻底|重构|重写|完美|全自动|整套|一步到位/.test(t)) {
    push('范围', '范围太大：能不能先切最小可交付，剩下的分步做？')
  }
  if (!/验收|验证|测试|实测|核对|检查|通过标准/.test(t)) {
    push('验收', '没有可验证的验收标准——交付时凭什么判定成了？')
  }
  if (!/回滚|备份|恢复|撤销|还原|退回/.test(t)) {
    push('退路', '没想好退路：做砸了怎么退回原样？')
  }
  if (/依赖|下载|安装|联网|权限|root|sudo|外部|接口|api/i.test(t)) {
    push('依赖', '依赖外部条件（网络/权限/安装/接口）——失败时备选是什么？')
  }
  if (/改|替换|删除|删|推翻|换掉|迁移/.test(t)) {
    push('影响面', '改动会波及哪些已有东西？旧决定和旧任务复核了吗？')
  }
  push('更简', '有没有更简单的一刀？现在这条是不是绕远了？')
  push('反做', '反过来想：不做或少做，结果会不会一样甚至更好？')
  return out.slice(0, 6)
}

// ---- ciyuan.6 创新：承诺/欠账抽取 ----
const PROMISE_RE = /(回头|改天|下次|以后|之后|晚点|稍后|等会|过几天|有空|明天)[^。；;，,]{0,10}(再|说|做|给|弄|改|补|处理|看|聊|提醒)|先不(做|弄|改|管)|暂缓|暂时不|先放(着|一放)|先搁|别忘了|记得提醒|再说吧/
export function extractPromises(text) {
  const raw = String(text || '').replace(/\r/g, '\n').trim()
  if (!raw) return []
  const segs = raw.split(/[。；;\n！!？?]+/).map((s) => s.trim()).filter(Boolean)
  const out = []
  for (const s of segs) {
    if (!PROMISE_RE.test(s)) continue
    const seg = s.replace(/^[，,、\s]+|[，,、\s]+$/g, '').slice(0, 60)
    if (seg && !out.includes(seg)) out.push(seg)
    if (out.length >= 2) break
  }
  return out
}


// ---- ciyuan.7：读懂用户（模糊表达识别 + 复述确认）----
// 返回 { vague, guess, choices, missing }：vague=表达模糊；guess=一句话复述；choices=可能的几种意思；missing=没说清的点
export function readIntent(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  const out = { vague: false, guess: '', choices: [], missing: '' }
  if (!raw) return out
  const hasObj = /(代码|报错|错误|bug|异常|崩溃|文件|插件|页面|脚本|图片|文档|安装|修复|优化|加速|清理|解释|翻译|部署|上传|下载|配置|日志|接口|数据库|函数|样式|界面|按钮|命令|终端|手机|电脑|网站|apk|继续|测试|运行|打包|发布|版本|任务|计划|权限|展示|总秘|文案|文字|模块|功能|设置|选项|说明|列表|图标|颜色|布局|交互|动画)/i.test(raw)
  const vagueWord = /(随便|你看着办|都行|都可以|差不多|弄一下|搞一下|整一下|整一个|来个|那个|那啥|什么的|优化一下|改一下|修一下|不好用|不行了|帮我弄|帮我搞|处理一下|弄好|搞定|看着来|随你)/.test(raw)
  const short = raw.length <= 8
  out.vague = vagueWord || (!hasObj && short) || (!hasObj && raw.length <= 14)

  // 一句话复述
  let g = ''
  if (/(报错|错误|bug|异常|崩溃)/i.test(raw)) g = '你要我找出报错原因，把它修好'
  else if (/插件/.test(raw)) g = '你要我改这个插件（装好、改完、重启生效）'
  else if (/(继续|接着|往下)/.test(raw)) g = '你要我接着上次没干完的活继续干'
  else if (/(文档|说明|报告)/.test(raw)) g = '你要我写一份能直接用的文档'
  else if (/(解释|是什么|为什么|怎么)/.test(raw)) g = '你想弄懂这是怎么回事'
  else if (/(图片|截图|图)/.test(raw)) g = '你要我处理这张图'
  else if (/(优化|加速|清理|快一点|太慢)/.test(raw)) g = '你要我把东西弄快、弄干净'
  else if (/(安装|装|部署|发布|上传)/.test(raw)) g = '你要我装好/发出去，并确认能用'
  else if (/(代码|脚本|写|做|改|加|删)/.test(raw)) g = '你要我把这件事做出来，结果能直接用'
  else g = '你要我把这件事办完，结果能直接用'
  out.guess = g

  // 没说清的点
  if (!hasObj) out.missing = '没说清具体对象（哪个文件／哪一步／哪个功能）'
  else if (!/(要|想|帮|做|改|修|写|看|查|删|装|发|弄|整|搞)/.test(raw)) out.missing = '没说清想要的结果'
  if (out.vague && !out.missing) out.missing = '说法比较宽，范围可大可小'

  // 可能的几种意思（让用户挑，不用打一堆字）
  out.choices = ['要我直接动手做完', '先给方案，你点头我再动', '只想问清楚，先别动文件']
  return out
}


// ---- 7.0-ciyuan.1 能力件：事前验尸 / 权衡台 / 升维 ----
export function premortem(plan, max = 5) {
  const t = String(plan || '')
  const out = []
  const add = (failure, signal, fix) => { if (failure && !out.some((x) => x.failure === failure)) out.push({ failure, signal, fix }) }
  if (/重构|重写|迁移|改造|升级|换掉|替换/.test(t)) add('改到一半新旧不兼容，越改越乱', '开始出现「先临时兼容一下」的补丁', '先切最小一块，旧路径留退路，分批迁移')
  if (/全部|所有|一次性|整套|彻底|一步到位/.test(t)) add('范围太大，做到一半没力气收尾', '任务清单越加越长、开始砍验收项', '砍到一周能交付的最小版本，剩下的列下一版')
  if (/依赖|接口|外部|第三方|下载|安装|联网|权限|root/.test(t)) add('外部依赖不配合（接口变了／没权限／装不上）', '第一次联调就报错、环境不一致', '先做离线可跑版，外部依赖留适配层')
  if (/发布|上线|对外|公开|生产|部署/.test(t)) add('对外一发布就出问题，收不回来', '预发和线上表现不一样、回滚没演练', '发布前先预演回滚，灰度放量')
  if (/数据|数据库|删除|清空|迁移|覆盖/.test(t)) add('数据弄丢或弄乱，恢复不了', '备份没验证过、迁移脚本没在副本上跑过', '先备份并验证能恢复，再动真数据')
  if (/用户|客户|老板|团队|协作|沟通|对方/.test(t)) add('需求中途变了，做出来的不是对方要的', '对方开始说「我以为是…」', '先给对方看最小样例确认，再往下做')
  if (!/验收|测试|检查|验证|标准/.test(t)) add('做完没人说得清算不算成', '交付时还在争论「这算不算做完」', '开工前写死验收标准，交付时逐条对')
  add('时间不够：做到一半被别的急事打断', '连续几天没推进、任务一直停在「进行中」', '拆成半天能完成的块，先做最关键的')
  add('方向本身错了：做完发现不是用户真正要的', '用户很少追问进度、也没有主动看结果', '先交最小可用版本换反馈，再投入')
  return out.slice(0, Math.max(1, max))
}

export function scoreTradeoff(options, criteria, weights) {
  const CRIT = ['见效快', '成本低', '风险小', '可回退', '长期值']
  const crit = Array.isArray(criteria) && criteria.length ? criteria.slice(0, 6).map((c) => String(c || '').slice(0, 10)).filter(Boolean) : CRIT
  const w = crit.map((_, i) => {
    const x = Array.isArray(weights) ? Number(weights[i]) : NaN
    return Number.isFinite(x) && x > 0 ? Math.min(5, x) : 1
  })
  const opts = (Array.isArray(options) ? options : [options]).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6)
  const rules = {
    '见效快': (t) => (/快|简单|现成|直接|小改|复用|先用|轻/.test(t) ? 1 : 0) - (/重构|重写|全量|从零|自研|迁移|大改/.test(t) ? 1 : 0),
    '成本低': (t) => (/小|轻|简单|现有|复用|免费|不改|少/.test(t) ? 1 : 0) - (/大|重|重构|自研|采购|付费|全员|重写/.test(t) ? 1 : 0),
    '风险小': (t) => (/保守|稳妥|渐进|灰度|可逆|备份|试点|小步/.test(t) ? 1 : 0) - (/全部|一次性|删除|替换|不可逆|激进|硬上/.test(t) ? 1 : 0),
    '可回退': (t) => (/可回退|灰度|开关|备份|渐进|双轨|保留/.test(t) ? 1 : 0) - (/一次性|删|覆盖|替换|清空/.test(t) ? 1 : 0),
    '长期值': (t) => (/长期|架构|规范|复用|自动化|沉淀|体系|根治/.test(t) ? 1 : 0) - (/临时|凑合|先这样|权宜|先糊/.test(t) ? 1 : 0),
  }
  const scored = opts.map((text) => {
    const scores = crit.map((c) => {
      const fn = rules[c]
      const delta = fn ? fn(text) : (text.toLowerCase().includes(c.toLowerCase()) ? 1 : 0)
      return Math.max(1, Math.min(5, 3 + delta))
    })
    const total = scores.reduce((a, v, i) => a + v * w[i], 0)
    return { text, scores, total }
  })
  const order = scored.slice().sort((a, b) => b.total - a.total)
  const best = order[0] || null
  const second = order[1] || null
  let flip = ''
  if (best && second) {
    let bestGain = 0
    let bestCrit = ''
    crit.forEach((c, i) => {
      const gain = (second.scores[i] - best.scores[i]) * (3 - w[i])
      if (gain > bestGain) { bestGain = gain; bestCrit = c }
    })
    flip = bestCrit ? `如果更看重「${bestCrit}」，第二名「${second.text}」会反超` : `除非出现新约束，否则「${second.text}」只是备选`
  }
  return { crit, weights: w, scored, order, best, second, flip }
}

export function reframeGoal(goal) {
  const t = String(goal || '')
  let real = '用最小代价拿到结果，少走弯路'
  if (/插件|工具|脚本|程序|代码|开发|系统|功能/.test(t)) real = '让这套东西真正顺手、少返工，而不是把功能堆完'
  else if (/修|报错|故障|bug|崩|坏/.test(t)) real = '把根因拔掉，别让同一个坑再踩第二次'
  else if (/文档|报告|方案|文章|总结|ppt/.test(t)) real = '让对方看懂、认同并照着做'
  else if (/设计|海报|logo|ui|界面/.test(t)) real = '让人一眼看懂、愿意用'
  else if (/运营|文案|内容|活动|推广/.test(t)) real = '拿到可衡量的结果，而不是交一份作业'
  const lever = /自动化|脚本|插件|模板/.test(t) ? '把重复动作做成一次配置、反复复用的东西' : /流程|规范|体系/.test(t) ? '把靠人记的事变成流程或检查项' : '先做最影响结果的那一件事，其余排队'
  const tenX = '把这次的做法固化成模板／脚本，下次一句话就能复用'
  const stop = /全|所有|多|一堆/.test(t) ? '先停掉「全都要」的念头，砍到一件事' : '先停掉反复救火和重复解释，把时间压在关键路径上'
  const oneLine = `${real}——所以先做「${lever}」，别一上来铺大摊子`
  return { real, lever, tenX, stop, oneLine }
}

// ---- 用户下一步行为推演：根据原话与会话上下文，推演用户接下来最可能的行为/操作 ----
// 返回 [{ action, why, cue, prep }]；纯启发式、离线、可复现；只作推测，不当作事实。
export function foreseeNext(text, max = 3, extra = '') {
  const raw = String(text || '').trim()
  const extraText = String(extra || '')
  const hay = (raw + ' ' + extraText).toLowerCase()
  const topicHay = raw.toLowerCase()
  const out = []
  const add = (action, why, cue, prep) => {
    if (!action || out.some((x) => x.action === action) || out.length >= Math.max(1, max)) return
    out.push({ action, why, cue, prep })
  }
  // ① 话题对象：最新原话里点了谁，就先推谁
  if (/推演|foresee/i.test(raw)) {
    add('追问推演为什么没出新内容、要我换一批贴合当前对话的新推演', '原话就在说推演没有刷新', '继续围绕推演、刷新、新内容说', '检查推演输入是不是最新原话，按对话内容生成新推演')
    add('让我调整推演规则或补新的推演方向', '现有推演不够贴合时用户会直接点名', '说“加规则”“换个说法”“这条不准”', '把原话里的具体对象和新场景补进推演规则')
    add('再测几轮，看推演会不会随对话变化', '刚指出推演不刷新，多半会再测', '发“测试”“再看”“现在呢”', '每轮按最新原话重算推演，卡片上显示依据')
  }
  if (/胶囊|strip/i.test(raw)) {
    add('让我调胶囊的显示内容、图标或配色', '提到胶囊就是在看它的展示', '说“胶囊不好看”“换成…”“不显示”', '把胶囊各状态的图标/色调/文案列出来等用户挑')
    add('再测一下胶囊在面板里的刷新', '胶囊改完通常要实测', '发“看看胶囊”“刷新了吗”', '确认 saveState/notify 后胶囊能跟着更新')
  }
  if (/面板|卡片|布局|样式|好看|美化/.test(raw)) {
    add('让我继续调面板布局/卡片样式', '提到面板样式下一步多半是视觉微调', '说“太挤”“换个位置”“不好看”', '先给一版改好的布局截图/描述，再问要不要换')
    add('让我确认面板卡片的数据是否刷新', '样式对了就会看内容动不动', '说“没刷新”“数据不对”', '检查面板 update 是否跟随状态更新')
  }
  if (/上下文|压缩|摘要|context/i.test(raw)) {
    add('让我看上下文占用或自动压缩是否在跑', '提到上下文通常会接着验收', '说“没压缩”“占了多少”“看看摘要”', '用 zongmi_context status/recall 自检一下')
    add('让我调自动压缩阈值或摘要长度', '阈值和摘要太长/太短时会想改', '说“调小一点”“太长了”', '把阈值和摘要上限两个参数准备好')
  }
  if (/英文|语言|中文思考|思考语言|语言规则|语言铁律/.test(raw)) {
    add('让我检查中文思考规则是否真的把英文压住了', '提到英文思考就会去看规则和提醒', '说“还有英文”“没生效”', '把语言 section、回合铁律、langAlert 三处都过一遍')
    add('让我调英文检测阈值或补术语规则', '规则太严/太松都会要微调', '说“太敏感”“漏了”', '把阈值与专有名词条整理成可改点')
  }
  if (/找问题|查问题|排查|问题出在|根因|哪里坏|哪儿坏|找找|查查|查一查|为什么会.*(错|坏|不对|不行)/.test(raw)) {
    add('让你把排查出的问题逐条列出来并修掉', '原话是在让你找问题，下一步通常会要清单和修复', '说“列出来”“修掉”“按这个改”', '先把问题按严重度列清，并给每条候选修法')
    add('追问根因：为什么会漏掉、哪里想错了', '找问题之后常会追问为什么之前没发现', '说“为什么会这样”“根因是什么”', '把根因、触发条件和复现路径先备好')
    add('修完后再拿关键路径测一轮，看还报不报错', '修完通常要复测确认', '说“再测”“还报错吗”', '准备一条可重复的验证命令')
  }
  if (/办法|方案|更好|改进|替代|怎么办/.test(raw)) {
    add('让你把几个可选方案摆出来比较、挑一个更好的', '原话在问更好的办法，下一步多半要对比', '说“还有别的吗”“哪个更好”', '准备 2-3 个方案与各自代价')
    add('让你直接给结论并落地最省事的那个办法', '问完办法通常要你拍板动手', '说“就这个”“按这个来”', '先定下推荐方案与做完标准')
  }
  // ② 旧话题规则（测试/版本/改修/插件/配置/删除）
  if (/测试|测一下|试一下|效果|验证/.test(raw)) {
    add('再测一轮或者换个场景复测', '刚在验收效果，通常下一步会补测边界或换个用法再试', '紧接着发"再测""还有…""换个…"', '先把可复现的测试步骤与失败点清单备好')
    add('根据结果提修改意见或让你修掉发现的问题', '测出小毛病就会直接点出来要你改', '开始指出哪里不对/哪里不够', '把已知问题与候选改法列好，别等用户重复描述')
    add('让你打包成文件发给他（上传/分享/发版）', '测完通常要落成能直接用的交付文件', '提到打包、发我、上传、release', '核对版本号、包名和校验值，再给下载路径')
  }
  if (/版本|发版|release|上传|github|打包|发布|tag/i.test(topicHay)) {
    add('发布新版本并补 release 说明', '提到版本或发布时，下一步多半是落 release/tag', '问到 release、附件或 tag', '核对版本号、文件名与 README/DESIGN 记录')
    add('在另一台设备或另一个宿主上装一遍验证', '发完版通常会在另一端确认能用', '说"装上了""查查""打开看看"', '准备好安装步骤、回滚方式和一句验证命令')
  }
  if (/改|修|bug|完善|加强|优化|提升/.test(raw)) {
    add('顺着提下一轮增强或继续挑毛病', '改完一轮通常会接着提新需求或更细的毛病', '说"还有…""再加强""再完善"', '先给变更摘要与已验证项，再问要不要接着做')
  }
  if (/插件|工具|功能|skill|技能|界面|胶囊|面板/.test(topicHay)) {
    add('想让你顺手把周边体验一起完善（界面/提示词/文档）', '插件类需求往往连带体验项', '提到胶囊、面板、提示词、文档', '看看胶囊与面板能不能一起优化，再一起交付')
  }
  if (/配置|设置|参数|权限|开关/.test(raw)) {
    add('要你确认配置是否生效并演示一下效果', '改了配置就会想验证生效', '说"生效了吗""现在呢"', '给一句可验证的自检或示例输出')
  }
  if (/删|清理|回滚|备份|恢复/.test(raw)) {
    add('要你给出回滚/备份路径或确认已清理', '动了删除或清理就会检查后路', '问"备份还在吗""能恢复吗"', '说明备份位置与恢复方法')
  }
  // ③ 状态强线索：话题规则之后，话题占满时不出现（避免每条都长一样）
  if (hay.includes('复核被打回')) {
    add('按被打回的复核意见先整改再复验', '上次复核没通过，下一步通常会盯着你整改', '提到被打回、复验、复核', '先列出复核意见与整改计划')
  }
  if (hay.includes('拦下操作')) {
    add('问为什么被拦或要你换合规做法', '有被拦下的操作，用户会追问或要求解除', '提到被拦、否决、放行', '准备好被拦原因与替代方案')
  }
  if (hay.includes('任务未完成')) {
    let detail = ''
    try {
      const m = /任务未完成[^:：]*[:：]?\s*([^|｜]{2,80})/.exec(extraText)
      if (m && m[1]) detail = m[1].trim()
    } catch {}
    add('追问未完成任务的进度' + (detail ? '（' + detail + '）' : '') + '或催你收尾', '任务清单里还有没做完的项', '提到进度、还有几件、做完没', '先推进最靠前的未完成任务并更新状态')
  }
  // ④ 弱状态只作补充
  if (hay.includes('任务全部完成')) {
    add('让你总结这一轮交付或直接开下一轮', '任务都做完后通常会要交付说明或新需求', '说总结、发我、下一步', '先把交付摘要与验证结果准备好')
  }
  if (hay.includes('上下文偏大')) {
    add('提醒你先压一下上下文再继续', '上下文占用偏大时用户可能让你压缩', '说上下文、压缩、精简', '准备 zongmi_context compact 一份要点')
  }
  // ⑤ 兜底：第一条带最新原话片段，保证随对话变化
  const q = raw.replace(/\s+/g, ' ').trim()
  if (q && out.length < max) add(`围绕「${q.slice(0, 18)}」继续追问细节或让我接着往下做`, '刚提到这个话题，下一步多半顺着它继续', '提到「' + q.slice(0, 12) + '」', '先把这件事的现状、没做完的地方列清楚')
  add('继续追问细节或让你把剩下的接着做完', '交付后用户通常会检查结果并推进下一步', '发"继续""还有""下一步"', '交付时附 1-3 条延伸，别让用户自己想下一步')
  add('试用最关键的那条路径，看看能不能直接用', '拿到东西的第一反应是跑一遍主路径', '发一句"我试试"或直接回报异常', '交付前自己先把主路径实测一遍')
  add('换到另一台设备或另一个 AI 软件上复用', '同一套能力常在多端复用', '提到别的设备或别的软件', '确认跨环境路径、版本号与安装方式一致')
  return out.slice(0, Math.max(1, max))
}
