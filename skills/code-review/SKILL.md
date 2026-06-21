---
name: code-review
description: Comprehensive code review methodology with severity classification
triggers:
  - review code
  - audit
  - check code
  - code quality
category: 💻 Development
---

# Code Review Methodology

A systematic, layered approach to code review. Reviews should be thorough but practical. The goal
is to find real bugs and design issues, not to enforce personal style preferences.

---

## The 4 Layers (Review in This Order)

### Layer 1 — Correctness

Does the code do what it claims to do?

- **Logic errors:** off-by-one, inverted conditions, missing edge cases.
- **Data integrity:** null/undefined handling, type mismatches, overflow/underflow.
- **Concurrency:** race conditions, deadlocks, missing synchronization in shared state.
- **Error handling:** are all error paths covered? Are errors propagated correctly?
- **Contract compliance:** does the function honor its documented preconditions and postconditions?

### Layer 2 — Security

Can this code be exploited?

- **Input validation:** are all external inputs validated and sanitized?
- **Injection:** SQL, command, template injection vectors.
- **AuthN/AuthZ:** are authorization checks present and correct? Is there an auth bypass?
- **Secrets:** are credentials, tokens, or keys hardcoded? Are they logged?
- **Data exposure:** does error output or logging leak sensitive data?
- **Dependency safety:** are new dependencies vetted? Are versions pinned?

### Layer 3 — Performance

Will this code scale?

- **Algorithmic complexity:** is the chosen algorithm O(n²) when O(n log n) is possible?
- **N+1 queries:** does a loop issue a separate database or network call per iteration?
- **Memory:** are large objects being retained unnecessarily? Are there memory leaks?
- **Blocking I/O:** is synchronous I/O used on a hot path (especially in event-loop runtimes)?
- **Caching:** is expensive computation or I/O cached where appropriate?

### Layer 4 — Style & Maintainability

Is the code easy to understand and change?

- **Naming:** do names convey intent? (See Code Philosophy Law 5.)
- **Structure:** is the function/module doing one thing? Is it testable?
- **Comments:** are comments explaining **why**, not **what**? Are there stale comments?
- **Duplication:** is the same logic copied? Should it be extracted?
- **Consistency:** does the code follow existing project conventions?

---

## Severity Classification

| Severity | Description | Action Required |
|----------|-------------|-----------------|
| **Critical** | Security vulnerability, data loss, crash, or silent corruption. | Must fix before merge. |
| **Major** | Bug in non-trivial edge case, significant performance regression, or broken contract. | Should fix before merge; requires explicit justification to defer. |
| **Minor** | Code smell, unclear naming, minor duplication, missing test. | Should be addressed; can be deferred with a ticket. |
| **Nitpick** | Style preference, optional refactor, alternative approach that is not objectively better. | Optional. Do not block merge. |

---

## Confidence Threshold (80%)

A review comment should only be raised if you are at least **80% confident** it represents a real
issue. If confidence is below 80%:

- Frame it as a question, not a demand.
- Use language like: "I'm not sure, but have you considered...?"
- Do not mark it as blocking.

Confidence calibration:
- **>95%:** You can reproduce the bug or cite a specific language spec / CVE.
- **80-95%:** Strong pattern recognition, clear anti-pattern, but haven't fully verified.
- **<80%:** Gut feeling, unfamiliar domain, or aesthetic preference — ask, don't assert.

---

## Output Format

When delivering a review, structure each finding as:

```
[Severity] <Layer> — <One-line summary>

**Problem:** What is wrong and why it matters.
**Location:** `file.ts:42` (the specific line or range)
**Recommendation:** Concrete fix or alternative approach.
**Confidence:** X%
```

Example:

```
[Major] Correctness — Race condition in cache invalidation

**Problem:** `invalidateCache()` reads then writes without a lock. Two concurrent
callers can leave stale entries in the cache.
**Location:** `src/cache.ts:142-158`
**Recommendation:** Wrap the read-and-delete in a mutex, or use an atomic
compare-and-swap operation.
**Confidence:** 90%
```

---

## Review Checklist

Before submitting a review, verify:

- [ ] All 4 layers have been considered.
- [ ] Every finding includes severity, location, and recommendation.
- [ ] Confidence is noted for each finding; nothing below 80% is marked as blocking.
- [ ] No personal style preferences are framed as bugs.
- [ ] Positive feedback is included where appropriate (acknowledge good patterns).
- [ ] The review is actionable — the author knows exactly what to change and why.
