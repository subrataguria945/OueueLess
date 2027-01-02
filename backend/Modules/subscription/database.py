from decimal import Decimal
from psycopg.rows import dict_row
from Library.Database.pool import get_connection

_PLAN_SELECT = """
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
    display_order
"""


def _serialize_plan(row: dict) -> dict:
    return {
        **row,
        "price": float(row["price"]) if row.get("price") is not None else 0.0,
    }


def get_active_plans_indb() -> list[dict]:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                SELECT {_PLAN_SELECT}
                FROM public.subscription_plans
                WHERE is_active = TRUE
                ORDER BY display_order ASC, plan_id ASC
                """
            )
            return [_serialize_plan(r) for r in cur.fetchall()]


def get_plan_by_id_indb(plan_id: int) -> dict | None:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                SELECT {_PLAN_SELECT}
                FROM public.subscription_plans
                WHERE plan_id = %s
                """,
                (plan_id,),
            )
            row = cur.fetchone()
            return _serialize_plan(row) if row else None


def get_owner_id_by_user_id_indb(user_id: int) -> int | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT ownerid FROM public.owners WHERE userid = %s LIMIT 1",
                (user_id,),
            )
            row = cur.fetchone()
            return row[0] if row else None


def get_owner_active_plan_indb(owner_id: int) -> dict | None:
    """
    Return the owner's active subscription joined with plan details.
    Automatically marks expired plans as EXPIRED and falls back to the Free plan.
    """
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            # 1. Auto-expire any overdue ACTIVE subscription
            cur.execute(
                """
                UPDATE public.owner_subscriptions
                SET status = 'EXPIRED', updated_at = NOW()
                WHERE owner_id = %s
                  AND status = 'ACTIVE'
                  AND ends_at IS NOT NULL
                  AND ends_at < NOW()
                """,
                (owner_id,),
            )
            expired_any = cur.rowcount > 0

            # 2. Fetch latest ACTIVE subscription
            cur.execute(
                """
                SELECT
                    os.subscription_id,
                    os.owner_id,
                    os.plan_id,
                    os.status,
                    os.amount_paid,
                    os.currency,
                    os.starts_at,
                    os.ends_at,
                    sp.plan_name,
                    sp.description,
                    sp.price,
                    sp.duration_days,
                    sp.max_shops,
                    sp.max_staff_per_shop,
                    sp.max_daily_tokens,
                    sp.has_backup,
                    sp.has_combos,
                    sp.has_online_payments,
                    sp.has_email_notifications,
                    sp.has_web_push,
                    sp.analytics_level,
                    sp.is_popular
                FROM public.owner_subscriptions os
                JOIN public.subscription_plans sp ON sp.plan_id = os.plan_id
                WHERE os.owner_id = %s
                  AND os.status = 'ACTIVE'
                ORDER BY os.created_at DESC, os.subscription_id DESC
                LIMIT 1
                """,
                (owner_id,),
            )
            row = cur.fetchone()

            # 3. If expired or no active subscription, fall back to Free plan
            if not row:
                cur.execute(
                    f"""
                    SELECT {_PLAN_SELECT}
                    FROM public.subscription_plans
                    WHERE price = 0 AND is_active = TRUE
                    ORDER BY display_order ASC, plan_id ASC
                    LIMIT 1
                    """
                )
                free_plan = cur.fetchone()
                if not free_plan:
                    conn.commit()
                    return None

                if expired_any:
                    cur.execute(
                        "UPDATE public.owners SET maxshopcount = %s WHERE ownerid = %s",
                        (free_plan["max_shops"], owner_id),
                    )
                cur.execute(
                    """
                    INSERT INTO public.owner_subscriptions (
                        owner_id, plan_id, status, amount_paid, starts_at, ends_at
                    )
                    VALUES (%s, %s, 'ACTIVE', 0, NOW(), NULL)
                    RETURNING subscription_id, owner_id, plan_id, status, amount_paid, currency, starts_at, ends_at
                    """,
                    (owner_id, free_plan["plan_id"]),
                )
                sub = cur.fetchone()
                conn.commit()
                row = {**sub, **free_plan}
            else:
                conn.commit()

            return {
                "subscription_id": row["subscription_id"],
                "owner_id": row["owner_id"],
                "plan_id": row["plan_id"],
                "plan_name": row["plan_name"],
                "description": row["description"],
                "status": row["status"],
                "price": float(row["price"]),
                "amount_paid": float(row["amount_paid"]),
                "currency": row["currency"],
                "duration_days": row["duration_days"],
                "starts_at": row["starts_at"].isoformat() if row["starts_at"] else None,
                "ends_at": row["ends_at"].isoformat() if row["ends_at"] else None,
                "max_shops": row["max_shops"],
                "max_staff_per_shop": row["max_staff_per_shop"],
                "max_daily_tokens": row["max_daily_tokens"],
                "has_backup": row["has_backup"],
                "has_combos": row["has_combos"],
                "has_online_payments": row["has_online_payments"],
                "has_email_notifications": row["has_email_notifications"],
                "has_web_push": row["has_web_push"],
                "analytics_level": row["analytics_level"],
                "is_popular": row["is_popular"],
            }


