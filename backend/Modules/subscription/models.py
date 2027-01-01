from pydantic import BaseModel, Field


class CreateSubscriptionOrderRequest(BaseModel):
    plan_id: int = Field(..., gt=0)


class VerifySubscriptionPaymentRequest(BaseModel):
    razorpay_order_id: str = Field(..., min_length=1)
    razorpay_payment_id: str = Field(..., min_length=1)
    razorpay_signature: str = Field(..., min_length=1)
