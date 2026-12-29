-- The storefront calls this SECURITY DEFINER RPC to render the public
-- "Most Ordered This Week" section. It returns aggregate product fields only
-- and uses a fixed search_path. Keep score tables private; expose only this
-- read-only leaderboard function to storefront roles.
revoke all on function public.get_weekly_product_leaderboard() from public;
grant execute on function public.get_weekly_product_leaderboard() to anon, authenticated, service_role;
notify pgrst, 'reload schema';
