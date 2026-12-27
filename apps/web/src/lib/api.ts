import { demoDownloadFile, demoFetch } from './demoEngine';

export const IS_STATIC_DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === 'true';
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('raptor_access_token');
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('raptor_refresh_token');
}

export function saveTokens(access: string, refresh: string) {
  localStorage.setItem('raptor_access_token', access);
  localStorage.setItem('raptor_refresh_token', refresh);
}

export function clearTokens() {
  localStorage.removeItem('raptor_access_token');
  localStorage.removeItem('raptor_refresh_token');
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  if (IS_STATIC_DEMO) {
    return demoFetch<T>(path, options);
  }

  const token = getAccessToken();
  const companyId = typeof window !== 'undefined' ? localStorage.getItem('raptor_company_id') : null;
  const branchId = typeof window !== 'undefined' ? localStorage.getItem('raptor_branch_id') : null;

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (companyId) headers.set('X-Company-Id', companyId);
  if (branchId) headers.set('X-Branch-Id', branchId);

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...options, headers });

  if (res.status === 401 && retryOn401 && getRefreshToken()) {
    const refreshRes = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: getRefreshToken() }),
    });
    if (refreshRes.ok) {
      const data = await refreshRes.json();
      saveTokens(data.access_token, data.refresh_token);
      return apiFetch<T>(path, options, false);
    } else {
      clearTokens();
    }
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      message = err.message || err.error || message;
    } catch {
      // ignore non-json error
    }
    throw new Error(message);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function downloadProtectedFile(path: string, filename: string) {
  if (IS_STATIC_DEMO) {
    demoDownloadFile(path, filename);
    return;
  }
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
