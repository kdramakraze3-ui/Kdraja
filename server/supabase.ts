import { db } from './db.js';

export interface SupabaseAuthResult {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  user?: {
    id: string;
    email: string;
    userMetadata?: any;
  };
  error?: string;
}

export class SupabaseManager {
  // Direct Supabase Authentication with Email & Password (used by Nuvio repositories)
  async authenticateUser(params: {
    supabaseUrl?: string;
    anonKey?: string;
    email: string;
    password: string;
  }): Promise<SupabaseAuthResult> {
    const rawUrl = (params.supabaseUrl || db.getSettings().supabaseUrl || 'https://api.nuvio.tv').trim().replace(/\/+$/, '');
    const cleanUrl = rawUrl.endsWith('/auth/v1') ? rawUrl.replace(/\/auth\/v1$/, '') : rawUrl;
    const anonKey = (params.anonKey || db.getSettings().supabaseAnonKey || '').trim();

    try {
      const endpoint = `${cleanUrl}/auth/v1/token?grant_type=password`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (anonKey) {
        headers['apikey'] = anonKey;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password
        })
      });

      const data = await res.json();

      if (!res.ok) {
        return {
          success: false,
          error: data.error_description || data.msg || data.message || `Authentication failed (HTTP ${res.status}). Verify your Nuvio credentials or Supabase URL.`
        };
      }

      if (data.access_token) {
        // Save to provider settings
        db.updateSettings({
          supabaseUrl: cleanUrl,
          supabaseAnonKey: anonKey,
          nuvioAccessToken: data.access_token,
          nuvioEmail: params.email.trim()
        });

        // Also update or link current user account
        try {
          db.authenticateSupabaseUser({
            email: params.email.trim(),
            accessToken: data.access_token,
            supabaseUrl: cleanUrl,
            name: data.user?.user_metadata?.name
          });
        } catch (_) {}

        return {
          success: true,
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
          user: {
            id: data.user?.id || 'supabase-user',
            email: data.user?.email || params.email.trim(),
            userMetadata: data.user?.user_metadata
          }
        };
      }

      return {
        success: false,
        error: 'Supabase did not return an access token.'
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Network error connecting to Supabase (${cleanUrl}): ${err.message}`
      };
    }
  }

  // Direct Supabase Sign Up
  async signUpUser(params: {
    supabaseUrl?: string;
    anonKey?: string;
    email: string;
    password: string;
  }): Promise<SupabaseAuthResult> {
    const rawUrl = (params.supabaseUrl || 'https://api.nuvio.tv').trim().replace(/\/+$/, '');
    const cleanUrl = rawUrl.endsWith('/auth/v1') ? rawUrl.replace(/\/auth\/v1$/, '') : rawUrl;
    const anonKey = (params.anonKey || '').trim();

    try {
      const endpoint = `${cleanUrl}/auth/v1/signup`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (anonKey) headers['apikey'] = anonKey;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password
        })
      });

      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: data.error_description || data.msg || data.message || `Sign-up failed (HTTP ${res.status})`
        };
      }

      return {
        success: true,
        accessToken: data.access_token,
        user: {
          id: data.id || data.user?.id,
          email: data.email || params.email.trim()
        }
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Network error reaching Supabase signup: ${err.message}`
      };
    }
  }

  // Fetch watch history from Supabase REST database
  async fetchSupabaseWatchHistory(supabaseUrl: string, accessToken: string, anonKey?: string): Promise<any[]> {
    try {
      const url = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/watch_history?select=*&order=watched_at.desc&limit=50`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey || accessToken
      };

      const res = await fetch(url, { headers });
      if (!res.ok) return [];
      return await res.json();
    } catch (e) {
      console.warn('[Supabase] Failed fetching watch history:', e);
      return [];
    }
  }

  // Fetch watch progress from Supabase REST database
  async fetchSupabaseWatchProgress(supabaseUrl: string, accessToken: string, anonKey?: string): Promise<any[]> {
    try {
      const url = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/watch_progress?select=*&order=updated_at.desc&limit=30`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey || accessToken
      };

      const res = await fetch(url, { headers });
      if (!res.ok) return [];
      return await res.json();
    } catch (e) {
      console.warn('[Supabase] Failed fetching watch progress:', e);
      return [];
    }
  }
}

export const supabase = new SupabaseManager();
