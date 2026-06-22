---
name: finance-market
description: Курсы валют, конвертация и история курсов. Использует get_financial_market_data, convert_currency, get_currency_history. Ключевые слова: «курс», «конверт», «история».
triggers:
  - курс
  - рынок
  - валют
  - обмен
  - конверт
  - переведи
  - сколько стоит
  - история курса
  - график курса
  - динамика
tools:
  - get_financial_market_data
  - convert_currency
  - get_currency_history
category: 🖥️ System
---

## Курсы валют

1. Вызови `get_financial_market_data`:
   - Без параметров — получить все курсы.
   - С `pairs: ["btc_to_usd"]` — получить конкретную пару (например, только Bitcoin).

2. Инструмент возвращает готовый Markdown в поле `markdown`. Используй его напрямую — **не перестраивай таблицы, не меняй эмодзи, не добавляй лишних фраз**.

3. Поддерживаемые пары:
   Фиат: USD/RUB, USD/EUR, USD/KZT, USD/UAH, USD/BYN, USD/GBP, USD/CNY, USD/PLN
   Крипта/металлы: BTC/USD, ETH/USD, SOL/USD, TON/USD, XAU/USD, USDT/USD

4. Эмодзи направления в колонке «Изм. 24ч»:
   `direction === "up"` → ↗️
   `direction === "down"` → ↘️
   `direction === "stable"` → ➡️

5. Отвечай строго содержимым поля `markdown`. Никаких «вот курс», «держи» и прочих лишних фраз.

## Конвертация валют

1. Вызови `convert_currency`:
   - `from: "USD"`, `amount: 100` — конвертировать 100 USD во все валюты.
   - `from: "USD"`, `amount: 100`, `to: "RUB"` — конвертировать только в RUB.

2. Инструмент возвращает готовый Markdown в поле `markdown`. Используй его напрямую.

3. Отвечай строго содержимым поля `markdown`.

## История курса

1. Вызови `get_currency_history`:
   - `pair: "usd_to_rub"` — получить историю курса USD/RUB за ~30 дней.
   - `pair: "btc_to_usd"` — получить историю курса BTC/USD.

2. Инструмент возвращает готовый Markdown в поле `markdown`. Используй его напрямую.

3. Отвечай строго содержимым поля `markdown`.
