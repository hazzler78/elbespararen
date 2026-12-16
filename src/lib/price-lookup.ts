import { markupKrInclVatToOreExcl, markupOreExclToKrInclVat } from "@/lib/variable-markup";

export { markupKrInclVatToOreExcl };

export type PriceLookupSource = "live" | "cache" | "database" | "unknown";

export function hasUsableLookupMarkup(data: {
  source?: string;
  surcharge?: number;
}): boolean {
  const source = data.source as PriceLookupSource | undefined;
  if (source === "unknown" || source === undefined) return false;
  return typeof data.surcharge === "number" && Number.isFinite(data.surcharge);
}

/** Verifierar att db-påslag och visat kr-värde är inverserbara (inom flyttalsfel). */
export function markupKrMatchesOreExcl(krInclVat: number, oreExcl: number): boolean {
  return Math.abs(markupOreExclToKrInclVat(oreExcl) - krInclVat) < 1e-6;
}

export type PaslagIncludes = "net" | "markup";

/**
 * Live- och cache-svar med hela nettot visas exkl. moms.
 * Databasreserven är bara sparat påslag inkl. moms och ska inte räknas om till netto.
 * Äldre cache-rader utan flagga räknas som netto bara när rörliga kostnader eller rabatt finns.
 */
export function isNetLookupPaslag(data: {
  source?: string;
  paslagIncludes?: PaslagIncludes;
  variableCosts?: number;
  discount?: number;
}): boolean {
  if (data.paslagIncludes === "markup" || data.source === "database" || data.source === "unknown") {
    return false;
  }
  if (data.paslagIncludes === "net" || data.source === "live") return true;
  const variableCosts = Number.isFinite(data.variableCosts) ? data.variableCosts! : 0;
  const discount = Number.isFinite(data.discount) ? data.discount! : 0;
  return variableCosts !== 0 || discount !== 0;
}

export interface CardVariableProduct {
  type?: string;
  binding_period_months?: number;
  components?: {
    monthly_fee?: number;
    customer_discount_per_month?: number;
    markup?: number;
    variable_costs?: number;
    /** Positiv rabatt i källan. Uppslaget vänder tecknet. */
    discount?: number;
    usage_tier?: { min_kwh?: number; max_kwh?: number };
  };
  breakdown?: {
    energy_price_excl_vat?: number;
    monthly_fee?: number;
    total_price?: number;
    vat?: number;
  };
}

/**
 * Kortet och beräknad kostnad använder månadspris när det finns — samma produkt
 * som SaleSys-formuläret — även om kvartspris är billigare. Annars kvartspris,
 * och om det saknas timpris. Inom en kategori vinner lägst årskostnad.
 */
export function selectCardVariableProduct<T extends CardVariableProduct>(
  products: T[] | null | undefined,
  annualKwh: number,
  spotOre: number
): T | null {
  const unbound = (products ?? []).filter((product) => (product?.binding_period_months ?? 0) === 0);
  const ofType = (type: string) => unbound.filter((product) => product.type === type);
  const yearlyCost = (product: T) => {
    const fee = Math.max(
      0,
      Number(product?.components?.monthly_fee ?? 0) -
        Number(product?.components?.customer_discount_per_month ?? 0)
    );
    const energy = Number(product?.breakdown?.energy_price_excl_vat);
    const adderOre = Number.isFinite(energy) && Number.isFinite(spotOre) ? energy - spotOre : 0;
    const kwh = Number.isFinite(annualKwh) ? annualKwh : 0;
    return fee * 12 + (adderOre * kwh) / 100;
  };
  const cheapest = (list: T[]): T | null =>
    list.reduce<T | null>((best, product) => {
      if (!best || yearlyCost(product) < yearlyCost(best)) return product;
      return best;
    }, null);

  const monthly = cheapest(ofType("monthly"));
  if (monthly) return monthly;
  const quarterHourly = ofType("quarter_hourly");
  return cheapest(quarterHourly.length ? quarterHourly : ofType("hourly"));
}
