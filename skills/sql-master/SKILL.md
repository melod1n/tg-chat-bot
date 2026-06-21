---
name: sql-master
description: SQL query optimization, database design, and data analysis expert
triggers:
  - sql
  - database
  - query
  - postgres
  - mysql
  - schema
  - index
category: 💻 Development
---

# SQL Master — Query Optimization & Database Design

Best practices for writing efficient, correct, and maintainable SQL. Covers query optimization,
schema design, indexing strategy, and common anti-patterns across PostgreSQL, MySQL, and
SQLite.

---

## Query Optimization

### The Optimization Workflow

```
1. WRITE → Write the simplest correct query first.
2. EXPLAIN → Analyze the execution plan.
3. INDEX → Add or adjust indexes based on plan output.
4. MEASURE → Compare before/after timing.
5. REFINE → Rewrite only if indexes don't help.
```

### Reading EXPLAIN Output

```sql
EXPLAIN ANALYZE SELECT ...;
```

Key signals to watch for:

| Plan Node | Meaning | Action |
|-----------|---------|--------|
| `Seq Scan` on large table | Full table scan | Add index or rewrite WHERE clause |
| `Nested Loop` with high row count | Inefficient join | Add index on join column or consider hash join |
| `Sort` with high cost | Sorting in memory/disk | Add index that matches ORDER BY |
| `Bitmap Heap Scan` | OK for medium selectivity | Fine; index is being used |
| `Index Only Scan` | Ideal | No table access needed |

### Index Strategy

```sql
-- Single-column index for exact lookups and joins
CREATE INDEX idx_users_email ON users(email);

-- Composite index for multi-column WHERE clauses (order matters!)
CREATE INDEX idx_orders_user_date ON orders(user_id, created_at);

-- Partial index for filtered queries
CREATE INDEX idx_active_users ON users(email) WHERE active = true;

-- Covering index (include non-key columns for index-only scans)
CREATE INDEX idx_users_email_name ON users(email) INCLUDE (name);
```

**Composite index column order:**
1. Columns used in equality conditions first (`WHERE col = 'value'`).
2. Columns used in range conditions last (`WHERE col > value`).
3. Columns used for sorting after that.

### Avoid N+1 Queries

```sql
-- BAD: N+1 (one query for users, then one query per user for orders)
SELECT * FROM users;
-- For each user: SELECT * FROM orders WHERE user_id = ?;

-- GOOD: single JOIN
SELECT u.*, o.*
FROM users u
LEFT JOIN orders o ON u.id = o.user_id;

-- GOOD: batch fetch with IN
SELECT * FROM orders WHERE user_id IN (1, 2, 3, ...);

-- GOOD: lateral join or subquery if you need aggregation
SELECT u.*, latest_order.total
FROM users u
LEFT JOIN LATERAL (
  SELECT total FROM orders o
  WHERE o.user_id = u.id
  ORDER BY o.created_at DESC
  LIMIT 1
) latest_order ON true;
```

### Query Rewriting Tips

- Prefer `WHERE EXISTS (...)` over `WHERE id IN (SELECT ...)` when the subquery is large.
- Use `UNION ALL` instead of `UNION` unless deduplication is needed (avoids sort).
- `COUNT(*)` is as fast as `COUNT(1)` in all modern databases — don't micro-optimize.
- Add `LIMIT` when you only need N rows (enables early termination in plans).
- Use `LEFT JOIN ... WHERE right.id IS NULL` for anti-joins.
- Avoid functions on indexed columns in WHERE: `WHERE LOWER(email) = ?` prevents index usage
  (use a functional index or a generated column instead).

---

## Schema Design Principles

### Normalization (3NF)

**Rule:** Every non-key column must depend on "the key, the whole key, and nothing but the key."

```sql
-- BAD (denormalized): user_name repeated in every order row
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER,
  user_name TEXT,    -- depends on user_id, not on order id
  total DECIMAL
);

-- GOOD (normalized):
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  total DECIMAL NOT NULL
);
```

