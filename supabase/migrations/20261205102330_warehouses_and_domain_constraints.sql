CREATE TYPE storage_zone_type AS ENUM (
  'dry',
  'refrigerated',
  'freezer',
  'ambient'
);

CREATE TABLE IF NOT EXISTS public.warehouses (
                                                 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL UNIQUE,
    zone_type storage_zone_type NOT NULL DEFAULT 'dry',
    capacity_m3 NUMERIC(10, 2) NOT NULL CHECK (capacity_m3 > 0),
    temperature_min NUMERIC(5, 2),
    temperature_max NUMERIC(5, 2),
    monthly_operating_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (monthly_operating_cost >= 0),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CHECK (
              temperature_min IS NULL
              OR temperature_max IS NULL
              OR temperature_max >= temperature_min
          )
    );

ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read warehouses"
  ON public.warehouses FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage warehouses"
  ON public.warehouses FOR ALL TO authenticated USING (true) WITH CHECK (true);

INSERT INTO public.warehouses (
    name,
    zone_type,
    capacity_m3,
    temperature_min,
    temperature_max,
    monthly_operating_cost,
    notes
)
SELECT
    v.name,
    v.zone_type::storage_zone_type,
    v.capacity_m3,
    v.temperature_min,
    v.temperature_max,
    v.monthly_operating_cost,
    v.notes
FROM (
         VALUES
             ('Сухий ангар №1 (грубі корми)', 'dry', 30.00, 5.00, 22.00, 3200.00, 'Критий вентильований ангар для тюкованого сіна та соломи з контролем вологості.'),
             ('Склад концентратів і зернових', 'dry', 8.00, 8.00, 20.00, 1800.00, 'Сухе герметичне приміщення для гранульованих пелет, вівса та насіння.'),
             ('Холодильна камера (овочі та фрукти)', 'refrigerated', 12.00, 2.00, 6.00, 8500.00, 'Промислова холодильна камера для коренеплодів, свіжої зелені, овочів і фруктів.'),
             ('Морозильна камера (м''ясо та риба)', 'freezer', 8.00, -20.00, -18.00, 11200.00, 'Низькотемпературна морозильна камера глибокого зберігання для хижаків та морських ссавців.')
     ) AS v(name, zone_type, capacity_m3, temperature_min, temperature_max, monthly_operating_cost, notes)
WHERE NOT EXISTS (
    SELECT 1 FROM public.warehouses w WHERE w.name = v.name
);

ALTER TABLE public.animals
    ADD COLUMN IF NOT EXISTS bcs_score SMALLINT CHECK (bcs_score BETWEEN 1 AND 10);

ALTER TABLE public.inventory_items
    ADD COLUMN IF NOT EXISTS warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS dry_matter_percent NUMERIC(5, 2) NOT NULL DEFAULT 85.00
    CHECK (dry_matter_percent > 0 AND dry_matter_percent <= 100),
    ADD COLUMN IF NOT EXISTS shelf_life_days INTEGER
    CHECK (shelf_life_days > 0),
    ADD COLUMN IF NOT EXISTS density_kg_m3 NUMERIC(8, 2) NOT NULL DEFAULT 500.00
    CHECK (density_kg_m3 > 0);

CREATE INDEX IF NOT EXISTS idx_inventory_items_warehouse_id
    ON public.inventory_items(warehouse_id);

ALTER TABLE public.feed_substitutes
    ADD COLUMN IF NOT EXISTS transition_days INTEGER NOT NULL DEFAULT 14
    CHECK (transition_days >= 0);

UPDATE public.animals SET bcs_score = 5 WHERE bcs_score IS NULL;
UPDATE public.animals SET bcs_score = 6 WHERE inventory_number IN ('NA-001', 'NA-004');
UPDATE public.animals SET bcs_score = 4 WHERE inventory_number = 'NA-006';
UPDATE public.animals SET bcs_score = 7 WHERE inventory_number = 'NA-007';

UPDATE public.inventory_items i
SET
    warehouse_id = (SELECT id FROM public.warehouses WHERE name = v.warehouse_name),
    dry_matter_percent = v.dm,
    shelf_life_days = v.shelf_days,
    density_kg_m3 = v.density
    FROM (
  VALUES
    ('Сіно лугове', 'Сухий ангар №1 (грубі корми)', 88.00, 365, 120.00),
    ('Сіно люцернове', 'Сухий ангар №1 (грубі корми)', 89.00, 365, 130.00),
    ('Комбікорм гранульований', 'Склад концентратів і зернових', 90.00, 150, 650.00),
    ('Овес фуражний', 'Склад концентратів і зернових', 89.00, 365, 500.00),
    ('Насіння соняшнику', 'Склад концентратів і зернових', 92.00, 180, 420.00),
    ('Морква свіжа', 'Холодильна камера (овочі та фрукти)', 12.00, 30, 550.00),
    ('Буряк столовий', 'Холодильна камера (овочі та фрукти)', 13.00, 45, 600.00),
    ('Капуста білокачанна', 'Холодильна камера (овочі та фрукти)', 9.00, 30, 450.00),
    ('Гарбуз', 'Холодильна камера (овочі та фрукти)', 10.00, 60, 480.00),
    ('Яблука свіжі', 'Холодильна камера (овочі та фрукти)', 15.00, 21, 520.00),
    ('Огірки свіжі', 'Холодильна камера (овочі та фрукти)', 5.00, 10, 550.00),
    ('Зелень листова (салат / шпинат)', 'Холодильна камера (овочі та фрукти)', 7.00, 5, 220.00),
    ('Банани', 'Холодильна камера (овочі та фрукти)', 25.00, 7, 420.00),
    ('Апельсини', 'Холодильна камера (овочі та фрукти)', 13.00, 14, 550.00),
    ('Сир кисломолочний', 'Холодильна камера (овочі та фрукти)', 22.00, 7, 850.00),
    ('Яйця курячі', 'Холодильна камера (овочі та фрукти)', 24.00, 21, 4000.00),
    ('Яловичина на кістці', 'Морозильна камера (м''ясо та риба)', 30.00, 90, 750.00),
    ('Конина', 'Морозильна камера (м''ясо та риба)', 28.00, 90, 780.00),
    ('Яловича печінка', 'Морозильна камера (м''ясо та риба)', 29.00, 60, 900.00),
    ('Курятина (тушка)', 'Морозильна камера (м''ясо та риба)', 32.00, 90, 720.00),
    ('Оселедець / скумбрія морожена', 'Морозильна камера (м''ясо та риба)', 33.00, 120, 800.00),
    ('Риба морожена (хек / минтай)', 'Морозильна камера (м''ясо та риба)', 20.00, 120, 780.00),
    ('Риба морожена дрібна (мойва / салака)', 'Морозильна камера (м''ясо та риба)', 22.00, 120, 750.00)
) AS v(item_name, warehouse_name, dm, shelf_days, density)
WHERE i.name = v.item_name;

UPDATE public.feed_substitutes
SET transition_days = 7
WHERE primary_item_id IN (
    SELECT i.id
    FROM public.inventory_items i
             JOIN public.warehouses w ON w.id = i.warehouse_id
    WHERE w.zone_type IN ('freezer', 'refrigerated')
);