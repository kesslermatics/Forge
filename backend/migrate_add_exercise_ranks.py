"""Ranks per exercise (docs/raenge-konzept.md): the reference chosen once by the LLM and how the weight is entered.
The rank tables are new and come from create_all."""

STATEMENTS = [
    "ALTER TABLE forge_exercises ADD COLUMN IF NOT EXISTS rank_reference VARCHAR(40)",
    "ALTER TABLE forge_exercises ADD COLUMN IF NOT EXISTS rank_approximate BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE forge_exercises ADD COLUMN IF NOT EXISTS rank_confidence VARCHAR(8)",
    "ALTER TABLE forge_exercises ADD COLUMN IF NOT EXISTS rank_mapped_at TIMESTAMPTZ",
    "ALTER TABLE forge_exercises ADD COLUMN IF NOT EXISTS load_reading VARCHAR(10)",
]
