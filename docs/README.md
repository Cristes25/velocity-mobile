# Velocity — Documentation index

Project overview, setup and rubric summary are in the root [README.md](../README.md) (English).
The documents below are written in **Spanish**, the working language required by the project constitution ([CLAUDE.md](../CLAUDE.md) §1).

**Status as of 2026-12-04 (submission):** code at `main` @ `bce70cf`; Android APK built from that commit on EAS; live defense completed. Documents dated 2026-12-03 record the development phases and the adversarial audit. Their verification tables are **historical**. For current status, use the [submission audit](FINAL_AUDIT.md#7-auditoría-de-entrega-2026-12-04) and the [rubric traceability](RUBRIC_TRACEABILITY.md).

## 1. Course specification and governance

| Document | Purpose |
|---|---|
| [Mobile_Development_Final_Project_Specification.pdf](Mobile_Development_Final_Project_Specification.pdf) | Original COP3655 specification and grading matrix (unchanged) |
| [../CLAUDE.md](../CLAUDE.md) | Mobile Systems Constitution: mandatory rules, architecture, security, roadmap |
| [DEPENDENCY_RFC.md](DEPENDENCY_RFC.md) | `[DEPENDENCY RFC]` register: every runtime dependency, permissions, risks and rollback |
| [RUBRIC_TRACEABILITY.md](RUBRIC_TRACEABILITY.md) | Requirement → implementation → automated test → device evidence → status |

## 2. Architecture and design

| Document | Purpose |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | MVVM layers, protected-storage decision, bootstrap and key failures, lifecycle, screen states, navigation graph, sync, design tokens |
| [LOGISTICS_DOMAIN.md](LOGISTICS_DOMAIN.md) | Service model (air/sea/land/local/customs, FCL/LCL/FTL/LTL), physical calculations, validation, pricing engine, non-destructive migration |
| [QUOTE_BUILDER.md](QUOTE_BUILDER.md) | Quote Builder screens, charge catalog, editor rules, Managua dates and validity |
| [COMMERCIAL_INTEGRATION.md](COMMERCIAL_INTEGRATION.md) | Quote list filters, Quote Studio PDF, quote → shipment conversion, dashboard and analytics indicators |

## 3. Security

| Document | Purpose |
|---|---|
| [SECURITY.md](SECURITY.md) | Server authentication and authorization, transport, client session policy, local access policy (no app lock, V-05), plaintext metadata inventory |
| [THREAT_MODEL.md](THREAT_MODEL.md) | Assets, adversaries, local data theft, binary reverse engineering, deep links, API and network threats |
| [FINAL_AUDIT.md](FINAL_AUDIT.md) | Adversarial red-team audit (findings V-01 to V-16) and the 2026-12-04 submission audit |

## 4. Operations, build and demonstration

| Document | Purpose |
|---|---|
| [SYNC_SETUP.md](SYNC_SETUP.md) | Demo sync server, user accounts, ngrok HTTPS tunnel, `EXPO_PUBLIC_SYNC_URL`, server variables |
| [RELEASE_READINESS.md](RELEASE_READINESS.md) | Android APK configuration (EAS `preview` profile, permissions, `.easignore`) and build status |
| [ANDROID_QA_CHECKLIST.md](ANDROID_QA_CHECKLIST.md) | Physical-device test plan. **Results are not recorded in the repository** |
| [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) | Live defense and offline-drop script, fallback plan, whiteboard talking points |

## 5. Other files at the repository root

| File | Purpose |
|---|---|
| [../.env.example](../.env.example) | Template for the app's only build-time variable (public URL, no secrets) |
| [../eas.json](../eas.json) | EAS Build `preview` profile (internal APK) |
| [../.easignore](../.easignore) | Files excluded from EAS uploads (server data, env files, databases, docs) |
| [../AGENTS.md](../AGENTS.md) | Expo tooling notes for AI coding agents |
| [../skills-lock.json](../skills-lock.json) | Pinned hash of the reviewed `frontend-design` skill |
