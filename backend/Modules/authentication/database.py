import psycopg
from Library.Database.pool import get_connection


# Validate user login credentials via sp_login
def validate_login_indb(email, password):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_login(%s, %s, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);",
                        (email, password)
                    )
                    result = cur.fetchone()
                    if result:
                        (
                            user_id,
                            user_role,
                            full_name,
                            user_email,
                            phone,
                            profile_image,
                            address,
                            joined_date,
                            status_code,
                            status_message,
                        ) = result
                        print("User ID:", user_id)
                        print("Role:", user_role)
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            print("Login Successfull.")
                            formatted_joined_date = (
                                joined_date.isoformat()
                                if hasattr(joined_date, "isoformat")
                                else str(joined_date) if joined_date else None
                            )
                            staff_info = None
                            if str(user_role or "").strip().lower() == "staff":
                                cur.execute(
                                    """
                                    SELECT sd.staff_id, sd.shop_id, s.shopname, c.counter_id, c.counter_name
                                    FROM public.staff_details AS sd
                                    JOIN public.shops AS s ON s.shopid = sd.shop_id
                                    LEFT JOIN public.counters AS c
                                        ON c.shop_id = sd.shop_id AND c.current_staff_id = sd.staff_id
                                    WHERE sd.user_id = %s
                                      AND sd.is_active = TRUE
                                    LIMIT 1;
                                    """,
                                    (user_id,),
                                )
                                staff_row = cur.fetchone()
                                if staff_row:
                                    staff_info = {
                                        "staff_id": staff_row[0],
                                        "shop_id": staff_row[1],
                                        "shop_name": staff_row[2],
                                        "current_counter_id": staff_row[3],
                                        "current_counter_name": staff_row[4],
                                    }

                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "user_id": user_id,
                                    "user_role": user_role,
                                    "full_name": full_name,
                                    "email": user_email or email,
                                    "phone": phone,
                                    "profile_image": profile_image,
                                    "address": address,
                                    "joined_date": formatted_joined_date,
                                    "staff_info": staff_info,
                                }
                            }
                        else:
                            print(f"Login Denied Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Register a new user via sp_register_user
def insert_user_indb(fullname, email, phone, password):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute("CALL public.sp_register_user(%s,%s,%s,%s,NULL,NULL,NULL,NULL);", (fullname, email, phone, password))
                    result = cur.fetchone()
                    if result:
                        user_id, role_id, status_code, status_message = result
                        print("User ID:", user_id)
                        print("Role ID:", role_id)
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Registration Successfull.")
                            return {"status": 200, "user_id": user_id, "role_id": role_id, "message": status_message}
                        else:
                            con.rollback()
                            print(f"Registration Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}
                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Change or reset password via sp_manage_password
def change_password_indb(userid, action, oldpassword, newpassword):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute("CALL public.sp_manage_password(%s,%s,%s,%s,NULL,NULL);", (userid, action, oldpassword, newpassword))
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Password Changed Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"Password Change Failed Reason : {status_message}")
                            return {"status": 404, "error": status_code, "message": status_message}
                    else:
                        return {"status": 404, "error": "No Response From DB"}
                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Check if email is already registered
def user_exists_indb(email):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute("SELECT userid FROM public.users WHERE email = %s;", (email,))
                    result = cur.fetchone()
                    if result:
                        return {"status": 200, "user_id": result[0]}
                    else:
                        return {"status": 404, "error": "No Response From DB"}
                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Store updated refresh token via sp_update_refresh_token
def update_refresh_token_indb(user_id: int, refresh_token: str):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_refresh_token(%s,%s,NULL,NULL);",
                        (user_id, refresh_token),
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"User Update Failed Reason : {status_message}")
                            return {
                                "status": 404,
                                "error": status_code,
                                "message": status_message,
                            }
                    else:
                        return {"status": 404, "error": "No Response From DB"}

                except psycopg.Error as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error While Executing The Query"}
    except psycopg.Error as e:
        print(f"Error in database connection: {e}")
        return {"status": 500, "error": "Error While Connecting DB"}


# Clear refresh token from database on logout
def clear_refresh_token_indb(user_id: int):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.users
                    SET refreshtoken = NULL,
                        updatedat = CURRENT_TIMESTAMP
                    WHERE userid = %s;
                    """,
                    (user_id,),
                )
                if cur.rowcount == 0:
                    con.rollback()
                    return {"status": 404, "error": "User not found"}
                con.commit()
                return {"status": 200, "message": "Logged out successfully"}
    except Exception as e:
        print(f"Error clearing refresh token: {e}")
        return {"status": 500, "error": "Error while logging out"}


# Authenticate or register Google OAuth account via sp_google_login
def check_google_account(fullname, email, google_id):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute("CALL public.sp_google_auth(%s, %s, %s, NULL, NULL, NULL, NULL);", (fullname, email, google_id))
                    result = cur.fetchone()
                    if result:
                        user_id, role_id, status_code, status_message = result
                        print("User ID:", user_id)
                        print("Role ID:", role_id)
                        print("Status Code:", status_code)
                        print("Message:", status_message)
                        if status_code in ("SUCCESS_LOGIN", "SUCCESS_REGISTER"):
                            con.commit()
                            return {
                                "status": 200,
                                "status_code": status_code,
                                "user_id": user_id,
                                "role_id": role_id,
                                "message": status_message
                            }
                        else:
                            con.rollback()
                            return {
                                "status": 400,
                                "status_code": status_code,
                                "error": status_message
                            }
                    else:
                        return {"status": 500, "error": "No response from database"}
                except Exception as e:
                    con.rollback()
                    print(f"Error in database query: {e}")
                    return {"status": 500, "error": "Error while executing query"}
    except Exception as e:
        print(f"Error in database connection: {e}")
        return {"status": 404, "error": "Error While Connecting DB"}