def get_owner_usage_indb(owner_id: int) -> dict:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM public.shops WHERE ownerid = %s",
                (owner_id,),
            )
            shops_total = cur.fetchone()[0]
            cur.execute(
                "SELECT COUNT(*) FROM public.shops WHERE ownerid = %s AND isactive = TRUE",
                (owner_id,),
            )
            shops_active = cur.fetchone()[0]
            cur.execute(
                "SELECT maxshopcount FROM public.owners WHERE ownerid = %s",
                (owner_id,),
            )
            max_row = cur.fetchone()
    return {
        "shops_total": shops_total,
        "shops_active": shops_active,
        "owner_max_shop_count": max_row[0] if max_row else 0,
    }


def create_pending_subscription_indb(
    owner_id: int,
    plan_id: int,
    amount: Decimal,
    razorpay_order_id: str,
) -> dict:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.owner_subscriptions (
                    owner_id, plan_id, status, amount_paid, currency, razorpay_order_id
                )
                VALUES (%s, %s, 'PENDING', %s, 'INR', %s)
                RETURNING subscription_id, status
                """,
                (owner_id, plan_id, amount, razorpay_order_id),
            )
            row = cur.fetchone()
            conn.commit()
            return {"subscription_id": row[0], "status": row[1]}


def get_subscription_by_order_id_indb(razorpay_order_id: str) -> dict | None:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    os.subscription_id,
                    os.owner_id,
                    os.plan_id,
                    os.status,
                    os.amount_paid,
                    os.currency,
                    os.starts_at,
                    os.ends_at,
                    os.razorpay_order_id,
                    os.razorpay_payment_id,
                    sp.plan_name,
                    sp.duration_days,
                    sp.max_shops
                FROM public.owner_subscriptions os
                JOIN public.subscription_plans sp ON sp.plan_id = os.plan_id
                WHERE os.razorpay_order_id = %s
                """,
                (razorpay_order_id,),
            )
            row = cur.fetchone()
            if not row:
                return None
            return {
                **row,
                "amount_paid": float(row["amount_paid"]),
                "starts_at": row["starts_at"].isoformat() if row["starts_at"] else None,
                "ends_at": row["ends_at"].isoformat() if row["ends_at"] else None,
            }


