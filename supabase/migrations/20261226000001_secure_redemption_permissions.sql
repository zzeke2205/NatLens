
-- ==========================================
-- 1. Harden the staff-check function
-- ==========================================

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = auth.uid()
          AND role = 'staff'
    );
$function$;


-- ==========================================
-- 2. Restrict redemption table access
-- ==========================================

REVOKE ALL PRIVILEGES
ON TABLE public.redemptions
FROM PUBLIC, anon, authenticated;

REVOKE ALL (
    id,
    user_id,
    reward_id,
    tokens_spent,
    status,
    redeemed_at
)
ON TABLE public.redemptions
FROM PUBLIC, anon, authenticated;

-- Keep read access subject to existing RLS policies.
GRANT SELECT
ON TABLE public.redemptions
TO authenticated;

-- Remove the old direct-update policy.
DROP POLICY IF EXISTS
    "Staff can update redemptions"
ON public.redemptions;


-- ==========================================
-- 3. Restrict approval RPC
-- ==========================================

REVOKE ALL ON FUNCTION
    public.approve_redemption(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.approve_redemption(UUID)
TO authenticated;


-- ==========================================
-- 4. Restrict rejection/refund RPC
-- ==========================================

REVOKE ALL ON FUNCTION
    public.reject_redemption(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.reject_redemption(UUID)
TO authenticated;


-- ==========================================
-- 5. Restrict staff-check RPC
-- ==========================================

REVOKE ALL ON FUNCTION
    public.is_staff()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.is_staff()
TO authenticated;


-- ==========================================
-- 6. Create controlled fulfilment RPC
-- ==========================================

CREATE OR REPLACE FUNCTION public.fulfill_redemption(
    p_redemption_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_redemption public.redemptions%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL
       OR NOT COALESCE(public.is_staff(), FALSE) THEN
        RAISE EXCEPTION 'Staff access required.';
    END IF;

    SELECT r.*
    INTO v_redemption
    FROM public.redemptions AS r
    WHERE r.id = p_redemption_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Redemption not found.';
    END IF;

    IF v_redemption.status <> 'approved' THEN
        RAISE EXCEPTION 'Only approved redemptions can be fulfilled.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.rewards AS r
        WHERE r.id = v_redemption.reward_id
          AND r.cosmetic_id IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Cosmetic rewards are fulfilled automatically.';
    END IF;

    UPDATE public.redemptions
    SET status = 'fulfilled'
    WHERE id = v_redemption.id;

    RETURN jsonb_build_object(
        'redemption_id', v_redemption.id,
        'status', 'fulfilled'
    );
END;
$function$;


-- ==========================================
-- 7. Restrict fulfilment RPC execution
-- ==========================================

REVOKE ALL ON FUNCTION
    public.fulfill_redemption(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.fulfill_redemption(UUID)
TO authenticated;
