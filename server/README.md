# Сервер карточек прогресса (вход через VATSIM)

Небольшой сервер для страницы «Мой прогресс». Он даёт:

- **вход студента и инструктора через VATSIM Connect;**
- **карточку студента, которую ведёт инструктор:** этапы, критерии, вид сессий, итоги;
- **часы в сети из статистики VATSIM** (`api.vatsim.net/v2/members/{CID}/atc`):
  - учитываются позиции `UZTT_*` и `UZTR_*`;
  - часы обновляются при входе и раз в сутки.

Пока в `progress/config.js` пусто, сайт работает как раньше: данные хранятся только в браузере.

Код рассчитан на Cloudflare Workers + D1 (бесплатного тарифа хватает). На другой хостинг его можно перенести: это обычный HTTP-сервер с базой SQLite.

## Установка через панель Cloudflare (без командной строки)

Адрес сервера в примерах — `uztt-progress.vatrus.info` (зона vatrus.info уже в Cloudflare). Имя можно выбрать другое, если на него в DNS нет записи.

1. **База.** Storage & Databases → D1 SQL Database → Create: имя `vatrus-uztt-progress`. Во вкладке Console вставить содержимое `schema.sql` и выполнить. В Tables должны появиться `cards`, `atc`, `sessions`, `oauth_state`.
2. **Сервер.** Workers & Pages → Create → Create Worker (шаблон Hello World), имя `vatrus-uztt-progress` → Deploy → Edit code. Заменить весь код содержимым `src/worker.js` → Deploy.
3. **Привязка базы.** Воркер → Settings (или Bindings) → Add binding → D1 database: имя переменной `DB`, база `vatrus-uztt-progress`.
4. **Переменные.** Settings → Variables and Secrets → Add, тип Text:
   - `SITE_ORIGINS` = `https://jhenya5.github.io`
   - `ATC_PREFIXES` = `UZTT_,UZTR_`
   - `ATC_SINCE` = `2025-01-01`
   - `INSTRUCTOR_CIDS` = CID инструкторов через запятую
5. **Ежедневное обновление часов.** Settings → Trigger Events → Add → Cron Triggers: `17 3 * * *`.
6. **Адрес.** Вкладка Domains (или Settings → Domains & Routes) → Add → Custom Domain: `uztt-progress.vatrus.info`. Проверка: https://uztt-progress.vatrus.info/ отвечает `{"ok":true,...}`.
7. **Клиент VATSIM.** auth.vatsim.net → организация VATRUS → OAuth-клиенты → новый клиент: Redirect URL `https://uztt-progress.vatrus.info/auth/callback`, scopes `full_name` и `vatsim_details`.
8. **Ключи.** Settings → Variables and Secrets → Add, тип **Secret**: `VATSIM_CLIENT_ID` и `VATSIM_CLIENT_SECRET` из шага 7.
9. **Включение на сайте.** В `progress/config.js`: `window.PROG_API = 'https://uztt-progress.vatrus.info';`

Для пробы на песочнице VATSIM добавьте переменную `VATSIM_AUTH_URL` = `https://auth-dev.vatsim.net` и клиент из песочницы; для боевого режима переменную удалите.

## Установка из командной строки (вариант)

`npx wrangler login`; `npx wrangler d1 create vatrus-uztt-progress` (id — в `wrangler.toml`); `npx wrangler d1 execute vatrus-uztt-progress --remote --file=schema.sql`; `npx wrangler deploy`; `npx wrangler secret put VATSIM_CLIENT_ID` и `VATSIM_CLIENT_SECRET`. Переменные и cron уже в `wrangler.toml`.

## Права

- **Студент** видит свою карточку и ничего в ней не меняет.
- **Инструктор** (CID из `INSTRUCTOR_CIDS`) пользуется страницей `progress/instructor/`:
  - видит список студентов и добавляет студента по CID;
  - отмечает мероприятия, даты, критерии;
  - меняет вид и итог каждой сессии из VATSIM;
  - загружает в карточку файл, который студент сохранил раньше в режиме «только браузер».

## Как считаются часы

Позиция определяется по суффиксу позывного:

| Суффикс позывного | Позиция |
|---|---|
| `_DEL`, `_GND` | DEL/GND |
| `_TWR` | TWR |
| `_APP`, `_DEP` | ДПК/ДПП |
| `_CTR` | РДЦ |

ATIS и OBS не считаются.

Вид сессии по умолчанию ставится по датам в карточке:

| Сессия | Вид |
|---|---|
| До соло-допуска | под контролем |
| После соло-допуска | самостоятельно |
| После рейтинга | закрепление |

Инструктор может исправить вид любой сессии.
