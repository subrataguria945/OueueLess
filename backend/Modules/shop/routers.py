from datetime import date
from fastapi import APIRouter, BackgroundTasks, Body, Path, Depends, HTTPException, status, Query

from Library.Notification.tasks import (
    notify_counter_assigned,
    notify_salary_paid,
    notify_service_completed,
    notify_shop_created,
    notify_shop_deactivated,
    notify_staff_welcome,
    notify_ticket_cancelled,
    notify_token_called,
    notify_token_status_changed,
)
from Library.Security.gatekeeper import require_active_user
from Modules.payment.database import attach_payment_info_to_tokens
from .database import (
    attach_advance_percent_to_shops,
    set_shop_advance_percent_indb,
)
from Modules.subscription.guards import (
    check_combo_access,
    check_daily_token_limit,
    check_staff_limit,
)
from .models import (
    CreateShopRequest,
    UpdateShopRequest,
    UpdateCounterRequest,
    CallNextTokenRequest,
    ManageTokenRequest,
    WalkinTokenRequest,
    CreateServiceRequest,
    UpdateServiceRequest,
    CreateCounterRequest,
    AddStaffRequest,
    UpdateStaffRequest,
    CreateSalaryRequest,
    UpdateSalaryRequest,
    CreateComboRequest,
    UpdateComboRequest,
    CloudinarySignatureRequest,
)
from .utility import (
    create_shop,
    delete_shop,
    update_shop,
    get_active_shops,
    get_shop_by_id,
    search_open_shops,
    get_tokens_by_shop_id,
    get_counters_by_shop_id,
    update_counter_assignment,
    call_next_token,
    manage_shop_token,
    issue_walkin_token,
    add_shop_service,
    update_shop_service,
    add_shop_counter,
    add_shop_staff,
    get_shop_staff,
    update_shop_staff,
    get_shop_services,
    add_shop_combo,
    get_shop_combos,
    update_shop_combo,
    generate_cloudinary_signature,
    get_shop_slots,
    get_shop_public_staff,
    get_nearby_shops,
)

router = APIRouter()


#create shop route---------------------------
@router.post("", status_code=status.HTTP_201_CREATED)
def create_shop_route(
    data: CreateShopRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_active_user),
):
    result = create_shop(user_id, data.model_dump())

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An active owner account is required to create a shop.",
        )

    if result["status_code"] == 1:
        if data.advance_percent:
            set_shop_advance_percent_indb(result["shop_id"], data.advance_percent)
        background_tasks.add_task(notify_shop_created, result["shop_id"], user_id)
        return {
            "status": "success",
            "shop_id": result["shop_id"],
            "advance_percent": data.advance_percent,
            "message": result["message"],
        }

    if result["status_code"] == 0:
        message = result["message"]

        if message in {
            "Maximum shop creation limit reached.",
            "A shop with this name already exists for this owner.",
            "Duplicate record detected. Shop creation rejected.",
        }:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=message,
            )

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message,
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Shop creation failed due to a database error.",
    )


@router.patch("/{shop_id}")
def update_shop_route(
    data: UpdateShopRequest,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    result = update_shop(user_id, shop_id, data.model_dump())

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An active owner account is required to update a shop.",
        )

    if result["status_code"] == 1:
        if data.advance_percent is not None:
            set_shop_advance_percent_indb(shop_id, data.advance_percent)
        return {
            "status": "success",
            "message": result["message"],
        }

    if result["status_code"] == 0:
        message = result["message"]

        if message == "Shop does not exist or does not belong to this owner.":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=message,
            )

        if (
            "already exists" in message
            or "Duplicate record detected" in message
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=message,
            )

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message,
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Shop update failed due to a database error.",
    )


# Deactivate shop route
@router.delete("/{shop_id}")
def delete_shop_route(
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    result = delete_shop(user_id, shop_id)

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An active owner account is required to deactivate a shop.",
        )

    if result["status_code"] == 1:
        background_tasks.add_task(notify_shop_deactivated, shop_id, user_id)
        return {
            "status": "success",
            "message": result["message"],
        }

    if result["status_code"] == 0:
        message = result["message"]

        if message == "Shop does not exist or does not belong to this owner.":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=message,
            )

        if message == "Shop is already inactive.":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=message,
            )

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message,
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Shop deactivation failed due to a database error.",
    )

