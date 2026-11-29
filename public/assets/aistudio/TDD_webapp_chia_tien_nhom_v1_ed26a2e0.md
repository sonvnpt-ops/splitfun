# TDD – Webapp chia tiền nhóm

| | |
|---|---|
| **Phiên bản** | 1.1 (đã review kỹ thuật) |
| **Ngày** | 29/11/2026 |
| **Căn cứ** | PRD v1.2, prototype React 21 màn hình, 8 quyết định kỹ thuật đã chốt, kết quả review ở mục 17 |
| **Quy tắc ưu tiên** | Nếu mục 17 (review) mâu thuẫn với các mục 1 đến 16, **mục 17 được ưu tiên** |
| **Người thực hiện** | 1 developer + AI tools |

---

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu
Xây dựng webapp (PWA) cho nhóm bạn bè/đồng nghiệp ghi chi phí chung, quản lý quỹ và tạm ứng, theo dõi tài chính cá nhân và quyết toán cuối chuyến. Tài liệu này mô tả **cách xây dựng** (kiến trúc, dữ liệu, phân quyền, kiểm thử); **cái gì cần xây** nằm trong PRD.

### 1.2 Phạm vi MVP
- 21 màn hình đã có prototype (xác thực, dự án, khoản chi, quỹ, quyết toán, thành viên, báo cáo, Activity Log, cài đặt, bàn giao Thủ quỹ, thông báo, hồ sơ, Help, Feedback, Admin).
- Một dự án dùng **một** loại tiền tệ: VND hoặc USD.
- Offline **chỉ xem**.
- Ngôn ngữ: Việt (mặc định) và Anh.

### 1.3 Ngoài phạm vi MVP
- Trộn nhiều loại tiền trong một dự án và tỷ giá.
- Xuất báo cáo ra file.
- Thêm, sửa, xóa khi offline.
- Tích hợp thanh toán trực tiếp (chuyển tiền diễn ra bên ngoài ứng dụng).

### 1.4 Nguyên tắc dẫn đường
1. **Một nguồn sự thật**: mọi con số tài chính do database tính, giao diện chỉ hiển thị.
2. **Mặc định từ chối**: không có luật rõ ràng thì không ai truy cập được.
3. **Đơn giản trước**: ưu tiên cơ chế ít mảnh ghép, vừa sức một người bảo trì.
4. **Kiểm thử trước ở chỗ không được sai**: tiền và quyền.

---

## 2. Tổng hợp quyết định kiến trúc

| # | Chủ đề | Quyết định | Lý do chính |
|---|---|---|---|
| ADR-1 | Nền tảng | Supabase (PostgreSQL, Auth, Realtime, Storage) | Đủ mọi thứ PRD cần, dữ liệu dạng bảng hợp bài toán chia tiền, ít hạ tầng tự quản |
| ADR-2 | Tính tiền | Trong database (function/view), không lưu sẵn tổng | Một nguồn sự thật, không lệch số, không lộ dữ liệu người khác |
| ADR-3 | Phân quyền | RLS cho đọc; RPC cho thao tác nhạy cảm | An toàn mà không cần dựng thêm server |
| ADR-4 | Realtime/offline | Realtime chỉ "báo", app tải lại; offline chỉ xem | Một đường dữ liệu duy nhất, ít lỗi đồng bộ |
| ADR-5 | Ảnh | Storage riêng tư, link tạm thời, HEIC chuyển sang JPEG | Bảo vệ QR ngân hàng và hóa đơn |
| ADR-6 | Frontend | React + TS + Vite, React Router, TanStack Query, Tailwind + shadcn/ui, RHF + Zod, Recharts | Tổ hợp phổ biến nhất, AI viết code đúng nhiều nhất |
| ADR-7 | Tiền tệ/ngôn ngữ | Một dự án một tiền tệ, số nguyên theo đơn vị nhỏ nhất, i18n bằng file dịch | Tránh độ phức tạp tỷ giá, tránh sai số |
| ADR-8 | Triển khai | Local + staging + production, migration trong Git, CI chạy test | Bảo vệ dữ liệu tiền thật khi chỉ có một người phát triển |

### Điều chỉnh so với PRD
| Mục | PRD | TDD |
|---|---|---|
| Ảnh HEIC | Giữ nguyên file | Chuyển sang JPEG khi tải lên, giữ nguyên độ phân giải (ADR-5) |
| Hiển thị tiền | "Hiển thị tiền nguyên" | VND hiển thị nguyên; USD hiển thị 2 chữ số thập phân (ADR-7) |

---

## 3. Kiến trúc hệ thống

```mermaid
flowchart LR
  U[Trình duyệt / PWA<br/>React + TanStack Query] -->|HTTPS| A[Supabase Auth]
  U -->|SELECT qua RLS| D[(PostgreSQL)]
  U -->|rpc gọi hàm| D
  U -->|link tạm thời| S[Storage riêng tư]
  D -->|thay đổi| R[Realtime]
  R -->|chỉ báo: có thay đổi| U
  J[Job định kỳ<br/>pg_cron] --> D
  CI[GitHub Actions] -->|migration + test| D
```

### 3.1 Luồng dữ liệu chuẩn
1. Người dùng mở màn hình → TanStack Query gọi truy vấn hoặc RPC (đã có phân quyền).
2. Kết quả được cache trong bộ nhớ và IndexedDB (cho offline xem).
3. Khi dữ liệu trên server thay đổi → Realtime gửi tín hiệu "dự án X có thay đổi" → app **vô hiệu hóa cache** của dự án đó và tải lại.
4. Thao tác ghi → gọi RPC hoặc ghi qua RLS → thành công thì cache được vô hiệu hóa.

### 3.2 Thành phần phía server
| Thành phần | Vai trò |
|---|---|
| Postgres schema `public` | Bảng dữ liệu, RLS, function, trigger |
| Postgres schema `private` | Function nội bộ (không gọi được từ client) |
| Supabase Auth | Đăng nhập Google, Facebook, email + mật khẩu, OTP |
| Storage | Hai bucket riêng tư: `receipts`, `qr` |
| pg_cron | Dọn dữ liệu quá hạn (thông báo, log, dự án chờ xóa, bản sao lưu) |
| Edge Function (tối thiểu) | Chỉ khi cần: gửi email/ nhắc thanh toán nếu Postgres không đảm nhiệm được |

---

## 4. Mô hình dữ liệu

### 4.1 Quy ước
- Khóa chính: `uuid` (`gen_random_uuid()`).
- Thời gian: `timestamptz` lưu UTC; hiển thị theo múi giờ thiết bị.
- Tiền: `bigint` theo **đơn vị nhỏ nhất** (VND: đồng; USD: cent). Cột `currency` ở bảng `projects`.
- Xóa mềm: `deleted_at` cho dự án (chờ xóa 7 ngày); các bảng khác xóa thật theo PRD.
- Mọi bảng có `created_at`; bảng có thể sửa có `updated_at`.

### 4.2 Sơ đồ quan hệ

```mermaid
erDiagram
  profiles ||--o{ project_members : "tham gia"
  projects ||--o{ project_members : "có"
  projects ||--o{ join_requests : "nhận"
  projects ||--o{ expenses : "chứa"
  expenses ||--o{ expense_participants : "chia cho"
  expenses ||--o{ expense_attachments : "đính kèm"
  projects ||--o{ fund_transactions : "ghi nhận"
  projects ||--o{ settlement_payments : "xác nhận"
  projects ||--o{ treasurer_handovers : "bàn giao"
  projects ||--o{ backups : "sao lưu"
  projects ||--o{ report_links : "chia sẻ"
  projects ||--o{ activity_logs : "ghi vết"
  profiles ||--o{ notifications : "nhận"
  profiles ||--o{ feedback : "gửi"
```

### 4.3 Bảng chính

**`profiles`** (1-1 với `auth.users`)
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | = auth.users.id |
| display_name | text | Lấy từ nhà cung cấp đăng nhập, không sửa trong MVP |
| avatar_url | text | |
| email | text | Chỉ đọc |
| qr_path | text null | Đường dẫn trong bucket `qr` |
| locale | text | `vi` / `en` |
| theme | text | `system` / `light` / `dark` |
| is_admin | boolean | Chủ sở hữu webapp, mặc định false |
| deleted_at | timestamptz null | Ẩn danh hóa khi xóa tài khoản |
| qr_updated_at | timestamptz null | Lần đổi QR gần nhất (R-3.2) |

