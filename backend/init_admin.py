"""
Run once to create the initial admin account.

Usage:
    python init_admin.py [--email ADMIN@EXAMPLE.COM] [--name "Admin Name"]

Generates a random password, creates the user in the database, and writes
the credentials to  admin_credentials.txt  in the current directory.
"""

import argparse
import asyncio
import secrets
import string
import sys
from pathlib import Path

from sqlalchemy import select

from app.config import settings  # noqa: ensures .env is loaded
from app.database import async_session
from app.models.user import UserProfile
from app.services.security import hash_password


def _random_password(length: int = 16) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    return "".join(secrets.choice(alphabet) for _ in range(length))


async def create_admin(email: str, display_name: str) -> str:
    async with async_session() as db:
        existing = await db.execute(select(UserProfile).where(UserProfile.email == email))
        if existing.scalar_one_or_none():
            print(f"[!] User {email} already exists. Aborting.")
            sys.exit(1)

        password = _random_password()
        user = UserProfile(
            email=email,
            display_name=display_name,
            password_hash=hash_password(password),
            role="admin",
            is_active=True,
        )
        db.add(user)
        await db.commit()

    return password


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--email", default="admin@manga.internal")
    parser.add_argument("--name", default="Admin")
    args = parser.parse_args()

    password = asyncio.run(create_admin(args.email, args.name))

    out = Path("admin_credentials.txt")
    out.write_text(
        f"AI Manga Platform — Initial Admin Credentials\n"
        f"==============================================\n"
        f"Email   : {args.email}\n"
        f"Password: {password}\n"
        f"\n"
        f"Please log in and change this password immediately.\n"
        f"Delete this file after saving credentials to a password manager.\n",
        encoding="utf-8",
    )
    print(f"[+] Admin account created: {args.email}")
    print(f"[+] Credentials saved to: {out.resolve()}")


if __name__ == "__main__":
    main()
