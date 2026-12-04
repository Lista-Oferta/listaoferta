-- Reels: o bucket do Studio passa a aceitar MP4 (até 50 MB; os Reels de 9 s ficam em ~2–5 MB).
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'video/mp4']
where id = 'studio';
