from contextlib import asynccontextmanager
from dotenv import load_dotenv
from Modules.authentication.routers import router as auth_router
from Modules.user.routers import router as user_router
from Modules.owner.routers import router as owner_router
from Modules.admin.routers import router as admin_router
from Modules.shop.routers import router as shop_router
from Modules.payment.routers import router as payment_router
from Modules.subscription.routers import (
    owner_router as owner_subscription_router,
    public_router as public_subscription_router,
)

load_dotenv()
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from Library.Database.pool import pool
from Library.Security.rate_limiter import limiter
import os

origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open() 
    yield
    pool.close()

app = FastAPI(lifespan=lifespan)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

@app.get("/")
def root():
    return {"message": "Welcome to the QueueLess Backend API"}

# User routes
app.include_router(user_router, prefix="/users", tags=["Users"])

# Authentication routes (mounted under /user for frontend compatibility and /auth)
app.include_router(auth_router, prefix="/auth", tags=["Authentication"])

# Owner routes
app.include_router(owner_router, prefix="/owners", tags=["Owner"])

# Shop routes
app.include_router(shop_router, prefix="/shops", tags=["Shop"])

app.include_router(admin_router, prefix="/admin", tags=["Admin"])

# Payment routes (Razorpay)
app.include_router(payment_router, prefix="/payments", tags=["Payments"])

# Subscription routes (Public pricing + Owner Razorpay checkout)
app.include_router(public_subscription_router, prefix="/subscription-plans", tags=["Subscriptions"])
app.include_router(owner_subscription_router, prefix="/owners/subscription", tags=["Subscriptions"])