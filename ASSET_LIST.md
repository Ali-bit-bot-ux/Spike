# ASSET_LIST — Spike

> Инвентарь ассетов, пайплайн и правила именования. Версия: 1.0 (2026-11-09).

## 1. Что уже есть

- Референс The Spike (скриншот пользователя) — только для стиля, в релиз не входит.
- Пустая папка `refs/` под дополнительные референсы.
- Кода и игровых ассетов нет; `app/` — песочница, её ассеты не считаются релизными.

## 2. Мастера от пользователя

Нужно минимум:

1. 2–5 референсов аниме-стиля и поз (можно скриншоты, не файлы игры).
2. 1–3 референса кортов (зал, пляж, ночь) — опционально.
3. Пожелания по персонажам, если есть.

Не просить десятки файлов: остальное агент делает сам через ImageGen, код и атласы.

## 2.1 Пять главных мастер-ассетов (сгенерировать первыми)

Цель — закрыть стиль-тест и вертикальный срез, не тратя время на 8 героев сразу.

**Статус 2026-11-09: все 5 файлов получены.** A-poses вышли фронтальными (не side-view), pose sheet — side-view. План: A-poses — портреты/выбор героя, pose sheet — игровые позы; зал — задник с собственной сеткой и линиями.

| # | Файл | Что | Зачем |
|---|---|---|---|
| 1 | `hero_kira_apose.png` | Kira, side-view A-pose, прозрачный фон | База для рига и стиля |
| 2 | `hero_kira_poses.png` | Kira, 6 поз: idle, run, jump, serve, receive, spike | Стиль-тест и проверка консистентности |
| 3 | `hero_ren_apose.png` | Ren, side-view A-pose | Второй герой, проверка пайплайна |
| 4 | `hero_taro_apose.png` | Taro, side-view A-pose | Третий стартовый герой, силуэт |
| 5 | `court_gym_bg.png` | Пустой школьный зал, 1920×1080 | Основной корт вертикального среза |

Куда класть: `assets/masters/` с точными именами.

### 1. Kira, side-view A-pose

- Полный рост, вид сбоку, лицом вправо.
- Руки чуть отведены от корпуса, ноги на ширине плеч, конечности не слипаются.
- Прозрачный PNG, 2048×2048 или 2048×3072, ступни не обрезаны, 100 px запаса.
- Форма: зелёно-чёрная волейбольная, короткие светлые волосы, повязка.
- Плоский cel-shading, чистый контур, без жёстких теней и фона.

Prompt:
```text
original anime volleyball game character, full body, side view facing right, A-pose,
arms slightly away from torso, legs shoulder-width apart, separated limbs,
clean flat cel shading, crisp line art, no extreme shadows, isolated on transparent background,
transparent PNG, high resolution, green and black volleyball uniform, short blonde hair,
sport headband, athletic build, original design, no text, no logo
```

Negative:
```text
background, scenery, text, watermark, logo, extra limbs, fused limbs, cropped feet,
realistic, 3D render, photorealistic, heavy shadows, multiple characters
```

### 2. Kira, лист из 6 поз

- Один и тот же персонаж, одна форма, один масштаб.
- Позы: idle, run, jump, serve, receive, spike.
- Белый фон, 6 поз в ряд, без подписей.
- 3072×1024 или 3072×2048, одинаковый seed/LoRA.

Prompt:
```text
anime volleyball character sheet, same original character, side view, six full-body poses in one row:
idle, run, jump, serve, receive, spike, consistent green and black uniform, short blonde hair,
headband, flat cel shading, clean line art, white background, equal scale and spacing,
no text, no labels
```

Negative:
```text
different outfits, different hair, background, text, labels, merged poses,
cropped limbs, extra characters, realistic, 3D
```

### 3. Ren, side-view A-pose

Тот же шаблон, что Kira, но:

- Красная форма, тёмные волосы, лёгкое телосложение.
- Силуэт быстрый, наклон вперёд, высокие носки.

