from math import ceil
from Modules.Pagination.schemas import PaginationMeta


def create_pagination_meta(
    page: int,
    limit: int | None,
    total_records: int
) -> PaginationMeta:

    if limit is None:
        total_pages = 1 if total_records > 0 else 0
        page = 1
    else:
        total_pages = ceil(total_records / limit) if total_records else 0

    return PaginationMeta(
        page=page,
        limit=limit,
        total_records=total_records,
        total_pages=total_pages,
        has_next=False if limit is None else page < total_pages,
        has_previous=False if limit is None else page > 1
    )