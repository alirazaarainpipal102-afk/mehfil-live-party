-- Voice notes in private and family chat. The sound is a private attachment, like a chat picture.
ALTER TABLE attachments DROP CONSTRAINT attachments_mime_check,
  ADD CONSTRAINT attachments_mime_check CHECK (mime IN ('image/jpeg','image/png','image/webp','audio/mp4')),
  ADD CONSTRAINT sound_only_in_chat CHECK (mime LIKE 'image/%' OR num_nonnulls(support_message_id, report_id) = 0);
ALTER TABLE messages ADD COLUMN voice_seconds smallint CHECK (voice_seconds BETWEEN 1 AND 60),
  ADD CONSTRAINT voice_has_length CHECK (voice_seconds IS NULL OR kind = 'voice');
