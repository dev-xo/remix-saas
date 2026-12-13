import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { sendEmail } from './email.server'

describe('sendEmail (Sequenzy provider)', () => {
  const originalFetch = globalThis.fetch
  const prevEnv = {
    MOCK_SERVICES: process.env.MOCK_SERVICES,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    SEQUENZY_API_KEY: process.env.SEQUENZY_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  }

  afterEach(() => {
    globalThis.fetch = originalFetch
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key]
      else process.env[key] = val
    }
  })

  it('sends transactional payload via Sequenzy when EMAIL_PROVIDER=sequenzy', async () => {
    process.env.MOCK_SERVICES = 'false'
    process.env.EMAIL_PROVIDER = 'sequenzy'
    process.env.SEQUENZY_API_KEY = 'seq_live_test'
    process.env.EMAIL_FROM = 'noreply@example.com'

    let url = ''
    let init: RequestInit | undefined
    globalThis.fetch = (async (input: string | URL | Request, opts?: RequestInit) => {
      url = String(input)
      init = opts
      return new Response(JSON.stringify({ success: true, emailSendId: 'send_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch

    const result = await sendEmail({
      to: 'user@example.com',
      subject: 'Sign in',
      html: '<p>Hello</p>',
    })

    assert.equal(url, 'https://api.sequenzy.com/api/v1/transactional/send')
    assert.equal(result.status, 'success')
    assert.equal(
      (init?.headers as Record<string, string> | undefined)?.Authorization,
      'Bearer seq_live_test',
    )
    assert.deepEqual(JSON.parse(String(init?.body)), {
      from: 'noreply@example.com',
      to: 'user@example.com',
      subject: 'Sign in',
      body: '<p>Hello</p>',
    })
  })

  it('throws on Sequenzy API failure without leaking key', async () => {
    process.env.MOCK_SERVICES = 'false'
    process.env.EMAIL_PROVIDER = 'sequenzy'
    process.env.SEQUENZY_API_KEY = 'seq_live_secret_value'

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch

    await assert.rejects(
      () => sendEmail({ to: 'user@example.com', subject: 'Sign in', html: '<p>Hi</p>' }),
      (err: Error) => {
        assert.ok(!err.message.includes('seq_live_secret_value'))
        return true
      },
    )
  })
})
