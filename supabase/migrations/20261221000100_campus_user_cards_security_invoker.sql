/*
  Fix Supabase advisory: Security Definer View on public.campus_user_cards.
  The view now respects the caller's own RLS policies. The application does not
  read this view, so nothing depends on the old behaviour.
*/
ALTER VIEW public.campus_user_cards SET (security_invoker = true);

REVOKE ALL ON public.campus_user_cards FROM anon;
GRANT SELECT ON public.campus_user_cards TO authenticated, service_role;
