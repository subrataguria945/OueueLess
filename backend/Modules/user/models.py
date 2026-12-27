from datetime import date, time
from pydantic import BaseModel, Field, model_validator


class UpdateUserRequest(BaseModel):
    fullname: str | None = None
    phone: str | None = None
    profile_image: str | None = None
    address: str | None = None


class JoinQueueRequest(BaseModel):
    shop_id: int = Field(..., gt=0)
    service_id: int | None = Field(default=None, gt=0)
    combo_id: int | None = Field(default=None, gt=0)
    booking_mode_id: int = Field(default=1, ge=1, le=2)  # 1 = LIVE, 2 = SLOT
    counter_id: int | None = Field(default=None, gt=0)
    preferred_staff_id: int | None = Field(default=None, gt=0)
    booking_date: date | None = None
    slot_start_time: time | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def validate_service_or_combo(self):
        if (self.service_id is None) == (self.combo_id is None):
            raise ValueError("Provide either service_id or combo_id, not both.")
        return self


class ShopLocation(BaseModel):
    city: str
    pincode: str


class ShopLocationResponse(BaseModel):
    status: str
    message: str
    data: list[ShopLocation]


class PushSubscriptionKeys(BaseModel):
    p256dh: str = Field(..., min_length=1)
    auth: str = Field(..., min_length=1)


class PushSubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=1)
    keys: PushSubscriptionKeys


class PushUnsubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=1)
