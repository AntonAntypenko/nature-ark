INSERT INTO public.inventory_items (
    name, category, unit, target_stock, current_stock, cpv_code, prozorro_keywords
)
SELECT
    'Оселедець / скумбрія морожена', 'feed', 'kg', 180.00, 0, '15221000-3', ARRAY['оселедець', 'скумбрія', 'риба морожена']
WHERE NOT EXISTS (
    SELECT 1 FROM public.inventory_items WHERE name = 'Оселедець / скумбрія морожена'
    );

INSERT INTO public.inventory_items (
    name, category, unit, target_stock, current_stock, cpv_code, prozorro_keywords
)
SELECT
    'Сіно люцернове', 'feed', 'kg', 500.00, 0, '03114200-8', ARRAY['люцерна', 'сіно люцернове', 'сіно']
WHERE NOT EXISTS (
    SELECT 1 FROM public.inventory_items WHERE name = 'Сіно люцернове'
    );

INSERT INTO public.inventory_items (
    name, category, unit, target_stock, current_stock, cpv_code, prozorro_keywords
)
SELECT
    'Зелень листова (салат / шпинат)', 'feed', 'kg', 80.00, 0, '03221000-6', ARRAY['салат', 'шпинат', 'зелень', 'пекінська']
WHERE NOT EXISTS (
    SELECT 1 FROM public.inventory_items WHERE name = 'Зелень листова (салат / шпинат)'
    );

INSERT INTO public.inventory_items (
    name, category, unit, target_stock, current_stock, cpv_code, prozorro_keywords
)
SELECT
    'Огірки свіжі', 'feed', 'kg', 100.00, 0, '03221270-3', ARRAY['огірки', 'огірок']
WHERE NOT EXISTS (
    SELECT 1 FROM public.inventory_items WHERE name = 'Огірки свіжі'
    );

UPDATE public.inventory_items SET target_stock = 1400.00 WHERE name = 'Сіно лугове';
UPDATE public.inventory_items SET target_stock = 260.00 WHERE name = 'Яловичина на кістці';
UPDATE public.inventory_items SET target_stock = 320.00 WHERE name = 'Морква свіжа';
UPDATE public.inventory_items SET target_stock = 200.00 WHERE name = 'Комбікорм гранульований';

UPDATE public.expense_items SET animal_id = NULL, enclosure_id = NULL;
DELETE FROM public.feeding_logs;
DELETE FROM public.diet_norms;
DELETE FROM public.animals;
DELETE FROM public.enclosures;

INSERT INTO public.enclosures (name, type, has_heating_system, notes)
VALUES
    ('Вольєр хижаків «Савана»', 'outdoor', true, 'Просторий вольєр із теплим зимовим павільйоном для африканських левів.'),
    ('Гірський вольєр «Гімалаї»', 'outdoor', false, 'Скелястий рельєф із укриттями на висоті для снігового барса.'),
    ('Слоновник «Азійський простір»', 'outdoor', true, 'Великий вигін із піщаним покриттям, купальнею та опалюваним зимовим залом.'),
    ('Павільйон «Африканська савана»', 'outdoor', true, 'Високий теплий жирафник і просторий вигін для білого носорога.'),
    ('Тропічний павільйон «Джунглі»', 'indoor', true, 'Закритий комплекс із контролем температури, вологості та конструкціями для лазіння людиноподібних мавп.'),
    ('Аквакомплекс «Північна бухта»', 'aquatic', false, 'Глибокий басейн із системою фільтрації та охолодження води для полярних і морських ссавців.');

INSERT INTO public.animals (
    enclosure_id,
    name,
    species,
    scientific_name,
    inventory_number,
    gender,
    birth_date,
    status,
    weight_kg,
    diet_type,
    daily_food_norm_kg,
    estimated_daily_cost,
    is_winter_heating_required,
    notes
)
SELECT
    e.id,
    v.name,
    v.species,
    v.scientific_name,
    v.inventory_number,
    v.gender::animal_gender,
    v.birth_date::date,
    v.status::animal_status,
    v.weight_kg,
    v.diet_type::diet_category,
    v.daily_food_norm_kg,
    v.estimated_daily_cost,
    v.is_winter_heating_required,
    v.notes
