-- zhidu_daily_digest.sql
-- 知渡 3.17.2「每日学习摘要」云端表（每用户每天一行，主键 user_id + day）
-- 说明：
--   * user_id 即 auth.users.id（App 登录后的 user.id，与 zhidu_saves.owner 同人）
--   * day 为 App 本地日期 YYYY-MM-DD（date 类型）
--   * payload 为 App 计算出的当日摘要 JSON（做题数/正确数/各科分布/用时/错题/连续天数/距考试/appVersion/generatedAt）
--   * RLS：仅 authenticated 用户可 select / insert / update 自己的行（不开放 delete）
--   * service_role 只给 SELECT（供 zhidu-mcp 只读 Edge Function 读取）
-- 在 Supabase 项目 rzrkqyxjftbeuhwhrrmw 的 SQL Editor 或 Management API 执行均等价。

create table if not exists public.zhidu_daily_digest (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.zhidu_daily_digest enable row level security;

revoke all on table public.zhidu_daily_digest from anon, authenticated;
revoke all on table public.zhidu_daily_digest from service_role;
grant select, insert, update on table public.zhidu_daily_digest to authenticated;
grant select on table public.zhidu_daily_digest to service_role;

drop policy if exists zhidu_daily_digest_select_own on public.zhidu_daily_digest;
create policy zhidu_daily_digest_select_own on public.zhidu_daily_digest
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists zhidu_daily_digest_insert_own on public.zhidu_daily_digest;
create policy zhidu_daily_digest_insert_own on public.zhidu_daily_digest
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists zhidu_daily_digest_update_own on public.zhidu_daily_digest;
create policy zhidu_daily_digest_update_own on public.zhidu_daily_digest
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

comment on table public.zhidu_daily_digest is '知渡每日学习摘要：每用户每天一行，payload 为 App 计算的当日学习摘要；RLS 仅本人可读写，service_role 只读供 zhidu-mcp 使用';