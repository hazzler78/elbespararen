import { readFirstTouchAttribution } from "@/lib/utm-passthrough";

describe("readFirstTouchAttribution", () => {
  const originalReferrer = document.referrer;

  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(document, "referrer", {
      configurable: true,
      get: () => "",
    });
  });

  afterAll(() => {
    Object.defineProperty(document, "referrer", {
      configurable: true,
      get: () => originalReferrer,
    });
  });

  it("uses utm_* stored on landing", () => {
    sessionStorage.setItem(
      "elbespararen_utm_v1",
      JSON.stringify({
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "november",
      })
    );
    Object.defineProperty(document, "referrer", {
      configurable: true,
      get: () => "https://www.google.com/search?q=el",
    });

    expect(readFirstTouchAttribution()).toEqual({
      source: "newsletter",
      medium: "email",
      campaign: "november",
    });
  });

  it("falls back to document.referrer when no utm was stored", () => {
    Object.defineProperty(document, "referrer", {
      configurable: true,
      get: () => "https://www.google.com/search?q=elavtal",
    });

    expect(readFirstTouchAttribution()).toEqual({
      source: "https://www.google.com/search?q=elavtal",
      medium: "referral",
      campaign: "(not set)",
    });
  });

  it("marks a visit with neither utm nor referrer as direct", () => {
    expect(readFirstTouchAttribution()).toEqual({
      source: "(direct)",
      medium: "(none)",
      campaign: "(not set)",
    });
  });
});
