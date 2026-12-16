# Публикация в приватный репозиторий

Репозиторий должен быть **приватным**: доступ только по ссылке, без поиска и публичного профиля.

## 1. Что уже готово

- `LICENSE` — MIT.
- `.gitignore` — исключены `.env`, `.env.*` (кроме `.env.example`), `.runtime/`, `node_modules/`, `dist/`, `compose.override.yaml`.
- `.gitattributes` — LF в репозитории, бинарные файлы не нормализуются.
- `.env.example` — шаблон без реальных секретов.

Проверка перед первым коммитом:

```powershell
cd C:\Users\zhang\Desktop\dristnosik\lumina
git status --short
git check-ignore -v .env .env.neon.local compose.override.yaml
```

`git check-ignore` должен показать все три файла. Если `.env` попал в список изменений — **не коммитьте**, сначала проверьте `.gitignore`.

## 2. Личные данные автора коммита

Глобальный `git config` пуст. Настройте один раз (имя и email будут видны в истории):

```powershell
git config --global user.name "Ваше Имя"
git config --global user.email "you@example.com"
```

Либо только для этого репозитория — без `--global`.

## 3. Первый коммит

```powershell
cd C:\Users\zhang\Desktop\dristnosik\lumina
git add -A
git commit -m "Lumina: LMS на React, Express и PostgreSQL"
git branch -M main
```

## 4. Приватный репозиторий на GitHub

### Вариант А — через сайт

1. github.com → **New repository**.
2. Имя: `lumina`.
3. Видимость: **Private** (не Public).
4. **Не** добавляйте README, `.gitignore` и лицензию — они уже в проекте.
5. Create repository, затем:

```powershell
git remote add origin https://github.com/ВАШ-ЛОГИН/lumina.git
git push -u origin main
```

При push GitHub попросит пароль — это **Personal Access Token** (Settings → Developer settings → Personal access tokens → Fine-grained tokens, права `Contents: Read and write`), а не пароль аккаунта.

### Вариант Б — через GitHub CLI

```powershell
winget install --exact --id GitHub.cli
gh auth login
gh repo create lumina --private --source . --remote origin --push
```

## 5. После публикации

- **Не** добавляйте в репозиторий `.env` и `.env.neon.local` — там реальные пароли БД и ключ Gemini.
- Демо-аккаунты (`student@demo.lumina`, `teacher@demo.lumina`, `admin@demo.lumina`) создаются с общим паролем. Для публичного развёртывания установите `DEMO_ACCOUNTS=false` и смените пароли уже созданных аккаунтов.
- Если секрет случайно попал в коммит: смените пароль БД и перевыпустите ключ Gemini, затем перепишите историю (`git filter-repo`) — простого удаления файла недостаточно.
- Проверьте, что в **Settings → General → Danger Zone** репозиторий действительно Private.
- Для доступа «только по ссылке» добавьте нужных людей в **Settings → Collaborators**.
- CI можно добавить позже: `npm ci` и `npm test` требуют PostgreSQL, поэтому интеграционные тесты запускаются с сервисным контейнером.

## 6. Клонирование на другой машине

```powershell
git clone https://github.com/ВАШ-ЛОГИН/lumina.git
cd lumina
npm run setup      # создаёт .env с уникальными паролями
npm run dev
```

Или через Docker: `docker compose up -d --build` — но тогда порт БД `55432` должен быть свободен (на некоторых машинах его резервирует Hyper-V; в этом случае создайте локальный `compose.override.yaml`, как на исходной машине).
