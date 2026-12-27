from datetime import datetime
from zoneinfo import ZoneInfo
from Library.Database.pool import get_connection

IST = ZoneInfo("Asia/Kolkata")


def _format_price(amount) -> str | None:
    if amount is None:
        return None
    try:
        return f"INR {float(amount):.2f}"
    except (TypeError, ValueError):
        return None


def _format_time_range(start_time, end_time) -> str | None:
    if start_time is None:
        return None
    start_str = start_time.strftime("%I:%M %p") if hasattr(start_time, "strftime") else str(start_time)
    if end_time is None:
        return start_str
    end_str = end_time.strftime("%I:%M %p") if hasattr(end_time, "strftime") else str(end_time)
    return f"{start_str} - {end_str}"


def _format_location(address: str | None, city: str | None) -> str | None:
    parts = [p.strip() for p in (address, city) if p and p.strip()]
    return ", ".join(parts) if parts else None


def get_token_email_context(token_id: int) -> dict | None:
    query = """
        SELECT
            t.token_id,
            t.token_str,
            t.token_number,
            t.date,
            t.slot_start_time,
            t.slot_end_time,
            t.complete_time,
            t.user_id AS customer_user_id,
            u.email AS customer_email,
            u.fullname AS customer_name,
            s.shopname AS shop_name,
            s.address AS shop_address,
            s.city AS shop_city,
            COALESCE(c.combo_name, sv.service_name) AS item_name,
            COALESCE(c.combo_price, sv.price) AS item_price,
            ctr.counter_name,
            COALESCE(su_served.fullname, su_pref.fullname) AS staff_name,
            sd_pref.user_id AS preferred_staff_user_id
        FROM public.tokens t
        LEFT JOIN public.users u ON u.userid = t.user_id
        JOIN public.shops s ON s.shopid = t.shop_id
        LEFT JOIN public.services sv ON sv.service_id = t.service_id
        LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
        LEFT JOIN public.counters ctr ON ctr.counter_id = t.counter_id
        LEFT JOIN public.staff_details sd_served ON sd_served.staff_id = t.served_by_staff_id
        LEFT JOIN public.users su_served ON su_served.userid = sd_served.user_id
        LEFT JOIN public.staff_details sd_pref ON sd_pref.staff_id = t.preferred_staff_id
        LEFT JOIN public.users su_pref ON su_pref.userid = sd_pref.user_id
        WHERE t.token_id = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (token_id,))
            row = cur.fetchone()
            if not row:
                return None

            (
                tid,
                token_str,
                token_number,
                booking_date,
                slot_start,
                slot_end,
                complete_time,
                customer_user_id,
                customer_email,
                customer_name,
                shop_name,
                shop_address,
                shop_city,
                item_name,
                item_price,
                counter_name,
                staff_name,
                preferred_staff_user_id,
            ) = row

            completed_at = None
            if isinstance(complete_time, datetime):
                completed_at = complete_time.astimezone(IST).strftime("%d %b %Y, %I:%M %p IST")

            return {
                "token_id": tid,
                "token_str": token_str or f"#{token_number}",
                "customer_user_id": customer_user_id,
                "customer_email": customer_email,
                "customer_name": customer_name or "Customer",
                "shop_name": shop_name,
                "shop_location": _format_location(shop_address, shop_city),
                "item_name": item_name,
                "price": _format_price(item_price),
                "booking_date": booking_date.strftime("%d %b %Y") if booking_date else None,
                "slot_time": _format_time_range(slot_start, slot_end),
                "counter_name": counter_name,
                "staff_name": staff_name,
                "preferred_staff_user_id": preferred_staff_user_id,
                "completed_at": completed_at,
            }


def get_shop_owner_email_context(shop_id: int, owner_user_id: int) -> dict | None:
    query = """
        SELECT
            u.email,
            u.fullname,
            s.shopname,
            s.address,
            s.city
        FROM public.shops s
        JOIN public.users u ON u.userid = %s
        WHERE s.shopid = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (owner_user_id, shop_id))
            row = cur.fetchone()
            if not row:
                return None
            email, fullname, shopname, address, city = row
            return {
                "owner_email": email,
                "owner_name": fullname or "Owner",
                "shop_name": shopname,
                "shop_location": _format_location(address, city),
            }


def get_shop_staff_welcome_context(shop_id: int, role_id: int) -> dict | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT shopname FROM public.shops WHERE shopid = %s",
                (shop_id,),
            )
            shop_row = cur.fetchone()
            if not shop_row:
                return None

            cur.execute(
                "SELECT rolename FROM public.roles WHERE roleid = %s",
                (role_id,),
            )
            role_row = cur.fetchone()

            return {
                "shop_name": shop_row[0],
                "role_name": role_row[0] if role_row else None,
            }


def get_waiting_tokens_for_counter(shop_id: int, counter_id: int) -> list[dict]:
    query = """
        SELECT
            t.token_id,
            t.token_str,
            t.token_number,
            t.user_id AS customer_user_id,
            s.shopname AS shop_name,
            ctr.counter_name
        FROM public.tokens t
        JOIN public.token_status ts ON ts.status_id = t.status_id
        JOIN public.shops s ON s.shopid = t.shop_id
        JOIN public.counters ctr ON ctr.counter_id = t.counter_id
        WHERE t.shop_id = %s
          AND t.counter_id = %s
          AND ts.status_name = 'WAITING'
          AND t.date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE
          AND t.user_id IS NOT NULL
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (shop_id, counter_id))
            rows = cur.fetchall()
    return [
        {
            "token_id": r[0],
            "token_str": r[1] or f"#{r[2]}",
            "customer_user_id": r[3],
            "shop_name": r[4],
            "counter_name": r[5],
        }
        for r in rows
    ]

