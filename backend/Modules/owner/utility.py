from .database import (delete_owner_indb,get_shops_details_from_db)

from Modules.Pagination.utility import create_pagination_meta


# Delete owner from database
def delete_owner(input: dict):
    admin_id = input.get("admin_user_id")
    owner_id = input.get("owner_id")

    response = delete_owner_indb(admin_id, owner_id)

    if response.get("status") == 200:
        return {
            "status": "success",
            "message": response.get("message")
        }
    else:
        return {
            "status": "failed",
            "message": response.get("error")
        }


# Get paginated shop details for an owner
def get_shop_details(
    owner_id: int,
    user_id: int,
    page: int,
    limit: int | None
):
     print("Owner ID:", owner_id)
     print("Logged-in User ID:", user_id)

     offset = 0 if limit is None else (page - 1) * limit

     response = get_shops_details_from_db(
        owner_id=owner_id,
        user_id=user_id,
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
        "message": "Shops fetched successfully",
        "data": response["shops"],
        "pagination": pagination
    }