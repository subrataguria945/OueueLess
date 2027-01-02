from Modules.payment.database import attach_payment_info_to_tokens
from .database import (
    update_user_indb,
    join_queue_indb,
    fetch_active_shop_locations,
    get_user_tokens_indb,
    cancel_user_token_indb,
    get_user_profile_indb,
    get_user_token_by_id_indb,
)


# Process user profile update
def update_user(input: dict):
    user_id = input.get("user_id")
    fullname = input.get("fullname")
    phone = input.get("phone")
    profile_image = input.get("profile_image")
    address = input.get("address")
    response = update_user_indb(user_id, fullname, phone, profile_image, address)
    if response.get("status") == 200:
        return {
            "status": "success",
            "message": response.get("message")
        }
    else:
        return {
            "status": "failed",
            "status_code": response.get("status", 400),
            "message": response.get("error")
        }


# Process customer join queue request
def join_queue(input: dict):
    response = join_queue_indb(
        user_id=input.get("user_id"),
        shop_id=input.get("shop_id"),
        service_id=input.get("service_id"),
        combo_id=input.get("combo_id"),
        booking_mode_id=input.get("booking_mode_id", 1),
        counter_id=input.get("counter_id"),
        booking_date=input.get("booking_date"),
        slot_start_time=input.get("slot_start_time"),
        notes=input.get("notes"),
        preferred_staff_id=input.get("preferred_staff_id"),
    )

    if response.get("status") == 200:
        return {
            "status": "success",
            "message": response.get("message"),
            "data": {
                "token_id": response.get("token_id"),
                "token_number": response.get("token_number"),
                "token_str": response.get("token_str"),
                "counter_id": response.get("counter_id"),
                "slot_start_time": response.get("slot_start_time"),
                "slot_end_time": response.get("slot_end_time"),
                "queue_position": response.get("queue_position"),
                "estimated_wait_minutes": response.get("estimated_wait_minutes"),
            },
        }

    return {
        "status": "failed",
        "status_code": response.get("status", 400),
        "error": response.get("error"),
        "message": response.get("message"),
    }


def get_active_shop_locations_service():
    locations = fetch_active_shop_locations()

    return {
        "status": "success",
        "message": (
            "Active shop locations fetched successfully"
            if locations
            else "No active shop locations found"
        ),
        "data": locations
    }


def get_user_tokens(input: dict):
    response = get_user_tokens_indb(
        input["user_id"],
        input.get("status"),
        input["limit"],
        input.get("cursor_group"),
        input.get("cursor_date"),
        input.get("cursor_token_number"),
        input.get("cursor_issue_time"),
        input.get("cursor_token_id"),
    )

    if response.get("status") != 200:
        return {
            "status": "failed",
            "status_code": response.get("status", 500),
            "error": response.get("error"),
        }

    rows = response["data"]

    if not rows:
        return {
            "status": "success",
            "data": {
                "tokens": [],
                "pagination": {
                    "has_more": False,
                    "next_cursor": None,
                },
            },
        }

    attach_payment_info_to_tokens(rows)
    last = rows[-1]
    next_cursor = None

    if last["has_more"]:
        next_cursor = {
            "cursor_group": last["next_cursor_group"],
            "cursor_date": last["next_cursor_date"],
            "cursor_token_number": last["next_cursor_token_number"],
            "cursor_issue_time": last["next_cursor_issue_time"],
            "cursor_token_id": last["next_cursor_token_id"],
        }

    return {
        "status": "success",
        "data": {
            "tokens": rows,
            "pagination": {
                "has_more": last["has_more"],
                "next_cursor": next_cursor,
            },
        },
    }


def cancel_user_token(input: dict):
    response = cancel_user_token_indb(
        input["user_id"],
        input["token_id"],
    )

    if response.get("status") == 200:
        return {
            "status": "success",
            "message": response.get("message"),
        }

    return {
        "status": "failed",
        "status_code": response.get("status", 400),
        "error": response.get("error"),
        "message": response.get("message"),
    }


def get_user_profile(user_id: int):
    profile = get_user_profile_indb(user_id)
    if profile is None:
        return None
    return {
        "status": "success",
        "data": profile,
    }


def get_user_token_by_id(user_id: int, token_id: int):
    response = get_user_token_by_id_indb(user_id, token_id)
    if response.get("status") == 200:
        token_data = response["data"]
        if isinstance(token_data, dict):
            attach_payment_info_to_tokens([token_data])
        return {
            "status": "success",
            "data": token_data,
        }
    return {
        "status": "failed",
        "status_code": response.get("status", 404),
        "error": response.get("error"),
        "message": response.get("message"),
    }
