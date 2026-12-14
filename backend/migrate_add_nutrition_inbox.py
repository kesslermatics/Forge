"""Recipes from Crave (14.12.2026): users.crave_email links a Forge account to a Crave account whose e-mail differs
from the username. The table nutrition_inbox is new and comes from create_all."""

STATEMENTS = [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS crave_email VARCHAR(320)",
    "CREATE INDEX IF NOT EXISTS ix_users_crave_email ON users (crave_email)",
]
