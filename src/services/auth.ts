import type { AuthService, DemoUser } from '../model/types';

export const FICTIONAL_PERSONAS: DemoUser[] = [
  { sub: 'user-alex', name: 'Alex Morgan', email: 'alex@example.com', city: 'Brooklyn, NY' },
  { sub: 'user-sophie', name: 'Sophie Chen', email: 'sophie@example.com', city: 'Portland, OR' },
  { sub: 'user-james', name: 'James Wilson', email: 'james@example.com', city: 'Austin, TX' },
  { sub: 'user-maya', name: 'Maya Patel', email: 'maya@example.com', city: 'Chicago, IL' },
  { sub: 'user-oliver', name: 'Oliver Reed', email: 'oliver@example.com', city: 'Seattle, WA' },
  { sub: 'user-emma', name: 'Emma Brooks', email: 'emma@example.com', city: 'Denver, CO' },
];

const DEV_SESSION_KEY = 'sss_dev_user';

export function assertDevAuthAllowed(
  isProd = Boolean(import.meta.env?.PROD),
  authMode = import.meta.env?.VITE_AUTH_MODE,
): void {
  if (isProd) {
    throw new Error('Development-only fictional authentication cannot be enabled in production.');
  }
  if (authMode === 'cognito') {
    throw new Error('Local dev authentication is disabled when VITE_AUTH_MODE=cognito.');
  }
}

export function isLocalDevAuthEnabled(): boolean {
  return Boolean(import.meta.env?.DEV) && import.meta.env?.VITE_AUTH_MODE !== 'cognito';
}

export function encodeDevAccessToken(user: DemoUser): string {
  assertDevAuthAllowed();
  const payload = {
    sub: user.sub,
    name: user.name,
    email: user.email,
    token_use: 'access',
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `dev.${base64url}`;
}

function slugSub(email: string): string {
  const clean = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `user-${clean || 'demo'}`;
}

function readStoredUser(): DemoUser | null {
  try {
    const raw = window.sessionStorage.getItem(DEV_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoUser;
    if (parsed && typeof parsed.sub === 'string' && typeof parsed.name === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredUser(user: DemoUser | null): void {
  try {
    if (!user) {
      window.sessionStorage.removeItem(DEV_SESSION_KEY);
      return;
    }
    // Store only fictional persona identifier; never store passwords, wishes, addresses, or assignments.
    window.sessionStorage.setItem(DEV_SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

class LocalDevAuthService implements AuthService {
  getCurrentUser(): DemoUser | null {
    assertDevAuthAllowed();
    return readStoredUser();
  }

  async getAccessToken(): Promise<string> {
    assertDevAuthAllowed();
    const current = readStoredUser();
    if (!current) throw new Error('Please sign in with a fictional demo account.');
    return encodeDevAccessToken(current);
  }

  async signIn(email: string, _password: string): Promise<DemoUser> {
    assertDevAuthAllowed();
    const normalized = email.trim().toLowerCase();
    const existing = FICTIONAL_PERSONAS.find((p) => p.email.toLowerCase() === normalized);
    const user: DemoUser = existing || {
      sub: slugSub(normalized),
      name: normalized.split('@')[0] || 'Demo User',
      email: normalized,
      city: '',
    };
    writeStoredUser(user);
    return user;
  }

  async signUp(name: string, email: string, _password: string, city = ''): Promise<DemoUser> {
    assertDevAuthAllowed();
    const normalized = email.trim().toLowerCase();
    const existing = FICTIONAL_PERSONAS.find((p) => p.email.toLowerCase() === normalized);
    const user: DemoUser = existing
      ? { ...existing, name: name.trim() || existing.name }
      : {
          sub: slugSub(normalized),
          name: name.trim() || 'Demo User',
          email: normalized,
          city: city.trim(),
        };
    writeStoredUser(user);
    return user;
  }

  switchPersona(sub: string): DemoUser {
    assertDevAuthAllowed();
    const found = FICTIONAL_PERSONAS.find((p) => p.sub === sub);
    if (!found) throw new Error('Unknown fictional persona.');
    writeStoredUser(found);
    return found;
  }

  updateDisplayName(name: string): DemoUser {
    assertDevAuthAllowed();
    const current = readStoredUser() || FICTIONAL_PERSONAS[0];
    const updated = { ...current, name: name.trim() || current.name };
    writeStoredUser(updated);
    return updated;
  }

  ensureDemoUser(): DemoUser {
    assertDevAuthAllowed();
    const current = readStoredUser();
    if (current) return current;
    const defaultUser = FICTIONAL_PERSONAS[0];
    writeStoredUser(defaultUser);
    return defaultUser;
  }

  signOut(): void {
    writeStoredUser(null);
  }
}

class UnconfiguredCognitoAuthService implements AuthService {
  getCurrentUser(): DemoUser | null {
    return null;
  }
  async getAccessToken(): Promise<string> {
    throw new Error('Production Cognito authentication is not configured in this local demo.');
  }
  async signIn(): Promise<DemoUser> {
    throw new Error('Production Cognito authentication is not configured in this local demo.');
  }
  async signUp(): Promise<DemoUser> {
    throw new Error('Production Cognito authentication is not configured in this local demo.');
  }
  signOut(): void {}
}

export const localDevAuth = new LocalDevAuthService();

export const authService: AuthService = isLocalDevAuthEnabled()
  ? localDevAuth
  : new UnconfiguredCognitoAuthService();