**`projects`**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| name | text | Bắt buộc |
| status | enum | `preparing`, `active`, `ended` |
| currency | enum | `VND`, `USD`; khóa sau khi có khoản chi |
| expense_limit | bigint null | Hạn mức mỗi khoản; null = không giới hạn; chỉ áp dụng khoản mới |
| start_date, end_date | date null | Không bắt buộc |
| owner_id | uuid | Chủ dự án |
| treasurer_id | uuid | Thủ quỹ chính (một người tại một thời điểm) |
| invite_token | text unique | Token QR mời; đổi khi "tạo mã mới" |
| invite_revoked_at | timestamptz null | |
| categories | jsonb | Danh mục mặc định + tùy chỉnh |
| delete_requested_at | timestamptz null | Chờ xóa 7 ngày |
| fund_unreconciled | boolean | Mặc định false; bật khi Admin can thiệp vai trò, tắt khi Thủ quỹ mới xác nhận tiếp nhận quỹ (R-2.5) |

**`project_members`**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| project_id, user_id | uuid, PK ghép | |
| role | enum | `owner`, `admin`, `member` (Thủ quỹ xác định qua `projects.treasurer_id`) |
| status | enum | `active`, `left`, `removed` |
| joined_at, left_at | timestamptz | Thành viên đã rời chỉ xem phần liên quan đến mình |

**`join_requests`**: `id, project_id, user_id, status (pending|approved|rejected|auto_rejected), reviewed_by, created_at`. Ràng buộc: tối đa một yêu cầu `pending` cho mỗi cặp (dự án, người dùng).

**`expenses`**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| project_id | uuid FK | |
| spent_on | date | Ngày chi |
| title | text | Nội dung |
| category | text | |
| amount_minor | bigint | > 0 |
| payer_id | uuid | Phải nằm trong người chịu chi |
| created_by | uuid | |
| locked_at | timestamptz null | Tự động khóa khi dự án chuyển `ended` (R-1.1) |
| client_request_id | uuid | Chống gửi trùng, duy nhất theo (project_id, created_by) (R-2.1) |

**`expense_participants`**: `expense_id, user_id` (PK ghép). Chia đều, không lưu tỷ lệ.

**`expense_attachments`**: `id, expense_id, path, thumb_path, size_bytes, mime`. Tối đa 3 mỗi khoản chi (ràng buộc trigger).

**`fund_transactions`**: `id, project_id, kind (advance|deposit|refund), member_id, amount_minor, note (bắt buộc), attachment_path null, client_request_id (duy nhất), created_by, created_at`.

**`settlement_payments`**: `project_id, member_id, confirmed_by, confirmed_at, confirmed_net_minor` (số `net` tại thời điểm xác nhận, xem R-1.2). Chỉ ghi nhận trạng thái "đã thanh toán"; không có thanh toán một phần.

**`treasurer_handovers`**: `id, project_id, from_user, to_user, reconciled_balance_minor, from_confirmed_at, to_confirmed_at, expires_at, status (pending|completed|cancelled|expired)`. Trong lúc `pending`, quỹ bị khóa (R-1.5).

**`backups`**: `id, project_id, created_by, created_at, payload jsonb` (chỉ dữ liệu tài chính). Tối đa 5 bản mỗi dự án.

**`report_links`**: `id, project_id, token, created_by, revoked_at`.

**`notifications`**: `id, user_id, kind, payload jsonb, created_at`. Tự xóa sau 30 ngày. Không có trạng thái đã đọc.

**`activity_logs`**: `id, project_id, actor_id, kind, action, object_label, created_at`. Lưu 3 tháng.

**`feedback`**: `id, code (FB-xxxx), user_id, type (suggestion|bug|other), body, attachments text[], created_at`.

**`rate_limits`**: `user_id, action, window_start, count` (khóa chính ghép ba cột đầu), dùng cho `private.check_rate()` (R-3.3).

### 4.4 Ràng buộc quan trọng (CHECK / trigger)
- `expenses.amount_minor > 0`.
- Người thanh toán phải nằm trong `expense_participants`, và phải có ít nhất một người chịu chi.
- Hạn mức (nếu có): tạo mới phải `amount_minor <= expense_limit`; sửa chỉ bị từ chối khi `số tiền mới > hạn mức` **và** `số tiền mới > số tiền cũ` (xem R-2.3).
- Không thêm, sửa, xóa khoản chi khi dự án `ended`; không sửa khoản chi có `locked_at`.
- Tối đa 3 ảnh mỗi khoản chi; mỗi ảnh ≤ 5 MB.
- `projects.currency` không đổi được sau khi có khoản chi.
- Chỉ một `treasurer_id` tại một thời điểm.
- Dự án `ended` khóa thêm/sửa/xóa khoản chi và mọi giao dịch quỹ (tạm ứng/nộp/hoàn); vẫn cho xác nhận thanh toán và gửi nhắc (xem mục 17, quyết định R-1.1).

---

## 5. Phân quyền

### 5.1 Vai trò
| Vai trò | Xác định bởi |
|---|---|
| Chủ dự án | `project_members.role = 'owner'` |
| Quản trị viên | `role = 'admin'` |
| Thủ quỹ | `projects.treasurer_id` |
| Thành viên | `role = 'member'` |
| Admin hệ thống | `profiles.is_admin = true` (khu vực riêng, ngoài dự án) |

Chủ dự án mặc định cũng là Thủ quỹ khi tạo dự án.

### 5.2 Ma trận quyền (giả định, cần đối chiếu PRD khi triển khai)
| Hành động | Chủ DA | QTV | Thủ quỹ | Thành viên |
|---|:-:|:-:|:-:|:-:|
| Xem dashboard/số liệu toàn dự án | ✔ | ✖ | ✔ | ✖ (chỉ phần của mình) |
| Xem thông tin dự án, danh sách thành viên | ✔ | ✔ | ✔ | ✔ |
| Thêm khoản chi | ✔ | ✔ | ✔ | ✔ |
| Sửa/xóa khoản chi | ✔ | người tạo | ✔ | người tạo |
| Mở khóa khoản chi | ✔ | ✖ | ✖ | ✖ |
| Ghi nhận tạm ứng/nộp/hoàn tiền | ✖ | ✖ | ✔ | ✖ |
| Xác nhận thanh toán, gửi nhắc | ✖ | ✖ | ✔ | ✖ |
| Duyệt yêu cầu tham gia | ✔ | ✔ | ✖ | ✖ |
| Đổi vai trò, xóa thành viên | ✔ | ✖ | ✖ | ✖ |
| Tạo/thu hồi link báo cáo | ✔ | ✖ | ✔ | ✖ |
| Xem Activity Log | ✔ | ✖ | ✔ | ✖ |
| Cài đặt, kết thúc, xóa dự án, sao lưu | ✔ | ✖ | ✖ | ✖ |
| Khởi tạo bàn giao Thủ quỹ | ✔ | ✖ | ✔ | ✖ |

> Các ô "✖ cho Quản trị viên về số liệu tài chính", "Activity Log" và việc ai khởi tạo bàn giao là **giả định** từ prototype. Cần xác nhận lại với PRD trước khi viết RLS.

### 5.3 Chiến lược triển khai (ADR-3)

**Đọc: RLS**
- Bật RLS cho mọi bảng trong `public`; chưa có policy = không truy cập được.
- Hàm trợ giúp `private.is_member(project_id)`, `private.role_of(project_id)`, `private.is_treasurer(project_id)` (SECURITY DEFINER, `search_path` cố định).
- Số liệu tài chính toàn dự án (tổng, quyết toán) **không đọc từ bảng thô** mà qua function (xem mục 6), function tự kiểm vai trò và lọc theo người gọi.
- Thành viên đã rời (`status='left'`): chỉ thấy dữ liệu liên quan chính mình.

**Ghi trực tiếp (qua RLS + trigger)**: khoản chi và người chịu chi (kiểm tra bất biến bằng trigger), ghi chú hồ sơ cá nhân.

**Ghi qua RPC (SECURITY DEFINER, chạy trọn một giao dịch)**
| RPC | Mục đích |
|---|---|
| `create_project`, `clone_project` | Tạo/nhân bản, đặt Chủ DA = Thủ quỹ |
| `request_join(token)` | Gửi yêu cầu; tự từ chối bản trùng |
| `review_join_request` | Duyệt/từ chối, tạo thông báo |
| `set_member_role`, `remove_member`, `leave_project` | Kiểm điều kiện nghĩa vụ tài chính |
| `transfer_ownership` | Chuyển quyền sở hữu (yêu cầu bàn giao Thủ quỹ trước nếu cần) |
| `record_fund_transaction` | Tạm ứng/nộp/hoàn; ghi chú bắt buộc |
| `confirm_payment`, `send_payment_reminder` | Quyết toán |
| `unlock_expense` | Mở khóa, tính lại, tạo giao dịch điều chỉnh chờ Thủ quỹ kiểm tra |
| `start_handover`, `confirm_handover` | Bàn giao 4 bước |
| `change_project_status` | Bắt đầu, kết thúc, mở lại |
| `request_delete_project`, `restore_project` | Chờ xóa 7 ngày, khôi phục |
| `create_backup`, `restore_backup` | Tối đa 5 bản, ghi đè phạm vi tài chính |
| `create_report_link`, `revoke_report_link` | |
| `delete_account` | Kiểm điều kiện, ẩn danh hóa |
| `admin_reassign_roles` | Chỉ Admin hệ thống: chuyển Chủ DA/Thủ quỹ khi người giữ vai trò không thể thao tác (R-2.5) |
| `project_dashboard` | Gộp `project_summary`, `member_balances`, `category_breakdown` trong một lần gọi (R-3.4) |

