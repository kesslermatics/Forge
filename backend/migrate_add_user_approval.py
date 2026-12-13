"""New accounts wait for approval (13.12.2026).

The column is added once: accounts with real use (at least 5 trainings or 20 food entries) are approved, every other
existing account waits like a new one (the test accounts of 20.11.2026). New accounts start unapproved.
"""

STATEMENTS = [
    """
    DO $$
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'approved') THEN
            ALTER TABLE users ADD COLUMN approved BOOLEAN NOT NULL DEFAULT FALSE;
            UPDATE users u SET approved = TRUE
             WHERE (SELECT count(*) FROM forge_workout_sessions w WHERE w.user_id = u.id) >= 5
                OR (SELECT count(*) FROM nutrition_entries n WHERE n.user_id = u.id) >= 20;
        END IF;
    END $$;
    """,
]
