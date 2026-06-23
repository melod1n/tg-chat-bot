---
name: python-interpreter
description: Безопасное выполнение Python-кода в изолированном виртуальном окружении с предустановленными библиотеками и сбором результатов
triggers:
  - python
  - питон
  - .py
  - пайтон
  - выполни python
  - запусти python
  - python код
  - python code
  - venv
  - pip install
  - построй график
  - визуализируй
  - обработай данные
  - посчитай питоном
  - matplotlib
  - numpy
  - pandas
tools:
  - local_python_interpreter
category: 👤 Personal
---

# Python Interpreter — Безопасное выполнение Python-кода

Этот скилл учит правильно использовать инструмент `local_python_interpreter` — 
**реальный локальный Python-интерпретатор с изолированным виртуальным окружением**.
В отличие от OpenAI `code_interpreter` (песочница без файловой системы), этот инструмент
имеет доступ к реальной файловой системе **внутри изолированной сессии**.

---

## Виртуальное окружение (.venv)

При первом использовании `local_python_interpreter` автоматически создаётся виртуальное
окружение Python:

```
data/python-sessions/<userId>/
├── .venv/                    # Виртуальное окружение (создаётся один раз)
│   └── lib/python3.*/site-packages/
│       ├── numpy
│       ├── pandas
│       ├── matplotlib
│       ├── pillow (PIL)
│       ├── scipy
│       ├── sympy
│       └── openpyxl
└── runs/<runId>/             # Рабочая директория каждого запуска
    ├── script.py             # Твой код
    ├── inputs/               # Входящие файлы (если есть)
    └── outputs/              # Исходящие файлы → отправляются пользователю
```

**Ключевые моменты:**
- `.venv` **сохраняется между запусками** — все установленные библиотеки остаются
- Ты можешь доустанавливать библиотеки через `pip` прямо в коде
- Каждый запуск получает чистую рабочую директорию с `inputs/` и `outputs/`

---

## Базовые предустановленные библиотеки

При создании `.venv` сразу устанавливаются:

| Библиотека | Для чего |
|-----------|----------|
| `numpy` | Численные расчёты, массивы, линейная алгебра |
| `pandas` | Обработка таблиц, CSV, Excel, анализ данных |
| `matplotlib` | Построение графиков, диаграмм, визуализация |
| `pillow` (PIL) | Обработка изображений, конвертация форматов |
| `scipy` | Научные вычисления, статистика, оптимизация |
| `sympy` | Символьная математика, алгебра, уравнения |
| `openpyxl` | Чтение и запись Excel-файлов (.xlsx) |

Если нужна **другая библиотека** — установи её в коде:

```python
import subprocess, sys
subprocess.check_call([sys.executable, "-m", "pip", "install", "имя-библиотеки"])
import имя_библиотеки
```

Библиотека установится **один раз** и будет доступна во всех последующих запусках.

---

## Когда использовать `local_python_interpreter`

Используй `local_python_interpreter` когда нужно:

### Вычисления и обработка данных
- Посчитать сложную формулу
- Обработать CSV/Excel/JSON файл
- Провести статистический анализ
- Преобразовать данные из одного формата в другой

### Визуализация
- Построить график (линейный, столбчатый, круговой, scatter)
- Создать диаграмму
- Визуализировать данные (heatmap, гистограмма)
- Нарисовать схему или иллюстрацию

### Генерация файлов
- Создать PDF-отчёт
- Сгенерировать Excel-таблицу
- Собрать ZIP-архив
- Обработать изображение (обрезать, повернуть, наложить фильтр)

### Когда НЕ использовать
- ❌ Команды shell (ls, git, npm, docker) → используй `shell_execute`
- ❌ Чтение/запись файлов пользователя (вне outputs/) → используй `manage_files`
- ❌ Чистый анализ загруженных данных (без генерации файлов) → можно `code_interpreter`

---

