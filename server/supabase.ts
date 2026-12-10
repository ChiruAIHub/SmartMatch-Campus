import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_ANON_KEY?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAuthClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment secrets.',
    );
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return cachedAdminClient;
}

export function getSupabaseAuthClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment secrets.',
    );
  }
  if (!cachedAuthClient) {
    cachedAuthClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_ANON_KEY!.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return cachedAuthClient;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  accessToken?: string;
}

export async function ensureProfileForUser(user: User) {
  const admin = getSupabaseAdmin();
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fallbackName =
    typeof metadata.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : (user.email?.split('@')[0] ?? 'Campus Student');

  const { data: existing, error: fetchError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }
  if (existing) {
    return existing;
  }

  const { data: inserted, error: insertError } = await admin
    .from('profiles')
    .upsert(
      {
        id: user.id,
        full_name: fallbackName,
        email: user.email ?? '',
        student_id:
          typeof metadata.student_id === 'string' && metadata.student_id.trim()
            ? metadata.student_id.trim()
            : null,
        department:
          typeof metadata.department === 'string' && metadata.department.trim()
            ? metadata.department.trim()
            : null,
      },
      { onConflict: 'id' },
    )
    .select('*')
    .single();

  if (insertError) {
    if (insertError.code === 'PGRST204' || insertError.message.includes('schema cache')) {
      throw new Error(
        `Database schema is missing a required column (${insertError.message}). Run the updated supabase/schema.sql in Supabase SQL Editor to add missing columns and reload the schema cache.`,
      );
    }
    throw insertError;
  }
  return inserted;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error:
        'Supabase is not configured yet. Add SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment variables.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer access token.' });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }

    req.user = data.user;
    req.accessToken = token;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Failed to verify authentication session.' });
  }
}
