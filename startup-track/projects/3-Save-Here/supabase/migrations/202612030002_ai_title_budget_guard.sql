begin;

create table public.ai_title_budget_months (
  month_start date primary key,
  budget_inr numeric(12, 2) not null check (budget_inr >= 0),
  reserved_inr numeric(12, 2) not null default 0 check (reserved_inr >= 0),
  spent_inr numeric(12, 2) not null default 0 check (spent_inr >= 0),
  updated_at timestamptz not null default now()
);

create table public.ai_title_usage (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  month_start date not null references public.ai_title_budget_months(month_start),
  status text not null check (status in ('reserved', 'succeeded', 'released')),
  reserved_inr numeric(12, 2) not null check (reserved_inr > 0),
  prompt_tokens integer,
  completion_tokens integer,
  provider_request_id text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.ai_title_budget_months enable row level security;
alter table public.ai_title_usage enable row level security;
revoke all on public.ai_title_budget_months, public.ai_title_usage from public, anon, authenticated;

create or replace function public.reserve_ai_title_budget(
  p_job_id uuid,
  p_owner_id uuid,
  p_item_id uuid,
  p_month_start date,
  p_budget_inr numeric,
  p_reservation_inr numeric
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.ai_title_budget_months%rowtype;
begin
  if p_month_start <> date_trunc('month', p_month_start)::date
     or p_budget_inr <= 0 or p_reservation_inr <= 0
     or p_reservation_inr > p_budget_inr then
    raise exception 'Invalid AI budget reservation';
  end if;

  insert into public.ai_title_budget_months(month_start, budget_inr)
  values (p_month_start, p_budget_inr)
  on conflict (month_start) do update
    set budget_inr = least(public.ai_title_budget_months.budget_inr, excluded.budget_inr),
        updated_at = now();
  select * into v_month from public.ai_title_budget_months
    where month_start = p_month_start for update;

  if exists (select 1 from public.ai_title_usage where job_id = p_job_id) then
    return false;
  end if;
  if v_month.spent_inr + v_month.reserved_inr + p_reservation_inr > v_month.budget_inr then
    return false;
  end if;

  insert into public.ai_title_usage(job_id, owner_id, item_id, month_start, status, reserved_inr)
  values (p_job_id, p_owner_id, p_item_id, p_month_start, 'reserved', p_reservation_inr);
  update public.ai_title_budget_months
    set reserved_inr = reserved_inr + p_reservation_inr, updated_at = now()
    where month_start = p_month_start;
  return true;
end;
$$;

create or replace function public.settle_ai_title_budget(
  p_job_id uuid,
  p_prompt_tokens integer,
  p_completion_tokens integer,
  p_provider_request_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usage public.ai_title_usage%rowtype;
begin
  select * into v_usage from public.ai_title_usage where job_id = p_job_id for update;
  if not found or v_usage.status <> 'reserved' then return false; end if;

  update public.ai_title_usage set status = 'succeeded',
      prompt_tokens = greatest(0, p_prompt_tokens),
      completion_tokens = greatest(0, p_completion_tokens),
      provider_request_id = left(p_provider_request_id, 200), finished_at = now()
    where job_id = p_job_id;
  update public.ai_title_budget_months set
      reserved_inr = reserved_inr - v_usage.reserved_inr,
      spent_inr = spent_inr + v_usage.reserved_inr, updated_at = now()
    where month_start = v_usage.month_start;
  return true;
end;
$$;

create or replace function public.release_ai_title_budget(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usage public.ai_title_usage%rowtype;
begin
  select * into v_usage from public.ai_title_usage where job_id = p_job_id for update;
  if not found or v_usage.status <> 'reserved' then return false; end if;

  update public.ai_title_usage set status = 'released', finished_at = now() where job_id = p_job_id;
  update public.ai_title_budget_months set
      reserved_inr = reserved_inr - v_usage.reserved_inr, updated_at = now()
    where month_start = v_usage.month_start;
  return true;
end;
$$;

revoke all on function public.reserve_ai_title_budget(uuid, uuid, uuid, date, numeric, numeric) from public, anon, authenticated;
revoke all on function public.settle_ai_title_budget(uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.release_ai_title_budget(uuid) from public, anon, authenticated;
grant execute on function public.reserve_ai_title_budget(uuid, uuid, uuid, date, numeric, numeric) to service_role;
grant execute on function public.settle_ai_title_budget(uuid, integer, integer, text) to service_role;
grant execute on function public.release_ai_title_budget(uuid) to service_role;

commit;
