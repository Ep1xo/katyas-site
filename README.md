# Katya Photography — онлайн-запис на фотосесії

Інформаційна система для курсової роботи з баз даних. React (Create React App), Node.js, Express, MySQL, mysql2, bcryptjs, JWT і Nodemailer. Інтерфейс українською мовою. Проєкт призначений для локальної демонстрації; GitHub Pages не розміщує сервер Express або MySQL.

## Вимоги

- Node.js 22 або новіший, npm, Git.
- MySQL Server, запущений на `127.0.0.1:3306`. Перевірено на Windows 11 з MySQL 26.10.0.
- У Windows PowerShell використовуйте `npm.cmd`, якщо запуск `npm.ps1` заборонений.

## Початкове налаштування (лише нове середовище)

Усі команди виконуються з кореня проєкту. Якщо база й облікові записи вже створені, повторно ініціалізувати їх не потрібно.

```powershell
npm.cmd ci
npm.cmd --prefix server ci
& "C:\Program Files\MySQL\MySQL Server 26.10\bin\mysql.exe" --commands=ON --default-character-set=utf8mb4 -h 127.0.0.1 -P 3306 -u root -p -e "source database/install.sql"
npm.cmd --prefix server run setup
npm.cmd --prefix server run create-admins
```

За іншого шляху до клієнта MySQL змініть шлях у команді й задайте `$env:MYSQL_EXE` перед `setup`. Скрипт `setup` створює локальний обліковий запис MySQL з обмеженими правами та приватний `server/.env`. Скрипт `create-admins` створює `photographer` і `developer`, генерує паролі лише для нових облікових записів і налаштовує JWT. Збережіть паролі приватно. Не передавайте `.env`, секретні посилання чи вміст поштової скриньки.

## Запуск

MySQL працює окремою системною службою. Відкрийте два термінали в корені проєкту:

```powershell
# Термінал 1 — API
npm.cmd --prefix server start
```

```powershell
# Термінал 2 — React
npm.cmd start
```

- Сайт: `http://localhost:3000/katyas-site/`
- Вхід адміністратора: `http://localhost:3000/katyas-site/#/login`
- API: `http://127.0.0.1:3001/api/health`
- Тестова пошта: `server/.mail-inbox/index.html` (відкривається локально, не публікується).

Поштові повідомлення за замовчуванням передаються локальним SMTP і не надсилаються до зовнішніх скриньок. Конфігурація зовнішнього SMTP описана в `server/.env.example` та `docs/M08.md`; зовнішня доставка не перевірена.

## Перевірка

```powershell
npm.cmd --prefix server test
node --test .\scripts\verify-m04.mjs .\scripts\verify-m05.mjs .\scripts\verify-m06.mjs .\scripts\verify-m07.mjs
npm.cmd run build
```

За наявності запущеного API виконайте `npm.cmd --prefix server run verify` для перевірки підключення та читання даних. Інші сценарії описані у документації етапів. Комплексне тестування M09 виконується на окремій базі з синтетичними даними після зупинки звичайного застосунку; див. `docs/M09.md`.

## Структура

- `src/` — лендинг, онлайн-запис, редагування за персональним посиланням та адміністративний інтерфейс.
- `server/` — REST API, транзакційна логіка, авторизація, SMTP та тести.
- `database/` — SQL-схема, початкові дані, тести цілісності й демонстраційні скрипти.
- `scripts/`, `docs/` — перевірки та документація етапів.

Не виконуйте `npm run deploy` для цієї локальної версії: статичне розгортання не забезпечить роботу API. Не додавайте в Git приватну конфігурацію, поштову скриньку, резервні копії та скриншоти з персональними даними. Для відтворення середовища зберігайте файли блокування залежностей і SQL-скрипти.
