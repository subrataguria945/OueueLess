from Library.Database.pool import get_connection
from psycopg.types.json import Jsonb
from psycopg import sql
from psycopg.rows import dict_row
import psycopg

#create shop for owner
def create_shop_for_owner(user_id: int, data: dict):
    with get_connection() as conn:
        with conn.cursor() as cur:
            # Authenticated user-এর owner ID বের করো
            cur.execute(
                """
                SELECT o.ownerid
                FROM public.owners o
                JOIN public.users u ON u.userid = o.userid
                WHERE u.userid = %s
                  AND u.roleid = 2
                  AND u.status = TRUE
                """,
                (user_id,),
            )
            user = cur.fetchone()

            if user is None or user[0] is None:
                return None

            owner_id = user[0]

            operating_hours = data.get("operating_hours")
            cur.execute(
                """
                CALL public.sp_create_shop(
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    NULL, NULL, NULL
                )
                """,
                (
                    owner_id,
                    user_id,
                    data.get("shop_name"),
                    data.get("description"),
                    data.get("address"),
                    data.get("city"),
                    data.get("state"),
                    data.get("pincode"),
                    data.get("phone"),
                    data.get("email"),
                    data.get("shop_image"),
                    data.get("max_daily_tokens"),
                    data.get("is_queue_open"),
                    Jsonb(operating_hours) if operating_hours is not None else None,
                    data.get("latitude"),
                    data.get("longitude"),
                ),
            )

            result = cur.fetchone()
            if result is None:
                raise RuntimeError("sp_create_shop returned no result")

            shop_id, status_code, status_message = result

            return {
                "shop_id": shop_id,
                "status_code": status_code,
                "message": status_message,
            }


def update_shop_for_owner(user_id: int, shop_id: int, data: dict):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT o.ownerid
                FROM public.owners o
                JOIN public.users u ON u.userid = o.userid
                WHERE u.userid = %s
                  AND u.roleid = 2
                  AND u.status = TRUE
                """,
                (user_id,),
            )
            user = cur.fetchone()

            if user is None:
                return None

            owner_id = user[0]
            hours = data.get("operating_hours")

            cur.execute(
                """
                CALL public.sp_update_shop(
                    %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    NULL, NULL
                )
                """,
                (
                    shop_id,
                    owner_id,
                    user_id,
                    data.get("shop_name"),
                    data.get("description"),
                    data.get("address"),
                    data.get("city"),
                    data.get("state"),
                    data.get("pincode"),
                    data.get("phone"),
                    data.get("email"),
                    data.get("shop_image"),
                    data.get("max_daily_tokens"),
                    data.get("is_queue_open"),
                    Jsonb(hours) if hours is not None else None,
                    data.get("latitude"),
                    data.get("longitude"),
                ),
            )

            result = cur.fetchone()
            if result is None:
                raise RuntimeError("sp_update_shop returned no result")

            status_code, status_message = result
            return {"status_code": status_code, "message": status_message}


def delete_shop_for_owner(user_id: int, shop_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT o.ownerid
                FROM public.owners o
                JOIN public.users u ON u.userid = o.userid
                WHERE u.userid = %s
                  AND u.roleid = 2
                  AND u.status = TRUE
                """,
                (user_id,),
            )
            user = cur.fetchone()

            if user is None:
                return None

            cur.execute(
                """
                CALL public.sp_delete_shop(%s, %s, %s, NULL, NULL)
                """,
                (shop_id, user[0], user_id),
            )

            result = cur.fetchone()
            if result is None:
                raise RuntimeError("sp_delete_shop returned no result")

            status_code, status_message = result
            return {"status_code": status_code, "message": status_message}