**Quy tắc vàng**: các bảng nhạy cảm (`fund_transactions`, `settlement_payments`, `treasurer_handovers`, `backups`, `report_links`) **không có policy INSERT/UPDATE/DELETE cho client**; chỉ RPC ghi được.

### 5.4 Realtime và phân quyền
Realtime chỉ phát **tín hiệu** theo kênh dự án (`project:{id}`), không phát nội dung dòng. Kênh cần xác thực và chỉ thành viên đang hoạt động mới đăng ký được.

---

## 6. Logic tài chính (ADR-2)

### 6.1 Định nghĩa
Với mỗi thành viên *m* trong dự án:
- `paid(m)` = tổng `amount` của các khoản chi mà *m* là người thanh toán.
- `owed(m)` = tổng của `amount / số người chịu` trên mọi khoản chi mà *m* nằm trong danh sách chịu chi.
- `net(m)` = `paid(m) − owed(m)`:
  - `net > 0`: được nhận lại.
  - `net < 0`: cần chuyển cho Thủ quỹ.

Tính bằng kiểu `numeric` (không mất phần thập phân). **Chỉ làm tròn khi hiển thị** (PRD). Tổng các `net` sau làm tròn có thể lệch vài đơn vị nhỏ; đây là hành vi đã chấp nhận theo PRD, TDD ghi lại để tránh bị coi là lỗi.

### 6.2 Function chính
| Function | Trả về | Phân quyền |
|---|---|---|
| `project_summary(project_id)` | Tổng chi, tổng tạm ứng, số dư quỹ, số khoản chi, tiến độ quyết toán | Chủ DA, Thủ quỹ |
| `member_balances(project_id)` | Dòng theo thành viên: paid, owed, net, `is_treasurer`, trạng thái thanh toán (tính sẵn trong function, xem R-1.3) | Chủ DA, Thủ quỹ: toàn bộ. Thành viên: chỉ dòng của mình |
| `category_breakdown(project_id)` | Chi phí theo danh mục | Chủ DA, Thủ quỹ |
| `my_finance(project_id)` | paid/owed/theo danh mục/theo ngày của người gọi | Mọi thành viên |
| `fund_balance(project_id)` | Số dư quỹ và cảnh báo sai lệch | Thủ quỹ, Chủ DA |

Quy tắc: function đọc **trực tiếp từ bảng gốc**, không dùng bảng tổng hợp lưu sẵn. Nếu sau này chậm, thêm cache ở lớp function, không đổi hợp đồng đầu ra.

### 6.3 Ví dụ kiểm chứng (dữ liệu "Đà Lạt 11/2026" trong prototype)
Khoản chi: Vé máy bay 6.400.000 (Sơn trả, cả 4 người), Khách sạn 4.500.000 (Sanh, cả 4), Taxi 360.000 (Lư, Sơn/Lư/Phượng), Lẩu 1.260.000 (Phượng, cả 4), Vé vườn hoa 280.000 (Sanh, Sanh/Phượng). Tổng 12.800.000.

| Thành viên | Đã chi | Phải chịu | Net (đã chi − phải chịu) |
|---|---:|---:|---:|
| Sơn | 6.400.000 | 3.160.000 | +3.240.000 |
| Sanh | 4.780.000 | 3.180.000 | +1.600.000 |
| Lư | 360.000 | 3.160.000 | −2.800.000 |
| Phượng | 1.260.000 | 3.300.000 | −2.040.000 |
| **Tổng** | 12.800.000 | 12.800.000 | 0 |

Đây là ca kiểm thử mẫu bắt buộc (mục 12).

### 6.4 Điểm chưa chốt trong PRD (giả định tạm thời)
| Vấn đề | Giả định trong MVP | Nơi sửa khi chốt |
|---|---|---|
| Cấn trừ **tạm ứng** vào quyết toán | **Đã chốt (R-1.4):** cấn trừ tự động, xem mục 17 | `private.settlement_core` |
| **Tiền thừa** cuối dự án | Chưa tính, chưa hiển thị | `member_balances()` + màn Quyết toán |
| Người nhận tiền | `net < 0` chuyển cho Thủ quỹ; `net > 0` được Thủ quỹ hoàn lại | `confirm_payment()` |

Toàn bộ nằm trong một function (`private.settlement_core`) để chỉ phải sửa một nơi.

### 6.5 Khóa khoản chi và tính lại
- Mọi khoản chi tự động được đánh dấu `locked_at` khi dự án chuyển sang `ended` (R-1.1).
- `unlock_expense` (chỉ Chủ DA): mở khóa, ghi Activity Log. Quyết toán tự tính lại vì không lưu sẵn số tổng.
- Với người đã được xác nhận thanh toán, trạng thái hiển thị tính từ `net_hiện_tại − confirmed_net_minor`: bằng 0 (sau làm tròn) là "Đã thanh toán"; khác 0 là "Cần điều chỉnh" kèm số chênh lệch và chiều (trả thêm hoặc được hoàn). Thủ quỹ xác nhận phần bù bằng cùng nút "Xác nhận thanh toán", sau đó `confirmed_net_minor` được cập nhật (R-1.2).

---

## 7. Realtime và offline (ADR-4)

### 7.1 Realtime
- Mỗi dự án một kênh `project:{id}`; trigger Postgres phát tín hiệu khi các bảng của dự án thay đổi.
- Client nhận tín hiệu → `queryClient.invalidateQueries(['project', id])` → tải lại.
- Mất kết nối rồi có lại: tải lại toàn bộ dữ liệu dự án đang mở.
- Last Write Wins khi hai người cùng sửa một khoản chi (đúng PRD).

### 7.2 Offline (PWA)
| Hạng mục | Quyết định |
|---|---|
| Cache dữ liệu | TanStack Query persist vào IndexedDB |
| Cache giao diện | Service worker (vite-plugin-pwa) |
| Chế độ offline | Chỉ xem; nút thêm/sửa/xóa vô hiệu hóa; biểu ngữ "Đang offline, chỉ xem" |
| Đăng xuất | Xóa toàn bộ IndexedDB và cache SW chứa dữ liệu người dùng |
| Ảnh | Link ảnh hết hạn nhanh, nên ảnh chỉ xem được khi online (ghi nhận giới hạn) |

### 7.3 Hiệu năng
PRD không phân trang. Mục tiêu đo: dự án mẫu **5.000 khoản chi** tải và hiển thị dưới ngưỡng chấp nhận được trên điện thoại tầm trung. Nếu không đạt, thêm lọc theo kỳ hoặc phân trang ở truy vấn, không đổi mô hình dữ liệu.

---

## 8. Ảnh và QR (ADR-5)

### 8.1 Bucket
| Bucket | Nội dung | Đường dẫn | Ai đọc được |
|---|---|---|---|
| `receipts` | Chứng từ khoản chi và giao dịch quỹ | `{project_id}/{expense_id}/{uuid}.jpg` (+ `_thumb`) | Thành viên đang hoạt động của dự án |
| `qr` | QR thanh toán cá nhân | `{user_id}/qr.jpg` | Chính chủ và người chung ít nhất một dự án |

Cả hai bucket **riêng tư**. Client xin **signed URL** thời hạn ngắn (cỡ vài phút), cache theo thời hạn.

### 8.2 Luồng tải lên
1. Kiểm tra loại (JPG, PNG, WEBP, HEIC) và dung lượng ≤ 5 MB trên client.
2. HEIC → chuyển sang JPEG trên client, giữ độ phân giải.
3. Tạo thumbnail trên client; tải lên cả hai file.
4. Ghi bản ghi `expense_attachments`.
5. Server kiểm lại loại file và dung lượng bằng policy Storage và trigger.

### 8.3 Dọn dẹp
- Xóa khoản chi → xóa ảnh (qua function xóa có chủ đích, không để file mồ côi).
- Xóa dự án vĩnh viễn (sau 7 ngày) → xóa toàn bộ thư mục `receipts/{project_id}`.
- Job định kỳ quét file không còn bản ghi tham chiếu.
- Theo dõi dung lượng; nếu gần giới hạn gói thì nâng gói hoặc cân nhắc dịch vụ ngoài.

---

## 9. Frontend (ADR-6)

### 9.1 Công nghệ
React + TypeScript + Vite; React Router; TanStack Query; Tailwind CSS + shadcn/ui; React Hook Form + Zod; Recharts; react-i18next; vite-plugin-pwa; Vitest; Playwright.

### 9.2 Cấu trúc thư mục

