import { formatPricePerKwh } from "../calculations";
import {
  hasUsableLookupMarkup,
  isNetLookupPaslag,
  markupKrMatchesOreExcl,
  selectCardVariableProduct,
  type CardVariableProduct,
} from "../price-lookup";
import { cardPaslagKrExclVat, markupKrInclVatToOreExcl, markupOreExclToKrInclVat } from "../variable-markup";

describe("price lookup helpers", () => {
  test("database-påslag går att runda tillbaka", () => {
    expect(markupKrInclVatToOreExcl(0.1349)).toBeCloseTo(10.792, 3);
    expect(markupKrMatchesOreExcl(0.1349, 10.792)).toBe(true);
  });

  test("hasUsableLookupMarkup skiljer unknown från database", () => {
    expect(hasUsableLookupMarkup({ source: "unknown" })).toBe(false);
    expect(hasUsableLookupMarkup({ source: "unknown", surcharge: 0 })).toBe(false);
    expect(hasUsableLookupMarkup({ source: "database", surcharge: 10.79 })).toBe(true);
    expect(hasUsableLookupMarkup({ source: "live", surcharge: 0 })).toBe(true);
  });

  test("databasreserven är inte nettopåslag", () => {
    expect(isNetLookupPaslag({ source: "database", paslagIncludes: "markup", variableCosts: 0, discount: 0 })).toBe(false);
    expect(isNetLookupPaslag({ source: "cache", paslagIncludes: "markup" })).toBe(false);
    expect(isNetLookupPaslag({ source: "cache", variableCosts: 0, discount: 0 })).toBe(false);
    expect(isNetLookupPaslag({ source: "live", paslagIncludes: "net", variableCosts: 11.15, discount: -16.9 })).toBe(true);
    expect(isNetLookupPaslag({ source: "cache", variableCosts: 12.9, discount: 0 })).toBe(true);
  });

  test("Cheap Energy SE3 använder månadspris och blir −5,36 öre/kWh", () => {
    const spot = 185.13;
    const products = se3Products(spot, {
      monthly: { markup: 0.39, variable_costs: 11.15, discount: 16.9 },
      quarter: { markup: 0.39, variable_costs: 9.15, discount: 8.2 },
    });
    const chosen = selectCardVariableProduct(products, 4800, spot);
    expect(chosen?.type).toBe("monthly");
    expect(formatPricePerKwh(paslagFromProduct(chosen!))).toBe("−5,36 öre/kWh");
  });

  test("Svekraft SE3 föredrar månadspris 12,90 framför billigare kvartspris 9,90", () => {
    const spot = 185.13;
    const products = se3Products(spot, {
      monthly: { markup: 0, variable_costs: 12.9, discount: 0 },
      quarter: { markup: 0, variable_costs: 9.9, discount: 0 },
    });
    const chosen = selectCardVariableProduct(products, 4800, spot);
    const quarter = products.find((product) => product.type === "quarter_hourly")!;
    expect(yearlyEnergyOre(quarter, spot)).toBeLessThan(yearlyEnergyOre(chosen!, spot));
    expect(chosen?.type).toBe("monthly");
    expect(formatPricePerKwh(paslagFromProduct(chosen!))).toBe("12,90 öre/kWh");
    expect(formatPricePerKwh(paslagFromProduct(quarter))).toBe("9,90 öre/kWh");
  });

  test("Fortum, Tibber och Skellefteå Kraft db-värden", () => {
    const cases = [
      { name: "Fortum", kr: 0.1349 },
      { name: "Tibber", kr: 0.119 },
      { name: "Skellefteå Kraft", kr: 0.075 },
    ];
    for (const { kr } of cases) {
      const ore = markupKrInclVatToOreExcl(kr);
      expect(markupOreExclToKrInclVat(ore)).toBeCloseTo(kr, 6);
    }
  });

  test("utan månadspris används kvartspris", () => {
    const products: CardVariableProduct[] = [
      {
        type: "hourly",
        binding_period_months: 0,
        components: { markup: 0, variable_costs: 1, discount: 0 },
        breakdown: { energy_price_excl_vat: 1 },
      },
      {
        type: "quarter_hourly",
        binding_period_months: 0,
        components: { markup: 1, variable_costs: 2, discount: 0 },
        breakdown: { energy_price_excl_vat: 3 },
      },
    ];
    expect(selectCardVariableProduct(products, 4800, 0)?.type).toBe("quarter_hourly");
  });
});

function se3Products(
  spot: number,
  parts: {
    monthly: { markup: number; variable_costs: number; discount: number };
    quarter: { markup: number; variable_costs: number; discount: number };
  }
): CardVariableProduct[] {
  const unbound = (
    type: "monthly" | "quarter_hourly",
    components: { markup: number; variable_costs: number; discount: number }
  ): CardVariableProduct => {
    const net = components.markup + components.variable_costs - components.discount;
    return {
      type,
      binding_period_months: 0,
      components: { ...components, monthly_fee: 47.2 },
      breakdown: { energy_price_excl_vat: spot + net },
    };
  };
  return [
    { type: "fixed", binding_period_months: 12 },
    unbound("quarter_hourly", parts.quarter),
    unbound("monthly", parts.monthly),
  ];
}

function paslagFromProduct(product: CardVariableProduct): number {
  const components = product.components ?? {};
  return cardPaslagKrExclVat({
    markupOreExcl: components.markup,
    variableCostsOreExcl: components.variable_costs,
    discountOreExcl: -Number(components.discount ?? 0),
  });
}

function yearlyEnergyOre(product: CardVariableProduct, spot: number): number {
  return Number(product.breakdown?.energy_price_excl_vat) - spot;
}
