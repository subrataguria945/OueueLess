
-- -- CREATE OR REPLACE PROCEDURE sp_create_combo_offer(
-- --     IN p_owner_id INT,
-- --     IN p_shop_id INT,
-- --     IN p_combo_name VARCHAR(150),
-- --     IN p_description TEXT,
-- --     IN p_combo_price NUMERIC(10,2),
-- --     IN p_valid_from TIMESTAMPTZ,
-- --     IN p_valid_until TIMESTAMPTZ,
-- --     IN p_services JSONB,
-- --     INOUT p_combo_id BIGINT
-- -- )
-- -- LANGUAGE plpgsql
-- -- AS $$
-- -- DECLARE
-- --     v_service JSONB;
-- --     v_service_id INT;
-- --     v_quantity INT;
-- --     v_new_combo_id BIGINT;
-- -- BEGIN

-- --     -- 1. Validate Shop and Owner
-- --     IF NOT EXISTS (
-- --         SELECT 1
-- --         FROM shops
-- --         WHERE shopid = p_shop_id
-- --           AND ownerid = p_owner_id
-- --     ) THEN
-- --         RAISE EXCEPTION 'Shop not found or unauthorized owner';
-- --     END IF;

-- --     -- 2. Validate Combo Name
-- --     IF p_combo_name IS NULL
-- --        OR TRIM(p_combo_name) = '' THEN
-- --         RAISE EXCEPTION 'Combo name is required';
-- --     END IF;

-- --     -- 3. Validate Combo Price
-- --     IF p_combo_price IS NULL OR p_combo_price < 0 THEN
-- --         RAISE EXCEPTION 'Invalid combo price';
-- --     END IF;

-- --     -- 4. Validate Validity Period
-- --     IF p_valid_from IS NOT NULL
-- --        AND p_valid_until IS NOT NULL
-- --        AND p_valid_until <= p_valid_from THEN
-- --         RAISE EXCEPTION 'Invalid combo validity period';
-- --     END IF;

-- --     -- 5. Validate Services JSON
-- --     IF p_services IS NULL
-- --        OR jsonb_typeof(p_services) <> 'array'
-- --        OR jsonb_array_length(p_services) = 0 THEN
-- --         RAISE EXCEPTION 'At least one service is required';
-- --     END IF;

-- --     -- 6. Insert Combo Offer
-- --     INSERT INTO combo_offers (
-- --         shop_id,
-- --         combo_name,
-- --         description,
-- --         combo_price,
-- --         is_active,
-- --         valid_from,
-- --         valid_until,
-- --         created_at
-- --     )
-- --     VALUES (
-- --         p_shop_id,
-- --         TRIM(p_combo_name),
-- --         p_description,
-- --         p_combo_price,
-- --         TRUE,
-- --         p_valid_from,
-- --         p_valid_until,
-- --         NOW()
-- --     )
-- --     RETURNING combo_id INTO v_new_combo_id;

-- --     -- 7. Insert Combo Services
-- --     FOR v_service IN
-- --         SELECT value
-- --         FROM jsonb_array_elements(p_services)
-- --     LOOP

-- --         v_service_id :=
-- --             (v_service ->> 'service_id')::INT;

-- --         v_quantity :=
-- --             COALESCE(
-- --                 (v_service ->> 'quantity')::INT,
-- --                 1
-- --             );

-- --         -- Validate Service ID and Quantity
-- --         IF v_service_id IS NULL OR v_quantity <= 0 THEN
-- --             RAISE EXCEPTION 'Invalid service ID or quantity';
-- --         END IF;

-- --         -- Check Service belongs to the same Shop
-- --         IF NOT EXISTS (
-- --             SELECT 1
-- --             FROM services
-- --             WHERE service_id = v_service_id
-- --               AND shop_id = p_shop_id
-- --               AND is_active = TRUE
-- --         ) THEN
-- --             RAISE EXCEPTION
-- --                 'Service % is invalid, inactive or belongs to another shop',
-- --                 v_service_id;
-- --         END IF;

