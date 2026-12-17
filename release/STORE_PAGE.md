# Spike — материалы для страницы CrazyGames

Заполнить в Developer Portal при загрузке. Обложки лежат рядом: `cover-landscape.png` (1920×1080), `cover-portrait.png` (800×1200), `cover-square.png` (800×800). Сборка: `spike-build.zip` (содержимое `app/dist`, `index.html` в корне архива).

## Превью-видео

- `preview-landscape.mp4` — 1920×1080 (16:9), 17,5 с, 30 fps, без звука, первая секунда — обложка.
- `preview-portrait.mp4` — 1080×1620 (2:3), 17,5 с, 30 fps, без звука, кадр следует за мячом.
- Это настоящий геймплей: играет бот, кадры сняты по одному с холста игры (`app/tools/record.mjs`).

## Название

**Spike** — рабочее. Перед отправкой проверь поиском на CrazyGames, что название не занято; запасные варианты: **Spike Rally**, **Pixel Spike Volleyball**, **Summer Cup Volleyball**.

## Короткое описание (EN)

Pixel 2v2 volleyball: read the ball, time your spike and win the Summer Cup.

## Описание (EN)

Jump, time it, SMASH! Spike is a fast pixel-art 2v2 volleyball game where timing is everything.

Stand on the landing marker to receive, let your partner set the ball, then jump and hit at the very top for a PERFECT super spike with hitstop, slow motion and screen shake. Pass to your partner instead, tip the ball over a block, or serve a wobbling float ball.

Climb the Summer Cup: 10 matches from the school gym to the beach and the night arena, rivals with their own lines, and two bosses — the wall Mika and captain Kaito. Beat them to unlock new heroes and new moves. Train serve, spike and receive in drills, and earn up to 3 stars per match.

- Timing-based spike, receive and serve: EARLY, GOOD, PERFECT
- 8 heroes, 3 courts, 10-match story with 2 bosses
- Tip and float serve unlocked by beating the bosses
- Original chiptune music and pixel art
- Works on desktop and mobile, English and Russian

## Описание (RU)

Прыжок, тайминг, СМЭШ! Spike — быстрый пиксельный волейбол 2 на 2, где решает тайминг.

Встань в метку, чтобы принять мяч, дай партнёру выдать пас — и прыгай: удар на самом пике даёт ИДЕАЛЬНЫЙ суперудар с заморозкой кадра, замедлением и тряской. Можно отдать пас партнёру, скинуть мяч через блок или подать порхающий планер.

Пройди Летний кубок: 10 матчей — от школьного зала до пляжа и ночной арены, соперники со своими репликами и два босса — стена Мика и капитан Кайто. Побеждай, чтобы открыть новых героев и приёмы. Тренируй подачу, смэш и приём и собирай до 3 звёзд за матч.

## Управление (Controls)

Keyboard / Клавиатура:
- A / D — move / ходьба
- W — jump / прыжок
- J (or Space) — hit: serve, receive, spike / удар: подача, приём, смэш
- I — pass to partner; at the net in the air — tip (after Mika); on your serve — float (after Kaito) / пас партнёру; в прыжке у сетки — скидка; на подаче — планер
- K — block / блок
- L — hero SUPER / суперспособность
- Esc / P — pause / пауза

Mobile / Телефон: stick on the left, buttons HIT, JUMP, PASS, BLOCK, SUPER on the right.

## Теги (подобрать из списка портала)

Volleyball, Sports, Pixel, Arcade, Casual, Timing. Не ставить «2 Player»: игра только против ИИ.

## Ответы для формы отправки

- Orientation: landscape (в портрете — экран «поверни устройство» + PLAY ANYWAY).
- Mobile: yes (touch controls).
- Data Module / Progress Save: **Yes, using the Data Module from the CrazyGames SDK**.
- Ads: rewarded only (second chance at opponent match point, SUPER refill once per match), no midgame, no ads during the first 2 matches.
- Languages: English, Russian.
- External requests: only the CrazyGames SDK.
- Content: no violence, no gambling, no chat/UGC, no personal data.
