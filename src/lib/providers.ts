import 'server-only';
import { env } from './env';

type ProviderResult = { id: string };

async function providerJson(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(60000), cache: 'no-store' });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = data.error as { message?: string } | string | undefined;
    const message = typeof error === 'string' ? error : error?.message ?? (typeof data.message === 'string' ? data.message : 'Provider request failed');
    // Keep provider diagnostics bounded; API routes return a generic error to clients.
    throw new Error('Provider request failed (' + response.status + '): ' + message.slice(0, 160));
  }
  return data;
}

/** xAI Responses API. store:false prevents server-side retention of business prompts. */
export async function xaiChat(messages: Array<{ role: 'system' | 'user'; content: string }>) {
  const data = await providerJson('https://api.x.ai/v1/responses', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env('XAI_API_KEY'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      model: process.env.XAI_MODEL || 'grok-4.7',
      input: messages,
      max_output_tokens: 900,
      store: false,
    }),
  });
  const output = data.output as Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> | undefined;
  const answer = output?.filter(item => item.type === 'message')
    .flatMap(item => item.content ?? [])
    .filter(part => part.type === 'output_text')
    .map(part => part.text ?? '')
    .join('\n')
    .trim();
  if (!answer) throw new Error('xAI returned an empty response');
  return answer;
}

export async function sendEmail(input: { to: string; subject: string; text: string }): Promise<ProviderResult> {
  const data = await providerJson('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ from: env('EMAIL_FROM'), to: [input.to], subject: input.subject, text: input.text }),
  });
  if (typeof data.id !== 'string') throw new Error('Resend did not return a message id');
  return { id: data.id };
}

export async function sendSms(input: { to: string; body: string }): Promise<ProviderResult> {
  if (!/^\+[1-9]\d{7,14}$/.test(input.to)) throw new Error('SMS recipient must be an E.164 phone number');
  const sid = env('TWILIO_ACCOUNT_SID');
  const token = env('TWILIO_AUTH_TOKEN');
  const form = new URLSearchParams({ To: input.to, From: env('TWILIO_PHONE_NUMBER'), Body: input.body });
  const auth = Buffer.from(sid + ':' + token).toString('base64');
  const data = await providerJson('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form,
  });
  if (typeof data.sid !== 'string') throw new Error('Twilio did not return a message id');
  return { id: data.sid };
}
