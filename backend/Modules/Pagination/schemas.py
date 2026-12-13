from pydantic import BaseModel, Field, field_validator


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    limit: int | None = Field(default=None, ge=1)

    @field_validator("limit", mode="before")
    @classmethod
    def handle_limit(cls, value):
        if value is None:
            return None

        if isinstance(value, str):
            value = value.strip()

            if value == "" or value.lower() == "null":
                return None

        if value == 0  or value == "0":
            return None

        return value

    @property
    def offset(self):
        if self.limit is None:
            return 0

        return (self.page - 1) * self.limit


class PaginationMeta(BaseModel):
    page: int
    limit: int | None
    total_records: int
    total_pages: int
    has_next: bool
    has_previous: bool