```
src/
  app/              # router, providers, layout (sidebar, bottom nav)
  features/
    auth/           projects/   expenses/   fund/   settlement/
    members/        reports/    activity/   settings/ handover/
    notifications/  profile/    help/       feedback/ admin/
      (mỗi feature: pages/, components/, queries.ts, schemas.ts)
  components/       # dùng chung: Modal, Toast, EmptyState, QrViewer, ImageViewer...
  lib/              # supabase client, format tiền, ngày giờ, quyền (can())
  i18n/             # vi.json, en.json
  types/            # types sinh từ database
supabase/
  migrations/       # file SQL có thứ tự
  tests/            # pgTAP
  seed.sql          # dự án "Đà Lạt"
```

### 9.3 Địa chỉ trang → 21 màn hình

| Địa chỉ | Màn hình |
|---|---|
| `/login`, `/register`, `/otp`, `/forgot` | 1. Xác thực |
| `/projects` | 2. Danh sách dự án |
| `/projects/new` | 3. Tạo / Nhân bản |
| `/join/:token` | 4. Tham gia qua QR |
| `/p/:id` | 5. Dashboard dự án |
| `/p/:id/expenses`, `/p/:id/expenses/:eid` | 6, 8. Khoản chi, Chi tiết |
| `/p/:id/expenses/new`, `/p/:id/expenses/:eid/edit` | 7. Thêm/Sửa/Sao chép |
| `/p/:id/fund` | 9. Quỹ và tạm ứng |
| `/p/:id/settlement` | 10. Quyết toán |
| `/p/:id/me` | 11. Tài chính của tôi |
| `/p/:id/members` | 12. Thành viên và yêu cầu |
| `/p/:id/report` | 13. Báo cáo |
| `/r/:token` | 13. Báo cáo qua link chỉ đọc |
| `/p/:id/activity` | 14. Activity Log |
| `/p/:id/settings` | 15. Cài đặt dự án |
| `/p/:id/handover` | 16. Bàn giao Thủ quỹ |
| `/notifications` | 17. Thông báo |
| `/profile` | 18. Hồ sơ và cài đặt |
| `/help` | 19. Help Center |
| `/feedback` | 20. Feedback |
| `/admin` | 21. Admin Dashboard (chỉ `is_admin`) |

Chưa đăng nhập: lưu địa chỉ đích, chuyển về `/login`, đăng nhập xong quay lại đúng trang (bắt buộc cho `/join/:token` và `/r/:token`).

### 9.4 Nguyên tắc giao diện
- Hàm `can(action, role)` duy nhất để quyết định hiện/ẩn nút. Chỉ để trải nghiệm; **quyền thật do database** quyết định.
- Mọi màn hình phải xử lý 4 trạng thái: đang tải, trống, lỗi, offline, bằng bộ thành phần dùng chung.
- Token màu, font, bo góc lấy từ prototype, đặt tại một file cấu hình Tailwind, hỗ trợ sáng/tối.
- Tiền hiển thị qua một hàm `formatMoney(amountMinor, currency, locale)` duy nhất.
- Vùng bấm tối thiểu 44px, tương phản đạt chuẩn, điều hướng bằng bàn phím được.

---

## 10. Tiền tệ, ngôn ngữ, thời gian (ADR-7)

| Hạng mục | Quy tắc |
|---|---|
| Lưu tiền | `bigint` theo đơn vị nhỏ nhất của loại tiền |
| Tính toán | `numeric` trong database, giữ thập phân |
| Hiển thị VND | Số nguyên, dấu chấm ngăn nghìn, hậu tố ₫ |
| Hiển thị USD | 2 chữ số thập phân |
| Nhập liệu | Ô số nguyên cho VND; ô thập phân cho USD; kiểm tra bằng Zod theo loại tiền |
| Ngôn ngữ | `vi.json`, `en.json`; mặc định `vi`; lưu trong `profiles.locale` |
| Lỗi từ database | Trả **mã lỗi** (ví dụ `EXPENSE_OVER_LIMIT`); giao diện dịch |
| Ngày giờ | Lưu UTC; hiển thị theo múi giờ thiết bị |
| Email OTP | Mẫu song ngữ Việt – Anh (Supabase chỉ có một mẫu cho mỗi dự án) |

### Danh sách mã lỗi (khởi đầu)
`EXPENSE_OVER_LIMIT`, `PAYER_NOT_IN_PARTICIPANTS`, `NO_PARTICIPANTS`, `PROJECT_ENDED`, `EXPENSE_LOCKED`, `ATTACHMENT_LIMIT`, `FILE_TOO_LARGE`, `FILE_TYPE_NOT_ALLOWED`, `NOT_AUTHORIZED`, `MEMBER_HAS_OBLIGATIONS`, `TREASURER_HANDOVER_REQUIRED`, `INVITE_REVOKED`, `DUPLICATE_JOIN_REQUEST`, `BACKUP_LIMIT_REACHED`, `ACCOUNT_DELETE_BLOCKED`, `CANNOT_CONFIRM_TREASURER`, `HANDOVER_IN_PROGRESS`, `ALREADY_PROCESSED`, `RATE_LIMITED`, `INVALID_TOKEN`.

---

## 11. Bảo mật

| Rủi ro | Biện pháp |
|---|---|
| Lộ dữ liệu giữa các dự án | RLS mặc định từ chối; test phân quyền theo vai trò |
| Thành viên xem tiền người khác | Số liệu chỉ qua function có lọc theo người gọi |
| Lộ QR ngân hàng và hóa đơn | Bucket riêng tư, signed URL ngắn hạn, quyền theo dự án chung |
| Thao tác tài chính sai quyền | Chỉ RPC ghi các bảng nhạy cảm |
| Dò mật khẩu | Khóa tài khoản sau 10 lần sai; mở khóa bằng OTP email |
| Phiên đăng nhập | Hết hạn sau 30 ngày; "đăng xuất mọi thiết bị" thu hồi session |
| Link mời/báo cáo bị lộ | Token ngẫu nhiên đủ dài; thu hồi và tạo mới được; link báo cáo vẫn yêu cầu đăng nhập và là thành viên |
| Dữ liệu còn trên máy dùng chung | Xóa IndexedDB và cache khi đăng xuất |
| Tải tệp độc hại | Kiểm loại và dung lượng ở client và server; chỉ nhận ảnh |
| Lộ khóa | Chỉ dùng `anon key` ở client; `service_role` chỉ ở CI/Edge Function, không đưa vào mã nguồn |
| Xóa tài khoản | Kiểm điều kiện (đã rời dự án, hết nghĩa vụ tài chính, không còn là Chủ DA/Thủ quỹ chưa bàn giao); ẩn danh hóa dữ liệu cá nhân |

---

## 12. Môi trường, CI/CD, kiểm thử (ADR-8)

### 12.1 Môi trường
| Môi trường | Dùng để | Ghi chú |
|---|---|---|
| Local | Phát triển | `supabase start` chạy Postgres, Auth, Storage cục bộ |
| Staging | Thử trước khi lên thật | Dự án Supabase riêng, dữ liệu giả |
| Production | Người dùng thật | Tạo khi sắp có người dùng thật; nâng gói trả phí để có sao lưu và không bị tạm dừng (kiểm tra giá hiện tại) |

Frontend triển khai trên Cloudflare Pages hoặc Vercel, tự động từ nhánh `main` (production) và nhánh phụ (preview).

### 12.2 Quy tắc làm việc với database
- **Không sửa cấu trúc trực tiếp trên trang quản lý.** Mọi thay đổi là file migration trong `supabase/migrations`.
- Migration chạy thử ở local → staging → production theo thứ tự.
- Có `seed.sql` với dự án "Đà Lạt" để test và demo.
- Sao lưu hạ tầng (của nhà cung cấp) là việc **riêng** với tính năng sao lưu của người dùng; phải bật trước khi lên production.

### 12.3 Kiểm thử (làm theo thứ tự ưu tiên)

| Ưu tiên | Lớp | Công cụ | Nội dung chính |
|---|---|---|---|
| 1 | Hàm quyết toán | pgTAP | Ca "Đà Lạt" ở 6.3; làm tròn; khoản chi không chia hết; xóa/sửa/mở khóa khoản chi; dự án rỗng; một người chịu chi |
| 2 | Phân quyền | pgTAP | Mỗi vai trò thử đọc/ghi các bảng chính. Ví dụ: Quản trị viên đọc `expenses` phải rỗng; Thành viên gọi `member_balances` chỉ thấy dòng của mình; người ngoài dự án không thấy gì; không ghi trực tiếp `fund_transactions` |
| 3 | Bất biến dữ liệu | pgTAP | Người trả ∈ người chịu; hạn mức; dự án đã kết thúc; tối đa 3 ảnh; không đổi tiền tệ sau khi có khoản chi |
| 4 | Hiển thị tiền, form | Vitest | `formatMoney` VND/USD; schema Zod; `can()` |
| 5 | Luồng chính | Playwright (~5 kịch bản) | Đăng nhập → tạo dự án → mời thành viên → thêm khoản chi → quyết toán → xác nhận thanh toán |

