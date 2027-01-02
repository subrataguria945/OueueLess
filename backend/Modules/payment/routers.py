import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Query, status

from Library.Notification.tasks import notify_payment_success
from Library.Security.gatekeeper import require_active_user
from .models import CreatePaymentOrderRequest, VerifyPaymentRequest
from .utility import (
    create_payment_order,
    get_my_payments,
    get_token_payments,
    verify_payment,
)

router = APIRouter()


@router.post("/create-order", status_code=status.HTTP_201_CREATED)
def create_payment_order_route(
    data: CreatePaymentOrderRequest,
    user_id: int = Depends(require_active_user),
):
    try:
        response = create_payment_order(
            user_id=user_id,
            token_id=data.token_id,
            payment_type=data.payment_type,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Database error while creating payment order.",
        ) from exc

    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to create payment order."),
        )
    return response


@router.post("/verify")
def verify_payment_route(
    data: VerifyPaymentRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_active_user),
):
    try:
        response = verify_payment(
            user_id=user_id,
            razorpay_order_id=data.razorpay_order_id,
            razorpay_payment_id=data.razorpay_payment_id,
            razorpay_signature=data.razorpay_signature,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Database error while verifying payment.",
        ) from exc

    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Payment verification failed."),
        )

    payment_data = response.get("data") or {}
    if payment_data.get("token_id") and response.get("message") == "Payment verified successfully.":
        background_tasks.add_task(
            notify_payment_success,
            payment_data["token_id"],
            payment_data.get("amount"),
        )

    return response


@router.get("/my")
def get_my_payments_route(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(require_active_user),
):
    try:
        return get_my_payments(user_id=user_id, limit=limit, offset=offset)
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch payment history.",
        ) from exc


@router.get("/token/{token_id}")
def get_token_payments_route(
    token_id: int = Path(..., gt=0),
    user_id: int = Depends(require_active_user),
):
    try:
        response = get_token_payments(user_id=user_id, token_id=token_id)
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch token payment details.",
        ) from exc

    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 404),
            detail=response.get("message", "Token payment not found."),
        )
    return response

