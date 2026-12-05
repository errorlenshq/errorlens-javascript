import * as ErrorLens from "@errorlenshq/node";

ErrorLens.init({ dsn: process.env.ERRORLENS_DSN, release: "app@1.2.3", environment: "test" });
ErrorLens.metrics.increment("orders.placed", 1, { tags: { plan: "pro" } });
ErrorLens.metrics.increment("orders.placed", 2, { tags: { plan: "pro" } });
ErrorLens.metrics.gauge("queue.depth", 5);
ErrorLens.metrics.gauge("queue.depth", 3);
ErrorLens.metrics.distribution("checkout.latency", 120.5, { unit: "millisecond" });
ErrorLens.metrics.distribution("checkout.latency", 80, { unit: "millisecond" });
ErrorLens.metrics.increment("logins", 1, { tags: { api_key: "secret", note: "a,b|c" } });
ErrorLens.metrics.increment("bad", NaN);
await ErrorLens.metrics.timing("import.run", async () => new Promise((r) => setTimeout(r, 5)));
console.log("flushed", await ErrorLens.flush(2000));
