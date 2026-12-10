
CREATE OR REPLACE FUNCTION public.scan_qr_code(p_code TEXT)
RETURNS TABLE(
    species_id UUID,
    common_name TEXT,
    newly_unlocked BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_species_id UUID;
    v_common_name TEXT;
    v_inserted_count INTEGER;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to scan a QR code.';
    END IF;

    SELECT s.id, s.common_name
    INTO v_species_id, v_common_name
    FROM public.qr_codes q
    JOIN public.zoo_species zs ON zs.id = q.zoo_species_id
    JOIN public.zoos z ON z.id = zs.zoo_id
    JOIN public.species s ON s.id = zs.species_id
    WHERE q.code = p_code
      AND q.is_active = TRUE
      AND zs.is_available = TRUE
      AND z.is_active = TRUE
      AND s.is_published = TRUE
    LIMIT 1;

    IF v_species_id IS NULL THEN
        RAISE EXCEPTION 'Invalid or inactive QR code.';
    END IF;

    INSERT INTO public.user_species_collection (user_id, species_id)
    VALUES (v_user_id, v_species_id)
    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

    RETURN QUERY
    SELECT v_species_id, v_common_name, (v_inserted_count > 0);
END;
$function$;
