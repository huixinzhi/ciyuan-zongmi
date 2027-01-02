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
export const REDLINES = [
  { id: 'rm-root-split', label: '删除根目录（分开的 -r -f / --recursive --force）', re: /(?:^|[\s;&|("'\x60])(?:sudo\s+)?rm\s+(?=[^;&|\n]*(?:-[a-zA-Z]*r[a-zA-Z]*\s|-[a-zA-Z]*R\s|--recursive\s))(?=[^;&|\n]*(?:-[a-zA-Z]*f[a-zA-Z]*\s|--force\s))[^;&|\n]*\s\/(?:\*|\s|$)/i },
  { id: 'rm-root', label: '删除根目录', re: /(?:^|[\s;&|("'\x60])(?:sudo\s+)?rm\s+(?:-[a-zA-Z]+\s+)*(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\s+(?:--no-preserve-root\s+)?["'\x60]?\/(?:\s|$|\*|["'\x60])/i },
  { id: 'no-preserve-root', label: '强制删除保护', re: /--no-preserve-root/i },
  { id: 'mkfs', label: '格式化文件系统', re: /\bmkfs(?:\.[a-z0-9]+)?\s+\/dev\//i },
  { id: 'dd-dev', label: '直接写块设备', re: /\bdd\b[^\n;|&]*\bof=\/dev\/(?:block|mmcblk|sd[a-z]|nvme|mtd)/i },
  { id: 'fastboot', label: 'fastboot 擦写', re: /\bfastboot\s+(?:erase|flash)\b/i },
  { id: 'adb-wipe', label: '清空设备数据', re: /(?:^|[\s;&|("'\x60])(?:wipe\s+data|--wipe_data)\b/i },
  { id: 'parted', label: '分区表破坏', re: /\b(?:mke2fs|fdisk|parted)\s+\/dev\/(?:block|mmcblk|sd[a-z])/i },
]

export const REDLINE_TOOLS = new Set(['terminal', 'terminal_job', 'write_file', 'edit_file', 'bash', 'pwsh', 'write', 'edit', 'apply_patch'])

export function decodeVariants(hay) {
  const raw = String(hay || '')
  if (!raw) return []
  const out = new Set([raw])
  // 工具参数常是 JSON 文本，引号会被转义成 \"；同时试原始文本与反转义文本
  const text = raw.replace(/\\(["'`\\])/g, '$1')
  out.add(text)
  const unicode = text.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  out.add(unicode)
  try { out.add(decodeURIComponent(unicode)) } catch {}
  out.add(unicode.replace(/[\u200b-\u200d\ufeff]/g, ''))
  return [...out]
}

const REDLINE_HINTS = ['rm ', 'rm\t', 'rm\n', '--no-' + 'preserve-root', 'mkfs', 'dd ', 'of=/dev/', 'fastboot', 'wipe', 'mke2fs', 'fdisk', 'parted']
export function matchRedline(hay) {
  const variants = decodeVariants(hay)
  if (!variants.length) return null
  const low = variants.map((v) => v.toLowerCase())
  if (!REDLINE_HINTS.some((h) => low.some((v) => v.includes(h)))) return null
  for (const r of REDLINES) {
    for (const v of variants) {
      try { if (r.re.test(v)) return r } catch {}
    }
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
