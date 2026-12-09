import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const { db } = await import("../lib/db.ts");
const { APP_SESSION_COOKIE, createAppSession } = await import("../lib/app-session.ts");
const sql = db();
const rows = await sql`
  select shop_domain, build_status
  from shops
  where connection_status = 'connected'
    and refresh_token_expires_at > now()
  order by updated_at desc
  limit 1
`;
if (!rows[0]) throw new Error("No active connected shop is available for the smoke test");

const shop = String(rows[0].shop_domain);
const expectedPath = String(rows[0].build_status) === "complete" ? "/products" : "/build";
const cookie = `${APP_SESSION_COOKIE}=${createAppSession(shop)}`;
const origin = process.env.APP_URL || "https://www.buildmystore.dev";

const home = await fetch(`${origin}/app?shop=${encodeURIComponent(shop)}`, { headers: { cookie } });
const html = await home.text();
if (!home.ok || !html.includes(expectedPath) || html.includes("/store-color")) {
  throw new Error("Connected app home still routes into pre-install onboarding");
}

const install = await fetch(`${origin}/api/shopify/install?shop=${encodeURIComponent(shop)}`, {
  headers: { cookie },
  redirect: "manual",
});
const location = install.headers.get("location") || "";
if (install.status < 300 || install.status >= 400 || !location.includes(expectedPath)) {
  throw new Error(`Connected install bypass failed with status ${install.status}`);
}

console.log(`live connected-shop regression: ok (${expectedPath})`);