@router.get("/activeshops-by-pincode")
def get_active_shops_route(
    pincode: str = Query(
        ...,
        min_length=6,
        max_length=6,
        pattern=r"^\d{6}$",
        description="6-digit Indian pincode",
    ),
):
    result = get_active_shops(pincode)

    status_code = result["status_code"]
    message = result["message"]

    if status_code == 1:
        return {
            "status": "success",
            "message": message,
            "shops": result["shops"],
        }

    if status_code == 0:
        if message == "Pincode is required.":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=message,
            )

        if message == "Invalid pincode. Enter a valid 6-digit pincode.":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=message,
            )

        if message == "Invalid shop status detected. Inactive shops cannot have an open queue.":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=message,
            )

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=message,
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=message or "Unable to retrieve active shops.",
    )

@router.get("/search")
def search_open_shops_route(
    location: str | None = Query(default=None, max_length=120),
    search: str | None = Query(default=None, max_length=120),
):
    shops = search_open_shops(location, search)
    return {"status": "success", "shops": shops}


@router.get("/nearby")
def get_nearby_shops_route(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    radius_km: float | None = Query(default=None, gt=0),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    response = get_nearby_shops(
        latitude=latitude,
        longitude=longitude,
        radius_km=radius_km,
        search=search,
        limit=limit,
        offset=offset,
    )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to fetch nearby shops."),
        )

    if isinstance(response.get("data"), list):
        attach_advance_percent_to_shops(response["data"])

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


# Get shop details by id
@router.get("/{shop_id}")
def get_shop_by_id_route(shop_id: int = Path(..., gt=0)):
    response = get_shop_by_id(shop_id)

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Shop not found")
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request")
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error")
        )

    if isinstance(response.get("data"), dict):
        attach_advance_percent_to_shops([response["data"]])

    return response


@router.post("/{shop_id}/tokens", status_code=status.HTTP_201_CREATED)
def issue_walkin_token_route(
    data: WalkinTokenRequest,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    allowed, reason = check_daily_token_limit(shop_id)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)

    response = issue_walkin_token(
        user_id=user_id,
        shop_id=shop_id,
        service_id=data.service_id,
        guest_name=data.guest_name,
        guest_phone=data.guest_phone,
        is_priority=data.is_priority,
        combo_id=data.combo_id,
    )

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Shop or service not found"),
        )
    if response.get("status") == 409:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=response.get("message", "Conflict"),
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request"),
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error"),
        )

    return response


@router.get("/{shop_id}/tokens")
def get_tokens_by_shop_id_route(
    shop_id: int = Path(..., gt=0),
    from_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    to_date: date | None = Query(default=None, description="End date (YYYY-MM-DD)"),
    user_id: int = Depends(require_active_user),
):
    response = get_tokens_by_shop_id(shop_id, user_id, from_date, to_date)

    if response.get("status") == 403:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=response.get("message", "Forbidden"),
        )
    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Shop not found"),
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request"),
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error"),
        )

    tokens_data = response.get("data")
    if isinstance(tokens_data, list):
        attach_payment_info_to_tokens(tokens_data)
    elif isinstance(tokens_data, dict):
        if isinstance(tokens_data.get("tokens"), list):
            attach_payment_info_to_tokens(tokens_data["tokens"])
        elif isinstance(tokens_data.get("data"), list):
            attach_payment_info_to_tokens(tokens_data["data"])

    return response

@router.get("/{shop_id}/counters")
def get_counters_by_shop_id_route(shop_id: int = Path(..., gt=0), user_id: int = Depends(require_active_user)):
    response = get_counters_by_shop_id(shop_id, user_id)

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Shop not found")
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request")
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error")
        )

    return response


@router.patch("/{shop_id}/counters/{counter_id}")
def update_counter_assignment_route(
    data: UpdateCounterRequest,
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    counter_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    response = update_counter_assignment(
        user_id=user_id,
        shop_id=shop_id,
        counter_id=counter_id,
        action=data.action,
        staff_id=data.staff_id,
    )

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Counter not found"),
        )
    if response.get("status") == 409:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=response.get("message", "Counter is already occupied"),
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request"),
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error"),
        )

    if data.action in ("JOIN", "ASSIGN", "OPEN"):
        background_tasks.add_task(notify_counter_assigned, shop_id, counter_id)

    return response


