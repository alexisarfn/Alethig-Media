// API de conversiones de Meta: avisa desde el servidor que llegó un lead, para
// no depender solo del píxel del navegador. El píxel manda el mismo event_id,
// así Meta cuenta un solo Lead y no dos.
//
// Requiere en Cloudflare (Workers → Settings → Variables):
//   META_CAPI_TOKEN      = token del conjunto de datos (Secret)
//   META_TEST_EVENT_CODE = solo mientras se prueba (TESTxxxxx); quitar después
// Sin META_CAPI_TOKEN no hace nada. Nunca rompe el formulario ni el chat.
import site from '../content/settings/site.json';

const GRAPH = 'https://graph.facebook.com/v25.0';
const TIMEOUT_MS = 5000;
const EVENT_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

export interface MetaLead {
  eventId?: string;
  source: 'contact_form' | 'free_audit_form' | 'chatbot';
  email?: string;
  phone?: string;
}

async function sha256(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Solo dígitos con código de país; 10 dígitos se asume EE. UU.
export function normalizePhone(phone: string): string {
  const d = phone.replace(/\D/g, '').replace(/^00/, '');
  if (d.length === 10) return `1${d}`;
  return d.length >= 11 && d.length <= 15 ? d : '';
}

function cookie(request: Request, name: string): string | undefined {
  const m = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m && /^fb\.[\w.-]+$/.test(m[1]) ? m[1] : undefined;
}

// Página del envío, sin parámetros (podrían traer datos personales).
function pageUrl(request: Request): string {
  const own = new URL(request.url);
  try {
    const ref = new URL(request.headers.get('referer') ?? '');
    if (ref.host === own.host) return ref.origin + ref.pathname;
  } catch {}
  return own.origin + '/';
}

export async function buildLeadEvent(request: Request, lead: MetaLead) {
  const user: Record<string, unknown> = {
    client_user_agent: request.headers.get('user-agent') ?? '',
  };
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) user.client_ip_address = ip;
  const email = lead.email?.trim().toLowerCase();
  if (email) user.em = [await sha256(email)];
  const phone = lead.phone ? normalizePhone(lead.phone) : '';
  if (phone) user.ph = [await sha256(phone)];
  const fbp = cookie(request, '_fbp');
  const fbc = cookie(request, '_fbc');
  if (fbp) user.fbp = fbp;
  if (fbc) user.fbc = fbc;
  return {
    event_name: 'Lead',
    event_time: Math.floor(Date.now() / 1000),
    event_id: lead.eventId && EVENT_ID_RE.test(lead.eventId) ? lead.eventId : crypto.randomUUID(),
    event_source_url: pageUrl(request),
    action_source: 'website',
    user_data: user,
    custom_data: { content_name: lead.source },
  };
}

async function post(env: Record<string, string | undefined>, request: Request, lead: MetaLead): Promise<void> {
  const token = env.META_CAPI_TOKEN;
  const pixelId = String(site.analytics?.metaPixelId ?? '').trim();
  if (!token || !/^[0-9]{6,20}$/.test(pixelId)) return;
  // Señal del navegador "no compartir mis datos": se respeta.
  if (request.headers.get('sec-gpc') === '1') return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${GRAPH}/${pixelId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // El token va en el cuerpo, no en la URL, para que no quede en registros.
      body: JSON.stringify({
        data: [await buildLeadEvent(request, lead)],
        access_token: token,
        ...(env.META_TEST_EVENT_CODE ? { test_event_code: env.META_TEST_EVENT_CODE } : {}),
      }),
      signal: controller.signal,
    });
    if (!r.ok) {
      const e = (await r.json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
      console.error('Meta CAPI respondió', r.status, e?.error?.code, e?.error?.message);
    }
  } catch (e) {
    console.error('Meta CAPI falló (ignorado):', (e as Error)?.name ?? e);
  } finally {
    clearTimeout(timer);
  }
}

export async function sendLeadToMeta(locals: unknown, request: Request, lead: MetaLead): Promise<void> {
  const runtime = (locals as any)?.runtime;
  const task = post(runtime?.env ?? {}, request, lead);
  const waitUntil = runtime?.ctx?.waitUntil;
  if (typeof waitUntil === 'function') {
    waitUntil.call(runtime.ctx, task);
    return;
  }
  await task;
}
