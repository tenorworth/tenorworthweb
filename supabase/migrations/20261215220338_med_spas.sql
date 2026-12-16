-- ---------------------------------------------------------------------------
-- Med spas: a seventh sector, and Instagram as a channel.
--
-- The sector ids mirror INDUSTRY_IDS in marketing/src/config/industries.ts and SECTORS in
-- frontend/src/lib/pipeline.ts. Both checks only widen, so every existing row stays valid.
-- Med spa owners are reached on Instagram first, so a touch can say so.

alter table public.accounts drop constraint accounts_sector_ok;
alter table public.accounts add constraint accounts_sector_ok check (sector is null or sector in (
  'community-healthcare', 'credit-unions', 'law-firms', 'life-sciences', 'hospitality', 'insurance', 'med-spas'
));

alter table public.field_events drop constraint field_events_sector_ok;
alter table public.field_events add constraint field_events_sector_ok check (sector is null or sector in (
  'community-healthcare', 'credit-unions', 'law-firms', 'life-sciences', 'hospitality', 'insurance', 'med-spas'
));

alter type public.touch_channel add value if not exists 'instagram_dm' after 'linkedin_dm';