### 12.4 CI (GitHub Actions)
Mỗi pull request: lint + kiểm tra kiểu → Vitest → khởi động Supabase cục bộ, chạy migration và pgTAP → build. Merge vào `main` mới triển khai staging; production triển khai thủ công có phê duyệt.

### 12.5 Giám sát
Sentry (hoặc tương đương, gói miễn phí) cho lỗi frontend; xem log Postgres và Auth của Supabase; cảnh báo khi dung lượng Storage hoặc database gần giới hạn gói.

---

## 13. Tác vụ định kỳ và vòng đời dữ liệu

| Dữ liệu | Quy tắc | Cơ chế |
|---|---|---|
| Thông báo | Xóa sau 30 ngày | pg_cron hằng ngày |
| Activity Log | Lưu 3 tháng | pg_cron hằng ngày |
| Dự án chờ xóa | Xóa vĩnh viễn sau 7 ngày kể từ yêu cầu (khôi phục được trong thời gian này) | pg_cron + xóa Storage |
| Bản sao lưu | Tối đa 5 mỗi dự án; bản thứ 6 xóa bản cũ nhất | Trong `create_backup` |
| Tài khoản bị xóa | Ẩn danh hóa dữ liệu cá nhân; giữ giao dịch tài chính theo thời hạn lưu trữ | `delete_account` |

### Phạm vi sao lưu / khôi phục (theo PRD)
- **Sao lưu**: khoản chi, người chịu chi, tạm ứng/nộp/hoàn tiền, trạng thái quyết toán.
- **Không ảnh hưởng khi khôi phục**: thành viên, chứng từ ảnh, Activity Log, cấu hình dự án.
- Khôi phục: xác nhận hai lần, thực hiện trong một giao dịch, ghi Activity Log.

---

## 14. Lộ trình triển khai đề xuất

| Giai đoạn | Nội dung | Kết quả kiểm chứng |
|---|---|---|
| 0. Nền móng | Repo, Supabase local, CI, design tokens, i18n, bộ thành phần dùng chung | CI xanh, deploy "hello" lên staging |
| 1. Danh tính | Auth, `profiles`, danh sách dự án, tạo dự án, thành viên, QR mời, yêu cầu tham gia | Hai tài khoản tham gia cùng dự án |
| 2. Lõi tài chính | Khoản chi, ảnh, `member_balances`, Dashboard, Tài chính của tôi | Ca "Đà Lạt" khớp 6.3, test phân quyền đạt |
| 3. Quỹ và quyết toán | Quỹ/tạm ứng, quyết toán, xác nhận, nhắc, khóa/mở khóa | Luồng quyết toán trọn vẹn |
| 4. Quản trị | Báo cáo, link chỉ đọc, Activity Log, cài đặt, bàn giao Thủ quỹ, sao lưu, xóa dự án | Các luồng nhiều bước chạy trong một giao dịch |
| 5. Hoàn thiện | Thông báo, hồ sơ, Help, Feedback, Admin, PWA offline, kiểm thử hiệu năng 5.000 khoản chi | Đạt tiêu chí MVP |
| 6. Lên thật | Dự án production, sao lưu hạ tầng, giám sát, rà soát bảo mật | Mời nhóm thử nghiệm đầu tiên |

Thứ tự này đặt **tiền và quyền** (giai đoạn 2) trước các tính năng phụ trợ, vì đây là phần khó sửa nhất về sau.

---

## 15. Rủi ro và điểm mở

### 15.1 Rủi ro kỹ thuật
| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Viết sai policy RLS gây lộ dữ liệu | Cao | Mặc định từ chối, test phân quyền bắt buộc trong CI |
| Công thức quyết toán thay đổi khi PRD chốt tạm ứng/tiền thừa | Trung bình | Gom vào `private.settlement_core`, test ca mẫu |
| Gói miễn phí Supabase giới hạn (tạm dừng, dung lượng, không sao lưu tin cậy) | Trung bình | Lên gói trả phí trước khi có người dùng thật; theo dõi dung lượng |
| Hiệu năng khi không phân trang | Thấp | Đo ca 5.000 khoản chi, có sẵn đường lui |
| Ảnh offline không xem được do link hết hạn | Thấp | Ghi nhận giới hạn; thông báo rõ trên giao diện |
| Sai số làm tròn khi hiển thị làm tổng lệch vài đơn vị | Thấp | Ghi nhận trong tài liệu hướng dẫn; test ca biên |
| Email OTP bị giới hạn số lượng gửi | Trung bình | Cấu hình dịch vụ email riêng trước khi lên production |

### 15.2 Điểm chưa chốt trong PRD
1. ~~Công thức cấn trừ tạm ứng~~ **Đã chốt** ở R-1.4. Phần **tiền thừa** cuối dự án vẫn chưa có quy tắc riêng (hiện nằm trong dòng "Giữ lại" của Thủ quỹ).
2. Có cho **tạo dự án trắng** khi nhân bản hay không.
3. **Ai được xem Activity Log** (giả định: Chủ DA và Thủ quỹ).
4. Ma trận quyền chi tiết của **Quản trị viên** (mục 5.2).
5. ~~Quy tắc nhận tiền~~ **Đã chốt** ở R-1.3 và R-1.4 (mọi khoản chuyển đi qua Thủ quỹ).
6. Nhắc thanh toán gửi **bằng kênh nào** (giả định: thông báo trong ứng dụng).

### 15.3 Công việc cần xác minh với nhà cung cấp khi bắt đầu
- Giới hạn và giá hiện tại của gói Supabase (database, Storage, Auth, email).
- Khả năng tạo thumbnail phía máy chủ trong gói đang dùng (TDD đã chọn tạo trên client để không phụ thuộc).
- Cấu hình đăng nhập Facebook/Google (yêu cầu phê duyệt ứng dụng của các nền tảng này).

---

## 16. Phụ lục: danh mục kiểm tra trước khi phát hành

- [ ] Mọi bảng trong `public` đều bật RLS; không có bảng nào ngoài ý muốn truy cập được
- [ ] Bộ test phân quyền xanh cho cả 4 vai trò và người ngoài dự án
- [ ] Ca "Đà Lạt" khớp số liệu ở 6.3
- [ ] Không lưu `service_role` key trong mã nguồn hay bundle frontend
- [ ] Bucket `receipts` và `qr` đang ở chế độ riêng tư
- [ ] Xóa dữ liệu cache khi đăng xuất đã được kiểm tra trên thiết bị thật
- [ ] Mẫu email OTP song ngữ và dịch vụ email riêng đã cấu hình
- [ ] Sao lưu hạ tầng đã bật; đã thử khôi phục trên staging
- [ ] Sentry hoạt động và nhận được lỗi thử
- [ ] 21 màn hình đều xử lý đủ trạng thái đang tải/trống/lỗi/offline
- [ ] Đo hiệu năng với 5.000 khoản chi
- [ ] Các điểm chưa chốt ở 15.2 đã có quyết định hoặc giả định được ghi nhận
- [ ] Lint CI: mọi function `SECURITY DEFINER` có `search_path` cố định; `anon` không gọi được RPC nào (R-3.1)
- [ ] Ảnh tải lên đã bị xóa metadata (EXIF/GPS), kiểm tra trên ảnh chụp từ iPhone và Android (R-3.2)
- [ ] Giới hạn tần suất hoạt động và mã lỗi `RATE_LIMITED` hiển thị đúng (R-3.3)
- [ ] Đo `project_dashboard` với 5.000 khoản chi × 20 thành viên (R-3.5)
- [ ] Runbook can thiệp vai trò (Phụ lục 19) đã được đọc và thử trên staging
- [ ] Prototype đã được cập nhật theo danh sách ở mục 17.7

---

## 17. Kết quả review kỹ thuật (đang cập nhật)

Các quyết định bổ sung sau khi review TDD, đã được chốt với tác giả.

### R-1.1 Quyết toán và trạng thái "Kết thúc dự án" (đã chốt: phương án B)
- Giữ 3 trạng thái `preparing`, `active`, `ended`.
- Khi `ended`: không thêm/sửa/xóa khoản chi; không ghi nhận tạm ứng/nộp/hoàn tiền; **vẫn** cho xác nhận thanh toán và gửi nhắc thanh toán.
- Mọi khoản chi tự động bị khóa vào lúc chuyển sang `ended`.
- Muốn sửa chi phí sau khi kết thúc: dùng "Mở lại dự án"; hệ thống cảnh báo nếu đã có người được xác nhận thanh toán.

