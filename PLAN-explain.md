# navi + noda - Explain technical issues to non-DevOps people (PLAN-explain)

Chủ app chốt hướng ngày 2026-12-01. Đọc `../AGENTS.md` (không em dash, file dưới 500 dòng, tiếng Anh trong code/UI/prompt), `../DESIGN.md` (chỉ xám, calm layout, phone widths, no sideways drag), `PLAN-navi.md` (nguyên tắc bất biến mục 1, tiếng Anh đơn giản mục 4), và `../noda/AGENTS.md` trước khi code.

**Lưu ý:** File này là bản thiết kế chi tiết trước khi code (đã cập nhật sau review kiến trúc bằng Claude Opus). Không code trước khi chủ app duyệt plan.

---

## 0. Mục tiêu & Quyết định đã chốt

**Bối cảnh:** Chủ app là kỹ sư DevOps/SRE (2 năm kinh nghiệm, vận hành hệ thống thanh toán trên AWS ở ngân hàng). Ở công việc, 100% giao tiếp với các nhóm ngoài DevOps đều bằng **tiếng Anh**, cả **viết** (Slack, email, incident update, Change Request, postmortem) lẫn **nói trực tiếp** (standup, meeting, incident call).

**Vấn đề cần giải quyết:**
1. Hay đi từ cơ chế hạ tầng (connection pool, TLS, pod, NAT) trước khi nói tác động tới người nghe.
2. Rò rỉ thuật ngữ DevOps (jargon leak) khi nói với Dev/QE, PM, Business/Banker, Manager/Auditor.
3. Dùng cùng một cách giải thích cho mọi đối tượng thay vì đổi góc nhìn theo vai trò của người nghe.
4. Thiếu mẫu câu sẵn khi gấp (đang có sự cố hoặc sắp vào cuộc họp) và thiếu môi trường luyện nói thành tiếng dưới áp lực bị hỏi dồn.

### Quyết định kiến trúc đã chốt (2026-12-01)

