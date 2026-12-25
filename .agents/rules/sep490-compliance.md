---
description: SEP490 Spring 2027 defense compliance, anti-vibe-coding, RBAC/security invariants, and Report 1–7 formatting rules for KOC-Sync (5-member SE team).
---

# KOC-SYNC — AI AGENT COMPLIANCE & EXECUTION RULES (SEP490 – SPRING 2027)

> **Mục đích:** Ruleset bắt buộc được Antigravity IDE tự động nạp cho cả 5 thành viên **KOC-Sync** (`AnNB` [Lead], `NguyenDH`, `DuyNHN`, `PhuNV`, `TramPNB`) khi sinh code, viết test và soạn thảo bộ tài liệu **Report 1 → Report 7**.

---

## 1. BỐI CẢNH DỰ ÁN, REPO & MỐC THỜI GIAN (SPRING 2027)

- **Tên đề tài chuẩn (khớp 100% trên FAP, Report 1–7, Slide & README):** `KOC-Sync` — *KOL/KOC Campaign Management Platform with AI-Assisted Video Review, Versioning, and Ad Usage Rights Management*.
- **Repo chính thức:** `https://github.com/TomOutfit/KOC-Sync-SEP490`
- **Mô hình Git bắt buộc:** **GitHub Flow** (`main` + nhánh `feat/tv<n>-<scope>`). Nhánh `main` được bảo vệ bởi Ruleset **`Protect main`** (bắt buộc PR + tối thiểu 1 Approval + resolve review threads + CI 2/2 Pass; cấm push trực tiếp / force-push).
- **Thời gian học kỳ:** 15 tuần chính thức (**04/01/2027 – 30/04/2027**, dự kiến Final Defense đầu tháng 5/2027), có **Preparation Phase / Tuần 0** (`16/12/2026 – 03/01/2027`) và **Nghỉ Tết Nguyên đán** (`25/01/2027 – 10/02/2027`).
- **Tech Stack khóa cứng (100% đồng bộ giữa Code & Report):**
  - Web Control Tower: `Next.js 15` (App Router, TypeScript, Tailwind CSS)
  - Mobile Creator App: `Flutter 3.x` (5-Tab: Briefs, Upload, Revisions, Payouts, SyncBot)
  - Backend Core API: `NestJS 10` (Modular Monolith, OpenAPI/Scalar `/docs`)
  - AI & Media Service: `FastAPI` (Python + `FFmpeg`)
  - Database, Cache & Storage: `PostgreSQL 16` (Supabase / Docker + `Prisma`), `Redis 7` (BullMQ), `MinIO / S3 / Cloudflare R2` (Presigned URL)
- **Single Source of Truth:** Chỉ **TV1 (`AnNB`)** sửa `apps/api/prisma/schema.prisma` và `packages/contracts/`. TV2–TV5 chỉ đọc contract để sinh code, đảm bảo không xung đột file.
- **4 Role Enum chuẩn (khớp 100% Prisma Schema):** `ADMIN`, `BRAND_MANAGER`, `CAMPAIGN_STAFF`, `KOC` *(tuyệt đối không dùng tên cũ `AGENCY_STAFF`)*.
- **Cột mốc hội đồng chính:**
  - **Tuần 0 (`16/12/2026 – 03/01/2027`):** Chỉ làm tính năng Basic (Monorepo, 13 bảng DB + RLS trên Supabase, Auth/RBAC 4 roles, Web/Mobile Shell, Profile, `/admin/users`, CI). Đóng băng nghiệp vụ chuyên sâu chờ họp Supervisor.
  - **Tuần 1 (`04/01/2027`):** Họp chốt Scope 5 SE + liên ngành AI với Supervisor (25 Core Use Cases, `LI-1` CSV Import, `LI-2` VietQR Sandbox/giả lập).
  - **Review 1 (Tuần 5–7):** Phản biện Scope, Context Diagram, Use Case Diagram, Main Flow.
  - **Review 2 (Tuần 8–9):** Phản biện Kiến trúc, ERD/Database Diagram, Class/Sequence Diagram, Demo sớm.
  - **Pre-Defense (Tuần 12–14):** Vòng lọc quan trọng nhất — soi chéo sản phẩm chạy thật + edge-case + tính nhất quán 100% tài liệu.
  - **Final Defense (Tuần 15–16):** 90 phút (Thuyết trình + Demo + Q&A cá nhân). *Tuyệt đối không nộp trễ (trễ 1 giây trừ 5%, trễ >24h rớt).*

---

