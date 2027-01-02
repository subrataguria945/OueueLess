from .context import (
    get_shop_owner_email_context,
    get_shop_staff_welcome_context,
    get_token_email_context,
    get_waiting_tokens_for_counter,
)
from .email import (
    send_service_completed_email,
    send_shop_created_email,
    send_shop_deactivated_email,
    send_staff_welcome_email,
    send_ticket_booked_email,
    send_ticket_cancelled_email,
)
from .push import send_push_to_user
from .store import create_notification


def notify_ticket_booked(
    token_id: int,
    queue_position: int | None = None,
    estimated_wait_minutes: int | None = None,
) -> None:
    try:
        ctx = get_token_email_context(token_id)
        if not ctx:
            return

        # 1. In-app notification + Web Push for customer
        if ctx.get("customer_user_id"):
            msg = f"Your token {ctx['token_str']} at {ctx['shop_name']} is booked."
            create_notification(
                user_id=ctx["customer_user_id"],
                title="Ticket Confirmed",
                message=msg,
                notif_type="TOKEN_BOOKED",
                reference_type="TOKEN",
                reference_id=token_id,
            )
            send_push_to_user(
                user_id=ctx["customer_user_id"],
                title="Ticket Confirmed",
                body=msg,
                url="/tokens",
                data={"type": "TOKEN_BOOKED", "token_id": token_id},
            )

        # 2. In-app notification + Web Push for preferred staff (if any)
        if ctx.get("preferred_staff_user_id"):
            staff_msg = f"Token {ctx['token_str']} ({ctx['item_name'] or 'Service'}) booked with you."
            create_notification(
                user_id=ctx["preferred_staff_user_id"],
                title="New Booking Assigned",
                message=staff_msg,
                notif_type="STAFF_NEW_BOOKING",
                reference_type="TOKEN",
                reference_id=token_id,
            )
            send_push_to_user(
                user_id=ctx["preferred_staff_user_id"],
                title="New Booking Assigned",
                body=staff_msg,
                url="/dashboard",
                data={"type": "STAFF_NEW_BOOKING", "token_id": token_id},
            )

        # 3. Email confirmation for customer
        if ctx.get("customer_email"):
            send_ticket_booked_email(
                to_email=ctx["customer_email"],
                customer_name=ctx["customer_name"],
                token_str=ctx["token_str"],
                shop_name=ctx["shop_name"],
                shop_location=ctx["shop_location"],
                item_name=ctx["item_name"],
                price=ctx["price"],
                booking_date=ctx["booking_date"],
                slot_time=ctx["slot_time"],
                staff_name=ctx["staff_name"],
                counter_name=ctx["counter_name"],
                queue_position=queue_position,
                estimated_wait_minutes=estimated_wait_minutes,
            )
    except Exception as exc:
        print(f"[Notification Task] notify_ticket_booked failed for token_id={token_id}: {exc}")


def notify_ticket_cancelled(token_id: int, cancelled_by: str = "customer") -> None:
    try:
        ctx = get_token_email_context(token_id)
        if not ctx:
            return

        who_text = "by the shop" if cancelled_by == "shop" else "as requested"

        # 1. In-app notification + Web Push for customer
        if ctx.get("customer_user_id"):
            msg = f"Your token {ctx['token_str']} at {ctx['shop_name']} was cancelled {who_text}."
            create_notification(
                user_id=ctx["customer_user_id"],
                title="Ticket Cancelled",
                message=msg,
                notif_type="TOKEN_CANCELLED",
                reference_type="TOKEN",
                reference_id=token_id,
            )
            send_push_to_user(
                user_id=ctx["customer_user_id"],
                title="Ticket Cancelled",
                body=msg,
                url="/tokens",
                data={"type": "TOKEN_CANCELLED", "token_id": token_id},
            )

        # 2. Notify preferred staff if customer cancelled
        if cancelled_by == "customer" and ctx.get("preferred_staff_user_id"):
            staff_msg = f"Customer cancelled token {ctx['token_str']}."
            create_notification(
                user_id=ctx["preferred_staff_user_id"],
                title="Booking Cancelled",
                message=staff_msg,
                notif_type="STAFF_TOKEN_CANCELLED",
                reference_type="TOKEN",
                reference_id=token_id,
            )
            send_push_to_user(
                user_id=ctx["preferred_staff_user_id"],
                title="Booking Cancelled",
                body=staff_msg,
                url="/dashboard",
                data={"type": "STAFF_TOKEN_CANCELLED", "token_id": token_id},
            )

        # 3. Email cancellation for customer
        if ctx.get("customer_email"):
            send_ticket_cancelled_email(
                to_email=ctx["customer_email"],
                customer_name=ctx["customer_name"],
                token_str=ctx["token_str"],
                shop_name=ctx["shop_name"],
                cancelled_by=cancelled_by,
                item_name=ctx["item_name"],
                booking_date=ctx["booking_date"],
                slot_time=ctx["slot_time"],
            )
    except Exception as exc:
        print(f"[Notification Task] notify_ticket_cancelled failed for token_id={token_id}: {exc}")