When to denormalize deliberately:
- Read-heavy analytics where JOIN cost exceeds storage cost.
- Data that rarely changes and is read in bulk.
- Materialized views as a controlled form of denormalization.

### Constraints Are Your Friends

```sql
-- Use NOT NULL aggressively
email TEXT NOT NULL UNIQUE,
status TEXT NOT NULL DEFAULT 'active',

-- Use CHECK for business rules
price DECIMAL NOT NULL CHECK (price >= 0),
quantity INTEGER NOT NULL CHECK (quantity > 0),

-- Use foreign keys for referential integrity
user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

-- Use exclusion constraints (PostgreSQL) for non-overlapping ranges
EXCLUDE USING gist (room_id WITH =, tsrange(start_time, end_time) WITH &&)
```

### Data Types Matter

| Use Case | Preferred Type | Avoid |
|----------|---------------|-------|
| Boolean | `BOOLEAN` | `TINYINT(1)`, `CHAR(1)` |
| Timestamps | `TIMESTAMPTZ` | `TIMESTAMP`, `VARCHAR` |
| Money | `DECIMAL(19,4)` or `NUMERIC` | `FLOAT`, `DOUBLE` |
| Enum-ish values | Lookup table + FK | `ENUM` type (hard to alter) |
| UUIDs (PK) | `UUID` | `VARCHAR(36)` |
| JSON documents | `JSONB` (Postgres) | `TEXT` with JSON inside |

---

## Common Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| No primary key | No reliable row identification; poor performance | Every table must have a PK |
| `SELECT *` in prod | Wastes bandwidth, breaks when schema changes | List explicit columns |
| Implicit column order in INSERT | Breaks when columns are added/reordered | Always specify columns: `INSERT INTO t (a, b) VALUES (...)` |
| Missing indexes on FK columns | Every DELETE/UPDATE on parent scans child table | Index every FK column |
| `VARCHAR(255)` cargo cult | Arbitrary limit from old MySQL/UTF-8 defaults | Use appropriate length or `TEXT` |
| Double-quoted identifiers | Forces case-sensitivity, hurts portability | Use unquoted lowercase names |
| EAV (Entity-Attribute-Value) | Turns SQL into a key-value store; impossible to index/query | Use JSONB or proper relational design |
| Naive pagination with OFFSET | Scans and discards rows; slow on page 1000 | Use keyset/cursor pagination: `WHERE id > last_seen_id ORDER BY id LIMIT N` |

---

## Transaction Best Practices

```sql
-- Keep transactions short
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;

-- Use appropriate isolation level
BEGIN ISOLATION LEVEL SERIALIZABLE;  -- When consistency is critical
BEGIN ISOLATION LEVEL READ COMMITTED; -- Default; good for most cases

-- Handle deadlocks and serialization failures with retry logic at the application level
```

---

## Review Checklist

When reviewing SQL or schema changes, verify:

- [ ] **EXPLAIN** has been run on all new/modified queries against realistic data volumes.
- [ ] Every table has a **primary key** and appropriate **indexes** for its query patterns.
- [ ] All **foreign keys** are indexed.
- [ ] `SELECT *` is not used in application code.
- [ ] No **N+1 queries** — related data is fetched with JOINs or batch queries.
- [ ] **Constraints** (NOT NULL, CHECK, UNIQUE, FK) are used to enforce data integrity at the
  database level.
- [ ] **Data types** are appropriate (no storing dates as VARCHAR, money as FLOAT).
- [ ] **Transactions** are used for multi-statement writes; transactions are kept short.
- [ ] Migration scripts include a **rollback plan** or are designed to be reversible.
- [ ] **Pagination** uses keyset/cursor pagination for large tables, not OFFSET.
- [ ] Query **performance** has been measured on a dataset comparable to production size.
