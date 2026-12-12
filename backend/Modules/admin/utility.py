import secrets
from Library.Notification.email import send_owner_invite_email
from Library.Security.JWT import generate_owner_invite_token
from .database import insert_owner_indb , update_owner_indb , update_user_indb , update_owner_status_indb , update_user_status_indb,get_all_owners_details,get_all_users_details, get_all_shop_details
from Modules.Pagination.utility import create_pagination_meta


# Register owner in database and send email invitation token
def register_owner(input: dict):
    admin_id = input.get("admin_id")
    fullname = input.get("fullname")
    email = input.get("email")
    # Generate a secure random temporary password if none provided; owner sets their own via invite email
    password = input.get("password") or secrets.token_urlsafe(24)
    phone = input.get("phone")
    address = input.get("address")
    max_shop_count = input.get("max_shop_count")
    backup_id = input.get("backup_id")

    response = insert_owner_indb(admin_id, fullname, email, password, phone,address, max_shop_count, backup_id)
    if response.get("status") == 200:
        invite_token = generate_owner_invite_token(email, response.get("data").get("user_id"))
        send_owner_invite_email(fullname, email, invite_token)
        return {
            "status" : "success",
            "message": response.get("message"),
            "data": response.get("data")
        }
    else:
        return {
            "status" : "failed",
            "status_code": response.get("status", 400),
            "message" : response.get("error")
        }


# Update owner profile and business limits
def update_owner(input:dict):
    admin_id = input.get("admin_id")
    owner_id = input.get("owner_id")
    fullname = input.get("fullname")
    email = input.get("email")
    phone = input.get("phone")
    address = input.get("address")
    max_shop_count = input.get("max_shop_count")
    backup_id = input.get("backup_id")
    status = input.get("status")

    response = update_owner_indb(admin_id ,owner_id, fullname, email, phone, address, max_shop_count, backup_id, status)
    if response.get("status") == 200:
        return {
            "status" : "success",
            "message": response.get("message"),
            "data": response.get("data")
        }
    else:
        return {
            "status" : "failed",
            "status_code": response.get("status", 400),
            "message" : response.get("error")
        } 

# Update user profile and business limits
def update_user(input:dict):
    admin_id = input.get("admin_id")
    user_id = input.get("user_id")
    fullname = input.get("fullname")
    email = input.get("email")
    phone = input.get("phone")
    address = input.get("address")
    status = input.get("status")

    response = update_user_indb(admin_id ,user_id, fullname, email, phone, address , status)
    if response.get("status") == 200:
        return {
            "status" : "success",
            "message": response.get("message"),
            "data": response.get("data")
        }
    else:
        return {
            "status" : "failed",
            "status_code": response.get("status", 400),
            "message" : response.get("error")
        }

# Update owner active/inactive status
def update_owner_status(input: dict):
    admin_id = input.get("admin_id")
    owner_id = input.get("owner_id")
    new_status = input.get("new_status")

    response = update_owner_status_indb(admin_id, owner_id, new_status)
    if response.get("status") == 200:
        return {
            "status" : "success",
            "message": response.get("message")
        }
    else:
        return {
            "status" : "failed",
            "status_code": response.get("status", 400),
            "message" : response.get("error")
        }

def update_user_status(input : dict):
    admin_id = input.get("admin_id")
    user_id = input.get("user_id")
    new_status = input.get("new_status")
    response = update_user_status_indb(admin_id, user_id, new_status)
    if response.get("status") == 200:
        return {
            "status" : "success",
            "message": response.get("message")
        }
    else:
        return {
            "status" : "failed",
            "status_code": response.get("status", 400),
            "message" : response.get("error")
        }


def get_shops_list(admin_id: int, page: int, limit: int | None):

    offset = 0 if limit is None else (page - 1) * limit

    response = get_all_shop_details(
        admin_id,
        limit,
        offset
    )

    total_records = response["total_records"]

    pagination = create_pagination_meta(
        page=page,
        limit=limit,
        total_records=total_records
    )

    return {
        "status": "success",
        "message": "Shops fetched successfully",
        "data": response["shops"],
        "pagination": pagination
    }


def get_owners_list(admin_id: int, page: int, limit: int | None):
    response = get_all_owners_details(
        admin_id,
        limit,
        0 if limit is None else (page - 1) * limit
    )

    total_records = response["total_records"]

    pagination = create_pagination_meta(
        page=page,
        limit=limit,
        total_records=total_records
    )

    return {
        "status": "success",
        "message": "Owners fetched successfully",
        "data": response["owners"],
        "pagination": pagination
    }

def get_users_list(admin_id: int, page: int, limit: int | None):

    offset = 0 if limit is None else (page - 1) * limit

    response = get_all_users_details(
        admin_id=admin_id,
        limit=limit,
        offset=offset
    )

    total_records = response["total_records"]

    pagination = create_pagination_meta(
        page=page,
        limit=limit,
        total_records=total_records
    )

    return {
        "status": "success",
        "message": "Users fetched successfully",
        "owners": response["owners"],
        "users": response["users"],
        "pagination": pagination
    }