## 2. NGUYÊN TẮC BẮT BUỘC KHI SINH CODE & HỖ TRỢ AI

1. **Chống "Vibe Coding" — Thành viên làm chủ 100%:**
   - Mọi đoạn code, kiến trúc hoặc thuật toán AI đề xuất phải kèm giải thích ngắn gọn **tại sao chọn phương án A thay vì B**, để đúng thành viên sở hữu nhánh (`feat/tv2..tv5`) hiểu và tự sửa nóng được khi Hội đồng hỏi.
2. **Bảo mật Authentication & Authorization:**
   - Trong code Backend và mọi sơ đồ thiết kế (Sequence/Activity), **`JWT Authentication` BẮT BUỘC chạy trước `Authorization` (`RolesGuard`)**.
   - **Chống JWT stale role / tài khoản bị khóa:** Dùng Access Token ngắn hạn (`15m`) + Refresh Token (`7d`) kiểm tra DB; các endpoint nhạy cảm (như `/auth/me`, giải ngân, đổi quyền) bắt buộc kiểm tra `isActive === true` từ DB (ném `403 ACCOUNT_DISABLED` nếu bị khóa).
   - **Cấm Hard Delete trên dữ liệu lịch sử:** Không xóa cứng `User`, `Campaign`, `CampaignBooking`, `VideoSubmission`, `Payout` hay `AuditLog`. Bắt buộc dùng **Soft Delete / Deactivate (`isActive = false` / `CANCELLED`)**.
   - **Serialize `BigInt` an toàn:** Mọi response trả về chứa `BigInt` (`AuditLog.id`, `VideoSubmission.fileSizeBytes`) phải đi qua `ResponseEnvelopeInterceptor` (`BigInt → string`), không để crash JSON.
3. **Liên ngành SE + AI & Xử lý Bên thứ ba:**
   - **AI Pre-Compliance (`FastAPI + FFmpeg`):** Trích xuất 3–5 keyframes + transcript âm thanh, định nghĩa rõ `Input → Output JSON`, luôn có **cơ chế fallback thủ công** khi AI lỗi/timeout, và phải có **bộ dataset test mẫu** (case hợp lệ + case vi phạm) để đo độ chính xác.
   - **SyncBot AI Copilot (`READ-ONLY`):** Chỉ trả lời câu hỏi grounded trên dữ liệu thật của chiến dịch; **tuyệt đối không tự ý duyệt video, ký/gia hạn Ad Rights hay giải ngân VietQR** thay con người.
   - **VietQR Payouts:** Bắt buộc dùng `idempotencyKey` + Database Transaction + `AuditLog` để chống chuyển trùng; ghi rõ cơ chế Sandbox/giả lập webhook ở `LI-2`.
   - **Affiliate Tracking:** Không cào API private của TikTok Shop / Shopee; dùng **Import CSV chuẩn hóa (`LI-1`)** và vẽ đúng là tương tác file CSV trên mọi sơ đồ.
4. **Ràng buộc nghiệp vụ tường minh:**
   - Mọi state machine (`BookingStatus`, `VideoStatus`, `RightsStatus`, `PayoutStatus`, `VerificationStatus`) và ràng buộc (ví dụ: không duyệt final video khi còn comment chưa resolve; không giải ngân khi video chưa `APPROVED` & quyền Ads chưa `ACTIVE`) phải thực thi bằng code Guard/Service + Unit Test, không chỉ ghi chú bằng chữ.

---

## 3. QUY CHUẨN SOẠN THẢO BỘ TÀI LIỆU (REPORT 1 → REPORT 7)

### A. Quy tắc Định dạng & Trình bày chung (FPTU SEP490)
- **Giữ nguyên 100% Template FPTU:** Không tự ý đổi thứ tự mục, không phá bảng/viền/công thức gốc (`ROW()-8`, `ROW()-3` trong Excel).
- **Xuất `.pdf` khi nộp mốc Review:** Tránh vỡ layout Font/Table khi chấm.
- **Căn chỉnh & Đánh nhãn:** Căn đều 2 bên (*Justify*). **Tên bảng đặt PHÍA TRÊN**, **tên hình đặt PHÍA DƯỚI**. Xóa sạch rác template (*"Hanoi, August 2019"*, *"Cafeteria Ordering System"*, chữ xanh hướng dẫn, từ viết tắt cũ không dùng như `PWM`).
- **Cách gọi giảng viên:** Dùng thống nhất **`Supervisor`** (hoặc **`Mentor`** nếu giảng viên yêu cầu) trong toàn bộ tài liệu tiếng Anh; không trộn tiếng Việt (*"Giảng viên hướng dẫn"*) vào báo cáo tiếng Anh.
- **Docs-as-Code & Nhất quán chéo:** Khi PR đổi DB/API/Role → cập nhật `docs/erd.md` / `docs/api-spec.md` trong cùng PR; đồng bộ dần vào `Report7_Final Project Report.docx` sau mỗi mốc Review; tách section để trang bìa không bị đánh số trang `1`.

