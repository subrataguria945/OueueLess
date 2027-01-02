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
            stats = cur.fetchone()
            if not stats:
                return None

            cur.execute(
                """
                SELECT COALESCE(SUM(amount), 0) AS total_revenue
                FROM public.payments
                WHERE status = 'PAID'
                """
            )
            rev_row = cur.fetchone()
            stats["total_revenue"] = float(rev_row["total_revenue"]) if rev_row else 0.0
            return stats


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


def get_admin_tokens_indb(
    limit: int,
    offset: int,
    shop_id: int | None = None,
    status: str | None = None,
    token_date=None,
    search: str | None = None,
) -> dict:
    conditions = []
    params: dict = {"limit": limit, "offset": offset}

    if shop_id is not None:
        conditions.append("t.shop_id = %(shop_id)s")
        params["shop_id"] = shop_id
    if status:
        conditions.append("UPPER(ts.status_name) = UPPER(%(status)s)")
        params["status"] = status.strip()
    if token_date is not None:
        conditions.append("t.date = %(token_date)s")
        params["token_date"] = token_date
    if search and search.strip():
        conditions.append(
            """
            (
                t.token_str ILIKE %(search)s
                OR s.shopname ILIKE %(search)s
                OR COALESCE(u.fullname, t.guest_name, '') ILIKE %(search)s
                OR COALESCE(u.email, '') ILIKE %(search)s
                OR COALESCE(u.phone, t.guest_phone, '') ILIKE %(search)s
            )
            """
        )
        params["search"] = f"%{search.strip()}%"

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                SELECT COUNT(*) AS total_records
                FROM public.tokens t
                JOIN public.shops s ON s.shopid = t.shop_id
                JOIN public.token_status ts ON ts.status_id = t.status_id
                LEFT JOIN public.users u ON u.userid = t.user_id
                {where_sql}
                """,
                params,
            )
            total_records = cur.fetchone()["total_records"]

            cur.execute(
                f"""
                SELECT
                    t.token_id,
                    t.token_number,
                    t.token_str,
                    t.date,
                    t.shop_id,
                    s.shopname AS shop_name,
                    s.city AS shop_city,
                    t.user_id,
                    COALESCE(u.fullname, t.guest_name) AS customer_name,
                    u.email AS customer_email,
                    COALESCE(u.phone, t.guest_phone) AS customer_phone,
                    t.service_id,
                    sv.service_name,
                    t.combo_id,
                    c.combo_name,
                    COALESCE(c.combo_name, sv.service_name) AS item_name,
                    COALESCE(c.combo_price, sv.price) AS item_price,
                    t.counter_id,
                    ctr.counter_name,
                    t.preferred_staff_id,
                    t.served_by_staff_id,
                    COALESCE(su_served.fullname, su_pref.fullname) AS staff_name,
                    ts.status_name AS status,
                    t.is_priority,
                    t.slot_start_time,
                    t.slot_end_time,
                    t.issue_time,
                    t.start_time,
                    t.complete_time
                FROM public.tokens t
                JOIN public.shops s ON s.shopid = t.shop_id
                JOIN public.token_status ts ON ts.status_id = t.status_id
                LEFT JOIN public.users u ON u.userid = t.user_id
                LEFT JOIN public.services sv ON sv.service_id = t.service_id
                LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
                LEFT JOIN public.counters ctr ON ctr.counter_id = t.counter_id
                LEFT JOIN public.staff_details sd_served ON sd_served.staff_id = t.served_by_staff_id
                LEFT JOIN public.users su_served ON su_served.userid = sd_served.user_id
                LEFT JOIN public.staff_details sd_pref ON sd_pref.staff_id = t.preferred_staff_id
                LEFT JOIN public.users su_pref ON su_pref.userid = sd_pref.user_id
                {where_sql}
                ORDER BY t.issue_time DESC, t.token_id DESC
                LIMIT %(limit)s OFFSET %(offset)s
                """,
                params,
            )
            rows = cur.fetchall()

    tokens = []
    for r in rows:
        tokens.append(
            {
                **r,
                "date": r["date"].isoformat() if r.get("date") else None,
                "item_price": float(r["item_price"]) if r.get("item_price") is not None else None,
                "slot_start_time": r["slot_start_time"].isoformat() if r.get("slot_start_time") else None,
                "slot_end_time": r["slot_end_time"].isoformat() if r.get("slot_end_time") else None,
                "issue_time": r["issue_time"].isoformat() if r.get("issue_time") else None,
                "start_time": r["start_time"].isoformat() if r.get("start_time") else None,
                "complete_time": r["complete_time"].isoformat() if r.get("complete_time") else None,
            }
        )

    return {
        "tokens": tokens,
        "total_records": total_records,
    }


def _serialize_admin_payment(r: dict) -> dict:
    return {
        **r,
        "amount": float(r["amount"]) if r.get("amount") is not None else 0.0,
        "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
        "updated_at": r["updated_at"].isoformat() if r.get("updated_at") else None,
    }


def get_admin_payments_indb(
    limit: int,
    offset: int,
    status: str | None = None,
    shop_id: int | None = None,
    user_id: int | None = None,
    search: str | None = None,
) -> dict:
    conditions = []
    params: dict = {"limit": limit, "offset": offset}

    if status:
        conditions.append("UPPER(p.status) = UPPER(%(status)s)")
        params["status"] = status.strip()
    if shop_id is not None:
        conditions.append("p.shop_id = %(shop_id)s")
        params["shop_id"] = shop_id
    if user_id is not None:
        conditions.append("p.user_id = %(user_id)s")
        params["user_id"] = user_id
    if search and search.strip():
        conditions.append(
            """
            (
                p.razorpay_order_id ILIKE %(search)s
                OR COALESCE(p.razorpay_payment_id, '') ILIKE %(search)s
                OR COALESCE(t.token_str, '') ILIKE %(search)s
                OR s.shopname ILIKE %(search)s
                OR u.fullname ILIKE %(search)s
                OR u.email ILIKE %(search)s
            )
            """
        )
        params["search"] = f"%{search.strip()}%"

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                SELECT
                    COUNT(*) AS total_records,
                    COALESCE(SUM(CASE WHEN p.status = 'PAID' THEN p.amount ELSE 0 END), 0) AS total_revenue
                FROM public.payments p
                JOIN public.tokens t ON t.token_id = p.token_id
                JOIN public.shops s ON s.shopid = p.shop_id
                JOIN public.users u ON u.userid = p.user_id
                {where_sql}
                """,
                params,
            )
            agg = cur.fetchone()
            total_records = agg["total_records"]
            total_revenue = float(agg["total_revenue"] or 0.0)

            cur.execute(
                f"""
                SELECT
                    p.payment_id,
                    p.token_id,
                    t.token_str,
                    p.user_id,
                    u.fullname AS customer_name,
                    u.email AS customer_email,
                    p.shop_id,
                    s.shopname AS shop_name,
                    COALESCE(c.combo_name, sv.service_name) AS item_name,
                    p.amount,
                    p.currency,
                    p.razorpay_order_id,
                    p.razorpay_payment_id,
                    p.status,
                    p.created_at,
                    p.updated_at
                FROM public.payments p
                JOIN public.tokens t ON t.token_id = p.token_id
                JOIN public.shops s ON s.shopid = p.shop_id
                JOIN public.users u ON u.userid = p.user_id
                LEFT JOIN public.services sv ON sv.service_id = t.service_id
                LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
                {where_sql}
                ORDER BY p.created_at DESC, p.payment_id DESC
                LIMIT %(limit)s OFFSET %(offset)s
                """,
                params,
            )
            rows = [_serialize_admin_payment(r) for r in cur.fetchall()]

    return {
        "payments": rows,
        "total_records": total_records,
        "total_revenue": total_revenue,
    }


def user_exists_indb(user_id: int) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM public.users WHERE userid = %s LIMIT 1",
                (user_id,),
            )
            return cur.fetchone() is not None