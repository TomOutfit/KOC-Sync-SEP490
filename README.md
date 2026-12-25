<div align="center">
  <a href="https://github.com/TomOutfit/KOC-Sync-SEP490">
    <img src="./docs/assets/logo.jpg" alt="KOC-Sync Official Logo" width="112" height="112" />
  </a>

  <h1>KOC-Sync</h1>

  <p>
    <strong>KOL/KOC Campaign Management Platform with AI-Assisted Video Review, Versioning, and Ad Usage Rights Management</strong><br />
    <em>FPT University Quy Nhơn — Capstone Project SEP490 (Spring 2027)</em>
  </p>

  <p>
    <img src="https://img.shields.io/badge/SEP490-Spring%202027-FF5A36?style=for-the-badge" alt="SEP490 Spring 2027" />
    <img src="https://img.shields.io/badge/FPT%20University-Quy%20Nhon-111111?style=for-the-badge" alt="FPT University Quy Nhon" />
    <a href="https://github.com/TomOutfit/KOC-Sync-SEP490/actions">
      <img src="https://img.shields.io/github/actions/workflow/status/TomOutfit/KOC-Sync-SEP490/ci-quality-gate.yml?style=for-the-badge&label=CI%20Quality%20Gate" alt="CI Quality Gate" />
    </a>
    <img src="https://img.shields.io/badge/Architecture-Monorepo-2563EB?style=for-the-badge" alt="Monorepo" />
  </p>
</div>

---

## Tech Stack

<div align="center">

**Web &amp; Mobile**  
![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-02569B?style=for-the-badge&logo=flutter&logoColor=white)
![Dart](https://img.shields.io/badge/Dart-0175C2?style=for-the-badge&logo=dart&logoColor=white)

**Backend, Database &amp; Realtime**  
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=111111)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)

**Media, AI &amp; DevOps**  
![MinIO](https://img.shields.io/badge/MinIO%20%2F%20S3-C72E49?style=for-the-badge&logo=minio&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)

</div>

---

## Overview

Brands and marketing agencies managing dozens of KOL/KOC creators via chat and spreadsheets often face missed content deadlines, fragmented video revision feedback, unverified Affiliate performance, and legal risks from expired paid-ad usage rights.

**KOC-Sync** unifies the end-to-end creator collaboration lifecycle into a single platform—connecting **Brand/Agency Control Tower (Web)** and **Creator App (Mobile)**—covering campaign booking, digital E-Sign briefs, frame-accurate video versioning, ad-rights expiry governance, and VietQR milestone payouts.

## Key Capabilities

- **Campaign Funnel & E-Sign Briefs:** Track creators across `Invited → Accepted → Drafting → Review → Approved → Paid` with digital brief acceptance and immutable audit trails.
- **Video Versioning & Safe-Zone Studio:** Side-by-side `v1/v2` draft comparison, TikTok/Reels safe-zone overlay, and timestamped revision pins.
- **Ad Usage Rights Governance:** Real-time license countdowns, automated expiry alerts (`7d / 3d / 24h`), and `+30d` usage-rights extensions.
- **Affiliate & VietQR Payouts:** Commission reconciliation, ACID-safe milestone settlement with idempotency protection, and instant VietQR payload generation.
- **SyncBot AI Copilot (Read-Only):** Natural-language assistant for campaign status, deadline reminders, and policy queries with strict human-in-the-loop approval.

## Repository Structure

```text
├── apps/
│   ├── api/            # NestJS Modular Monolith + Prisma (PostgreSQL)
│   ├── web/            # Next.js Web Control Tower
│   └── mobile/         # Flutter KOC Mobile App (5-Tab Experience)
├── packages/
│   └── contracts/      # Shared TypeScript DTOs, Enums & API Response Envelopes
├── infra/              # Docker Compose (PostgreSQL 16, Redis 7, MinIO + bucket init)
├── docs/
│   ├── assets/logo.jpg # Official KOC-Sync brand logo
│   ├── erd.md          # Entity Relationship Diagram & State Machines
│   ├── api-spec.md     # REST API Contract & RBAC Matrix
│   └── ui-ux-spec.md   # Web Control Tower & Mobile App Design Spec
└── .agents/            # Engineering rules & AI Agent verification skills
```

## Quick Start

1. **Configure environment variables:**
   Copy `.env.example` to `.env` (and `apps/api/.env`) and set `DATABASE_URL` (shared Supabase PostgreSQL or local Docker via `npm run infra:up`).
2. **Generate Prisma client & run Backend API:**
   ```bash
   npm run db:generate
   npm run api:dev
   ```
3. **Verify endpoints:**
   - Health check: `http://localhost:4000/api/v1/health`
   - Scalar API Docs: `http://localhost:4000/docs`
   - Swagger UI: `http://localhost:4000/api/v1/swagger`
4. **Run automated tests:**
   ```bash
   npm run api:build
   npm run api:test
   ```

## Team Members & Module Ownership (SEP490 — Spring 2027)

| Code | Member (Student ID) | Role & Primary Scope |
| :--- | :--- | :--- |
| **TV1 (`AnNB`)** | Nguyen Binh An (`QE190061`) | Leader / Backend Architecture, `packages/contracts`, Prisma Schema, Auth/RBAC, Campaigns & Bookings |
| **TV2 (`NguyenDH`)** | Dong Hoang Nguyen (`QE190079`) | Web Frontend (`apps/web` Next.js Control Tower) |
| **TV3 (`DuyNHN`)** | Nguyen Huu Nhat Duy (`QE190171`) | QA, Database, DevOps/CI, Audit, Ad Rights, Payouts & Affiliate |
| **TV4 (`PhuNV`)** | Nguyen Vinh Phu (`QE180136`) | Video Pipeline, Comments, FFmpeg, Storage & AI (`SyncBot` Read-Only) |
| **TV5 (`TramPNB`)** | Phan Ngoc Bao Tram (`QE190111`) | Mobile (`apps/mobile` Flutter 5-Tab App) & UI/UX Design System |

## Git & Quality Workflow

- `main` is protected by an active GitHub Ruleset (**PR required**, **1+ approval**, **all review threads resolved**, no direct push/force-push).
- Feature branches follow `feat/tv<n>-<scope>` (e.g., `feat/tv1-core-auth`, `feat/tv2-web-core`).
- Never commit `.env` files or secrets; only `.env.example` belongs in Git.

---

<p align="center">
  <em>Built for <strong>SEP490 — Spring 2027</strong>, Software Engineering, FPT University Quy Nhơn.</em>
</p>