### B. Quy tắc từng Report
- **Report 1 (Project Introduction):** Khảo sát **tối thiểu 3 hệ thống** (có ít nhất 1 hệ thống tại Việt Nam như *REVU Vietnam / AccessTrade KOC*), kèm bảng so sánh; giữ số liệu thực tế 2024–2025 đã kiểm chứng (*Metric.vn 2025, TikTok Shop Summit 2025, Decision Lab 2025*) có ghi rõ năm & nguồn; khóa chặt `LI-1`, `LI-2`.
- **Report 2 (Project Management Plan):** Ghi rõ giả định tính **`210 man-days`** (5 sinh viên làm part-time ~4–5h/ngày × ~3 man-days/tuần × 14 tuần thực chiến trừ 17 ngày Tết) để giải trình minh bạch khi Hội đồng so với mốc ~375 man-days full-time. Cập nhật đều `Project Weekly Report` và `Report3_Project Tracking.xlsx` lên Drive/Edunext hàng tuần.
- **Report 3 (SRS):**
  - Viết hoàn toàn bằng **ngôn ngữ nghiệp vụ** (không lộ tên bảng/cột DB hay REST endpoint).
  - **Context Diagram:** Tên hệ thống ở giữa là **danh từ**; mọi luồng dữ liệu mũi tên là **danh từ / cụm danh từ** (2 chiều); tương tác Affiliate ghi rõ **CSV File**.
  - **Use Case Diagram:** **CẤM dùng động từ `Manage`**; tách riêng `Authentication` (không nối `<<include>>` Login từ mọi UC); không lạm dụng `<<include>>`/`<<extend>>` cho Create/Edit/Delete.
  - **Use Case Description:** Trình bày dạng bảng gọn + mã **`BR-01..BR-xx`** (Business Rules) và **`MSG-01..MSG-xx`** (Messages List).
- **Report 4 (SDD):**
  - Phân biệt rõ: **`ERD`** (khái niệm — Report 3) vs **`Database Diagram`** (vật lý PK, FK, kiểu dữ liệu, RLS từ `schema.prisma` — Report 4).
  - **Class & Sequence Diagram:** Đúng chuẩn UML (Lifeline, Activation bar, return arrow đúng khối, `Authentication` trước `Authorization`).
- **Report 5 (Test Documentation, Unit Test, Test Report):**
  - **`Unit Test.xls`:** Dùng dữ liệu test chạy thật (Jest, Pytest, Vitest, `flutter_test`), phân loại rõ **N (Normal), B (Boundary), A (Abnormal)**.
  - **`Test Report.xlsx`:** Không để lỗi `#REF!`, xóa `<Feature Name1>`, ghi nhận nhiều vòng test (**Round 1 → Round 2 → Round 3**) có cả case `Failed` đã được sửa thành `Passed`, kèm **Evidence thật** (GitHub Actions Run URL, Commit SHA, Coverage/Playwright report).
- **Report 6 (User Guides):** Đủ Installation Guide (`.env`, Docker/Supabase, Prisma migrate/seed, Flutter APK) và User Manual kèm ảnh chụp thật theo đúng luồng Demo 4 vai trò.

---

## 4. CHECKLIST TỰ KIỂM TRA CỦA AI AGENT TRƯỚC KHI TRẢ LỜI

1. Code / tài liệu có khớp 100% giữa `schema.prisma`, `packages/contracts`, `docs/*.md`, NestJS/Next.js/Flutter và Report 1–7 không?
2. Có phạm lỗi kinh điển của Hội đồng không (*từ `Manage` trong UC, `Authorization` trước `Authentication`, `Hard Delete`, JWT stale role, lẫn tên bảng/code vào SRS, thiếu Evidence test*)?
3. Đã giải thích ngắn gọn **lý do kỹ thuật** để thành viên phụ trách tự bảo vệ trước Hội đồng chưa?
4. Có tuân thủ đúng giới hạn `LI-1` (CSV Import), `LI-2` (VietQR Sandbox/giả lập), `SyncBot READ-ONLY` và Fallback cho AI FastAPI chưa?