def activate_paid_subscription_indb(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> dict | None:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    os.subscription_id,
                    os.owner_id,
                    os.plan_id,
                    sp.plan_name,
                    sp.duration_days,
                    sp.max_shops
                FROM public.owner_subscriptions os
                JOIN public.subscription_plans sp ON sp.plan_id = os.plan_id
                WHERE os.razorpay_order_id = %s
                """,
                (razorpay_order_id,),
            )
            target = cur.fetchone()
            if not target:
                return None

            # Cancel previously active subscription(s) for this owner
            cur.execute(
                """
                UPDATE public.owner_subscriptions
                SET status = 'CANCELLED', updated_at = NOW()
                WHERE owner_id = %s
                  AND status = 'ACTIVE'
                  AND subscription_id <> %s
                """,
                (target["owner_id"], target["subscription_id"]),
            )

            # Activate this subscription with starts_at / ends_at
            cur.execute(
                """
                UPDATE public.owner_subscriptions
                SET
                    status = 'ACTIVE',
                    razorpay_payment_id = %s,
                    razorpay_signature = %s,
                    starts_at = NOW(),
                    ends_at = CASE
                        WHEN %s IS NOT NULL THEN NOW() + make_interval(days => %s)
                        ELSE NULL
                    END,
                    updated_at = NOW()
                WHERE subscription_id = %s
                RETURNING subscription_id, owner_id, plan_id, status, amount_paid, currency, starts_at, ends_at
                """,
                (
                    razorpay_payment_id,
                    razorpay_signature,
                    target["duration_days"],
                    target["duration_days"] or 0,
                    target["subscription_id"],
                ),
            )
            updated = cur.fetchone()

            # Sync owner's maxshopcount with the newly activated plan
            cur.execute(
                "UPDATE public.owners SET maxshopcount = %s WHERE ownerid = %s",
                (target["max_shops"], target["owner_id"]),
            )

            conn.commit()
            return {
                **updated,
                "plan_name": target["plan_name"],
                "max_shops": target["max_shops"],
                "amount_paid": float(updated["amount_paid"]),
                "starts_at": updated["starts_at"].isoformat() if updated["starts_at"] else None,
                "ends_at": updated["ends_at"].isoformat() if updated["ends_at"] else None,
            }


def activate_free_plan_indb(owner_id: int, plan_id: int, max_shops: int) -> dict:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                UPDATE public.owner_subscriptions
                SET status = 'CANCELLED', updated_at = NOW()
                WHERE owner_id = %s AND status = 'ACTIVE'
                """,
                (owner_id,),
            )
            cur.execute(
                """
                INSERT INTO public.owner_subscriptions (
                    owner_id, plan_id, status, amount_paid, currency, starts_at, ends_at
                )
                VALUES (%s, %s, 'ACTIVE', 0, 'INR', NOW(), NULL)
                RETURNING subscription_id, owner_id, plan_id, status, amount_paid, currency, starts_at, ends_at
                """,
                (owner_id, plan_id),
            )
            row = cur.fetchone()
            cur.execute(
                "UPDATE public.owners SET maxshopcount = %s WHERE ownerid = %s",
                (max_shops, owner_id),
            )
            conn.commit()
            return {
                **row,
                "max_shops": max_shops,
                "amount_paid": float(row["amount_paid"]),
                "starts_at": row["starts_at"].isoformat() if row["starts_at"] else None,
                "ends_at": None,
            }


def mark_subscription_failed_indb(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.owner_subscriptions
                SET
                    status = 'FAILED',
                    razorpay_payment_id = %s,
                    razorpay_signature = %s,
                    updated_at = NOW()
                WHERE razorpay_order_id = %s
                """,
                (razorpay_payment_id, razorpay_signature, razorpay_order_id),
            )
            conn.commit()


def get_owner_subscription_history_indb(
    owner_id: int,
    limit: int = 20,
    offset: int = 0,
) -> dict:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "SELECT COUNT(*) AS total FROM public.owner_subscriptions WHERE owner_id = %s",
                (owner_id,),
            )
            total = cur.fetchone()["total"]

            cur.execute(
                """
                SELECT
                    os.subscription_id,
                    os.plan_id,
                    sp.plan_name,
                    os.status,
                    os.amount_paid,
                    os.currency,
                    os.starts_at,
                    os.ends_at,
                    os.razorpay_order_id,
                    os.razorpay_payment_id,
                    os.created_at,
                    os.updated_at
                FROM public.owner_subscriptions os
                JOIN public.subscription_plans sp ON sp.plan_id = os.plan_id
                WHERE os.owner_id = %s
                ORDER BY os.created_at DESC, os.subscription_id DESC
                LIMIT %s OFFSET %s
                """,
                (owner_id, limit, offset),
            )
            rows = cur.fetchall()

    history = [
        {
            **r,
            "amount_paid": float(r["amount_paid"]) if r.get("amount_paid") is not None else 0.0,
            "starts_at": r["starts_at"].isoformat() if r.get("starts_at") else None,
            "ends_at": r["ends_at"].isoformat() if r.get("ends_at") else None,
            "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
            "updated_at": r["updated_at"].isoformat() if r.get("updated_at") else None,
        }
        for r in rows
    ]
    return {
        "history": history,
        "total": total,
        "limit": limit,
        "offset": offset,
    }