### R-1.2 Mở khóa khoản chi sau khi đã có người thanh toán (đã chốt: phương án A)
- Lưu `confirmed_net_minor` khi xác nhận; so sánh với `net` hiện tại sau mỗi lần tính lại.
- Hiển thị "Đã thanh toán" khi chênh lệch bằng 0, "Cần điều chỉnh" khi khác 0 (kèm số và chiều).
- Gửi thông báo cho người bị ảnh hưởng, ghi Activity Log kèm số chênh lệch.
- Bộ test quyết toán thêm ca mở khóa làm `net` tăng, giảm và không đổi.

### R-1.3 Dòng quyết toán của chính Thủ quỹ (đã chốt: phương án A)
- Dòng của Thủ quỹ chỉ hiển thị, không có nút "Xác nhận" và "Nhắc". Nhãn: "Giữ lại X" khi `net > 0`, "Cần bù Y" khi `net < 0` (thay cho "Cần chuyển cho Thủ quỹ").
- `member_balances()` trả thêm `is_treasurer` và `status`. Với Thủ quỹ: `settled` khi mọi dòng khác là `settled`, ngược lại `waiting`.
- `confirm_payment` từ chối khi `member_id = treasurer_id` (mã lỗi `CANNOT_CONFIRM_TREASURER`).
- Thanh tiến độ tính trên các thành viên không phải Thủ quỹ.
- Bộ test quyết toán thêm ca Thủ quỹ có `net` dương, âm và bằng 0. Prototype sẽ được chỉnh theo quy tắc này.

### R-1.4 Tạm ứng và số dư quỹ trong quyết toán (đã chốt: phương án A, cấn trừ tự động)
- Công thức mỗi thành viên: `contribution = tạm ứng + nộp tiền − hoàn tiền` (từ `fund_transactions`); `net_final = (paid − owed) + contribution`. `net_final > 0` là được nhận, `< 0` là cần chuyển cho Thủ quỹ.
- Dòng Thủ quỹ: "Giữ lại" = số dư quỹ + tổng tiền thu về − tổng tiền phải hoàn.
- `member_balances()` trả thêm `fund_contribution`; giao diện Quyết toán hiện 3 dòng cho mỗi người: chênh lệch chi phí, đã nộp vào quỹ, số cuối cùng, kèm ghi chú giải thích.
- Trạng thái "Cần điều chỉnh" (R-1.2) so sánh trên `net_final`; `confirmed_net_minor` lưu `net_final`.
- Tổng các `net_final` của mọi thành viên (gồm cả hàng của Thủ quỹ khi tính theo mô hình giữ quỹ) bằng 0 dù Thủ quỹ chi từ quỹ hay từ tiền túi.
- Toàn bộ nằm trong `private.settlement_core`; nếu PRD chốt công thức khác thì chỉ sửa ở đây.
- **Ca kiểm thử mẫu "Đà Lạt có quỹ"** (tạm ứng Sanh 2.000.000, nộp tiền Lư 1.000.000, tạm ứng Phượng 1.000.000; số dư quỹ 4.000.000):

| Thành viên | Chênh lệch chi phí | Đã nộp quỹ | Kết quả |
|---|---:|---:|---|
| Sơn (Thủ quỹ) | +3.240.000 | — | Giữ lại 3.240.000 |
| Sanh | +1.600.000 | 2.000.000 | Được nhận 3.600.000 |
| Lư | −2.800.000 | 1.000.000 | Cần chuyển 1.800.000 |
| Phượng | −2.040.000 | 1.000.000 | Cần chuyển 1.040.000 |

Kiểm tra: Thủ quỹ giữ quỹ 4.000.000 + thu về (1.800.000 + 1.040.000) − hoàn 3.600.000 = 3.240.000.

### R-1.5 Thủ quỹ ngoài danh sách vai trò và bàn giao (đã chốt: phương án A)
- Giữ `projects.treasurer_id`; thêm trigger bảo đảm đó là thành viên `active` của dự án.
- `leave_project` và `remove_member` từ chối nếu người đó là Thủ quỹ hoặc đang là đối tượng của bàn giao `pending` (`TREASURER_HANDOVER_REQUIRED`).
- Khi bàn giao `pending`: `record_fund_transaction` trả `HANDOVER_IN_PROGRESS`; màn Quỹ hiện biểu ngữ "Quỹ đang tạm khóa vì bàn giao".
- Thủ quỹ cũ hoặc Chủ dự án hủy được bàn giao; bàn giao tự hết hạn sau **7 ngày** (cấu hình được), thông báo cho cả hai bên.
- Hoàn tất bàn giao là một giao dịch duy nhất: đổi `treasurer_id` và ghi Activity Log.
- `transfer_ownership` không tự đổi Thủ quỹ; giao diện nhắc khi Chủ dự án cũ đang là Thủ quỹ.
- Thêm test: giao dịch quỹ trong lúc bàn giao, rời nhóm khi là Thủ quỹ, hủy và hết hạn bàn giao.

### R-2.1 Thao tác đồng thời và bấm đúp (đã chốt: phương án A)
- Thêm cột `client_request_id uuid` có ràng buộc duy nhất cho `expenses` (duy nhất theo dự án và người tạo) và `fund_transactions`; `settlement_payments` (khóa chính theo dự án và thành viên) và `join_requests` (một yêu cầu `pending` mỗi cặp) đã tự chống trùng.
- RPC tạo/xác nhận gặp mã trùng thì trả bản ghi cũ và báo thành công, không tạo thêm.
- `confirm_payment`, `unlock_expense`, `review_join_request`, `confirm_handover`, `change_project_status`, `restore_backup` khóa dòng dự án (`SELECT ... FOR UPDATE`) trước khi kiểm tra và thay đổi; người đến sau nhận mã lỗi `ALREADY_PROCESSED`.
- Sửa khoản chi vẫn Last Write Wins như PRD; khi dữ liệu đổi trong lúc đang sửa (nhận qua realtime), hiện biểu ngữ "Khoản chi vừa được người khác cập nhật".
- Giao diện: sinh mã khi mở form, vô hiệu hóa nút trong lúc chờ; TanStack Query **không tự thử lại** các thao tác ghi (`retry: false` cho mutation).
- Thêm test: gọi một RPC hai lần cùng mã (chỉ một bản ghi); hai phiên cùng duyệt một yêu cầu; hai phiên cùng xác nhận một khoản thanh toán.

### R-2.2 Thành viên rời nhóm và dữ liệu cũ (đã chốt: phương án A)
- "Còn nghĩa vụ" = `net_final` (sau làm tròn) khác 0 và chưa `settled`, hoặc đang là Chủ dự án hoặc Thủ quỹ. `leave_project` và `remove_member` lấy kết quả từ `member_balances()` (một nguồn duy nhất), trả `MEMBER_HAS_OBLIGATIONS` kèm số tiền còn lại.
- Người đã rời giữ nguyên trong khoản chi và giao dịch cũ; `member_balances()` trả mọi người có phát sinh kèm `is_active`; người rời xem được phần của mình.
- Trigger trên `expense_participants` chỉ kiểm tra **người mới được thêm** phải là thành viên `active`; người đã có sẵn giữ nguyên khi sửa. Người trả và người chịu chi của khoản chi mới phải là `active`.
- Quay lại: `request_join` chấp nhận trạng thái `left` hoặc `removed` (vẫn cần duyệt); duyệt xong thì kích hoạt lại dòng cũ, lịch sử còn nguyên. MVP chưa có cấm vĩnh viễn.
- Tài khoản bị xóa: hiển thị "Người dùng đã xóa tài khoản" thay cho tên ở dữ liệu cũ.
- Thêm test: rời khi còn nợ (bị chặn), rời sau khi quyết toán (được), sửa khoản chi cũ có người đã rời, thêm người đã rời vào khoản chi mới (bị từ chối), quay lại giữ nguyên lịch sử.

### R-2.3 Hạn mức và sửa khoản chi cũ (đã chốt: phương án A)
- Tạo mới (kể cả sao chép): `amount ≤ hạn mức hiện tại`.
- Sửa: từ chối (`EXPENSE_OVER_LIMIT`) chỉ khi `số tiền mới > hạn mức` và `số tiền mới > số tiền cũ`; giữ nguyên hoặc giảm thì được, kể cả khi vẫn vượt hạn mức hiện tại. Áp dụng cả sau khi mở khóa (R-1.2).
- Khi Chủ dự án đổi hạn mức: ghi Activity Log kèm giá trị cũ và mới; cảnh báo "Có N khoản chi hiện vượt hạn mức mới, các khoản này không bị ảnh hưởng".
- Hạn mức nhập theo đơn vị người dùng (đồng/đô la), lưu theo đơn vị nhỏ nhất; để trống là không giới hạn; không nhận giá trị ≤ 0.
- Thêm test: tạo đúng hạn mức (qua); vượt 1 đơn vị nhỏ nhất (chặn); sửa nội dung khoản chi vượt hạn mức hiện tại (qua); tăng số tiền vượt hạn mức (chặn); giảm số tiền nhưng vẫn vượt (qua); đổi hạn mức giữa có và không giới hạn.

