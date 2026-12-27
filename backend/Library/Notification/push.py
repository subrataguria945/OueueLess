import json
import os
from dotenv import load_dotenv
from pywebpush import WebPushException, webpush

from Library.Database.pool import get_connection

load_dotenv()


def get_vapid_public_key() -> str | None:
    return os.getenv("VAPID_PUBLIC_KEY")


def save_push_subscription(
    user_id: int,
    endpoint: str,
    p256dh: str,
    auth: str,
) -> dict:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.user_push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
                VALUES (%s, %s, %s, %s, NOW())
                ON CONFLICT (endpoint) DO UPDATE SET
                    user_id = EXCLUDED.user_id,
                    p256dh = EXCLUDED.p256dh,
                    auth = EXCLUDED.auth,
                    updated_at = NOW()
                RETURNING subscription_id, user_id, endpoint
                """,
                (user_id, endpoint, p256dh, auth),
            )
            row = cur.fetchone()
            conn.commit()
            return {
                "subscription_id": row[0],
                "user_id": row[1],
                "endpoint": row[2],
            }


def delete_push_subscription(user_id: int, endpoint: str) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM public.user_push_subscriptions
                WHERE user_id = %s AND endpoint = %s
                """,
                (user_id, endpoint),
            )
            deleted = cur.rowcount > 0
            conn.commit()
            return deleted


def _delete_expired_endpoint(endpoint: str) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM public.user_push_subscriptions WHERE endpoint = %s",
                (endpoint,),
            )
            conn.commit()


def _get_user_subscriptions(user_id: int) -> list[dict]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT endpoint, p256dh, auth
                FROM public.user_push_subscriptions
                WHERE user_id = %s
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    return [
        {
            "endpoint": r[0],
            "keys": {
                "p256dh": r[1],
                "auth": r[2],
            },
        }
        for r in rows
    ]


def send_push_to_user(
    user_id: int | None,
    title: str,
    body: str,
    url: str = "/",
    data: dict | None = None,
) -> int:
    """Send a Web Push notification to all subscribed devices of a user."""
    if not user_id:
        return 0

    private_key = os.getenv("VAPID_PRIVATE_KEY")
    subject = os.getenv("VAPID_SUBJECT")
    if not private_key or not subject:
        print("[Push] VAPID_PRIVATE_KEY or VAPID_SUBJECT not configured. Skipping push.")
        return 0

    subs = _get_user_subscriptions(user_id)
    if not subs:
        return 0

    payload = json.dumps(
        {
            "title": title,
            "body": body,
            "url": url,
            "data": data or {},
        }
    )

    sent_count = 0
    for sub in subs:
        endpoint = sub["endpoint"]
        try:
            webpush(
                subscription_info=sub,
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={"sub": subject},
                ttl=3600,
            )
            sent_count += 1
        except WebPushException as exc:
            status_code = getattr(exc.response, "status_code", None)
            if status_code in (404, 410):
                _delete_expired_endpoint(endpoint)
                print(f"[Push] Removed expired subscription ({status_code}) for user_id={user_id}")
            else:
                print(f"[Push] WebPush failed ({status_code}) for user_id={user_id}: {exc}")
        except Exception as exc:
            print(f"[Push] Unexpected error for user_id={user_id}: {exc}")

    return sent_count

