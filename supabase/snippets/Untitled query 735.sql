-- 1. Ensure pgcrypto extension is active for password hashing
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Seed default administrator credentials
DO $$
DECLARE
    admin_id UUID := gen_random_uuid();
    admin_email TEXT := 'admin@natureark.com';
    admin_password TEXT := 'Admin123456!';
BEGIN
    -- Check if user already exists to prevent duplicate key violations
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = admin_email) THEN
        INSERT INTO auth.users (
            instance_id,
            id,
            aud,
            role,
            email,
            encrypted_password,
            email_confirmed_at,
            raw_app_meta_data,
            raw_user_meta_data,
            created_at,
            updated_at,
            confirmation_token,
            recovery_token
        ) VALUES (
            '00000000-0000-0000-0000-000000000000',
            admin_id,
            'authenticated',
            'authenticated',
            admin_email,
            crypt(admin_password, gen_salt('bf')),
            timezone('utc'::text, now()),
            '{"provider":"email","providers":["email"]}',
            '{"full_name":"Super Admin","role":"admin"}',
            timezone('utc'::text, now()),
            timezone('utc'::text, now()),
            '',
            ''
        );

        -- Insert matching identity record required by Supabase Auth engine
        INSERT INTO auth.identities (
            id,
            user_id,
            identity_data,
            provider,
            provider_id,
            last_sign_in_at,
            created_at,
            updated_at
        ) VALUES (
            admin_id,
            admin_id,
            format('{"sub":"%s","email":"%s"}', admin_id::text, admin_email)::jsonb,
            'email',
            admin_id::text,
            timezone('utc'::text, now()),
            timezone('utc'::text, now()),
            timezone('utc'::text, now())
        );
    END IF;
END $$;