def get_active_shops_by_pincode(pincode: str):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CALL public.sp_get_active_shops_by_pincode(
                    %s,
                    NULL,
                    NULL,
                    NULL
                )
                """,
                (pincode,),
            )

            result = cur.fetchone()

            if result is None:
                raise RuntimeError(
                    "sp_get_active_shops_by_pincode returned no result"
                )

            cursor_name, status_code, status_message = result

            shops = []

            if status_code == 1:
                cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(
                        sql.Identifier(cursor_name)
                    )
                )

                rows = cur.fetchall()
                columns = (
                    "shop_id",
                    "shop_name",
                    "description",
                    "address",
                    "city",
                    "state",
                    "pincode",
                    "phone",
                    "email",
                    "shop_image",
                    "is_active",
                    "is_queue_open",
                    "max_daily_tokens",
                    "operating_hours",
                )

                shops = [dict(zip(columns, row)) for row in rows]

            return {
                "status_code": status_code,
                "message": status_message,
                "shops": shops,
            }


def get_shop_by_id_indb(shop_id):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "select public.get_shop_display_data(%s);",
                    (shop_id,),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    return {
                        "status": 404,
                        "error": "NOT_FOUND",
                        "message": "Shop not found"
                    }

                shop_data = result[0]

                return {
                    "status": 200,
                    "message": "Shop details retrieved successfully",
                    "data": shop_data
                }

    except psycopg.errors.NoDataFound as e:
        msg = str(e).split("\n")[0].strip()
        return {
            "status": 404,
            "error": "NOT_FOUND",
            "message": msg or "Shop not found or inactive"
        }
    except psycopg.errors.InvalidParameterValue as e:
        msg = str(e).split("\n")[0].strip()
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg
        }
    except Exception as e:
        print("Get Shop By ID DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e)
        }


def get_open_shops(location: str | None, search: str | None) -> list[dict]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CALL public.sp_search_open_shops(%s, %s, NULL)
                """,
                (location, search),
            )

            result = cur.fetchone()
            if result is None:
                raise RuntimeError("sp_search_open_shops returned no result")

            cursor_name = result[0]

            cur.execute(
                sql.SQL("FETCH ALL FROM {}").format(
                    sql.Identifier(cursor_name)
                )
            )
            rows = cur.fetchall()

            columns = (
                "shop_id",
                "owner_id",
                "shop_name",
                "description",
                "address",
                "city",
                "state",
                "pincode",
                "phone",
                "email",
                "shop_image",
                "current_serving",
                "waiting_count",
                "est_wait_mins",
            )

            return [dict(zip(columns, row)) for row in rows]

def get_tokens_by_shop_id_indb(shop_id: int, user_id: int, from_date, to_date=None):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.get_shop_tokens_for_user(%s, %s, %s, %s);",
                    (user_id, shop_id, from_date, to_date),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    return {
                        "status": 404,
                        "error": "NOT_FOUND",
                        "message": "Shop not found",
                    }

                tokens_data = result[0]

                return {
                    "status": 200,
                    "message": "Tokens data retrieved successfully",
                    "data": tokens_data,
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "Forbidden:" in msg:
            return {
                "status": 403,
                "error": "FORBIDDEN",
                "message": msg.removeprefix("Forbidden:").strip(),
            }
        if "Shop not found" in msg:
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Get Tokens By Shop ID DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }
    

