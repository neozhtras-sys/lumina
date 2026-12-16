import type { Course, Lesson, User } from '../types/index.js';

const article = (...parts: string[]) => parts.join('\n\n');
const code = (language: string, source: string) => `\`\`\`${language}\n${source}\n\`\`\``;

const courseSeed: Course[] = [
  {
    id: 'oop', title: 'Object-Oriented Programming',
    description: 'Объектно-ориентированное программирование на Java: классы, инкапсуляция, наследование, полиморфизм и интерфейсы. Практика на модели учебной платформы.',
    category: 'Программирование', author: 'Айдана Серікқызы', authorRole: 'Преподаватель объектно-ориентированного программирования',
    duration: '', thumbnail: 'design', level: 'Базовый уровень', rating: 0, students: 0, featured: true,
    modules: [
      { id: 'oop-module-1', title: 'Классы, объекты и состояние', lessons: [
        { id: 'oop-1-1', title: 'Класс и объект: моделируем студента', duration: 20, type: 'text', contentText: article(
          '# От предметной области к Java-классу',
          'В учебной платформе есть студенты, дисциплины и записи на обучение. **Класс** описывает общую структуру и поведение сущности. **Объект** — конкретный экземпляр класса со своим состоянием. Два объекта Student могут иметь одинаковые имена, но разные идентификаторы и результаты.',
          '## Поля, конструктор и методы',
          'Поля хранят состояние. Конструктор задаёт начальные значения при создании через new. Метод описывает действие. В примере id — идентификатор, name — имя, introduce — поведение объекта.',
          code('java', 'class Student {\n    private final String id;\n    private final String name;\n\n    Student(String id, String name) {\n        this.id = id;\n        this.name = name;\n    }\n\n    String introduce() {\n        return "Студент: " + name;\n    }\n}\n\nStudent aidana = new Student("s-101", "Айдана");\nStudent alikhan = new Student("s-102", "Әлихан");\nSystem.out.println(aidana.introduce());'),
          '## Ссылка и экземпляр',
          'Переменная aidana хранит ссылку на объект. Присваивание Student another = aidana не создаёт копию: обе переменные ссылаются на один экземпляр. Для сравнения предметной идентичности обычно используют стабильный id, а не имя.',
          '![Классы Student, Course и Enrollment: запись связывает студента с дисциплиной](/assets/oop-diagram.svg)',
          '## Лабораторная работа',
          'Создайте класс Course с полями id, title и capacity. Добавьте конструктор и метод describe(). Создайте два курса. Объясните в конспекте, чем класс отличается от объекта и почему название дисциплины не подходит для уникального идентификатора.'
        ) },
        { id: 'oop-1-2', title: 'Инкапсуляция и допустимые состояния', duration: 24, type: 'text', contentText: article(
          '# Защищаем правила предметной области',
          '**Инкапсуляция** объединяет данные и операции, которые поддерживают их корректность. Одного private недостаточно: метод setCompleted(-10) всё ещё разрешал бы недопустимое состояние. Вместо произвольного изменения полей предоставляйте осмысленные действия.',
          '## Инвариант объекта',
          'Инвариант — условие, которое должно оставаться истинным после завершения публичной операции. Для Progress число завершённых уроков находится между нулём и общим количеством. Конструктор проверяет исходное состояние, а completeLesson сохраняет правило.',
          code('java', 'class Progress {\n    private final int totalLessons;\n    private int completedLessons;\n\n    Progress(int totalLessons) {\n        if (totalLessons <= 0) {\n            throw new IllegalArgumentException("Нужен хотя бы один урок");\n        }\n        this.totalLessons = totalLessons;\n    }\n\n    void completeLesson() {\n        if (completedLessons < totalLessons) {\n            completedLessons++;\n        }\n    }\n\n    double percent() {\n        return 100.0 * completedLessons / totalLessons;\n    }\n}'),
          '> Публичный интерфейс должен разрешать нужные действия, сохраняя правила объекта.',
          '## Практика и проверка',
          'Создайте Progress на 4 урока. Вызовите completeLesson пять раз: результат должен остаться 100%. Проверьте создание с нулём — ожидается исключение. Для настоящей LMS храните множество id пройденных уроков: это исключает повторное начисление прогресса при повторном нажатии кнопки.'
        ) },
        { id: 'oop-1-3', title: 'Контроль: классы и инкапсуляция', duration: 8, type: 'quiz', quiz: [
          { id: 'oop-q1-1', question: 'Что произойдёт после Student second = first, если first уже ссылается на объект?', options: ['Создастся независимая копия студента', 'Обе переменные будут ссылаться на один объект', 'Конструктор запустится повторно', 'Все поля станут static'], correctAnswer: 1, explanation: 'Присваивается ссылка. Новый объект создаёт выражение new или специальная операция копирования, а не обычное присваивание ссылочной переменной.' },
          { id: 'oop-q1-2', question: 'Какой интерфейс лучше сохраняет правило: завершённых уроков не больше общего числа?', options: ['Публичное поле completedLessons', 'Метод setCompleted с любым int', 'Метод completeLesson с проверкой границ', 'Хранение всех значений в строке'], correctAnswer: 2, explanation: 'Осмысленная операция контролирует изменение состояния и сохраняет инвариант. Закрытое поле без проверок в методах само по себе этого не гарантирует.' },
          { id: 'oop-q1-3', question: 'Для чего в конструкторе пишут this.name = name?', options: ['Чтобы создать второй объект', 'Чтобы присвоить полю текущего объекта значение параметра', 'Чтобы объявить глобальную переменную', 'Чтобы вызвать наследование'], correctAnswer: 1, explanation: 'this.name — поле текущего экземпляра, name — параметр конструктора. this устраняет неоднозначность имён.' },
        ] },
      ] },
      { id: 'oop-module-2', title: 'Наследование и полиморфизм', lessons: [
        { id: 'oop-2-1', title: 'Наследование: общие свойства и расширение', duration: 25, type: 'text', contentText: article(
          '# От общего типа к специализации',
          'Наследование применяют, когда подкласс действительно является разновидностью базового типа. Student и Teacher могут специализировать User. Общие поля и поведение находятся в родителе; специфическое поведение — в подклассе.',
          code('java', 'class User {\n    private final String name;\n    User(String name) { this.name = name; }\n    String displayName() { return name; }\n}\n\nclass Teacher extends User {\n    private final String department;\n\n    Teacher(String name, String department) {\n        super(name);\n        this.department = department;\n    }\n\n    @Override\n    String displayName() {\n        return super.displayName() + " · " + department;\n    }\n}'),
          '## Что делает super',
          'super(name) вызывает конструктор родительского класса. super.displayName() обращается к родительской реализации. Аннотация @Override помогает компилятору проверить, что метод действительно переопределён, а не случайно создан с другой сигнатурой.',
          '## Когда выбрать композицию',
          'Курс содержит уроки, но курс не является уроком. Здесь нужна композиция: поле List<Lesson> внутри Course. Наследование только ради повторного использования пары полей создаёт жёсткую связь и затрудняет изменения.',
          '## Практика',
          'Добавьте Student с полем groupName и переопределите displayName. Создайте массив User из студента и преподавателя. Объясните, почему Enrollment должен содержать studentId и courseId, а не наследоваться от Student.'
        ) },
        { id: 'oop-2-2', title: 'Полиморфизм и абстрактный урок', duration: 28, type: 'text', contentText: article(
          '# Один контракт, разное поведение',
          '**Полиморфизм** позволяет обращаться к разным объектам через общий тип. Код учебного плеера работает с Lesson, а конкретный вид урока определяет способ открытия. Это сокращает цепочки проверок типа и позволяет добавлять реализации.',
          code('java', 'abstract class Lesson {\n    private final String title;\n    Lesson(String title) { this.title = title; }\n    String title() { return title; }\n    abstract String open();\n}\n\nclass TextLesson extends Lesson {\n    TextLesson(String title) { super(title); }\n    @Override String open() { return "Статья: " + title(); }\n}\n\nclass QuizLesson extends Lesson {\n    QuizLesson(String title) { super(title); }\n    @Override String open() { return "Тест: " + title(); }\n}\n\nLesson lesson = new QuizLesson("Основы Java");\nSystem.out.println(lesson.open());'),
          '## Статический и фактический тип',
          'Статический тип переменной — Lesson: он определяет доступные при компиляции методы. Фактический объект — QuizLesson: его переопределённый open вызывается во время выполнения. Абстрактный класс нельзя создать напрямую, но он может хранить общие поля и готовые методы.',
          '> Переопределение выбирает реализацию по объекту. Перегрузка выбирает подходящую сигнатуру по аргументам при компиляции.',
          '## Практика',
          'Добавьте VideoLesson и обработайте List<Lesson> одним циклом, вызывающим open(). Не добавляйте instanceof в цикл. Составьте таблицу «статический тип / фактический тип / результат вызова» для трёх объектов.'
        ) },
        { id: 'oop-2-3', title: 'Контроль: наследование и вызов методов', duration: 9, type: 'quiz', quiz: [
          { id: 'oop-q2-1', question: 'Lesson item = new QuizLesson(...). Какая реализация переопределённого item.open() будет вызвана?', options: ['Всегда реализация Lesson', 'Реализация QuizLesson', 'Случайная реализация', 'Метод конструктора'], correctAnswer: 1, explanation: 'Для переопределённого экземплярного метода используется динамическая диспетчеризация: реализацию определяет фактический класс объекта.' },
          { id: 'oop-q2-2', question: 'Как лучше выразить связь «курс содержит уроки»?', options: ['Course extends Lesson', 'Lesson extends Course', 'Поле со списком Lesson внутри Course', 'Общий static-массив во всех классах'], correctAnswer: 2, explanation: 'Это отношение «содержит», поэтому подходит композиция. Наследование выражает отношение «является разновидностью».' },
          { id: 'oop-q2-3', question: 'Что верно об абстрактном классе в Java?', options: ['У него не бывает полей', 'Его можно создать через new', 'Он может содержать реализованные и абстрактные методы', 'Он всегда является интерфейсом'], correctAnswer: 2, explanation: 'Абстрактный класс объединяет общую реализацию и контракт для подклассов. Создать экземпляр самого абстрактного класса нельзя.' },
        ] },
      ] },
      { id: 'oop-module-3', title: 'Интерфейсы и проектирование', lessons: [
        { id: 'oop-3-1', title: 'Интерфейсы и зависимость от контракта', duration: 26, type: 'text', contentText: article(
          '# Отделяем потребность от реализации',
          'Интерфейс задаёт контракт поведения. Сервису записи на курс важно отправить уведомление, но он не должен знать, будет это консоль, почта или внутренний журнал. Объект получает зависимость через конструктор и вызывает общий метод.',
          code('java', 'interface Notifier {\n    void send(String recipient, String message);\n}\n\nclass ConsoleNotifier implements Notifier {\n    public void send(String recipient, String message) {\n        System.out.println(recipient + ": " + message);\n    }\n}\n\nclass EnrollmentService {\n    private final Notifier notifier;\n    EnrollmentService(Notifier notifier) { this.notifier = notifier; }\n\n    void enroll(String email) {\n        // Сначала проверяем и сохраняем запись.\n        notifier.send(email, "Вы записаны на дисциплину");\n    }\n}'),
          '## Почему это удобно проверять',
          'В тесте передайте RecordingNotifier, который сохраняет вызовы в список. Можно проверить адресата и текст без реального почтового сервера. Это внедрение зависимостей через конструктор; для него не требуется специальный фреймворк.',
          '## Интерфейс и абстрактный класс',
          'Интерфейс описывает роль, которую могут выполнять несвязанные классы. Абстрактный класс удобен для общего состояния и реализации семейства. Класс Java может реализовать несколько интерфейсов, но наследуется только от одного класса.',
          '## Практика',
          'Создайте Notifier с двумя реализациями: консольной и сохраняющей сообщения в список. Передайте каждую одному EnrollmentService. Объясните, какие части сервиса изменятся при добавлении нового канала уведомлений.'
        ) },
        { id: 'oop-3-2', title: 'Практикум: модель записи на дисциплину', duration: 35, type: 'text', contentText: article(
          '# Собираем небольшую предметную модель',
          'Требования: студент записывается на дисциплину один раз; дисциплина имеет ограничение мест; завершение урока учитывается один раз; прогресс вычисляется по урокам текущего курса. Начните с сущностей и правил, затем проектируйте методы.',
          '## Связи сущностей',
          'Student и Course имеют собственные id. Enrollment связывает студента с курсом и хранит дату записи. Для уникальности пары studentId + courseId используется составной ключ или ограничение уникальности. CompletedLesson связывает запись с уроком. Не храните независимое поле percent, если оно вычисляется из этих записей.',
          code('java', 'import java.util.HashSet;\nimport java.util.Set;\n\nclass Enrollment {\n    private final String studentId;\n    private final String courseId;\n    private final Set<String> completed = new HashSet<>();\n\n    Enrollment(String studentId, String courseId) {\n        this.studentId = studentId;\n        this.courseId = courseId;\n    }\n\n    void complete(String lessonId, Set<String> courseLessons) {\n        if (!courseLessons.contains(lessonId)) {\n            throw new IllegalArgumentException("Урок не относится к курсу");\n        }\n        completed.add(lessonId);\n    }\n}'),
          '## Сценарии приёмки',
          '1. Повторное завершение одного урока не увеличивает число завершённых.\n2. Урок чужого курса отклоняется.\n3. Повторная запись на дисциплину не создаёт дубликат.\n4. При отсутствии мест новая запись отклоняется.',
          '## Что показать на защите',
          'Покажите диаграмму связей, объект с закрытым состоянием, полиморфный вызов и подмену зависимости интерфейсом. Объясните отличие объектной модели от хранения в БД: классы описывают поведение, таблицы и ограничения обеспечивают сохранность данных. Представленный Java-код — учебная модель, а не сервер этого веб-приложения.'
        ) },
        { id: 'oop-3-3', title: 'Итоговый тест: проектирование модели', duration: 10, type: 'quiz', quiz: [
          { id: 'oop-q3-1', question: 'Почему EnrollmentService принимает Notifier через конструктор?', options: ['Чтобы запретить тестирование', 'Чтобы зависеть от контракта и позволять подмену реализации', 'Чтобы каждый раз создавать новый сервер', 'Чтобы сделать все методы static'], correctAnswer: 1, explanation: 'Интерфейс позволяет менять канал уведомлений и передавать тестовую реализацию без изменения бизнес-логики сервиса.' },
          { id: 'oop-q3-2', question: 'Какая структура подходит для id завершённых уроков без повторов?', options: ['Set<String>', 'Один boolean для всего курса', 'Счётчик без проверки уроков', 'Строка с именем студента'], correctAnswer: 0, explanation: 'Множество сохраняет уникальные значения. Дополнительно нужно проверять принадлежность lessonId соответствующему курсу.' },
          { id: 'oop-q3-3', question: 'Курс содержит 8 уроков; студент завершил 3 разных урока этого курса. Как вычислить процент?', options: ['8 / 3 × 100', '3 / 8 × 100 = 37,5%', 'Всегда 50%', 'По числу уроков всех курсов'], correctAnswer: 1, explanation: 'Число уникальных завершённых уроков курса делится на количество его уроков и умножается на 100. Интерфейс может округлять результат.' },
          { id: 'oop-q3-4', question: 'Какую связь реализует Enrollment между Student и Course?', options: ['Наследование Student от Course', 'Многие-ко-многим через отдельную сущность', 'Полное совпадение сущностей', 'Связь без идентификаторов'], correctAnswer: 1, explanation: 'Студент может изучать несколько курсов, а курс — иметь много студентов. Enrollment хранит каждую пару и её собственные атрибуты.' },
        ] },
      ] },
    ],
  },
  {
    id: 'advanced-programming', title: 'Advanced Programming',
    description: 'Продвинутая Java: обобщённые типы, коллекции, Stream API, обработка исключений и основы асинхронного выполнения.',
    category: 'Программирование', author: 'Әлихан Нұрланов', authorRole: 'Преподаватель программирования',
    duration: '', thumbnail: 'react', level: 'Продвинутый уровень', rating: 0, students: 0,
    modules: [
      { id: 'advanced-module-1', title: 'Типы и обработка коллекций', lessons: [
        { id: 'advanced-1-1', title: 'Generics, List, Set и Map', duration: 28, type: 'text', contentText: article(
          '# Типобезопасные структуры данных',
          'Обобщённые типы позволяют описать алгоритм или контейнер без привязки к одному классу. List<String> принимает строки и возвращает String без ручного приведения. Ошибка добавления числа обнаруживается компилятором, а не в работающем приложении.',
          code('java', 'import java.util.*;\n\nclass Box<T> {\n    private final T value;\n    Box(T value) { this.value = value; }\n    T get() { return value; }\n}\n\nList<String> enrolled = new ArrayList<>();\nenrolled.add("oop");\nSet<String> completed = new HashSet<>();\ncompleted.add("oop-1-1");\ncompleted.add("oop-1-1"); // По-прежнему один элемент.\nMap<String, Integer> scores = new HashMap<>();\nscores.put("oop-1-3", 100);\nSystem.out.println(scores.getOrDefault("oop-2-3", 0));'),
          '## Выбор структуры',
          'List сохраняет порядок и допускает повторы. Set выражает уникальность. Map сопоставляет ключу значение. Для HashSet и HashMap пользовательские ключи должны иметь согласованные equals и hashCode. Ожидаемый поиск в хеш-таблице обычно O(1), но это не безусловная гарантия для любых входных данных.',
          '## Практика',
          'Реализуйте Map<String, Set<String>>, где ключ — id студента, значение — множество завершённых уроков. Два раза добавьте один урок и проверьте размер. Объясните, почему List<Object> не является подходящей заменой List<Student>.'
        ) },
        { id: 'advanced-1-2', title: 'Stream API: фильтрация и агрегация', duration: 26, type: 'text', contentText: article(
          '# Конвейер преобразований',
          'Stream API описывает обработку набора данных: выбрать элементы, преобразовать, собрать результат. Промежуточные операции filter и map ленивые: они выполняются при терминальной операции, например collect или sum. Stream не хранит данные и используется один раз.',
          code('java', 'import java.util.*;\nimport java.util.stream.Collectors;\n\nList<Integer> scores = Arrays.asList(45, 80, 100, 65);\nList<Integer> passed = scores.stream()\n    .filter(score -> score >= 70)\n    .sorted()\n    .collect(Collectors.toList());\n\ndouble average = scores.stream()\n    .mapToInt(Integer::intValue)\n    .average()\n    .orElse(0.0);\nSystem.out.println(passed);  // [80, 100]\nSystem.out.println(average); // 72.5'),
          '## Чистые операции',
          'Не изменяйте исходную коллекцию внутри stream. Используйте map для преобразования и filter для отбора. Побочные эффекты и общие изменяемые переменные усложняют конвейер, особенно при параллельном выполнении.',
          '## Пустой результат',
          'average возвращает OptionalDouble: у пустого набора нет среднего значения. orElse задаёт запасной результат, но для отчёта полезнее показать «результатов пока нет», чтобы не смешивать отсутствие данных и оценку ноль.',
          '## Практика',
          'Создайте список результатов студентов. Отберите сдавших с порогом 70%, отсортируйте по убыванию и посчитайте средний балл. Проверьте пустой список и граничные значения 69 и 70.'
        ) },
      ] },
      { id: 'advanced-module-2', title: 'Надёжность и асинхронность', lessons: [
        { id: 'advanced-2-1', title: 'Исключения и CompletableFuture', duration: 32, type: 'text', contentText: article(
          '# Ошибка — часть контракта',
          'Обрабатывайте ошибку там, где можете принять осмысленное решение: повторить операцию, показать сообщение или вернуть запасное значение. Пустой catch скрывает причину. Не используйте исключения как обычную замену проверке условий.',
          code('java', 'static int parseScore(String raw) {\n    int score = Integer.parseInt(raw);\n    if (score < 0 || score > 100) {\n        throw new IllegalArgumentException("Оценка должна быть от 0 до 100");\n    }\n    return score;\n}'),
          '## Асинхронный результат',
          'CompletableFuture представляет результат, который может появиться позже. supplyAsync запускает вычисление; thenApply преобразует результат; exceptionally обрабатывает сбой. join ожидает завершения и блокирует текущий поток: его нельзя бездумно вызывать в потоке интерфейса.',
          code('java', 'import java.util.concurrent.CompletableFuture;\n\nCompletableFuture<String> report = CompletableFuture\n    .supplyAsync(() -> "oop: 6 уроков завершено")\n    .thenApply(value -> "Отчёт: " + value)\n    .exceptionally(error -> "Не удалось подготовить отчёт");\n\nSystem.out.println(report.join());'),
          '## Общая память',
          'Асинхронность не делает операции безопасными. Два потока могут потерять обновление общего счётчика. Для реальных задач выбирают неизменяемые данные, синхронизацию или concurrent-структуры; обычный HashMap не становится потокобезопасным после помещения в future.',
          '## Практика',
          'Проверьте parseScore со строками «85», «abc» и «120». Создайте future, выбрасывающий исключение, и покажите результат exceptionally. Объясните различие между асинхронным запуском и параллельным доступом к общей коллекции.'
        ) },
        { id: 'advanced-2-2', title: 'Контроль: коллекции, потоки и ошибки', duration: 10, type: 'quiz', quiz: [
          { id: 'advanced-q1', question: 'Какая коллекция выражает уникальные id пройденных уроков?', options: ['ArrayList', 'HashSet', 'StringBuilder', 'CompletableFuture'], correctAnswer: 1, explanation: 'Set не допускает дубликаты. List может хранить повторяющиеся id; CompletableFuture описывает отложенный результат, а не коллекцию.' },
          { id: 'advanced-q2', question: 'Когда выполняются промежуточные операции stream.filter(...).map(...) ?', options: ['Сразу при создании stream', 'При вызове терминальной операции', 'Только после перезагрузки JVM', 'Никогда'], correctAnswer: 1, explanation: 'Промежуточные операции ленивые. Вычисление запускает терминальная операция: collect, count, reduce и другие.' },
          { id: 'advanced-q3', question: 'Что делает CompletableFuture.join() до готовности результата?', options: ['Немедленно возвращает null', 'Ожидает завершения и блокирует вызывающий поток', 'Удаляет future', 'Гарантирует потокобезопасность всех объектов'], correctAnswer: 1, explanation: 'join блокирует текущий поток до результата или исключения. Асинхронный запуск и безопасный доступ к общей памяти — отдельные вопросы.' },
        ] },
      ] },
    ],
  },
  {
    id: 'mobile-development', title: 'Cross-platform Mobile Development',
    description: 'Flutter и Dart: дерево виджетов, состояние экрана, формы и навигация. Спроектируйте мобильный каталог дисциплин для Android и iOS.',
    category: 'Мобильная разработка', author: 'Дана Омарова', authorRole: 'Преподаватель мобильной разработки',
    duration: '', thumbnail: 'brand', level: 'Средний уровень', rating: 0, students: 0,
    modules: [
      { id: 'mobile-module-1', title: 'Dart и интерфейс Flutter', lessons: [
        { id: 'mobile-1-1', title: 'Dart: модели, null safety и Future', duration: 24, type: 'text', contentText: article(
          '# Модель данных в мобильном клиенте',
          'Dart использует статические типы и null safety. String не допускает null, а String? допускает. Не добавляйте оператор ! без проверки: он переносит потенциальную ошибку в момент выполнения. final запрещает повторное присваивание переменной, но не делает любой объект глубоко неизменяемым.',
          code('dart', 'class Course {\n  final String id;\n  final String title;\n  final String? description;\n\n  const Course({\n    required this.id,\n    required this.title,\n    this.description,\n  });\n}\n\nFuture<List<Course>> loadCourses() async {\n  await Future<void>.delayed(const Duration(milliseconds: 300));\n  return const [Course(id: "oop", title: "OOP")];\n}'),
          '## Работа с отсутствующим значением',
          'Выражение course.description ?? "Описание пока не добавлено" задаёт запасной текст. Используйте ?. для безопасного обращения к nullable-объекту. Обязательные данные, например id, проверяйте при разборе ответа, а не заменяйте пустой строкой.',
          '## Асинхронная загрузка',
          'Future<List<Course>> означает будущий список. await приостанавливает асинхронную функцию, не блокируя главный isolate ожиданием. HTTP-запрос может завершиться ошибкой: экрану нужны loading, data, empty и error.',
          '## Практика',
          'Добавьте author и lessonCount в Course. Создайте экземпляр без описания и выведите запасной текст. Измените loadCourses так, чтобы воспроизвести пустой результат и исключение.'
        ) },
        { id: 'mobile-1-2', title: 'Дерево виджетов и адаптивный список', duration: 28, type: 'text', contentText: article(
          '# Экран как функция данных',
          'Flutter строит интерфейс из виджетов. StatelessWidget описывает экран без собственного изменяемого состояния. Метод build вызывается многократно, поэтому в нём не следует запускать сетевые запросы или изменять внешние данные.',
          code('dart', 'class CourseTile extends StatelessWidget {\n  final String title;\n  final VoidCallback onOpen;\n\n  const CourseTile({\n    super.key,\n    required this.title,\n    required this.onOpen,\n  });\n\n  @override\n  Widget build(BuildContext context) {\n    return Card(\n      child: ListTile(\n        leading: const Icon(Icons.school_outlined),\n        title: Text(title),\n        trailing: const Icon(Icons.chevron_right),\n        onTap: onOpen,\n      ),\n    );\n  }\n}'),
          '## Ограничения размеров',
          'Родитель передаёт ребёнку ограничения, ребёнок выбирает размер в их пределах, родитель располагает ребёнка. В Row длинный текст обычно оборачивают в Expanded. Для длинного каталога применяют ListView.builder: элементы создаются по мере необходимости.',
          '## Адаптивность',
          'LayoutBuilder предоставляет ограничения доступной области. По ширине можно выбрать список на телефоне и сетку на широком экране. Учитывайте SafeArea, увеличение системного шрифта и подписи для экранного диктора.',
          '## Практика',
          'Покажите шесть дисциплин через ListView.builder. Карточкам передайте ValueKey(course.id). Проверьте длинное название Cross-platform Mobile Development на узком экране: текст не должен выходить за границы.'
        ) },
      ] },
      { id: 'mobile-module-2', title: 'Состояние и переходы', lessons: [
        { id: 'mobile-2-1', title: 'StatefulWidget, формы и навигация', duration: 32, type: 'text', contentText: article(
          '# Состояние живёт дольше одного build',
          'StatefulWidget хранит изменяемые данные в отдельном объекте State. setState сообщает Flutter о необходимости повторного построения. Меняйте состояние синхронно; загрузку выполняйте снаружи, затем обновляйте готовый результат.',
          code('dart', 'class ProgressButton extends StatefulWidget {\n  const ProgressButton({super.key});\n  @override\n  State<ProgressButton> createState() => _ProgressButtonState();\n}\n\nclass _ProgressButtonState extends State<ProgressButton> {\n  bool completed = false;\n\n  @override\n  Widget build(BuildContext context) {\n    return FilledButton(\n      onPressed: () => setState(() => completed = !completed),\n      child: Text(completed ? "Урок завершён" : "Завершить урок"),\n    );\n  }\n}'),
          '## Передача данных между экранами',
          'В небольшом приложении используйте Navigator.push с MaterialPageRoute, передавая courseId в конструктор страницы. Navigator.pop возвращает на предыдущий экран. При росте приложения маршруты полезно описывать декларативно, сохраняя возможность открытия по ссылке.',
          '## Валидация формы',
          'Form и TextFormField объединяют проверку ввода. validator возвращает текст ошибки или null. Клиентская проверка улучшает опыт, но сервер повторно проверяет значения. TextEditingController освобождают в dispose. После await перед setState проверяйте mounted, если экран мог закрыться.',
          '## Практика',
          'Создайте экран курса с кнопкой завершения урока. Добавьте форму конспекта с запретом пустого текста и переход из каталога по courseId. Проверьте возврат назад и повторное открытие: объясните, где хранить состояние между экранами.'
        ) },
        { id: 'mobile-2-2', title: 'Контроль: Flutter и состояние', duration: 8, type: 'quiz', quiz: [
          { id: 'mobile-q1', question: 'Что означает тип String? в Dart?', options: ['Только пустую строку', 'Строку или null', 'Асинхронную строку', 'Строку без возможности изменения'], correctAnswer: 1, explanation: 'Знак ? делает тип nullable. Перед использованием может понадобиться проверка, ?. или запасное значение через ??.' },
          { id: 'mobile-q2', question: 'Где запускать загрузку один раз при создании State?', options: ['При каждом build', 'В initState с обновлением состояния', 'В методе toString', 'Внутри каждого Text'], correctAnswer: 1, explanation: 'initState вызывается один раз для данного State. build вызывается многократно, поэтому запрос в нём может повторяться.' },
          { id: 'mobile-q3', question: 'Что проверить перед setState после await, если экран мог закрыться?', options: ['Размер шрифта', 'mounted', 'Имя маршрута вручную', 'Ничего'], correctAnswer: 1, explanation: 'mounted показывает, остаётся ли State в дереве. Вызов setState после dispose приводит к ошибке.' },
        ] },
      ] },
    ],
  },
  {
    id: 'databases', title: 'Database Management Systems',
    description: 'Реляционная модель на примере LMS: ключи и связи, SQL-запросы, JOIN, ограничения целостности и транзакции.',
    category: 'Базы данных', author: 'Нұрасыл Әбілов', authorRole: 'Преподаватель баз данных',
    duration: '', thumbnail: 'python', level: 'Базовый уровень', rating: 0, students: 0,
    modules: [
      { id: 'db-module-1', title: 'Схема и выборка данных', lessons: [
        { id: 'db-1-1', title: 'Таблицы, ключи и связи LMS', duration: 26, type: 'text', contentText: article(
          '# Как превратить предметную модель в схему',
          'Реляционная БД хранит данные в таблицах. Первичный ключ уникально идентифицирует строку. Внешний ключ связывает её со строкой другой таблицы и предотвращает ссылки на несуществующие объекты. В LMS связь студентов и курсов — многие-ко-многим.',
          code('sql', 'CREATE TABLE students (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT NOT NULL UNIQUE\n);\n\nCREATE TABLE courses (\n  id INTEGER PRIMARY KEY,\n  title TEXT NOT NULL\n);\n\nCREATE TABLE enrollments (\n  student_id INTEGER NOT NULL REFERENCES students(id),\n  course_id INTEGER NOT NULL REFERENCES courses(id),\n  enrolled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (student_id, course_id)\n);'),
          '## Почему отдельная таблица записей',
          'Список курсов строкой в students затрудняет проверку ссылок, поиск и обновление. enrollments хранит одну пару на строку, а составной первичный ключ запрещает повторную запись. Дата относится к факту записи и расположена здесь.',
          '## Нормализация',
          'Название курса хранится в courses, а не копируется в каждой записи. Изменение названия выполняется один раз. Не смешивайте студентов, уроки и ответы тестов в широкую таблицу: у них разные зависимости и жизненные циклы.',
          '## Практика',
          'Добавьте таблицы modules и lessons с внешними ключами. Опишите связь Course → Module → Lesson. Дважды вставьте одинаковую пару в enrollments и объясните, какое ограничение остановит дубликат.'
        ) },
        { id: 'db-1-2', title: 'SELECT, JOIN и группировка', duration: 30, type: 'text', contentText: article(
          '# Получаем учебный отчёт',
          'SELECT выбирает столбцы, WHERE фильтрует строки, JOIN связывает таблицы по условию, GROUP BY формирует группы. Явно указывайте необходимые поля: SELECT * делает код зависимым от всех изменений схемы.',
          code('sql', 'SELECT s.name, c.title, e.enrolled_at\nFROM enrollments AS e\nJOIN students AS s ON s.id = e.student_id\nJOIN courses AS c ON c.id = e.course_id\nWHERE c.id = 1\nORDER BY s.name;\n\nSELECT c.id, c.title, COUNT(e.student_id) AS students_count\nFROM courses AS c\nLEFT JOIN enrollments AS e ON e.course_id = c.id\nGROUP BY c.id, c.title\nORDER BY students_count DESC;'),
          '## INNER JOIN и LEFT JOIN',
          'INNER JOIN возвращает только совпавшие строки. LEFT JOIN сохраняет все строки левой таблицы; если справа совпадения нет, правые столбцы равны NULL. Во втором запросе это позволяет показать дисциплины без студентов.',
          '## COUNT и NULL',
          'COUNT(*) считает строки результата, включая строку курса без записи после LEFT JOIN. COUNT(e.student_id) считает ненулевые значения: для пустой дисциплины получится 0. Условия правой таблицы в WHERE могут исключить NULL-строки и изменить смысл LEFT JOIN.',
          '## Практика',
          'Добавьте две дисциплины и одного студента, записанного только на первую. Выполните оба вида JOIN. Сравните COUNT(*) и COUNT(e.student_id), затем сформулируйте запрос для дисциплин без записей.'
        ) },
      ] },
      { id: 'db-module-2', title: 'Целостность и надёжные изменения', lessons: [
        { id: 'db-2-1', title: 'Транзакции, ограничения и безопасные запросы', duration: 28, type: 'text', contentText: article(
          '# Несколько изменений как одна операция',
          'Транзакция объединяет изменения: либо фиксируются все, либо выполняется откат. Если запись на курс сопровождается созданием события, сбой между двумя INSERT не должен оставить половину операции. BEGIN начинает транзакцию, COMMIT фиксирует, ROLLBACK отменяет незавершённые изменения.',
          code('sql', 'BEGIN;\n\nINSERT INTO enrollments (student_id, course_id)\nVALUES (101, 1);\n\nINSERT INTO activity_log (student_id, event_type, course_id)\nVALUES (101, \'enrolled\', 1);\n\nCOMMIT;'),
          '## Что обеспечивает ACID',
          'Атомарность отвечает за «всё или ничего». Согласованность означает сохранение заданных ограничений. Изоляция определяет взаимодействие параллельных транзакций. Долговечность — сохранение зафиксированного результата согласно гарантиям СУБД. Одной транзакции недостаточно для любых гонок: уровень изоляции, блокировки и ограничения выбирают под сценарий.',
          '## Параметризованные запросы',
          'Ввод передают параметрами драйвера, а не склеивают с SQL. Например, SELECT id FROM students WHERE email = ? — шаблон, а email передаётся отдельным значением. Проверка формата email не заменяет параметризацию.',
          '## Практика',
          'Создайте activity_log и выполните транзакцию. Вызовите ошибку второго INSERT и выполните ROLLBACK: новой записи в enrollments быть не должно. Отдельно опишите, что произойдёт, если два студента одновременно займут последнее свободное место.'
        ) },
        { id: 'db-2-2', title: 'Контроль: связи и транзакции', duration: 9, type: 'quiz', quiz: [
          { id: 'db-q1', question: 'Как запретить повторную запись одного студента на один курс?', options: ['Хранить название курса в имени студента', 'Ограничить уникальность пары student_id и course_id', 'Убрать первичные ключи', 'Сортировать таблицу по дате'], correctAnswer: 1, explanation: 'Составной PRIMARY KEY или UNIQUE(student_id, course_id) гарантирует уникальность пары на уровне БД, включая конкурирующие запросы.' },
          { id: 'db-q2', question: 'Как показать все курсы, включая те, на которые никто не записан?', options: ['courses LEFT JOIN enrollments', 'Только INNER JOIN', 'DELETE FROM enrollments', 'COUNT без FROM'], correctAnswer: 0, explanation: 'LEFT JOIN сохраняет все курсы из левой таблицы. Для числа записей используйте COUNT по ненулевому ключу правой таблицы.' },
          { id: 'db-q3', question: 'Что означает атомарность транзакции?', options: ['Все запросы работают мгновенно', 'Изменения фиксируются целиком или откатываются целиком', 'Можно хранить только одну таблицу', 'Все пользователи видят один пароль'], correctAnswer: 1, explanation: 'Атомарность предотвращает частично выполненную операцию. Скорость и уровень изоляции — другие характеристики.' },
          { id: 'db-q4', question: 'Как передавать введённый email в SQL-запрос?', options: ['Склеивать SQL с email', 'Отдельным параметром драйвера', 'Заменять пробелы и склеивать', 'Добавлять email в имя таблицы'], correctAnswer: 1, explanation: 'Параметризация отделяет данные от SQL-кода и предотвращает интерпретацию пользовательского значения как части запроса.' },
        ] },
      ] },
    ],
  },
  {
    id: 'web-development', title: 'Web Application Development',
    description: 'TypeScript, HTTP и REST: типы данных, запросы к API, состояния загрузки и разделение клиентской и серверной ответственности.',
    category: 'Веб-разработка', author: 'Мадина Ермекова', authorRole: 'Преподаватель веб-разработки',
    duration: '', thumbnail: 'marketing', level: 'Средний уровень', rating: 0, students: 0,
    modules: [
      { id: 'web-module-1', title: 'Типы и протокол', lessons: [
        { id: 'web-1-1', title: 'TypeScript: интерфейсы и сужение типов', duration: 25, type: 'text', contentText: article(
          '# Делаем состояния явными',
          'TypeScript проверяет совместимость данных до запуска. Интерфейс описывает форму объекта, объединение — допустимые варианты. Если тип урока определяет набор полей, дискриминируемое объединение помогает не обращаться к videoUrl у текстового урока.',
          code('typescript', 'type Lesson =\n  | { id: string; type: "text"; content: string }\n  | { id: string; type: "video"; videoUrl: string }\n  | { id: string; type: "quiz"; questions: string[] };\n\nfunction describe(lesson: Lesson): string {\n  switch (lesson.type) {\n    case "text": return lesson.content;\n    case "video": return lesson.videoUrl;\n    case "quiz": return `Вопросов: ${lesson.questions.length}`;\n  }\n}'),
          '## Сужение типа',
          'После проверки lesson.type === "video" компилятор знает, что videoUrl существует. Это безопаснее множества необязательных полей, сочетания которых могут не иметь смысла. unknown требует проверки перед использованием, а any отключает полезную проверку.',
          '## Граница API',
          'Типы TypeScript исчезают при сборке и не проверяют фактический JSON. Выражение response.json() as Course не валидирует ответ. Внешние данные проверяют во время выполнения: обязательные поля, типы, допустимые значения и ссылки.',
          '## Практика',
          'Добавьте вариант lesson.type === "assignment" с deadline. Обновите функцию описания. Напишите проверку, что входящий объект имеет строковый id и допустимый type; некорректные данные должны приводить к понятной ошибке.'
        ) },
        { id: 'web-1-2', title: 'HTTP и REST: контракт клиент–сервер', duration: 26, type: 'text', contentText: article(
          '# Ресурс, метод и статус',
          'В HTTP клиент отправляет запрос с методом, адресом, заголовками и иногда телом. Сервер возвращает статус, заголовки и тело ответа. REST-подход организует API вокруг ресурсов: courses, enrollments, lessons.',
          code('http', 'GET /api/courses?category=programming\nAccept: application/json\n\nPOST /api/enrollments\nContent-Type: application/json\n\n{ "courseId": "oop" }\n\nHTTP/1.1 201 Created\nContent-Type: application/json\n\n{ "id": "enr-101", "courseId": "oop", "status": "active" }'),
          '## Методы и коды',
          'GET читает данные. POST создаёт ресурс или запускает действие. PATCH частично изменяет ресурс, DELETE удаляет. 200 — успешный ответ, 201 — создание, 400 — неверный запрос, 401 — требуется аутентификация, 403 — доступ запрещён, 404 — ресурс не найден, 409 — конфликт состояния.',
          '## Откуда сервер берёт пользователя',
          'Сервер определяет пользователя по проверенной сессии или токену, а не доверяет studentId из тела запроса. Студент не должен получать права преподавателя, изменив role в браузере. Клиент может скрыть кнопку, но разрешение проверяет сервер.',
          '## Практика',
          'Опишите контракты записи на курс, получения урока и завершения урока. Укажите поля, успешный ответ и ошибки. Для повторного завершения одного урока определите поведение, которое не начисляет прогресс дважды.'
        ) },
      ] },
      { id: 'web-module-2', title: 'Запросы и состояние приложения', lessons: [
        { id: 'web-2-1', title: 'Fetch, ошибки и хранение данных', duration: 30, type: 'text', contentText: article(
          '# Полный цикл запроса',
          'Экрану нужны четыре состояния: загрузка, данные, пустой результат и ошибка. fetch отклоняет promise при некоторых сетевых сбоях, но HTTP 404 и 500 сами по себе не вызывают catch: нужно проверять response.ok.',
          code('typescript', 'async function loadCourses(signal?: AbortSignal) {\n  const response = await fetch("/api/courses", { signal });\n  if (!response.ok) {\n    throw new Error(`Ошибка загрузки: ${response.status}`);\n  }\n  return await response.json();\n}\n\nconst controller = new AbortController();\nloadCourses(controller.signal).catch(error => {\n  if (error.name !== "AbortError") console.error(error.message);\n});\n// При закрытии экрана: controller.abort();'),
          '## Клиентский store и база данных',
          'Store хранит состояние интерфейса: пользователя, фильтры, курсы и прогресс. LocalStorage сохраняет строки в конкретном браузере на конкретном origin. Это не общая серверная БД: другой браузер не увидит изменения, а пользователь может отредактировать содержимое через инструменты разработчика.',
          '## Имитация и реальная архитектура',
          'В прототипе асинхронный сервис возвращает локальные данные и имитирует задержку. Для серверной версии этот слой заменяют запросами к API; сервер проверяет сессию и права, выполняет операции в БД и возвращает результат. Пароли на сервере хранят как стойкие хеши с солью, а не открытый текст.',
          '## Практика',
          'Нарисуйте путь «кнопка завершения → сервис → проверка прав → запись прогресса → обновление store». Отметьте, какие шаги браузерный прототип только имитирует. Воспроизведите загрузку, пустой каталог, HTTP-ошибку и отмену запроса.'
        ) },
        { id: 'web-2-2', title: 'Контроль: API и ответственность сервера', duration: 9, type: 'quiz', quiz: [
          { id: 'web-q1', question: 'Вызовет ли fetch catch только потому, что сервер вернул HTTP 404?', options: ['Да, всегда', 'Нет, статус проверяется через response.ok или response.status', 'Только на телефоне', 'Fetch не поддерживает HTTP'], correctAnswer: 1, explanation: 'HTTP-ответ с ошибочным статусом всё ещё является полученным ответом. Код должен проверить статус и выбросить исключение.' },
          { id: 'web-q2', question: 'Где обязательно проверять право преподавателя создавать курс в реальном приложении?', options: ['Только по видимости кнопки', 'На сервере после проверки сессии', 'Только в CSS', 'В названии email'], correctAnswer: 1, explanation: 'Браузерный код и запросы можно изменить. Сервер устанавливает личность пользователя и самостоятельно проверяет разрешение.' },
          { id: 'web-q3', question: 'Что верно о LocalStorage?', options: ['Это общая БД для всех студентов', 'Данные доступны только серверу', 'Это хранилище строк в конкретном браузере для данного origin', 'Оно автоматически шифрует все пароли'], correctAnswer: 2, explanation: 'LocalStorage — клиентское хранилище. Оно полезно для прототипа и настроек, но не обеспечивает общую БД, серверные права или безопасное хранение паролей.' },
          { id: 'web-q4', question: 'Проверяет ли JSON as Course структуру данных во время выполнения?', options: ['Да, все поля валидируются', 'Нет, это утверждение типа для компилятора', 'Только если Course содержит id', 'Оно преобразует JSON в SQL'], correctAnswer: 1, explanation: 'Type assertion не создаёт runtime-проверку. Для внешнего JSON нужна явная валидация структуры и значений.' },
        ] },
      ] },
    ],
  },
  {
    id: 'algorithms', title: 'Algorithms and Data Structures',
    description: 'Оценка сложности, линейный и бинарный поиск, сортировка и выбор структур данных. Разбор алгоритмов на небольших проверяемых примерах.',
    category: 'Алгоритмы', author: 'Ерасыл Төлегенов', authorRole: 'Преподаватель алгоритмов и структур данных',
    duration: '', thumbnail: 'creative', level: 'Базовый уровень', rating: 0, students: 0,
    modules: [
      { id: 'algo-module-1', title: 'Сложность и поиск', lessons: [
        { id: 'algo-1-1', title: 'Big O: как растёт объём работы', duration: 24, type: 'text', contentText: article(
          '# Сравниваем алгоритмы при росте входа',
          'Асимптотическая сложность описывает рост числа операций относительно размера входа n. O(1) — ограниченный постоянный объём, O(n) — линейный рост, O(n²) — квадратичный. Константы и младшие слагаемые опускают: O(3n + 7) упрощается до O(n).',
          code('typescript', 'function contains(values: number[], target: number): boolean {\n  for (const value of values) {\n    if (value === target) return true;\n  }\n  return false;\n}\n\nfunction countPairs(values: number[]): number {\n  let count = 0;\n  for (let i = 0; i < values.length; i++) {\n    for (let j = i + 1; j < values.length; j++) count++;\n  }\n  return count;\n}'),
          '## Анализ примеров',
          'contains делает до n сравнений: худший случай O(n), дополнительная память O(1). countPairs рассматривает n(n−1)/2 пар, поэтому время O(n²). Ранний выход улучшает отдельные входы, но не меняет худший случай линейного поиска.',
          '## Границы оценки',
          'Big O — верхняя асимптотическая граница, а не точное время в миллисекундах. Уточняйте худший, средний или амортизированный случай. Учитывайте и память: копия массива из n элементов требует O(n) дополнительного места.',
          '## Практика',
          'Посчитайте пары для n = 4 и n = 8. Оцените два последовательных цикла по n и два вложенных: первая конструкция линейная, вторая квадратичная. Объясните различие, считая итерации.'
        ) },
        { id: 'algo-1-2', title: 'Бинарный поиск и инвариант границ', duration: 28, type: 'text', contentText: article(
          '# Отбрасываем половину диапазона',
          'Бинарный поиск применим к **отсортированному** массиву с быстрым доступом по индексу. Сравниваем цель со средним элементом и оставляем нужную половину. За O(log n) шагов диапазон становится пустым или цель находится.',
          code('typescript', 'function binarySearch(values: number[], target: number): number {\n  let left = 0;\n  let right = values.length - 1;\n  while (left <= right) {\n    const mid = left + Math.floor((right - left) / 2);\n    if (values[mid] === target) return mid;\n    if (values[mid] < target) left = mid + 1;\n    else right = mid - 1;\n  }\n  return -1;\n}\n\nbinarySearch([3, 7, 12, 18, 25], 18); // 3'),
          '## Инвариант',
          'Если цель присутствует и ещё не найдена, она находится между left и right включительно. После сравнения mid исключается вместе с неподходящей половиной. Обновления mid + 1 и mid − 1 обеспечивают уменьшение диапазона и завершение цикла.',
          '## Граничные случаи',
          'Пустой массив возвращает −1. Проверьте один элемент, отсутствие цели, первый и последний элемент. При дубликатах алгоритм возвращает одно из совпадений; поиск первого вхождения требует изменения условия.',
          '## Практика',
          'Выпишите left, right и mid для поиска 7 в [3, 7, 12, 18, 25]. Затем найдите 8. Объясните, почему сортировать заново перед каждым одиночным поиском может быть дороже линейного прохода.'
        ) },
      ] },
      { id: 'algo-module-2', title: 'Сортировка и выбор структуры', lessons: [
        { id: 'algo-2-1', title: 'Сортировка вставками и структуры данных', duration: 30, type: 'text', contentText: article(
          '# Поддерживаем отсортированный префикс',
          'Сортировка вставками расширяет отсортированную часть массива. Очередной элемент сохраняется в key, большие элементы сдвигаются вправо, затем key вставляется на освободившееся место. Это простой алгоритм для небольших или почти упорядоченных наборов.',
          code('typescript', 'function insertionSort(input: number[]): number[] {\n  const values = [...input];\n  for (let i = 1; i < values.length; i++) {\n    const key = values[i];\n    let j = i - 1;\n    while (j >= 0 && values[j] > key) {\n      values[j + 1] = values[j];\n      j--;\n    }\n    values[j + 1] = key;\n  }\n  return values;\n}\n\ninsertionSort([5, 2, 4, 1]); // [1, 2, 4, 5]'),
          '## Время и память',
          'Для обратно отсортированного массива число сдвигов O(n²). Для уже отсортированного — O(n). Сама сортировка на месте использует O(1) дополнительной памяти, однако эта функция копирует вход и в целом использует O(n). Условие >, а не >=, сохраняет порядок равных элементов.',
          '## Подбираем структуру под задачу',
          'Стек работает по LIFO и подходит для отмены действий. Очередь работает по FIFO и подходит для обработки заявок. Множество удобно для уникальности. Хеш-таблица сопоставляет id объекту. Выбор зависит от нужных операций, порядка и ограничений памяти.',
          '## Практика',
          'Покажите массив [5, 2, 4, 1] после каждого внешнего прохода. Выберите структуры для истории отмены, очереди заявок студентов и множества пройденных уроков. Обоснуйте выбор через операции добавления и извлечения.'
        ) },
        { id: 'algo-2-2', title: 'Контроль: поиск, сложность и структуры', duration: 9, type: 'quiz', quiz: [
          { id: 'algo-q1', question: 'Что обязательно для бинарного поиска из урока?', options: ['Массив отсортирован по возрастанию', 'Все значения положительные', 'Длина массива чётная', 'Нет чисел больше 100'], correctAnswer: 0, explanation: 'Алгоритм выбирает половину по порядку значений. Без сортировки нельзя корректно исключить часть диапазона.' },
          { id: 'algo-q2', question: 'Какова худшая временная сложность двух вложенных циклов, каждый до n?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'], correctAnswer: 3, explanation: 'Для каждой из n внешних итераций выполняется до n внутренних: порядка n × n операций.' },
          { id: 'algo-q3', question: 'Почему insertionSort из урока требует O(n) дополнительной памяти?', options: ['Любой цикл требует O(n) памяти', 'Функция копирует массив через spread', 'Из-за переменной j', 'Из-за сравнения values[j] > key'], correctAnswer: 1, explanation: 'Копия input содержит n элементов. Сортировка вставками на месте могла бы использовать O(1), но эта функция сохраняет исходный массив.' },
          { id: 'algo-q4', question: 'Какая структура подходит для отмены последнего действия?', options: ['Очередь FIFO', 'Стек LIFO', 'Неупорядоченное множество', 'Матрица расстояний'], correctAnswer: 1, explanation: 'Стек извлекает последний добавленный элемент первым. Это соответствует отмене последнего действия.' },
        ] },
      ] },
    ],
  },
];

export function formatCourseDuration(minutes: number): string {
  const total = Math.max(0, Math.ceil(minutes));
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  return hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ''}` : `${remainder} мин`;
}

export const mockCourses: Course[] = courseSeed.map(course => ({
  ...course,
  duration: formatCourseDuration(getLessons(course).reduce((sum, lesson) => sum + lesson.duration, 0)),
}));

export function getLessons(course: Course): Lesson[] {
  return course.modules.flatMap(module => module.lessons);
}

export function getCourseProgress(course: Course, user: User | null): number {
  const lessons = getLessons(course);
  if (!user || lessons.length === 0) return 0;
  const completed = new Set(user.completedLessons);
  return Math.round(lessons.filter(lesson => completed.has(lesson.id)).length / lessons.length * 100);
}

export function getNextLesson(course: Course, user: User | null): Lesson {
  const lessons = getLessons(course);
  return lessons.find(lesson => !user?.completedLessons.includes(lesson.id)) ?? lessons[0];
}
