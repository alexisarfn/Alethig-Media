// MEDICIÓN DE CONVERSIONES (dic 2026)
//
// Qué mide (GA4 y píxel de Meta, ya instalados en Layout.astro):
//   - booking_open       → abrió el calendario de Cal.com      (Meta: BookingOpen, personalizado)
//   - booking_completed  → reservó una consulta                  (Meta: Schedule, estándar)
//   - app_signup_click   → clic hacia app.alethigmedia.com        (Meta: AppSignupClick, personalizado)
//   - contact            → clic en WhatsApp o en llamar           (Meta: Contact, estándar)
//
// Atribución: guarda el primer origen de la visita (utm_*, gclid, fbclid,
// página de entrada, referrer externo) y lo agrega a los enlaces hacia la
// app, para que el registro en la app sepa de qué anuncio vino el cliente.
//
// Todo es seguro si GA4/píxel no cargan (bloqueador) o si localStorage
// falla: nunca rompe un clic ni la navegación.

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

const APP_HOST = 'app.alethigmedia.com';
const STORE_KEY = 'am_first_touch';
const ATTR_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'] as const;

type Attribution = Partial<Record<(typeof ATTR_PARAMS)[number] | 'landing' | 'referrer', string>>;

export function trackEvent(
  gaEvent: string,
  params: Record<string, string | number> = {},
  meta?: { standard?: string; custom?: string },
): void {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', gaEvent, params);
  } catch {}
  try {
    if (typeof window.fbq === 'function' && meta) {
      if (meta.standard) window.fbq('track', meta.standard, params);
      else if (meta.custom) window.fbq('trackCustom', meta.custom, params);
    }
  } catch {}
}

function readStore(): Attribution | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Attribution) : null;
  } catch {
    return null;
  }
}

function clip(v: string, max = 120): string {
  return v.slice(0, max);
}

// Primer contacto: solo se guarda la primera vez que llega con origen
// (utm/gclid/fbclid o referrer externo). Visitas directas posteriores no lo pisan.
export function captureAttribution(): void {
  try {
    const url = new URL(window.location.href);
    const found: Attribution = {};
    for (const p of ATTR_PARAMS) {
      const v = url.searchParams.get(p);
      if (v) found[p] = clip(v);
    }
    let externalRef = '';
    try {
      if (document.referrer) {
        const r = new URL(document.referrer);
        if (r.hostname && r.hostname !== window.location.hostname) externalRef = clip(r.hostname, 80);
      }
    } catch {}
    const hasSource = Object.keys(found).length > 0 || externalRef;
    if (!hasSource) return;
    const existing = readStore();
    // Un anuncio nuevo (utm/clic id) sí reemplaza al anterior; un referrer suelto no.
    if (existing && Object.keys(found).length === 0) return;
    const data: Attribution = { ...found, landing: clip(url.pathname, 80) };
    if (externalRef) data.referrer = externalRef;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {}
}

// Agrega el origen guardado a un enlace hacia la app. Nunca pisa parámetros
// que el enlace ya trae.
export function decorateAppUrl(href: string, fromPath: string): string {
  try {
    const u = new URL(href);
    if (u.hostname !== APP_HOST) return href;
    const a = readStore() || {};
    for (const p of ATTR_PARAMS) {
      const v = a[p];
      if (v && !u.searchParams.has(p)) u.searchParams.set(p, v);
    }
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', a.referrer || 'alethigmedia.com');
      if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', a.referrer ? 'referral' : 'website');
    }
    if (!u.searchParams.has('ref_page')) u.searchParams.set('ref_page', clip(fromPath, 80));
    return u.toString();
  } catch {
    return href;
  }
}

// Texto corto con el origen guardado, para el correo y el CRM del contacto.
export function attributionText(): string {
  const a = readStore();
  if (!a) return '';
  return Object.entries(a).filter(([, v]) => v).map(([k, v]) => `${k}=${clip(String(v))}`).join(' · ').slice(0, 600);
}

function lang(): string {
  return document.documentElement.lang?.startsWith('en') ? 'en' : 'es';
}

export function initTracking(): void {
  captureAttribution();
  (window as any).alethigAttribution = attributionText;
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      const page = window.location.pathname;

      if (href.includes(APP_HOST)) {
        a.href = decorateAppUrl(a.href, page);
        trackEvent('app_signup_click', { page, link_text: clip((a.textContent || '').trim(), 60), lang: lang() }, { custom: 'AppSignupClick' });
        return;
      }
      if (/wa\.me|api\.whatsapp\.com|whatsapp:\/\//i.test(href)) {
        trackEvent('contact', { method: 'whatsapp', page }, { standard: 'Contact' });
        return;
      }
      if (href.startsWith('tel:')) {
        trackEvent('contact', { method: 'phone', page }, { standard: 'Contact' });
      }
    },
    { capture: true },
  );
}
