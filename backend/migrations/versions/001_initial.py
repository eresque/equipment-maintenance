"""Initial maintenance schema."""

from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""
    CREATE TABLE sites (id serial PRIMARY KEY, name varchar(100) UNIQUE NOT NULL);
    CREATE TABLE categories (id serial PRIMARY KEY, name varchar(100) UNIQUE NOT NULL);
    CREATE TABLE accounts (
      id serial PRIMARY KEY, login varchar(50) UNIQUE NOT NULL, name varchar(100) NOT NULL,
      role text NOT NULL CHECK (role IN ('admin','operator','dispatcher','technician')),
      password_hash text NOT NULL, site_id int NOT NULL REFERENCES sites, active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE sessions (
      token_hash text PRIMARY KEY, account_id int NOT NULL REFERENCES accounts, expires_at timestamptz NOT NULL
    );
    CREATE TABLE equipment (
      id serial PRIMARY KEY, inventory_no varchar(50) UNIQUE NOT NULL, name varchar(100) NOT NULL,
      model varchar(100) NOT NULL DEFAULT '', site_id int NOT NULL REFERENCES sites, active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE requests (
      id serial PRIMARY KEY, equipment_id int NOT NULL REFERENCES equipment, author_id int NOT NULL REFERENCES accounts,
      description varchar(500) NOT NULL CHECK (length(trim(description))>0),
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','assigned','working','review','closed','cancelled')),
      technician_id int REFERENCES accounts, category_id int REFERENCES categories,
      priority text CHECK (priority IN ('low','medium','high')), due_at timestamptz,
      version int NOT NULL DEFAULT 1 CHECK (version>0), created_at timestamptz NOT NULL DEFAULT now(),
      retry_key varchar(100), initial_description varchar(500), UNIQUE (author_id, retry_key),
      CHECK (status IN ('new','cancelled') OR (technician_id IS NOT NULL AND category_id IS NOT NULL AND
              priority IS NOT NULL AND due_at IS NOT NULL))
    );
    CREATE TABLE request_events (
      id serial PRIMARY KEY, request_id int NOT NULL REFERENCES requests, actor_id int NOT NULL REFERENCES accounts,
      action text NOT NULL, previous_status text, next_status text NOT NULL, version int NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT now(), reason varchar(500), UNIQUE(request_id,version)
    );
    CREATE TABLE work_log (
      id serial PRIMARY KEY, request_id int NOT NULL REFERENCES requests, author_id int NOT NULL REFERENCES accounts,
      version int NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL CHECK (kind IN ('comment','result')),
      text varchar(500) NOT NULL CHECK (length(trim(text))>0), UNIQUE(request_id,version),
      FOREIGN KEY(request_id,version) REFERENCES request_events(request_id,version)
    );
    CREATE TABLE audit (
      id serial PRIMARY KEY, actor_id int NOT NULL REFERENCES accounts, action text NOT NULL,
      entity text NOT NULL, entity_id int NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX requests_technician ON requests(technician_id,id);
    CREATE INDEX requests_equipment ON requests(equipment_id,id);
    """)


def downgrade():
    op.execute(
        "DROP TABLE audit, work_log, request_events, requests, equipment, sessions, accounts, categories, sites"
    )
