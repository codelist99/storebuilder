import { NextRequest, NextResponse } from "next/server";
import { APP_SESSION_COOKIE, createAppSession } from "@/lib/app-session";
import { normalizeShop, verifyShopifyHmac } from "@/lib/shopify";

export async function GET(request: NextRequest) {
  const shop = normalizeShop(request.nextUrl.searchParams.get("shop"));
  if (!shop || !verifyShopifyHmac(request.nextUrl)) {
    return NextResponse.json({ error: "Invalid Shopify app launch" }, { status: 401 });
  }

  const destination = new URL("/app", request.url);
  for (const [key, value] of request.nextUrl.searchParams) destination.searchParams.append(key, value);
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