| # | Quyết định |
|---|---|
| 1 | **Ngôn ngữ:** 100% tiếng Anh đơn giản (IELTS 6.0-6.5) ở cả `navi` và `noda`, khớp Invariant #10 của `PLAN-navi.md`. |
| 2 | **Hai nửa kết hợp (Phương án A + C):** `navi` giữ **Playbook + Rewrite My Draft + Practice viết & phản biện**; `noda` Talk giữ **luyện nói thành tiếng (voice role-play + BLUF check)** với 4 preset mới và cầu nối an toàn từ `navi` sang `noda`. |
| 3 | **Vị trí trong `navi`:** Trang con mới `/explain/` nằm dưới place `practice` hiện có (`drill · interview · review · basics · explain` trong `src/lib/nav.ts`). Không thêm place mới ở rail trái. |
| 4 | **Vị trí trong `noda`:** 4 preset mới trong nhóm `'Work'` ở `noda/src/lib/talk/presets.ts`, cộng thêm hỗ trợ mở sẵn từ URL fragment của `navi` (không dùng chung database, không tự động gọi Gemini khi mở link). |
| 5 | **Tuân thủ nguyên tắc bất biến `navi`:** Playbook và Rewrite **không** tự tăng skill level (#3); không streak/huy hiệu (#4); chặn dữ liệu nội bộ ngân hàng ở cả trình duyệt và server (#6); chỉ xám theo `DESIGN.md` (#7); static export, chỉ gọi AI qua Cloud Functions (#8); mọi file mới giữ dưới 500 dòng. |

### 3 điểm mở đã chốt (2026-12-02, giữ mặc định của plan)

| # | Điểm | Chốt |
|---|---|---|
| A | Lịch sử Rewrite (`explainRewrites`) | Chỉ lưu kết quả rewrite + `jargonLeaks` (không lưu `draft` thô). Bỏ field `draft` khỏi `ExplainRewriteDoc`. |
| B | Cầu nối `navi -> noda` | Giữ cả `#preset=` và `#draftTitle=&draftNotes=`, luôn kèm nút `copy for meeting`. |
| C | Kiến trúc P3 | Gộp `explain-translate` và `explain-pushback` vào `drill` engine sẵn có (không tách màn chấm riêng). |

### Ranh giới với các drill hiện có trong `navi`

`navi` đã có `three-audiences`, `status-update`, `say-no`, `business-impact` trong `functions/src/drill/catalog.ts`. Chúng là bài drill nhiều vòng theo một kịch bản đơn lẻ, không phải bộ khung dùng lại hằng ngày:
- `/explain/` bổ sung 3 thứ chưa có: (1) **Playbook + Ngân hàng ví von** mở ra đọc/copy trong 5 giây trước khi nhắn hoặc gọi; (2) **Rewrite My Draft + Jargon Detector** xử lý nháp tin nhắn/lời nói thật ở công việc; (3) **Luyện dịch Jargon -> Plain + Pushback** nối trực tiếp với hệ thống `drill` và `/review/`.
- `noda` Talk bổ sung phần **nói bằng miệng + nghe lại + sửa phát âm/cấu trúc BLUF** khi bị người ngoài DevOps ngắt lời hỏi dồn.

---

## 1. Mô hình 4 nhóm đối tượng ngoài DevOps (`ExplainAudience`)

Dùng chung type `ExplainAudience = 'dev-qe' | 'pm' | 'business' | 'exec-audit'` xuyên suốt Playbook, Rewrite, Practice và các preset của `noda`.

| ID | Nhóm người nghe | Họ rành gì / không rành gì | Điều họ quan tâm nhất | Cần tránh / dịch ngay |
|---|---|---|---|---|
| `dev-qe` | **Dev / QE** | Rành code app và test case; thường không rành AWS, Kubernetes, Terraform, networking, IAM | API/test nào bị ảnh hưởng, lỗi do hạ tầng hay do code app, workaround tạm là gì, khi nào chạy lại được | Chi tiết nội bộ VPC/IAM/Terraform không liên quan tới bước tiếp theo của họ |
| `pm` | **Project Manager / Delivery** | Rành tiến độ, scope, milestone, phụ thuộc giữa các team; không rành kỹ thuật | Tiến độ có trễ không, blocker là gì, cần ai quyết định, phương án thay thế và giờ cập nhật tiếp | Kể quá trình debug dài dòng trước khi chốt ảnh hưởng tới timeline |
| `business` | **Business / Banker / Ops / CS** | Rành nghiệp vụ thanh toán, đối soát, cut-off time, khách hàng; không rành IT | Khách hàng có bị lỗi không, tiền và dữ liệu có an toàn không, cần trả lời khách/đối tác thế nào, bao lâu nữa xong | Mọi thuật ngữ hạ tầng (`pod`, `TLS`, `NAT`, `connection pool`, `rollback`, `idempotency`, `502/504`) |
| `exec-audit` | **Manager / Exec / Compliance / Auditor** | Quan tâm rủi ro hệ thống, chi phí, quy định ngân hàng, kiểm soát thay đổi | Phạm vi ảnh hưởng (blast radius), rủi ro tuân thủ/tiền bạc, rollback plan, bằng chứng kiểm soát, quyết định cần phê duyệt | Nhật ký lệnh CLI hoặc chi tiết debug từng phút |

---

## 2. Phase 1 (P1): Field Guide & Playbook trong `navi` (0 AI, chạy offline)

Dữ liệu tĩnh nằm trong file pure `navi/src/lib/explain-playbook.ts` (có unit test), phần ví von cá nhân lưu ở Firestore `users/{uid}/analogies/{id}` qua `navi/src/lib/repo-explain.ts`.

### 2.1. 6 Khung trả lời cố định (Frames - dùng cho cả viết và nói)

Mỗi khung có: `id`, `name`, `whenToUse`, `steps` (3-4 bước ngắn), `template` (mẫu tiếng Anh đơn giản để copy 1 chạm), `badExample`, `goodExample`.

1. **Incident Update (`I-S-A-N`):** Impact (ai bị gì) -> Safety (tiền và dữ liệu có an toàn không) -> Action (đang xử lý gì) -> Next update (giờ cập nhật tiếp theo, không hứa ETA đoán mò).
2. **Infra Issue for Dev/QE (`S-B-O-N`):** Symptom (lỗi họ thấy ở app/pipeline/test) -> Boundary (xác nhận do infra hay app) -> Owner/Action (DevOps đang xử lý bước nào) -> Next step for them (họ cần chờ, retry, hay đổi config gì).
3. **Pushback / Delay a Risky Request (`R-T-S`):** Risk (rủi ro viết bằng ngôn ngữ nghiệp vụ/tiền/khách hàng) -> Trade-off (cái giá nếu làm ngay) -> Safer path (cách làm an toàn hơn + thời điểm cụ thể).
4. **Postmortem / RCA (`W-G-P`):** What happened (chuyện gì xảy ra, dùng ví von) -> Gap (vì sao lớp bảo vệ chưa chặn được, không đổ lỗi cá nhân) -> Prevention (thay đổi tự động để không lặp lại).
5. **Cloud Cost / Capacity (`D-B-A`):** Driver (phần nào tăng chi phí/tải) -> Business reason (liên quan gì tới lưu lượng hoặc tính năng) -> Action (cách tối ưu mà không ảnh hưởng độ ổn định).
6. **60-Second Spoken Call (`H-I-N-Q`):** Headline (1 câu kết luận ngay, BLUF) -> Impact & Safety (1-2 câu) -> Now & Next update (1 câu) -> Question check ("Any questions on customer impact or timeline?").

### 2.2. Audience Lens Matrix

Cho phép chọn 1 trong 4 đối tượng (`dev-qe`, `pm`, `business`, `exec-audit`) để xem ngay:
- **Care about:** 3 gạch đầu dòng ngắn.
- **Lead with:** câu mở đầu 1 dòng mẫu.
- **Swap these words:** 4-6 cặp `technical -> plain` hay gặp nhất với đúng đối tượng đó.
- **Written example vs Spoken 15s opener** cho cùng một sự cố mẫu.

### 2.3. Ngân hàng ví von DevOps (`Analogy & Plain-Word Bank`)

Khoảng 30 mục có sẵn thuộc 5 nhóm cố định (`AnalogyCategory = 'payments' | 'network-tls' | 'k8s-compute' | 'data-cache' | 'delivery-security'`).
Mỗi mục gồm:
- `id`, `term`, `category`
- `plain`: giải thích 1 câu dưới 15 từ, không dùng jargon khác
- `analogy`: ví von đời thường / ngân hàng ngắn gọn (ví dụ: `DB connection pool full` = "all payment counters are busy, so new customers have to wait in line"; `TLS cert expired` = "a partner stopped trusting our digital ID card because it passed its expiry date"; `Retry storm` = "the phone line is slow, and everyone pressing redial at once jams the switchboard"; `Idempotency key` = "a receipt number that stops a bank transfer from charging twice if the user taps pay again")
- `forDevQe`: 1 dòng nói nhanh với Dev/QE
- `forBusiness`: 1 dòng nói với Business/Banker

Tính năng phụ:
- Tìm kiếm nhanh (client-side filter theo từ khóa hoặc category).
- **Personal analogies:** nút `+ add yours` để lưu thêm ví von riêng tại nơi làm việc (kiểm tra `findInternalData` ở trình duyệt trước khi lưu Firestore `users/{uid}/analogies/{id}`; chấp nhận guard client-only cho mục cá nhân này vì không gửi dữ liệu sang AI).

### 2.4. Checklist 5 giây trước khi gửi / trước khi vào call

Hiển thị dạng 5 dòng kiểm tra nhanh (toggle trên client, không lưu DB):
1. Câu đầu tiên đã nói **tác động** (hoặc kết luận) chưa?
2. Có từ viết tắt / thuật ngữ nào người nghe không hiểu mà chưa giải thích không?
3. Nếu là sự cố thanh toán: đã nói rõ **tiền và dữ liệu có an toàn không** chưa?
4. Đã ghi **giờ cập nhật tiếp theo** thay vì đoán ETA chưa?
5. Người nghe có biết rõ **họ cần làm gì (hoặc không cần làm gì)** tiếp theo không?

---

## 3. Phase 2 (P2): Rewrite My Draft + Jargon Leak Detector (`navi`)

Công cụ dùng thật trong ngày: dán bản nháp tin nhắn Slack, email, mô tả rủi ro CR hoặc kịch bản chuẩn bị nói trong cuộc họp -> AI soi lỗi truyền đạt theo đúng đối tượng.

### 3.1. Luồng người dùng & Mở rộng bộ chặn dữ liệu ngân hàng (`findInternalData`)

1. Chọn **Audience** (`dev-qe | pm | business | exec-audit`) và **Channel** (`slack | email | call-script | cr-risk`).
2. Dán nháp vào textarea (tối đa 2000 ký tự, giữ nháp trong `sessionStorage` khi đổi tab để không bị mất nội dung). Placeholder: `Paste your draft. No internal hosts, IPs, account ids, card numbers or customer data.`
3. **Mở rộng `findInternalData` cho dữ liệu thanh toán/ngân hàng (dùng chung 1 bảng test fixture giữa `navi` client, `navi` server và `noda`):**
   - Giữ các rule hiện tại: IP, ARN có account ID, số 12 chữ số, AWS access key (`AKIA`/`ASIA`), host `.internal/.local/.corp/.lan/.intra`, `ip-10-...`, email.
   - Bổ sung:
     - **Số thẻ ngân hàng (PAN):** chuỗi 13-19 chữ số (cho phép khoảng trắng hoặc dấu `-`) vượt qua **Luhn checksum**.
     - **Số tài khoản / dãy số dài nhạy cảm:** chuỗi >= 10 chữ số liên tiếp (tránh trùng số thẻ đã báo hoặc timestamp phổ biến nếu cần, ưu tiên an toàn cho dữ liệu ngân hàng).
     - **Số điện thoại:** mẫu số điện thoại (`+84...`, `09...`, `+1-...`, v.v.).
   - Trích xuất hàm server sang `navi/functions/src/internalData.ts` (dùng chung cho `senior.ts` và `explain.ts`), và có một unit test chạy cùng bộ fixture mẫu qua cả `navi/src/lib/internal-data.ts`, `navi/functions/src/internalData.ts`, và `noda` để đảm bảo không lệch nhau.
4. **Chặn 2 lớp:**
   - Lớp 1 (browser): chạy `findInternalData(text)` ngay khi gõ; nếu dính -> báo rõ loại dữ liệu phát hiện và khóa nút `check draft`.
   - Lớp 2 (server): gọi `findInternalData` ở đầu callable `explainRewrite`; nếu dính -> ném `HttpsError('invalid-argument', ...)` trước khi gọi Gemini hoặc ghi Firestore.
5. Bấm `check draft` -> gọi Cloud Function `explainRewrite`.
6. Kết quả hiển thị theo `DESIGN.md`:
   - **One-line lead:** 1 câu mở đầu trong 10 giây.
   - **Plain rewrite:** bản viết lại đúng kênh (`slack` 3-5 dòng ngắn; `email` có 3 mục rõ ràng; `call-script` 90-130 từ đọc tự nhiên trong 45-60 giây; `cr-risk` gạch đầu dòng ngắn gọn). Có nút `copy`.
   - **Jargon leaks (`jargonLeaks`):** danh sách các từ kỹ thuật bị lọt ra từ bản nháp, mỗi mục có `term` (tô nền `bg-wash` + `font-medium`), `why` (vì sao đối tượng này hiểu nhầm hoặc lo), `swap` (từ thay thế).
   - **What they will ask (`audienceWorries`):** 2-3 câu hỏi người nghe sẽ nghĩ ngay trong đầu sau khi đọc.
   - **Missing facts (`missing`):** điểm quan trọng bị thiếu (safety statement, giờ cập nhật tiếp theo, hoặc hứa ETA không chắc).
   - Cuối kết quả có 2 nút chữ nhỏ: `copy for meeting` (luôn chạy được kể cả trên iOS PWA) và `speak in noda ›` (chuyển bản viết lại đã làm sạch sang `noda`).
   - (2026-12-02) P2 chỉ làm `copy for meeting`. Nút `speak in noda ›` thêm ở P4, cùng lúc `noda` biết đọc fragment `#draftTitle=&draftNotes=`; thêm sớm thì link mở ra mà `noda` chưa xử lý.
7. **Lịch sử rewrite (`users/{uid}/explainRewrites/{id}`):**
   - Lưu tối đa **20 bản gần nhất** (server tự xóa bản cũ nhất khi vượt quá 20 ngay sau mỗi lần ghi, chỉ lưu khi đã qua `findInternalData`).
   - Chỉ lưu phần kết quả (`oneLineLead`, `rewrite`, `jargonLeaks`, `audienceWorries`, `missing`, `audience`, `channel`, `createdAt`), **không** lưu bản nháp thô (`draft`) (chốt A, 2026-12-02).

### 3.2. Schema & Prompt (`navi/functions/src/explain.ts`)

```ts
export type ExplainRewriteResult = {
  oneLineLead: string;
  rewrite: string;
  jargonLeaks: { term: string; why: string; swap: string }[];
  audienceWorries: string[];
  missing: string[];
};
```
- Model: `GEMINI_MODEL_FINISH` (`gemini-4-carbon`, thinking `low`).
- Prompt mở đầu bằng `PLAIN_ENGLISH` + `SAFE_DATA`, nêu rõ định nghĩa 4 `ExplainAudience` và quy tắc từng kênh.

---

## 4. Phase 3 (P3): Luyện tập trong `navi` - Tận dụng lại `drill` engine

Sau khi rà soát kiến trúc hiện tại (`navi/functions/src/drills.ts`, `drill/catalog.ts`, `Debrief.tsx`, `mistakes`), việc tự dựng thêm 3 Cloud Functions + `explainKeys` + state machine riêng sẽ trùng lặp gần như hoàn toàn với `drill` engine sẵn có.

### Kiến trúc khuyến nghị: Tái sử dụng `drill` engine cho `/explain/` Practice

Thay vì viết engine mới, thêm **2 drill type** vào `functions/src/drill/catalog.ts` và `src/lib/drills.ts` (nhóm `'comms'`):
1. **`explain-translate` (`comms`):** AI đưa 1 tình huống DevOps (alert, PR, RCA, hoặc lấy từ một bài `incident`/`war-room` đã làm) và chỉ định 1 trong 4 `ExplainAudience` + kênh (`slack`/`email`/`call-script`). Các vòng hỏi cách mở đầu bằng impact, đổi jargon sang ngôn ngữ đời thường, và chốt bước tiếp theo.
2. **`explain-pushback` (`comms`):** Vòng 1 viết giải thích ban đầu cho 1 `ExplainAudience`; các vòng sau nhân vật đó hỏi xoáy dưới áp lực (Banker hỏi an toàn tiền, PM xin bỏ qua CR, QE nghi lỗi hạ tầng, Auditor đòi bằng chứng kiểm soát).

**Lợi ích trực tiếp:**
- Tận dụng 100% `drillStart`, `drillAnswer`, `drillFinish`, `drillKeys` (hidden truth/rubric đã bị khóa read/write trên client), `drop` flow, `Debrief` 2 cột (`your path` vs `senior path`), và `mistakes` -> `/review/` (không phá bất kỳ assumption nào của `Review.tsx` hay `pillarIds`).
- Tab `practice` trên `/explain/` chỉ là một **launcher gọn** (chọn `explain-translate` hoặc `explain-pushback`, chọn `audience` muốn tập trung, chọn từ `recent incident` hoặc random -> gọi `startDrill` rồi mở `/drill/play/?id=...`).
- Mở rộng nhỏ trên `startDrill` (`StartInput` trong `drills.ts`): thêm tùy chọn `audience?: ExplainAudience` và `fromDrillId?: string` (đọc dưới đúng `users/{uid}/drills/{fromDrillId}` của người gọi), đưa vào prompt của `explain-translate` / `explain-pushback`.

*(Ghi chú: Nếu chủ app vẫn muốn tách riêng tab Practice độc lập khỏi `/drill/` với 4 tiêu chí chấm riêng `impactFirst | jargonControl | audienceFit | clearNextStep` và đánh dấu `jargonLeaks` trực tiếp trong Debrief, thì bắt buộc phải dùng Firestore transaction cho `explainPracticeTurn`/`Finish`, chặn `round <= 3` và `status === 'active'`, ghi `mistakes` bằng ID cố định `explain:<id>:0` để idempotent, và tách riêng collection `explainPractices` + `explainKeys`. Tuy nhiên phương án gộp vào `drill` engine gọn, ít bug và dễ bảo trì hơn nhiều.)*

### Ghi chú khi làm P3 (2026-12-02)

- `audience` lưu trong `drillKeys/{id}` (client không đọc được, không cần đổi rules `validDrill`). Redo, các vòng sau và bước chấm đều đọc lại reader từ đó.
- 2 drill `explain-*` **không** vào drill hằng ngày (`daily: false` trong `src/lib/drills.ts`): nhóm comms có 7 loại sẽ trùng chu kỳ Chủ nhật và làm `three-audiences` không bao giờ ra nữa. Bắt đầu từ tab `practice` hoặc trang drill.
- `fromDrillId` chỉ nhận drill `done` của chính người gọi và không phải drill `explain-*`.
- `catalog.ts` tách phần comms/business/writing sang `drill/catalog-talk.ts` để giữ file dưới 500 dòng.

### Ghi nhận hoạt động trên Today & Heatmap

- Khi dùng lại `drill` engine: hoàn thành bài drill đã tự ghi `drillId` vào `days/{today}` và hiện trên heatmap của `Map` mà không tự động tăng level của technical skills (Invariant #3). Không dùng nhầm `bumpDayReviews` (vì `bumpDayReviews` dùng để đếm số lượt ôn thẻ Leitner).

---

## 5. Phase 4 (P4): Luyện nói trong `noda` Talk + Cầu nối `navi -> noda`

### 5.1. 4 Preset mới trong `noda` (`noda/src/lib/talk/presets.ts`)

Kiểm tra thực tế: `noda/functions/src/lib/talkTurn.ts:63` đã có sẵn `"explain-pm": "bluf"` trong `FRAME_BY_PRESET`, nhưng `noda/src/lib/talk/presets.ts` **chưa** có preset nào bắt đầu bằng `explain-`. Vậy bổ sung đủ 4 preset mới vào cuối nhóm `'Work'` (không bị trùng ID):

| Preset ID | Title | Description |
|---|---|---|
| `explain-dev-qe` | `Explain infra to Dev & QE` | `Explain an infra, CI or AWS issue to app devs or QE clearly without deep ops jargon.` |
| `explain-pm` | `Explain risks and delays to PM` | `Give a PM timeline impact, options and next update without getting lost in tech details.` |
| `explain-business` | `Explain an outage to Business & Ops` | `Tell bankers, ops or business leads what happened to customers, money and next steps.` |
| `explain-exec-audit` | `Explain a change or risk to Managers` | `Present blast radius, safety controls and rollback plans calmly to leads or auditors.` |

### 5.2. Chuyên biệt hóa prompt & kiểm tra bảo mật trong `noda`

- **`noda/functions/src/lib/talkTopic.ts`:**
  - Khi `presetId?.startsWith('explain-')`, hướng dẫn model tạo `persona` đúng vai ngoài DevOps (QE Lead, Backend Dev, Project Manager, Payment Operations Lead, Engineering Manager / Compliance Officer).
  - Các `scenarios` phải chứa `facts` mang tính kỹ thuật thuần (ví dụ: `"DB pool hit 100/100 after deploy v42"`, `"No duplicate charges; 3% checkout requests timed out"`, `"Rollback takes 4 min"`) để người học tự luyện **chuyển sang tiếng Anh bình dân** khi nói.
  - Persona có `style` tự nhiên: biết ngắt lời nếu người nói dùng nhiều jargon (`"Hold on, in plain English, are customer payments failing right now?"`).
  - **Guard trên server:** hiện tại `noda` **chưa** có bộ lọc dữ liệu nội bộ nào. Bổ sung `findInternalData(notes)` (cùng rule PAN/Luhn, 10+ digits, phone, IP, ARN, key, host, email) trong `talkTopic` (client trước khi gọi + server trước khi gọi Gemini / lưu Firestore).
- **`noda/functions/src/lib/talkTurn.ts`:**
  - Cập nhật `FRAME_BY_PRESET` bổ sung `'explain-dev-qe': 'bluf'`, `'explain-business': 'bluf'`, `'explain-exec-audit': 'bluf'` (cùng với `'explain-pm': 'bluf'` đang có).
  - Khi `presetId?.startsWith('explain-')`, bổ sung vào prompt review: kiểm tra thêm (1) câu đầu có nêu tác động/kết luận cho đúng `persona.role` không, và (2) có lọt thuật ngữ hạ tầng mà `persona.role` không hiểu không (ghi vào `fixes` loại `'word'` hoặc `'tone'`, và nhận xét trong `review.structure`).

### 5.3. Cầu nối an toàn `navi -> noda` (dùng URL fragment `#`, không query string)

1. **Không dùng query string (`?`) cho draft text** để tránh text công việc rơi vào server access log hoặc `Referer` header. Dùng **URL fragment (`#`)**:
   - Từ Playbook / Audience Lens: `https://noda.kyphan38.com/talk/#preset=explain-business`
   - Từ Rewrite / Practice: `https://noda.kyphan38.com/talk/#draftTitle=<enc>&draftNotes=<enc>`
     - Draft luôn phải qua `findInternalData` trước khi tạo link.
     - Kiểm tra chiều dài **sau khi `encodeURIComponent`**: tổng độ dài URL giữ <= 2.000 ký tự (cắt `draftNotes` trước khi encode sao cho bản encoded luôn vừa).
2. **Xử lý ở `noda/src/components/talk/TalkView.tsx` (kể cả khi chưa đăng nhập hoặc dùng iOS PWA):**
   - Trong `useEffect` (hoặc ở root auth gate trước khi redirect sign-in), đọc `window.location.hash`; nếu có `preset` hoặc `draftTitle`/`draftNotes`, lưu tạm vào `sessionStorage` (`noda.talk.pendingPrefill`) và xóa ngay `window.location.hash` bằng `window.history.replaceState`.
   - Sau khi đăng nhập xong và `TalkView` mount: đọc `sessionStorage`, xóa key đó, rồi:
     - Nếu là `preset` hợp lệ: chuyển `section = 'topics'`, `tab = 'Work'`, highlight dòng preset tương ứng để user chạm mở (không tự gọi `talkTopic`).
     - Nếu là `draftTitle` / `draftNotes`: chạy lại `findInternalData` trong `noda` trước khi pre-fill vào `NewTopicForm` (`notesKind` giữ nguyên `'context'` sẵn có, không cần đổi schema `NOTES_KINDS`). Nếu phát hiện dữ liệu nhạy cảm từ một link tự chế, hiện cảnh báo và khóa nút **Make topic**.
   - **Fallback cho iOS PWA:** trên iPhone, bấm link sang app khác sẽ mở Safari thay vì PWA `noda` đã cài (khác session đăng nhập). Do đó cạnh nút `speak in noda ›` ở `navi` luôn đặt sẵn nút `copy for meeting` để dán nhanh nếu muốn dùng trực tiếp trong PWA `noda`.

---

### Ghi chú khi làm P4 (2026-12-02)

- `noda`: 4 preset `explain-*` ở nhóm Work. `findInternalData` chép từ navi sang `functions/src/lib/internalData.ts` và `src/lib/talk/internal-data.ts`, dùng chung fixture (copy y nguyên). Test chỉ so 2 bản trong noda; khi sửa guard phải sửa cả 4 bản và 2 fixture.
- Server chặn dữ liệu nội bộ ở title, details và notes của mọi topic. Notes của topic `lesson` (transcript clip công khai) không bị chặn.
- Rule email đổi: phần cuối domain phải là chữ, để `next@16.0.1` không bị coi là email (cả navi và noda).
- Link `#preset=` đánh dấu đúng dòng và mở đúng nhóm. `#draftTitle/draftNotes` điền sẵn form, form chặn nút Make topic nếu có dữ liệu nội bộ. `?topic=` thắng prefill. Dán link vào tab Talk đang mở: không reload; nếu đang mở một topic thì prefill chờ tới lần mở Talk sau.
- navi: `speak in noda ›` ở lens (preset) và dưới kết quả rewrite (draft). Practice tab không có link vì drill chạy ở `/drill/play/`.
- Eval: 4 task `talk-topic:explain-*` + 1 `talk-turn:explain-pm` (audio làm bằng `say` của macOS). Lần đầu talk-turn mất 48s (giới hạn thật 45s), các lần sau 15-23s.

---

## 6. Mô hình dữ liệu & Firestore Rules (`navi`)

### 6.1. Types mới trong `navi/src/types/explain.ts`

```ts
export type ExplainAudience = 'dev-qe' | 'pm' | 'business' | 'exec-audit';
export type ExplainChannel = 'slack' | 'email' | 'call-script' | 'cr-risk';
export type AnalogyCategory = 'payments' | 'network-tls' | 'k8s-compute' | 'data-cache' | 'delivery-security';

export type PersonalAnalogy = {
  id: string; // doc id only, not stored in fields
  term: string;
  category: AnalogyCategory;
  plain: string;
  analogy: string;
  createdAt: number;
  updatedAt: number;
};

export type ExplainRewriteDoc = {
  id: string;
  audience: ExplainAudience;
  channel: ExplainChannel;
  oneLineLead: string;
  rewrite: string;
  jargonLeaks: { term: string; why: string; swap: string }[];
  audienceWorries: string[];
  missing: string[];
  createdAt: number;
};
```

### 6.2. Firestore Collections & Rules (`navi/firestore.rules.template`)

Tách riêng collection `explainRewrites` (không gộp `kind` vào một collection để tránh cần composite index và rule rẽ nhánh):
- `users/{uid}/analogies/{id}`:
  - `allow read, delete: if isOwner(uid);`
  - `allow create: if isOwner(uid) && validAnalogy(request.resource.data);`
  - `allow update: if isOwner(uid) && validAnalogy(request.resource.data) && request.resource.data.createdAt == resource.data.createdAt;`
  - `validAnalogy`: check exact keys (`term`, `category`, `plain`, `analogy`, `createdAt`, `updatedAt`), `category in ['payments','network-tls','k8s-compute','data-cache','delivery-security']`, giới hạn độ dài (`term <= 120`, `plain <= 300`, `analogy <= 500`), `stamps(d)`.
- `users/{uid}/explainRewrites/{id}`:
  - `allow read, delete: if isOwner(uid);`
  - `allow create, update: if false;` (chỉ Cloud Functions ghi qua Admin SDK; function tự xóa các doc cũ nhất vượt quá 20 bản sau mỗi lần ghi).

---

## 7. Cloud Functions, AI Model Tiers, Cost & `ai-evals`

### 7.1. Cloud Functions mới / cập nhật

| App & Function | Phase | Model & Thinking | Mục đích |
|---|---|---|---|
| `navi`: `explainRewrite` | P2 | `GEMINI_MODEL_FINISH` (`gemini-4-carbon`, `low`) | Phân tích draft, bắt jargon leak theo audience, viết lại + câu hỏi người nghe sẽ lo + trim lịch sử > 20 |
| `navi`: `drillStart` / `drillAnswer` / `drillFinish` (mở rộng cho `explain-translate`, `explain-pushback`) | P3 | `START/FINISH`: `gemini-4-carbon` `low`; `ANSWER`: `gemini-3.8-flash` `low` | Chạy 2 drill mới cho non-DevOps communication, nhận thêm `audience` và `fromDrillId` (chỉ đọc dưới `users/{uid}/drills/`) |
| `noda`: `talkTopic` / `talkTurn` (cập nhật) | P4 | Theo config sẵn của `noda` | Hỗ trợ 4 preset `explain-*`, thêm `findInternalData` guard trước khi gọi AI |

Mọi hàm đều log chi phí vào `aiUsage/{YYYY-MM}` qua wrapper có sẵn (`ask()` ở `navi`), hỗ trợ `NAVI_FAKE_AI=1` trên emulator.

### 7.2. Đồng bộ `upkeep/ai-evals` (bắt buộc theo `AGENTS.md`)

- **P2 (`upkeep/ai-evals/tasks/navi.ts`):** thêm `explain-rewrite` với 2 case kiểm tra **độ chính xác bắt jargon**:
  - `business`: draft chứa `pod`, `rollback`, `connection pool` -> phải bắt đủ vào `jargonLeaks`, câu đầu nêu tác động khách hàng/tiền.
  - `dev-qe`: draft chứa `API`, `test`, `staging` -> không được bắt nhầm thành jargon, chỉ bắt sâu infra (`NAT gateway`, `IAM role`, `TLS cert`).
- **P3 (`upkeep/ai-evals/tasks/navi.ts`):** thêm `drill-start:explain-pushback`, `drill-round:explain-pushback`, `drill-finish:explain-translate`.
- **P4 (`upkeep/ai-evals/tasks/noda.ts`):** thêm eval tasks cho cả 4 preset mới (`explain-dev-qe`, `explain-pm`, `explain-business`, `explain-exec-audit`) kiểm tra `talkTopic` tạo đúng persona ngoài DevOps và `talkTurn` bắt lỗi BLUF / jargon leak.

---

## 8. Thiết kế UI & Phân rã file (tuân thủ `DESIGN.md` và `< 500` dòng)

### 8.1. Layout trên `navi` (`/explain/`)

- Đặt trong `<main className="column">` (40rem cạnh rail trái trên desktop, 20px padding trên phone).
- `PageHead` title `explain`, bên dưới là 3 tab chữ đơn giản lưu trên URL hash (`#tab=playbook`, `#tab=rewrite`, `#tab=practice`): `playbook · rewrite · practice` (ink `font-medium` cho tab đang chọn, faint cho tab khác, không viền hộp, không gạch chân).
- **Playbook tab:** bộ lọc audience (`all · dev/qe · pm · business · exec/audit`) dạng word-buttons wrap gọn, 3 phần rõ ràng bằng khoảng trắng + tiêu đề mono nhỏ (`frames`, `analogy bank`, `5-second check`), không card lồng card. Nút `copy` chữ nhỏ hiện khi hover (và luôn hiện mờ trên touch `[@media(hover:none)]:opacity-100`).
- **Rewrite tab:** 2 hàng chọn compact (Audience, Channel) -> 1 textarea lớn (nhớ nháp trong `sessionStorage`) -> 1 nút tô đậm duy nhất `check draft`. Kết quả đặt bên dưới với đường kẻ mảnh, `jargonLeaks` nhấn bằng `bg-wash` + `font-medium`.
- **Practice tab:** launcher gọn chọn `explain-translate` hoặc `explain-pushback`, chọn `audience`, tùy chọn `from recent incident` -> bấm bắt đầu để vào màn `/drill/play/?id=...` sẵn có.
- Kiểm tra tràn ngang ở `360px` và `390px` cho mọi tab theo `DESIGN.md` ("No sideways drag").

### 8.2. Cấu trúc file dự kiến (mỗi file < 300 dòng)

**Trong `navi`:**
- `src/app/(main)/explain/page.tsx`
- `src/types/explain.ts`
- `src/lib/explain-playbook.ts` (6 frames, 4 audience lenses, ~30 curated analogies, checklist - pure, unit test)
- `src/lib/internal-data.ts` (mở rộng PAN/Luhn, 10+ digits, phone)
- `src/lib/repo-explain.ts` (Firestore listeners/mutations cho `analogies` và `explainRewrites`)
- `src/lib/ai.ts` (thêm wrapper `explainRewrite` và tham số `audience`/`fromDrillId` cho `drillStart`)
- `src/lib/nav.ts` & `src/lib/drills.ts`
- `src/app/(main)/guide/page.tsx`
- `src/components/explain/{ExplainView,PlaybookTab,AnalogyBank,RewriteTab,PracticeTab}.tsx`
- `functions/src/internalData.ts` (shared guard cho `senior.ts`, `explainFns.ts`, `drills.ts`)
- `functions/src/explain.ts` & `functions/src/explainFns.ts` (pure rewrite logic + callable)
- `functions/src/drill/catalog.ts` & `functions/src/drill/prompts.ts` & `functions/src/drills.ts` (thêm `explain-translate`, `explain-pushback`)

**Trong `noda`:**
- `src/lib/talk/presets.ts`
- `src/lib/talk/internal-data.ts` & `functions/src/lib/internalData.ts` (guard dữ liệu nội bộ, đồng bộ fixture test)
- `src/components/talk/TalkView.tsx` (đọc `#preset=` / `#draftTitle=&draftNotes=` qua fragment + `sessionStorage` qua bước đăng nhập + guard)
- `functions/src/lib/talkTopic.ts` & `functions/src/lib/talkTurn.ts` (prompt & `FRAME_BY_PRESET` cho 4 preset `explain-*` + check guard server)
- `src/app/guide/page.tsx`

---

## 9. Lộ trình triển khai từng Phase & Kiểm thử

| Phase | Phạm vi | Tiêu chí xong & Kiểm thử |
|---|---|---|
| **P1** | Playbook tĩnh trong `navi` (`frames`, `audience lens`, `analogy bank`, `5-second check`, personal analogies + rules) | Unit test `explain-playbook.ts`, `nav.ts`; **bắt buộc** emulator test `firestore.rules` cho `analogies` (chặn sai category, sửa `createdAt`, quá độ dài); `npm run check` pass; kiểm tra 360px/390px; cập nhật `guide/page.tsx`. |
| **P2** | `explainRewrite` + Jargon Leak Detector + mở rộng `findInternalData` (PAN/Luhn, 10+ digits, phone) | Unit test `explain.ts` + test parity `findInternalData` qua cùng fixture; test trimming 20 doc cũ trong `explainRewrites`; chạy emulator với `NAVI_FAKE_AI=1`; thêm `explain-rewrite` vào `ai-evals`; `npm run check` pass. |
| **P3** | Thêm `explain-translate` & `explain-pushback` vào `drill` engine + launcher ở tab `practice` + hỗ trợ `fromDrillId` | Unit test `catalog.ts`, `drills.ts`, `prompts.ts` (kiểm tra `fromDrillId` chỉ đọc dưới `users/{uid}/drills/`); chạy emulator test; thêm eval tasks vào `ai-evals`; `npm run check` pass. |
| **P4** | 4 preset `explain-*` + prompt tuning + `findInternalData` trong `noda` + handoff fragment `#` an toàn từ `navi` | Unit test `presets.ts`, `talkTopic.ts`, `talkTurn.ts`, test `TalkView` chặn link có IP/số thẻ trước **Make topic**, test `sessionStorage` giữ prefill qua sign-in; cập nhật guide của `navi` & `noda`; `ws check navi noda` pass; thêm 4 eval tasks vào `ai-evals/tasks/noda.ts`. |
