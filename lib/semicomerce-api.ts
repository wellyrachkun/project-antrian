export type SemicomerceProxyResult =
  | { ok: true; data: unknown; status: number }
  | { ok: false; status: number; error: string };

type CachedToken = {
  accessToken: string;
  expiresAt: number;
};

let cachedToken: CachedToken | null = null;

export function semicomerceApiBaseUrl() {
  return process.env.WEB_SEMICOMERCE_API_URL?.replace(/\/+$/, "");
}

async function getAuthorizationHeader(apiBaseUrl: string) {
  const staticToken = process.env.WEB_SEMICOMERCE_API_TOKEN;
  if (staticToken) return `Bearer ${staticToken}`;

  const apiKey = process.env.WEB_SEMICOMERCE_API_KEY;
  if (!apiKey) return undefined;

  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return `Bearer ${cachedToken.accessToken}`;
  }

  const response = await fetch(`${apiBaseUrl}/api/v1/auth/token`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "X-API-Key": apiKey
    },
    cache: "no-store"
  });
  const data = await response.json().catch(() => null);

  const accessToken = data?.access_token || data?.token;

  if (!response.ok || !accessToken) {
    throw new Error(data?.error || `Gagal membuat access token web_semicomerce (${response.status})`);
  }

  cachedToken = {
    accessToken,
    expiresAt: now + Number(data.expires_in || 0) * 1000
  };

  return `Bearer ${cachedToken.accessToken}`;
}

export async function fetchSemicomerceApi(path: string, searchParams: URLSearchParams): Promise<SemicomerceProxyResult | null> {
  const apiBaseUrl = semicomerceApiBaseUrl();
  if (!apiBaseUrl) return null;

  const target = new URL(`${apiBaseUrl}/api/v1/${path.replace(/^\/+/, "")}`);
  target.search = searchParams.toString();

  try {
    const authorization = await getAuthorizationHeader(apiBaseUrl);
    const response = await fetch(target, {
      headers: {
        Accept: "application/json",
        ...(authorization ? { Authorization: authorization } : {})
      },
      cache: "no-store"
    });
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json") ? await response.json() : null;

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: data?.error || `API web_semicomerce gagal (${response.status})`
      };
    }

    return { ok: true, status: response.status, data };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      error: error instanceof Error ? error.message : "Tidak bisa menghubungi API web_semicomerce"
    };
  }
}
