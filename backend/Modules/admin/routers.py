from fastapi import APIRouter, Depends , Path , HTTPException, status
from Library.Security.gatekeeper import require_admin
from .models import (
    ShopDetails,
    AllUserDetailsResponse,
    OwnerDetail,
    AddOwnerRequest,
    UpdateOwner,
    UpdateUser,
    DashboardStats
)
from .database import (
    get_all_shop_details,
    get_all_users_details,
    get_all_owners_details,
    get_dashboard_stats
)
from .utility import (
    register_owner,
    update_owner as update_own,
    update_user as update_usr,
)

router = APIRouter()


@router.get("/shops", response_model=list[ShopDetails])
def get_shops(admin_id: int = Depends(require_admin)):
    return get_all_shop_details(admin_id)


# Get list of all users (Admin only)
@router.get("/users", response_model=AllUserDetailsResponse)
def get_all_users(admin_id: int = Depends(require_admin)):
    response = get_all_users_details(admin_id)
    return response


# Get list of all owners with shops (Admin only)
@router.get("/owners", response_model=list[OwnerDetail])
def list_owners(admin_id: int = Depends(require_admin)):
    return get_all_owners_details(admin_id)


# Register a new owner (Admin only)
@router.post("/owners")
def add_owner(data: AddOwnerRequest, admin_id: int = Depends(require_admin)):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    response = register_owner(payload)
    return response


# Update owner profile details (Admin only)
@router.patch("/owners/{owner_id}")
def update_owner(data: UpdateOwner, owner_id : int = Path(...,gt=0), admin_id: int = Depends(require_admin)):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    payload["owner_id"] = owner_id
    response = update_own(payload)
    return response


@router.patch("/users/{user_id}")
def update_user(data: UpdateUser, user_id: int = Path(...,gt=0), admin_id: int = Depends(require_admin)):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    payload["user_id"] = user_id
    response = update_usr(payload)
    return response

@router.get("/stats", response_model=DashboardStats)
def read_dashboard_stats(_: int = Depends(require_admin)):
    stats = get_dashboard_stats()

    if stats is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dashboard stats not found.",
        )

    return stats



