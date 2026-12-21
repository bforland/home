export const ALLOWED_ORIGINS = ['https://bforland.github.io', 'https://bforland.gitlab.io', 'http://localhost:5173', 'http://localhost:4173']

export function corsHeadersFor(requestOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) headers['Access-Control-Allow-Origin'] = requestOrigin
  return headers
}
