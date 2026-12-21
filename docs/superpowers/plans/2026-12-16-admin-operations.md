# Admin Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the three administrative roles understandable and enforce them consistently, add useful account usage/activity, and make the admin console a focused Arabic RTL workspace with auditable notifications.

**Architecture:** Keep Laravel as the authorization and metrics source; React renders only capabilities returned by `/admin/me`. Reuse the existing `/admin` portal and notification/audit infrastructure, adding small, query-backed metrics and an optional mail delivery path rather than creating a second dashboard or Gmail API integration.

**Tech Stack:** Laravel, Sanctum, Eloquent, Laravel Notifications/Mail, React, React Router, Tailwind, PHPUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-admin-operations-design.md`

## Global Constraints

- Preserve existing user and business data; never run migrations against the user's live DB during audit.
- Treat API authorization as authoritative; UI capability checks never replace backend guards.
- Never send real Gmail/SMTP messages in tests or local review.
- Do not expose passwords, OTPs, tokens, payment secrets, or admin-only audit detail to support accounts.
- Keep all admin screens Arabic RTL, keyboard accessible, and usable at 390px width.
- Do not remove old routes/features until references and compatibility are verified.

## Review Focus

- Legacy `admin` login must reach the same portal and keep administrative access; test role redirect and dashboard.
- Support admin must be denied management endpoints even with direct API requests; test read and mutation boundaries.
- Only `super_admin` can list/create/change/delete admin accounts; retain last-super-admin safeguards.
- Support detail must not expose payment/audit data; test JSON field visibility.
- Missing SMTP config must keep in-app event delivery working without reporting a false email success; test fake mail transport.

---

### Task 1: Consolidate admin role entry and capability policy

**Files:**
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/components/admin/AdminLayout.jsx`
- Modify: `backend/app/Services/AdminAuthorization.php`
- Modify: `backend/app/Http/Controllers/AdminPortalController.php`
- Test: `backend/tests/Feature/AdminPortalTest.php`
- Test: `frontend/e2e/specs/flow-23-admin-roles.spec.js`

**Interfaces:** `/admin/me` returns booleans for `view_users`, `view_subscriptions`, `view_payments`, `view_upgrade_requests`, `view_support`, `view_audit_log`, plus existing management capabilities.

- [ ] Test that `admin` is redirected into `/admin` and loads portal data.
- [ ] Test support read-only scope, redacted account detail, and forbidden mutations.
- [x] Define one capability matrix in `AdminAuthorization`; return the matrix from `/admin/me`.
- [x] Route `admin` to the modern portal and filter each navigation item by capability and role.
- [ ] Preserve super-only admin account management and lockout safeguards.
- [x] Run focused PHPUnit and Playwright role tests.

### Task 2: Add reliable account usage and activity summaries

**Files:**
- Modify: `backend/app/Http/Controllers/AdminPortalController.php`
- Modify: `frontend/src/components/admin/AdminUserDetails.jsx`
- Modify: `frontend/src/components/admin/AdminUsers.jsx`
- Test: `backend/tests/Feature/AdminPortalTest.php`
- Test: `frontend/e2e/specs/flow-24-admin-account-usage.spec.js`

**Interfaces:** `orders_summary` includes products, orders received/placed, clients, staff, branches/warehouses, and last activity timestamps. Missing/unavailable values are `null`, never fabricated zero.

- [ ] Pin aggregation semantics for pharmacy, drug store, store, supplier, and staff roles.
- [ ] Use bounded aggregate queries and scoped relationships; never load all transaction rows for counts.
- [ ] Render a compact usage summary, plan limits, and recent event timeline with separate mobile cards.
- [ ] Verify support sees only the fields its capability grants.
- [ ] Run account detail tests for empty, active, suspended, and multi-role-related data.

### Task 3: Admin event inbox and optional email delivery

**Files:**
- Modify: `backend/app/Notifications/AppNotification.php`
- Modify: `backend/app/Http/Controllers/AdminPortalController.php`
- Modify: `backend/config/services.php`
- Create: `backend/app/Notifications/AdminEventNotification.php`
- Modify: `frontend/src/components/admin/AdminNotifications.jsx`
- Modify: `backend/tests/Feature/AdminPortalTest.php`

- [ ] Test event persistence and mail with Laravel's fake mail transport; no network delivery.
- [ ] Add deduplicated event records for new signup, pending payment/upgrade, subscription expiry, and support escalation. (signup, payment/upgrade, and support implemented; expiry remains)
- [ ] Add optional admin email recipients and event preferences via validated server settings/environment; keep database inbox available when mail is disabled or fails.
- [ ] Add filters for unread, event type, and account, and link each row to the relevant account/action.
- [ ] Report delivery state honestly and audit preference changes.

### Task 4: Calm, useful dashboard and admin account table

**Files:**
- Modify: `frontend/src/components/admin/AdminDashboard.jsx`
- Modify: `frontend/src/components/admin/AdminUsers.jsx`
- Modify: `frontend/src/components/admin/AdminLayout.jsx`
- Modify: `frontend/src/components/admin/AdminUi.jsx`
- Test: `frontend/e2e/specs/flow-23-admin-roles.spec.js`

- [x] Replace redundant decorative charts/cards with pending actions, a short KPI row, and recent activity.
- [ ] Improve account search/filter/sort and keep high-risk actions visibly distinct and confirmed.
- [x] Use a restrained palette, existing product type, Arabic RTL copy, and responsive list-card layout.
- [ ] Verify 390px, 768px, and desktop widths with screenshots and overflow assertions.

### Task 5: Resolve the commerce path failures found in E2E

**Files:**
- Modify: `frontend/e2e/global-setup.js`
- Modify as evidence requires: `backend/app/Http/Controllers/MarketplaceListingController.php`, `backend/app/Http/Controllers/OrderController.php`, `backend/app/Http/Controllers/SupplierController.php`, `frontend/src/components/Marketplace.jsx`, `frontend/src/components/PosSystem.jsx`, `frontend/src/components/Inventory.jsx`
- Modify: `frontend/e2e/specs/flow-05-marketplace-order.spec.js`, `flow-06-drugstore-pos.spec.js`, `flow-07-supplier-orders.spec.js`, `flow-15-merchant-flow-ui.spec.js`, `flow-16-product-ui.spec.js`, `flow-22-numeric-casts.spec.js`

- [ ] Fix fixtures so supplier, drug store, listing, owner, and product IDs form a valid tenant graph.
- [ ] Test buyer order placement, manager approval, supplier acceptance, completion, and stock update as a complete chain.
- [ ] Reconcile UI tests with current Arabic labels and Iraqi dinar formatting without weakening business assertions.
- [ ] Run desktop and mobile Playwright suites against isolated SQLite data only.

### Task 6: Review obsolete admin surfaces and report release readiness

**Files:**
- Modify: `docs/DAWMAK_ROADMAP_AND_GAPS.md`
- Create: `docs/ADMIN_REVIEW_AND_RELEASE_PLAN.md`

- [ ] Map old `/admin/control/*` and `/admin/*` routes to the modern portal and record active consumers.
- [ ] Remove only provably unused presentation links; retain backward-compatible APIs until usage is proven absent.
- [x] Run frontend production build and full PHPUnit (122 tests, 476 assertions). Focused admin Playwright passes; full desktop/mobile E2E and static security/dependency checks remain before release.
- [x] Publish a plain-language change record, remaining gaps, and deployment checklist without secrets.
