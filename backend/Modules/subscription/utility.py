import os
from decimal import ROUND_HALF_UP, Decimal
import razorpay
from dotenv import load_dotenv

from Modules.payment.utility import verify_razorpay_signature
from .database import (
    activate_free_plan_indb,
    activate_paid_subscription_indb,
    create_pending_subscription_indb,
    get_active_plans_indb,
    get_owner_active_plan_indb,
    get_owner_id_by_user_id_indb,
    get_owner_subscription_history_indb,
    get_owner_usage_indb,
    get_plan_by_id_indb,
    get_subscription_by_order_id_indb,
    mark_subscription_failed_indb,
)

load_dotenv()


def _get_razorpay_credentials() -> tuple[str | None, str | None]:
    return os.getenv("RAZORPAY_KEY_ID"), os.getenv("RAZORPAY_KEY_SECRET")


def get_public_plans() -> dict:
    return {
        "status": "success",
        "message": "Subscription plans fetched successfully.",
        "data": get_active_plans_indb(),
    }


def get_owner_subscription(user_id: int) -> dict:
    owner_id = get_owner_id_by_user_id_indb(user_id)
    if not owner_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "An active owner account is required.",
        }

    plan = get_owner_active_plan_indb(owner_id)
    usage = get_owner_usage_indb(owner_id)
    return {
        "status": "success",
        "data": {
            "subscription": plan,
            "usage": usage,
        },
    }


def create_subscription_order(user_id: int, plan_id: int) -> dict:
    owner_id = get_owner_id_by_user_id_indb(user_id)
    if not owner_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "An active owner account is required.",
        }

    plan = get_plan_by_id_indb(plan_id)
    if not plan or not plan.get("is_active"):
        return {
            "status": "failed",
            "status_code": 404,
            "message": "Subscription plan not found or inactive.",
        }

    amount_inr = Decimal(str(plan["price"]))
    if amount_inr == Decimal("0"):
        activated = activate_free_plan_indb(
            owner_id=owner_id,
            plan_id=plan["plan_id"],
            max_shops=plan["max_shops"],
        )
        return {
            "status": "success",
            "message": f"Switched to {plan['plan_name']} plan successfully.",
            "data": {
                "requires_payment": False,
                "subscription": activated,
            },
        }

    key_id, key_secret = _get_razorpay_credentials()
    if not key_id or not key_secret:
        return {
            "status": "failed",
            "status_code": 503,
            "message": "Payment gateway is not configured on the server.",
        }

    amount_paise = int((amount_inr * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    client = razorpay.Client(auth=(key_id, key_secret))
    try:
        order = client.order.create(
            data={
                "amount": amount_paise,
                "currency": "INR",
                "receipt": f"ql_sub_{owner_id}_{plan_id}",
                "notes": {
                    "type": "SUBSCRIPTION",
                    "owner_id": str(owner_id),
                    "plan_id": str(plan_id),
                    "plan_name": plan["plan_name"],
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
    pending = create_pending_subscription_indb(
        owner_id=owner_id,
        plan_id=plan_id,
        amount=amount_inr,
        razorpay_order_id=order_id,
    )

    return {
        "status": "success",
        "message": "Subscription payment order created successfully.",
        "data": {
            "requires_payment": True,
            "subscription_id": pending["subscription_id"],
            "order_id": order_id,
            "amount": amount_paise,
            "amount_inr": float(amount_inr),
            "currency": "INR",
            "key_id": key_id,
            "plan_id": plan_id,
            "plan_name": plan["plan_name"],
            "duration_days": plan["duration_days"],
            "max_shops": plan["max_shops"],
        },
    }


def verify_subscription_payment(
    user_id: int,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> dict:
    owner_id = get_owner_id_by_user_id_indb(user_id)
    if not owner_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "An active owner account is required.",
        }

    _, key_secret = _get_razorpay_credentials()
    if not key_secret:
        return {
            "status": "failed",
            "status_code": 503,
            "message": "Payment gateway is not configured on the server.",
        }

    sub = get_subscription_by_order_id_indb(razorpay_order_id)
    if not sub:
        return {
            "status": "failed",
            "status_code": 404,
            "message": "Subscription order not found.",
        }

    if sub["owner_id"] != owner_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "You are not authorized to verify this subscription.",
        }

    if sub["status"] == "ACTIVE":
        return {
            "status": "success",
            "message": "Subscription is already active.",
            "data": sub,
        }

    is_valid = verify_razorpay_signature(
        razorpay_order_id=razorpay_order_id,
        razorpay_payment_id=razorpay_payment_id,
        razorpay_signature=razorpay_signature,
        key_secret=key_secret,
    )
    if not is_valid:
        mark_subscription_failed_indb(
            razorpay_order_id=razorpay_order_id,
            razorpay_payment_id=razorpay_payment_id,
            razorpay_signature=razorpay_signature,
        )
        return {
            "status": "failed",
            "status_code": 400,
            "message": "Invalid payment signature. Subscription activation failed.",
        }

    activated = activate_paid_subscription_indb(
        razorpay_order_id=razorpay_order_id,
        razorpay_payment_id=razorpay_payment_id,
        razorpay_signature=razorpay_signature,
    )
    return {
        "status": "success",
        "message": f"{activated['plan_name']} plan activated successfully.",
        "data": activated,
    }


def get_owner_subscription_history(
    user_id: int,
    limit: int = 20,
    offset: int = 0,
) -> dict:
    owner_id = get_owner_id_by_user_id_indb(user_id)
    if not owner_id:
        return {
            "status": "failed",
            "status_code": 403,
            "message": "An active owner account is required.",
        }
    return {
        "status": "success",
        "data": get_owner_subscription_history_indb(
            owner_id=owner_id,
            limit=limit,
            offset=offset,
        ),
    }
