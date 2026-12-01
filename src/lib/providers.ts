import { env } from './env';

type ProviderResult = { id: string };

async function providerJson(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof data.message === 'string' ? data.message : typeof data.error === 'string' ? data.error : 'Provider request failed';
    throw new Error(`Provider error (${response.status}): ${message.slice(0, 240)}`);
  }
  return data;
}

/** xAI's OpenAI-compatible Chat Completions endpoint. API keys are server-only. */
export async function xaiChat(messages: Array<{ role: 'system' | 'user'; content: string }>) {
  const data = await providerJson('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('XAI_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.XAI_MODEL || 'grok-3-mini',
      messages,
      temperature: 0.2,
      max_tokens: 700,
    }),
  });
  const choices = data.choices as Array<{ message?: { content?: unknown } }> | undefined;
  const content = choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('xAI returned an empty response');
  return content.trim();
}

export async function sendEmail(input: { to: string; subject: string; text: string }): Promise<ProviderResult> {
  const data = await providerJson('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('EMAIL_FROM'), to: [input.to], subject: input.subject, text: input.text }),
  });
  if (typeof data.id !== 'string') throw new Error('Resend did not return a message id');
  return { id: data.id };
}

export async function sendSms(input: { to: string; body: string }): Promise<ProviderResult> {
  const sid = env('TWILIO_ACCOUNT_SID');
  const token = env('TWILIO_AUTH_TOKEN');
  const form = new URLSearchParams({ To: input.to, From: env('TWILIO_PHONE_NUMBER'), Body: input.body });
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const data = await providerJson(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  if (typeof data.sid !== 'string') throw new Error('Twilio did not return a message id');
  return { id: data.sid };
}
