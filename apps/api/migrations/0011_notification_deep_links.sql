-- 0011: Deep links for notifications (backward-compatible, nullable column).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_link_internal_chk;
ALTER TABLE notifications ADD CONSTRAINT notifications_link_internal_chk
  CHECK (link IS NULL OR (link LIKE '/%' AND link NOT LIKE '//%' AND length(link) <= 300));

-- Backfill existing rows from their titles so old notifications become clickable too.
UPDATE notifications SET link = '/approvals'
  WHERE link IS NULL AND (title ILIKE '%onay%' OR title ILIKE '%talep%');
UPDATE notifications SET link = '/industrial'
  WHERE link IS NULL AND title ILIKE '%bak_m%';
UPDATE notifications SET link = '/inventory'
  WHERE link IS NULL AND title ILIKE '%stok%';
UPDATE notifications SET link = '/settings'
  WHERE link IS NULL AND (title ILIKE '%güvenlik%' OR title ILIKE '%audit%');
