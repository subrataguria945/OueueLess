from decimal import Decimal
from Library.Database.pool import get_connection


def get_token_payment_context_indb(token_id: int) -> dict | None:
    query = """
        SELECT
            t.token_id,
            t.token_str,
            t.token_number,
            t.user_id,
            t.shop_id,
            s.shopname AS shop_name,
            s.advance_percent AS advance_percent,
            COALESCE(c.combo_name, sv.service_name) AS item_name,
            COALESCE(c.combo_price, sv.price) AS item_price,
            ts.status_name AS token_status
        FROM public.tokens t
        JOIN public.shops s ON s.shopid = t.shop_id
        JOIN public.token_status ts ON ts.status_id = t.status_id
        LEFT JOIN public.services sv ON sv.service_id = t.service_id
        LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
        WHERE t.token_id = %s
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, (token_id,))
            row = cur.fetchone()
            if not row:
                return None
            return {
                "token_id": row[0],
                "token_str": row[1] or f"#{row[2]}",
                "user_id": row[3],
                "shop_id": row[4],
                "shop_name": row[5],
                "advance_percent": int(row[6] or 0),
                "item_name": row[7],
                "amount": Decimal(str(row[8])) if row[8] is not None else Decimal("0.00"),
                "token_status": row[9],
            }


def get_paid_amount_for_token_indb(token_id: int) -> Decimal:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COALESCE(SUM(amount), 0)
                FROM public.payments
                WHERE token_id = %s AND status = 'PAID'
                """,
                (token_id,),
            )
            return Decimal(str(cur.fetchone()[0] or "0.00"))


def has_paid_payment_for_token_indb(token_id: int) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT 1
                FROM public.payments
                WHERE token_id = %s AND status = 'PAID'
                LIMIT 1
                """,
                (token_id,),
            )
            return cur.fetchone() is not None


def create_payment_record_indb(
    token_id: int,
    user_id: int,
    shop_id: int,
    amount: Decimal,
    currency: str,
    razorpay_order_id: str,
    payment_type: str = "FULL",
) -> dict:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.payments (
                    token_id, user_id, shop_id, amount, currency,
                    razorpay_order_id, payment_type, status
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, 'CREATED')
                RETURNING payment_id, status, payment_type, created_at
                """,
                (token_id, user_id, shop_id, amount, currency, razorpay_order_id, payment_type),
            )
            row = cur.fetchone()
            conn.commit()
            return {
                "payment_id": row[0],
                "status": row[1],
                "payment_type": row[2],
                "created_at": row[3].isoformat() if row[3] else None,
            }


def get_payment_by_order_id_indb(razorpay_order_id: str) -> dict | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    payment_id,
                    token_id,
                    user_id,
                    shop_id,
                    amount,
                    currency,
                    razorpay_order_id,
                    razorpay_payment_id,
                    status,
                    created_at,
                    updated_at
                FROM public.payments
                WHERE razorpay_order_id = %s
                """,
                (razorpay_order_id,),
            )
            row = cur.fetchone()
            if not row:
                return None
            return {
                "payment_id": row[0],
                "token_id": row[1],
                "user_id": row[2],
                "shop_id": row[3],
                "amount": float(row[4]),
                "currency": row[5],
                "razorpay_order_id": row[6],
                "razorpay_payment_id": row[7],
                "status": row[8],
                "created_at": row[9].isoformat() if row[9] else None,
                "updated_at": row[10].isoformat() if row[10] else None,
            }


def update_payment_status_indb(
    razorpay_order_id: str,
    status: str,
    razorpay_payment_id: str | None = None,
    razorpay_signature: str | None = None,
) -> dict | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.payments
                SET
                    status = %s,
                    razorpay_payment_id = COALESCE(%s, razorpay_payment_id),
                    razorpay_signature = COALESCE(%s, razorpay_signature),
                    updated_at = NOW()
                WHERE razorpay_order_id = %s
                RETURNING payment_id, token_id, user_id, amount, currency, status, updated_at
                """,
                (status, razorpay_payment_id, razorpay_signature, razorpay_order_id),
            )
            row = cur.fetchone()
            conn.commit()
            if not row:
                return None
            return {
                "payment_id": row[0],
                "token_id": row[1],
                "user_id": row[2],
                "amount": float(row[3]),
                "currency": row[4],
                "status": row[5],
                "updated_at": row[6].isoformat() if row[6] else None,
            }


