# Контракт серверной версии

Express + PostgreSQL; все маршруты ниже имеют префикс `/api`. JSON-ошибка `{error:string}`. Оpaque session cookie `lumina.sid`, HttpOnly, SameSite=Lax, Secure по COOKIE_SECURE. CSRF: GET /auth/csrf → `{csrfToken}` (создаёт анонимную PG-сессию), каждый POST/PUT/PATCH/DELETE требует заголовок X-CSRF-Token. После входа/регистрации сессия и CSRF меняются; клиент запрашивает новый токен. Клиент хранит данные только в памяти Zustand, без persist/демо-входа.

## Аккаунты
- GET /auth/me → `{user:User|null}` (полный снимок текущего пользователя из БД)
- POST /auth/register `{name,email,password}` → `{user}`; только роль student, пароль от10символов
- POST /auth/login `{email,password}` → `{user}`
- POST /auth/logout →204
- PATCH /auth/profile `{name,email}` → `{user}`
- POST /auth/password `{currentPassword,newPassword}` →204

## Дисциплины
- GET /courses → `{courses:Course[]}`; для всех published, для преподавателя также собственные draft/archived
- GET /courses/:id → `{course}`; правильные ответы и explanation доступны только преподавателю-автору
- POST /courses CourseDraft → `{course}`; создаёт преподаватель, authorId берётся из сессии; игнорировать клиентские rating/students/author
- PATCH /courses/:id `{title?,description?,category?,level?,status?}` → `{course}`; только преподаватель-автор
- DELETE /courses/:id →204; архивирование, не физическое удаление
- POST /courses/:id/modules `{title}` → `{course}`
- POST /courses/:id/modules/:moduleId/lessons Omit<Lesson,'id'> → `{course}`
- GET /teacher/overview → `{students:number,courses:number,lessons:number}`; статистика собственных дисциплин преподавателя

## Видеозаписи и конспекты (схема v5)

- GET /media/capabilities → `{uploadEnabled,aiEnabled,maxVideoBytes,maxVideoMinutes}`; teacher.
- GET /media?courseId=:id → `{assets:VideoAsset[]}`; преподаватель-автор дисциплины.
- POST /media/uploads `{courseId,name,contentType,size,durationSeconds}` →201 `{id,pathname,clientToken}`; одноразовый уникальный путь, временный токен с ограничениями MIME/размера, до 20 резервирований/24 часа.
- Клиент вызывает `put` из `@vercel/blob/client` с этим токеном и `access:'public'`. Байты не проходят через Express body parser или Vercel API.
- POST /media/:id/finalize → `{asset}`; сервер сверяет HEAD хранилища с зарезервированными путём, MIME и размером. Клиентский URL не используется.
- DELETE /media/:id →204; только файл без связанного урока, с проверкой владельца дисциплины.
- POST /courses/:id/modules/:moduleId/lessons дополнительно принимает `videoAssetId` вместо `videoUrl`, принимает `summaryLanguage?: 'ru'|'kk'` и возвращает `{course,lessonId,analysisNotice}`. Для поддерживаемого видео создаётся задача анализа. В analysisNotice приходит причина, если анализ недоступен. Готовый asset должен принадлежать той же дисциплине, URL и длительность устанавливает сервер.
- GET /lessons/:id/summary → `{summary:VideoSummary|null}`. Преподаватель-автор видит все состояния. Студент — только готовую опубликованную сводку и только при доступе к обучению.
- POST /lessons/:id/summary/start `{language:'ru'|'kk',regenerate?:boolean}` → `{summary}`; преподаватель-автор, до 5 запусков/24 часа. Повтор активной задачи возвращает тот же id. Перегенерация заменяет черновик/публикацию.
- POST /lessons/:id/summary/step `{id}` → `{summary}`; один шаг upload/process/generate. Lease в PostgreSQL предотвращает повторные запросы ИИ. Не используется фоновый процесс после ответа: этапы последовательно инициирует страница. Завершившийся HTTP-запрос сохраняет результат в БД; истёкший lease становится ошибкой, повтор платной генерации не запускается автоматически.
- PATCH /lessons/:id/summary `{id,markdown,transcript?,chapters:[{seconds,title}],published}` → `{summary}`; преподаватель-автор, только ready и текущий id. Публикация не меняет личные заметки студента.

Для мутаций обязательны обычная cookie-сессия и CSRF. Серверные секреты/Google upload URL/file URI не возвращаются в статусе. Видеоанализ поддерживает только проверенные Blob assets и канонические публичные YouTube URL; произвольные внешние URL не скачиваются сервером. При ошибке внешнего сервиса возвращается очищенное сообщение. Подключение — [VIDEO-AI.md](VIDEO-AI.md).

## Обучение (student + enrollment обязательны)
- POST /courses/:id/enroll → `{user}`
- POST /lessons/:id/complete → `{user}`; нельзя закрыть quiz без сохранённого проходного результата
- PUT /lessons/:id/note `{text}` → `{user}`
- PUT /progress/last-lesson `{courseId,lessonId}` → `{user}`
- POST /lessons/:id/quiz/check `{questionId,answer:number}` → QuizFeedback (преподаватель-автор может проверять свои тесты без сохранения)
- POST /lessons/:id/quiz/submit `{answers:number[]}` → QuizResult; сервер сам вычисляет score и завершает quiz при>=70%, лучший балл сохраняется, каждая попытка в БД
- GET /certificates/:courseId/download → SVG, только полный курс текущего студента; запись сертификата/номер в БД

## Админка (admin / superadmin)
- GET /admin/overview → `{stats:AdminStats}`
- GET /admin/users → `{users:AdminUser[]}`
- POST /admin/users `{name,email,password,role}` → `{user:AdminUser}`
- PATCH /admin/users/:id `{name?,email?,role?,disabled?}` → `{user:AdminUser}`
- POST /admin/users/:id/reset-password `{password}` →204 (другому пользователю)
- GET /admin/learning → `{enrollments:LearningRecord[]}`
- GET /admin/audit → `{events:{id,actorName,action,targetId,createdAt}[]}`

`superadmin` — единственный владелец платформы. Он меняет роль и статус доступа существующих аккаунтов через GET/PATCH /admin/users. Только владелец назначает и снимает администраторов. Остальные административные маршруты доступны роли admin. Обычный `admin` создаёт и изменяет только `student` / `teacher`; изменение имени, email, роли, блокировки и пароля любого административного аккаунта ему запрещено. Список аккаунтов доступен для чтения обеим административным ролям.

HTTP API не принимает `superadmin` как назначаемую роль. Владелец создаётся начальной настройкой либо повышением исходного `bootstrap-admin`; уникальный индекс БД запрещает второго владельца. Владелец не может быть заблокирован или понижен через административные маршруты. Свой профиль и пароль меняются через `/auth/profile` и `/auth/password` с проверкой текущего пароля.

Изменение роли/блокировка/сброс пароля отзывает сессии пользователя. Изменения аккаунтов используют общую транзакционную блокировку и заново проверяют актуальную роль инициатора. Дисциплины и ключи тестов доступны для редактирования преподавателю-автору. Транзакции и SQL-параметры обязательны. User,Course,AdminUser,QuizResult описаны в src/types/index.ts. Квиз-ключи не отправлять обычному студенту заранее. Прежние записи из LocalStorage не импортируются как доверенные серверные данные.
