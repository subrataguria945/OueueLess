from datetime import date, datetime
import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Path
from Library.Security.gatekeeper import require_active_user
from .models import UpdateUserRequest, JoinQueueRequest, ShopLocationResponse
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
    user_id: int = Depends(require_active_user)
):
    payload = data.model_dump()
    payload["user_id"] = user_id
    response = join_queue(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message") or response.get("error") or "Failed to join queue",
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
    return response
