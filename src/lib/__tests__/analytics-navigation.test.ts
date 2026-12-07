import { trackEventBeforeNavigation } from "@/lib/analytics";

describe("trackEventBeforeNavigation", () => {
  const gtag = jest.fn();
  const sendBeacon = jest.fn(() => true);
  let fetchMock: jest.Mock;

  beforeEach(() => {
    gtag.mockReset();
    sendBeacon.mockReset();
    sendBeacon.mockReturnValue(true);
    localStorage.clear();
    document.cookie = "_ga=; max-age=0";
    document.cookie = "_ga_N8JHZQV6CT=; max-age=0";
    window.gtag = gtag;
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeacon,
    });
    fetchMock = jest.fn(() => Promise.resolve({ ok: true }));
    window.fetch = fetchMock as unknown as typeof fetch;
    localStorage.setItem(
      "elbespararen_cookie_consent",
      JSON.stringify({ analytics: true, timestamp: 1 })
    );
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.gtag;
  });

  it("queues a collect beacon and only then continues", () => {
    document.cookie = "_ga=GA1.1.111.222";
    document.cookie = "_ga_N8JHZQV6CT=GS2.1.s1700000000$o3$g1$t1700000000$j60$l0$h0";
    const onDone = jest.fn();
    trackEventBeforeNavigation(
      "salesys_redirect",
      { provider: "Cheap Energy", transport_type: "beacon" },
      onDone
    );

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const hit = new URL(sendBeacon.mock.calls[0][0] as string);
    expect(hit.origin + hit.pathname).toBe("https://www.google-analytics.com/g/collect");
    expect(hit.searchParams.get("en")).toBe("salesys_redirect");
    expect(hit.searchParams.get("tid")).toBe("G-N8JHZQV6CT");
    expect(hit.searchParams.get("cid")).toBe("111.222");
    expect(hit.searchParams.get("sid")).toBe("1700000000");
    expect(hit.searchParams.get("sct")).toBe("3");
    expect(hit.searchParams.get("ep.provider")).toBe("Cheap Energy");
    expect(hit.searchParams.get("transport_type")).toBeNull();
    expect(hit.searchParams.get("ep.transport_type")).toBeNull();
    expect(gtag).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();

    jest.advanceTimersByTime(0);
    expect(onDone).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("uses fetch keepalive when sendBeacon refuses the hit", () => {
    document.cookie = "_ga=GA1.1.111.222";
    sendBeacon.mockReturnValue(false);
    const onDone = jest.fn();
    trackEventBeforeNavigation("salesys_redirect", { provider: "Svekraft" }, onDone);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("en=salesys_redirect"),
      expect.objectContaining({ method: "POST", keepalive: true })
    );
    expect(gtag).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(0);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("falls back to gtag until the client id exists, without transport_type", () => {
    const onDone = jest.fn();
    trackEventBeforeNavigation("salesys_redirect", { provider: "Svekraft" }, onDone, 1000);

    expect(sendBeacon).not.toHaveBeenCalled();
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "salesys_redirect",
      expect.objectContaining({ provider: "Svekraft" })
    );
    const params = gtag.mock.calls[0][2] as { transport_type?: string; event_callback: () => void };
    expect(params.transport_type).toBeUndefined();
    expect(onDone).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1199);
    expect(onDone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("continues immediately when analytics consent is missing", () => {
    document.cookie = "_ga=GA1.1.111.222";
    localStorage.setItem(
      "elbespararen_cookie_consent",
      JSON.stringify({ analytics: false, timestamp: 1 })
    );
    const onDone = jest.fn();
    trackEventBeforeNavigation("salesys_redirect", { provider: "Energi2" }, onDone);

    expect(sendBeacon).not.toHaveBeenCalled();
    expect(gtag).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
