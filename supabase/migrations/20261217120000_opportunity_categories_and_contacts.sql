-- Scout breadth: recurring indie shows and producers alongside festivals, plus who to contact
-- when there is no clean submission form.

alter type public.opportunity_type add value if not exists 'recurring_show';
alter type public.opportunity_type add value if not exists 'producer';

alter table public.opportunities
  add column contact_name text check (contact_name is null or char_length(contact_name) <= 200),
  add column contact_role text check (contact_role is null or char_length(contact_role) <= 200),
  add column contact_method text check (contact_method is null or contact_method in ('email', 'instagram', 'form', 'website', 'facebook', 'phone', 'in_person', 'other')),
  add column contact_detail text check (contact_detail is null or char_length(contact_detail) <= 300),
  add column how_to_get_booked text check (how_to_get_booked is null or char_length(how_to_get_booked) <= 1000),
  add column recurrence text check (recurrence is null or char_length(recurrence) <= 200);
