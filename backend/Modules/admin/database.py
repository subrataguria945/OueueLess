import psycopg
from psycopg.rows import dict_row
from Library.Database.pool import get_connection


def get_all_shop_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Fetch shops (paginated or all)
            cur.execute(
                """
                SELECT *
                FROM public.sp_get_all_shops_details(%s, %s, %s)
                """,
                (admin_id, limit, offset)
            )

            shops = cur.fetchall()

            # Fetch total shops count
            cur.execute(
                """
                SELECT public.sp_get_all_shops_count(%s) AS total_records
                """,
                (admin_id,)
            )

            total_records = cur.fetchone()["total_records"]

            return {
                "shops": shops,
                "total_records": total_records
            }



# Fetch all users for admin view via sp_get_all_user_details
def get_all_users_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Owners এবং paginated Users fetch
            cur.execute(
                """
                SELECT public.sp_get_all_user_details(%s, %s, %s) AS result
                """,
                (admin_id, limit, offset)
            )

            response = cur.fetchone()["result"]

            # Total Users count
            cur.execute(
                """
                SELECT public.sp_get_all_users_count(%s) AS total_records
                """,
                (admin_id,)
            )

            total_records = cur.fetchone()["total_records"]

            return {
                "owners": response["owners"],
                "users": response["users"],
                "total_records": total_records
            }


# Fetch all owners and their shop details for admin
def get_all_owners_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Fetch paginated owners
            cur.execute(
                """
                SELECT *
                FROM public.sp_get_all_owners_details(%s, %s, %s)
                """,
                (admin_id, limit, offset)
            )
            owners = cur.fetchall()

            # Fetch total owners count
            cur.execute(
                """
                SELECT public.sp_get_all_owners_count(%s) AS total_records
                """,
                (admin_id,)
            )
            total_records = cur.fetchone()["total_records"]

            return {
                "owners": owners,
                "total_records": total_records
            }
