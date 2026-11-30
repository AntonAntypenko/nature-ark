INSERT INTO public.enclosures (name, type, has_heating_system, notes)
SELECT v.name, v.type::enclosure_type, v.has_heating_system, v.notes
FROM (
         VALUES
             ('Вольєр хижаків «Савана»', 'outdoor', true, 'Просторий вольєр із теплим зимовим павільйоном для великих котячих.'),
             ('Ведмежий лісопарк «Тайга»', 'outdoor', false, 'Природний рельєф із басейном та барлогом для бурих ведмедів.'),
             ('Копитна долина «Карпатський луг»', 'outdoor', false, 'Відкритий вигін із навісами та годівницями для сіна.'),
             ('Аквакомплекс «Північна бухта»', 'aquatic', true, 'Басейн із системою фільтрації та охолодження води для ластоногих і птахів.'),
             ('Тропічний павільйон «Джунглі»', 'indoor', true, 'Закритий теплий комплекс із контролем вологості для приматів.'),
             ('Екзотаріум «Пустеля»', 'terrarium', true, 'Тераріум із УФ-освітленням та локальним підігрівом.')
     ) AS v(name, type, has_heating_system, notes)
WHERE NOT EXISTS (
    SELECT 1 FROM public.enclosures e WHERE e.name = v.name
);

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
             ('Вольєр хижаків «Савана»', 'Сімба', 'Африканський лев', 'Panthera leo', 'NA-001', 'male', '2019-05-14', 'healthy', 195.50, 'carnivore', 9.00, 1530.50, true, 'Спокійний, активний у ранкові години. Раз на тиждень розвантажувальний день.'),
             ('Вольєр хижаків «Савана»', 'Нала', 'Африканський лев', 'Panthera leo', 'NA-002', 'female', '2020-08-22', 'healthy', 138.00, 'carnivore', 6.62, 1124.00, true, 'Регулярний ветогляд без відхилень.'),
             ('Ведмежий лісопарк «Тайга»', 'Потап', 'Ведмідь бурий карпатський', 'Ursus arctos', 'NA-003', 'male', '2017-02-10', 'healthy', 285.00, 'omnivore', 15.00, 701.00, false, 'Підвищений апетит восени для накопичення жирового запасу.'),
             ('Копитна долина «Карпатський луг»', 'Буян', 'Олень благородний', 'Cervus elaphus', 'NA-004', 'male', '2021-06-03', 'healthy', 175.00, 'herbivore', 16.00, 221.00, false, 'Сезонне зростання рогів — потребує мінеральних добавок.'),
             ('Копитна долина «Карпатський луг»', 'Зоряна', 'Лама', 'Lama glama', 'NA-005', 'female', '2022-04-18', 'recovery', 118.50, 'herbivore', 10.00, 150.50, false, 'Відновлення після легкої застуди, додатковий контроль раціону.'),
             ('Аквакомплекс «Північна бухта»', 'Нептун', 'Тюлень звичайний', 'Phoca vitulina', 'NA-006', 'male', '2020-03-27', 'healthy', 96.00, 'piscivore', 7.00, 847.50, false, 'Годування проводиться у три підходи з елементами тренінгу.'),
             ('Аквакомплекс «Північна бухта»', 'Аврора', 'Пелікан рожевий', 'Pelecanus onocrotalus', 'NA-007', 'female', '2021-09-11', 'healthy', 10.40, 'piscivore', 2.00, 196.20, true, 'Переведена у теплий басейн на холодний сезон.'),
             ('Тропічний павільйон «Джунглі»', 'Коко', 'Шимпанзе', 'Pan troglodytes', 'NA-008', 'female', '2018-11-05', 'healthy', 44.20, 'omnivore', 4.82, 304.00, true, 'Полюбляє фрукти та кисломолочний сир, потребує збагачення середовища.'),
             ('Тропічний павільйон «Джунглі»', 'Чарлі', 'Капуцин бурий', 'Sapajus apella', 'NA-009', 'male', '2023-01-19', 'quarantine', 3.60, 'omnivore', 0.95, 57.20, true, 'Плановий карантин після переїзду з партнерського зоопарку.'),
             ('Екзотаріум «Пустеля»', 'Тортіла', 'Черепаха шпороносна', 'Centrochelys sulcata', 'NA-010', 'female', '2015-07-30', 'healthy', 42.00, 'herbivore', 3.10, 52.10, true, 'Потребує постійного підігріву 28–30 °C та високої частки клітковини.')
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
         JOIN public.enclosures e ON e.name = v.enclosure_name
    ON CONFLICT (inventory_number) DO UPDATE SET
    enclosure_id = EXCLUDED.enclosure_id,
                                          name = EXCLUDED.name,
                                          species = EXCLUDED.species,
                                          scientific_name = EXCLUDED.scientific_name,
                                          gender = EXCLUDED.gender,
                                          birth_date = EXCLUDED.birth_date,
                                          status = EXCLUDED.status,
                                          weight_kg = EXCLUDED.weight_kg,
                                          diet_type = EXCLUDED.diet_type,
                                          daily_food_norm_kg = EXCLUDED.daily_food_norm_kg,
                                          estimated_daily_cost = EXCLUDED.estimated_daily_cost,
                                          is_winter_heating_required = EXCLUDED.is_winter_heating_required,
                                          notes = EXCLUDED.notes,
                                          updated_at = timezone('utc'::text, now());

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
             ('NA-001', 'Яловичина на кістці', 6.500, 'Основна порція'),
             ('NA-001', 'Яловича печінка', 1.000, 'Джерело вітамінів'),
             ('NA-001', 'Курятина (тушка)', 1.500, NULL),
             ('NA-002', 'Яловичина на кістці', 5.000, NULL),
             ('NA-002', 'Курятина (тушка)', 1.500, NULL),
             ('NA-002', 'Яйця курячі', 2.000, 'Додається до ранкової порції'),
             ('NA-003', 'Риба морожена (хек / минтай)', 3.000, NULL),
             ('NA-003', 'Морква свіжа', 4.000, NULL),
             ('NA-003', 'Яблука свіжі', 3.500, NULL),
             ('NA-003', 'Гарбуз', 3.000, NULL),
             ('NA-003', 'Овес фуражний', 1.500, 'Запарена каша'),
             ('NA-004', 'Сіно лугове', 8.000, NULL),
             ('NA-004', 'Овес фуражний', 2.000, NULL),
             ('NA-004', 'Морква свіжа', 2.500, NULL),
             ('NA-004', 'Буряк столовий', 2.000, NULL),
             ('NA-004', 'Комбікорм гранульований', 1.500, NULL),
             ('NA-005', 'Сіно лугове', 5.500, NULL),
             ('NA-005', 'Капуста білокачанна', 2.000, NULL),
             ('NA-005', 'Морква свіжа', 1.500, NULL),
             ('NA-005', 'Яблука свіжі', 1.000, NULL),
             ('NA-006', 'Риба морожена (хек / минтай)', 4.500, NULL),
             ('NA-006', 'Риба морожена дрібна (мойва / салака)', 2.500, NULL),
             ('NA-007', 'Риба морожена дрібна (мойва / салака)', 1.400, NULL),
             ('NA-007', 'Риба морожена (хек / минтай)', 0.600, NULL),
             ('NA-008', 'Банани', 1.800, NULL),
             ('NA-008', 'Яблука свіжі', 1.200, NULL),
             ('NA-008', 'Апельсини', 0.800, NULL),
             ('NA-008', 'Сир кисломолочний', 0.400, NULL),
             ('NA-008', 'Молоко пастеризоване', 0.500, NULL),
             ('NA-008', 'Яйця курячі', 2.000, NULL),
             ('NA-009', 'Банани', 0.400, NULL),
             ('NA-009', 'Яблука свіжі', 0.300, NULL),
             ('NA-009', 'Насіння соняшнику', 0.150, NULL),
             ('NA-009', 'Сир кисломолочний', 0.100, NULL),
             ('NA-010', 'Капуста білокачанна', 1.200, NULL),
             ('NA-010', 'Морква свіжа', 0.600, NULL),
             ('NA-010', 'Гарбуз', 0.800, NULL),
             ('NA-010', 'Сіно лугове', 0.500, NULL)
     ) AS v(inventory_number, item_name, qty, notes)
         JOIN public.animals a ON a.inventory_number = v.inventory_number
         JOIN public.inventory_items i ON i.name = v.item_name
    ON CONFLICT (animal_id, inventory_item_id) DO UPDATE SET
    daily_norm_quantity = EXCLUDED.daily_norm_quantity,
                                                      is_active = true,
                                                      notes = EXCLUDED.notes,
                                                      updated_at = timezone('utc'::text, now());

