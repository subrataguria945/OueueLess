import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from Library.Database.pool import get_connection


# Update user profile via sp_update_user stored procedure
def update_user_indb(user_id, fullname, phone, profile_image, address):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_user(%s,%s,%s,%s,%s,NULL,NULL);",
                        (user_id, fullname, phone, profile_image, address),
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"User Update Failed Reason : {status_message}")
                            return {
                                "status": 404,
                                "error": status_code,
                                "message": status_message,
                            }
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except Exception as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 404, "error": "Error While Executing The Query"}
    except Exception as e:
        print(f"Error in database connection: {e}")
        return {"status": 404, "error": "Error While Connecting DB"}


def join_queue_indb(
    user_id: int,
    shop_id: int,
    service_id: int,
    booking_mode_id: int = 1,
    counter_id: int | None = None,
    booking_date=None,
    slot_start_time=None,
    notes: str | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_book_token(
                        %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        service_id,
                        booking_mode_id,
                        counter_id,
                        booking_date,
                        slot_start_time,
                        notes,
                    ),
                )

                result = cur.fetchone()
                if not result:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database",
                    }

                (
                    token_id,
                    token_number,
                    token_str,
                    assigned_counter_id,
                    slot_start_out,
                    slot_end_out,
                    queue_position,
                    estimated_wait_minutes,
                    status_code,
                    status_message,
                ) = result

                if status_code == 1:
                    con.commit()
                    return {
                        "status": 200,
                        "token_id": token_id,
                        "token_number": token_number,
                        "token_str": token_str,
                        "counter_id": assigned_counter_id,
                        "slot_start_time": slot_start_out.strftime("%H:%M") if slot_start_out else None,
                        "slot_end_time": slot_end_out.strftime("%H:%M") if slot_end_out else None,
                        "queue_position": queue_position,
                        "estimated_wait_minutes": estimated_wait_minutes,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": 400 if status_code == 0 else 500,
                    "error": "BOOKING_FAILED" if status_code == 0 else "DATABASE_ERROR",
                    "message": status_message,
                }

    except Exception as e:
        print("Book Token DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def fetch_active_shop_locations():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "CALL public.sp_get_active_shop_locations(%s)",
                ("location_cursor",),
            )
            cur.fetchone()
            cur.execute("FETCH ALL FROM location_cursor")
            rows = cur.fetchall()
            locations = [
                {
                    "city": row[0],
                    "pincode": str(row[1]),
                }
                for row in rows
            ]
            cur.execute("CLOSE location_cursor")

        conn.commit()
        return locations


def get_user_tokens_indb(
    user_id,
    status,
    limit,
    cursor_group,
    cursor_date,
    cursor_token_number,
    cursor_issue_time,
    cursor_token_id,
):
    cursor_name = "user_tokens_cursor"

    try:
        with get_connection() as con:
            with con.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    """
                    CALL public.sp_get_user_tokens(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s
                    )
                    """,
                    (
                        user_id,
                        status,
                        limit,
                        cursor_group,
                        cursor_date,
                        cursor_token_number,
                        cursor_issue_time,
                        cursor_token_id,
                        cursor_name,
                    ),
                )

                cur.fetchone()

                cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(
                        sql.Identifier(cursor_name)
                    )
                )

                return {
                    "status": 200,
                    "data": cur.fetchall(),
                }

    except psycopg.Error as exc:
        return {
            "status": 500,
            "error": str(exc),
        }


def cancel_user_token_indb(user_id, token_id):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_cancel_user_token(
                        %s, %s, NULL, NULL
                    )
                    """,
                    (user_id, token_id),
                )

                result = cur.fetchone()

                if not result:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response from database",
                    }

                status_code, status_message = result

                if status_code == 1:
                    con.commit()
                    return {
                        "status": 200,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": 400,
                    "error": status_code,
                    "message": status_message,
                }

    except psycopg.Error as exc:
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(exc),
        }


def get_user_profile_indb(user_id: int):
    with get_connection() as con:
        with con.cursor() as cur:
            cur.execute(
                """
                SELECT
                    u.userid,
                    r.rolename,
                    u.fullname,
                    u.email,
                    u.phone,
                    u.profileimage,
                    u.address,
                    u.isemailverified,
                    u.createdat
                FROM public.users u
                LEFT JOIN public.roles r ON r.roleid = u.roleid
                WHERE u.userid = %s
                  AND u.status = TRUE
                LIMIT 1;
                """,
                (user_id,),
            )
            row = cur.fetchone()
            if row is None:
                return None

            user_role = row[1]
            joined_date = row[8]
            formatted_joined_date = (
                joined_date.isoformat()
                if hasattr(joined_date, "isoformat")
                else str(joined_date) if joined_date else None
            )

            staff_info = None
            if str(user_role or "").strip().lower() == "staff":
                cur.execute(
                    """
                    SELECT sd.staff_id, sd.shop_id, s.shopname, c.counter_id, c.counter_name
                    FROM public.staff_details AS sd
                    JOIN public.shops AS s ON s.shopid = sd.shop_id
                    LEFT JOIN public.counters AS c
                        ON c.shop_id = sd.shop_id AND c.current_staff_id = sd.staff_id
                    WHERE sd.user_id = %s
                      AND sd.is_active = TRUE
                    LIMIT 1;
                    """,
                    (user_id,),
                )
                staff_row = cur.fetchone()
                if staff_row:
                    staff_info = {
                        "staff_id": staff_row[0],
                        "shop_id": staff_row[1],
                        "shop_name": staff_row[2],
                        "current_counter_id": staff_row[3],
                        "current_counter_name": staff_row[4],
                    }

            return {
                "user_id": row[0],
                "user_role": user_role,
                "fullname": row[2],
                "email": row[3],
                "phone": row[4],
                "profile_image": row[5],
                "address": row[6],
                "is_email_verified": row[7],
                "joined_date": formatted_joined_date,
                "staff_info": staff_info,
            }
