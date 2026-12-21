ALTER TABLE core.app_user
    ADD COLUMN avatar text,
    ADD COLUMN theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark'));
