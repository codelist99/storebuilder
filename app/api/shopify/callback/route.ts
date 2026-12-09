import { NextRequest, NextResponse } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { normalizeShop, verifyShopifyHmac } from "@/lib/shopify";
import { APP_SESSION_COOKIE, createAppSession } from "@/lib/app-session";
import { connectedShopDestination } from "@/lib/shopify-flow";

export async function GET(request: NextRequest) {
  const shop = normalizeShop(request.nextUrl.searchParams.get("shop"));
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const stateCookie = request.cookies.get("shopify_oauth_state")?.value;
  const leadCookie = request.cookies.get("shopify_lead_id")?.value || "";
  const leadId = /^[0-9a-f-]{36}$/i.test(leadCookie) ? leadCookie : null;
  if (!shop || !code || !state || state !== stateCookie || !verifyShopifyHmac(request.nextUrl)) {
    return NextResponse.json({ error: "Invalid Shopify authorization response" }, { status: 400 });
  }
  const clientId = process.env.SHOPIFY_API_KEY;
  const clientSecret = process.env.SHOPIFY_API_SECRET;
  if (!clientId || !clientSecret) return NextResponse.json({ error: "Shopify app is not configured" }, { status: 503 });

  const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, expiring: "1" }),
    cache: "no-store"
  });
  if (!tokenResponse.ok) return NextResponse.json({ error: "Shopify token exchange failed" }, { status: 502 });
  const token = await tokenResponse.json() as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    scope?: string;
  };
  if (!token.access_token || !token.refresh_token || !token.expires_in || !token.refresh_token_expires_in) {
    return NextResponse.json({ error: "Shopify did not return an expiring offline token pair" }, { status: 502 });
  }
  const accessTokenExpiresAt = new Date(Date.now() + token.expires_in * 1000);
  const refreshTokenExpiresAt = new Date(Date.now() + token.refresh_token_expires_in * 1000);
  const sql = db();
  await sql`
    insert into shops (
      lead_id, shop_domain, access_token_encrypted, refresh_token_encrypted,
      access_token_expires_at, refresh_token_expires_at, scopes,
      connection_status, connected_at, updated_at
    )
    values (
      ${leadId}, ${shop}, ${encryptSecret(token.access_token)}, ${encryptSecret(token.refresh_token)},
      ${accessTokenExpiresAt}, ${refreshTokenExpiresAt},
      ${token.scope || ""}, 'connected', now(), now()
    )
    on conflict (shop_domain) do update set
      lead_id = coalesce(excluded.lead_id, shops.lead_id),
      access_token_encrypted = excluded.access_token_encrypted,
      refresh_token_encrypted = excluded.refresh_token_encrypted,
      access_token_expires_at = excluded.access_token_expires_at,
      refresh_token_expires_at = excluded.refresh_token_expires_at,
      scopes = excluded.scopes,
      connection_status = 'connected',
      connected_at = now(),
      updated_at = now()
  `;

  const shopState = await sql`select build_status from shops where shop_domain = ${shop} limit 1`;
  const destination = connectedShopDestination(shop, String(shopState[0]?.build_status || "not_started"), leadId || "");
  const response = NextResponse.redirect(new URL(destination, request.url));
  response.cookies.set(APP_SESSION_COOKIE, createAppSession(shop), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 8,
    path: "/"
  });
  response.cookies.delete("shopify_oauth_state");
  response.cookies.delete("shopify_lead_id");
  return response;
}