def notify_service_completed(token_id: int) -> None:
    try:
        ctx = get_token_email_context(token_id)
        if not ctx:
            return

        # 1. In-app notification + Web Push for customer
        if ctx.get("customer_user_id"):
            msg = f"Your service for token {ctx['token_str']} at {ctx['shop_name']} is complete."
            create_notification(
                user_id=ctx["customer_user_id"],
                title="Service Completed",
                message=msg,
                notif_type="TOKEN_COMPLETED",
                reference_type="TOKEN",
                reference_id=token_id,
            )
            send_push_to_user(
                user_id=ctx["customer_user_id"],
                title="Service Completed",
                body=msg,
                url="/tokens",
                data={"type": "TOKEN_COMPLETED", "token_id": token_id},
            )

        # 2. Email receipt for customer
        if ctx.get("customer_email"):
            send_service_completed_email(
                to_email=ctx["customer_email"],
                customer_name=ctx["customer_name"],
                token_str=ctx["token_str"],
                shop_name=ctx["shop_name"],
                item_name=ctx["item_name"],
                price=ctx["price"],
                booking_date=ctx["booking_date"],
                completed_at=ctx["completed_at"],
                staff_name=ctx["staff_name"],
                counter_name=ctx["counter_name"],
            )
    except Exception as exc:
        print(f"[Notification Task] notify_service_completed failed for token_id={token_id}: {exc}")


def notify_token_called(token_id: int) -> None:
    """In-app notification only (real-time alert when customer's turn arrives)."""
    try:
        ctx = get_token_email_context(token_id)
        if not ctx or not ctx.get("customer_user_id"):
            return

        counter_info = f" at {ctx['counter_name']}" if ctx.get("counter_name") else ""
        msg = f"Token {ctx['token_str']} has been called at {ctx['shop_name']}{counter_info}."
        create_notification(
            user_id=ctx["customer_user_id"],
            title="Your Turn!",
            message=msg,
            notif_type="TOKEN_CALLED",
            reference_type="TOKEN",
            reference_id=token_id,
        )
        send_push_to_user(
            user_id=ctx["customer_user_id"],
            title="Your Turn!",
            body=msg,
            url="/tokens",
            data={"type": "TOKEN_CALLED", "token_id": token_id},
        )
    except Exception as exc:
        print(f"[Notification Task] notify_token_called failed for token_id={token_id}: {exc}")


def notify_token_status_changed(token_id: int, action: str) -> None:
    """In-app notification for SKIP, HOLD, RECALL, SERVE actions."""
    labels = {
        "SKIP": ("Token Skipped", "TOKEN_SKIPPED", "was skipped"),
        "HOLD": ("Token On Hold", "TOKEN_HOLD", "is temporarily on hold"),
        "RECALL": ("Token Recalled", "TOKEN_RECALLED", "is being recalled"),
        "SERVE": ("Service Started", "TOKEN_SERVING", "is now being served"),
    }
    if action not in labels:
        return
    try:
        ctx = get_token_email_context(token_id)
        if not ctx or not ctx.get("customer_user_id"):
            return
        title, notif_type, phrase = labels[action]
        counter_info = f" at {ctx['counter_name']}" if ctx.get("counter_name") else ""
        msg = f"Token {ctx['token_str']} at {ctx['shop_name']} {phrase}{counter_info}."
        create_notification(
            user_id=ctx["customer_user_id"],
            title=title,
            message=msg,
            notif_type=notif_type,
            reference_type="TOKEN",
            reference_id=token_id,
        )
        send_push_to_user(
            user_id=ctx["customer_user_id"],
            title=title,
            body=msg,
            url="/tokens",
            data={"type": notif_type, "token_id": token_id},
        )
    except Exception as exc:
        print(f"[Notification Task] notify_token_status_changed failed for token_id={token_id}: {exc}")


def notify_staff_welcome(
    shop_id: int,
    staff_email: str,
    staff_name: str,
    role_id: int,
    staff_user_id: int | None = None,
) -> None:
    try:
        ctx = get_shop_staff_welcome_context(shop_id, role_id)
        if not ctx:
            return

        if staff_user_id:
            create_notification(
                user_id=staff_user_id,
                title="Welcome to the Team",
                message=f"You have been added to {ctx['shop_name']}.",
                notif_type="STAFF_WELCOME",
                reference_type="SHOP",
                reference_id=shop_id,
            )

        send_staff_welcome_email(
            to_email=staff_email,
            staff_name=staff_name,
            shop_name=ctx["shop_name"],
            role_name=ctx["role_name"],
        )
    except Exception as exc:
        print(f"[Notification Task] notify_staff_welcome failed for shop_id={shop_id}: {exc}")


