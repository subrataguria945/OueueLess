import psycopg
import os
from psycopg import sql
from psycopg.rows import dict_row
from Library.Database.pool import get_connection



# Update user profile via sp_update_user stored procedure
def update_user_indb(user_id, fullname, phone, profile_image , address):
    con = None
    try:
        con = psycopg.connect(
            host=os.getenv("HOST"),
            dbname=os.getenv("DATABASE"),
            user=os.getenv("DB_USER"),
            password=os.getenv("DB_PASSWORD"),
            port=os.getenv("DB_PORT"),
        )
        print("Database connection established successfully.")
    except Exception as e:
        print(f"Error in database connection: {e}")
        return {"status": 404, "error": "Error While Connecting DB"}
    else:
        with con.cursor() as cur:
            try:
                cur.execute(
                    "CALL public.sp_update_user(%s,%s,%s,%s,%s,NULL,NULL);",
                    (user_id, fullname, phone, profile_image,address),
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

            except Exception as e:
                print(f"Error in database query: {e}")
                return {"status": 404, "error": "Error While Executing The Query"}
    finally:
        if con:
            con.close()

def join_queue_indb(user_id, shop_id, service_id):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    "CALL public.sp_join_queue(%s,%s,%s,NULL,NULL,NULL,NULL,NULL,NULL);",
                    (user_id, shop_id, service_id),
                )

                result = cur.fetchone()

                if not result:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response received from database"
                    }

                (
                    token_id,
                    token_number,
                    queue_position,
                    estimated_wait_minutes,
                    status_code,
                    status_message
                ) = result

                if status_code == "SUCCESS":
                    con.commit()

                    return {
                        "status": 200,
                        "token_id": token_id,
                        "token_number": token_number,
                        "queue_position": queue_position,
                        "estimated_wait_minutes": estimated_wait_minutes,
                        "message": status_message
                    }

                con.rollback()

                return {
                    "status": 400,
                    "error": status_code,
                    "message": status_message
                }

    except Exception as e:
        print("Join Queue DB Error:", e)

        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(e)
        }

def get_user_tokens_indb(
    user_id,
    status,
    limit,
    cursor_group,
    cursor_date,
    cursor_token_number,
    cursor_issue_time,
    cursor_token_id,
):
    cursor_name = "user_tokens_cursor"

    try:
        with get_connection() as con:
            with con.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    """
                    CALL public.sp_get_user_tokens(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s
                    )
                    """,
                    (
                        user_id,
                        status,
                        limit,
                        cursor_group,
                        cursor_date,
                        cursor_token_number,
                        cursor_issue_time,
                        cursor_token_id,
                        cursor_name,
                    ),
                )

                cur.fetchone()

                cur.execute(
                    sql.SQL("FETCH ALL FROM {}").format(
                        sql.Identifier(cursor_name)
                    )
                )

                return {
                    "status": 200,
                    "data": cur.fetchall(),
                }

    except psycopg.Error as exc:
        return {
            "status": 500,
            "error": str(exc),
        }

def cancel_user_token_indb(user_id, token_id):
    try:
        with get_connection() as con:
            with con.cursor() as cur:
                cur.execute(
                    """
                    CALL public.sp_cancel_user_token(
                        %s, %s, NULL, NULL
                    )
                    """,
                    (user_id, token_id),
                )

                result = cur.fetchone()

                if not result:
                    con.rollback()
                    return {
                        "status": 500,
                        "error": "NO_RESPONSE",
                        "message": "No response from database",
                    }

                status_code, status_message = result

                if status_code == 1:
                    con.commit()
                    return {
                        "status": 200,
                        "message": status_message,
                    }

                con.rollback()
                return {
                    "status": 400,
                    "error": status_code,
                    "message": status_message,
                }

    except psycopg.Error as exc:
        return {
            "status": 500,
            "error": "DATABASE_ERROR",
            "message": str(exc),
        }