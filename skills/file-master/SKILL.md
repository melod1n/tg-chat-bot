---
name: file-master
description: Expert file system operations using manage_files tool — read, write, search, edit, manage directories, send attachments
triggers:
  - file
  - files
  - файл
  - файлы
  - directory
  - директория
  - read file
  - write file
  - create file
  - delete file
  - search files
  - file system
  - fs
tools:
  - manage_files
category: 📁 File System
---

# File Master

Экспертное управление файловой системой через единый инструмент `manage_files`. Все 15 операций с файлами и директориями (чтение, запись, поиск, редактирование, отправка) выполняются через один вызов с параметром `action`.

---

## Параметр `action`

Инструмент `manage_files` принимает обязательный параметр `action`, определяющий операцию:

| `action` | Обязательные параметры | Описание |
|----------|----------------------|----------|
| `read` | `path` | Прочитать содержимое файла |
| `list` | — | Показать содержимое директории (по умолчанию — корень) |
| `search` | `query` или `contentQuery` | Найти файлы по имени или содержимому |
| `create` | `path`, `content` | Создать новый файл |
| `update` | `path`, `content` | Обновить файл (замена, добавление в начало/конец) |
| `edit` | `path`, `operations` | Точное редактирование (замена строк, вставка, удаление) |
| `mkdir` | `path` | Создать директорию |
| `copy` | `sourcePath`, `targetPath` | Копировать файл или директорию |
| `move` | `sourcePath`, `targetPath` | Переместить/переименовать файл или директорию |
| `delete` | `path` | Удалить файл или директорию |
| `send` | `path` | Отправить файл пользователю |
| `begin_write` | — | Начать сессию чанковой записи |
| `write_chunk` | `sessionId`, `chunkIndex`, `chunk` | Записать фрагмент в рамках сессии |
| `finish_write` | `sessionId` | Завершить сессию и сохранить файл |
| `cancel_write` | `sessionId` | Отменить сессию, удалить временные данные |

---

## Операции чтения

### `read` — чтение файла
```json
{ "action": "read", "path": "docs/readme.md" }
```
Для больших файлов: `offset` и `limit` (в строках).

### `list` — просмотр директории
```json
{ "action": "list", "path": "docs" }
```
Без `path` — корневая директория.

### `search` — поиск файлов
По имени: `{ "action": "search", "query": "config", "recursive": true, "extensions": [".json", ".yaml"] }`
По содержимому: `{ "action": "search", "contentQuery": "TODO", "recursive": true, "maxResults": 10 }`
Опционально: `recursive`, `extensions`, `maxResults`.

---

## Операции записи

### `create` — создание файла
```json
{ "action": "create", "path": "notes/todo.md", "content": "# Задачи\n- [ ] Пункт 1", "overwrite": false, "createParents": true }
```
`overwrite: false` — ошибка, если файл существует. `createParents: true` — создать родительские директории.

### `update` — обновление файла
```json
{ "action": "update", "path": "notes/todo.md", "content": "- [x] Готово\n", "mode": "append" }
```
`mode`: `replace` (по умолчанию), `append` (в конец), `prepend` (в начало).

### `edit` — точное редактирование
```json
{
  "action": "edit", "path": "config.json",
  "operations": [
    { "type": "replace", "oldText": "\"port\": 3000", "newText": "\"port\": 8080" },
    { "type": "insertAfter", "searchText": "\"dependencies\": {", "newText": "    \"express\": \"^4.18.0\",\n" },
    { "type": "delete", "searchText": "// deprecated" }
  ],
  "dryRun": false, "createBackup": true
}
```
Типы: `replace`, `insertBefore`, `insertAfter`, `delete`. `dryRun` — предпросмотр. `createBackup` — `.bak` копия.

---

## Операции с директориями

```json
// Создать (родительские директории — автоматически)
{ "action": "mkdir", "path": "projects/new-project/src" }

// Копировать (recursive — для директорий, overwrite/createParents — опционально)
{ "action": "copy", "sourcePath": "template", "targetPath": "projects/new-project", "recursive": true }

// Переместить/переименовать
{ "action": "move", "sourcePath": "old.txt", "targetPath": "new.txt" }

// Удалить файл
{ "action": "delete", "path": "temp/obsolete.txt" }
// Удалить директорию — обязательно recursive: true
{ "action": "delete", "path": "temp/old-logs", "recursive": true }
```

---

## Отправка файла

```json
{ "action": "send", "path": "reports/analysis.md", "fileName": "Анализ.md", "maxBytes": 10485760 }
```
`fileName` — отображаемое имя (опционально). `maxBytes` — лимит, по умолчанию 10 МБ.

---

## Чанковая запись (для больших файлов)

Когда файл слишком большой для `create`/`update`. Поток: `begin_write` → `write_chunk` × N → `finish_write`. Отмена: `cancel_write`.

```json
{ "action": "begin_write" }
// → возвращает sessionId

{ "action": "write_chunk", "sessionId": "abc", "chunkIndex": 0, "chunk": "Часть 1\n" }
{ "action": "write_chunk", "sessionId": "abc", "chunkIndex": 1, "chunk": "Часть 2\n" }

{ "action": "finish_write", "sessionId": "abc" }
// или отмена: { "action": "cancel_write", "sessionId": "abc" }
```

---

## Рекомендации

- **Читай перед редактированием**: перед `edit` всегда делай `read`, чтобы точно скопировать фрагменты для `oldText`/`searchText`. Пробелы, отступы и переводы строк критичны.
- **Ищи перед чтением**: если не знаешь точный путь, сначала `search` или `list`. Не угадывай пути.
- **Выбирай правильный инструмент**: маленький новый файл → `create`; полная замена → `update` (`mode: "replace"`); добавление → `update` (`mode: "append"/"prepend"`); точечные правки → `edit`; большой файл → чанковая запись.
- **Не злоупотребляй чанковой записью**: для файлов <4000 символов используй `create`/`update`. Чанки — только для действительно больших файлов.

---

## Правила безопасности

- **Только относительные пути**: все пути относительно корня рабочей директории. Абсолютные (`/etc/passwd`) и `../` запрещены. Symlink'и за пределами рабочей директории не обрабатываются.
- **Деструктивные операции — только явно**: `delete`, `move` с перезаписью, `update` с `mode: "replace"` — только когда пользователь чётко просит. На размытые запросы вроде «почисти файлы» — уточняй.
- **Предпросмотр**: для сложных правок используй `edit` с `dryRun: true`. Для критичных файлов включай `createBackup: true`.

---

## Возможные ошибки

| Ошибка | Причина | Решение |
|--------|---------|---------|
| `Path traversal detected` | `../` или абсолютный путь | Используй относительные пути |
| `File not found` | Файл не существует | Проверь через `list`/`search` |
| `File already exists` | Файл есть, `overwrite: false` | Укажи `overwrite: true` или другое имя |
| `Directory not empty` | Удаление без `recursive` | Добавь `recursive: true` |
| `Invalid session ID` | Неверный/истёкший `sessionId` | Начни заново через `begin_write` |
| `Search text not found` | `oldText`/`searchText` не совпал | Сделай `read` и скопируй точно |
| `Multiple matches` | Несколько совпадений в `edit` | Уточни фрагмент, добавив контекст |
