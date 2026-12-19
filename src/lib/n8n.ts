export async function dispatchN8nWebhook(
  path: "booking-created" | "waitlist-created" | "no-show",
  payload: Record<string, unknown>
): Promise<{ sent: boolean; status?: number }> {
  const baseUrlRaw = process.env.N8N_WEBHOOK_BASE_URL?.trim();
  if (!baseUrlRaw) {
    return { sent: false };
  }

  let parsedBase: URL;
  try {
    parsedBase = new URL(baseUrlRaw);
  } catch {
    return { sent: false };
  }
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    return { sent: false };
  }

  const endpoint = `${parsedBase.toString().replace(/\/$/, "")}/${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const secret = process.env.PAWROUTE_WEBHOOK_SECRET?.trim();
    if (secret) {
      headers["x-pawroute-secret"] = secret;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });

    return { sent: res.ok, status: res.status };
  } catch {
    return { sent: false };
  } finally {
    clearTimeout(timer);
  }
}
