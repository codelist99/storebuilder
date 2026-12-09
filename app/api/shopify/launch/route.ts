import { NextRequest, NextResponse } from "next/server";
import { APP_SESSION_COOKIE, createAppSession } from "@/lib/app-session";
import { db } from "@/lib/db";
import { normalizeShop, verifyShopifyHmac } from "@/lib/shopify";
import { connectedShopDestination } from "@/lib/shopify-flow";

export async function GET(request: NextRequest) {
  const shop = normalizeShop(request.nextUrl.searchParams.get("shop"));
  if (!shop || !verifyShopifyHmac(request.nextUrl)) {
    return NextResponse.json({ error: "Invalid Shopify app launch" }, { status: 401 });
  }

  const sql = db();
  const rows = await sql`
    select build_status
    from shops
    where shop_domain = ${shop}
      and connection_status = 'connected'
      and access_token_encrypted is not null
      and refresh_token_encrypted is not null
      and refresh_token_expires_at > now()
    limit 1
  `;
  if (!rows[0]) {
    const install = new URL("/api/shopify/install", request.url);
    install.searchParams.set("shop", shop);
    return NextResponse.redirect(install);
  }

  const destination = new URL(connectedShopDestination(shop, String(rows[0].build_status || "not_started")), request.url);
  const response = NextResponse.redirect(destination);
  response.cookies.set(APP_SESSION_COOKIE, createAppSession(shop), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 8,
    path: "/"
  });
  return response;
}