def get_counters_by_shop_id_indb(shop_id: int, user_id: int):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.get_counters_by_shop_id(%s, %s);",
                    (user_id, shop_id),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    return {
                        "status": 404,
                        "error": "NOT_FOUND",
                        "message": "Shop not found",
                    }

                counters_data = result[0]

                return {
                    "status": 200,
                    "message": "Counters data retrieved successfully",
                    "data": counters_data,
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "Shop not found" in msg:
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Get Counters By Shop ID DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def update_counter_assignment_indb(
    user_id: int,
    shop_id: int,
    counter_id: int,
    action: str,
    staff_id: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.update_counter_assignment(%s, %s, %s, %s, %s);",
                    (user_id, shop_id, counter_id, action, staff_id),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    con.rollback()
                    return {
                        "status": 404,
                        "error": "NOT_FOUND",
                        "message": "Counter not found",
                    }

                con.commit()
                return {
                    "status": 200,
                    "message": "Counter updated successfully",
                    "data": result[0],
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "not found" in msg.lower():
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        if "already occupied" in msg.lower():
            return {
                "status": 409,
                "error": "CONFLICT",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Update Counter Assignment DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def call_next_token_indb(user_id: int, shop_id: int, counter_id: int | None = None):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.call_next_token(%s, %s, %s);",
                    (user_id, shop_id, counter_id),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database",
                    }

                con.commit()
                data = result[0]
                msg = (
                    "Next token called successfully"
                    if data.get("has_next")
                    else "No waiting tokens in queue"
                )
                return {
                    "status": 200,
                    "message": msg,
                    "data": data,
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "not found" in msg.lower():
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Call Next Token DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def manage_shop_token_indb(
    user_id: int,
    shop_id: int,
    token_id: int,
    action: str,
    counter_id: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.manage_shop_token(%s, %s, %s, %s, %s);",
                    (user_id, shop_id, token_id, action, counter_id),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database",
                    }

                con.commit()
                data = result[0]
                msg = (
                    "Token auto-skipped after 3 calls"
                    if data.get("auto_skipped")
                    else f"Token {action.lower()} action completed successfully"
                )
                return {
                    "status": 200,
                    "message": msg,
                    "data": data,
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "not found" in msg.lower():
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Manage Shop Token DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def issue_walkin_token_indb(
    user_id: int,
    shop_id: int,
    service_id: int | None,
    guest_name: str,
    guest_phone: str | None = None,
    is_priority: bool = False,
    combo_id: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.issue_walkin_token(%s, %s, %s, %s, %s, %s, %s);",
                    (user_id, shop_id, service_id, guest_name, guest_phone, is_priority, combo_id),
                )
                result = cur.fetchone()
                if not result or result[0] is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database",
                    }

                con.commit()
                return {
                    "status": 200,
                    "message": "Walk-in token issued successfully",
                    "data": result[0],
                }

    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "not found" in msg.lower():
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        if "already exists" in msg.lower():
            return {
                "status": 409,
                "error": "CONFLICT",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except Exception as e:
        print("Issue Walk-in Token DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e),
        }


def add_shop_service_indb(
    user_id: int,
    shop_id: int,
    service_name: str,
    estimated_time_min: int,
    price: float,
    description: str | None = None,
    media: list[dict] | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_add_shop_service(
                        %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        service_name,
                        description,
                        estimated_time_min,
                        price,
                        Jsonb(media or []),
                    ),
                )

                result = cur.fetchone()

                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                service_id, status_code, status_message = result

                if status_code == 1:
                    con.commit()
                    return {
                        "status": 201,
                        "message": status_message,
                        "data": {
                            "service_id": service_id,
                            "shop_id": shop_id,
                            "service_name": service_name,
                            "description": description,
                            "estimated_time_min": estimated_time_min,
                            "price": price,
                            "media": media or [],
                        },
                    }

                con.rollback()

                if status_message == "An active owner account is required.":
                    return {
                        "status": 403,
                        "error": "FORBIDDEN",
                        "message": status_message,
                    }

                if status_message == "Shop does not exist or does not belong to this owner.":
                    return {
                        "status": 404,
                        "error": "NOT_FOUND",
                        "message": status_message,
                    }

                if status_message == "Service already exists in this shop.":
                    return {
                        "status": 409,
                        "error": "CONFLICT",
                        "message": status_message,
                    }

                return {
                    "status": 400,
                    "error": "BAD_REQUEST",
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Add Shop Service DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to create service.",
        }


def update_shop_service_indb(
    user_id: int,
    shop_id: int,
    service_id: int,
    service_name: str | None = None,
    estimated_time_min: int | None = None,
    price=None,
    is_active: bool | None = None,
    description: str | None = None,
    media: list[dict] | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_update_shop_service(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        service_id,
                        service_name,
                        description,
                        estimated_time_min,
                        price,
                        is_active,
                        Jsonb(media) if media is not None else None,
                    ),
                )

                result = cur.fetchone()

                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                status_code, status_message = result

                if status_code == 200:
                    con.commit()
                    return {
                        "status": 200,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": status_code,
                    "error": "UPDATE_FAILED",
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Update Shop Service DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to update service.",
        }


def add_shop_counter_indb(
    user_id: int,
    shop_id: int,
    counter_name: str,
    counter_status: str = "CLOSED",
    current_staff_id: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_add_shop_counter(
                        %s, %s, %s, %s, %s,
                        NULL, NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        counter_name,
                        counter_status,
                        current_staff_id,
                    ),
                )

                result = cur.fetchone()
                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                counter_id, status_code, status_message = result

                if status_code == 201:
                    con.commit()
                    return {
                        "status": 201,
                        "message": status_message,
                        "data": {
                            "counter_id": counter_id,
                            "shop_id": shop_id,
                            "counter_name": counter_name,
                            "status": counter_status,
                            "current_staff_id": current_staff_id,
                        },
                    }

                con.rollback()
                return {
                    "status": status_code,
                    "error": "CREATE_FAILED",
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Add Shop Counter DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to create counter.",
        }


def add_shop_staff_indb(
    owner_user_id: int,
    shop_id: int,
    fullname: str,
    email: str,
    password: str,
    phone: str | None,
    address: str | None,
    role_id: int,
    salary,
    profile_image: str | None = None,
    bio: str | None = None,
    specialty: str | None = None,
    experience_years: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_add_shop_staff(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL, NULL
                    );
                    """,
                    (
                        owner_user_id,
                        shop_id,
                        fullname,
                        email,
                        password,
                        phone,
                        address,
                        role_id,
                        salary,
                        profile_image,
                        bio,
                        specialty,
                        experience_years,
                    ),
                )

                result = cur.fetchone()

                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                staff_id, staff_user_id, status_code, status_message = result

                if status_code == 1:
                    con.commit()
                    return {
                        "status": 201,
                        "message": status_message,
                        "data": {
                            "staff_id": staff_id,
                            "user_id": staff_user_id,
                            "shop_id": shop_id,
                            "fullname": fullname,
                            "email": email,
                            "phone": phone,
                            "address": address,
                            "role_id": role_id,
                            "salary": salary,
                            "profile_image": profile_image,
                            "bio": bio,
                            "specialty": specialty,
                            "experience_years": experience_years,
                        },
                    }

                con.rollback()

                if status_code == -1:
                    return {
                        "status": 500,
                        "error": "DATABASE_ERROR",
                        "message": "Unable to add staff.",
                    }

                error_mapping = {
                    "Active owner account required.": (403, "FORBIDDEN"),
                    "Active shop not found or does not belong to this owner.": (404, "NOT_FOUND"),
                    "Invalid staff role.": (400, "INVALID_ROLE"),
                    "Salary cannot be negative.": (400, "INVALID_SALARY"),
                    "An account with this email already exists.": (409, "CONFLICT"),
                    "Duplicate email or staff record detected.": (409, "CONFLICT"),
                }

                http_status, error_code = error_mapping.get(
                    status_message,
                    (400, "BAD_REQUEST"),
                )

                return {
                    "status": http_status,
                    "error": error_code,
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Add Shop Staff DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to add staff.",
        }


def get_shop_staff_indb(user_id: int, shop_id: int):
    cursor_name = "shop_staff_cursor"
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_get_shop_staff(
                        %s, %s, %s, NULL, NULL
                    );
                    """,
                    (user_id, shop_id, cursor_name),
                )
                result = cur.fetchone()
                if result is None:
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                _, status_code, status_message = result

                if status_code != 200:
                    return {
                        "status": status_code,
                        "error": "FETCH_FAILED",
                        "message": status_message,
                    }

            with con.cursor(row_factory=dict_row) as dict_cur:
                dict_cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(sql.Identifier(cursor_name))
                )
                staff_list = dict_cur.fetchall()
                dict_cur.execute(
                    sql.SQL("CLOSE {}").format(sql.Identifier(cursor_name))
                )

            return {
                "status": 200,
                "message": status_message,
                "data": staff_list,
            }

    except psycopg.Error as e:
        print("Get Shop Staff DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to fetch shop staff.",
        }


def update_shop_staff_indb(
    owner_user_id: int,
    shop_id: int,
    staff_id: int,
    role_id: int | None = None,
    salary=None,
    is_active: bool | None = None,
    bio: str | None = None,
    specialty: str | None = None,
    experience_years: int | None = None,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_update_shop_staff(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL
                    );
                    """,
                    (
                        owner_user_id,
                        shop_id,
                        staff_id,
                        role_id,
                        salary,
                        is_active,
                        bio,
                        specialty,
                        experience_years,
                    ),
                )
                result = cur.fetchone()
                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                status_code, status_message = result
                if status_code == 200:
                    con.commit()
                    return {
                        "status": 200,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": status_code,
                    "error": "UPDATE_FAILED",
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Update Shop Staff DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to update staff.",
        }


def get_shop_services_indb(shop_id: int, include_inactive: bool = False):
    cursor_name = "shop_services_cursor"
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_get_shop_services(
                        %s, %s, %s, NULL, NULL
                    );
                    """,
                    (shop_id, include_inactive, cursor_name),
                )
                result = cur.fetchone()
                if result is None:
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                _, status_code, status_message = result

                if status_code != 200:
                    return {
                        "status": status_code,
                        "error": "NOT_FOUND" if status_code == 404 else "FETCH_FAILED",
                        "message": status_message,
                    }

            with con.cursor(row_factory=dict_row) as dict_cur:
                dict_cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(sql.Identifier(cursor_name))
                )
                services = dict_cur.fetchall()
                dict_cur.execute(
                    sql.SQL("CLOSE {}").format(sql.Identifier(cursor_name))
                )

            return {
                "status": 200,
                "message": status_message,
                "data": services,
            }

    except psycopg.Error as e:
        print("Get Shop Services DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to fetch shop services.",
        }


def add_shop_combo_indb(user_id: int, shop_id: int, data: dict):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_add_shop_combo(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        data.get("combo_name"),
                        data.get("description"),
                        data.get("combo_price"),
                        data.get("is_active", True),
                        data.get("valid_from"),
                        data.get("valid_until"),
                        Jsonb(data.get("services", [])),
                        Jsonb(data.get("media", [])),
                    ),
                )
                result = cur.fetchone()
                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                combo_id, status_code, status_message = result
                if status_code == 201:
                    con.commit()
                    return {
                        "status": 201,
                        "message": status_message,
                        "data": {
                            "combo_id": combo_id,
                            "shop_id": shop_id,
                            "combo_name": data.get("combo_name"),
                            "description": data.get("description"),
                            "combo_price": data.get("combo_price"),
                            "is_active": data.get("is_active", True),
                            "valid_from": data.get("valid_from"),
                            "valid_until": data.get("valid_until"),
                            "services": data.get("services", []),
                            "media": data.get("media", []),
                        },
                    }

                con.rollback()
                return {
                    "status": status_code,
                    "error": "CREATE_FAILED",
                    "message": status_message,
                }

    except psycopg.Error as e:
        print("Add Shop Combo DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to create combo offer.",
        }


def get_shop_combos_indb(shop_id: int, include_inactive: bool = False):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "SELECT public.get_shop_combos(%s, %s);",
                    (shop_id, include_inactive),
                )
                row = cur.fetchone()
                return {
                    "status": 200,
                    "message": "Shop combos fetched successfully.",
                    "data": row[0] if row and row[0] is not None else [],
                }
    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        if "not found" in msg.lower():
            return {
                "status": 404,
                "error": "NOT_FOUND",
                "message": msg,
            }
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except psycopg.Error as e:
        print("Get Shop Combos DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to fetch shop combos.",
        }


def update_shop_combo_indb(user_id: int, shop_id: int, combo_id: int, data: dict):
    services = data.get("services")
    media = data.get("media")
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_update_shop_combo(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL
                    );
                    """,
                    (
                        user_id,
                        shop_id,
                        combo_id,
                        data.get("combo_name"),
                        data.get("description"),
                        data.get("combo_price"),
                        data.get("is_active"),
                        data.get("valid_from"),
                        data.get("valid_until"),
                        Jsonb(services) if services is not None else None,
                        Jsonb(media) if media is not None else None,
                    ),
                )
                result = cur.fetchone()
                if result is None:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                status_code, status_message = result
                if status_code == 200:
                    con.commit()
                    return {
                        "status": 200,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": status_code,
                    "error": "UPDATE_FAILED",
                    "message": status_message,
                }
    except psycopg.Error as e:
        print("Update Shop Combo DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to update combo offer.",
        }


def verify_shop_owner_indb(user_id: int, shop_id: int):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    SELECT o.ownerid
                    FROM public.shops AS s
                    JOIN public.owners AS o
                      ON o.ownerid = s.ownerid
                    JOIN public.users AS u
                      ON u.userid = o.userid
                    WHERE s.shopid = %s
                      AND u.userid = %s
                      AND u.roleid = 2
                      AND u.status = TRUE
                    LIMIT 1;
                    """,
                    (shop_id, user_id),
                )
                row = cur.fetchone()
                if row is None:
                    cur.execute("SELECT 1 FROM public.shops WHERE shopid = %s;", (shop_id,))
                    if cur.fetchone() is None:
                        return {
                            "status": 404,
                            "message": "Shop not found.",
                        }
                    return {
                        "status": 403,
                        "message": "An active owner account for this shop is required.",
                    }
                return {"status": 200, "owner_id": row[0]}
    except psycopg.Error as e:
        print("Verify Shop Owner DB Error:", e)
        return {
            "status": 500,
            "message": "Database error while verifying shop ownership.",
        }