FROM (
         VALUES
             ('Вольєр хижаків «Савана»', 'Сімба', 'Африканський лев', 'Panthera leo', 'NA-001', 'male', '2019-05-14', 'healthy', 195.50, 'carnivore', 9.00, 1537.90, true, 'Активний у ранкові години. Раз на тиждень проводиться плановий розвантажувальний день.'),
             ('Вольєр хижаків «Савана»', 'Нала', 'Африканський лев', 'Panthera leo', 'NA-002', 'female', '2020-08-22', 'healthy', 138.00, 'carnivore', 6.50, 1078.00, true, 'Утримується в парі з Сімбою, ветогляд без зауважень.'),
             ('Гірський вольєр «Гімалаї»', 'Ірбіс', 'Сніговий барс', 'Panthera uncia', 'NA-003', 'male', '2020-04-12', 'healthy', 48.00, 'carnivore', 3.50, 562.60, false, 'Добре переносить зимові температури, потребує високих полиць для відпочинку.'),
             ('Слоновник «Азійський простір»', 'Хорас', 'Азійський слон', 'Elephas maximus', 'NA-004', 'male', '2011-03-08', 'healthy', 4200.00, 'herbivore', 103.00, 1380.00, true, 'Щоденний догляд за ногами та тренінг захищеного контакту. Взимку критично важливий обігрів залу.'),
             ('Павільйон «Африканська савана»', 'Джамбо', 'Жирафа Ротшильда', 'Giraffa camelopardalis rothschildi', 'NA-005', 'male', '2018-09-19', 'healthy', 1150.00, 'herbivore', 26.50, 490.00, true, 'Полюбляє високо підвішені годівниці. Потребує контролю частки зернових у раціоні.'),
             ('Павільйон «Африканська савана»', 'Балу', 'Білий носоріг', 'Ceratotherium simum', 'NA-006', 'male', '2016-06-25', 'recovery', 2150.00, 'herbivore', 48.00, 614.00, true, 'Відновлення після дрібної травми копита, обмежений вихід на твердий ґрунт.'),
             ('Тропічний павільйон «Джунглі»', 'Тоні', 'Західна рівнинна горила', 'Gorilla gorilla gorilla', 'NA-007', 'male', '2014-08-09', 'healthy', 172.00, 'omnivore', 12.60, 784.20, true, 'Домінантний самець, потребує щоденного харчового збагачення середовища.'),
             ('Тропічний павільйон «Джунглі»', 'Джулія', 'Борнейський орангутан', 'Pongo pygmaeus', 'NA-008', 'female', '2021-01-15', 'quarantine', 52.00, 'omnivore', 4.72, 313.20, true, 'Плановий карантин після прибуття за програмою обміну EEP.'),
             ('Аквакомплекс «Північна бухта»', 'Умка', 'Білий ведмідь', 'Ursus maritimus', 'NA-009', 'female', '2017-11-28', 'healthy', 310.00, 'carnivore', 12.00, 1522.50, false, 'Раціон адаптується сезонно зі збільшенням частки жирної морської риби.'),
             ('Аквакомплекс «Північна бухта»', 'Нептун', 'Каліфорнійський морський лев', 'Zalophus californianus', 'NA-010', 'male', '2019-06-10', 'healthy', 240.00, 'piscivore', 10.00, 1199.00, false, 'Годування у три сесії під час медичних тренінгів, контроль свіжості риби.')
     ) AS v(
            enclosure_name,
            name,
            species,
            scientific_name,
            inventory_number,
            gender,
            birth_date,
            status,
            weight_kg,
            diet_type,
            daily_food_norm_kg,
            estimated_daily_cost,
            is_winter_heating_required,
            notes
    )
         JOIN public.enclosures e ON e.name = v.enclosure_name;