Файл: `hero_ren_apose.png`.

### 4. Taro, side-view A-pose

Тот же шаблон, что Kira, но:

- Оранжевая форма, коричневые волосы, наколенники.
- Крепкое телосложение, низкая стойка, широкие плечи.

Файл: `hero_taro_apose.png`.

### 5. Пустой школьный зал

- 1920×1080, 16:9, вид сбоку, без персонажей.
- Деревянный пол, синие стены, красные шторы, сетка по центру, белые линии.
- Верхние 15% спокойные — там будет HUD.
- Без текста, логотипов и чужих персонажей.

Prompt:
```text
2D anime volleyball gym background, side view, empty school gym, wooden floor,
blue walls, red curtains, volleyball net in the center, white court lines,
flat cel shading, clean lines, no characters, no people, no text, no logos,
16:9, 1920x1080, calm top area for HUD
```

Negative:
```text
characters, people, text, logos, realistic photo, 3D, extreme perspective, clutter, dark shadows
```

### Что пока не генерировать

- UI, кнопки, шкалы, иконки — быстрее и чище сделать кодом/вектором.
- Мяч, сетку, линии корта — простые спрайты/код.
- VFX — код и частицы.
- Остальных 5 героев — только после утверждения стиль-теста.
- Пляж и ночную арену — после того, как зал заработает в игре.

### Консистентность

- Один чекпоинт, один LoRA/character reference, один seed на серию.
- ControlNet OpenPose для листа поз.
- Inpainting для скрытых суставов, спины под волосами и слоёв одежды.
- Aseprite — нарезка, пивоты, экспорт слоёв; атлас — отдельным шагом.
- Скины — Img2Img + ControlNet (inpaint/tile) поверх готовой детали, чтобы форма и пивоты не менялись.

## 2.2 Полученные производные (2026-11-09)

- `pose_kira_1..6.png` — 6 поз Kira, альфа, вырезаны `app/tools/slice-poses.mjs` из `hero_kira_poses.png`.
- `ball_volley.png` — мяч из листа, альфа, 91×91.
- `pose_kira_manifest.json` — bbox/размеры, только для пайплайна, не шипить.
- A-poses (`hero_kira/ren/taro_apose.png`) — прозрачные, используются в титуле/выборе; фронтальные.
- `court_gym_bg.png` — RGB-фон, используется как задник; сетка и линии рисуются поверх.

## 3. Персонажи

8 героев, один общий риг, 11 клипов на героя. Приоритет:

| Приоритет | Герои | Зачем |
|---|---|---|
| P0 | kira, ren, taro | Стартовые, вертикальный срез |
| P1 | mika, sora, yui | Середина карьеры |
| P2 | aoi, kaito | Финал и босс |

Клипы: idle, run, jump, serve, receive, set, spike, block, hit, celebrate, defeated.

Объём: 8 × 11 × 5–7 кадров ≈ 440–616 кадров. Атлас 2048×2048 на героя (или 1–2), альфа, отступ 2 px.

## 4. Корты

| id | Файлы | Приоритет |
|---|---|---|
| gym | фон 1280×720/1920×1080, панели, шторы, пол, линии, сетка | P0 |
| beach | фон, небо, море, песок, пальмы, линии, сетка | P1 |
| night | фон, трибуны, прожекторы, пол, линии, сетка | P2 |

- Сетка, линии, мяч — отдельные слои/спрайты.
- Без игровых модификаторов.

## 5. UI

- Логотип `SPIKE` (i18n-строка + оригинальный знак).
- Кнопки: `PLAY`, `JUMP`, `HIT`, `BLOCK`, `SPECIAL`, `NEXT`, `RETRY`, `HUB`, `BUY`, `EQUIP`.
- Иконки: пауза, звук, настройки, магазин, тренировка, быстрый матч, звезда, монета, замок, стрелки, язык, сброс.
- Шкалы: счёт (диагональные), способность, прогресс.
- Панели: титул, хаб, результаты, магазин, настройки, пауза, тренировка, rotate gate.
- Иконки способностей 8 шт.
- Атлас UI 2048×2048, 9-slice для панелей.

