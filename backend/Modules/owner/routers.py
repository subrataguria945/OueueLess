from fastapi import APIRouter, Depends
from Library.Security.gatekeeper import require_active_user
from .models import GetShops, ShopDetails,PaginatedShopResponse
from .utility import get_shop_details
from Modules.Pagination.schemas import PaginationParams

router = APIRouter()







@router.get("/shops", response_model=PaginatedShopResponse)
def get_shop(
    data: GetShops = Depends(),
    pagination: PaginationParams = Depends(),
    user_id: int = Depends(require_active_user)
):
    return get_shop_details(
        owner_id=data.owner_id,
        user_id=user_id,
        page=pagination.page,
        limit=pagination.limit
    )



# Owner hard-delete route (disabled; soft status update preferred)
# @router.delete("/delete")
# def delete_owner(data: DeleteOwnerRequest, admin_id: int = Depends(require_admin)):
#     payload = {
#         "user_id": data.user_id,
#         "owner_id": data.owner_id,
#         "admin_id": admin_id
#     }   
#     response = delete_own(payload)
#     return response