### R-2.4 Số lẻ khi chia và làm tròn (đã chốt: phương án A)
- Mọi tính toán trong `private.settlement_core` dùng `numeric`. Ở bước cuối, mỗi thành viên **không phải Thủ quỹ** được làm tròn `net_final` đúng một lần bằng `round()` của Postgres (nửa làm tròn ra xa số 0). Frontend **không** tự làm tròn lại số quyết toán, chỉ định dạng hiển thị.
- Dòng Thủ quỹ là phần còn lại để tổng `net_final` của mọi dòng bằng 0 tuyệt đối; giao diện ghi chú "Đã gồm chênh lệch làm tròn".
- `confirmed_net_minor` lưu số đã làm tròn; "Cần điều chỉnh" so sánh hai số nguyên với dung sai 0. Nếu chênh lệch đúng 1 đơn vị nhỏ nhất mà không có thay đổi chi phí liên quan, hiển thị nhãn "chênh lệch làm tròn" (có thể bỏ nếu thấy rườm rà).
- Thêm test: 100.000 ₫ chia 3; 10,00 USD chia 3; nhiều khoản lẻ cộng dồn; số nằm đúng ranh giới .5; tổng `net_final` luôn bằng 0 sau mỗi thay đổi.

### R-2.5 Chủ dự án hoặc Thủ quỹ không thể thao tác (đã chốt: lối thoát thủ công qua Admin, kèm phòng ngừa)
- RPC `admin_reassign_roles(project_id, new_owner, new_treasurer, reason)` chỉ cho `profiles.is_admin`. Người mới phải là thành viên `active`. Ghi Activity Log loại "can thiệp quản trị" kèm lý do, thông báo cho mọi thành viên, đặt `projects.fund_unreconciled = true` cho tới khi Thủ quỹ mới bấm xác nhận tiếp nhận quỹ.
- Khóa ngoại an toàn: `projects.owner_id` và `treasurer_id` dùng `ON DELETE RESTRICT`; `created_by` ở các bảng dùng `SET NULL` hoặc ẩn danh hóa; **không có** `CASCADE` từ `profiles` hay `auth.users` xuống dữ liệu dự án.
- Giao diện nhắc Chủ dự án chỉ định ít nhất một Quản trị viên đáng tin khi tạo dự án có quỹ và khi có giao dịch quỹ đầu tiên (chỉ là lời nhắc, không bắt buộc).
- Quy trình vận hành nằm ở Phụ lục 19.
- Test: Admin chuyển vai trò hợp lệ; người không phải Admin gọi bị từ chối; người mới không phải `active` bị từ chối; xóa user trực tiếp không làm mất dự án.

### R-3.1 Bảo mật hàm SECURITY DEFINER và chống nâng quyền (đề xuất, đã chấp thuận)
- Mọi function `SECURITY DEFINER` đặt `SET search_path = ''` và dùng tên đầy đủ (`public.expenses`, ...). Function nội bộ nằm trong schema `private` (không lộ qua API); chỉ RPC cần gọi từ client mới ở `public`.
- Khai báo quyền trong từng migration: `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated`. Đặt `ALTER DEFAULT PRIVILEGES` để function mới mặc định không cấp quyền.
- Danh tính luôn lấy từ `auth.uid()`, **không** nhận `user_id` qua tham số để quyết định quyền. Kiểm tra quyền là dòng đầu tiên của mỗi RPC; lỗi `NOT_AUTHORIZED` không tiết lộ dự án có tồn tại hay không.
- Không dựa vào `user_metadata` trong JWT để phân quyền (người dùng tự sửa được); quyền chỉ lấy từ bảng của ứng dụng.
- `profiles`: chỉ cấp `UPDATE` ở mức cột cho các cột an toàn (`locale`, `theme`); `is_admin`, `qr_path`, `qr_updated_at` chỉ đổi qua RPC.
- Không dùng SQL động; nếu bắt buộc thì dùng `format('%I', ...)`.
- Kiểm tra trong CI: truy vấn `pg_proc` làm test thất bại nếu có `SECURITY DEFINER` thiếu `search_path`, hoặc `anon`/`PUBLIC` có quyền `EXECUTE`; test gọi mọi RPC bằng `anon` đều bị từ chối.

### R-3.2 Ảnh (EXIF) và đổi QR sát giờ quyết toán (đề xuất, đã chấp thuận)
- Mọi ảnh tải lên được **vẽ lại trên client** rồi xuất lại (chứng từ: JPEG chất lượng 0,92; QR: PNG), sau khi đã áp dụng đúng hướng xoay. Việc này loại bỏ metadata (vị trí GPS, thiết bị). Cạnh dài tối đa 4.096 px. Đây là điều chỉnh nhỏ so với "không nén" của PRD (giữ nguyên độ phân giải, không giảm kích thước thông thường).
- Phía server: policy Storage giới hạn kiểu file và dung lượng; ảnh chỉ hiển thị bằng thẻ `<img>`, không thực thi. Ghi nhận giới hạn: không kiểm tra nội dung ảnh sâu hơn phía server ở MVP.
- Cột `profiles.qr_updated_at` ghi lần đổi QR. QR Viewer hiển thị "Cập nhật lần cuối ..." và biểu ngữ cảnh báo nếu đổi trong vòng 7 ngày: "QR mới đổi N ngày trước, hãy xác nhận lại với chủ tài khoản qua kênh khác trước khi chuyển tiền".
- Khi một người đổi QR, gửi thông báo cho những người đang có khoản phải chuyển cho họ trong các dự án chưa quyết toán xong.
- Test: ảnh iPhone có GPS sau tải lên không còn EXIF; ảnh xoay đúng hướng; QR đổi < 7 ngày hiện biểu ngữ và gửi thông báo.

### R-3.3 Giới hạn tần suất (đề xuất, đã chấp thuận; con số chỉnh được)
Bảng `rate_limits` và hàm `private.check_rate(action, max, window)`; vượt giới hạn thì trả `RATE_LIMITED`.

| Hành động | Giới hạn đề xuất |
|---|---|
| `request_join` | 10 lần/giờ/người; tối đa 20 yêu cầu `pending` cùng lúc |
| Token mời hoặc báo cáo không hợp lệ | 5 lần sai/10 phút, sau đó khóa 1 giờ |
| `feedback` | 5/ngày/người |
| `record_fund_transaction` | 60/giờ/dự án |
| `create_report_link` | 10/ngày/dự án |
| Tải ảnh lên | 30/giờ/người; tổng ảnh mỗi dự án tối đa 300 MB |
| OTP và đăng nhập | Dùng giới hạn của Supabase Auth; đồng bộ thời gian chờ gửi lại OTP trên giao diện với giá trị thực tế (kiểm tra cấu hình, prototype đang ghi 45 giây) |

- Token mời và token báo cáo tối thiểu 128 bit ngẫu nhiên (`gen_random_bytes(16)`), thông báo lỗi chung "mã không hợp lệ hoặc đã hết hạn", không phân biệt thu hồi hay không tồn tại (`INVALID_TOKEN`).
- Nếu thấy lạm dụng khi đăng ký/đăng nhập, bật CAPTCHA (ví dụ Cloudflare Turnstile).

### R-3.4 Tải lại hàng loạt khi có thay đổi (đề xuất, đã chấp thuận)
- Tín hiệu realtime mang `scope` (`project`, `expenses`, `fund`, `settlement`, `members`) và `actor_id`. Client chỉ vô hiệu hóa truy vấn thuộc scope đó và chỉ tải lại truy vấn đang hiển thị (`refetchType: 'active'`); bỏ qua tín hiệu do chính mình gây ra.
- Gộp tín hiệu (debounce) 500 ms; `staleTime` 30 giây; tải lại khi quay lại tab hoặc có lại mạng.
- Gộp truy vấn dashboard thành RPC `project_dashboard`; mỗi dự án một kênh, mỗi tab một kênh, hủy khi rời dự án.
- Theo dõi số kết nối Realtime đồng thời so với giới hạn gói.
- Tiêu chí đo: 20 thành viên cùng mở dự án, một khoản chi mới tạo ra không quá 3 request mỗi client.

### R-3.5 Hiệu năng RLS và chỉ mục (đề xuất, đã chấp thuận)
- Policy gọi hàm theo dạng `(select private.is_member(project_id))` và `(select auth.uid())` để Postgres tính một lần mỗi câu truy vấn, tránh gọi cho từng dòng.
- Chỉ mục:
  - `project_members (user_id, project_id) WHERE status='active'` và `(project_id) WHERE status='active'`
  - `expenses (project_id, spent_on DESC, created_at DESC)`
  - `expense_participants (expense_id)` và `(user_id)`; `expense_attachments (expense_id)`
  - `fund_transactions (project_id, created_at DESC)` và `(project_id, member_id)`
  - `activity_logs (project_id, created_at DESC)`; `notifications (user_id, created_at DESC)`
  - `join_requests` duy nhất một phần `(project_id, user_id) WHERE status='pending'`
  - `projects (invite_token)` và `report_links (token)` duy nhất; `feedback (created_at DESC)`, `(code)`