-- --         -- Insert Service into Combo
-- --         INSERT INTO combo_offer_services (
-- --             combo_id,
-- --             service_id,
-- --             quantity
-- --         )
-- --         VALUES (
-- --             v_new_combo_id,
-- --             v_service_id,
-- --             v_quantity
-- --         );

-- --     END LOOP;

-- --     -- 8. Return New Combo ID
-- --     p_combo_id := v_new_combo_id;

-- -- END;
-- -- $$;




-- CREATE OR REPLACE PROCEDURE sp_update_combo_offer(
--     IN p_owner_id INT,
--     IN p_combo_id BIGINT,
--     IN p_combo_name VARCHAR(150),
--     IN p_description TEXT,
--     IN p_combo_price NUMERIC(10,2),
--     IN p_is_active BOOLEAN,
--     IN p_valid_from TIMESTAMPTZ,
--     IN p_valid_until TIMESTAMPTZ,
--     IN p_services JSONB
-- )
-- LANGUAGE plpgsql
-- AS $$
-- DECLARE
--     v_shop_id INT;
--     v_service JSONB;
--     v_service_id INT;
--     v_quantity INT;
--     v_total INT;
--     v_distinct INT;
-- BEGIN

--     -- 1. Check Combo ownership
--     SELECT c.shop_id
--     INTO v_shop_id
--     FROM combo_offers c
--     JOIN shops s ON s.shopid = c.shop_id
--     WHERE c.combo_id = p_combo_id
--       AND s.ownerid = p_owner_id;

--     IF NOT FOUND THEN
--         RAISE EXCEPTION
--             'Combo not found or unauthorized owner';
--     END IF;


--     -- 2. Validate Combo Name
--     IF p_combo_name IS NULL
--        OR TRIM(p_combo_name) = '' THEN
--         RAISE EXCEPTION 'Combo name is required';
--     END IF;


--     -- 3. Validate Combo Price
--     IF p_combo_price IS NULL OR p_combo_price < 0 THEN
--         RAISE EXCEPTION 'Invalid combo price';
--     END IF;


--     -- 4. Validate Active Status
--     IF p_is_active IS NULL THEN
--         RAISE EXCEPTION 'Combo active status is required';
--     END IF;


--     -- 5. Validate Validity Period
--     IF p_valid_from IS NOT NULL
--        AND p_valid_until IS NOT NULL
--        AND p_valid_until <= p_valid_from THEN
--         RAISE EXCEPTION 'Invalid combo validity period';
--     END IF;


--     -- 6. Validate Services (if provided)
--     IF p_services IS NOT NULL THEN

--         IF jsonb_typeof(p_services) <> 'array'
--            OR jsonb_array_length(p_services) = 0 THEN
--             RAISE EXCEPTION
--                 'At least one service is required';
--         END IF;


--         -- Validate each service
--         FOR v_service IN
--             SELECT value
--             FROM jsonb_array_elements(p_services)
--         LOOP

--             -- Check service_id format
--             IF COALESCE(v_service ->> 'service_id', '')
--                !~ '^[1-9][0-9]*$' THEN
--                 RAISE EXCEPTION 'Invalid service_id';
--             END IF;

--             v_service_id :=
--                 (v_service ->> 'service_id')::INT;


--             -- Quantity defaults to 1
--             IF v_service ->> 'quantity' IS NULL THEN
--                 v_quantity := 1;
--             ELSE
--                 IF v_service ->> 'quantity'
--                    !~ '^[1-9][0-9]*$' THEN
--                     RAISE EXCEPTION 'Invalid service quantity';
--                 END IF;

--                 v_quantity :=
--                     (v_service ->> 'quantity')::INT;
--             END IF;


--             -- Check service belongs to same shop
--             IF NOT EXISTS (
--                 SELECT 1
--                 FROM services
--                 WHERE service_id = v_service_id
--                   AND shop_id = v_shop_id
--                   AND is_active = TRUE
--             ) THEN
--                 RAISE EXCEPTION
--                     'Service % is invalid, inactive or belongs to another shop',
--                     v_service_id;
--             END IF;

--         END LOOP;


--         -- Check duplicate services
--         SELECT
--             COUNT(*),
--             COUNT(DISTINCT (value ->> 'service_id')::INT)
--         INTO v_total, v_distinct
--         FROM jsonb_array_elements(p_services);

