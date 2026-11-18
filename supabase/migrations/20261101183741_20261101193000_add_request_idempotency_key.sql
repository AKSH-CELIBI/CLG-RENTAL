/*
# Add request idempotency keys and safe retry behavior

1. Modified table
- `requests.idempotency_key` (text): unique client-generated key for one post attempt.
- Existing rows receive generated keys before the column becomes required.

2. Data integrity
- Add a unique index so two database writes cannot create duplicate requests for one key.
- Retrying a completed post can safely return the original request.

3. Security
- The key is only an idempotency marker, not an authorization credential.
- The existing authenticated profile check remains the authorization boundary.

4. Important notes
- No existing request rows are deleted or recreated.
- Concurrent writes with the same key are serialized by the unique index.
*/

ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS idempotency_key text;

UPDATE public.requests
SET idempotency_key = 'legacy-' || id
WHERE idempotency_key IS NULL;

ALTER TABLE public.requests
  ALTER COLUMN idempotency_key SET DEFAULT gen_random_uuid()::text,
  ALTER COLUMN idempotency_key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS requests_idempotency_key_uidx
  ON public.requests (idempotency_key);