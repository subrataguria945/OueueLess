from datetime import date, datetime
from zoneinfo import ZoneInfo

from Library.Database.pool import get_connection
from .database import get_owner_active_plan_indb

IST = ZoneInfo("Asia/Kolkata")


def get_plan_for_shop(shop_id: int) -> dict | None:
    """Resolve a shop's owner and return that owner's active plan (with auto-expiry)."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT ownerid FROM public.shops WHERE shopid = %s LIMIT 1",
                (shop_id,),
            )
            row = cur.fetchone()
    if not row:
        return None
    return get_owner_active_plan_indb(row[0])


def check_staff_limit(shop_id: int) -> tuple[bool, str | None]:
    plan = get_plan_for_shop(shop_id)
    if not plan:
        return True, None

    max_staff = plan.get("max_staff_per_shop")
    if max_staff is None:
        return True, None

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COUNT(*)
                FROM public.staff_details
                WHERE shop_id = %s AND is_active = TRUE
                """,
                (shop_id,),
            )
            active_staff = cur.fetchone()[0]

    if active_staff >= max_staff:
        return (
            False,
            f"Staff limit reached ({active_staff}/{max_staff}) for your "
            f"{plan['plan_name']} plan. Please upgrade to add more staff.",
        )
    return True, None


def check_combo_access(shop_id: int) -> tuple[bool, str | None]:
    plan = get_plan_for_shop(shop_id)
    if not plan:
        return True, None

    if not plan.get("has_combos"):
        return (
            False,
            f"Combo offers are not included in your {plan['plan_name']} plan. "
            "Please upgrade to Basic, Pro, or Enterprise.",
        )
    return True, None


def check_online_payment_access(shop_id: int) -> tuple[bool, str | None]:
    plan = get_plan_for_shop(shop_id)
    if not plan:
        return True, None

    if not plan.get("has_online_payments"):
        return (
            False,
            f"Online payments are not enabled on this shop's "
            f"{plan['plan_name']} plan.",
        )
    return True, None


def check_daily_token_limit(
    shop_id: int,
    target_date: date | None = None,
) -> tuple[bool, str | None]:
    plan = get_plan_for_shop(shop_id)
    if not plan:
        return True, None

    max_tokens = plan.get("max_daily_tokens")
    if max_tokens is None:
        return True, None

    check_date = target_date or datetime.now(IST).date()

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COUNT(*)
                FROM public.tokens t
                JOIN public.token_status ts ON ts.status_id = t.status_id
                WHERE t.shop_id = %s
                  AND t.date = %s
                  AND ts.status_name <> 'CANCELLED'
                """,
                (shop_id, check_date),
            )
            current_tokens = cur.fetchone()[0]

    if current_tokens >= max_tokens:
        return (
            False,
            f"Daily token limit reached ({current_tokens}/{max_tokens}) for "
            f"this shop on {check_date.isoformat()}. Please upgrade the plan.",
        )
    return True, None

