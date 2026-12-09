-- Staff redemption management

CREATE POLICY "Staff can view all redemptions"
ON public.redemptions
FOR SELECT
TO authenticated
USING (public.is_staff());

CREATE POLICY "Staff can update redemptions"
ON public.redemptions
FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

GRANT SELECT ON public.redemptions TO authenticated;
GRANT UPDATE (status) ON public.redemptions TO authenticated;


-- Allow staff to view visitor profiles
CREATE POLICY "Staff can view visitor profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.is_staff());