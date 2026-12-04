-- Slotwise demo has no platform administrators, store admins, or staff accounts.
-- Store creators retain tenant-scoped ownership only for their own products, orders and billing.
begin;

-- Existing elevated/team memberships are demoted to ordinary customers before enforcing the invariant.
update public.org_members
   set role = 'customer'
 where role <> 'owner';

-- This constraint is enforced by PostgreSQL for every role, including service_role.
-- No API caller, server action, webhook, or service credential can create an admin/staff membership.
alter table public.org_members
  drop constraint if exists org_members_demo_roles_only;
alter table public.org_members
  add constraint org_members_demo_roles_only
  check (role in ('owner', 'customer'));

-- Remove any stale staff assignments; the demo has no staff/team feature.
update public.bookings set assigned_to = null where assigned_to is not null;

-- Remove legacy team/staff projections and their helper routines from the demo API.
drop view if exists public.team;
drop view if exists public.assigned_bookings;
drop view if exists public.order_fulfillment;
drop function if exists public.order_item_count(uuid);
drop function if exists public.validate_booking_assignment() cascade;

-- The old admin_orders RPC is replaced with an explicitly tenant-owner-scoped projection.
drop function if exists public.admin_orders(uuid);
create or replace function public.store_orders(p_org uuid)
returns table (
  id uuid,
  status public.order_status,
  total_cents integer,
  currency character(3),
  created_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select o.id, o.status, o.total_cents, o.currency, o.created_at
    from public.orders o
   where o.org_id = p_org
     and not o.is_archived
     and public.is_org_role(p_org, 'owner')
   order by o.created_at desc
   limit 50
$$;

revoke all on function public.store_orders(uuid) from public, anon;
revoke execute on function public.store_orders(uuid) from anon;
grant execute on function public.store_orders(uuid) to authenticated;

-- Revenue and store-level management remain scoped to the signed-in owner of this exact tenant.
create or replace function public.revenue_summary(p_org uuid)
returns table (revenue_cents bigint, orders_paid bigint, bookings_active bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(sum(total_cents) filter (where status in ('paid', 'fulfilled')), 0),
         count(*) filter (where status in ('paid', 'fulfilled')),
         (select count(*) from public.bookings b where b.org_id = p_org and b.status <> 'canceled')
    from public.orders
   where org_id = p_org
     and public.is_org_role(p_org, 'owner')
$$;

commit;
