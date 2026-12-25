"""Page ordering and transactional invalidation of the optional summary cache."""

from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""
        CREATE INDEX requests_status_due_id ON requests(status, due_at, id DESC);

        CREATE TABLE summary_epoch (
            singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
            revision uuid NOT NULL DEFAULT gen_random_uuid()
        );
        INSERT INTO summary_epoch DEFAULT VALUES;

        CREATE FUNCTION advance_summary_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE summary_epoch SET revision = gen_random_uuid();
            RETURN NULL;
        END;
        $$;
        CREATE TRIGGER requests_invalidate
          AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON requests
          FOR EACH STATEMENT EXECUTE FUNCTION advance_summary_epoch();
    """)


def downgrade():
    op.execute("""
        DROP TRIGGER requests_invalidate ON requests;
        DROP FUNCTION advance_summary_epoch();
        DROP TABLE summary_epoch;
        DROP INDEX requests_status_due_id;
    """)
