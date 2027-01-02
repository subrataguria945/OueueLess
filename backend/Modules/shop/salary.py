from decimal import Decimal
import psycopg
from psycopg.rows import dict_row

from Library.Database.pool import get_connection


def user_can_manage_shop_salaries(user_id: int, shop_id: int) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT 1
                FROM public.shops s
                WHERE s.shopid = %s AND s.ownerid = %s
                UNION
                SELECT 1
                FROM public.users u
                WHERE u.userid = %s AND u.roleid = 1
                LIMIT 1
                """,
                (shop_id, user_id, user_id),
            )
            return cur.fetchone() is not None


def _serialize_salary(r: dict) -> dict:
    return {
        **r,
        "base_salary": float(r["base_salary"]) if r.get("base_salary") is not None else 0.0,
        "bonus": float(r["bonus"]) if r.get("bonus") is not None else 0.0,
        "deduction": float(r["deduction"]) if r.get("deduction") is not None else 0.0,
        "net_amount": float(r["net_amount"]) if r.get("net_amount") is not None else 0.0,
        "paid_at": r["paid_at"].isoformat() if r.get("paid_at") else None,
        "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
        "updated_at": r["updated_at"].isoformat() if r.get("updated_at") else None,
    }


def get_shop_staff_salaries(shop_id: int, salary_month: str) -> dict:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    sd.staff_id,
                    sd.user_id,
                    u.fullname AS staff_name,
                    u.email AS staff_email,
                    u.phone AS staff_phone,
                    sd.salary AS current_salary,
                    sd.is_active,
                    sp.salary_payment_id,
                    sp.salary_month,
                    sp.base_salary,
                    sp.bonus,
                    sp.deduction,
                    sp.net_amount,
                    sp.payment_method,
                    COALESCE(sp.status, 'NOT_GENERATED') AS status,
                    sp.reference_note,
                    sp.paid_at,
                    sp.created_at,
                    sp.updated_at
                FROM public.staff_details sd
                JOIN public.users u ON u.userid = sd.user_id
                LEFT JOIN public.staff_salary_payments sp
                    ON sp.staff_id = sd.staff_id
                   AND sp.shop_id = sd.shop_id
                   AND sp.salary_month = %s
                WHERE sd.shop_id = %s
                  AND (sd.is_active = TRUE OR sp.salary_payment_id IS NOT NULL)
                ORDER BY sd.staff_id ASC
                """,
                (salary_month, shop_id),
            )
            rows = cur.fetchall()

    staff_salaries = []
    total_payroll = Decimal("0.00")
    total_paid = Decimal("0.00")
    total_pending = Decimal("0.00")

    for r in rows:
        current_sal = Decimal(str(r["current_salary"] or "0.00"))
        net_val = Decimal(str(r["net_amount"])) if r["net_amount"] is not None else current_sal
        status = r["status"]

        total_payroll += net_val
        if status == "PAID":
            total_paid += net_val
        else:
            total_pending += net_val

        staff_salaries.append(
            {
                "staff_id": r["staff_id"],
                "user_id": r["user_id"],
                "staff_name": r["staff_name"],
                "staff_email": r["staff_email"],
                "staff_phone": r["staff_phone"],
                "is_active": r["is_active"],
                "current_salary": float(current_sal),
                "salary_payment_id": r["salary_payment_id"],
                "salary_month": r["salary_month"] or salary_month,
                "base_salary": float(r["base_salary"]) if r["base_salary"] is not None else float(current_sal),
                "bonus": float(r["bonus"]) if r["bonus"] is not None else 0.0,
                "deduction": float(r["deduction"]) if r.get("deduction") is not None else 0.0,
                "net_amount": float(net_val),
                "payment_method": r["payment_method"],
                "status": status,
                "reference_note": r["reference_note"],
                "paid_at": r["paid_at"].isoformat() if r.get("paid_at") else None,
                "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
                "updated_at": r["updated_at"].isoformat() if r.get("updated_at") else None,
            }
        )

    return {
        "status": "success",
        "data": {
            "shop_id": shop_id,
            "salary_month": salary_month,
            "summary": {
                "total_staff": len(staff_salaries),
                "total_payroll": float(total_payroll),
                "total_paid": float(total_paid),
                "total_pending": float(total_pending),
            },
            "salaries": staff_salaries,
        },
    }


