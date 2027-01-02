import hashlib
import hmac
import os
from decimal import ROUND_HALF_UP, Decimal
import razorpay
from dotenv import load_dotenv

from Modules.subscription.guards import check_online_payment_access
from .database import (
    create_payment_record_indb,
    get_paid_amount_for_token_indb,
    get_payment_by_order_id_indb,
    get_payments_for_token_indb,
    get_token_payment_context_indb,
    get_user_payments_indb,
    update_payment_status_indb,
    user_can_view_shop_payments_indb,
)

load_dotenv()


def _get_razorpay_credentials() -> tuple[str | None, str | None]:
    return os.getenv("RAZORPAY_KEY_ID"), os.getenv("RAZORPAY_KEY_SECRET")


def _get_razorpay_client() -> razorpay.Client | None:
    key_id, key_secret = _get_razorpay_credentials()
    if not key_id or not key_secret:
        return None
    return razorpay.Client(auth=(key_id, key_secret))


def verify_razorpay_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    key_secret: str,
) -> bool:
    message = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
    generated = hmac.new(
        key_secret.encode("utf-8"),
        message,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(generated, razorpay_signature)


def create_payment_order(
    user_id: int,
    token_id: int,
    payment_type: str = "FULL",
) -> dict:
    client = _get_razorpay_client()
    key_id, _ = _get_razorpay_credentials()
    if client is None or not key_id:
        return {
            "status": "failed",
            "status_code": 503,
            "message": "Payment gateway is not configured on the server.",
        }

    ctx = get_token_payment_context_indb(token_id)
    if not ctx:
        return {
            "status": "failed",
            "status_code": 404,
            "message": "Token not found.",
        }

    if ctx["user_id"] != user_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "You can only create a payment order for your own token.",
        }

    if ctx["token_status"] == "CANCELLED":
        return {
            "status": "failed",
            "status_code": 400,
            "message": "Cannot pay for a cancelled token.",
        }

    allowed, reason = check_online_payment_access(ctx["shop_id"])
    if not allowed:
        return {
            "status": "failed",
            "status_code": 403,
            "message": reason,
        }

    total_price: Decimal = ctx["amount"]
    if total_price <= Decimal("0"):
        return {
            "status": "failed",
            "status_code": 400,
            "message": "This service/combo has a zero price and does not require online payment.",
        }

    already_paid = get_paid_amount_for_token_indb(token_id)
    due_amount = max(total_price - already_paid, Decimal("0.00"))
    advance_percent = ctx.get("advance_percent", 0)

    if due_amount <= Decimal("0"):
        return {
            "status": "failed",
            "status_code": 409,
            "message": "This token has already been fully paid.",
        }

    if payment_type == "ADVANCE":
        if already_paid > Decimal("0"):
            return {
                "status": "failed",
                "status_code": 409,
                "message": "Advance payment already received. Use payment_type='BALANCE' to pay the remaining amount.",
            }
        if advance_percent <= 0:
            return {
                "status": "failed",
                "status_code": 400,
                "message": "This shop does not offer advance payments. Use payment_type='FULL'.",
            }
        charge_inr = (
            (total_price * Decimal(advance_percent) / Decimal("100"))
            .quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        )
    elif payment_type == "BALANCE":
        if already_paid <= Decimal("0"):
            return {
                "status": "failed",
                "status_code": 400,
                "message": "No advance payment found. Use payment_type='FULL' or 'ADVANCE'.",
            }
        charge_inr = due_amount
    else:  # FULL
        if already_paid > Decimal("0"):
            return {
                "status": "failed",
                "status_code": 409,
                "message": "Partial payment already received. Use payment_type='BALANCE' to pay the remaining amount.",
            }
        charge_inr = total_price

    amount_paise = int((charge_inr * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    if amount_paise < 100:
        return {
            "status": "failed",
            "status_code": 400,
            "message": "Minimum payable amount for Razorpay is INR 1.00.",
        }

    try:
        order = client.order.create(
            data={
                "amount": amount_paise,
                "currency": "INR",
                "receipt": f"ql_token_{token_id}_{payment_type.lower()}",
                "notes": {
                    "token_id": str(token_id),
                    "token_str": ctx["token_str"],
                    "shop_id": str(ctx["shop_id"]),
                    "user_id": str(user_id),
                    "payment_type": payment_type,
                },
            }
        )
    except Exception as exc:
        return {
            "status": "failed",
            "status_code": 502,
            "message": f"Failed to create Razorpay order: {exc}",
        }

    order_id = order["id"]
    record = create_payment_record_indb(
        token_id=token_id,
        user_id=user_id,
        shop_id=ctx["shop_id"],
        amount=charge_inr,
        currency="INR",
        razorpay_order_id=order_id,
        payment_type=payment_type,
    )

    return {
        "status": "success",
        "message": "Payment order created successfully.",
        "data": {
            "payment_id": record["payment_id"],
            "order_id": order_id,
            "payment_type": payment_type,
            "amount": amount_paise,
            "amount_inr": float(charge_inr),
            "total_price": float(total_price),
            "already_paid": float(already_paid),
            "due_after_payment": float(max(due_amount - charge_inr, Decimal("0.00"))),
            "advance_percent": advance_percent,
            "currency": "INR",
            "key_id": key_id,
            "token_id": token_id,
            "token_str": ctx["token_str"],
            "shop_name": ctx["shop_name"],
            "item_name": ctx["item_name"],
            "status": record["status"],
        },
    }


def verify_payment(
    user_id: int,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> dict:
    _, key_secret = _get_razorpay_credentials()
    if not key_secret:
        return {
            "status": "failed",
            "status_code": 503,
            "message": "Payment gateway is not configured on the server.",
        }

    payment = get_payment_by_order_id_indb(razorpay_order_id)
    if not payment:
        return {
            "status": "failed",
            "status_code": 404,
            "message": "Payment order not found.",
        }

    if payment["user_id"] != user_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "You are not authorized to verify this payment.",
        }

    if payment["status"] == "PAID":
        return {
            "status": "success",
            "message": "Payment is already verified.",
            "data": payment,
        }

    is_valid = verify_razorpay_signature(
        razorpay_order_id=razorpay_order_id,
        razorpay_payment_id=razorpay_payment_id,
        razorpay_signature=razorpay_signature,
        key_secret=key_secret,
    )

    if not is_valid:
        update_payment_status_indb(
            razorpay_order_id=razorpay_order_id,
            status="FAILED",
            razorpay_payment_id=razorpay_payment_id,
            razorpay_signature=razorpay_signature,
        )
        return {
            "status": "failed",
            "status_code": 400,
            "message": "Invalid payment signature. Verification failed.",
        }

    updated = update_payment_status_indb(
        razorpay_order_id=razorpay_order_id,
        status="PAID",
        razorpay_payment_id=razorpay_payment_id,
        razorpay_signature=razorpay_signature,
    )

    return {
        "status": "success",
        "message": "Payment verified successfully.",
        "data": updated,
    }


def get_token_payments(user_id: int, token_id: int) -> dict:
    ctx = get_token_payment_context_indb(token_id)
    if not ctx:
        return {
            "status": "failed",
            "status_code": 404,
            "message": "Token not found.",
        }

    if ctx["user_id"] != user_id and not user_can_view_shop_payments_indb(user_id, ctx["shop_id"]):
        return {
            "status": "failed",
            "status_code": 403,
            "message": "You are not authorized to view payments for this token.",
        }

    payments = get_payments_for_token_indb(token_id)
    total_price: Decimal = ctx["amount"]
    paid_amount = sum(
        (Decimal(str(p["amount"])) for p in payments if p["status"] == "PAID"),
        Decimal("0.00"),
    )
    due_amount = max(total_price - paid_amount, Decimal("0.00"))
    if paid_amount > Decimal("0.00"):
        payment_status = "PAID" if due_amount <= Decimal("0.00") else "PARTIAL"
    else:
        payment_status = payments[0]["status"] if payments else "UNPAID"

    return {
        "status": "success",
        "data": {
            "token_id": token_id,
            "is_paid": payment_status == "PAID",
            "payment_status": payment_status,
            "advance_percent": ctx.get("advance_percent", 0),
            "total_price": float(total_price),
            "paid_amount": float(paid_amount),
            "due_amount": float(due_amount),
            "payments": payments,
        },
    }


def get_my_payments(user_id: int, limit: int = 20, offset: int = 0) -> dict:
    data = get_user_payments_indb(user_id=user_id, limit=limit, offset=offset)
    return {
        "status": "success",
        "data": data,
    }