def notify_shop_created(shop_id: int, owner_user_id: int) -> None:
    try:
        ctx = get_shop_owner_email_context(shop_id, owner_user_id)
        if not ctx:
            return

        create_notification(
            user_id=owner_user_id,
            title="Shop Created",
            message=f"Your shop {ctx['shop_name']} is now active on QueueLess.",
            notif_type="SHOP_CREATED",
            reference_type="SHOP",
            reference_id=shop_id,
        )

        if ctx.get("owner_email"):
            send_shop_created_email(
                to_email=ctx["owner_email"],
                owner_name=ctx["owner_name"],
                shop_name=ctx["shop_name"],
                shop_location=ctx["shop_location"],
            )
    except Exception as exc:
        print(f"[Notification Task] notify_shop_created failed for shop_id={shop_id}: {exc}")


def notify_shop_deactivated(shop_id: int, owner_user_id: int) -> None:
    try:
        ctx = get_shop_owner_email_context(shop_id, owner_user_id)
        if not ctx:
            return

        create_notification(
            user_id=owner_user_id,
            title="Shop Deactivated",
            message=f"Your shop {ctx['shop_name']} has been deactivated.",
            notif_type="SHOP_DEACTIVATED",
            reference_type="SHOP",
            reference_id=shop_id,
        )

        if ctx.get("owner_email"):
            send_shop_deactivated_email(
                to_email=ctx["owner_email"],
                owner_name=ctx["owner_name"],
                shop_name=ctx["shop_name"],
                shop_location=ctx["shop_location"],
            )
    except Exception as exc:
        print(f"[Notification Task] notify_shop_deactivated failed for shop_id={shop_id}: {exc}")


def notify_counter_assigned(shop_id: int, counter_id: int) -> None:
    """In-app notification for WAITING customers whose token is assigned to this counter."""
    try:
        tokens = get_waiting_tokens_for_counter(shop_id, counter_id)
        for t in tokens:
            msg = (
                f"Your token {t['token_str']} at {t['shop_name']} "
                f"is assigned to {t['counter_name']}."
            )
            create_notification(
                user_id=t["customer_user_id"],
                title="Counter Assigned",
                message=msg,
                notif_type="COUNTER_ASSIGNED",
                reference_type="TOKEN",
                reference_id=t["token_id"],
            )
            send_push_to_user(
                user_id=t["customer_user_id"],
                title="Counter Assigned",
                body=msg,
                url="/tokens",
                data={"type": "COUNTER_ASSIGNED", "token_id": t["token_id"]},
            )
    except Exception as exc:
        print(
            f"[Notification Task] notify_counter_assigned failed "
            f"for shop_id={shop_id}, counter_id={counter_id}: {exc}"
        )


def notify_payment_success(token_id: int, amount_inr: float | None = None) -> None:
    """In-app notification + Web Push when a Razorpay payment is verified."""
    try:
        ctx = get_token_email_context(token_id)
        if not ctx or not ctx.get("customer_user_id"):
            return
        amount_text = f"INR {float(amount_inr):.2f} " if amount_inr is not None else ""
        msg = (
            f"Payment of {amount_text}confirmed for token "
            f"{ctx['token_str']} at {ctx['shop_name']}."
        )
        create_notification(
            user_id=ctx["customer_user_id"],
            title="Payment Successful",
            message=msg,
            notif_type="PAYMENT_SUCCESS",
            reference_type="TOKEN",
            reference_id=token_id,
        )
        send_push_to_user(
            user_id=ctx["customer_user_id"],
            title="Payment Successful",
            body=msg,
            url="/tokens",
            data={"type": "PAYMENT_SUCCESS", "token_id": token_id},
        )
    except Exception as exc:
        print(f"[Notification Task] notify_payment_success failed for token_id={token_id}: {exc}")


def notify_salary_paid(
    staff_user_id: int,
    shop_name: str,
    salary_month: str,
    net_amount: float,
) -> None:
    """In-app notification + Web Push when a staff member's salary is marked PAID."""
    try:
        msg = (
            f"Your salary of INR {float(net_amount):.2f} for {salary_month} "
            f"at {shop_name} has been marked as PAID."
        )
        create_notification(
            user_id=staff_user_id,
            title="Salary Credited",
            message=msg,
            notif_type="SALARY_PAID",
            reference_type="SHOP",
            reference_id=None,
        )
        send_push_to_user(
            user_id=staff_user_id,
            title="Salary Credited",
            body=msg,
            url="/dashboard",
            data={"type": "SALARY_PAID", "salary_month": salary_month},
        )
    except Exception as exc:
        print(f"[Notification Task] notify_salary_paid failed for user_id={staff_user_id}: {exc}")