## 6. VFX

- `fx_ball_trail`, `fx_hit_spark`, `fx_dust`, `fx_block_flash`, `fx_net_ripple`, `fx_ability_aura`, `fx_score_burst`, `fx_match_point`, `fx_coin`, `fx_star`, `fx_confetti`, `fx_whistle`.
- 4–8 кадров, аддитивное свечение, пул.

## 7. Аудио

| Тип | Кол-во | Примеры |
|---|---|---|
| Музыка | 3 | gym, beach, night |
| SFX | 18 | hit, receive, set, spike, block, whistle, point, win, lose, ui_click, ability, step, crowd, net, coin, star, countdown, rotate |

- Формат OGG + MP3 fallback или только OGG, если поддержка достаточная.
- Громкость нормализовать; музыка 60–90 с, луп.

## 8. Шрифты

- 1–2 WOFF2: текст (Rubik или аналог с кириллицей) и display (пиксельный/аркадный с проверенной кириллицей).
- Лицензия OFL, локально, без CDN.
- Проверка покрытия Latin + Cyrillic, бюджет ≤120 КБ.

## 9. Маркетинг

- Обложка 1920×1080.
- Портрет 800×1200.
- Квадрат 800×800.
- 4–6 скриншотов 1280×720.
- Видео 10–15 с, landscape + portrait, MP4/H.264, без звука или с музыкой.
- Описание EN, теги, управление.

## 10. Именование

```
hero_<id>_<clip>_<nn>.png
court_<id>_bg.png
court_<id>_net.png
ui_<name>.png
ui_icon_<name>.png
fx_<name>_<nn>.png
audio_<name>.ogg
font_<family>_<weight>.woff2
```

- Только нижний регистр, латиница, дефисы/подчёркивания.
- Никаких пробелов и кириллицы в именах файлов.

## 11. Форматы и размеры

| Тип | Формат | Размер |
|---|---|---|
| Спрайты | PNG, альфа | 1x/2x, атлас ≤2048 |
| Фоны | PNG → WebP на сборке | 1280×720, 1920×1080 |
| UI | PNG/SVG-исходник | 9-slice, атлас |
| Аудио | OGG | 44.1 kHz, mono/stereo |
| Шрифты | WOFF2 | subset Latin+Cyrillic |

## 12. Пайплайн

1. Стиль-тест 1 героя + 1 корт.
2. Утверждение.
3. Общий риг, 8 героев.
4. Нарезка, атласы, сжатие.
5. Интеграция в игру.
6. Проверка альфы, размеров, веса, отсутствия `__MISSING`.
7. Запись в `ASSET_LICENSES.md`.
8. Визуальный QA на 1280×720 и 844×390.

## 13. Заглушки

- В dev допустимы цветные примитивы с подписями.
- В релизном пути заглушек быть не должно.
- Заглушка не считается ассетом и не попадает в лицензии.
- Перед Gate 3 — аудит: нет placeholder-файлов, нет `__MISSING`.

## 14. Бюджет

- Первичная загрузка ≤20 МБ, цель ≤12 МБ.
- Атласы персонажей — основной вес; следить за 2048×2048 и сжатием.
- Фоны — WebP на сборке, исходники PNG в репозитории.
- Аудио — 3 лупа + 18 SFX, ≤5 МБ.
- Шрифты — ≤120 КБ.

## 15. Чек-лист

- [ ] 8 героев × 11 клипов.
- [ ] 3 корта.
- [ ] UI-атлас и иконки.
- [ ] 12 VFX.
- [ ] 3 музыкальных лупа, 18 SFX.
- [ ] Шрифт с Latin + Cyrillic.
- [ ] Обложки и скриншоты.
- [ ] Все файлы в `ASSET_LICENSES.md`.
- [ ] Нет заглушек в релизе.
- [ ] Вес в бюджете.
