from datetime import date, datetime
import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Path
from Library.Notification.push import (
    delete_push_subscription,
    get_vapid_public_key,
    save_push_subscription,
)
from Library.Notification.store import (
    get_user_notifications_indb,
    mark_all_notifications_read_indb,
    mark_notification_read_indb,
)
from Library.Notification.tasks import (
    notify_ticket_booked,
    notify_ticket_cancelled,
)
from Library.Security.gatekeeper import require_active_user
from Modules.subscription.guards import check_daily_token_limit
from .models import (
    UpdateUserRequest,
    JoinQueueRequest,
    ShopLocationResponse,
    PushSubscribeRequest,
    PushUnsubscribeRequest,
)
from .utility import (
    update_user as update_user_details,
    join_queue,
    get_active_shop_locations_service,
    get_user_tokens as fetch_user_tokens,
    cancel_user_token as cancel_token,
    get_user_profile,
    get_user_token_by_id as fetch_user_token_by_id,
)


def parse_optional_date(value: str | None) -> date | None:
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid cursor_date") from exc


def parse_optional_datetime(value: str | None) -> datetime | None:
    if value in (None, ""):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid cursor_issue_time") from exc

router = APIRouter()


# Get profile of currently logged-in user
@router.get("/me")
def get_me(user_id: int = Depends(require_active_user)):
    try:
        response = get_user_profile(user_id)
    except psycopg.Error as exc:
        raise HTTPException(status_code=500, detail="Failed to fetch user profile") from exc
    if response is None:
        raise HTTPException(status_code=404, detail="User not found")
    return response


# Update profile of currently logged-in user
@router.patch("/me")
def update_user(data: UpdateUserRequest, user_id: int = Depends(require_active_user)):
    payload = data.model_dump()
    payload["user_id"] = user_id
    response = update_user_details(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to update user profile"),
        )
    return response


@router.post("/tokens", status_code=201)
def customer_join_queue(
    data: JoinQueueRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_active_user)
):
    allowed, reason = check_daily_token_limit(data.shop_id, data.booking_date)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    payload = data.model_dump()
    payload["user_id"] = user_id
    response = join_queue(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message") or response.get("error") or "Failed to join queue",
        )
    token_data = response.get("data") or {}
    if token_data.get("token_id"):
        background_tasks.add_task(
            notify_ticket_booked,
            token_data["token_id"],
            token_data.get("queue_position"),
            token_data.get("estimated_wait_minutes"),
        )
    return response


@router.get("/locations", response_model=ShopLocationResponse)
def get_active_shop_locations():
    try:
        return get_active_shop_locations_service()
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch shop locations"
        ) from exc


@router.get("/tokens")
def get_user_tokens_route(
    status: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=100),
    cursor_group: int | None = Query(default=None, ge=0, le=1),
    cursor_date: str | None = Query(default=None),
    cursor_token_number: int | None = Query(default=None),
    cursor_issue_time: str | None = Query(default=None),
    cursor_token_id: int | None = Query(default=None),
    user_id: int = Depends(require_active_user),
):
    response = fetch_user_tokens(
        {
            "user_id": user_id,
            "status": status,
            "limit": limit,
            "cursor_group": cursor_group,
            "cursor_date": parse_optional_date(cursor_date),
            "cursor_token_number": cursor_token_number,
            "cursor_issue_time": parse_optional_datetime(cursor_issue_time),
            "cursor_token_id": cursor_token_id,
        }
    )
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 500),
            detail=response.get("error", "Failed to fetch user tokens"),
        )
    return response


@router.get("/tokens/{token_id}")
def get_user_token_by_id_route(
    token_id: int = Path(ge=1),
    user_id: int = Depends(require_active_user),
):
    response = fetch_user_token_by_id(user_id=user_id, token_id=token_id)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 404),
            detail=response.get("message") or response.get("error") or "Token not found",
        )
    return response


@router.delete("/tokens/{token_id}")
def cancel_user_token_route(
    background_tasks: BackgroundTasks,
    token_id: int = Path(ge=1),
    user_id: int = Depends(require_active_user),
):
    response = cancel_token(
        {
            "user_id": user_id,
            "token_id": token_id,
        }
    )
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message") or response.get("error") or "Failed to cancel token",
        )
    background_tasks.add_task(notify_ticket_cancelled, token_id, "customer")
    return response


@router.get("/notifications")
def get_my_notifications_route(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(require_active_user),
):
    try:
        data = get_user_notifications_indb(
            user_id=user_id,
            unread_only=unread_only,
            limit=limit,
            offset=offset,
        )
        return {
            "status": "success",
            "data": data,
        }
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch notifications",
        ) from exc


@router.patch("/notifications/read-all")
def mark_all_notifications_read_route(
    user_id: int = Depends(require_active_user),
):
    try:
        updated_count = mark_all_notifications_read_indb(user_id=user_id)
        return {
            "status": "success",
            "message": "All notifications marked as read",
            "data": {"updated_count": updated_count},
        }
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to update notifications",
        ) from exc


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read_route(
    notification_id: int = Path(ge=1),
    user_id: int = Depends(require_active_user),
):
    try:
        updated = mark_notification_read_indb(
            user_id=user_id,
            notification_id=notification_id,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to update notification",
        ) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    return {
        "status": "success",
        "message": "Notification marked as read",
        "data": updated,
    }


@router.get("/push/public-key")
def get_push_public_key_route():
    public_key = get_vapid_public_key()
    if not public_key:
        raise HTTPException(
            status_code=503,
            detail="Web Push is not configured on the server",
        )
    return {
        "status": "success",
        "data": {"public_key": public_key},
    }


@router.post("/push/subscribe")
def subscribe_push_route(
    data: PushSubscribeRequest,
    user_id: int = Depends(require_active_user),
):
    try:
        sub = save_push_subscription(
            user_id=user_id,
            endpoint=data.endpoint,
            p256dh=data.keys.p256dh,
            auth=data.keys.auth,
        )
        return {
            "status": "success",
            "message": "Push subscription saved",
            "data": sub,
        }
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to save push subscription",
        ) from exc


@router.delete("/push/subscribe")
def unsubscribe_push_route(
    data: PushUnsubscribeRequest,
    user_id: int = Depends(require_active_user),
):
    try:
        deleted = delete_push_subscription(user_id=user_id, endpoint=data.endpoint)
        return {
            "status": "success",
            "message": "Push subscription removed" if deleted else "Subscription not found",
            "data": {"deleted": deleted},
        }
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to remove push subscription",
        ) from exc


@router.get("/my-salaries")
def get_my_salaries_route(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(require_active_user),
):
    from Modules.shop.salary import get_my_salaries

    try:
        return get_my_salaries(user_id=user_id, limit=limit, offset=offset)
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch salary history",
        ) from exc
