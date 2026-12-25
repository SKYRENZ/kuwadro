/**
 * Server-only Supabase admin client helper.
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY strictly on the server.
 * NEVER import this module from a 'use client' component.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null | undefined;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

export const COLOR_HUNT_STORAGE_BUCKET = 'color-hunt-submissions';