--         IF v_total <> v_distinct THEN
--             RAISE EXCEPTION
--                 'Duplicate services are not allowed';
--         END IF;

--     END IF;


--     -- 7. Update Combo Information
--     UPDATE combo_offers
--     SET
--         combo_name = TRIM(p_combo_name),
--         description = p_description,
--         combo_price = p_combo_price,
--         is_active = p_is_active,
--         valid_from = p_valid_from,
--         valid_until = p_valid_until,
--         updated_at = NOW()
--     WHERE combo_id = p_combo_id;


--     -- 8. Replace Services only when provided
--     IF p_services IS NOT NULL THEN

--         DELETE FROM combo_offer_services
--         WHERE combo_id = p_combo_id;


--         FOR v_service IN
--             SELECT value
--             FROM jsonb_array_elements(p_services)
--         LOOP

--             v_service_id :=
--                 (v_service ->> 'service_id')::INT;

--             v_quantity :=
--                 COALESCE(
--                     (v_service ->> 'quantity')::INT,
--                     1
--                 );

--             INSERT INTO combo_offer_services (
--                 combo_id,
--                 service_id,
--                 quantity
--             )
--             VALUES (
--                 p_combo_id,
--                 v_service_id,
--                 v_quantity
--             );

--         END LOOP;

--     END IF;

-- END;
-- $$;

-- ALTER TABLE tokens
-- ADD COLUMN time_slot VARCHAR(20),
-- ADD COLUMN notes TEXT,
-- ADD COLUMN qr_code VARCHAR(255);

-- ALTER TABLE shops
-- ADD COLUMN slot_interval_min INT NOT NULL DEFAULT 30
-- CHECK (slot_interval_min > 0);




-- CREATE TABLE IF NOT EXISTS public.tokenbookingmode (
--     mode_id SMALLINT PRIMARY KEY,
--     mode_name VARCHAR(10) NOT NULL UNIQUE,
--     CONSTRAINT tokenbookingmode_fixed_values CHECK (
--         (mode_id = 1 AND mode_name = 'LIVE')
--         OR (mode_id = 2 AND mode_name = 'SLOT')
--         OR (mode_id = 3 AND mode_name = 'BOTH')
--     )
-- );

-- INSERT INTO public.tokenbookingmode (mode_id, mode_name)
-- VALUES
--     (1, 'LIVE'),
--     (2, 'SLOT'),
--     (3, 'BOTH')
-- ON CONFLICT (mode_id)
-- DO UPDATE SET mode_name = EXCLUDED.mode_name;



-- ALTER TABLE public.shops
-- ADD COLUMN IF NOT EXISTS booking_mode_id SMALLINT NOT NULL DEFAULT 3;

-- ALTER TABLE public.shops
-- ADD CONSTRAINT fk_shops_booking_mode
--     FOREIGN KEY (booking_mode_id)
--     REFERENCES public.tokenbookingmode(mode_id);

-- ALTER TABLE public.shops
-- ALTER COLUMN slot_interval_min SET DEFAULT 30;

-- ALTER TABLE public.shops
-- ADD CONSTRAINT ck_shops_slot_interval
--     CHECK (slot_interval_min BETWEEN 5 AND 180);


-- ALTER TABLE public.tokens
-- ADD COLUMN IF NOT EXISTS booking_mode_id SMALLINT NOT NULL DEFAULT 1,
-- ADD COLUMN IF NOT EXISTS slot_start_time TIME NULL,
-- ADD COLUMN IF NOT EXISTS slot_end_time   TIME NULL;

-- ALTER TABLE public.tokens
-- ADD CONSTRAINT fk_tokens_booking_mode
--     FOREIGN KEY (booking_mode_id)
--     REFERENCES public.tokenbookingmode(mode_id);

-- -- tokens টেবিলে শুধু 1 (LIVE) বা 2 (SLOT) এলাউড, কখনো 3 (BOTH) নয়
-- ALTER TABLE public.tokens
-- ADD CONSTRAINT ck_tokens_booking_mode_valid
--     CHECK (booking_mode_id IN (1, 2));

