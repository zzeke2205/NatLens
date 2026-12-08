-- Staff role management

CREATE TABLE public.user_roles (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'staff'
        CHECK (role IN ('staff')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_roles FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = auth.uid()
          AND role = 'staff'
    );
$$;

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;


-- Species management policies

CREATE POLICY "Staff can view all species"
ON public.species
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "Staff can insert species"
ON public.species
FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

CREATE POLICY "Staff can update species"
ON public.species
FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

GRANT SELECT, INSERT, UPDATE
ON public.species
TO authenticated;


-- Reward management policies

CREATE POLICY "Staff can view all rewards"
ON public.rewards
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "Staff can insert rewards"
ON public.rewards
FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

CREATE POLICY "Staff can update rewards"
ON public.rewards
FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

GRANT SELECT, INSERT, UPDATE
ON public.rewards
TO authenticated;