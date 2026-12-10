from fastapi import APIRouter, Depends, HTTPException
from Library.Security.gatekeeper import require_active_user
from .models import UpdateUserRequest, JoinQueueRequest, ShopLocationResponse
from .utility import (
    update_user as update_user_details,
    join_queue,
    get_active_shop_locations_service,
)

router = APIRouter()


# Update profile of currently logged-in user
@router.patch("/me")
def update_user(data: UpdateUserRequest, user_id: int = Depends(require_active_user)):
    payload = data.model_dump()
    payload["user_id"] = user_id
    response = update_user_details(payload)
    return response


@router.post("/tokens")
def customer_join_queue(
    data: JoinQueueRequest,
    user_id: int = Depends(require_active_user)
):
    payload = data.model_dump()
    payload["user_id"] = user_id
    response = join_queue(payload)
    return response


@router.get("/locations", response_model=ShopLocationResponse)
def get_active_shop_locations():
    try:
        return get_active_shop_locations_service()
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch shop locations"
        )
