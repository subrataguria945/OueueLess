from pydantic import BaseModel , EmailStr 
from pydantic import BaseModel, EmailStr, Field
from datetime import datetime


class UserLogin(BaseModel):
    email : EmailStr
    password : str  

# normal user ee google diye login korte parbe only 
class UserRegisterGoogle(BaseModel):
    fullname : str
    email : EmailStr
    google_id : str


class VerifyRegistrationOTP(BaseModel):
    signup_token: str
    otp: str
    password: str = Field(..., min_length=8)

class InitiateUserRegister(BaseModel):
    fullname : str
    email : EmailStr
    phone : str | None = None

  
class ChangePassword(BaseModel):
    email: EmailStr | None = None
    oldpassword: str
    newpassword: str = Field(..., min_length=8)

class ResetPassword(BaseModel):
    reset_token: str
    newpassword: str = Field(..., min_length=8)
    confirm_password: str = Field(..., min_length=8)

class ForgetPassword(BaseModel):
    email : EmailStr

class RefreshTokenRequest(BaseModel):
    refresh_token : str


# Request schema for toggling owner active/inactive status
class UpdateOwnerStatusRequest(BaseModel):
    owner_id: int   
    new_status: bool
