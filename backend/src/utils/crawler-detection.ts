/**
 * Heuristic classifier for search-engine crawlers, link-preview bots, monitoring probes,
 * and common HTTP client libraries, used only to exclude non-human traffic from the
 * privacy-minimal property-view counter. Never used for access control or security decisions.
 */
const CRAWLER_USER_AGENT_PATTERN =
  /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|discordbot|slackbot|embedly|quora link preview|outbrain|pinterest|vkshare|w3c_validator|uptime|headlesschrome|phantomjs|curl\/|wget\/|python-requests|python-urllib|node-fetch|axios\/|go-http-client|okhttp|postmanruntime|libwww-perl|scrapy|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|bytespider|yandexbot|baiduspider|duckduckbot|applebot/i;

/** Matches browser speculative-prefetch signals so a prefetched (never-viewed) page is not counted. */
const PREFETCH_HEADER_PATTERN = /prefetch|prerender/i;

/**
 * Returns true only for requests that plausibly represent a human viewing the page:
 * a non-empty, non-crawler User-Agent and no browser prefetch/prerender signal.
 */
export function isEligiblePropertyViewRequest(
  userAgent: string | undefined,
  purposeHeaders: Array<string | undefined>,
): boolean {
  if (!userAgent || userAgent.trim().length === 0) return false;
  if (CRAWLER_USER_AGENT_PATTERN.test(userAgent)) return false;
  if (purposeHeaders.some((value) => value && PREFETCH_HEADER_PATTERN.test(value))) return false;
  return true;
}