INSERT INTO public.diet_norms (
    animal_id,
    inventory_item_id,
    daily_norm_quantity,
    is_active,
    notes
)
SELECT a.id, i.id, v.qty, true, v.notes::text
FROM (
         VALUES
             ('NA-001', 'Яловичина на кістці', 5.500, 'Основна порція на кістці'),
             ('NA-001', 'Конина', 1.500, NULL),
             ('NA-001', 'Яловича печінка', 0.800, 'Джерело вітаміну A'),
             ('NA-001', 'Курятина (тушка)', 1.200, NULL),
             ('NA-002', 'Яловичина на кістці', 4.500, NULL),
             ('NA-002', 'Курятина (тушка)', 1.500, NULL),
             ('NA-002', 'Яловича печінка', 0.500, NULL),
             ('NA-003', 'Конина', 1.500, 'Нежирне м''ясо'),
             ('NA-003', 'Яловичина на кістці', 1.200, NULL),
             ('NA-003', 'Курятина (тушка)', 0.800, NULL),
             ('NA-004', 'Сіно лугове', 55.000, 'Основний грубий корм'),
             ('NA-004', 'Сіно люцернове', 15.000, NULL),
             ('NA-004', 'Морква свіжа', 8.000, NULL),
             ('NA-004', 'Буряк столовий', 6.000, NULL),
             ('NA-004', 'Капуста білокачанна', 6.000, NULL),
             ('NA-004', 'Гарбуз', 5.000, NULL),
             ('NA-004', 'Комбікорм гранульований', 4.000, NULL),
             ('NA-004', 'Яблука свіжі', 4.000, 'Використовується під час тренінгів'),
             ('NA-005', 'Сіно люцернове', 12.000, 'Основний корм у підвісних годівницях'),
             ('NA-005', 'Сіно лугове', 4.000, NULL),
             ('NA-005', 'Морква свіжа', 3.000, NULL),
             ('NA-005', 'Огірки свіжі', 2.000, NULL),
             ('NA-005', 'Комбікорм гранульований', 3.000, NULL),
             ('NA-005', 'Овес фуражний', 2.500, 'Додаткова зернова добавка'),
             ('NA-006', 'Сіно лугове', 32.000, 'Основна база раціону'),
             ('NA-006', 'Сіно люцернове', 6.000, NULL),
             ('NA-006', 'Комбікорм гранульований', 4.000, NULL),
             ('NA-006', 'Морква свіжа', 4.000, NULL),
             ('NA-006', 'Яблука свіжі', 2.000, NULL),
             ('NA-007', 'Зелень листова (салат / шпинат)', 2.500, 'Листові овочі — основа раціону'),
             ('NA-007', 'Капуста білокачанна', 2.000, NULL),
             ('NA-007', 'Огірки свіжі', 1.500, NULL),
             ('NA-007', 'Морква свіжа', 1.500, NULL),
             ('NA-007', 'Банани', 2.500, 'Солодка фруктова частина'),
             ('NA-007', 'Яблука свіжі', 1.500, NULL),
             ('NA-007', 'Апельсини', 0.800, NULL),
             ('NA-007', 'Сир кисломолочний', 0.300, NULL),
             ('NA-008', 'Зелень листова (салат / шпинат)', 1.200, NULL),
             ('NA-008', 'Огірки свіжі', 1.000, NULL),
             ('NA-008', 'Морква свіжа', 0.800, NULL),
             ('NA-008', 'Яблука свіжі', 0.800, NULL),
             ('NA-008', 'Банани', 0.600, NULL),
             ('NA-008', 'Насіння соняшнику', 0.200, 'Для харчового збагачення'),
             ('NA-008', 'Яйця курячі', 2.000, NULL),
             ('NA-009', 'Оселедець / скумбрія морожена', 4.500, 'Основне джерело жирів'),
             ('NA-009', 'Риба морожена (хек / минтай)', 2.500, NULL),
             ('NA-009', 'Яловичина на кістці', 2.500, NULL),
             ('NA-009', 'Морква свіжа', 1.500, NULL),
             ('NA-009', 'Яблука свіжі', 1.000, NULL),
             ('NA-010', 'Оселедець / скумбрія морожена', 5.000, 'Базова морська риба'),
             ('NA-010', 'Риба морожена дрібна (мойва / салака)', 3.000, NULL),
             ('NA-010', 'Риба морожена (хек / минтай)', 2.000, NULL)
     ) AS v(inventory_number, item_name, qty, notes)
         JOIN public.animals a ON a.inventory_number = v.inventory_number
         JOIN public.inventory_items i ON i.name = v.item_name;

INSERT INTO public.feed_substitutes (
    primary_item_id,
    substitute_item_id,
    conversion_ratio,
    notes
)
SELECT p.id, s.id, v.ratio, v.notes
FROM (
         VALUES
             ('Оселедець / скумбрія морожена', 'Риба морожена дрібна (мойва / салака)', 1.150, 'Допустима часткова заміна для ластоногих та білого ведмедя за умови додавання вітаміну E/B1.'),
             ('Сіно люцернове', 'Сіно лугове', 1.150, 'Часткове змішування для слонів і носорогів; для жираф потрібна перевага люцерни.')
     ) AS v(primary_name, substitute_name, ratio, notes)
         JOIN public.inventory_items p ON p.name = v.primary_name
         JOIN public.inventory_items s ON s.name = v.substitute_name
    ON CONFLICT (primary_item_id, substitute_item_id) DO UPDATE SET
    conversion_ratio = EXCLUDED.conversion_ratio,
                                                             notes = EXCLUDED.notes,
                                                             updated_at = timezone('utc'::text, now());