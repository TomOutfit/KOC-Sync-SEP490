# KOC-Sync — Thiết kế API Contract & Phân quyền RBAC (Phase 2)

> **Tham chiếu dữ liệu:** [erd.md](./erd.md)  
> **Mục tiêu:** Chốt toàn bộ endpoint, quy ước request/response và ma trận phân quyền RBAC để team Backend (NestJS), Web (Next.js) và Mobile (Flutter) phát triển song song.

---

## 1. Quy ước chung (API Conventions)

- **Base URL:** `/api/v1`
- **Authentication:** `Authorization: Bearer <access_token>` (JWT ngắn hạn 15m + Refresh Token 7d).
- **Content-Type:** `application/json` (riêng upload file video dùng **Presigned URL** đẩy thẳng lên S3/MinIO, không đi qua NestJS body).

### Standard Response Envelope

```json
// Success
{
  "success": true,
  "data": { ... },
  "meta": { "page": 1, "limit": 20, "total": 45 }
}

// Error
{
  "success": false,
  "error": {
    "code": "INVALID_STATE_TRANSITION",
    "message": "Cannot approve booking while video v2 has unresolved comments.",
    "details": { "unresolvedCount": 2 }
  }
}
```

### Nhóm Error Code chuẩn
- `400` `VALIDATION_ERROR` / `INVALID_STATE_TRANSITION`
- `401` `UNAUTHORIZED` / `TOKEN_EXPIRED` / `INVALID_CREDENTIALS`
- `403` `FORBIDDEN_ROLE` / `ACCOUNT_DISABLED` / `NOT_BOOKING_OWNER`
- `404` `RESOURCE_NOT_FOUND`
- `409` `EMAIL_ALREADY_EXISTS` / `DUPLICATE_BOOKING` / `VERSION_CONFLICT`

---

## 2. Ma trận Phân quyền (RBAC Matrix)

| Module / Hành động | `ADMIN` | `BRAND_MANAGER` | `CAMPAIGN_STAFF` | `KOC` |
| :--- | :---: | :---: | :---: | :---: |
| Quản lý Users & Audit Logs | ✅ | ❌ | ❌ | ❌ |
| Tạo / Sửa Campaign | ✅ | ✅ | ❌ | ❌ |
| Mời KOC (`INVITED`) & Quản lý Booking | ✅ | ✅ | ✅ | ❌ |
| Chấp nhận / Từ chối Brief (`BRIEF_ACCEPTED`) | ❌ | ❌ | ❌ | ✅ *(chính chủ)* |
| Upload Video Draft (`v1`, `v2`...) | ❌ | ❌ | ❌ | ✅ *(chính chủ)* |
| Gắn Timestamp Comment & Request Changes | ✅ | ✅ | ✅ | ❌ *(chỉ reply)* |
| Resolve Comment | ✅ | ✅ | ✅ | ✅ *(đánh dấu đã sửa)* |
| Duyệt cuối Video (`APPROVED`) | ✅ | ✅ | ❌ | ❌ |
| Ký xác nhận Ad Usage Rights | ❌ | ❌ | ❌ | ✅ *(chính chủ)* |
| Yêu cầu gia hạn Ad Usage Rights | ✅ | ✅ | ✅ | ❌ |
| Tạo & Verify Affiliate Metrics | ✅ | ✅ | ✅ | ✅ *(gửi proof)* |
| Sinh VietQR & Xác nhận Đã thanh toán (`PAID`) | ✅ | ✅ | ❌ | ❌ *(chỉ xem)* |
| Chat AI `KOC-Bot` | ✅ | ✅ | ✅ | ✅ |

---

## 3. Danh sách Endpoint Cốt lõi

### 3.1. System Health, Auth & Profile
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Kiểm tra trạng thái API & kết nối PostgreSQL | Public |
| `POST` | `/auth/register` | Đăng ký tài khoản mới (`KOC`, `BRAND_MANAGER`, `CAMPAIGN_STAFF`) | Public |
| `POST` | `/auth/login` | Đăng nhập, trả về `accessToken`, `refreshToken`, `user` | Public |
| `POST` | `/auth/refresh` | Cấp lại `accessToken` + `refreshToken` | Public |
| `POST` | `/auth/forgot-password` | Yêu cầu đặt lại mật khẩu (không lộ email tồn tại, ghi `AuditLog`) | Public |
| `POST` | `/auth/change-password` | Đổi mật khẩu tài khoản đang đăng nhập | All |
| `POST` | `/auth/logout` | Đăng xuất và ghi nhận sự kiện `AUTH_LOGOUT` vào `audit_logs` | All |
| `GET` | `/auth/me` | **Deprecated** — alias của `GET /users/me`, trả về cùng response (header `Deprecation: true`) | All |
| `GET` | `/users/me` | **Endpoint hồ sơ chính thức cho Web/Mobile**: thông tin user + `kocProfile` (gồm ngân hàng; chặn nếu `is_active = false`) | All |
| `PATCH` | `/users/me` | Cập nhật tên, avatar (`storageKey` — server xác nhận object đã upload và đúng định dạng ảnh) và cấu hình ngân hàng (KOC) | All |
| `POST` | `/users/me/avatar/presign` | Cấp MinIO presigned PUT URL cho ảnh JPEG/PNG/WebP tối đa 5 MB | All |
| `PATCH` | `/koc-profiles/me` | Cập nhật TikTok handle, `bank_bin`, `bank_account` | `KOC` |
| `GET` | `/kocs` | Tìm kiếm danh sách KOC theo niche, followers, ER | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |

