import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { APP_SESSION_COOKIE, verifyAppSession } from "@/lib/app-session";
import { db } from "@/lib/db";
import { normalizeShop } from "@/lib/shopify";
import styles from "./app-home.module.css";
import { connectedShopDestination } from "@/lib/shopify-flow";

type AppHomeProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AppHome({ searchParams }: AppHomeProps) {
  const params = await searchParams;
  const shop = normalizeShop(firstValue(params.shop) ?? null);
  if (!shop) redirect("/connect");

  const cookieStore = await cookies();
  if (!verifyAppSession(cookieStore.get(APP_SESSION_COOKIE)?.value, shop)) {
    redirect(`/api/shopify/install?shop=${encodeURIComponent(shop)}`);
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
  if (!rows[0]) redirect(`/api/shopify/install?shop=${encodeURIComponent(shop)}`);

  const destination = connectedShopDestination(shop, String(rows[0].build_status || "not_started"));
  const buildComplete = rows[0].build_status === "complete";

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <div className={styles.brand}>BuildMyStore</div>
        <div className={styles.badge}>Shopify app connected</div>
        <h1>Build and customize your store</h1>
        <p className={styles.intro}>
          Your Shopify connection is ready. Continue directly into the store
          builder and product tools.
        </p>

        {shop ? (
          <p className={styles.store}>
            Connected store: <strong>{shop}</strong>
          </p>
        ) : (
          <p className={styles.notice}>
            Open BuildMyStore from your Shopify admin to connect your store.
          </p>
        )}

        <div className={styles.actions}>
          <Link className={styles.primary} href={destination}>
            {buildComplete ? "Add Winning Products" : "Continue building my store"}
          </Link>
          {shop ? (
            <a
              className={styles.secondary}
              href={`https://${shop}/admin`}
              target="_top"
            >
              Return to Shopify admin
            </a>
          ) : null}
        </div>
      </section>
    </main>
  );
}
