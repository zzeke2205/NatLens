-- 1. Case-insensitive username uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_trim_unique
ON public.profiles (LOWER(TRIM(username)))
WHERE username IS NOT NULL;


-- 2. Normalize usernames when new users register
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    new_username TEXT;
BEGIN
    new_username := LOWER(NULLIF(
        TRIM(NEW.raw_user_meta_data ->> 'username'),
        ''
    ));

    INSERT INTO public.profiles (
        id,
        username,
        display_name
    )
    VALUES (
        NEW.id,
        new_username,
        COALESCE(new_username, '')
    );

    RETURN NEW;
END;
$function$;


-- 3. Secure username availability check
CREATE OR REPLACE FUNCTION public.is_username_available(
    p_username TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT NOT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE LOWER(TRIM(p.username)) = LOWER(TRIM(p_username))
          AND (
              auth.uid() IS NULL
              OR p.id <> auth.uid()
          )
    );
$$;

REVOKE ALL ON FUNCTION public.is_username_available(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_username_available(TEXT)
TO anon, authenticated;