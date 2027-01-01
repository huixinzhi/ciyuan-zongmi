// 真实 API 集成测试：默认关闭（未设置环境变量时 SKIP，不算通过）。
// 设置 ZONGMI_API_URL（完整 chat completions 端点）、ZONGMI_API_MODEL，按需 ZONGMI_API_KEY；
// 兼容任何 OpenAI 风格接口的供应商，不绑定具体模型。详见 TESTING.md。
import test from 'node:test'
import assert from 'node:assert/strict'

const URL = process.env.ZONGMI_API_URL || ''
const KEY = process.env.ZONGMI_API_KEY || ''
const MODEL = process.env.ZONGMI_API_MODEL || ''
const skip = (URL && MODEL) ? false : '未配置 ZONGMI_API_URL / ZONGMI_API_MODEL（真实 API 测试默认关闭）'

async function chat(body, timeoutMs = 30000) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(KEY ? { authorization: `Bearer ${KEY}` } : {}) },
      body: JSON.stringify({ model: MODEL, ...body }),
      signal: ctl.signal,
    })
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch {}
    return { status: res.status, data, text }
  } finally {
    clearTimeout(timer)
  }
}

test('真实 API：请求格式与响应解析', { skip }, async () => {
  const r = await chat({ messages: [{ role: 'user', content: '只回复两个字：好的' }], max_tokens: 16 })
  assert.equal(r.status, 200, `HTTP ${r.status}: ${String(r.text).slice(0, 200)}`)
  assert.ok(r.data && Array.isArray(r.data.choices), '响应缺少 choices')
  assert.equal(typeof r.data.choices[0].message?.content, 'string')
})

test('真实 API：工具调用结构（模型支持时校验结构）', { skip }, async () => {
  const r = await chat({
    messages: [{ role: 'user', content: '请调用 get_time 工具获取当前时间。' }],
    tools: [{ type: 'function', function: { name: 'get_time', description: '获取当前时间', parameters: { type: 'object', properties: {} } } }],
  })
  assert.equal(r.status, 200, `HTTP ${r.status}: ${String(r.text).slice(0, 200)}`)
  const msg = r.data?.choices?.[0]?.message
  assert.ok(msg, '响应缺少 message')
  if (Array.isArray(msg.tool_calls)) {
    for (const c of msg.tool_calls) {
      assert.ok(c.id && c.type === 'function' && c.function?.name)
      assert.doesNotThrow(() => JSON.parse(c.function.arguments || '{}'))
    }
  } else {
    assert.equal(typeof msg.content, 'string', '无 tool_calls 时应有文本内容')
  }
})

test('真实 API：超时处理会抛出 AbortError', { skip }, async () => {
  await assert.rejects(() => chat({ messages: [{ role: 'user', content: 'hi' }] }, 5), (e) => e?.name === 'AbortError' || /abort/i.test(String(e)))
})
