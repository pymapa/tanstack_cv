import { describe, expect, it } from 'vitest'
import { chatBackend, handleChatRequest, runParamsFrom } from '~/lib/ai/chat-request'

const body = (extra: Record<string, unknown> = {}) => ({
  threadId: 'thread-1',
  runId: 'run-2',
  state: {},
  messages: [{ id: 'm1', role: 'user', content: 'Hello' }],
  tools: [{ name: 'injected', description: 'x', parameters: {} }],
  context: [],
  forwardedProps: {},
  ...extra,
})

describe('runParamsFrom', () => {
  it('should pass the resume of a paused run on, so a browser-side tool result reaches the model', async () => {
    const resume = [{ interruptId: 'client_tool_t1', status: 'resolved', payload: { ok: true } }]

    const params = await runParamsFrom(body({ resume, parentRunId: 'run-1' }))

    expect(params).toMatchObject({ threadId: 'thread-1', runId: 'run-2', parentRunId: 'run-1', resume })
  })

  it('should never take tools from the request', async () => {
    const params = await runParamsFrom(body())

    expect(params).not.toHaveProperty('tools')
  })

  it('should return null for a body that is not an agent run', async () => {
    expect(await runParamsFrom({ messages: 'nope' })).toBeNull()
  })
})

describe('chatBackend', () => {
  it.each([
    { env: { AI_PROVIDER: 'claude-code', ANTHROPIC_API_KEY: 'k' }, dev: true, expected: 'claude-code' },
    { env: { AI_PROVIDER: 'claude-code', ANTHROPIC_API_KEY: 'k' }, dev: false, expected: 'claude-api' },
    { env: { AI_PROVIDER: 'claude-code' }, dev: false, expected: null },
    { env: { ANTHROPIC_API_KEY: 'k' }, dev: true, expected: 'claude-api' },
    { env: { ANTHROPIC_API_KEY: ' ' }, dev: true, expected: null },
  ])('should pick $expected for $env when dev is $dev', ({ env, dev, expected }) => {
    expect(chatBackend(env, dev)).toBe(expected)
  })
})

describe('handleChatRequest', () => {
  it('should name both backends when the chat has none', async () => {
    const saved = { key: process.env.ANTHROPIC_API_KEY, provider: process.env.AI_PROVIDER }
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.AI_PROVIDER
    try {
      const request = new Request('http://localhost/api/cv-chat', { method: 'POST', body: JSON.stringify(body()) })

      const response = await handleChatRequest(request, { systemPrompt: 's', tools: [] })

      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({
        error:
          'No chat model is set up on the server: set ANTHROPIC_API_KEY, or AI_PROVIDER=claude-code in development.',
      })
    } finally {
      if (saved.key !== undefined) process.env.ANTHROPIC_API_KEY = saved.key
      if (saved.provider !== undefined) process.env.AI_PROVIDER = saved.provider
    }
  })
})
