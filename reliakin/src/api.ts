import { brand } from "../shared/brand";

const TOKEN = "reliakin.token";

export function getToken() {
  return localStorage.getItem(TOKEN);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN, token);
  else localStorage.removeItem(TOKEN);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, `Can't reach ${brand.name}. Check that the app is running.`);
  }
  const text = await res.text();
  let data: { error?: string } = {};
  if (text) {
    try {
      data = JSON.parse(text) as { error?: string };
    } catch {
      throw new ApiError(res.status, "The server sent a response the app couldn't read.");
    }
  }
  if (res.status === 401 && token) {
    setToken(null);
    window.dispatchEvent(new Event("reliakin-unauthorized"));
  }
  if (!res.ok) throw new ApiError(res.status, data.error || "Something went wrong.");
  return data as T;
}
