import html
import os
import requests
from dotenv import load_dotenv

load_dotenv()

BREVO_API_KEY = os.getenv("BREVO_API_KEY")
SENDER_EMAIL = os.getenv("BREVO_SENDER_EMAIL", "jainkushal556@gmail.com")
SENDER_NAME = os.getenv("BREVO_SENDER_NAME", "QueueLess")
BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def _send_brevo_email(to_email: str, subject: str, html_content: str, log_label: str = "Email") -> bool:
    if not to_email:
        return False

    if not BREVO_API_KEY:
        print(f"[Email] Brevo API key is not configured. Skipping {log_label} to {to_email}.")
        return False

    headers = {
        "accept": "application/json",
        "api-key": BREVO_API_KEY,
        "content-type": "application/json",
    }

    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": to_email}],
        "subject": subject,
        "htmlContent": html_content,
    }

    try:
        response = requests.post(BREVO_URL, json=payload, headers=headers, timeout=10)
        if response.status_code in (200, 201, 202):
            print(f"[Email] {log_label} sent to {to_email} via Brevo")
            return True
        print(f"[Email] Brevo API error ({log_label}): {response.status_code} - {response.text}")
        return False
    except Exception as exc:
        print(f"[Email] Failed to send {log_label} to {to_email}: {exc}")
        return False


def _render_email_layout(title: str, body_html: str, footer_text: str) -> str:
    safe_title = html.escape(title)
    safe_footer = html.escape(footer_text)
    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; padding: 40px 15px; margin: 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);">
            <tr>
                <td style="padding: 36px 32px 32px 32px;">
                    <div style="font-size: 19px; font-weight: 700; color: #0f172a; letter-spacing: -0.3px; margin-bottom: 20px;">
                        QueueLess
                    </div>
                    <div style="font-size: 22px; font-weight: 700; color: #1e293b; line-height: 1.3; margin-bottom: 12px;">
                        {safe_title}
                    </div>
                    {body_html}
                    <div style="height: 1px; background-color: #f1f5f9; margin: 24px 0 18px 0;"></div>
                    <p style="font-size: 12px; line-height: 18px; color: #94a3b8; margin: 0;">
                        {safe_footer}
                    </p>
                </td>
            </tr>
        </table>
    </body>
    </html>
    """


def _render_details_table(rows: list[tuple[str, str | None]]) -> str:
    filtered = [(label, value) for label, value in rows if value is not None and str(value).strip() != ""]
    if not filtered:
        return ""

    tr_html = []
    for idx, (label, value) in enumerate(filtered):
        border = "border-top: 1px solid #e2e8f0;" if idx > 0 else ""
        tr_html.append(
            f"""
            <tr>
                <td style="padding: 10px 14px; font-size: 13px; color: #64748b; {border} width: 42%;">{html.escape(label)}</td>
                <td style="padding: 10px 14px; font-size: 13px; color: #0f172a; font-weight: 600; {border} text-align: right;">{html.escape(str(value))}</td>
            </tr>
            """
        )

    return f"""
    <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; margin: 18px 0;">
        {''.join(tr_html)}
    </table>
    """


def send_otp_email(to_email: str, otp: str) -> bool:
    safe_otp = html.escape(str(otp))
    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 28px 0;">
        Use the verification code below to complete your registration. This code will expire in <strong style="color: #0f172a;">5 minutes</strong>.
    </p>
    <div style="background: #f1f5f9; border-radius: 10px; border: 1px solid #cbd5e1; padding: 18px 24px; text-align: center; margin-bottom: 24px;">
        <span title="Click to select code" style="font-family: 'SF Mono', Consolas, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 10px; color: #0f172a; user-select: all; -webkit-user-select: all; cursor: pointer; display: inline-block;">{safe_otp}</span>
        <div style="font-size: 12px; color: #64748b; margin-top: 6px; font-weight: 500;">Click code to select &amp; copy</div>
    </div>
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        <strong style="color: #334155;">Security Notice:</strong> Never share this code with anyone. QueueLess employees will never ask for your verification code.
    </p>
    """
    html_content = _render_email_layout(
        title="Confirm your email address",
        body_html=body_html,
        footer_text="If you didn't request this verification code, you can safely ignore this email.",
    )
    return _send_brevo_email(to_email, f"{otp} is your QueueLess Verification Code", html_content, "OTP email")


