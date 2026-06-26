-- Items table, declared as table:items in architecture.md.
create table if not exists items (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);

alter table items enable row level security;

create policy "items are readable by everyone"
  on items for select using (true);
