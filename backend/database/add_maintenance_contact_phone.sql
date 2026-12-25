ALTER TABLE public.maintenance_requests
ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(30);
