import { render, screen } from "@testing-library/react";
import SalesysEmbedModal from "@/components/SalesysEmbedModal";
import { getSalesysFormForProvider, SALESYS_EMBED_ORIGIN } from "@/lib/salesys-forms";

const form = getSalesysFormForProvider("Cheap Energy");
if (!form) throw new Error("Cheap Energy form missing");

function postFromIframe(iframe: HTMLIFrameElement, data: unknown, origin = SALESYS_EMBED_ORIGIN) {
  window.dispatchEvent(
    new MessageEvent("message", {
      origin,
      data,
      source: iframe.contentWindow,
    })
  );
}

describe("SalesysEmbedModal salesys_redirect", () => {
  const gtag = jest.fn();

  beforeEach(() => {
    gtag.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    window.scrollTo = () => {};
    window.gtag = gtag;
    jest.useFakeTimers();
    localStorage.setItem(
      "elbespararen_cookie_consent",
      JSON.stringify({ analytics: true, timestamp: 1 })
    );
    sessionStorage.setItem(
      "elbespararen_utm_v1",
      JSON.stringify({
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "november",
      })
    );
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    delete window.gtag;
  });

  it("sends salesys_redirect once and navigates only after the hit is queued", () => {
    render(
      <SalesysEmbedModal
        open
        onClose={() => {}}
        form={form!}
        providerName="Cheap Energy"
        providerId="cheap-1"
        contractType="rörligt"
        pageContext="contracts"
      />
    );

    const iframe = document.querySelector("iframe");
    expect(iframe).toBeTruthy();

    const redirectUrl = "https://avtal.salesys.se/offer/abc";
    postFromIframe(iframe as HTMLIFrameElement, {
      type: "redirect",
      context: "submit",
      url: redirectUrl,
    });
    postFromIframe(iframe as HTMLIFrameElement, {
      type: "redirect",
      context: "submit",
      url: redirectUrl,
    });

    const redirectCalls = gtag.mock.calls.filter((call) => call[1] === "salesys_redirect");
    expect(redirectCalls).toHaveLength(1);
    expect(redirectCalls[0][2]).toEqual(
      expect.objectContaining({
        provider: "Cheap Energy",
        contract_type: "rörligt",
        source: "newsletter",
        medium: "email",
        campaign: "november",
        redirect_host: "avtal.salesys.se",
        transport_type: "beacon",
      })
    );
    // The page must stay put until gtag accepts the hit. The fallback timer
    // has not elapsed, so navigation has not been requested yet.
    expect(typeof redirectCalls[0][2].event_callback).toBe("function");
    expect(jest.getTimerCount()).toBeGreaterThan(0);
  });

  it("ignores a redirect message that did not come from the SaleSys iframe", () => {
    render(
      <SalesysEmbedModal
        open
        onClose={() => {}}
        form={form!}
        providerName="Cheap Energy"
        providerId="cheap-1"
      />
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        data: { type: "redirect", url: "https://evil.example/phish" },
        source: window,
      })
    );

    expect(gtag.mock.calls.some((call) => call[1] === "salesys_redirect")).toBe(false);
  });
});
