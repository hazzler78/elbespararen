/**
 * Google Analytics Event Tracking
 * Only tracks if analytics consent is given and analytics is enabled
 */

import { hasAnalyticsConsent } from './cookie-consent';

/**
 * GA4 measurement IDs per site (hardcoded; NEXT_PUBLIC_GA_ID is intentionally ignored).
 * Samma app kör både elbespararen.se och elchef.se, men varje domän har sin
 * egen GA4-egendom: elchef.se rapporterar till Elens Robin Hoods egendom
 * (G-SLJHDTCJJ1), övriga domäner till Elbespararens (G-N8JHZQV6CT).
 */
export const GA_MEASUREMENT_ID_ELBESPARAREN: string = 'G-N8JHZQV6CT';
export const GA_MEASUREMENT_ID_ELCHEF: string = 'G-SLJHDTCJJ1';

/** Default-ID (Elbespararen) – används server-side och som fallback. */
export const GA_MEASUREMENT_ID: string = GA_MEASUREMENT_ID_ELBESPARAREN;

/** Välj GA4-egendom efter domännamn. */
export function gaMeasurementIdForHostname(hostname: string): string {
  return hostname === 'elchef.se' || hostname === 'www.elchef.se'
    ? GA_MEASUREMENT_ID_ELCHEF
    : GA_MEASUREMENT_ID_ELBESPARAREN;
}

/** Aktivt GA4-ID för sidan som visas just nu (webbläsaren). */
export function activeGaMeasurementId(): string {
  if (typeof window === 'undefined') return GA_MEASUREMENT_ID;
  return gaMeasurementIdForHostname(window.location.hostname);
}
/** GA is on unless explicitly disabled with NEXT_PUBLIC_ENABLE_GA=false */
export const GA_ENABLED: boolean = process.env.NEXT_PUBLIC_ENABLE_GA !== 'false';

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    dataLayer?: any[];
    ttq?: any; // TikTok Pixel
  }
}

/**
 * Check if Google Analytics is enabled and consent is given
 */
export function isAnalyticsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  
  if (!GA_ENABLED || !GA_MEASUREMENT_ID) return false;
  
  // Check if user has given consent
  return hasAnalyticsConsent();
}

/**
 * Track a Google Analytics event
 */
export function trackEvent(
  action: string,
  category: string,
  label?: string,
  value?: number
): void {
  if (!isAnalyticsEnabled() || !window.gtag) return;
  
  try {
    window.gtag('event', action, {
      event_category: category,
      event_label: label,
      value: value,
    });
  } catch (error) {
    console.error('Failed to track event:', error);
  }
}

/**
 * Track page view
 */
export function trackPageView(path: string): void {
  if (!isAnalyticsEnabled() || !window.gtag) return;
  
  try {
    window.gtag('config', GA_MEASUREMENT_ID, {
      page_path: path,
    });
  } catch (error) {
    console.error('Failed to track page view:', error);
  }
}

/**
 * Track custom event with custom parameters
 */
export function trackCustomEvent(eventName: string, parameters?: Record<string, any>): void {
  if (!isAnalyticsEnabled() || !window.gtag) return;
  
  try {
    window.gtag('event', eventName, parameters || {});
  } catch (error) {
    console.error('Failed to track custom event:', error);
  }
}

const GA_PARAM_MAX = 100;

/** Client id gtag stored in the first-party `_ga` cookie, or null. */
function readGaClientId(): string | null {
  const match = document.cookie.match(/(?:^|; )_ga=GA\d+\.\d+\.(\d+\.\d+)/);
  return match ? match[1] : null;
}

/** Session id and session count from `_ga_<measurement id>`. */
function readGaSession(): { sid?: string; sct?: string } {
  const cookieName = '_ga_' + GA_MEASUREMENT_ID.slice(2);
  const match = document.cookie.match(new RegExp('(?:^|; )' + cookieName + '=([^;]+)'));
  if (!match) return {};
  const sid = match[1].match(/\.s(\d+)/);
  const sct = match[1].match(/\$o(\d+)/);
  return {
    sid: sid ? sid[1] : undefined,
    sct: sct ? sct[1] : undefined,
  };
}

/**
 * Hand a GA4 collect hit to the browser so it survives navigation.
 * Returns false when there is no client id yet (gtag has not set a cookie).
 */
