# РГР: система управления инцидентами ИБ на объекте энергетики

Проект содержит веб-приложение, REST API, PostgreSQL-схему, тестовые данные, OpenAPI-документацию, диаграммы и API-тесты для расчетно-графической работы.

## Состав

- `app/` - Express API, Vue/Vite frontend, Dockerfile и API-тесты.
- `app/scripts/backup.sh` и `app/scripts/restore.sh` - резервное копирование и восстановление PostgreSQL.
- `docker-compose.yml` - запуск PostgreSQL и приложения одной командой.
- `sql/schema.sql` - структура PostgreSQL.
- `sql/seed.sql` - тестовые пользователи, объекты энергетики и инциденты.
- `docs/report.md` - техническое задание, архитектура, API, безопасность, тестирование и сопровождение.
- `docs/openapi.yaml` - OpenAPI 3.0 спецификация REST API.
- `docs/diagrams.md` - Mermaid-диаграммы ER, архитектуры, авторизации и статусов.
- `docs/task.md` - исходное задание.

## Запуск через Docker Compose

1. Перейти в каталог `rgr`.
2. Выполнить `docker compose up --build`.
3. Открыть `http://localhost:3001`.

Приложение автоматически создает таблицы и базовые тестовые данные при старте.

## Локальный запуск

1. Создать БД PostgreSQL `energy_incidents`.
2. Скопировать `app/.env.example` в `app/.env` и задать `DATABASE_URL`, `JWT_SECRET`.
3. Выполнить `npm install` в `rgr/app`.
4. Собрать frontend командой `npm run build`.
5. Запустить backend командой `npm run dev`.
6. Открыть `http://localhost:3001`.

Для разработки frontend можно запускать в двух терминалах:

1. `npm run server` в `rgr/app`.
2. `npm run web` в `rgr/app`.
3. Открыть Vite-адрес из терминала, обычно `http://localhost:5173`.

Тестовые пользователи: `admin@energy.local`, `analyst@energy.local`, `reporter@energy.local`. Пароль: `Password123!`.

## Проверки

- Синтаксис JS: `npm run check` в `rgr/app`.
- API-тесты при запущенном приложении: `npm run test:api` в `rgr/app`.
- API-тесты против другого адреса: `API_BASE_URL=http://localhost:3001 npm run test:api`.

## Реализованные механизмы

- JWT-аутентификация и проверка текущей сессии.
- RBAC-роли `REPORTER`, `ANALYST`, `ADMIN`.
- Хранение паролей в виде bcrypt-хеша.
- Rate limit на вход и мутирующие операции.
- Валидация входных данных и безопасный формат ошибок.
- Единый формат ошибок вида `{ "error": { "code": "...", "message": "..." } }`.
- Журналирование входа, ошибок входа, создания, изменения, удаления и комментариев.
- Vue UI со страницами списка, карточки инцидента, формы создания, комментариями, историей изменений и сменой статуса для аналитика/admin.
- Раздел администратора `/admin`: пользователи, роли, права доступа, журнал действий и запуск backup.