## Как вызывать `local_python_interpreter`

### Базовый вызов
```
local_python_interpreter({"code": "print('Hello, world!')"})
```

### С входящими файлами (прикрепляются автоматически)
Когда пользователь прикрепляет файлы к сообщению, они попадают в `inputs/`:

```python
from pathlib import Path

# Прочитать прикреплённый CSV
import pandas as pd
df = pd.read_csv(INPUT_DIR / "data.csv")
print(df.describe())

# Сохранить результат
df.to_csv(OUTPUT_DIR / "result.csv", index=False)
```

### С stdin
```
local_python_interpreter({"code": "data = input()\nprint(data.upper())", "stdin": "hello"})
```

### С таймаутом
```
local_python_interpreter({"code": "долгий код...", "timeoutMs": 30000})
```

---

## Правила работы с outputs/

**ВСЕ** файлы, которые должны увидеть пользователь, необходимо сохранять в `OUTPUT_DIR`:

```python
# ✅ Правильно — используй OUTPUT_DIR
(OUTPUT_DIR / "chart.png").write_bytes(...)
df.to_csv(OUTPUT_DIR / "data.csv")
plt.savefig(str(OUTPUT_DIR / "plot.png"))

# ❌ Неправильно — не сохраняй мимо outputs/
(Path("/tmp/result.txt")).write_text(...)
df.to_csv("somewhere_else.csv")
```

**Доступные глобальные переменные:**
- `INPUT_DIR` — папка с входящими файлами
- `OUTPUT_DIR` — папка для исходящих файлов
- `WORK_DIR` — рабочая директория текущего запуска
- `input_path(name)` → `INPUT_DIR / name`
- `output_path(name)` → `OUTPUT_DIR / name`
- `load_attachments()` → список метаданных прикреплённых файлов

### Как отправляются результаты

| Файлов в outputs/ | Что получит пользователь |
|-------------------|--------------------------|
| 0 | Только текстовый вывод (`print(...)`) |
| 1 | Файл отправляется напрямую |
| 2+ | Файлы упаковываются в ZIP-архив |

**Поддерживаемые форматы файлов:**
- Изображения: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`
- Документы: `.pdf`, `.txt`, `.csv`, `.json`, `.xlsx`
- Аудио: `.mp3`, `.wav`
- Видео: `.mp4`
- Архивы: `.zip`

Максимальный размер одного файла: **50 МБ**.

---

## Примеры использования

### Пример 1: Построить график
```python
import matplotlib.pyplot as plt
import numpy as np

x = np.linspace(0, 10, 100)
y = np.sin(x)

plt.figure(figsize=(10, 6))
plt.plot(x, y, 'b-', linewidth=2)
plt.title('sin(x)')
plt.grid(True)
plt.savefig(str(OUTPUT_DIR / 'sine_wave.png'), dpi=100)
plt.close()

print('График сохранён в sine_wave.png')
```

### Пример 2: Обработать CSV и вернуть Excel
```python
import pandas as pd

# Читаем входящий CSV
df = pd.read_csv(INPUT_DIR / 'data.csv')

# Анализируем
summary = df.describe()
print(summary)

# Сохраняем в Excel
summary.to_excel(OUTPUT_DIR / 'analysis.xlsx')
```

### Пример 3: Установить библиотеку и использовать
```python
import subprocess, sys

# Устанавливаем один раз
subprocess.check_call([sys.executable, "-m", "pip", "install", "wordcloud"])

# Используем
from wordcloud import WordCloud
text = open(INPUT_DIR / 'text.txt').read()
wc = WordCloud(width=800, height=400).generate(text)
wc.to_file(str(OUTPUT_DIR / 'wordcloud.png'))
print('Облако слов готово!')
```

### Пример 4: Сгенерировать несколько файлов → получится ZIP
```python
import matplotlib.pyplot as plt
import numpy as np

