import { trackEventBeforeNavigation } from "@/lib/analytics";

describe("trackEventBeforeNavigation", () => {
  const gtag = jest.fn();

  beforeEach(() => {
    gtag.mockReset();
    localStorage.clear();
    window.gtag = gtag;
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

  it("does not continue until gtag has accepted the hit", () => {
    const onDone = jest.fn();
    trackEventBeforeNavigation(
      "salesys_redirect",
      { provider: "Cheap Energy" },
      onDone
    );

    expect(gtag).toHaveBeenCalledWith(
      "event",
      "salesys_redirect",
      expect.objectContaining({
        provider: "Cheap Energy",
        transport_type: "beacon",
      })
    );
    expect(onDone).not.toHaveBeenCalled();

    const params = gtag.mock.calls[0][2] as {
      event_callback: () => void;
    };
    params.event_callback();
    expect(onDone).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("continues after the timeout if gtag never calls back", () => {
    const onDone = jest.fn();
    trackEventBeforeNavigation("salesys_redirect", { provider: "Svekraft" }, onDone, 1000);

    jest.advanceTimersByTime(1199);
    expect(onDone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("continues immediately when analytics consent is missing", () => {
    localStorage.setItem(
      "elbespararen_cookie_consent",
      JSON.stringify({ analytics: false, timestamp: 1 })
    );
    const onDone = jest.fn();
    trackEventBeforeNavigation("salesys_redirect", { provider: "Energi2" }, onDone);

    expect(gtag).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
