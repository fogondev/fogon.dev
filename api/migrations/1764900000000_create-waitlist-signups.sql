-- Up Migration

CREATE TABLE waitlist_signups (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text        NOT NULL,
  source      text        NOT NULL DEFAULT 'hero',
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT waitlist_signups_email_key UNIQUE (email),
  CONSTRAINT waitlist_signups_email_lower CHECK (email = lower(email)),
  CONSTRAINT waitlist_signups_email_len CHECK (char_length(email) <= 254),
  CONSTRAINT waitlist_signups_source_fmt CHECK (source ~ '^[a-z][a-z0-9_-]{0,31}$')
);

-- Down Migration

DROP TABLE waitlist_signups;
