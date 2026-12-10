CREATE OR REPLACE FUNCTION public.complete_mission(p_mission_id UUID)
RETURNS TABLE (
    mission_id UUID,
    current_progress INTEGER,
    target_value INTEGER,
    is_completed BOOLEAN,
    points_awarded INTEGER,
    tokens_awarded INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_mission public.missions%ROWTYPE;
    v_progress BIGINT := 0;
    v_already_completed BOOLEAN := FALSE;
    v_points_awarded INTEGER := 0;
    v_tokens_awarded INTEGER := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to update mission progress.';
    END IF;

    -- Serialize mission/reward updates for this user and ensure the profile exists.
    PERFORM 1
    FROM public.profiles AS p
    WHERE p.id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found.';
    END IF;

    SELECT m.*
    INTO v_mission
    FROM public.missions AS m
    WHERE m.id = p_mission_id
      AND m.is_active = TRUE
      AND (m.start_at IS NULL OR m.start_at <= NOW())
      AND (m.end_at IS NULL OR m.end_at >= NOW());

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Mission not found, inactive, or outside its active period.';
    END IF;

    -- Progress is calculated by the database from verified collection records;
    -- the client cannot submit its own progress value.
    IF v_mission.mission_type = 'collect_species_count' THEN
        SELECT COUNT(*)
        INTO v_progress
        FROM public.user_species_collection AS usc
        WHERE usc.user_id = v_user_id;
    ELSIF v_mission.mission_type = 'collect_species' THEN
        SELECT COUNT(*)
        INTO v_progress
        FROM public.user_species_collection AS usc
        WHERE usc.user_id = v_user_id
          AND usc.species_id = v_mission.target_species_id;
    ELSIF v_mission.mission_type = 'collect_category_count' THEN
        SELECT COUNT(*)
        INTO v_progress
        FROM public.user_species_collection AS usc
        JOIN public.species AS s ON s.id = usc.species_id
        WHERE usc.user_id = v_user_id
          AND s.category_id = v_mission.target_category_id;
    ELSE
        -- Defensive guard in case the allowed mission types are changed later.
        RAISE EXCEPTION 'Unsupported mission type.';
    END IF;

    SELECT COALESCE(um.is_completed, FALSE)
    INTO v_already_completed
    FROM public.user_missions AS um
    WHERE um.user_id = v_user_id
      AND um.mission_id = v_mission.id;

    IF v_already_completed THEN
        RETURN QUERY SELECT
            v_mission.id,
            LEAST(v_progress, 2147483647)::INTEGER,
            v_mission.target_value,
            TRUE,
            0,
            0;
        RETURN;
    END IF;

    IF v_progress >= v_mission.target_value THEN
        v_points_awarded := v_mission.points_reward;
        v_tokens_awarded := v_mission.token_reward;

        INSERT INTO public.user_missions AS existing
            (user_id, mission_id, progress, is_completed, completed_at)
        VALUES
            (v_user_id, v_mission.id,
             LEAST(v_progress, 2147483647)::INTEGER, TRUE, NOW())
        ON CONFLICT ON CONSTRAINT user_missions_user_id_mission_id_key DO UPDATE
        SET progress = EXCLUDED.progress,
            is_completed = TRUE,
            completed_at = COALESCE(existing.completed_at, NOW());

        UPDATE public.profiles AS p
        SET total_points = p.total_points + v_points_awarded,
            token_balance = p.token_balance + v_tokens_awarded,
            updated_at = NOW()
        WHERE p.id = v_user_id;

        IF v_tokens_awarded > 0 THEN
            INSERT INTO public.token_transactions
                (user_id, amount, transaction_type, description)
            VALUES
                (v_user_id, v_tokens_awarded, 'earned',
                 'Mission reward: ' || v_mission.title);
        END IF;
    ELSE
        INSERT INTO public.user_missions
            (user_id, mission_id, progress, is_completed, completed_at)
        VALUES
            (v_user_id, v_mission.id,
             LEAST(v_progress, 2147483647)::INTEGER, FALSE, NULL)
        ON CONFLICT ON CONSTRAINT user_missions_user_id_mission_id_key DO UPDATE
        SET progress = EXCLUDED.progress
        WHERE public.user_missions.is_completed = FALSE;

        v_points_awarded := 0;
        v_tokens_awarded := 0;
    END IF;

    RETURN QUERY SELECT
        v_mission.id,
        LEAST(v_progress, 2147483647)::INTEGER,
        v_mission.target_value,
        (v_progress >= v_mission.target_value),
        v_points_awarded,
        v_tokens_awarded;
END;
$$;
