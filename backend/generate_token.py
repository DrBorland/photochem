# backend\generate_token.py
"""CLI helper: prints a fresh JWT secret to stdout, e.g.

    python generate_token.py
    JWT_SECRET=$(python generate_token.py)  # capture into an env file

Kept as print(): this is the script's output, not a log record.
"""
from django.core.management.utils import get_random_secret_key

print("JWT_SECRET =", get_random_secret_key())