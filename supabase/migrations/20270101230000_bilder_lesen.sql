-- Bilder der Übungen: Auflisten und Hochladen enger fassen.
--
-- 1) Über die Storage-API sieht ein Konto nur noch Dateien, die es auch in der
--    Anwendung sieht: im eigenen Ordner, in den Ordnern seiner Teams und an
--    Übungen und Fassungen, die es lesen darf. Letzteres braucht das Kopieren
--    (`kopiereBild` in web/lib/fassung.ts): Die Storage-Kopie verlangt
--    Leserecht auf der Quelle. Die öffentliche Adresse eines Bildes bleibt,
--    wie sie ist; sie läuft nicht über diese Policy.
-- 2) Der Bucket nimmt nur noch die Formate und Grössen an, die die Anwendung
--    speichert. TS-Zwilling: STORED_IMAGE_TYPES und MAX_STORED_IMAGE_BYTES in
--    web/lib/image.ts. Gilt nur für neue Dateien.

set lock_timeout = '5s';

-- Der Dateiname trägt die ID der Übung bzw. der Fassung (`fassungBildPfad`,
-- `uploadImage`); so genügt ein Zugriff über den Primärschlüssel. SECURITY
-- INVOKER: Was lesbar ist, entscheiden die Policies der beiden Tabellen.
-- plpgsql, damit ein Name ohne ID nie am Cast scheitert.
create function bild_lesbar(p_name text) returns boolean
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  begin
    v_id := split_part(storage.filename(p_name), '.', 1)::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  return exists (
      select 1 from exercises
       where id = v_id and split_part(bild_url, '/exercise-images/', 2) = p_name)
    or exists (
      select 1 from training_exercises
       where id = v_id and split_part(bild_url, '/exercise-images/', 2) = p_name);
end;
$$;
revoke all on function bild_lesbar(text) from public, anon;
grant execute on function bild_lesbar(text) to authenticated;

drop policy exercise_images_public_read on storage.objects;
create policy exercise_images_lesen on storage.objects
  for select to authenticated
  using (
    bucket_id = 'exercise-images'
    and (
      ((storage.foldername(name))[1] = 'user' and (storage.foldername(name))[2] = auth.uid()::text)
      or ist_team_bildpfad(name)
      or bild_lesbar(name)
    )
  );

update storage.buckets
   set file_size_limit = 1572864,
       allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
 where id = 'exercise-images';

reset lock_timeout;
