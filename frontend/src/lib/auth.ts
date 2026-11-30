import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

// undefined while the stored session is being read, null when signed out.
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return session;
}

// Mirrors public.is_admin(). The database enforces it; this only decides what
// to render. app_metadata is set server side and cannot be edited by the user.
export const isAdmin = (session: Session | null | undefined) =>
  session?.user.app_metadata?.role === 'admin';

// A partner is someone outside Tenorworth who brings in clients. They sign in
// to the same app and see only the prospects they hold. The row in `partners`
// is what grants that (supabase/migrations/20261130081946_partners.sql).
export interface Partner {
  id: string;
  user_id: string | null;   // their sign-in; null once it is removed
  name: string;
  slug: string;             // tenorworth.com/book?source=partner_<slug>
  active: boolean;
  share_pct: number;        // their percent of each client payment (20261130082052_projects_statements.sql)
}

// Anyone who books a call through this link becomes a prospect held by the partner
// (leads_attach_prospect in 20261130081946_partners.sql).
export const partnerBookingLink = (slug: string) => `https://tenorworth.com/book?source=partner_${slug}`;

// Row level security decides what comes back: every partner for an admin,
// their own row for a partner, nothing for anyone else.
export function usePartners(userId: string | undefined) {
  return useQuery({
    queryKey: ['partners', userId],
    enabled: !!supabase && !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('partners')
        .select('id, user_id, name, slug, active, share_pct')
        .order('name');
      if (error) throw new Error(error.message);
      return (data as Partner[]).map((p) => ({ ...p, share_pct: Number(p.share_pct) }));
    },
  });
}

// Who is looking at the app. Shell works it out once and hands it to every
// page through the router outlet.
export interface Viewer {
  userId: string;
  email: string;
  role: 'admin' | 'partner';
  partner: Partner | null;   // the viewer's own row when they are a partner
  partners: Partner[];       // everyone an admin can assign a prospect to
}

export const useViewer = () => useOutletContext<Viewer>();

/** Who wrote a note or moved a stage, as the viewer should read it. */
export function authorLabel(viewer: Viewer, author: string | null): string | null {
  if (!author) return null;
  if (author === viewer.userId) return 'You';
  return viewer.partners.find((p) => p.user_id === author)?.name ?? 'Tenorworth';
}
