// Reads the claims inside a session token. The app uses them only to decide
// which screen to show; the database checks the same token itself, so a
// tampered token gains nothing.

export interface SessionClaims {
  sub?: string;
  email?: string;
  aal?: 'aal1' | 'aal2';
  session_id?: string;
  org_id?: string;
}

function base64UrlDecode(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function readClaims(accessToken: string | null | undefined): SessionClaims {
  if (!accessToken) return {};
  const parts = accessToken.split('.');
  if (parts.length !== 3) return {};
  try {
    const claims = JSON.parse(base64UrlDecode(parts[1]));
    return typeof claims === 'object' && claims !== null ? claims : {};
  } catch {
    return {};
  }
}