def get_shop_slots_from_db(
    shop_id: int,
    service_id: int,
    booking_date,
    counter_id: int | None = None,
):
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_get_shop_slots(
                        %s, %s, %s, %s,
                        NULL, NULL, NULL
                    )
                    """,
                    (shop_id, service_id, booking_date, counter_id),
                )

                result = cur.fetchone()
                if result is None:
                    raise RuntimeError("sp_get_shop_slots returned no result")

                cursor_name, status_code, status_message = result
                slots = []

                if status_code == 1:
                    cur.execute(
                        sql.SQL("FETCH ALL FROM {}").format(
                            sql.Identifier(cursor_name)
                        )
                    )
                    rows = cur.fetchall()
                    for row in rows:
                        slots.append(
                            {
                                "slot_start_time": row[0].strftime("%H:%M") if row[0] else None,
                                "slot_end_time": row[1].strftime("%H:%M") if row[1] else None,
                                "slot_label": row[2],
                                "available_counters_count": row[3],
                                "is_available": row[4],
                            }
                        )
                    cur.execute(
                        sql.SQL("CLOSE {}").format(sql.Identifier(cursor_name))
                    )

                return {
                    "status_code": status_code,
                    "message": status_message,
                    "slots": slots,
                }
    except psycopg.Error as e:
        print("Get Shop Slots DB Error:", e)
        return {
            "status_code": -1,
            "message": "Unable to retrieve shop slots.",
            "slots": [],
        }


def get_shop_public_staff_indb(shop_id: int):
    cursor_name = "shop_public_staff_cursor"
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_get_shop_public_staff(
                        %s, %s, NULL, NULL
                    );
                    """,
                    (shop_id, cursor_name),
                )
                result = cur.fetchone()
                if result is None:
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database.",
                    }

                _, status_code, status_message = result

                if status_code != 200:
                    return {
                        "status": status_code,
                        "error": "NOT_FOUND" if status_code == 404 else "FETCH_FAILED",
                        "message": status_message,
                    }

            with con.cursor(row_factory=dict_row) as dict_cur:
                dict_cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(sql.Identifier(cursor_name))
                )
                staff_list = dict_cur.fetchall()
                dict_cur.execute(
                    sql.SQL("CLOSE {}").format(sql.Identifier(cursor_name))
                )

            return {
                "status": 200,
                "message": status_message,
                "data": staff_list,
            }

    except psycopg.Error as e:
        print("Get Shop Public Staff DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to fetch shop staff.",
        }


