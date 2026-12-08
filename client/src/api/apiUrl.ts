export function buildApiUrl(
  path: string,
  baseUrl = import.meta.env?.VITE_API_BASE_URL ?? ''
): string {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBaseUrl}${normalizedPath}`;
}
