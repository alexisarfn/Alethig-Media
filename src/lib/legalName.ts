// Nombre legal de la empresa (site.json > legalName). Hoy "Alethig Media";
// al formar la LLC se cambia SOLO ese campo (desde el CMS, seccion Marca) y
// el copyright y la Politica de privacidad salen con el nombre nuevo en
// cada idioma. En los textos se escribe {legalName} donde va el nombre.
import site from '../content/settings/site.json';

export const LEGAL_NAME: string = (site as { legalName?: string; brand: string }).legalName?.trim() || site.brand;

export function withLegalName(text: string): string {
  return text.split('{legalName}').join(LEGAL_NAME);
}
