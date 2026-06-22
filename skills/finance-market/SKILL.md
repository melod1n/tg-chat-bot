---
name: finance-market
description: Курсы валют и крипты — две таблицы с эмодзи-индикаторами. Использует get_financial_market_data. Ключевое слово: «курс».
triggers:
  - курс
  - рынок
  - валют
  - обмен
  - рынок
tools:
  - get_financial_market_data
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
   `change.direction === "up"` → ↗️
   `change.direction === "down"` → ↘️
   `change.direction === "stable"` → ➡️
   нет change → ➡️

5. Если `has_24h_comparison` — false, инструмент добавит примечание «(24ч сравнение недоступно)».

6. Отвечай строго содержимым поля `markdown`. Никаких «вот курс», «держи» и прочих лишних фраз.