### 3.2. Campaigns & Bookings
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/campaigns` | Danh sách chiến dịch (có filter & pagination) | `ADMIN`, `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `POST` | `/campaigns` | Tạo chiến dịch mới | `BRAND_MANAGER` |
| `GET` | `/campaigns/:id` | Chi tiết chiến dịch + thống kê booking funnel | All *(liên quan)* |
| `POST` | `/campaigns/:id/bookings` | Mời KOC vào chiến dịch (`INVITED`) | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `GET` | `/bookings/me` | Danh sách booking/brief của KOC đang đăng nhập | `KOC` |
| `POST` | `/bookings/:id/accept-brief` | KOC xác nhận brief (tạo luôn payout `50% Deposit`) | `KOC` |
| `POST` | `/bookings/:id/reject-brief` | KOC từ chối lời mời (`CANCELLED`) | `KOC` |
| `POST` | `/bookings/:id/publish` | KOC nộp link bài đã đăng (`PUBLISHED` + tạo payout 50% cuối) | `KOC` |

### 3.3. Video Versioning, Presigned Upload & Timestamp Review
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `POST` | `/videos/presign-upload` | Xin Presigned URL upload video lên S3/MinIO | `KOC` |
| `POST` | `/bookings/:id/videos` | Tạo version video mới (`v1`, `v2`...) + trigger AI check | `KOC` |
| `GET` | `/bookings/:id/videos` | Lấy toàn bộ các phiên bản video để so sánh `v1` vs `v2` | All *(liên quan)* |
| `POST` | `/videos/:id/review` | Duyệt (`APPROVED`) hoặc Yêu cầu sửa (`CHANGES_REQUESTED`) | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `GET` | `/videos/:id/comments` | Lấy danh sách comment sắp xếp theo `timestamp_sec` | All *(liên quan)* |
| `POST` | `/videos/:id/comments` | Thêm comment tại mốc giây (`timestamp_sec`) hoặc reply thread | `BRAND_MANAGER`, `CAMPAIGN_STAFF`, `KOC` |
| `PATCH` | `/comments/:id/resolve` | Đánh dấu comment đã được xử lý (`is_resolved = true`) | All *(liên quan)* |

### 3.4. Ad Usage Rights
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/rights` | Danh sách bản quyền Ads (filter `ACTIVE`, `EXPIRING_SOON`, `EXPIRED`) | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `POST` | `/bookings/:id/rights/consent` | KOC ký xác nhận cấp quyền chạy Ads | `KOC` |
| `POST` | `/rights/:id/renew-request` | Brand gửi yêu cầu gia hạn thời gian bản quyền | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `POST` | `/rights/:id/renew-confirm` | KOC xác nhận gia hạn (hoặc Brand đính kèm phụ lục) | `KOC`, `BRAND_MANAGER` |

### 3.5. Affiliate & VietQR Payouts
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `POST` | `/bookings/:id/affiliate-links` | Tạo/gắn link Affiliate cho KOC | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `POST` | `/affiliate-links/:id/metrics` | Nhập/import chỉ số + đính kèm `evidence_url` | `BRAND_MANAGER`, `CAMPAIGN_STAFF`, `KOC` |
| `PATCH` | `/affiliate-metrics/:id/verify` | Đối soát chỉ số (`VERIFIED` / `DISPUTED`) | `BRAND_MANAGER`, `CAMPAIGN_STAFF` |
| `GET` | `/payouts` | Danh sách milestone thanh toán (lọc theo campaign/status) | `BRAND_MANAGER`, `KOC` *(chính chủ)* |
| `POST` | `/payouts/:id/generate-vietqr` | Sinh `vietqr_payload` từ `bank_bin`, `bank_account`, `amount_vnd` | `BRAND_MANAGER` |
| `POST` | `/payouts/:id/mark-paid` | Xác nhận đã chuyển khoản (`PAID` + `transaction_ref`) | `BRAND_MANAGER` |

### 3.6. Notifications & AI `KOC-Bot`
| Method | Endpoint | Mô tả | Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/notifications` | Lấy danh sách thông báo chưa đọc / tất cả | All |
| `PATCH` | `/notifications/:id/read` | Đánh dấu đã đọc | All |
| `POST` | `/ai/chat` | Gửi câu hỏi cho `KOC-Bot` (kèm `bookingId` để lấy ngữ cảnh brief) | All |

---