function deliverGa4Hit(
  eventName: string,
  parameters: Record<string, unknown> | undefined
): boolean {
  const cid = readGaClientId();
  if (!cid || !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(eventName)) return false;

  const params = new URLSearchParams({
    v: '2',
    tid: GA_MEASUREMENT_ID,
    cid,
    en: eventName,
    dl: window.location.href,
    seg: '1',
  });
  if (document.title) params.set('dt', document.title.slice(0, 150));
  const session = readGaSession();
  if (session.sid) params.set('sid', session.sid);
  if (session.sct) params.set('sct', session.sct);

  for (const [key, value] of Object.entries(parameters || {})) {
    if (value == null || typeof value === 'function') continue;
    if (key === 'transport_type' || key === 'event_callback' || key === 'event_timeout') {
      continue;
    }
    const safeKey = key.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
    if (!safeKey) continue;
    const text = String(value).slice(0, GA_PARAM_MAX);
    if (!text) continue;
    const prefix = typeof value === 'number' && Number.isFinite(value) ? 'epn.' : 'ep.';
    params.set(prefix + safeKey, text);
  }

  const url = 'https://www.google-analytics.com/g/collect?' + params.toString();
  try {
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url)) {
      return true;
    }
  } catch {
    // sendBeacon can throw if the URL is rejected; try fetch next.
  }
  try {
    void window.fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Queue a GA4 event that must survive an immediate navigation.
 *
 * gtag.js batches hits, and event_callback runs before any collect request
 * exists. Passing transport_type "beacon" does not change that: current
 * gtag.js ignores the field and the hit is never sent. navigator.sendBeacon
 * to /g/collect does survive location changes. onDone runs on the next turn
 * so the beacon is queued first. Without a client id, fall back to gtag and
 * the timeout. If analytics is off, onDone runs now.
 */
export function trackEventBeforeNavigation(
  eventName: string,
  parameters: Record<string, unknown> | undefined,
  onDone: () => void,
  timeoutMs = 1000
): void {
  let finished = false;
  const timers: number[] = [];

  function finish() {
    if (finished) return;
    finished = true;
    for (const id of timers) window.clearTimeout(id);
    onDone();
  }

  function later(ms: number) {
    timers.push(window.setTimeout(finish, ms));
  }

  // Safety net if neither beacon nor gtag ever completes.
  later(timeoutMs + 200);

  if (!isAnalyticsEnabled()) {
    finish();
    return;
  }

  try {
    if (deliverGa4Hit(eventName, parameters)) {
      later(0);
      return;
    }
  } catch (error) {
    console.error('Failed to track event:', error);
  }

  if (!window.gtag) {
    finish();
    return;
  }

  try {
    window.gtag('event', eventName, {
      ...(parameters || {}),
      event_callback: finish,
      event_timeout: timeoutMs,
    });
  } catch (error) {
    console.error('Failed to track event:', error);
    finish();
  }
}

/**
 * Predefined events for common actions
 */
export const AnalyticsEvents = {
  // Bill upload
  billUploaded: (success: boolean) => 
    trackEvent('bill_upload', 'engagement', success ? 'success' : 'failed'),
  
  // Lead creation
  leadCreated: () => 
    trackEvent('lead_created', 'conversion', 'contact_form'),
  
  // Newsletter subscription
  newsletterSubscribed: () => 
    trackEvent('newsletter_subscribed', 'engagement', 'newsletter'),
  
  // Switch request
  switchRequestStarted: () => 
    trackEvent('switch_request_started', 'engagement', 'provider_switch'),
  
  switchRequestCompleted: (providerName?: string) => 
    trackEvent('switch_request_completed', 'conversion', providerName || 'provider_switch'),
  
  // Page interactions
  contactFormOpened: () => 
    trackEvent('contact_form_opened', 'engagement', 'contact'),
  
  providerComparisonViewed: () => 
    trackEvent('provider_comparison_viewed', 'engagement', 'comparison'),
  
  // Errors
  errorOccurred: (errorType: string) => 
    trackEvent('error_occurred', 'error', errorType),

  // Chat interactions
  chatOpened: () => 
    trackEvent('chat_opened', 'engagement', 'chat'),
  
  chatMessageSent: (hasContext?: boolean) => 
    trackEvent('chat_message_sent', 'engagement', hasContext ? 'with_context' : 'without_context'),
  
  chatMessageReceived: (responseTimeMs?: number) => 
    trackEvent('chat_message_received', 'engagement', 'ai_response', responseTimeMs),
  
  chatError: (errorType: string) => 
    trackEvent('chat_error', 'error', errorType),

  // Premium conversion funnel
  premiumCtaClicked: (source: string) =>
    trackEvent('premium_cta_click', 'conversion', source),

  premiumCheckoutStarted: () =>
    trackEvent('premium_checkout_started', 'conversion', 'stripe'),

  premiumPageViewed: () =>
    trackEvent('premium_page_view', 'engagement', 'premium'),

  /** User opened in-page SaleSys embed (after contract_click on SaleSys providers). */
  salesysOpened: (params: Record<string, unknown>) =>
    trackCustomEvent('salesys_opened', params),

  /** SaleSys iframe stepChanged — how far the visitor got inside the embed. */
  salesysStep: (params: Record<string, unknown>) =>
    trackCustomEvent('salesys_step', params),

  /**
   * SaleSys iframe postMessage redirect — best-effort completion proxy.
   * Pass onSent when the page is about to navigate; the collect beacon is
   * queued before onSent runs.
   */
  salesysRedirect: (params: Record<string, unknown>, onSent?: () => void) => {
    if (onSent) {
      trackEventBeforeNavigation('salesys_redirect', params, onSent);
      return;
    }
    trackCustomEvent('salesys_redirect', params);
  },

  /** Off-site affiliate redirect (non-SaleSys providers). */
  affiliateRedirect: (params: Record<string, unknown>) =>
    trackCustomEvent('affiliate_redirect', params),
};