@router.post("/{shop_id}/tokens/call-next")
def call_next_token_route(
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    data: CallNextTokenRequest | None = Body(default=None),
    user_id: int = Depends(require_active_user),
):
    counter_id = data.counter_id if data else None
    response = call_next_token(
        user_id=user_id,
        shop_id=shop_id,
        counter_id=counter_id,
    )

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Shop or counter not found"),
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request"),
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error"),
        )

    res_data = response.get("data") or {}
    if res_data.get("has_next"):
        called_token_id = (res_data.get("token") or {}).get("token_id") or res_data.get("token_id")
        if isinstance(res_data.get("token"), dict):
            attach_payment_info_to_tokens([res_data["token"]])
        elif res_data.get("token_id"):
            attach_payment_info_to_tokens([res_data])
        if called_token_id:
            background_tasks.add_task(notify_token_called, called_token_id)

    return response


@router.patch("/{shop_id}/tokens/{token_id}")
def manage_shop_token_route(
    data: ManageTokenRequest,
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    token_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    response = manage_shop_token(
        user_id=user_id,
        shop_id=shop_id,
        token_id=token_id,
        action=data.action,
        counter_id=data.counter_id,
    )

    if response.get("status") == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=response.get("message", "Token or shop not found"),
        )
    if response.get("status") == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=response.get("message", "Bad request"),
        )
    if response.get("status") != 200:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Internal server error"),
        )

    if data.action == "CANCEL":
        background_tasks.add_task(notify_ticket_cancelled, token_id, "shop")
    elif data.action == "COMPLETE":
        background_tasks.add_task(notify_service_completed, token_id)
    else:
        background_tasks.add_task(notify_token_status_changed, token_id, data.action)

    return response


