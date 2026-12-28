import promo from '../content/settings/promo.json';

// Oferta temporal (se edita en src/content/settings/promo.json o en /admin).
// Vence al terminar el día `endsOn` en hora de Nueva York: 05:00 UTC del día
// siguiente (EST, la oferta es de enero).
export function promoEndsAt(): number {
  return Date.parse(`${promo.endsOn}T00:00:00Z`) + 29 * 3600 * 1000;
}

export function activePromo(locale: 'es' | 'en') {
  if (!promo.enabled || !(Date.now() < promoEndsAt())) return null;
  return promo[locale];
}