INSERT INTO public.feed_substitutes (
    primary_item_id,
    substitute_item_id,
    conversion_ratio,
    notes
)
SELECT p.id, s.id, v.ratio, v.notes
FROM (
         VALUES
             ('Яловичина на кістці', 'Конина', 1.050, 'Еквівалентна заміна за білком для великих котячих при подорожчанні яловичини.'),
             ('Яловичина на кістці', 'Курятина (тушка)', 1.250, 'Допустима часткова заміна (до 40% тижневого раціону хижаків).'),
             ('Яблука свіжі', 'Гарбуз', 1.150, 'Сезонна заміна для ведмедів та копитних в осінньо-зимовий період.'),
             ('Риба морожена (хек / минтай)', 'Риба морожена дрібна (мойва / салака)', 1.100, 'Вища жирність мойви компенсує різницю в енергетичній цінності.'),
             ('Овес фуражний', 'Пшениця фуражна', 0.950, 'Допустима заміна для копитних за погодженням із зоотехніком.')
     ) AS v(primary_name, substitute_name, ratio, notes)
         JOIN public.inventory_items p ON p.name = v.primary_name
         JOIN public.inventory_items s ON s.name = v.substitute_name
    ON CONFLICT (primary_item_id, substitute_item_id) DO UPDATE SET
    conversion_ratio = EXCLUDED.conversion_ratio,
                                                             notes = EXCLUDED.notes,
                                                             updated_at = timezone('utc'::text, now());