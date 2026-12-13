import psycopg
from psycopg.rows import dict_row
from Library.Database.pool import get_connection


# Check role and active status of a user
def get_user_role_and_status(user_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT roleid, status FROM public.users WHERE userid = %s",
                (user_id,),
            )
            return cur.fetchone()


# Hard delete owner (disabled in router, soft status update preferred)
def delete_owner_indb(admin_user_id, owner_id):
    try:
        with get_connection() as con:
            print("Database connection established successfully.")
            with con.cursor() as cur:
                try:
                    cur.execute(
                        "CALL public.sp_delete_owner(%s, %s, NULL, NULL);",
                        (admin_user_id, owner_id),
                    )
                    result = cur.fetchone()
                    if result:
                        status_code, status_message = result
                        print("Status Code:", status_code)
                        print("Message:", status_message)

                        if status_code == "SUCCESS":
                            con.commit()
                            print("Owner  Deleted Successfully.")
                            return {"status": 200, "message": status_message}
                        else:
                            con.rollback()
                            print(f"Owner Delete Failed Reason : {status_message}")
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


# Fetch shop details for an owner
def get_shops_details_from_db(
    owner_id: int,
    user_id: int,
    limit: int | None,
    offset: int
):
    with get_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:

            # Fetch paginated shop details
            cur.execute(
                """
                SELECT *
                FROM public.sp_get_owner_shops_by_ids(%s, %s, %s, %s)
                """,
                (owner_id, user_id, limit, offset)
            )
            shops = cur.fetchall()

            # Fetch total shop count
            cur.execute(
                """
                SELECT public.sp_get_owner_shops_count(%s, %s) AS total_records
                """,
                (owner_id, user_id)
            )

            total_records = cur.fetchone()["total_records"]

            return {
                "shops": shops,
                "total_records": total_records
            }