# Insert a new owner via sp_add_owner stored procedure
def insert_owner_indb(admin_user_id, fullname, email, password, phone, address, max_shop_count, backup_id):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_add_owner(%s, %s, %s, %s, %s, %s,%s, %s, NULL, NULL, NULL, NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);",
                        (admin_user_id, fullname, email, password, phone, address, max_shop_count, backup_id)
                    )
                    result = cur.fetchone()
                    if result:
                        (status_code, status_message, owner_id, user_id, fullname, email, phone, address, max_shop_count, backup_id, shop_count, account_status, joined_date) = result
                        print("New Owner ID:", owner_id)
                        print("New User ID:", user_id)
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Added Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "owner_id": owner_id,
                                    "user_id": user_id,
                                    "fullname": fullname,
                                    "email": email,
                                    "phone": phone,
                                    "address": address,
                                    "max_shop_count": max_shop_count,
                                    "backup_id": backup_id,
                                    "shop_count": shop_count,
                                    "account_status": account_status,
                                    "joined_date": joined_date
                                }
                            }
                        else:
                            con.rollback()
                            print(f"Owner Addition Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Update owner profile details via sp_update_owner
def update_owner_indb(admin_user_id, owner_id, fullname, email, phone, address, max_shop_count, backup_id ,status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_owner(%s, %s, %s, %s, %s, %s, %s, %s, %s, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);",
                        (admin_user_id, owner_id, fullname, email, phone, address, max_shop_count, backup_id, status)
                    )
                    result = cur.fetchone()
                    if result:
                        (
                            status_code,
                            status_message,
                            out_owner_id,
                            out_fullname,
                            out_email,
                            out_phone,
                            out_address,
                            out_max_shop_count,
                            out_backup_id
                        ) = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Updated Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "owner_id": out_owner_id,
                                    "fullname": out_fullname,
                                    "email": out_email,
                                    "phone": out_phone,
                                    "address": out_address,
                                    "max_shop_count": out_max_shop_count,
                                    "backup_id": out_backup_id
                                }
                            }
                        else:
                            con.rollback()
                            print(f"Owner Update Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Update user profile details via sp_update_user
def update_user_indb(admin_user_id, user_id, fullname, email, phone, address,status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_userby_admin(%s, %s, %s, %s, %s, %s, %s, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);",
                        (admin_user_id, user_id, fullname, address, phone, email, status)
                    )
                    result = cur.fetchone()
                    if result:
                        (
                            status_code,
                            status_message,
                            out_user_id,
                            out_fullname,
                            out_email,
                            out_phone,
                            out_address,
                            out_status
                        ) = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Updated Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "user_id": out_user_id,
                                    "fullname": out_fullname,
                                    "email": out_email,
                                    "phone": out_phone,
                                    "address": out_address,
                                    "status": out_status
                                }
                            }
                        else:
                            con.rollback()
                            print(f"User Update Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Update owner active/inactive status via sp_update_owner_status
def update_owner_status_indb(admin_id, owner_id, new_status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_owner_status(%s, %s, %s, NULL, NULL);",
                        (admin_id, owner_id, new_status)
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Status Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"Owner Status Update Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Update user active/inactive status via sp_update_user_status
def update_user_status_indb(admin_id, user_id, new_status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_user_status(%s, %s, %s, NULL, NULL);",
                        (admin_id, user_id, new_status)
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Status Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"User Status Update Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


def get_dashboard_stats():
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    statsid AS stats_id,
                    totalusers AS total_customers,
                    totalowners AS total_owners,
                    totalshops AS total_shops,
                    activeusers AS active_customers,
                    inactiveusers AS inactive_customers,
                    activeowners AS active_owners,
                    inactiveowners AS inactive_owners,
                    activeshops AS active_shops,
                    inactiveshops AS inactive_shops,
                    updatedat AS updated_at
                FROM public.dashboardstats
                WHERE statsid = %s
                """,
                (1,),
            )
            return cur.fetchone()


_PLAN_COLUMNS = """
    plan_id,
    plan_name,
    description,
    price,
    duration_days,
    max_shops,
    max_staff_per_shop,
    max_daily_tokens,
    has_backup,
    has_combos,
    has_online_payments,
    has_email_notifications,
    has_web_push,
    analytics_level,
    is_popular,
    is_active,
    display_order,
    created_at,
    updated_at
"""


def _serialize_plan(row: dict) -> dict:
    return {
        **row,
        "price": float(row["price"]) if row.get("price") is not None else 0.0,
        "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
        "updated_at": row["updated_at"].isoformat() if row.get("updated_at") else None,
    }


def get_subscription_plans_indb(include_inactive: bool = True) -> list[dict]:
    where = "" if include_inactive else "WHERE is_active = TRUE"
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                SELECT {_PLAN_COLUMNS}
                FROM public.subscription_plans
                {where}
                ORDER BY display_order ASC, plan_id ASC
                """
            )
            return [_serialize_plan(r) for r in cur.fetchall()]


def create_subscription_plan_indb(data: dict) -> dict:
    try:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    f"""
                    INSERT INTO public.subscription_plans (
                        plan_name, description, price, duration_days, max_shops,
                        max_staff_per_shop, max_daily_tokens, has_backup, has_combos,
                        has_online_payments, has_email_notifications, has_web_push,
                        analytics_level, is_popular, is_active, display_order
                    )
                    VALUES (
                        %(plan_name)s, %(description)s, %(price)s, %(duration_days)s, %(max_shops)s,
                        %(max_staff_per_shop)s, %(max_daily_tokens)s, %(has_backup)s, %(has_combos)s,
                        %(has_online_payments)s, %(has_email_notifications)s, %(has_web_push)s,
                        %(analytics_level)s, %(is_popular)s, %(is_active)s, %(display_order)s
                    )
                    RETURNING {_PLAN_COLUMNS}
                    """,
                    data,
                )
                row = cur.fetchone()
                conn.commit()
                return {
                    "status": 201,
                    "message": "Subscription plan created successfully.",
                    "data": _serialize_plan(row),
                }
    except psycopg.errors.UniqueViolation:
        return {
            "status": 409,
            "message": f"Subscription plan '{data.get('plan_name')}' already exists.",
        }
    except psycopg.Error as exc:
        print(f"Error creating subscription plan: {exc}")
        return {
            "status": 500,
            "message": "Database error while creating subscription plan.",
        }


def update_subscription_plan_indb(plan_id: int, updates: dict) -> dict:
    allowed_fields = {
        "plan_name",
        "description",
        "price",
        "duration_days",
        "max_shops",
        "max_staff_per_shop",
        "max_daily_tokens",
        "has_backup",
        "has_combos",
        "has_online_payments",
        "has_email_notifications",
        "has_web_push",
        "analytics_level",
        "is_popular",
        "is_active",
        "display_order",
    }
    filtered = {k: v for k, v in updates.items() if k in allowed_fields}
    if not filtered:
        return {
            "status": 400,
            "message": "No valid fields provided to update.",
        }

    set_clauses = [f"{col} = %({col})s" for col in filtered]
    set_clauses.append("updated_at = NOW()")
    params = {**filtered, "plan_id": plan_id}

    try:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    f"""
                    UPDATE public.subscription_plans
                    SET {', '.join(set_clauses)}
                    WHERE plan_id = %(plan_id)s
                    RETURNING {_PLAN_COLUMNS}
                    """,
                    params,
                )
                row = cur.fetchone()
                if not row:
                    conn.rollback()
                    return {
                        "status": 404,
                        "message": "Subscription plan not found.",
                    }
                conn.commit()
                return {
                    "status": 200,
                    "message": "Subscription plan updated successfully.",
                    "data": _serialize_plan(row),
                }
    except psycopg.errors.UniqueViolation:
        return {
            "status": 409,
            "message": f"Subscription plan '{filtered.get('plan_name')}' already exists.",
        }
    except psycopg.Error as exc:
        print(f"Error updating subscription plan: {exc}")
        return {
            "status": 500,
            "message": "Database error while updating subscription plan.",
        }