from fastapi import APIRouter, Depends, HTTPException, Request, status
from .models import UserLogin , RefreshTokenRequest , ForgetPassword, ChangePassword , ResetPassword , VerifyRegistrationOTP  , InitiateUserRegister , UserRegisterGoogle
from Modules.authentication.utility import login_user as login , change_password as change_pass, initiate_register , veriy_and_register_user , manage_google_user , check_and_send_forget_password_link , reset_password as reset_pass , refresh_user_token, logout_user
from Library.Security.gatekeeper import require_active_user
from Library.Security.rate_limiter import limiter
router = APIRouter()

@router.post("/login")
@limiter.limit("5/minute")
def login_user(request: Request, data : UserLogin):
    response = login(data.model_dump())
    return response

@router.post("/google")
@limiter.limit("5/minute")
def register_google(request: Request, data : UserRegisterGoogle):
    response = manage_google_user(data.model_dump())
    return response

@router.post("/register/initiate")
@limiter.limit("5/minute")
def register_initiate(request: Request, data : InitiateUserRegister):
    response = initiate_register(data.model_dump())
    return response

@router.post("/register/verify")
@limiter.limit("5/minute")
def register_verify(request: Request, data : VerifyRegistrationOTP):
    response = veriy_and_register_user(data.model_dump())
    return response

@router.put("/password")
@limiter.limit("5/minute")
def change_password(request: Request, data : ChangePassword , user_id : int = Depends(require_active_user)):
    payload = data.model_dump()
    payload["userid"] = user_id
    response = change_pass(payload)
    return response

@router.post("/password/forgot")
@limiter.limit("5/minute")
def forget_password(request: Request, data : ForgetPassword):
    response = check_and_send_forget_password_link(data.model_dump())
    return response
    
@router.post("/password/reset")
@limiter.limit("5/minute")
def reset_password(request: Request, data : ResetPassword):
    response = reset_pass(data.model_dump())
    return response

 
@router.post("/refresh")
@limiter.limit("20/minute")
def generate_new_access_token(request: Request, data : RefreshTokenRequest):
    response = refresh_user_token(data.model_dump())
    return response


@router.post("/logout")
def logout(user_id: int = Depends(require_active_user)):
    response = logout_user(user_id)
    if response.get("status") == "failed":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=response.get("message", "Logout failed"),
        )
    return response




