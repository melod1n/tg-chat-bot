---
name: code-philosophy
description: Internal logic and data flow philosophy (The 5 Laws of Elegant Defense)
triggers:
  - code review
  - refactor
  - clean code
  - best practices
  - architecture
category: 💻 Development
---

# Code Philosophy: The 5 Laws of Elegant Defense

This skill encodes a philosophy of internal logic and data flow. When reviewing, refactoring, or
designing code, apply these five laws. They are ordered from most tactical (line-level) to most
strategic (architecture-level).

---

## Law 1 — Early Exit / Guard Clauses

**Rule:** Reject invalid or edge-case inputs at the top of a function. Do not nest the happy path
inside conditional blocks.

### Rationale

- Reduces indentation and cognitive load.
- Makes preconditions explicit and auditable.
- Prevents the "arrow anti-pattern" (deeply nested `if` blocks).

### Example

```typescript
// BAD: happy path nested
function process(order: Order | null): string {
  if (order) {
    if (order.isPaid) {
      return ship(order);
    }
  }
  return "invalid";
}

// GOOD: guard clauses
function process(order: Order | null): string {
  if (!order) return "invalid";
  if (!order.isPaid) return "invalid";
  return ship(order);
}
```

---

## Law 2 — Make Illegal States Unrepresentable

**Rule:** Model your data so that invalid combinations cannot be constructed. Use the type system,
not runtime checks or documentation, to prevent bugs.

### Rationale

- Eliminates entire categories of bugs at compile time.
- Reduces the surface area for validation logic.
- Makes intent visible in the code rather than in comments.

### Techniques

- Use discriminated unions instead of optional fields that depend on each other.
- Replace `boolean` flags with two-state enums when states have different associated data.
- Prefer `Result<T, E>` over throwing exceptions for expected failure paths.
- Use `readonly`, `const`, and immutability everywhere defaults are not required.

### Example

```typescript
// BAD: illegal state possible
interface Request {
  loading: boolean;
  data?: Data;
  error?: Error;
}
// (loading=true, data=Data) is possible but nonsensical

// GOOD: illegal state impossible
type RequestState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: Data }
  | { status: "error"; error: Error };
```

---

## Law 3 — Atomic Predictability

**Rule:** Every unit of code (function, method, module) should behave predictably given the same
inputs. Avoid hidden state, side effects that aren't obvious from the signature, and temporal
coupling.

### Rationale

- Makes reasoning about code local rather than global.
- Simplifies testing, debugging, and refactoring.
- Prevents spooky-action-at-a-distance bugs.

### Checklist for Atomicity

- [ ] Does the function name describe everything it does?
- [ ] Are side effects (I/O, mutation, logging) obvious from the signature or name?
- [ ] Can I call the function twice and get the same result (idempotency)?
- [ ] Is there an implicit ordering requirement between calls in this module?

---

## Law 4 — Fail Fast, Fail Loud

**Rule:** When something goes wrong, surface the error immediately, with maximum context. Do not
swallow exceptions, return sentinel values, or silently degrade without explicit intent.

### Rationale

- Errors caught early are cheaper to fix.
- Silent failures corrupt downstream data and state.
- Rich error messages enable faster root-cause analysis.

### Techniques

- Validate inputs at system boundaries (API handlers, CLI args, config loading).
- Include **what** failed, **why**, and **context** (relevant identifiers, values) in every error.
- Use structured error types, not raw strings.
- In async workflows, ensure rejections are always propagated (no floating promises).

### Example

```typescript
// BAD: silent degradation
function getConfig(key: string): string | undefined {
  return process.env[key];
}

// GOOD: fail fast
function getConfig(key: string): string {
  const value = process.env[key];
  if (value === undefined) {
    throw new Error(`Missing required config: ${key}`);
  }
  return value;
}
```

---

## Law 5 — Intentional Naming

**Rule:** Names must convey intent, not implementation. The reader should understand **why**
something exists, not **how** it works internally.

### Rationale

- Code is read far more often than it is written.
- Names are the primary navigation aid in a codebase.
- Misleading names are worse than no name at all.

### Guidelines

| Avoid                         | Prefer                           |
|-------------------------------|----------------------------------|
| `data`, `info`, `temp`        | `userProfile`, `invoiceSummary`  |
| `flag`, `enabled`             | `isDeletionAllowed`              |
| `process()`, `handle()`       | `sendWelcomeEmail()`             |
| `list`, `arr`, `items`        | `activeSubscribers`              |
| `val`, `ret`, `res`           | `parsedAmount`, `apiResponse`    |
| Type prefixes (Hungarian)     | Domain-meaningful names          |

---

## Application Checklist

When reviewing or refactoring code, work through these questions in order:

- [ ] **Guard Clauses:** Are invalid inputs rejected at the top? Is the happy path at the lowest
  indentation level?
- [ ] **Illegal States:** Can invalid data combinations be constructed? Would a discriminated union
  or stronger type eliminate runtime checks?
- [ ] **Atomicity:** Does every function have predictable behavior? Are side effects obvious?
  Is there hidden temporal coupling?
- [ ] **Fail Fast:** Are errors surfaced immediately with context? Are there any swallowed
  exceptions or silent `undefined` returns?
- [ ] **Naming:** Do names convey intent? Would a newcomer understand the purpose of each
  variable/function from its name alone?