def send_reset_password_email(to_email: str, token: str) -> bool:
    frontend_url = os.getenv("FRONTEND_URL", "https://queueless-dusky.vercel.app").rstrip("/")
    reset_link = f"{frontend_url}/forgot-password?token={token}"
    safe_link = html.escape(reset_link)
    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 28px 0;">
        We received a request to reset your password. Click the button below to choose a new password.
    </p>
    <div style="text-align: center; margin-bottom: 28px;">
        <a href="{safe_link}" target="_blank" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-size: 15px; font-weight: 600; text-decoration: none; padding: 13px 32px; border-radius: 8px; box-shadow: 0 3px 8px rgba(79, 70, 229, 0.25);">
            Reset Password
        </a>
    </div>
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0 0 8px 0;">
        This link is single-use and will expire in <strong style="color: #0f172a;">5 minutes</strong>.
    </p>
    <p style="font-size: 12px; line-height: 18px; color: #64748b; margin: 0; word-break: break-all;">
        Or copy and paste this link into your browser:<br>
        <a href="{safe_link}" style="color: #4f46e5; text-decoration: underline;">{safe_link}</a>
    </p>
    """
    html_content = _render_email_layout(
        title="Reset your password",
        body_html=body_html,
        footer_text="If you didn't request a password reset, you can safely ignore this email.",
    )
    return _send_brevo_email(to_email, "Reset Your QueueLess Password", html_content, "Reset password email")


def send_owner_invite_email(fullname: str, email: str, token: str) -> bool:
    frontend_url = os.getenv("FRONTEND_URL", "https://queueless-dusky.vercel.app").rstrip("/")
    set_password_link = f"{frontend_url}/forgot-password?token={token}"
    safe_link = html.escape(set_password_link)
    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 24px 0;">
        You have been registered as a Shop Owner on QueueLess. To activate your account and start managing your shops, please set your password by clicking the button below:
    </p>
    <div style="text-align: center; margin-bottom: 28px;">
        <a href="{safe_link}" target="_blank" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-size: 15px; font-weight: 600; text-decoration: none; padding: 13px 32px; border-radius: 8px; box-shadow: 0 3px 8px rgba(79, 70, 229, 0.25);">
            Set Your Password
        </a>
    </div>
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0 0 8px 0;">
        This invitation link is valid for <strong style="color: #0f172a;">24 hours</strong>.
    </p>
    <p style="font-size: 12px; line-height: 18px; color: #64748b; margin: 0; word-break: break-all;">
        Or copy and paste this link into your browser:<br>
        <a href="{safe_link}" style="color: #4f46e5; text-decoration: underline;">{safe_link}</a>
    </p>
    """
    html_content = _render_email_layout(
        title=f"Welcome to QueueLess, {fullname}!",
        body_html=body_html,
        footer_text="If you believe this invitation was sent to you by mistake, please contact support.",
    )
    return _send_brevo_email(email, "Set Up Your QueueLess Owner Account", html_content, "Owner invitation email")