def create_staff_salary_record(
    shop_id: int,
    staff_id: int,
    paid_by_user_id: int,
    data: dict,
) -> dict:
    try:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    """
                    SELECT sd.staff_id, sd.user_id, sd.salary, s.shopname
                    FROM public.staff_details sd
                    JOIN public.shops s ON s.shopid = sd.shop_id
                    WHERE sd.staff_id = %s AND sd.shop_id = %s
                    """,
                    (staff_id, shop_id),
                )
                staff_row = cur.fetchone()
                if not staff_row:
                    return {
                        "status": "failed",
                        "status_code": 404,
                        "message": "Staff member not found in this shop.",
                    }

                base_salary = Decimal(str(staff_row["salary"] or "0.00"))
                bonus = Decimal(str(data.get("bonus") or "0.00"))
                deduction = Decimal(str(data.get("deduction") or "0.00"))
                net_amount = base_salary + bonus - deduction
                if net_amount < Decimal("0.00"):
                    return {
                        "status": "failed",
                        "status_code": 400,
                        "message": "Deduction cannot exceed base salary plus bonus.",
                    }

                status_val = data.get("status", "PENDING")
                cur.execute(
                    """
                    INSERT INTO public.staff_salary_payments (
                        shop_id, staff_id, salary_month, base_salary, bonus,
                        deduction, net_amount, payment_method, status,
                        reference_note, paid_at, paid_by_user_id
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, CASE WHEN %s = 'PAID' THEN NOW() ELSE NULL END,
                        CASE WHEN %s = 'PAID' THEN %s ELSE NULL END
                    )
                    RETURNING
                        salary_payment_id, shop_id, staff_id, salary_month,
                        base_salary, bonus, deduction, net_amount,
                        payment_method, status, reference_note, paid_at,
                        paid_by_user_id, created_at, updated_at
                    """,
                    (
                        shop_id,
                        staff_id,
                        data["salary_month"],
                        base_salary,
                        bonus,
                        deduction,
                        net_amount,
                        data.get("payment_method", "CASH"),
                        status_val,
                        data.get("reference_note"),
                        status_val,
                        status_val,
                        paid_by_user_id,
                    ),
                )
                created = cur.fetchone()
                conn.commit()
                result = _serialize_salary(created)
                result["staff_user_id"] = staff_row["user_id"]
                result["shop_name"] = staff_row["shopname"]
                return {
                    "status": "success",
                    "message": "Salary record created successfully.",
                    "data": result,
                }
    except psycopg.errors.UniqueViolation:
        return {
            "status": "failed",
            "status_code": 409,
            "message": f"Salary record already exists for {data.get('salary_month')}.",
        }


