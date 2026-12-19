"""Input validation helpers for accounts and contact forms."""

import re

EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")
USERNAME_REGEX = re.compile(r"^[a-zA-Z0-9_]{3,30}$")
PHONE_REGEX = re.compile(r"^[0-9]{10,15}$")
PINCODE_REGEX = re.compile(r"^[0-9]{6}$")


def normalize_phone(phone: str) -> str:
    digits = re.sub(r"[\s\-\+\(\)]", "", str(phone or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    return digits


def validate_email(email: str) -> bool:
    return bool(EMAIL_REGEX.match((email or "").strip()))


def validate_username(username: str) -> bool:
    return bool(USERNAME_REGEX.match((username or "").strip()))


def validate_phone(phone: str) -> bool:
    return bool(PHONE_REGEX.match(normalize_phone(phone)))


def validate_pincode(pincode: str) -> bool:
    return bool(PINCODE_REGEX.match((pincode or "").strip()))


def validate_password_strength(password: str) -> str | None:
    if not password or len(password) < 8:
        return "Password must be at least 8 characters long."
    if not re.search(r"[A-Za-z]", password):
        return "Password must include at least one letter."
    if not re.search(r"[0-9]", password):
        return "Password must include at least one number."
    return None