- Hàm tài chính dùng một câu SQL tập hợp (CTE) tính `paid` và `owed` trong một lần quét, không lặp từng thành viên.
- Mục tiêu (cần đo, chưa phải cam kết): `project_dashboard` p95 dưới 300 ms với 5.000 khoản chi × 20 thành viên trên staging.
- Thêm `seed_perf.sql` tạo 5.000 khoản chi; CI chạy truy vấn đo thời gian và cảnh báo (chưa làm hỏng build ở giai đoạn đầu) nếu vượt ngưỡng.

### 17.6 Sơ đồ còn thiếu
Các sơ đồ đã được vẽ ở mục 18: vòng đời trạng thái dự án, trạng thái quyết toán của từng thành viên, trình tự thêm khoản chi và realtime, trình tự mời qua QR, vòng đời bàn giao Thủ quỹ, dòng tiền ví dụ "Đà Lạt có quỹ".

### 17.7 Việc cần làm trên prototype sau review
- Màn Quyết toán: dòng Thủ quỹ không có nút "Xác nhận" và "Nhắc", nhãn "Giữ lại"/"Cần bù" (R-1.3); hiển thị 3 dòng "chênh lệch chi phí / đã nộp quỹ / kết quả" cho mỗi người (R-1.4); trạng thái "Cần điều chỉnh" và nhãn "chênh lệch làm tròn" (R-1.2, R-2.4); tiến độ tính trên thành viên không phải Thủ quỹ.
- Màn Quỹ: biểu ngữ "Quỹ đang tạm khóa vì bàn giao" (R-1.5).
- Màn Khoản chi: giải thích khoản chi vượt hạn mức hiện tại vẫn sửa được nội dung (R-2.3).
- Màn Thành viên: thông báo lý do chặn rời/xóa kèm số tiền còn lại (R-2.2).
- Màn QR (Quyết toán, Thành viên, Hồ sơ): hiển thị "Cập nhật lần cuối" và biểu ngữ cảnh báo (R-3.2).
- Màn Cài đặt dự án: cảnh báo số khoản chi vượt hạn mức mới khi đổi hạn mức (R-2.3).

---

## 18. Sơ đồ bổ sung

### 18.1 Vòng đời trạng thái dự án (R-1.1)

```mermaid
stateDiagram-v2
  [*] --> preparing: Tạo dự án
  preparing --> active: Bắt đầu
  active --> ended: Kết thúc
  ended --> active: Mở lại
  state "Chờ xóa 7 ngày" as pending_delete
  preparing --> pending_delete: Yêu cầu xóa
  active --> pending_delete: Yêu cầu xóa
  ended --> pending_delete: Yêu cầu xóa
  pending_delete --> active: Khôi phục
  pending_delete --> [*]: Quá 7 ngày, xóa vĩnh viễn
```

Khôi phục trả dự án về **đúng trạng thái trước khi yêu cầu xóa** (sơ đồ vẽ một mũi tên để gọn). Khi `ended`: khóa khoản chi và giao dịch quỹ, vẫn cho xác nhận thanh toán và gửi nhắc.

### 18.2 Trạng thái quyết toán của từng thành viên (R-1.2, R-1.3, R-2.4)

```mermaid
stateDiagram-v2
  state "Chưa thanh toán" as unpaid
  state "Đã thanh toán" as settled
  state "Cần điều chỉnh" as adjust
  [*] --> unpaid: net_final khác 0
  [*] --> settled: net_final bằng 0
  unpaid --> settled: Thủ quỹ xác nhận
  settled --> adjust: net_final đổi sau khi mở khóa
  adjust --> settled: Thủ quỹ xác nhận phần bù
```

Dòng của Thủ quỹ không dùng sơ đồ này: trạng thái được suy ra (hoàn tất khi mọi dòng khác là "Đã thanh toán").

### 18.3 Trình tự thêm khoản chi và cập nhật realtime (R-2.1, R-3.4)

```mermaid
sequenceDiagram
  participant A as Sơn (trình duyệt)
  participant DB as PostgreSQL
  participant RT as Realtime
  participant B as Phượng (trình duyệt)
  A->>DB: Lưu khoản chi kèm client_request_id
  DB->>DB: Kiểm tra bất biến, hạn mức, trạng thái dự án
  DB-->>A: Thành công
  DB->>RT: Tín hiệu scope expenses và settlement
  RT-->>B: Có thay đổi, kèm actor_id
  B->>B: Gộp tín hiệu 500 ms
  B->>DB: Tải lại truy vấn đang hiển thị
  DB-->>B: Dữ liệu theo quyền của Phượng
```

### 18.4 Trình tự mời qua QR và duyệt thành viên (R-2.2)

```mermaid
sequenceDiagram
  participant N as Người được mời
  participant App as Webapp
  participant DB as PostgreSQL
  participant O as Chủ DA hoặc Quản trị viên
  N->>App: Quét QR mở trang join
  App->>N: Chưa đăng nhập thì chuyển đến đăng nhập
  N->>App: Đăng nhập xong, quay lại trang join
  App->>DB: request_join kèm token
  DB-->>App: Tạo yêu cầu pending, hoặc từ chối nếu trùng
  DB->>O: Thông báo có yêu cầu mới
  O->>DB: review_join_request duyệt
  DB->>DB: Kích hoạt thành viên, ghi Activity Log
  DB->>N: Thông báo đã được duyệt
```

### 18.5 Vòng đời bàn giao Thủ quỹ (R-1.5)

```mermaid
stateDiagram-v2
  state "Đang bàn giao (quỹ tạm khóa)" as pending
  state "Đã đối chiếu số dư" as reconciled
  state "Thủ quỹ cũ đã xác nhận" as old_ok
  state "Hoàn tất" as completed
  state "Đã hủy" as cancelled
  state "Hết hạn" as expired
  [*] --> pending: Khởi tạo
  pending --> reconciled: Hai bên đối chiếu
  reconciled --> old_ok: Thủ quỹ cũ xác nhận
  old_ok --> completed: Thủ quỹ mới xác nhận
  pending --> cancelled: Hủy
  reconciled --> cancelled: Hủy
  old_ok --> cancelled: Hủy
  pending --> expired: Quá 7 ngày
  reconciled --> expired: Quá 7 ngày
  old_ok --> expired: Quá 7 ngày
  completed --> [*]
  cancelled --> [*]
  expired --> [*]
```

### 18.6 Dòng tiền ví dụ "Đà Lạt có quỹ" (R-1.4)

```mermaid
flowchart LR
  F["Quỹ đang giữ 4.000.000"]
  L["Lư chuyển 1.800.000"]
  P["Phượng chuyển 1.040.000"]
  S["Sơn - Thủ quỹ"]
  SA["Sanh nhận 3.600.000"]
  K["Sơn giữ lại 3.240.000"]
  F --> S
  L --> S
  P --> S
  S --> SA
  S --> K
```

Kiểm tra: 4.000.000 + 1.800.000 + 1.040.000 − 3.600.000 = 3.240.000.

---

## 19. Phụ lục: quy trình vận hành khi Chủ dự án hoặc Thủ quỹ không thể thao tác (R-2.5)

Chỉ dùng khi người giữ vai trò không đăng nhập được hoặc không phản hồi. Các ngưỡng thời gian là đề xuất, chỉnh theo thực tế.

1. **Tiếp nhận**: ít nhất **hai thành viên đang hoạt động** của dự án gửi đề nghị qua Feedback (ghi lại mã phản hồi) hoặc email.
2. **Xác minh danh tính**: liên hệ người đề nghị qua một kênh ngoài ứng dụng; đối chiếu với danh sách thành viên và Activity Log.
3. **Xác minh người giữ vai trò không phản hồi**: thử liên hệ qua các kênh có sẵn trong vòng 7 ngày (đề xuất); kiểm tra `last_sign_in_at` trên Supabase Auth.
4. **Chọn người thay thế**: phải là thành viên `active`, được các thành viên đề nghị đồng thuận.
5. **Thực hiện**: chạy `admin_reassign_roles` với `reason` ghi rõ mã phản hồi và cách xác minh.
6. **Sau can thiệp**: hệ thống thông báo cho mọi thành viên và bật `fund_unreconciled`; Thủ quỹ mới đối chiếu tiền mặt thực tế và bấm xác nhận tiếp nhận quỹ.
7. **Lưu hồ sơ**: lưu bản sao đề nghị, kết quả xác minh và thời điểm thực hiện.

Lưu ý: ứng dụng chỉ khôi phục quyền thao tác trên hệ thống, **không** giải quyết việc tiền mặt thực tế đang nằm ở tay người đã mất liên lạc.
