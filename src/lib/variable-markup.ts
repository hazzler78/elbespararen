/**
 * Påslag, rörliga kostnader och rabatt kommer från källan i öre/kWh exkl. moms.
 * energyPrice i databasen är bara påslaget i kr/kWh inkl. moms (reserv om live-uppslag saknas).
 * Kortets påslag är hela nettot exkl. moms. Kostnadsuppskattningen använder samma netto inkl. moms.
 */

export function markupOreExclToKrInclVat(markupOreExcl: number): number {
  if (!Number.isFinite(markupOreExcl)) return 0;
  return Number(((markupOreExcl / 100) * 1.25).toFixed(6));
}

/** Omvandling från admin/databas (kr/kWh inkl. moms) till lookup-format (öre/kWh exkl. moms). */
export function markupKrInclVatToOreExcl(krInclVat: number): number {
  if (!Number.isFinite(krInclVat)) return 0;
  return Number(((krInclVat / 1.25) * 100).toFixed(6));
}

/**
 * Kortets påslag: påslag + rörliga kostnader + rabatt, i kr/kWh exkl. moms.
 * Rabatten är redan negativ. Certifikat ingår inte i den här siffran.
 */
export function cardPaslagKrExclVat(parts: {
  markupOreExcl?: number;
  variableCostsOreExcl?: number;
  /** Redan tecknad: negativ rabatt sänker påslaget. */
  discountOreExcl?: number;
}): number {
  const ore =
    (Number.isFinite(parts.markupOreExcl) ? parts.markupOreExcl! : 0) +
    (Number.isFinite(parts.variableCostsOreExcl) ? parts.variableCostsOreExcl! : 0) +
    (Number.isFinite(parts.discountOreExcl) ? parts.discountOreExcl! : 0);
  return Number((ore / 100).toFixed(6));
}

/** Hela kWh-tillägget för en kostnadsuppskattning: påslag + rörliga kostnader + certifikat + rabatt. */
export function fullEnergyAdderKrInclVat(parts: {
  markupOreExcl?: number;
  variableCostsOreExcl?: number;
  certificateOreExcl?: number;
  /** Redan tecknad: negativ rabatt sänker tillägget. */
  discountOreExcl?: number;
}): number {
  const ore =
    (Number.isFinite(parts.markupOreExcl) ? parts.markupOreExcl! : 0) +
    (Number.isFinite(parts.variableCostsOreExcl) ? parts.variableCostsOreExcl! : 0) +
    (Number.isFinite(parts.certificateOreExcl) ? parts.certificateOreExcl! : 0) +
    (Number.isFinite(parts.discountOreExcl) ? parts.discountOreExcl! : 0);
  return markupOreExclToKrInclVat(ore);
}
