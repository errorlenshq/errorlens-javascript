# Changelog

All three packages (`@errorlenshq/core`, `@errorlenshq/node`, `@errorlenshq/browser`) share one version.

## Unreleased

- Browser: web vitals (LCP, FCP, CLS, TTFB) are sent as standard `measurements` on the page-load transaction, so ErrorLens shows them under Performance → Web vitals.
- Browser: Interaction to Next Paint (INP) is measured and sent when the visitor leaves the page, or changes route in a single-page app, as a span for that page.
- Browser: resource spans carry the decoded size and Chrome's render-blocking status, so ErrorLens can point out large and render-blocking files.
- Browser: session replay with rrweb (pass `{ record }` from rrweb under `replay`). Text and inputs are masked and media is blocked by default, in the browser. Sessions can be recorded from the start (`sessionSampleRate`) or kept in memory for a minute and sent only when an error happens (`onErrorSampleRate`). Errors carry the replay id.
- Custom metrics: `metrics.increment()`, `gauge()`, `distribution()` and `timing()`, with tags. Values are added up in memory and sent every 10 seconds (and when the page is hidden).
- Core: `transaction.setMeasurement(name, value, unit)` and `client.captureSpan(…)` for standalone spans.

## 1.0.4

- Browser: reports that can't be sent because of the network (offline, a dropped mobile or HTTP/3 connection) are kept in `localStorage` (up to 30, for 24 hours) and sent 30 seconds later, when the browser is back online, or on the next page load. `offlineQueue: false` turns this off.

## 1.0.3

- Browser: a report whose upload fails because of the network is retried once. HTTP error answers are never retried.
- Stack traces keep function names from code run by `eval` / `new Function` (marked as not your own code).
- `allowUrls` / `denyUrls` judge real script URLs only.

## 1.0.2

- Every package exports `./package.json`, for bundlers and version checks.

## 1.0.1

- First release published from GitHub Actions with npm provenance.

## 1.0.0

- First release: errors, breadcrumbs, scopes, tracing with W3C `traceparent`, structured logs, cron monitors and secret scrubbing for Node.js (Express, Fastify, Koa, Hapi, serverless) and browsers. No dependencies.
