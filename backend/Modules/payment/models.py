from typing import Literal
from pydantic import BaseModel, Field


class CreatePaymentOrderRequest(BaseModel):
    token_id: int = Field(..., gt=0)
    payment_type: Literal["FULL", "ADVANCE", "BALANCE"] = "FULL"


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str = Field(..., min_length=1)
    razorpay_payment_id: str = Field(..., min_length=1)
    razorpay_signature: str = Field(..., min_length=1)