def update_staff_salary_record(
    shop_id: int,
    salary_payment_id: int,
    paid_by_user_id: int,
    updates: dict,
) -> dict:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    sp.*,
                    sd.user_id AS staff_user_id,
                    s.shopname AS shop_name
                FROM public.staff_salary_payments sp
                JOIN public.staff_details sd ON sd.staff_id = sp.staff_id
                JOIN public.shops s ON s.shopid = sp.shop_id
                WHERE sp.salary_payment_id = %s AND sp.shop_id = %s
                """,
                (salary_payment_id, shop_id),
            )
            existing = cur.fetchone()
            if not existing:
                return {
                    "status": "failed",
                    "status_code": 404,
                    "message": "Salary payment record not found.",
                }

            base_salary = Decimal(str(existing["base_salary"]))
            bonus = Decimal(str(updates["bonus"])) if "bonus" in updates and updates["bonus"] is not None else Decimal(str(existing["bonus"]))
            deduction = Decimal(str(updates["deduction"])) if "deduction" in updates and updates["deduction"] is not None else Decimal(str(existing["deduction"]))
            net_amount = base_salary + bonus - deduction
            if net_amount < Decimal("0.00"):
                return {
                    "status": "failed",
                    "status_code": 400,
                    "message": "Deduction cannot exceed base salary plus bonus.",
                }

            new_status = updates.get("status") or existing["status"]
            new_method = updates.get("payment_method") or existing["payment_method"]
            new_note = updates["reference_note"] if "reference_note" in updates else existing["reference_note"]
            newly_paid = existing["status"] != "PAID" and new_status == "PAID"

            cur.execute(
                """
                UPDATE public.staff_salary_payments
                SET
                    bonus = %s,
                    deduction = %s,
                    net_amount = %s,
                    payment_method = %s,
                    status = %s,
                    reference_note = %s,
                    paid_at = CASE
                        WHEN %s = 'PAID' AND paid_at IS NULL THEN NOW()
                        WHEN %s = 'PENDING' THEN NULL
                        ELSE paid_at
                    END,
                    paid_by_user_id = CASE
                        WHEN %s = 'PAID' AND paid_by_user_id IS NULL THEN %s
                        WHEN %s = 'PENDING' THEN NULL
                        ELSE paid_by_user_id
                    END,
                    updated_at = NOW()
                WHERE salary_payment_id = %s AND shop_id = %s
                RETURNING
                    salary_payment_id, shop_id, staff_id, salary_month,
                    base_salary, bonus, deduction, net_amount,
                    payment_method, status, reference_note, paid_at,
                    paid_by_user_id, created_at, updated_at
                """,
                (
                    bonus,
                    deduction,
                    net_amount,
                    new_method,
                    new_status,
                    new_note,
                    new_status,
                    new_status,
                    new_status,
                    paid_by_user_id,
                    new_status,
                    salary_payment_id,
                    shop_id,
                ),
            )
            updated = cur.fetchone()
            conn.commit()
            result = _serialize_salary(updated)
            result["staff_user_id"] = existing["staff_user_id"]
            result["shop_name"] = existing["shop_name"]
            result["newly_paid"] = newly_paid
            return {
                "status": "success",
                "message": "Salary record updated successfully.",
                "data": result,
            }


def get_my_salaries(user_id: int, limit: int = 20, offset: int = 0) -> dict:
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT COUNT(*) AS total
                FROM public.staff_salary_payments sp
                JOIN public.staff_details sd ON sd.staff_id = sp.staff_id
                WHERE sd.user_id = %s
                """,
                (user_id,),
            )
            total = cur.fetchone()["total"]

            cur.execute(
                """
                SELECT
                    sp.salary_payment_id,
                    sp.shop_id,
                    s.shopname AS shop_name,
                    sp.staff_id,
                    sp.salary_month,
                    sp.base_salary,
                    sp.bonus,
                    sp.deduction,
                    sp.net_amount,
                    sp.payment_method,
                    sp.status,
                    sp.reference_note,
                    sp.paid_at,
                    sp.created_at,
                    sp.updated_at
                FROM public.staff_salary_payments sp
                JOIN public.staff_details sd ON sd.staff_id = sp.staff_id
                JOIN public.shops s ON s.shopid = sp.shop_id
                WHERE sd.user_id = %s
                ORDER BY sp.salary_month DESC, sp.salary_payment_id DESC
                LIMIT %s OFFSET %s
                """,
                (user_id, limit, offset),
            )
            rows = [_serialize_salary(r) for r in cur.fetchall()]

    return {
        "status": "success",
        "data": {
            "salaries": rows,
            "total": total,
            "limit": limit,
            "offset": offset,
        },
    }