def get_payments_for_token_indb(token_id: int) -> list[dict]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    payment_id,
                    token_id,
                    user_id,
                    shop_id,
                    amount,
                    currency,
                    payment_type,
                    razorpay_order_id,
                    razorpay_payment_id,
                    status,
                    created_at,
                    updated_at
                FROM public.payments
                WHERE token_id = %s
                ORDER BY created_at DESC, payment_id DESC
                """,
                (token_id,),
            )
            rows = cur.fetchall()
    return [
        {
            "payment_id": r[0],
            "token_id": r[1],
            "user_id": r[2],
            "shop_id": r[3],
            "amount": float(r[4]),
            "currency": r[5],
            "payment_type": r[6],
            "razorpay_order_id": r[7],
            "razorpay_payment_id": r[8],
            "status": r[9],
            "created_at": r[10].isoformat() if r[10] else None,
            "updated_at": r[11].isoformat() if r[11] else None,
        }
        for r in rows
    ]


def get_user_payments_indb(user_id: int, limit: int = 20, offset: int = 0) -> dict:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM public.payments WHERE user_id = %s",
                (user_id,),
            )
            total = cur.fetchone()[0]

            cur.execute(
                """
                SELECT
                    p.payment_id,
                    p.token_id,
                    t.token_str,
                    p.shop_id,
                    s.shopname,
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
                LEFT JOIN public.services sv ON sv.service_id = t.service_id
                LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
                WHERE p.user_id = %s
                ORDER BY p.created_at DESC, p.payment_id DESC
                LIMIT %s OFFSET %s
                """,
                (user_id, limit, offset),
            )
            rows = cur.fetchall()

    payments = [
        {
            "payment_id": r[0],
            "token_id": r[1],
            "token_str": r[2],
            "shop_id": r[3],
            "shop_name": r[4],
            "item_name": r[5],
            "amount": float(r[6]),
            "currency": r[7],
            "razorpay_order_id": r[8],
            "razorpay_payment_id": r[9],
            "status": r[10],
            "created_at": r[11].isoformat() if r[11] else None,
            "updated_at": r[12].isoformat() if r[12] else None,
        }
        for r in rows
    ]
    return {
        "payments": payments,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


def user_can_view_shop_payments_indb(user_id: int, shop_id: int) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT 1
                FROM public.shops s
                WHERE s.shopid = %s AND s.ownerid = %s
                UNION
                SELECT 1
                FROM public.staff_details sd
                WHERE sd.shop_id = %s AND sd.user_id = %s AND sd.is_active = TRUE
                UNION
                SELECT 1
                FROM public.users u
                WHERE u.userid = %s AND u.roleid = 1
                LIMIT 1
                """,
                (shop_id, user_id, shop_id, user_id, user_id),
            )
            return cur.fetchone() is not None


def attach_payment_info_to_tokens(tokens: list[dict]) -> list[dict]:
    """
    Enrich a list of token dicts with payment status in a single batch query.
    Adds: is_paid, payment_status (UNPAID/PARTIAL/PAID/CREATED/FAILED),
          total_price, paid_amount, due_amount, razorpay_payment_id.
    """
    if not tokens:
        return tokens

    token_ids = [t.get("token_id") for t in tokens if isinstance(t, dict) and t.get("token_id") is not None]
    if not token_ids:
        return tokens

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    t.token_id,
                    COALESCE(c.combo_price, sv.price, 0) AS total_price
                FROM public.tokens t
                LEFT JOIN public.services sv ON sv.service_id = t.service_id
                LEFT JOIN public.combo_offers c ON c.combo_id = t.combo_id
                WHERE t.token_id = ANY(%s)
                """,
                (token_ids,),
            )
            price_map = {tid: Decimal(str(price or "0.00")) for tid, price in cur.fetchall()}

            cur.execute(
                """
                SELECT
                    token_id,
                    status,
                    amount,
                    razorpay_payment_id
                FROM public.payments
                WHERE token_id = ANY(%s)
                ORDER BY updated_at DESC, payment_id DESC
                """,
                (token_ids,),
            )
            rows = cur.fetchall()

    paid_sum_map: dict[int, Decimal] = {}
    latest_status_map: dict[int, str] = {}
    latest_rzp_map: dict[int, str | None] = {}

    for tid, status, amount, rzp_pay_id in rows:
        if tid not in latest_status_map:
            latest_status_map[tid] = status
            latest_rzp_map[tid] = rzp_pay_id
        if status == "PAID":
            paid_sum_map[tid] = paid_sum_map.get(tid, Decimal("0.00")) + Decimal(str(amount or "0.00"))
            if latest_rzp_map.get(tid) is None and rzp_pay_id:
                latest_rzp_map[tid] = rzp_pay_id

    for t in tokens:
        if not isinstance(t, dict):
            continue
        tid = t.get("token_id")
        total_price = price_map.get(tid, Decimal("0.00"))
        paid_amount = paid_sum_map.get(tid, Decimal("0.00"))
        due_amount = max(total_price - paid_amount, Decimal("0.00"))

        if paid_amount > Decimal("0.00"):
            if total_price > Decimal("0.00") and due_amount <= Decimal("0.00"):
                payment_status = "PAID"
                is_paid = True
            else:
                payment_status = "PARTIAL"
                is_paid = False
        else:
            payment_status = latest_status_map.get(tid, "UNPAID")
            is_paid = False

        t.update(
            {
                "is_paid": is_paid,
                "payment_status": payment_status,
                "total_price": float(total_price),
                "paid_amount": float(paid_amount),
                "due_amount": float(due_amount),
                "razorpay_payment_id": latest_rzp_map.get(tid),
            }
        )

    return tokens

