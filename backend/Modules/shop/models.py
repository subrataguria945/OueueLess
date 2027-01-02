from datetime import datetime
from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class OperatingDay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    open: str | None = Field(
        default=None,
        pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$",
    )
    close: str | None = Field(
        default=None,
        pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$",
    )
    is_closed: bool


class OperatingHours(BaseModel):
    model_config = ConfigDict(extra="forbid")

    monday: OperatingDay
    tuesday: OperatingDay
    wednesday: OperatingDay
    thursday: OperatingDay
    friday: OperatingDay
    saturday: OperatingDay
    sunday: OperatingDay


class CreateShopRequest(BaseModel):
    shop_name: str
    description: str | None = None
    address: str
    city: str
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    shop_image: str | None = None
    max_daily_tokens: int | None = Field(default=None, gt=0)
    is_queue_open: bool
    operating_hours: OperatingHours | None = None
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    advance_percent: int = Field(default=0, ge=0, le=100)

class UpdateShopRequest(BaseModel):
    shop_name: str | None = None
    description: str | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    shop_image: str | None = None
    max_daily_tokens: int | None = Field(default=None, gt=0)
    is_queue_open: bool | None = None
    operating_hours: OperatingHours | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    advance_percent: int | None = Field(default=None, ge=0, le=100)

#Shop details model
class ShopDetail(BaseModel):
    shop_id: int
    owner_id: int
    shop_name: str
    description: str | None = None
    address: str
    city: str
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    shop_image: str | None = None
    max_daily_tokens: int | None = Field(default=None, gt=0)
    is_queue_open: bool | None = None
    operating_hours: OperatingHours | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    advance_percent: int = Field(default=0, ge=0, le=100)





class ActiveShop(BaseModel):
    shop_id: int
    shop_name: str
    description: str | None = None
    address: str
    city: str
    state: str | None = None
    pincode: str
    phone: str | None = None
    email: str | None = None
    shop_image: str | None = None
    is_active: bool
    is_queue_open: bool
    max_daily_tokens: int | None = None
    operating_hours: dict | None = None


class UpdateCounterRequest(BaseModel):
    action: Literal["JOIN", "LEAVE", "ASSIGN", "OPEN", "CLOSE"]
    staff_id: int | None = Field(default=None, gt=0)


class CallNextTokenRequest(BaseModel):
    counter_id: int | None = Field(default=None, gt=0)


class ManageTokenRequest(BaseModel):
    action: Literal["COMPLETE", "RECALL", "HOLD", "SKIP", "SERVE", "CANCEL"]
    counter_id: int | None = Field(default=None, gt=0)


class WalkinTokenRequest(BaseModel):
    service_id: int | None = Field(default=None, gt=0)
    combo_id: int | None = Field(default=None, gt=0)
    guest_name: str = Field(..., min_length=2, max_length=100)
    guest_phone: str | None = Field(default=None, min_length=10, max_length=15)
    is_priority: bool = False

    @model_validator(mode="after")
    def validate_service_or_combo(self):
        if (self.service_id is None) == (self.combo_id is None):
            raise ValueError("Provide either service_id or combo_id, not both.")
        return self


class ComboMediaItem(BaseModel):
    media_type: Literal["IMAGE", "VIDEO"]
    media_url: str = Field(..., min_length=1)
    thumbnail_url: str | None = None
    public_id: str | None = None
    display_order: int = Field(default=0, ge=0)


class CreateServiceRequest(BaseModel):
    service_name: str
    description: str | None = None
    estimated_time_min: int = Field(default=15, gt=0)
    price: Decimal = Field(default=Decimal("0.00"), ge=0)
    media: list[ComboMediaItem] = Field(default_factory=list)


class UpdateServiceRequest(BaseModel):
    service_name: str | None = None
    description: str | None = None
    estimated_time_min: int | None = Field(default=None, gt=0)
    price: Decimal | None = Field(default=None, ge=0)
    is_active: bool | None = None
    media: list[ComboMediaItem] | None = None

    @model_validator(mode="after")
    def validate_update_fields(self):
        if all(
            value is None
            for value in [
                self.service_name,
                self.description,
                self.estimated_time_min,
                self.price,
                self.is_active,
                self.media,
            ]
        ):
            raise ValueError("At least one field is required to update.")

        if self.service_name is not None and not self.service_name.strip():
            raise ValueError("Service name cannot be empty.")

        return self