-- ALTER TABLE public.tokens
-- ADD CONSTRAINT ck_tokens_slot_range
--     CHECK (
--         slot_start_time IS NULL
--         OR slot_end_time IS NULL
--         OR slot_end_time > slot_start_time
--     );

-- -- Overlap চেক ও স্লট কুয়েরি দ্রুত করার জন্য Index
-- CREATE INDEX IF NOT EXISTS idx_tokens_shop_counter_date_slot
-- ON public.tokens (shop_id, counter_id, date, slot_start_time, slot_end_time);


CREATE OR REPLACE PROCEDURE public.sp_get_shop_slots
(
    -- IN PARAMETERS
    IN  p_shop_id         INTEGER,
    IN  p_service_id      INTEGER,
    IN  p_date            DATE,
    IN  p_counter_id      INTEGER,

    -- OUT PARAMETERS
    OUT p_slots_cursor    REFCURSOR,
    OUT p_status_code     INTEGER,
    OUT p_status_message  VARCHAR
)
LANGUAGE plpgsql
AS $procedure$
DECLARE
    v_is_active       BOOLEAN;
    v_booking_mode    SMALLINT;
    v_interval_min    INTEGER;
    v_operating_hours JSONB;
    v_est_time_min    INTEGER;
    v_day_key         TEXT;
    v_day_obj         JSONB;
    v_is_closed       BOOLEAN;
    v_open_time       TIME;
    v_close_time      TIME;
    v_ist_now         TIMESTAMP;
    v_ist_today       DATE;
    v_ist_time        TIME;
    v_open_counters   INTEGER;
