export type ShopBuildStatus = "not_started" | "queued" | "building" | "complete" | "error";

export function connectedShopDestination(shop: string, buildStatus: string | null | undefined, lead = "") {
  const path = buildStatus === "complete" ? "/products" : "/build";
  const query = new URLSearchParams({ shop });
  if (/^[0-9a-f-]{36}$/i.test(lead)) query.set("lead", lead);
  return `${path}?${query.toString()}`;
}
