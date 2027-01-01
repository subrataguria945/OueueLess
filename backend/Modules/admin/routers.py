from fastapi import APIRouter, Depends, Path, Query, HTTPException, status
from Library.Security.gatekeeper import require_admin
from Modules.Pagination.schemas import PaginationParams
from .models import (
    PaginatedShopResponse,
    PaginatedOwnerResponse,
    PaginatedUserResponse,
    AddOwnerRequest,
    UpdateOwner,
    UpdateUser,
    DashboardStats,
    CreateSubscriptionPlanRequest,
    UpdateSubscriptionPlanRequest,
)
from .database import get_dashboard_stats
from .utility import (
    register_owner,
    update_owner as update_own,
    update_user as update_usr,
    get_shops_list,
    get_owners_list,
    get_users_list,
    list_subscription_plans,
    create_subscription_plan,
    update_subscription_plan,
)

router = APIRouter()


@router.get("/shops", response_model=PaginatedShopResponse)
def get_shops(
    pagination: PaginationParams = Depends(),
    admin_id: int = Depends(require_admin),
):
    return get_shops_list(
        admin_id=admin_id,
        page=pagination.page,
        limit=pagination.limit,
    )


# Get list of all users (Admin only)
@router.get("/users", response_model=PaginatedUserResponse)
def get_all_users(
    pagination: PaginationParams = Depends(),
    admin_id: int = Depends(require_admin),
):
    return get_users_list(
        admin_id=admin_id,
        page=pagination.page,
        limit=pagination.limit,
    )


# Get paginated list of all owners with shops (Admin only)
@router.get("/owners", response_model=PaginatedOwnerResponse)
def list_owners(
    pagination: PaginationParams = Depends(),
    admin_id: int = Depends(require_admin),
):
    return get_owners_list(
        admin_id=admin_id,
        page=pagination.page,
        limit=pagination.limit,
    )


# Register a new owner (Admin only)
@router.post("/owners", status_code=status.HTTP_201_CREATED)
def add_owner(data: AddOwnerRequest, admin_id: int = Depends(require_admin)):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    response = register_owner(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to register owner."),
        )
    return response


# Update owner profile details (Admin only)
@router.patch("/owners/{owner_id}")
def update_owner(
    data: UpdateOwner,
    owner_id: int = Path(..., gt=0),
    admin_id: int = Depends(require_admin),
):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    payload["owner_id"] = owner_id
    response = update_own(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to update owner."),
        )
    return response


@router.patch("/users/{user_id}")
def update_user(
    data: UpdateUser,
    user_id: int = Path(..., gt=0),
    admin_id: int = Depends(require_admin),
):
    payload = data.model_dump()
    payload["admin_id"] = admin_id
    payload["user_id"] = user_id
    response = update_usr(payload)
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to update user."),
        )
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


@router.get("/subscription-plans")
def get_subscription_plans_route(
    include_inactive: bool = Query(default=True),
    _: int = Depends(require_admin),
):
    return list_subscription_plans(include_inactive=include_inactive)


@router.post("/subscription-plans", status_code=status.HTTP_201_CREATED)
def create_subscription_plan_route(
    data: CreateSubscriptionPlanRequest,
    _: int = Depends(require_admin),
):
    response = create_subscription_plan(data.model_dump())
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to create subscription plan."),
        )
    return response


@router.patch("/subscription-plans/{plan_id}")
def update_subscription_plan_route(
    data: UpdateSubscriptionPlanRequest,
    plan_id: int = Path(..., gt=0),
    _: int = Depends(require_admin),
):
    response = update_subscription_plan(
        plan_id=plan_id,
        updates=data.model_dump(exclude_unset=True),
    )
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to update subscription plan."),
        )
    return response