## 4.1. User Profile & Avatar Upload

Request an upload URL using the authenticated user's token:

```json
{
  "contentType": "image/png",
  "contentLength": 102400
}
```

The response contains `uploadUrl`, `storageKey`, `avatarUrl`, and `expiresIn` (600 seconds). Upload the image bytes directly to `uploadUrl` with `PUT` and the same `Content-Type`, then persist the returned key with `PATCH /users/me`:

```json
{
  "fullName": "Nguyen Van A",
  "storageKey": "avatars/<user-id>/<generated-uuid>.png",
  "bankBin": "970436",
  "bankAccount": "0123456789"
}
```

The API only accepts generated avatar keys belonging to the authenticated user. Bank fields can only be updated by KOC accounts. Password changes remain available through `POST /auth/change-password`.

**Upload confirmation (`PATCH /users/me` with `storageKey`).** Before saving, the server:

1. checks the key format and ownership (`avatars/<userId>/<uuid>.<ext>`);
2. `HEAD`s the object in MinIO — if it does not exist → `400 VALIDATION_ERROR` *"Avatar has not been uploaded yet or the upload has failed"*;
3. checks the stored size (≤ 5 MB);
4. reads the first 12 bytes and verifies the JPEG/PNG/WebP signature matches the key extension. Files failing 3 or 4 are **deleted** and rejected with `400 VALIDATION_ERROR`.

If MinIO is unreachable the API returns `503` (not a validation error). The presigned URL also signs `Content-Type` and `Content-Length`, so MinIO itself rejects a PUT with a different type or size (`403`).

**Canonical profile response** (`GET /users/me`, `PATCH /users/me`, deprecated `GET /auth/me`):

```json
{
  "id": "uuid",
  "fullName": "Nguyen Van A",
  "email": "a@example.com",
  "role": "KOC",
  "avatarUrl": "http://localhost:9000/kocsync-videos/avatars/<user-id>/<uuid>.png",
  "isActive": true,
  "createdAt": "2026-12-23T12:00:00.000Z",
  "kocProfile": {
    "handleTiktok": "@a",
    "followersCount": 1200,
    "engagementRate": 4.25,
    "niche": "Beauty",
    "bankBin": "970436",
    "bankAccount": "0123456789"
  }
}
```

`kocProfile` is `null` for non-KOC accounts.

**Storage access & MVP limits.**

- Only the `avatars/` prefix of the bucket is anonymously readable (`infra/docker-compose.yml`). Everything else (draft videos, evidence…) stays private and must be served via presigned GET. Never put confidential files under `avatars/`.
- `S3_ENDPOINT` is embedded in the presigned URL signature, so it must be reachable by the client (e.g. LAN IP for a real phone, `10.0.2.2` for the Android emulator), not just by the API container.
- Out of MVP scope: image re-encoding/EXIF stripping, malware scanning, and automatic cleanup of presigned-but-never-confirmed objects (planned via a MinIO lifecycle rule on `avatars/`).

---

## 4. Payload mẫu cho 3 Luồng Trọng tâm

### 4.2. Upload Video Draft (`POST /bookings/:id/videos`)
```json
// Request
{
  "storageKey": "campaigns/cmp-01/bookings/bk-09/v2.mp4",
  "videoUrl": "https://cdn.kocsync.local/campaigns/cmp-01/bookings/bk-09/v2.mp4",
  "thumbnailUrl": "https://cdn.kocsync.local/campaigns/cmp-01/bookings/bk-09/v2-thumb.jpg",
  "durationSec": 45,
  "fileSizeBytes": 18432000,
  "mimeType": "video/mp4",
  "captionText": "Review chống nắng Cocoon bí đao #CocoonVietnam #KOCSync"
}

// Response (201 Created)
{
  "success": true,
  "data": {
    "id": "sub-uuid-v2",
    "versionNumber": 2,
    "status": "PENDING_REVIEW",
    "aiCompliance": {
      "passed": true,
      "captionScore": 94,
      "flags": []
    },
    "bookingStatus": "IN_REVIEW"
  }
}
```

### 4.3. Gắn Timestamp Comment (`POST /videos/:id/comments`)
```json
// Request
{
  "timestampSec": 12,
  "commentText": "Giây 00:12 giữ sản phẩm lâu hơn 2s để thấy rõ nhãn Cocoon nhé.",
  "parentCommentId": null
}
```

### 4.4. Sinh mã VietQR Payout (`POST /payouts/:id/generate-vietqr`)
```json
// Response (200 OK)
{
  "success": true,
  "data": {
    "payoutId": "pay-uuid-01",
    "milestoneName": "50% Deposit",
    "amountVnd": 2500000,
    "bankBin": "970436",
    "bankAccount": "0123456789",
    "vietqrPayload": "https://img.vietqr.io/image/970436-0123456789-compact2.png?amount=2500000&addInfo=KOCSYNC%20DEPOSIT%20BK09",
    "status": "VIETQR_GENERATED"
  }
}
```
