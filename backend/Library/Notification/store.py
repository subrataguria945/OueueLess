from Library.Database.pool import get_connection


def create_notification(
    user_id: int | None,
    title: str,
    message: str,
    notif_type: str,
    reference_type: str | None = None,
    reference_id: int | None = None,
) -> int | None:
    if not user_id:
        return None
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.notifications (
                    user_id, title, message, type, reference_type, reference_id
                )
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING notification_id
                """,
                (user_id, title, message, notif_type, reference_type, reference_id),
            )
            row = cur.fetchone()
            conn.commit()
            return row[0] if row else None


def get_user_notifications_indb(
    user_id: int,
    unread_only: bool = False,
    limit: int = 20,
    offset: int = 0,
) -> dict:
    where_clause = "user_id = %s" + (" AND is_read = FALSE" if unread_only else "")
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM public.notifications WHERE user_id = %s AND is_read = FALSE",
                (user_id,),
            )
            unread_count = cur.fetchone()[0]

            cur.execute(
                f"SELECT COUNT(*) FROM public.notifications WHERE {where_clause}",
                (user_id,),
            )
            total = cur.fetchone()[0]

            cur.execute(
                f"""
                SELECT
                    notification_id,
                    title,
                    message,
                    type,
                    reference_type,
                    reference_id,
                    is_read,
                    created_at
                FROM public.notifications
                WHERE {where_clause}
                ORDER BY created_at DESC, notification_id DESC
                LIMIT %s OFFSET %s
                """,
                (user_id, limit, offset),
            )
            rows = cur.fetchall()

    notifications = [
        {
            "notification_id": r[0],
            "title": r[1],
            "message": r[2],
            "type": r[3],
            "reference_type": r[4],
            "reference_id": r[5],
            "is_read": r[6],
            "created_at": r[7].isoformat() if r[7] else None,
        }
        for r in rows
    ]

    return {
        "notifications": notifications,
        "unread_count": unread_count,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


def mark_notification_read_indb(user_id: int, notification_id: int) -> dict | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.notifications
                SET is_read = TRUE
                WHERE notification_id = %s AND user_id = %s
                RETURNING notification_id, is_read
                """,
                (notification_id, user_id),
            )
            row = cur.fetchone()
            conn.commit()
            if not row:
                return None
            return {"notification_id": row[0], "is_read": row[1]}


def mark_all_notifications_read_indb(user_id: int) -> int:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.notifications
                SET is_read = TRUE
                WHERE user_id = %s AND is_read = FALSE
                """,
                (user_id,),
            )
            updated = cur.rowcount
            conn.commit()
            return updated