def send_ticket_booked_email(
    to_email: str,
    customer_name: str,
    token_str: str,
    shop_name: str,
    shop_location: str | None = None,
    item_name: str | None = None,
    price: str | None = None,
    booking_date: str | None = None,
    slot_time: str | None = None,
    staff_name: str | None = None,
    counter_name: str | None = None,
    queue_position: int | None = None,
    estimated_wait_minutes: int | None = None,
) -> bool:
    safe_name = html.escape(customer_name or "Customer")
    safe_token = html.escape(token_str)
    wait_text = f"{estimated_wait_minutes} min" if estimated_wait_minutes is not None else None
    position_text = f"#{queue_position}" if queue_position is not None else None

    details = _render_details_table([
        ("Shop", shop_name),
        ("Location", shop_location),
        ("Service / Combo", item_name),
        ("Price", price),
        ("Date", booking_date),
        ("Slot Time", slot_time),
        ("Preferred Staff", staff_name),
        ("Counter", counter_name),
        ("Queue Position", position_text),
        ("Est. Wait Time", wait_text),
        ("Status", "WAITING"),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        Hi {safe_name}, your ticket has been booked successfully. Show your token number when you arrive at the shop.
    </p>
    <div style="background: #eef2ff; border-radius: 10px; border: 1px solid #c7d2fe; padding: 16px 20px; text-align: center; margin-bottom: 18px;">
        <div style="font-size: 12px; color: #4f46e5; font-weight: 600; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 4px;">Your Token</div>
        <div style="font-family: 'SF Mono', Consolas, Menlo, monospace; font-size: 30px; font-weight: 700; color: #312e81; letter-spacing: 2px;">{safe_token}</div>
    </div>
    {details}
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        Track your live queue status anytime on the QueueLess app.
    </p>
    """
    html_content = _render_email_layout(
        title="Ticket Confirmed!",
        body_html=body_html,
        footer_text="This is an automated booking confirmation from QueueLess.",
    )
    return _send_brevo_email(
        to_email,
        f"Ticket {token_str} Confirmed at {shop_name}",
        html_content,
        "Ticket booked email",
    )


def send_ticket_cancelled_email(
    to_email: str,
    customer_name: str,
    token_str: str,
    shop_name: str,
    cancelled_by: str = "customer",
    item_name: str | None = None,
    booking_date: str | None = None,
    slot_time: str | None = None,
) -> bool:
    safe_name = html.escape(customer_name or "Customer")
    if cancelled_by == "shop":
        intro = (
            f"Hi {safe_name}, your ticket <strong>{html.escape(token_str)}</strong> at "
            f"<strong>{html.escape(shop_name)}</strong> has been cancelled by the shop."
        )
        subject = f"Ticket {token_str} Cancelled by {shop_name}"
        footer = "If you have questions about this cancellation, please contact the shop directly."
    else:
        intro = (
            f"Hi {safe_name}, your ticket <strong>{html.escape(token_str)}</strong> at "
            f"<strong>{html.escape(shop_name)}</strong> has been cancelled as requested."
        )
        subject = f"Ticket {token_str} Cancelled at {shop_name}"
        footer = "This is an automated cancellation confirmation from QueueLess."

    details = _render_details_table([
        ("Token", token_str),
        ("Shop", shop_name),
        ("Service / Combo", item_name),
        ("Date", booking_date),
        ("Slot Time", slot_time),
        ("Status", "CANCELLED"),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        {intro}
    </p>
    {details}
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        You can book a new ticket anytime from QueueLess.
    </p>
    """
    html_content = _render_email_layout(
        title="Ticket Cancelled",
        body_html=body_html,
        footer_text=footer,
    )
    return _send_brevo_email(to_email, subject, html_content, "Ticket cancelled email")


def send_service_completed_email(
    to_email: str,
    customer_name: str,
    token_str: str,
    shop_name: str,
    item_name: str | None = None,
    price: str | None = None,
    booking_date: str | None = None,
    completed_at: str | None = None,
    staff_name: str | None = None,
    counter_name: str | None = None,
) -> bool:
    safe_name = html.escape(customer_name or "Customer")
    details = _render_details_table([
        ("Token", token_str),
        ("Shop", shop_name),
        ("Service / Combo", item_name),
        ("Amount", price),
        ("Served By", staff_name),
        ("Counter", counter_name),
        ("Date", booking_date),
        ("Completed At", completed_at),
        ("Status", "COMPLETED"),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        Hi {safe_name}, thank you for visiting <strong>{html.escape(shop_name)}</strong>! Here is your service summary.
    </p>
    {details}
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        We hope you had a smooth, queue-less experience. See you again soon!
    </p>
    """
    html_content = _render_email_layout(
        title="Service Completed",
        body_html=body_html,
        footer_text="This is an automated service receipt from QueueLess.",
    )
    return _send_brevo_email(
        to_email,
        f"Receipt for Ticket {token_str} - {shop_name}",
        html_content,
        "Service completed email",
    )


def send_staff_welcome_email(
    to_email: str,
    staff_name: str,
    shop_name: str,
    role_name: str | None = None,
) -> bool:
    frontend_url = os.getenv("FRONTEND_URL", "https://queueless-dusky.vercel.app").rstrip("/")
    safe_name = html.escape(staff_name or "Team Member")
    safe_login_url = html.escape(frontend_url)
    details = _render_details_table([
        ("Shop", shop_name),
        ("Role", role_name),
        ("Login Email", to_email),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        Hi {safe_name}, you have been added as a staff member at <strong>{html.escape(shop_name)}</strong> on QueueLess.
    </p>
    {details}
    <div style="text-align: center; margin: 24px 0;">
        <a href="{safe_login_url}" target="_blank" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-size: 15px; font-weight: 600; text-decoration: none; padding: 12px 28px; border-radius: 8px;">
            Open QueueLess
        </a>
    </div>
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        Sign in with the email above and the credentials provided by your shop owner. For security, we recommend resetting your password after your first login.
    </p>
    """
    html_content = _render_email_layout(
        title=f"Welcome to {shop_name}!",
        body_html=body_html,
        footer_text="If you were added by mistake, please contact the shop owner or QueueLess support.",
    )
    return _send_brevo_email(
        to_email,
        f"You've Been Added to {shop_name} on QueueLess",
        html_content,
        "Staff welcome email",
    )


def send_shop_created_email(
    to_email: str,
    owner_name: str,
    shop_name: str,
    shop_location: str | None = None,
) -> bool:
    safe_name = html.escape(owner_name or "Owner")
    details = _render_details_table([
        ("Shop Name", shop_name),
        ("Location", shop_location),
        ("Status", "ACTIVE"),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        Hi {safe_name}, your new shop <strong>{html.escape(shop_name)}</strong> has been created successfully on QueueLess!
    </p>
    {details}
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        You can now add services, combo offers, counters, and staff from your owner dashboard.
    </p>
    """
    html_content = _render_email_layout(
        title="Shop Created Successfully",
        body_html=body_html,
        footer_text="This is an automated notification from QueueLess.",
    )
    return _send_brevo_email(
        to_email,
        f"Shop Created: {shop_name}",
        html_content,
        "Shop created email",
    )


def send_shop_deactivated_email(
    to_email: str,
    owner_name: str,
    shop_name: str,
    shop_location: str | None = None,
) -> bool:
    safe_name = html.escape(owner_name or "Owner")
    details = _render_details_table([
        ("Shop Name", shop_name),
        ("Location", shop_location),
        ("Status", "INACTIVE"),
    ])

    body_html = f"""
    <p style="font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 18px 0;">
        Hi {safe_name}, your shop <strong>{html.escape(shop_name)}</strong> has been deactivated on QueueLess.
    </p>
    {details}
    <p style="font-size: 13px; line-height: 20px; color: #64748b; margin: 0;">
        Customers will no longer see this shop or be able to book new tokens until it is reactivated.
    </p>
    """
    html_content = _render_email_layout(
        title="Shop Deactivated",
        body_html=body_html,
        footer_text="If you did not perform this action, please secure your account and contact support immediately.",
    )
    return _send_brevo_email(
        to_email,
        f"Shop Deactivated: {shop_name}",
        html_content,
        "Shop deactivated email",
    )