def get_nearby_shops_indb(
    latitude: float,
    longitude: float,
    radius_km: float | None = None,
    search: str | None = None,
    limit: int = 20,
    offset: int = 0,
):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    SELECT public.get_nearby_shops(
                        %s::double precision,
                        %s::double precision,
                        %s::double precision,
                        %s::text,
                        %s::int,
                        %s::int
                    );
                    """,
                    (latitude, longitude, radius_km, search, limit, offset),
                )
                row = cur.fetchone()
                return {
                    "status": 200,
                    "message": "Nearby shops fetched successfully.",
                    "data": row[0] if row and row[0] is not None else [],
                }
    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0].strip()
        return {
            "status": 400,
            "error": "BAD_REQUEST",
            "message": msg,
        }
    except psycopg.Error as e:
        print("Get Nearby Shops DB Error:", e)
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": "Unable to fetch nearby shops.",
        }


def set_shop_advance_percent_indb(shop_id: int, advance_percent: int) -> None:
    with get_connection() as con:
        with con.cursor() as cur:
            cur.execute(
                """
                UPDATE public.shops
                SET advance_percent = %s, updatedat = NOW()
                WHERE shopid = %s
                """,
                (advance_percent, shop_id),
            )
            con.commit()


def attach_advance_percent_to_shops(shops: list[dict]) -> list[dict]:
    if not shops:
        return shops
    shop_ids = [
        s.get("shop_id") or s.get("shopid")
        for s in shops
        if isinstance(s, dict) and (s.get("shop_id") or s.get("shopid")) is not None
    ]
    if not shop_ids:
        return shops

    with get_connection() as con:
        with con.cursor() as cur:
            cur.execute(
                "SELECT shopid, advance_percent FROM public.shops WHERE shopid = ANY(%s)",
                (shop_ids,),
            )
            mapping = {row[0]: int(row[1]) for row in cur.fetchall()}

    for s in shops:
        if not isinstance(s, dict):
            continue
        sid = s.get("shop_id") or s.get("shopid")
        if sid is not None:
            s["advance_percent"] = mapping.get(sid, 0)
    return shops