BEGIN
    p_slots_cursor := 'shop_slots_cursor';
    p_status_code := 0;
    p_status_message := NULL;

    v_ist_now   := NOW() AT TIME ZONE 'Asia/Kolkata';
    v_ist_today := v_ist_now::DATE;
    v_ist_time  := v_ist_now::TIME;

    -- 1. Basic Input Validation
    IF p_shop_id IS NULL OR p_shop_id <= 0 THEN
        p_status_message := 'Invalid Shop ID.';
        RETURN;
    END IF;

    IF p_service_id IS NULL OR p_service_id <= 0 THEN
        p_status_message := 'Service ID is required to calculate slot availability.';
        RETURN;
    END IF;

    IF p_date IS NULL THEN
        p_status_message := 'Booking date is required.';
        RETURN;
    END IF;

    IF p_date < v_ist_today THEN
        p_status_message := 'Cannot view slots for a past date.';
        RETURN;
    END IF;

    -- 2. Check Shop exists, is active & supports SLOT (2) or BOTH (3)
    SELECT isactive, booking_mode_id, COALESCE(slot_interval_min, 30), operating_hours
    INTO v_is_active, v_booking_mode, v_interval_min, v_operating_hours
    FROM public.shops
    WHERE shopid = p_shop_id;

    IF NOT FOUND THEN
        p_status_message := 'Shop not found.';
        RETURN;
    END IF;

    IF v_is_active IS DISTINCT FROM TRUE THEN
        p_status_message := 'Shop is currently inactive.';
        RETURN;
    END IF;

    IF v_booking_mode NOT IN (2, 3) THEN
        p_status_message := 'This shop only supports live walk-in queue.';
        RETURN;
    END IF;

    -- 3. Fetch Service estimated_time_min
    SELECT estimated_time_min
    INTO v_est_time_min
    FROM public.services
    WHERE service_id = p_service_id
      AND shop_id = p_shop_id
      AND is_active = TRUE;

    IF NOT FOUND THEN
        p_status_message := 'Active service not found for this shop.';
        RETURN;
    END IF;

    -- 4. Validate optional counter_id
    IF p_counter_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.counters
            WHERE counter_id = p_counter_id
              AND shop_id = p_shop_id
              AND UPPER(TRIM(status)) = 'OPEN'
        ) THEN
            p_status_message := 'Selected counter is closed or does not belong to this shop.';
            RETURN;
        END IF;
    ELSE
        SELECT COUNT(*)
        INTO v_open_counters
        FROM public.counters
        WHERE shop_id = p_shop_id
          AND UPPER(TRIM(status)) = 'OPEN';

        IF v_open_counters = 0 THEN
            p_status_message := 'No open counters available for this shop.';
            RETURN;
        END IF;
    END IF;

    -- 5. Read operating_hours for the requested day
    v_day_key := LOWER(TRIM(TO_CHAR(p_date, 'Day')));
    v_day_obj := v_operating_hours -> v_day_key;

    IF v_day_obj IS NULL THEN
        p_status_message := 'Operating hours not configured for this day.';
        RETURN;
    END IF;

    v_is_closed  := COALESCE((v_day_obj ->> 'is_closed')::BOOLEAN, FALSE);
    v_open_time  := NULLIF(TRIM(v_day_obj ->> 'open'), '')::TIME;
    v_close_time := NULLIF(TRIM(v_day_obj ->> 'close'), '')::TIME;

    IF v_is_closed = TRUE OR v_open_time IS NULL OR v_close_time IS NULL OR v_open_time >= v_close_time THEN
        p_status_message := 'Shop is closed on this date.';
        RETURN;
    END IF;

    IF (p_date + v_open_time) > (p_date + v_close_time - make_interval(mins => v_est_time_min)) THEN
        p_status_message := 'Service duration exceeds shop operating hours.';
        RETURN;
    END IF;

    -- 6. Generate candidate slots & check counter-level time-range overlap
    OPEN p_slots_cursor FOR
        WITH candidate_slots AS (
            SELECT
                gs::TIME AS slot_start_time,
                (gs + make_interval(mins => v_est_time_min))::TIME AS slot_end_time
            FROM GENERATE_SERIES(
                p_date + v_open_time,
                p_date + v_close_time - make_interval(mins => v_est_time_min),
                make_interval(mins => v_interval_min)
            ) AS gs
            WHERE p_date > v_ist_today
               OR gs::TIME >= v_ist_time
        ),
        open_counters AS (
            SELECT c.counter_id
            FROM public.counters c
            WHERE c.shop_id = p_shop_id
              AND UPPER(TRIM(c.status)) = 'OPEN'
              AND (p_counter_id IS NULL OR c.counter_id = p_counter_id)
        )
        SELECT
            cs.slot_start_time,
            cs.slot_end_time,
            TO_CHAR(cs.slot_start_time, 'HH24:MI') || ' - ' || TO_CHAR(cs.slot_end_time, 'HH24:MI') AS slot_label,
            COUNT(oc.counter_id) FILTER (
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM public.tokens t
                    WHERE t.shop_id = p_shop_id
                      AND t.counter_id = oc.counter_id
                      AND t.date = p_date
                      AND t.status_id IN (1, 2, 6) -- WAITING, SERVING, ON_HOLD
                      AND t.slot_start_time IS NOT NULL
                      AND t.slot_end_time   IS NOT NULL
                      AND t.slot_start_time < cs.slot_end_time
                      AND t.slot_end_time   > cs.slot_start_time
                )
            )::INTEGER AS available_counters_count,
            (
                COUNT(oc.counter_id) FILTER (
                    WHERE NOT EXISTS (
                        SELECT 1
                        FROM public.tokens t
                        WHERE t.shop_id = p_shop_id
                          AND t.counter_id = oc.counter_id
                          AND t.date = p_date
                          AND t.status_id IN (1, 2, 6)
                          AND t.slot_start_time IS NOT NULL
                          AND t.slot_end_time   IS NOT NULL
                          AND t.slot_start_time < cs.slot_end_time
                          AND t.slot_end_time   > cs.slot_start_time
                    )
                ) > 0
            ) AS is_available
        FROM candidate_slots cs
        CROSS JOIN open_counters oc
        GROUP BY cs.slot_start_time, cs.slot_end_time
        ORDER BY cs.slot_start_time ASC;

    p_status_code := 1;
    p_status_message := 'Slots retrieved successfully.';

EXCEPTION
    WHEN OTHERS THEN
        p_status_code := -1;
        p_status_message := SQLERRM;
END;
$procedure$;