# Генерируем 3 графика
for i, func in enumerate([np.sin, np.cos, np.tan]):
    x = np.linspace(0, 2*np.pi, 100)
    y = func(x)
    
    plt.figure(figsize=(8, 4))
    plt.plot(x, y)
    plt.title(func.__name__)
    plt.savefig(str(OUTPUT_DIR / f'plot_{i+1}.png'))
    plt.close()

print('3 графика упакованы в ZIP-архив')
```

---

## 🛡️ Правила безопасности (ОБЯЗАТЕЛЬНЫ К ИСПОЛНЕНИЮ)

Нарушение любого из этих правил приведёт к **немедленной блокировке выполнения**:

### ❌ ЗАПРЕЩЕНО категорически:

1. **Сетевые запросы** — никаких HTTP/HTTPS, сокетов, DNS
   - ❌ `urllib.request`, `requests`, `http.client`, `socket`, `urllib3`, `httpx`
   - ❌ `subprocess.run(["curl", ...])`, `subprocess.run(["wget", ...])`
   - ❌ Любые попытки подключиться к интернету или локальной сети

2. **Бесконечные циклы и тяжёлые операции**
   - ❌ `while True: ...`
   - ❌ Рекурсия без ограничения глубины
   - ❌ Выделение гигантских массивов (`[0] * 10**9`)
   - ❌ Создание тысяч процессов/потоков

3. **Выход за пределы рабочей директории**
   - ❌ Чтение файлов за пределами `WORK_DIR`
   - ❌ Запись в `/tmp`, `/home`, `/etc` и другие системные папки
   - ❌ Использование абсолютных путей кроме `INPUT_DIR` и `OUTPUT_DIR`
   - ❌ `os.system()`, `subprocess` (кроме `pip install`)

4. **Попытки обхода изоляции**
   - ❌ `os.system()`, `os.popen()`, `subprocess.Popen()` с произвольными командами
   - ❌ `ctypes`, `cffi` для вызова нативных функций
   - ❌ `eval()`, `exec()`, `compile()` на непроверенном коде
   - ❌ Изменение `sys.path`, `sys.modules` для загрузки внешних модулей

### ✅ РАЗРЕШЕНО:

- Использовать предустановленные библиотеки
- Устанавливать новые Python-пакеты через `pip`
- Читать файлы из `INPUT_DIR`
- Писать файлы в `OUTPUT_DIR`
- Использовать `print()` для вывода текста
- Работать с `pandas`, `numpy`, `matplotlib` и другими библиотеками
- Создавать поддиректории внутри `OUTPUT_DIR`

---

## Сравнение с другими инструментами

| Инструмент | Реальная ФС? | Интернет? | Установка пакетов? | Для чего |
|-----------|-------------|-----------|-------------------|----------|
| **`local_python_interpreter`** | ✅ Внутри сессии | ❌ Нет | ✅ Через pip | Вычисления, графики, обработка данных |
| `shell_execute` | ✅ Полный доступ | ✅ Да | ✅ Через apt/pip/npm | Системные команды, git, сборка |
| `code_interpreter` | ❌ Песочница | ❌ Нет | ❌ Только встроенные | Анализ загруженных файлов |

---

## Быстрый чек-лист перед вызовом

- [ ] Код использует только `print()` для текстового вывода
- [ ] Все файлы сохраняются в `OUTPUT_DIR` или через `output_path()`
- [ ] В коде нет сетевых запросов (urllib, requests, socket, curl, wget)
- [ ] Нет бесконечных циклов и рекурсий
- [ ] Нет выхода за пределы `WORK_DIR`
- [ ] Нет `os.system()` или `subprocess` кроме `pip install`
- [ ] Графики закрываются через `plt.close()` после сохранения
- [ ] Если нужна библиотека — она устанавливается в начале кода

**Когда сомневаешься — используй `local_python_interpreter`. Он безопаснее `shell_execute` и мощнее `code_interpreter`.**
