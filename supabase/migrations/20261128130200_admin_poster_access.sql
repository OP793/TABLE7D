-- NCL Deals: admins can view uploaded posters, so the review screen can show the photo next to
-- the draft (e.g. via storage.createSignedUrl). Everyone else still can't read posters, and
-- uploads stay limited to the uploader's own folder.
create policy "Admins read posters" on storage.objects
  for select to authenticated
  using (bucket_id = 'posters' and (select private.is_admin()));
