-- 在独立 Supabase 项目的 SQL Editor 中执行。只允许登录用户查询自己的快照和追加新快照。
begin;
create table if not exists public.zhidu_saves (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=12582912)
);
create index if not exists zhidu_saves_recent on public.zhidu_saves(owner,created_at desc);
alter table public.zhidu_saves enable row level security;
revoke all on public.zhidu_saves from public, anon, authenticated;
grant select,insert(payload,attempts) on public.zhidu_saves to authenticated;
drop policy if exists zhidu_read on public.zhidu_saves;
create policy zhidu_read on public.zhidu_saves for select to authenticated using ((select auth.uid())=owner);
drop policy if exists zhidu_add on public.zhidu_saves;
create policy zhidu_add on public.zhidu_saves for insert to authenticated with check ((select auth.uid())=owner);
-- 保留最近 12 次和过去两周每天最后一个备份
create or replace function public.zhidu_trim() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.zhidu_saves where owner=new.owner and id in (
  select id from (
   select id,created_at,row_number() over(order by created_at desc,id desc) as seq,
    row_number() over(partition by (created_at at time zone 'Asia/Shanghai')::date order by created_at desc,id desc) as daily
   from public.zhidu_saves where owner=new.owner
  ) x where seq>12 and (daily>1 or created_at<now()-interval '14 days')
 );
 return new;
end;
$$;
revoke all on function public.zhidu_trim() from public,anon,authenticated;
drop trigger if exists zhidu_after_save on public.zhidu_saves;
create trigger zhidu_after_save after insert on public.zhidu_saves for each row execute function public.zhidu_trim();
commit;
