-- =====================================================
-- NatLens: Secure Species Discovery
-- =====================================================

-- 1. Create trusted discovery function.

CREATE OR REPLACE FUNCTION public.record_species_discovery(
    p_species_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_inserted_count INTEGER;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to discover animals.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.species
        WHERE id = p_species_id
          AND is_published = TRUE
    ) THEN
        RAISE EXCEPTION 'Animal not found or unavailable.';
    END IF;

    INSERT INTO public.user_species_collection (
        user_id,
        species_id
    )
    VALUES (
        v_user_id,
        p_species_id
    )
    ON CONFLICT (user_id, species_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

    RETURN v_inserted_count > 0;
END;
$function$;

-- 2. Restrict discovery RPC execution.

REVOKE ALL ON FUNCTION
    public.record_species_discovery(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.record_species_discovery(UUID)
TO authenticated;

-- 3. Remove direct visitor collection write access.

DROP POLICY IF EXISTS
    "Users can insert their own species collection"
ON public.user_species_collection;

REVOKE ALL PRIVILEGES
ON TABLE public.user_species_collection
FROM PUBLIC, anon, authenticated;

-- Visitors and staff retain read access through RLS.

GRANT SELECT
ON TABLE public.user_species_collection
TO authenticated;

-- 4. Restrict cosmetic unlock RPC execution.

REVOKE ALL ON FUNCTION
    public.grant_species_cosmetics(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.grant_species_cosmetics(UUID)
TO authenticated;