@router.post("/{shop_id}/services", status_code=status.HTTP_201_CREATED)
def add_shop_service_route(
    data: CreateServiceRequest,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    payload = data.model_dump()
    response = add_shop_service(
        user_id=user_id,
        shop_id=shop_id,
        service_name=data.service_name,
        estimated_time_min=data.estimated_time_min,
        price=data.price,
        description=data.description,
        media=payload.get("media", []),
    )

    if response.get("status") == 403:
        raise HTTPException(status_code=403, detail=response["message"])

    if response.get("status") == 404:
        raise HTTPException(status_code=404, detail=response["message"])

    if response.get("status") == 409:
        raise HTTPException(status_code=409, detail=response["message"])

    if response.get("status") == 400:
        raise HTTPException(status_code=400, detail=response["message"])

    if response.get("status") != 201:
        raise HTTPException(status_code=500, detail=response["message"])

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.patch("/{shop_id}/services/{service_id}")
def update_shop_service_route(
    data: UpdateServiceRequest,
    shop_id: int = Path(..., gt=0),
    service_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    payload = data.model_dump()
    response = update_shop_service(
        user_id=user_id,
        shop_id=shop_id,
        service_id=service_id,
        service_name=data.service_name,
        estimated_time_min=data.estimated_time_min,
        price=data.price,
        is_active=data.is_active,
        description=data.description,
        media=payload.get("media"),
    )

    if response.get("status") == 403:
        raise HTTPException(status_code=403, detail=response["message"])

    if response.get("status") == 404:
        raise HTTPException(status_code=404, detail=response["message"])

    if response.get("status") == 409:
        raise HTTPException(status_code=409, detail=response["message"])

    if response.get("status") == 400:
        raise HTTPException(status_code=400, detail=response["message"])

    if response.get("status") != 200:
        raise HTTPException(status_code=500, detail=response["message"])

    return {
        "status": "success",
        "message": response["message"],
    }


@router.post("/{shop_id}/counters", status_code=status.HTTP_201_CREATED)
def add_shop_counter_route(
    data: CreateCounterRequest,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    response = add_shop_counter(
        user_id=user_id,
        shop_id=shop_id,
        counter_name=data.counter_name,
        counter_status=data.status,
        current_staff_id=data.current_staff_id,
    )

    if response.get("status") in {400, 403, 404, 409}:
        raise HTTPException(
            status_code=response["status"],
            detail=response["message"],
        )

    if response.get("status") != 201:
        raise HTTPException(
            status_code=500,
            detail=response.get("message", "Unable to create counter."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.post("/{shop_id}/staff", status_code=status.HTTP_201_CREATED)
def add_shop_staff_route(
    data: AddStaffRequest,
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    owner_user_id: int = Depends(require_active_user),
):
    allowed, reason = check_staff_limit(shop_id)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)

    response = add_shop_staff(
        owner_user_id=owner_user_id,
        shop_id=shop_id,
        fullname=data.fullname,
        email=data.email,
        password=data.password,
        phone=data.phone,
        address=data.address,
        role_id=data.role_id,
        salary=data.salary,
        profile_image=data.profile_image,
        bio=data.bio,
        specialty=data.specialty,
        experience_years=data.experience_years,
    )

    if response.get("status") != 201:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail={
                "error": response.get("error"),
                "message": response.get("message"),
            },
        )

    staff_data = response.get("data") or {}
    background_tasks.add_task(
        notify_staff_welcome,
        shop_id,
        str(data.email),
        data.fullname,
        data.role_id,
        staff_data.get("user_id"),
    )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.get("/{shop_id}/staff")
def get_shop_staff_route(
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    response = get_shop_staff(user_id=user_id, shop_id=shop_id)

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to fetch shop staff."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.patch("/{shop_id}/staff/{staff_id}")
def update_shop_staff_route(
    data: UpdateStaffRequest,
    shop_id: int = Path(..., gt=0),
    staff_id: int = Path(..., gt=0),
    owner_user_id: int = Depends(require_active_user),
):
    response = update_shop_staff(
        owner_user_id=owner_user_id,
        shop_id=shop_id,
        staff_id=staff_id,
        role_id=data.role_id,
        salary=data.salary,
        is_active=data.is_active,
        bio=data.bio,
        specialty=data.specialty,
        experience_years=data.experience_years,
    )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to update staff."),
        )

    return {
        "status": "success",
        "message": response["message"],
    }


@router.get("/{shop_id}/services")
def get_shop_services_route(
    shop_id: int = Path(..., gt=0),
    include_inactive: bool = Query(default=False),
):
    response = get_shop_services(
        shop_id=shop_id,
        include_inactive=include_inactive,
    )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to fetch shop services."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.post("/{shop_id}/combos", status_code=status.HTTP_201_CREATED)
def add_shop_combo_route(
    data: CreateComboRequest,
    shop_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    allowed, reason = check_combo_access(shop_id)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)

    response = add_shop_combo(
        user_id=user_id,
        shop_id=shop_id,
        data=data.model_dump(),
    )

    if response.get("status") in {400, 403, 404, 409}:
        raise HTTPException(
            status_code=response["status"],
            detail=response["message"],
        )

    if response.get("status") != 201:
        raise HTTPException(
            status_code=500,
            detail=response.get("message", "Unable to create combo offer."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.get("/{shop_id}/combos")
def get_shop_combos_route(
    shop_id: int = Path(..., gt=0),
    include_inactive: bool = Query(default=False),
):
    response = get_shop_combos(
        shop_id=shop_id,
        include_inactive=include_inactive,
    )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to fetch shop combos."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.patch("/{shop_id}/combos/{combo_id}")
def update_shop_combo_route(
    data: UpdateComboRequest,
    shop_id: int = Path(..., gt=0),
    combo_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    response = update_shop_combo(
        user_id=user_id,
        shop_id=shop_id,
        combo_id=combo_id,
        data=data.model_dump(),
    )

    if response.get("status") in {400, 403, 404, 409}:
        raise HTTPException(
            status_code=response["status"],
            detail=response["message"],
        )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=500,
            detail=response.get("message", "Unable to update combo offer."),
        )

    return {
        "status": "success",
        "message": response["message"],
    }


@router.post("/{shop_id}/media/signature")
def get_cloudinary_signature_route(
    shop_id: int = Path(..., gt=0),
    data: CloudinarySignatureRequest | None = Body(default=None),
    user_id: int = Depends(require_active_user),
):
    suffix = data.folder_suffix if data else "combos"
    response = generate_cloudinary_signature(
        user_id=user_id,
        shop_id=shop_id,
        folder_suffix=suffix,
    )

    if response.get("status") in {403, 404}:
        raise HTTPException(
            status_code=response["status"],
            detail=response["message"],
        )

    if response.get("status") != 200:
        raise HTTPException(
            status_code=500,
            detail=response.get("message", "Unable to generate upload signature."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.get("/{shop_id}/slots")
def get_shop_slots_route(
    shop_id: int = Path(..., gt=0),
    service_id: int = Query(..., gt=0),
    booking_date: date = Query(..., alias="date"),
    counter_id: int | None = Query(default=None, gt=0),
):
    result = get_shop_slots(shop_id, service_id, booking_date, counter_id)
    status_code = result["status_code"]
    message = result["message"]

    if status_code == 1:
        return {
            "status": "success",
            "message": message,
            "slots": result["slots"],
        }

    if status_code == 0:
        if message == "Shop not found.":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=message,
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message,
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=message or "Unable to retrieve shop slots.",
    )


@router.get("/{shop_id}/staff/public")
def get_shop_public_staff_route(
    shop_id: int = Path(..., gt=0),
):
    response = get_shop_public_staff(shop_id=shop_id)

    if response.get("status") != 200:
        raise HTTPException(
            status_code=response.get("status", 500),
            detail=response.get("message", "Unable to fetch shop staff."),
        )

    return {
        "status": "success",
        "message": response["message"],
        "data": response["data"],
    }


@router.get("/{shop_id}/payments")
def get_shop_payments_route(
    shop_id: int = Path(..., gt=0),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    user_id: int = Depends(require_active_user),
):
    from Modules.admin.utility import get_admin_payments_list
    from Modules.payment.database import user_can_view_shop_payments_indb

    if not user_can_view_shop_payments_indb(user_id=user_id, shop_id=shop_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to view payments for this shop.",
        )

    return get_admin_payments_list(
        page=page,
        limit=limit,
        status=status_filter,
        shop_id=shop_id,
        search=search,
    )


@router.get("/{shop_id}/staff/salaries")
def get_shop_staff_salaries_route(
    shop_id: int = Path(..., gt=0),
    month: str = Query(..., pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$"),
    user_id: int = Depends(require_active_user),
):
    from .salary import get_shop_staff_salaries, user_can_manage_shop_salaries

    if not user_can_manage_shop_salaries(user_id=user_id, shop_id=shop_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the shop owner or admin can view staff salaries.",
        )

    return get_shop_staff_salaries(shop_id=shop_id, salary_month=month)


@router.post("/{shop_id}/staff/{staff_id}/salaries", status_code=status.HTTP_201_CREATED)
def create_staff_salary_route(
    data: CreateSalaryRequest,
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    staff_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    from .salary import create_staff_salary_record, user_can_manage_shop_salaries

    if not user_can_manage_shop_salaries(user_id=user_id, shop_id=shop_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the shop owner or admin can record staff salaries.",
        )

    response = create_staff_salary_record(
        shop_id=shop_id,
        staff_id=staff_id,
        paid_by_user_id=user_id,
        data=data.model_dump(),
    )
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to create salary record."),
        )

    sal = response["data"]
    if sal.get("status") == "PAID" and sal.get("staff_user_id"):
        background_tasks.add_task(
            notify_salary_paid,
            sal["staff_user_id"],
            sal.get("shop_name", "Shop"),
            sal["salary_month"],
            sal["net_amount"],
        )
    return response


@router.patch("/{shop_id}/staff/salaries/{salary_payment_id}")
def update_staff_salary_route(
    data: UpdateSalaryRequest,
    background_tasks: BackgroundTasks,
    shop_id: int = Path(..., gt=0),
    salary_payment_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    from .salary import update_staff_salary_record, user_can_manage_shop_salaries

    if not user_can_manage_shop_salaries(user_id=user_id, shop_id=shop_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the shop owner or admin can update staff salaries.",
        )

    response = update_staff_salary_record(
        shop_id=shop_id,
        salary_payment_id=salary_payment_id,
        paid_by_user_id=user_id,
        updates=data.model_dump(exclude_unset=True),
    )
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to update salary record."),
        )

    sal = response["data"]
    if sal.get("newly_paid") and sal.get("staff_user_id"):
        background_tasks.add_task(
            notify_salary_paid,
            sal["staff_user_id"],
            sal.get("shop_name", "Shop"),
            sal["salary_month"],
            sal["net_amount"],
        )
    return response