class CreateCounterRequest(BaseModel):
    counter_name: str = Field(..., min_length=1, max_length=100)
    status: Literal["OPEN", "CLOSED"] = "CLOSED"
    current_staff_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def validate_counter_name(self):
        if not self.counter_name.strip():
            raise ValueError("Counter name cannot be empty.")
        self.counter_name = self.counter_name.strip()
        return self


class AddStaffRequest(BaseModel):
    fullname: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)
    phone: str | None = None
    address: str | None = None
    role_id: int = Field(..., gt=0)
    salary: Decimal | None = Field(default=None, ge=0)
    profile_image: str | None = None
    bio: str | None = None
    specialty: str | None = Field(default=None, max_length=150)
    experience_years: int | None = Field(default=None, ge=0)


class UpdateStaffRequest(BaseModel):
    role_id: int | None = Field(default=None, gt=0)
    salary: Decimal | None = Field(default=None, ge=0)
    is_active: bool | None = None
    bio: str | None = None
    specialty: str | None = Field(default=None, max_length=150)
    experience_years: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_update_fields(self):
        if all(
            value is None
            for value in [
                self.role_id,
                self.salary,
                self.is_active,
                self.bio,
                self.specialty,
                self.experience_years,
            ]
        ):
            raise ValueError("At least one field is required to update.")
        return self


class ComboServiceItem(BaseModel):
    service_id: int = Field(..., gt=0)
    quantity: int = Field(default=1, ge=1)


class CreateComboRequest(BaseModel):
    combo_name: str = Field(..., min_length=1, max_length=150)
    description: str | None = None
    combo_price: Decimal = Field(..., ge=0)
    is_active: bool = True
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    services: list[ComboServiceItem] = Field(..., min_length=1)
    media: list[ComboMediaItem] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_combo(self):
        if not self.combo_name.strip():
            raise ValueError("Combo name cannot be empty.")
        self.combo_name = self.combo_name.strip()

        if self.valid_from is not None and self.valid_until is not None and self.valid_until <= self.valid_from:
            raise ValueError("valid_until must be later than valid_from.")

        service_ids = [item.service_id for item in self.services]
        if len(service_ids) != len(set(service_ids)):
            raise ValueError("Duplicate service_id values are not allowed in the same combo.")

        return self


class UpdateComboRequest(BaseModel):
    combo_name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = None
    combo_price: Decimal | None = Field(default=None, ge=0)
    is_active: bool | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    services: list[ComboServiceItem] | None = Field(default=None, min_length=1)
    media: list[ComboMediaItem] | None = None

    @model_validator(mode="after")
    def validate_update_combo(self):
        if all(
            value is None
            for value in [
                self.combo_name,
                self.description,
                self.combo_price,
                self.is_active,
                self.valid_from,
                self.valid_until,
                self.services,
                self.media,
            ]
        ):
            raise ValueError("At least one field is required to update.")

        if self.combo_name is not None:
            if not self.combo_name.strip():
                raise ValueError("Combo name cannot be empty.")
            self.combo_name = self.combo_name.strip()

        if self.valid_from is not None and self.valid_until is not None and self.valid_until <= self.valid_from:
            raise ValueError("valid_until must be later than valid_from.")

        if self.services is not None:
            service_ids = [item.service_id for item in self.services]
            if len(service_ids) != len(set(service_ids)):
                raise ValueError("Duplicate service_id values are not allowed in the same combo.")

        return self


class CloudinarySignatureRequest(BaseModel):
    folder_suffix: str | None = Field(default="combos", max_length=60, pattern=r"^[a-zA-Z0-9_-]+$")


class CreateSalaryRequest(BaseModel):
    salary_month: str = Field(..., pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")
    bonus: Decimal = Field(default=Decimal("0.00"), ge=0)
    deduction: Decimal = Field(default=Decimal("0.00"), ge=0)
    payment_method: Literal["CASH", "UPI", "BANK_TRANSFER", "OTHER"] = "CASH"
    status: Literal["PENDING", "PAID"] = "PENDING"
    reference_note: str | None = None


class UpdateSalaryRequest(BaseModel):
    bonus: Decimal | None = Field(default=None, ge=0)
    deduction: Decimal | None = Field(default=None, ge=0)
    payment_method: Literal["CASH", "UPI", "BANK_TRANSFER", "OTHER"] | None = None
    status: Literal["PENDING", "PAID"] | None = None
    reference_note: str | None = None

    @model_validator(mode="after")
    def validate_update_fields(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided to update.")
        return self
