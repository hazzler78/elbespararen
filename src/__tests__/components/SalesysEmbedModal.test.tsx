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
  const sendBeacon = jest.fn(() => true);

  beforeEach(() => {
    gtag.mockReset();
    sendBeacon.mockReset();
    sendBeacon.mockReturnValue(true);
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = "_ga=GA1.1.111.222";
    window.scrollTo = () => {};
    window.gtag = gtag;
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeacon,
    });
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

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const hit = new URL(sendBeacon.mock.calls[0][0] as string);
    expect(hit.searchParams.get("en")).toBe("salesys_redirect");
    expect(hit.searchParams.get("ep.provider")).toBe("Cheap Energy");
    expect(hit.searchParams.get("ep.contract_type")).toBe("rörligt");
    expect(hit.searchParams.get("ep.source")).toBe("newsletter");
    expect(hit.searchParams.get("ep.medium")).toBe("email");
    expect(hit.searchParams.get("ep.campaign")).toBe("november");
    expect(hit.searchParams.get("ep.redirect_host")).toBe("avtal.salesys.se");
    expect(gtag.mock.calls.some((call) => call[1] === "salesys_redirect")).toBe(false);
    // Navigation waits until the next turn, after the beacon is queued.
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

    expect(sendBeacon).not.toHaveBeenCalled();
    expect(gtag.mock.calls.some((call) => call[1] === "salesys_redirect")).toBe(false);
  });

  it("fires salesys_step once per distinct stepIndex", () => {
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

    postFromIframe(iframe as HTMLIFrameElement, { type: "stepChanged", stepIndex: 3 });
    postFromIframe(iframe as HTMLIFrameElement, { type: "stepChanged", stepIndex: 3 });

    const stepCalls = gtag.mock.calls.filter((call) => call[1] === "salesys_step");
    expect(stepCalls).toHaveLength(1);
    expect(stepCalls[0][0]).toBe("event");
    expect(stepCalls[0][2]).toEqual(expect.objectContaining({ step_index: 3 }));
  });
});
