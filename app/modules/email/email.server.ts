import { z } from 'zod'
import { isMockServices } from '#app/utils/env.server'
import { ERRORS } from '#app/utils/constants/errors'

const ResendSuccessSchema = z.object({
  id: z.string(),
})
const ResendErrorSchema = z.union([
  z.object({
    name: z.string(),
    message: z.string(),
    statusCode: z.number(),
  }),
  z.object({
    name: z.literal('UnknownError'),
    message: z.literal('Unknown Error'),
    statusCode: z.literal(500),
    cause: z.any(),
  }),
])

const SEQUENZY_SEND_URL = 'https://api.sequenzy.com/api/v1/transactional/send'

const SequenzyResponseSchema = z.object({
  success: z.boolean().optional(),
  emailSendId: z.string().optional(),
  error: z.string().optional(),
})

export type SendEmailOptions = {
  to: string | string[]
  subject: string
  html: string
  text?: string
}

async function sendWithSequenzy(options: SendEmailOptions) {
  const apiKey = process.env.SEQUENZY_API_KEY
  if (!apiKey) {
    throw new Error(`Sequenzy - ${ERRORS.ENVS_NOT_INITIALIZED}`)
  }

  const from = process.env.EMAIL_FROM || 'onboarding@resend.dev'
  const response = await fetch(SEQUENZY_SEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: options.to,
      subject: options.subject,
      body: options.html,
    }),
  })

  const data = await response.json().catch(() => null)
  const parsed = SequenzyResponseSchema.safeParse(data)

  if (response.ok && parsed.success && parsed.data.success !== false) {
    return {
      status: 'success',
      data: { id: parsed.data.emailSendId ?? 'sequenzy-sent' },
    } as const
  }

  console.error(parsed.success ? parsed.data.error ?? data : data)
  throw new Error(ERRORS.AUTH_EMAIL_NOT_SENT)
}

export async function sendEmail(options: SendEmailOptions) {
  if (isMockServices()) {
    console.info('[Local email]', options.to, options.subject)
    return { status: 'success', data: { id: 'local-email' } } as const
  }

  if (process.env.EMAIL_PROVIDER === 'sequenzy') {
    return sendWithSequenzy(options)
  }

  if (!process.env.RESEND_API_KEY) {
    throw new Error(`Resend - ${ERRORS.ENVS_NOT_INITIALIZED}`)
  }

  const from = process.env.EMAIL_FROM || 'onboarding@resend.dev'
  const email = { from, ...options }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(email),
  })

  const data = await response.json()
  const parsedData = ResendSuccessSchema.safeParse(data)

  if (response.ok && parsedData.success) {
    return { status: 'success', data: parsedData } as const
  } else {
    const parsedErrorResult = ResendErrorSchema.safeParse(data)
    if (parsedErrorResult.success) {
      console.error(parsedErrorResult.data)
      throw new Error(ERRORS.AUTH_EMAIL_NOT_SENT)
    } else {
      console.error(data)
      throw new Error(ERRORS.AUTH_EMAIL_NOT_SENT)
    }
  }
}
