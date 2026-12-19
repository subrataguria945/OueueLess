import hashlib
import os
import time
from .database import (
    create_shop_for_owner,
    update_shop_for_owner,
    delete_shop_for_owner,
    get_active_shops_by_pincode,
    get_shop_by_id_indb,
    get_open_shops,
    get_tokens_by_shop_id_indb,
    get_counters_by_shop_id_indb,
    update_counter_assignment_indb,
    call_next_token_indb,
    manage_shop_token_indb,
    issue_walkin_token_indb,
    add_shop_service_indb,
    update_shop_service_indb,
    add_shop_counter_indb,
    add_shop_staff_indb,
    get_shop_staff_indb,
    update_shop_staff_indb,
    get_shop_services_indb,
    add_shop_combo_indb,
    get_shop_combos_indb,
    update_shop_combo_indb,
    verify_shop_owner_indb,
    get_shop_slots_from_db,
    get_shop_public_staff_indb,
    get_nearby_shops_indb,
)


# Utility functions for create shop operations for a specific owner
def create_shop(user_id: int, data: dict):
    return create_shop_for_owner(user_id, data)


def update_shop(user_id: int, shop_id: int, data: dict):
    return update_shop_for_owner(user_id, shop_id, data)


def delete_shop(user_id: int, shop_id: int):
    return delete_shop_for_owner(user_id, shop_id)


def get_active_shops(pincode: str):
    return get_active_shops_by_pincode(pincode)


# Retrieve shop details by shop_id
def get_shop_by_id(shop_id: int):
    return get_shop_by_id_indb(shop_id)


def search_open_shops(location: str | None, search: str | None):
    return get_open_shops(location, search)

def get_tokens_by_shop_id(shop_id: int, user_id: int, from_date: str | None, to_date: str | None):
    return get_tokens_by_shop_id_indb(shop_id, user_id, from_date, to_date)

def get_counters_by_shop_id(shop_id: int, user_id: int):
    return get_counters_by_shop_id_indb(shop_id, user_id)


def update_counter_assignment(
    user_id: int,
    shop_id: int,
    counter_id: int,
    action: str,
    staff_id: int | None = None,
):
    return update_counter_assignment_indb(
        user_id, shop_id, counter_id, action, staff_id
    )


def call_next_token(
    user_id: int,
    shop_id: int,
    counter_id: int | None = None,
):
    return call_next_token_indb(user_id, shop_id, counter_id)


def manage_shop_token(
    user_id: int,
    shop_id: int,
    token_id: int,
    action: str,
    counter_id: int | None = None,
):
    return manage_shop_token_indb(
        user_id, shop_id, token_id, action, counter_id
    )


def issue_walkin_token(
    user_id: int,
    shop_id: int,
    service_id: int | None,
    guest_name: str,
    guest_phone: str | None = None,
    is_priority: bool = False,
    combo_id: int | None = None,
):
    return issue_walkin_token_indb(
        user_id, shop_id, service_id, guest_name, guest_phone, is_priority, combo_id
    )


def add_shop_service(
    user_id: int,
    shop_id: int,
    service_name: str,
    estimated_time_min: int,
    price: float,
    description: str | None = None,
    media: list[dict] | None = None,
):
    return add_shop_service_indb(
        user_id,
        shop_id,
        service_name,
        estimated_time_min,
        price,
        description,
        media,
    )


def update_shop_service(
    user_id: int,
    shop_id: int,
    service_id: int,
    service_name: str | None = None,
    estimated_time_min: int | None = None,
    price=None,
    is_active: bool | None = None,
    description: str | None = None,
    media: list[dict] | None = None,
):
    return update_shop_service_indb(
        user_id,
        shop_id,
        service_id,
        service_name,
        estimated_time_min,
        price,
        is_active,
        description,
        media,
    )


def add_shop_counter(
    user_id: int,
    shop_id: int,
    counter_name: str,
    counter_status: str = "CLOSED",
    current_staff_id: int | None = None,
):
    return add_shop_counter_indb(
        user_id,
        shop_id,
        counter_name,
        counter_status,
        current_staff_id,
    )


def add_shop_staff(
    owner_user_id: int,
    shop_id: int,
    fullname: str,
    email: str,
    password: str,
    phone: str | None,
    address: str | None,
    role_id: int,
    salary,
    profile_image: str | None = None,
    bio: str | None = None,
    specialty: str | None = None,
    experience_years: int | None = None,
):
    return add_shop_staff_indb(
        owner_user_id,
        shop_id,
        fullname,
        email,
        password,
        phone,
        address,
        role_id,
        salary,
        profile_image,
        bio,
        specialty,
        experience_years,
    )


def get_shop_staff(user_id: int, shop_id: int):
    return get_shop_staff_indb(user_id, shop_id)


def update_shop_staff(
    owner_user_id: int,
    shop_id: int,
    staff_id: int,
    role_id: int | None = None,
    salary=None,
    is_active: bool | None = None,
    bio: str | None = None,
    specialty: str | None = None,
    experience_years: int | None = None,
):
    return update_shop_staff_indb(
        owner_user_id,
        shop_id,
        staff_id,
        role_id,
        salary,
        is_active,
        bio,
        specialty,
        experience_years,
    )


def get_shop_services(shop_id: int, include_inactive: bool = False):
    return get_shop_services_indb(shop_id, include_inactive)


def add_shop_combo(user_id: int, shop_id: int, data: dict):
    return add_shop_combo_indb(user_id, shop_id, data)


def get_shop_combos(shop_id: int, include_inactive: bool = False):
    return get_shop_combos_indb(shop_id, include_inactive)


def update_shop_combo(user_id: int, shop_id: int, combo_id: int, data: dict):
    return update_shop_combo_indb(user_id, shop_id, combo_id, data)


def generate_cloudinary_signature(user_id: int, shop_id: int, folder_suffix: str | None = "combos"):
    auth_check = verify_shop_owner_indb(user_id, shop_id)
    if auth_check.get("status") != 200:
        return auth_check

    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")

    if not cloud_name or not api_key or not api_secret:
        return {
            "status": 500,
            "message": "Cloudinary credentials are not configured on the server.",
        }

    owner_id = auth_check["owner_id"]
    timestamp = int(time.time())
    suffix = (folder_suffix or "combos").strip("/")
    folder = f"queueless/owners/{owner_id}/shops/{shop_id}/{suffix}"

    params_to_sign = f"folder={folder}&timestamp={timestamp}{api_secret}"
    signature = hashlib.sha1(params_to_sign.encode("utf-8")).hexdigest()

    return {
        "status": 200,
        "message": "Cloudinary upload signature generated.",
        "data": {
            "signature": signature,
            "timestamp": timestamp,
            "api_key": api_key,
            "cloud_name": cloud_name,
            "folder": folder,
        },
    }


def get_shop_slots(
    shop_id: int,
    service_id: int,
    booking_date,
    counter_id: int | None = None,
):
    return get_shop_slots_from_db(shop_id, service_id, booking_date, counter_id)


def get_shop_public_staff(shop_id: int):
    return get_shop_public_staff_indb(shop_id)


def get_nearby_shops(
    latitude: float,
    longitude: float,
    radius_km: float | None = None,
    search: str | None = None,
    limit: int = 20,
    offset: int = 0,
):
    return get_nearby_shops_indb(
        latitude=latitude,
        longitude=longitude,
        radius_km=radius_km,
        search=search,
        limit=limit,
        offset=offset,
    )