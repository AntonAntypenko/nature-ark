CREATE TABLE IF NOT EXISTS public.system_settings (
                                                      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    zoo_name VARCHAR(200) NOT NULL DEFAULT 'NatureArk Zoo',
    region VARCHAR(100) NOT NULL DEFAULT 'Київська область',
    city VARCHAR(100) DEFAULT 'Київ',
    warning_overpay_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (warning_overpay_percent >= 0),
    critical_overpay_percent NUMERIC(5, 2) NOT NULL DEFAULT 15.00 CHECK (critical_overpay_percent > warning_overpay_percent),
    critical_stock_days INTEGER NOT NULL DEFAULT 4 CHECK (critical_stock_days >= 1),
    target_stock_days INTEGER NOT NULL DEFAULT 14 CHECK (target_stock_days > critical_stock_days),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

INSERT INTO public.system_settings (id)
VALUES (1)
    ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read system_settings"
  ON public.system_settings FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow manage system_settings"
  ON public.system_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);