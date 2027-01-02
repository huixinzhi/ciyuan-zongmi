// 验收与复核：四道门 + 三手法（复核任务单引用；evidenceWeak 供验收/结项把关）
export const REVIEW_GATES = [
  '四道门 + 三手法（缺一不可），逐项检查；结论逐条标 证实 / 未证实 / 存疑：',
  '门 1 机器门：全量测试、lint、类型检查、冷启动脚本全部执行，完整命令与原始输出存文件并给路径；「手动验证通过」不算，必须退出码 + 原始输出。',
  '门 2 断言门：对每条关键测试回答「删掉它或改成恒真是否仍通过」，能则判假测试；每个关键约束补一条反例测试（故意喂错，确认真失败/拦截）。',
  '门 3 边界门：空输入、超长输入、并发、重启、换宿主、无 dshGo 桥、存储目录不存在/只读、中途杀进程——每个边界一条命令或脚本，输出存证并给路径。',
  '门 4 反向门：复核者只看任务单原文 + diff + 测试输出，不看执行者解释；只输出「违反/未违反 + 引用条款 + 证据」，不给修改建议；执行者不得自判「误报」，差异交作者裁决。',
  '手法 1 先报盲区再复查：复查前列不少于 5 条本次检查覆盖不到的盲区，逐条说明原因与补测命令/边界测试；列不出视为未复查。',
  '手法 2 交失败证据：每个关键约束配一条反例输入 + 确认真被拦下/失败的原始输出；无失败证据的约束视为未验证。',
  '手法 3 双链隔离只比差异：链 A 执行者自检（三问 + diff + 原始输出）；链 B 复核者盲审（任务单原文 + diff + 测试输出，无 A 解释）；作者只裁决差异处；一致通过不等于无问题。',
  '复核只证明「未发现违反已检查项的问题」，不得以「复核通过」宣称「完全正确」；找不到任务单原句或验收记录时写「未找到」，禁止推理补全；复核不通过时禁止执行者自行解释为误报后继续交付；所有「已改/已过/已修」必须附 diff 或原始命令输出，否则视为未做。',
].join('\n')

// 证据只写结论词（已修/已过/通过/完成…）且不含可核验痕迹（路径、命令、数字）时判弱证据
export function evidenceWeak(ev) {
  const t = String(ev ?? '').trim()
  if (!t) return true
  const hasVerifiable = /[/:`.=]|\d/.test(t) || t.length >= 40
  return !hasVerifiable
}

// 验收门槛：验收通过必须挂可核验证据（index.js 的 zongmi_task review 调用）
export function gateAcceptEvidence(evidence) {
  if (evidenceWeak(evidence)) return { ok: false, reason: '验收通过必须挂可核验证据：diff / 原始命令输出 / 证据文件路径（只写「已修/已过/通过」视为未做）' }
  return { ok: true, reason: '' }
}

// 反向审查（Interrogate）必答清单：从反对者角度挑隐藏假设、边界、副作用与旧功能破坏。
export const INTERROGATE_CHECKS = [
  '隐藏假设：这份方案默认了什么前提？前提不成立会怎样？',
  '边界条件：空输入、超长、并发、重启、缺依赖时还成立吗？',
  '副作用：改动了哪些共享状态 / 旧行为？有没有更小改法？',
  '破坏旧功能：被删除/改名的东西，有没有调用方或测试仍依赖它？',
  '证据可证伪：只保留能被实际命令/产物证实或证伪的问题，不凭感觉下结论。',
]

// 复核独立性：同名执行者/复核者、或声明同一模型，不认定为独立复核；未声明模型只能算角色独立。
export function reviewIndependence({ executor = '', reviewer = '', model = '', executorModel = '' } = {}) {
  const ex = String(executor || '').trim().toLowerCase()
  const rv = String(reviewer || '').trim().toLowerCase()
  const md = String(model || '').trim().toLowerCase()
  const em = String(executorModel || '').trim().toLowerCase()
  if (ex && rv && ex === rv) return { level: 'same-reviewer', block: true, note: '复核者与执行者同名（同一人/代理），不算独立复核；请换独立复核者' }
  if (md && em && md === em) return { level: 'same-model', block: true, note: '复核模型与执行者模型相同，不认定为独立模型复核' }
  if (md && ex && md === ex) return { level: 'same-model', block: true, note: '复核模型与执行者同名，不认定为独立模型复核' }
  if (!md) return { level: 'model-undeclared', block: true, note: '未声明复核模型：不能算独立复核（模型身份不明）' }
  if (!em) return { level: 'model-unverified', block: true, note: '未提供执行者模型（executorModel）：模型独立性无法核对，不能算独立复核' }
  return { level: 'independent', block: false, note: '复核模型与执行者模型不同，且执行者/复核者不同名' }
}

// reviewer 身份：只信宿主上下文（exec.agent / session.header）给出的身份线索；工具参数自报的 reviewer 只算声明。
export function reviewerIdentity(exec) {
  try {
    const a = exec?.agent && typeof exec.agent === 'object' ? exec.agent : {}
    const session = a.session && typeof a.session === 'object' ? a.session : {}
    const h = session.header && typeof session.header === 'object' ? session.header : {}
    const names = [h.agentName, h.agentType, h.role, h.name, h.title, a.name, a.role, a.id]
      .filter((x) => typeof x === 'string' && x.trim())
      .map((x) => x.trim())
    const bits = names.join(' ').toLowerCase()
    const isReviewer = /review|复核|审查/.test(bits)
    return { isReviewer, name: isReviewer ? (names[0] || '') : '', source: names.length ? 'host-context' : 'none' }
  } catch {
    return { isReviewer: false, name: '', source: 'none' }
  }
}
