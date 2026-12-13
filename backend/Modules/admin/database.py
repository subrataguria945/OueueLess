import psycopg
from psycopg.rows import dict_row
from Library.Database.pool import get_connection


def get_all_shop_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Fetch shops (paginated or all)
            cur.execute(
                """
                SELECT *
                FROM public.sp_get_all_shops_details(%s, %s, %s)
                """,
                (admin_id, limit, offset)
            )

            shops = cur.fetchall()

            # Fetch total shops count
            cur.execute(
                """
                SELECT public.sp_get_all_shops_count(%s) AS total_records
                """,
                (admin_id,)
            )

            total_records = cur.fetchone()["total_records"]

            return {
                "shops": shops,
                "total_records": total_records
            }



# Fetch all users for admin view via sp_get_all_user_details
def get_all_users_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Owners এবং paginated Users fetch
            cur.execute(
                """
                SELECT public.sp_get_all_user_details(%s, %s, %s) AS result
                """,
                (admin_id, limit, offset)
            )

            response = cur.fetchone()["result"]

            # Total Users count
            cur.execute(
                """
                SELECT public.sp_get_all_users_count(%s) AS total_records
                """,
                (admin_id,)
            )

            total_records = cur.fetchone()["total_records"]

            return {
                "owners": response["owners"],
                "users": response["users"],
                "total_records": total_records
            }


# Fetch all owners and their shop details for admin
def get_all_owners_details(admin_id, limit, offset):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Fetch paginated owners
            cur.execute(
                """
                SELECT *
                FROM public.sp_get_all_owners_details(%s, %s, %s)
                """,
                (admin_id, limit, offset)
            )
            owners = cur.fetchall()

            # Fetch total owners count
            cur.execute(
                """
                SELECT public.sp_get_all_owners_count(%s) AS total_records
                """,
                (admin_id,)
            )
            total_records = cur.fetchone()["total_records"]

            return {
                "owners": owners,
                "total_records": total_records
            }
# Insert a new owner via sp_add_owner stored procedure
def insert_owner_indb(admin_user_id, fullname, email, password, phone, address, max_shop_count, backup_id):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_add_owner(%s, %s, %s, %s, %s, %s,%s, %s, NULL, NULL, NULL, NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);",
                        (admin_user_id, fullname, email, password, phone, address, max_shop_count, backup_id)
                    )
                    result = cur.fetchone()
                    if result:
                        (status_code, status_message, owner_id, user_id, fullname, email, phone, address, max_shop_count, backup_id, shop_count, account_status, joined_date) = result
                        print("New Owner ID:", owner_id)
                        print("New User ID:", user_id)
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Added Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "owner_id": owner_id,
                                    "user_id": user_id,
                                    "fullname": fullname,
                                    "email": email,
                                    "phone": phone,
                                    "address": address,
                                    "max_shop_count": max_shop_count,
                                    "backup_id": backup_id,
                                    "shop_count": shop_count,
                                    "account_status": account_status,
                                    "joined_date": joined_date
                                }
                            }
                        else:
                            con.rollback()
                            print(f"Owner Addition Failed Reason : {status_message}")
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


# Update owner profile details via sp_update_owner
def update_owner_indb(admin_user_id, owner_id, fullname, email, phone, address, max_shop_count, backup_id ,status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_owner(%s, %s, %s, %s, %s, %s, %s, %s, %s, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);",
                        (admin_user_id, owner_id, fullname, email, phone, address, max_shop_count, backup_id, status)
                    )
                    result = cur.fetchone()
                    if result:
                        (
                            status_code,
                            status_message,
                            out_owner_id,
                            out_fullname,
                            out_email,
                            out_phone,
                            out_address,
                            out_max_shop_count,
                            out_backup_id
                        ) = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Updated Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "owner_id": out_owner_id,
                                    "fullname": out_fullname,
                                    "email": out_email,
                                    "phone": out_phone,
                                    "address": out_address,
                                    "max_shop_count": out_max_shop_count,
                                    "backup_id": out_backup_id
                                }
                            }
                        else:
                            con.rollback()
                            print(f"Owner Update Failed Reason : {status_message}")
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


# Update user profile details via sp_update_user
def update_user_indb(admin_user_id, user_id, fullname, email, phone, address,status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_userby_admin(%s, %s, %s, %s, %s, %s, %s, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);",
                        (admin_user_id, user_id, fullname, address, phone, email, status)
                    )
                    result = cur.fetchone()
                    if result:
                        (
                            status_code,
                            status_message,
                            out_user_id,
                            out_fullname,
                            out_email,
                            out_phone,
                            out_address,
                            out_status
                        ) = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Updated Successfully.")
                            return {
                                "status": 200,
                                "message": status_message,
                                "data": {
                                    "user_id": out_user_id,
                                    "fullname": out_fullname,
                                    "email": out_email,
                                    "phone": out_phone,
                                    "address": out_address,
                                    "status": out_status
                                }
                            }
                        else:
                            con.rollback()
                            print(f"User Update Failed Reason : {status_message}")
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


# Update owner active/inactive status via sp_update_owner_status
def update_owner_status_indb(admin_id, owner_id, new_status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_owner_status(%s, %s, %s, NULL, NULL);",
                        (admin_id, owner_id, new_status)
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner Status Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"Owner Status Update Failed Reason : {status_message}")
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


# Update user active/inactive status via sp_update_user_status
def update_user_status_indb(admin_id, user_id, new_status):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_update_user_status(%s, %s, %s, NULL, NULL);",
                        (admin_id, user_id, new_status)
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("User Status Updated Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"User Status Update Failed Reason : {status_message}")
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


def get_dashboard_stats():
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT
                    statsid AS stats_id,
                    totalusers AS total_customers,
                    totalowners AS total_owners,
                    totalshops AS total_shops,
                    activeusers AS active_customers,
                    inactiveusers AS inactive_customers,
                    activeowners AS active_owners,
                    inactiveowners AS inactive_owners,
                    activeshops AS active_shops,
                    inactiveshops AS inactive_shops,
                    updatedat AS updated_at
                FROM public.dashboardstats
                WHERE statsid = %s
                """,
                (1,),
            )
            return cur.fetchone()