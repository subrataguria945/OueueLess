import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, status

from Library.Security.gatekeeper import require_active_user
from .models import CreateSubscriptionOrderRequest, VerifySubscriptionPaymentRequest
from .utility import (
    create_subscription_order,
    get_owner_subscription,
    get_owner_subscription_history,
    get_public_plans,
    verify_subscription_payment,
)

public_router = APIRouter()
owner_router = APIRouter()


@public_router.get("")
def list_public_subscription_plans():
    try:
        return get_public_plans()
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch subscription plans.",
        ) from exc


@owner_router.get("")
def get_my_subscription_route(user_id: int = Depends(require_active_user)):
    try:
        response = get_owner_subscription(user_id)
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch owner subscription.",
        ) from exc
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to fetch subscription."),
        )
    return response


@owner_router.post("/create-order", status_code=status.HTTP_201_CREATED)
def create_subscription_order_route(
    data: CreateSubscriptionOrderRequest,
    user_id: int = Depends(require_active_user),
):
    try:
        response = create_subscription_order(user_id=user_id, plan_id=data.plan_id)
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Database error while creating subscription order.",
        ) from exc
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to create subscription order."),
        )
    return response


@owner_router.post("/verify")
def verify_subscription_payment_route(
    data: VerifySubscriptionPaymentRequest,
    user_id: int = Depends(require_active_user),
):
    try:
        response = verify_subscription_payment(
            user_id=user_id,
            razorpay_order_id=data.razorpay_order_id,
            razorpay_payment_id=data.razorpay_payment_id,
            razorpay_signature=data.razorpay_signature,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Database error while verifying subscription payment.",
        ) from exc
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Subscription verification failed."),
        )
    return response


@owner_router.get("/history")
def get_my_subscription_history_route(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(require_active_user),
):
    try:
        response = get_owner_subscription_history(
            user_id=user_id,
            limit=limit,
            offset=offset,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch subscription history.",
        ) from exc
    if response.get("status") != "success":
        raise HTTPException(
            status_code=response.get("status_code", 400),
            detail=response.get("message", "Failed to fetch subscription history."),
        )
    return response

