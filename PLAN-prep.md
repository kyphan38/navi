# navi - Interview prep end to end (PLAN-prep)

Tạo 2026-12-05, sửa sau review chéo bởi AGY design-reviewer (Gemini 4 Neon High, 3 vòng, kết quả: approve). Sau đó thêm góp ý của chủ app ngày 2026-12-05 (mục 11).
**Bản thiết kế, chưa code.** Chủ app duyệt các quyết định ở mục 0 trước.
Đọc trước: `../AGENTS.md` (không em dash, file < 500 dòng, tiếng Anh trong code/UI/prompt), `../DESIGN.md`,
`PLAN-navi.md` (bất biến mục 1, tiếng Anh đơn giản mục 4).

Nguồn nội dung (chỉ nằm trên máy): `~/ws/cv/devops.tex`, `~/ws/cv/Chuẩn bị phỏng vấn SRE – Internal Transfer NAB.md`,
`~/ws/cv/Chuẩn bị phỏng vấn DevOps – Ngoài công ty.md`, `~/ws/cv/cv-review-handoff.md`.

---

## 0. Mục tiêu và quyết định cần chủ app chốt

**Mục tiêu:** trong ~1 tháng, luyện phỏng vấn internal transfer sang SRE ở NAB (70%) và DevOps ngoài (30%)
bằng giọng nói: hỏi, trả lời, bị hỏi đào sâu, nhận review, nói lại, tranh luận, ôn lại. **Luyện được từ ngày 3-4.**

**Vì sao trong navi:** navi đã có mock interview V1, STAR stories, guard dữ liệu nội bộ, AI qua Functions (`runTrackedJob`),
trang `practice`, Today. noda đã có ghi âm (`useVoiceRecorder`), gửi audio cho Gemini, đếm WPM và từ đệm. Copy, không viết lại.

| # | Quyết định | Đề xuất |
|---|---|---|
| D1 | **Ranh giới dữ liệu** | Hai ranh giới: Firestore và Gemini. Chỉ **mức CV** và **fact ranh giới đã làm sạch** được rời máy (ví dụ "No production K8s", "Production Support owns on-call", "TVT is run by hand"). Notes nội bộ (tên vendor, NLB/AZ, số tiền, chi tiết sự cố) **không bao giờ** lên Firestore hay Gemini: chúng ở lại `~/ws/cv`. Bất biến #6 sửa thành "chỉ mức CV". |
| D2 | **Giọng nói** (chốt 2026-12-05) | Chủ app **chấp nhận rủi ro** gửi audio cho Gemini: ghi âm là cách trả lời chính từ P2. P1 dùng macOS Dictation vào ô chữ (chữ được quét bằng `findInternalData` + blocklist trước khi gửi). Transcript và chữ Dictation luôn sửa được trước khi review. Không làm Whisper local (mục 11). |
| D3 | **Ngôn ngữ** (chốt 2026-12-05) | **100% tiếng Anh**: câu hỏi, câu trả lời, review (tiếng Anh đơn giản, giữ `PLAIN_ENGLISH`). WPM và từ đệm tính cho mọi câu. Bỏ field `lang`. |
| D4 | **Ôn lại** | Hàng đợi có hạn chót thay cho Leitner 5 box: ưu tiên `○` và `◐`, chia 70/30 theo bộ, khoảng cách không vượt quá nửa số ngày còn lại. Anki chỉ cho fact ngắn, nhập ngày 1 bằng skill `/anki-import`. |
| D6 | **Transcript trên Firestore** | Mặc định: lưu (project cá nhân, rules chỉ chủ app, đã quét). Transcript là mức CV, mô tả quy trình chứ không có tên nội bộ. Chủ app có thể đổi sang "chỉ lưu trên máy, Firestore chỉ giữ mark và lịch". |
| D5 | **Phạm vi** | Cắt khỏi P1/P2: parser LaTeX/Markdown, màn duyệt đề xuất CV, xuất Anki trong app. Thay bằng file seed JSON tạo ngoài app (mục 2). Kiểm tra trung thực và đào sâu đưa lên P1. |

---

## 1. Trả lời các câu hỏi của chủ app

**CV đổi thì câu hỏi đổi thế nào?** Câu hỏi đến từ một file seed (`prep-seed.json`), tạo lại mỗi khi CV đổi (mục 2).
Mỗi câu gắn `cvRef` (id bullet) và `cvHash` (hash chữ của bullet). Nhập seed mới thì app so sánh (`prepDiff`, hàm thuần có test):
bullet giữ nguyên thì câu giữ nguyên; bullet sửa thì câu thành `stale` (hiện nhãn, chủ app sửa hoặc nhận câu mới từ seed);
bullet bị xoá thì câu `retired`; bullet mới thì câu mới vào hàng `○`. Lịch sử lần thử luôn giữ, không tự xoá.

**Mỗi câu sâu tới đâu?** Mỗi nhóm có `depthMax` và `timeSec` riêng (mục 4). Thang đào sâu: L1 *cái gì / kết quả*,
L2 *làm thế nào / vì sao*, L3 *đánh đổi, lỗi, câu hỏi hoài nghi* ("How do you prove TVT lowered risk?").
Đủ sâu khi: đủ checklist và qua một câu L3; hoặc chạm `depthMax`; hoặc nói thật "chưa làm" + nêu cách tiếp cận
(luật **gap-bridge**: trả lời như vậy vẫn được `ready`).

**Muốn nói lại?** `again` tạo lần thử mới. Review so với lần trước (`improved`, `stillMissing`). Lần tốt nhất có thể `pin`
thành **từ khoá** (tối đa 6 cụm, mỗi cụm tối đa 4 từ), không phải câu văn, để không học thuộc.

**Biết người hỏi muốn gì?** Mỗi câu có `intent`, `goodSignals`, `redFlags`, `checklist`, story nên dùng. Ẩn khi đang trả lời
(như buổi thật), hiện sau khi trả lời hoặc khi bấm `why asked`.

**Tranh luận?** `push back`: nói/viết bối cảnh. Luật cứng chống "chiều người dùng" (mục 6): bối cảnh mâu thuẫn với fact thì
**không** được nhận; nhận hay không thì coach **luôn** nêu một câu người phỏng vấn có thể hỏi vặn lại. Mục đích là luyện bảo vệ
quan điểm, không phải để được nói "bạn đúng". Bối cảnh được nhận thì lưu vào `context` (quét trước khi lưu). Fact mới thì coach
đề nghị, chủ app tự thêm vào seed ở máy.

**Thứ tự?** **Flow** (như người phỏng vấn đọc CV từ trên xuống: mở đầu, summary, dòng dự án, từng bullet NAB, Bosch, skills,
học vấn, động lực, câu hỏi hỏi lại), **Topic**, **Today** (hàng đợi mục 5).

**Dấu tick?** Ký hiệu mono: `○` chưa luyện, `◌` chưa đạt, `◐` gần đạt, `●` sẵn sàng. Không điểm, không streak (bất biến #4).
`●` chỉ đạt khi trả lời **nguội**: lần thử đầu của câu trong ngày, chưa mở intent / review / từ khoá của câu đó trong ngày (mục 4).

---

## 2. File seed (thay cho parser trong app)

`~/ws/cv/prep-seed.json`, tạo bằng một phiên Claude (hoặc skill sau này) đọc các file trong `~/ws/cv`. Chủ app xem lại rồi nhập
bằng nút chọn file trong trang `prep` (đọc trên máy, không cần server). Seed **chỉ chứa mức CV + fact ranh giới** (D1):

```jsonc
{
  "version": "2026-12-05",
  "cv": [{ "id": "nab-tvt", "section": "nab", "text": "Built a TVT ...", "hash": "..." }],
  "facts": ["TVT is run by hand after deploy, not an automated gate", "No production Kubernetes", "..."],
  "blocklist": ["<vendor name>", "..."],        // từ cấm thêm của bộ, quét ở máy
  "sets": [{ "id": "nab-sre", "title": "...", "target": "internal", "persona": "...", "interviewDate": null }],
  "questions": [{ "id": "nab-tvt-1", "set": "nab-sre", "flow": "cv", "cvRef": "nab-tvt", "text": "...", "intent": "...",
    "goodSignals": [], "redFlags": [], "checklist": [], "probes": [{ "level": 3, "text": "..." }], "stories": [] }]
}
```

**Duyệt seed là bước bắt buộc** (seed do AI sinh vẫn có thể nói quá). Trước khi nhập: chạy kiểm tra seed so với fact
(câu hỏi nào giả định điều sai, ví dụ "your automated TVT gate", thì sửa), rồi chủ app đọc. Nên `git init` thư mục `~/ws/cv`
(không push) để mỗi lần tạo lại seed có `git diff` mà duyệt. `facts` phải có **mọi con số trong CV** (40+ release, 45-60 -> 5-10 phút,
30-45 -> ~15 phút, 4-5 -> 1-2 ngày, ~25%) để review bắt được số nói sai.

Mỗi câu có `id` ổn định (slug) do seed đặt, dùng làm id doc Firestore. Nhập lại seed vì thế không tạo bản trùng:
doc đã có giữ `mark`, `tries`, `pinned`, `context`, lịch ôn; `prepDiff` chỉ đổi `status` theo `cvRef`/`cvHash` và thêm id mới.
Câu `origin = seed` có trong Firestore nhưng không còn trong seed thì `retired`. Câu `manual` và `real` không bị đụng.

`blocklist` lưu ở `localStorage` trên máy, không lên Firestore, **không bao giờ gửi cho Functions**. Câu thiếu `intent` / `probes` được AI điền **khi mở lần đầu**
(lười, từng câu), không gọi một lần cho cả bộ.

---

## 3. Mô hình dữ liệu

Tất cả dưới `users/{uid}/`. `prepAttempts` chỉ Functions ghi.

```ts
// src/types/prep.ts
type Flow = 'opening' | 'cv' | 'mindset' | 'sre-core' | 'scenario' | 'behavioral' | 'motivation' | 'reverse';

// users/{uid}/prep/source  (một doc chung cho mọi bộ)
type PrepSource = { version: string; cv: { id: string; section: string; text: string; hash: string }[];
  facts: string[]; importedAt: number };
// users/{uid}/prepSets/{setId}
type PrepSet = { title: string; target: 'internal' | 'external'; persona: string;
  interviewDate: string | null; weight: number /* 0.7 | 0.3, đổi theo ngày ở mục 5 */ };

// users/{uid}/prepQuestions/{qid}
type PrepQuestion = {
  setId: string; flow: Flow; order: number; cvRef: string | null; cvHash: string | null;
  text: string; intent: string; goodSignals: string[]; redFlags: string[]; checklist: string[];
  storyIds: string[]; probes: { level: 1 | 2 | 3; text: string }[];
  status: 'active' | 'stale' | 'retired'; origin: 'seed' | 'manual' | 'real';
  context: string; pinned: string[] | null;          // từ khoá, không phải câu
  revealedDay: string | null;                         // ngày đã mở intent / review / từ khoá
  studyNote: string | null; studiedAt: number | null; // khi thiếu kiến thức (mục 6)
  mark: 'none' | 'not-yet' | 'almost' | 'ready'; tries: number; lastAt: number | null;
  nextAt: number | null; lastReadyDay: string | null; readyStep: 0 | 1 | 2;  // xem mục 4
};

// users/{uid}/prepAttempts/{id}  - một câu, nhiều lượt (câu chính + các câu đào sâu)
type PrepTurn = { role: 'q' | 'probe' | 'a'; level?: 1 | 2 | 3; text: string;
  seconds?: number; wpm?: number; fillers?: number; review?: PrepReview };
type PrepReview = {
  hits: string[]; misses: string[]; intentMet: boolean; honesty: string[];
  keep: string; fix: string[];                    // tối đa 3
  improved: string[]; stillMissing: string[];     // so với lần trước, rỗng ở lần đầu
  outline: string[]; nextProbe: string | null; verdict: 'not-yet' | 'almost' | 'ready';
  gap: 'knowledge' | 'delivery' | null;           // thiếu kiến thức hay thiếu cách nói
  study: string | null;                           // khi gap = knowledge: đọc gì / lab gì
  directStart: boolean;                           // câu đầu trả lời thẳng câu hỏi chưa
  recited: boolean;                               // gần như đọc lại từ khoá đã ghim
  language: string[];                             // tối đa 2 gợi ý nói tiếng Anh rõ hơn
  cold: boolean;                                  // lần thử nguội (do Function tính, không do AI)
};
type PrepAttempt = { qid: string; setId: string; mockId: string | null; turns: PrepTurn[];
  verdict: PrepReview['verdict'] | null; debate: { by: 'me' | 'coach'; text: string }[]; createdAt: number };

// users/{uid}/prepMocks/{id}  (P2) - tách khỏi interviews V1
type PrepMock = { setId: string; attemptIds: string[]; status: 'active' | 'done';
  summary: { overall: string; practise: string[] } | null; createdAt: number };
```

Rules: client đọc và xoá `prepAttempts`, `prepMocks`; chỉ Functions ghi. Ghi âm không lưu lên cloud.

---

## 4. Luồng luyện và độ sâu theo nhóm

| Nhóm | `timeSec` | `depthMax` | Ghi chú |
|---|---|---|---|
| opening | 60 | 0 | Bản 30 giây và bản 1 phút |
| cv | 120 | 3 | Có chế độ **2 độ dài**: tiêu đề 30 giây, rồi 2 phút khi được hỏi tiếp |
| mindset, sre-core | 120 | 2 | L3 hoài nghi khi persona là cựu Google SRE |
| behavioral, motivation | 120 | 2 | STAR, gợi ý story |
| scenario | 300-600 | 4 lượt | Nhiều lượt qua lại; có link sang drill SRE sẵn có của navi |
| reverse | - | - | Không chấm. Thẻ câu hỏi hỏi lại + dấu hiệu tốt/xấu của câu trả lời |

**Một câu:** hiện câu hỏi (đọc to bằng `speechSynthesis` nếu bật), đồng hồ chạy, trả lời, review, rồi
`deeper` / `again` / `push back` / `next`. Chữ Dictation hoặc transcript luôn sửa được trước khi gửi review. `deeper` thêm lượt vào **cùng** attempt; `again` tạo attempt mới.
`depthMax` = số câu đào sâu tối đa sau câu trả lời chính (2 câu có thể chạm L3).

**Nguội và ấm:** lần thử là *nguội* khi đó là attempt đầu của câu trong ngày và `revealedDay` khác hôm nay. Verdict `ready`
ở lần thử ấm chỉ cho `mark = almost` (kèm ghi chú "đã tốt, hãy chứng minh lại khi nguội vào ngày khác"). Chỉ `ready` nguội mới
cho `●`. Mở `why asked`, xem review hay từ khoá thì ghi `revealedDay` = hôm nay.

**Mark và lịch:** `mark` đổi theo verdict mới nhất trong ngày (sau `deeper`, `again`, `push back`, `re-review` đều được),
và `nextAt` = hôm nay + khoảng của mark đó. Riêng bậc `ready` (4 rồi 7 ngày, field `readyStep`) chỉ tăng **một lần mỗi ngày**:
khi verdict là `ready` **nguội** và `lastReadyDay` khác hôm nay; lúc đó ghi `lastReadyDay` = hôm nay. Verdict `not-yet` hoặc `almost`
đặt lại `readyStep = 0`. Nhờ vậy `deeper` trong cùng ngày vẫn lên được bậc 1. Bấm `again` nhiều lần
trong một ngày vì thế không đẩy câu đi xa.

**Mock (P2):** 30-60 phút theo persona, đi theo Flow, ưu tiên câu yếu. Lưu trong `prepMocks`, mỗi câu là một `PrepAttempt`.
Review từng câu được tính ngay sau mỗi câu nhưng **ẩn** tới khi mock xong; lúc kết thúc chỉ tổng hợp `overall` + `practise`
(tránh một lần gọi quá dài). Mỗi mock có **1 câu ngoài bộ đề (curveball)**, nhắm vào phần chưa làm (K8s, on-call, SLO thật)
để luyện gap-bridge.

**Sự cố tương tác:** câu nhóm `scenario` dùng lại engine drill có sẵn của navi (`incident`, `war-room`: đáp án ẩn trong
`drillKeys`, chỉ đưa log/metric khi được hỏi, chấm triage / safety / comms). P1: nút mở drill với chủ đề của câu. P2: drill nhận
bối cảnh mức CV từ bộ prep (thêm tham số nếu `drillStart` chưa có) và kết quả drill cập nhật `mark` của câu.

---

## 5. Hàng đợi ôn (thay Leitner)

`prepQueue(questions, sets, today)` thuần, có test:
- Bỏ qua câu `flow = reverse` (không chấm) và câu `retired`.
- Thứ tự: `none` và `not-yet` trước, rồi `almost`, rồi `ready` đến hạn.
- Bỏ qua câu `gap = knowledge` chưa học (`studiedAt` rỗng): luyện nói lại không giúp; Today hiện nó ở dòng "to study".
- Chia theo `weight` của bộ, đổi theo ngày: 70/30 mặc định; 7 ngày cuối trước buổi NAB là 90/10; sau ngày phỏng vấn NAB
  thì bộ NAB dừng và bộ ngoài nhận 100% (hàng đợi không dừng).
- Khoảng cách sau verdict: not-yet 1 ngày, almost 2, ready 4 rồi 7. Không vượt `max(1, floor(daysLeft / 2))`.
- 5 ngày cuối trước buổi thật: chỉ ôn câu `cv`, `opening`, `motivation` và câu `almost`.
- Today hiện tối đa 6 câu, có nút `more`.

---

## 6. Review

Một hàm `prepAnswer` cho mọi hành động. Prompt gồm: persona, câu hỏi, intent, checklist, probes, **fact ranh giới**,
`context`, lượt trước trong attempt, và `misses` / `fix` của attempt trước (để so sánh). Luật:
- Dàn ý bằng từ đơn giản, gần lời chủ app. Không văn mẫu, không bịa số, chỉ dùng fact đã có.
- `honesty`: nói quá fact (TVT là gate tự động, đã làm K8s, SLO, on-call).
- **Gap-bridge:** nói thật chưa làm + cách tiếp cận tốt = có thể `ready`.
- **Push back:** bối cảnh mâu thuẫn với fact thì từ chối và nói rõ fact nào. Không đổi verdict chỉ vì chủ app không đồng ý; chỉ
  đổi khi bối cảnh mới làm câu trả lời đúng hơn. Luôn trả kèm một câu hỏi vặn lại có thể gặp.
- `gap`: `knowledge` khi không biết khái niệm (ví dụ burn rate alert), kèm `study`; `delivery` khi biết nhưng nói chưa tốt.
- `directStart`: câu đầu tiên có trả lời thẳng câu hỏi không. `recited`: câu trả lời gần như đọc lại từ khoá đã ghim.
- `honesty` bao gồm **số nói sai** so với `facts` (ví dụ 60 release thay vì 40+, cutover 10 phút thay vì ~15).
- `language`: tối đa 2 gợi ý nói rõ hơn bằng tiếng Anh đơn giản. Không chấm ngữ pháp từng câu.
- Persona cựu Google SRE thêm tiêu chí: hỏi lại để làm rõ trước khi trả lời, có số đo, tách rõ "em" và "team / Production Support".
- Quá `timeSec` thì ghi vào `fix`. WPM và từ đệm tính bằng code (copy `roundNumbers` của noda). `cold` do Function tính từ
  dữ liệu, không hỏi AI.

Model `gemini-3.8-flash`. Thêm task vào `upkeep/ai-evals/tasks/navi.ts` cùng change.

### Danh sách callable (navi đã có 27 function, giới hạn CPU vùng)

| Callable | Phase | Việc |
|---|---|---|
| `prepAnswer` | P1 | `answer` / `deeper` / `again` / `pushback` / `rereview` (sửa lượt cuối tại chỗ). Chữ đã được quét ở máy rồi mới gửi, Function lưu luôn. Audio (P2): xem mục 7. Qua `runTrackedJob`. |
| `prepEnrich` | P1 | Điền intent / probes cho **một** câu khi mở lần đầu. |
| `prepMock` | P2 | Bắt đầu / câu tiếp / kết thúc mock. |

---

## 7. Giọng nói (P2)

- Ghi âm: copy `noda/src/hooks/useVoiceRecorder.ts`. Kiểm tra im lặng **trên trình duyệt** (Web Audio API).
- Gửi thẳng `audio/webm` (Chrome) hoặc `audio/mp4` (Safari) cho Gemini. **Không dùng ffmpeg**. Thử cả hai định dạng một lần trước P2.
- Prompt audio có **bảng thuật ngữ** (Direct Link, TVT, SLI, SLO, IMDSv2, NAB...) và yêu cầu chép **nguyên văn**, giữ "um", "uh".
- Transcript sửa được rồi bấm `re-review` (hành động `rereview`), không cần ghi lại.
- Luồng lưu audio (blocklist không rời máy): `prepAnswer` chế độ audio trả về transcript + review **nhưng chưa lưu**.
  Máy quét transcript bằng `findInternalData` + blocklist. Sạch thì gọi `prepAnswer` hành động `save` để Function lưu lượt đó.
  Có dấu hiệu thì không lưu gì và báo chủ app (audio đã tới Gemini: rủi ro chủ app đã chấp nhận ở D2).
  Function cũng chạy `findInternalData` trước khi lưu. Lần gọi audio chưa lưu **không** đi qua `runTrackedJob`
  (hàm đó ghi `result` vào `aiJobs`); chỉ lần `save` và các lần gọi bằng chữ mới dùng `runTrackedJob`.

---

## 8. Anki

Ngày 1: tạo `~/ws/cv/prep-facts-cards.txt` (20-30 fact ngắn: số liệu, định nghĩa SLI/SLO/error budget, IMDSv2...) theo định dạng
skill `/anki-import`, deck `interview::nab-sre`. Thêm `~/ws/cv/prep-phrases-cards.txt`: 5-7 cụm tiếng Anh chính cho mỗi story
(theo quy định của navi, từ vựng tiếng Anh ôn bằng Anki, không trong app). Không làm xuất Anki trong app (để sau).

---

## 9. Các phase

**P0 (nửa ngày, ngoài app):** tạo `prep-seed.json` (có câu `scenario` thiết kế SLO cho Direct Link, nhiều lượt) và 2 file Anki
từ `~/ws/cv`; kiểm tra seed so với fact; `git init` `~/ws/cv`; chủ app duyệt seed và fact ranh giới (bắt buộc).

**P1 - luyện được (~3 ngày):** types, rules, repo; trang `prep` dưới `practice`; nhập seed + `prepDiff`; Flow / Topic / Today;
thẻ câu hỏi có intent ẩn-mở; trả lời bằng chữ (Dictation); `prepAnswer` (answer, deeper, again, pushback, rereview) với honesty,
gap-bridge, luật push back, `gap`/`study`, `directStart`, nguội/ấm; `prepEnrich`; dấu tick; `prepQueue`; nút mở drill cho câu
`scenario`; guide page.

**Trạng thái P1 (2026-12-05): xong, chưa commit, chưa deploy.** Rules + `scripts/rules-check.mjs` (pass trên emulator);
`functions/src/{prep,prepSchedule,prepFns}.ts` (`prepAnswer`, `prepEnrich`); `src/lib/{prep,prep-import,repo-prep}.ts`;
`src/components/prep/*`; trang `/prep` dưới practice; guide; 3 task ai-evals. Review chéo AGY Neon: approve.
Thêm so với plan: push back bị từ chối thì giữ review cũ và không đổi lịch; try của ngày khác bị ẩn (nút `last try`)
và không cho deeper / push back / re-review; câu `cv changed` về `active` khi trả lời lại; verdict `ready` đóng mục "to study".
Emulator cần Java 21: `JAVA_HOME=/opt/homebrew/opt/openjdk@21 npm run emu`.

**P2 - như buổi thật (~3 ngày):** ghi âm + transcript sửa được + WPM/từ đệm; nghe lại bản ghi (IndexedDB trên máy, có transcript);
đọc câu hỏi; mock (`prepMocks`) có curveball; drill sự cố nhận bối cảnh prep; chế độ 2 độ dài; `pin` từ khoá + `recited`.

**Trạng thái P2 (2026-12-05): xong, chưa commit, chưa deploy.** AGY (gemini-4-neon-high) review 3 vòng, approve.
Đã thử trên emulator với Gemini thật: ghi âm webm, gửi mp4, mock 30 phút có curveball + tóm tắt, drill từ câu scenario,
trả lời chữ sau khi sửa. Chốt theo review: bản ghi sạch thì **tự lưu ngay** (không hiện review trước khi lưu, để lần sau
không bị tính là lạnh); có từ bị chặn thì dừng, sửa và gửi dạng chữ. Từ khoá ghim ẩn sau nút `keywords`, mở là đặt
`revealedDay`. Drill xong cũng đặt `revealedDay`. Chưa thử end-to-end: `drillFinish` cập nhật mark.
Function mới: `prepMockStart`, `prepMockFinish` (thay cho `prepMock` ở mục 6). Server quét `findInternalData` cả review.

**Việc thêm cho P3:** nút retire cho câu `manual` (curveball sẽ dồn lại sau nhiều lần mock).

P1 + P2 đã commit (navi `4142a39`, upkeep `c020c90`), chưa push, chưa deploy.

**Trạng thái P3 (2026-12-05): xong, chưa commit, chưa deploy.** Tab `day`: bảng sẵn sàng theo nhóm, khởi động 15 phút
(chỉ câu đã luyện, đọc to + đồng hồ, không gọi AI, không lưu), cheat sheet in được (chỉ phần sheet được in, token màu
luôn sáng khi in), ghi câu hỏi thật (`origin: 'real'`, quét blocklist trên máy trước khi ghi). Nút `retire` cho câu không
phải seed. Mở cheat sheet = đặt `revealedDay` cho các câu có từ khoá (giống nút `keywords`). Logic thuần ở
`src/lib/prep-day.ts` (Hydrogen viết, Claude review). AGY (gemini-4-neon-medium) review 2 vòng, approve.
Chưa kiểm tra bằng mắt bản in thật.

**P3 (trước ngày phỏng vấn):** cheat sheet in được + bài khởi động 15 phút sáng ngày phỏng vấn (giới thiệu 1 phút,
3 story, 2 câu hỏi hỏi lại, đọc cheat sheet, không câu mới); ghi câu hỏi thật sau buổi phỏng vấn (`origin: 'real'`); bảng sẵn sàng theo nhóm.

Mỗi phase: `npm run check`, test thuần (`prepDiff`, `prepQueue`, thứ tự Flow, quét blocklist), emulator cho rules,
review chéo (rules + Functions + > 4 file).

---

**Deploy P1-P3 (2026-12-05): xong hết.** Rules + web + 31 Function. Lúc đầu 11 Function hết quota CPU Cloud Run vùng
(31 x 1 vCPU, rollout tính cả bản cũ và mới). Sửa: `LIGHT` (`cpu: 'gcf_gen1'`, `concurrency: 1`, ~0.33 vCPU) cho 3 job
hẹn giờ + bragDoc, roleNeeds, courseSplit, storyDraft, drillFromAsk, drillFromPostmortem, rồi deploy từng cái một.
Deploy cả 31 cùng lúc vẫn có thể chạm quota: khi lỗi, deploy lại từng Function hỏng.

## 9b. P4 - Gói theo JD (target pack) - THIẾT KẾ, chưa làm

### Mục tiêu

Giữ 2 chế độ: **internal transfer** (ưu tiên, ~70%) và **công ty ngoài** (Tyme, Orange Logic... từ linkedin-radar,
mức >= NAB). Khi rảnh: luyện theo **JD thật** của công ty định apply, để trước buổi phỏng vấn biết rõ yêu cầu nào
đã sẵn sàng, thiếu gì, câu nào dễ bị hỏi.

### Hiện trạng có sẵn (không làm lại)

- 2 bộ gốc: `nab-sre` (internal), `external-devops` (ngoài chung). `setWeights` chia 70/30, tuần cuối 90/10.
- linkedin-radar (`~/ws/tools/linkedin-radar/data/radar.db`): `jobs.description` (JD đầy đủ), `job_evals`
  (`fit_bucket`, `agent_summary`, `interview_focus`, `red_flags_json`), `company_evals` (`vs_nab`, `summary`,
  `culture_note`). Hiện có 9 job apply_now, 12 stretch. Theo dõi đơn ứng tuyển ở radar (`user_status`), không ở navi.
- `planImport` coi file seed là toàn bộ: câu seed không có trong file bị retire. Nên gói **gộp vào `prep-seed.json`**.

### Quyết định (sau review AGY 2026-12-05)

| # | Quyết định | Lý do |
|---|---|---|
| T1 | Gói tạo **ngoài app** (Claude Code đọc radar.db + `~/ws/cv`), giống P0. `prep-seed.json` thành **file sinh ra** từ `build-seed` (phần gốc + các gói), không sửa tay | Giữ D1/D5; Claude có ngữ cảnh CV để kiểm tra trung thực; không thêm Function |
| T2 | Chỉ tạo gói khi **quyết định apply**. Chỉ **1 gói `active`** trong Today cùng lúc; gói khác `paused` | 30% phần ngoài = ~2 câu/ngày: đủ đưa 1 gói lên `●` trong ~2 tuần, không đủ cho 3 gói |
| T3 | Gói **tự đủ** (~12-15 câu): có câu `opening` riêng (pitch 60 s cho công ty đó) và chỉ 2-3 góc CV/behavioral cần đóng khung theo công ty. **Không** kế thừa `base` | `base` phá giả định `q.setId` trong `prepCore` (persona, interviewDate), `prepMockStart`, `prepQueue`. Câu chung vẫn luyện ở `external-devops` |
| T4 | `jd.must[]` (chỉ must-have, bỏ `nice`) giữ `qids: string[]`, trỏ được tới câu của gói **hoặc** câu của bộ gốc (chỉ đọc mark). Câu hỏi không có `reqRefs` | Bảng phủ JD đọc mark của câu chung mà không buộc bộ gốc vào gói tạm |
| T5 | `status` (`active` / `paused` / `closed`) do **app** giữ (như `interviewDate`): `applyImport` không ghi đè. Bộ có trong Firestore mà không còn trong file seed → `closed` (không xoá, giữ lịch sử mock). Bộ `closed`: mọi câu (cả `manual`, `real`) ra khỏi hàng đợi, set switcher, `setWeights` | Một nguồn sự thật; tránh bộ "ma" và câu curveball/real còn sót |
| T6 | Không gieo sẵn `studyNote` cho câu gap-bridge. Gợi ý học đặt ở `jd.must[].study` (hiện trên bảng phủ JD). `studyNote` chỉ do review đặt khi `gap: knowledge` thật | Gap-bridge nói thật + cách tiếp cận vẫn có thể `ready` (mục 1, 6); không chặn luyện |
| T7 | Câu `scenario` có thể có `drillType` (một `DrillType` có sẵn: `incident`, `cost`, `tradeoff`, `security-review`, `failure-mode`, `capacity`, `war-room`, `logs`; mặc định `incident`) | Vòng tech ngoài thử tay nghề (FinOps, Terraform, trade-off): dùng lại engine drill, 0 Function mới |

### Luồng

1. **Chọn job:** trong Claude Code, mode mới của skill linkedin-radar (ví dụ `prep <job_id>`) đọc JD + eval + công ty.
2. **Tạo gói** `~/ws/cv/targets/<slug>.json`:
   - `jd`: company, role, url, `must[]` (id, text, `have` yes / partial / no, `qids`, `study?`), `brief[]`.
   - `brief`: 3-5 dòng **công khai** về công ty (sản phẩm, stack, quy mô). Không lấy `vs_nab`, `comp_note`, hay
     ghi chú nội bộ NAB.
   - persona theo JD (ví dụ "Engineering manager at a digital bank, Databricks data platform").
   - Câu hỏi: `opening` riêng; `motivation` (why this company, why leave NAB nói tích cực, lương / notice period);
     câu theo must-have có (`have` yes / partial) hỏi sâu bằng story trong `facts`; **gap-bridge** cho must-have
     `have: no` (K8s production, on-call, Databricks); 1-2 `scenario` theo stack của họ (có `drillType`);
     3 câu `reverse` riêng.
3. **Chủ app duyệt gói** (bắt buộc, như P0).
4. **Gộp:** `~/ws/cv/build-seed` = phần gốc + mọi gói chưa đóng → `prep-seed.json` → import trong navi như cũ.
5. **Luyện:** gói `active` vào Today; mở bộ gói để luyện thêm, mock, xem tab `day` (bảng phủ JD, cheat sheet có `brief`).
6. **Sau phỏng vấn thật:** ghi câu thật vào gói (P3 đã có). Đóng gói trong app khi xong.

### Thay đổi trong navi (P4a)

- **Dữ liệu:** `PrepSet` thêm `status` và `jd: { company, role, url, must[], brief[] } | null`. `SeedQuestion` /
  `PrepQuestion` thêm `drillType?`. Rules + rules-check theo. `applyImport` giữ `status`, đánh `closed` bộ vắng mặt.
- **Quét:** `scanSeed` quét mọi chữ trong `set.jd`; Functions chạy `findInternalData` trên `jd.must` trước khi đưa vào prompt.
- **Thuần (có test):** `jdCoverage(set, questions)` → mỗi must-have: câu phủ, mark tốt nhất, gap hay không.
  `prepQueue`: kiểm tra trọng số bộ > 0 **trước** khi gom "to study" (sửa lỗi bộ paused làm ngập mục học).
  `setWeights`: bỏ bộ `paused` / `closed`; gói `active` chia phần ngoài với `external-devops` (xem câu hỏi Q2).
  Quy tắc 5 ngày cuối: với gói ngoài, giữ câu nằm trong `jd.must[].qids` dù flow nào (không bị lọc như `sre-core`).
- **UI:** tab `day`: bảng phủ JD (must-have: ● / ◐ / ◌ / gap, kèm `study`) khi bộ có `jd`; cheat sheet thêm `brief`.
  Set switcher có nút đổi `status`. `PrepCard`: nút drill dùng `drillType` của câu.
- **Review:** prompt nhận `jd.must` (đã quét) của bộ để chấm "câu trả lời có chạm yêu cầu JD không".

- **Tương thích:** trong rules, `status`, `jd`, `drillType` là tùy chọn; đọc mặc định `status ?? 'active'`, `jd ?? null`
  (doc cũ chưa có field vẫn chạy, `setPrepInterviewDate` vẫn qua rules). `jdCoverage` bỏ qua qid đã retire / không có.
  Bật một gói `active` chỉ tự `paused` các gói khác (`jd != null`), không đụng `nab-sre` / `external-devops`;
  `setWeights` vẫn chịu được khi lỡ có 2 gói active. Có test cho cả ba.

AGY design review (gemini-4-neon-high, 2 vòng): approve.

**Trạng thái P4a (2026-12-05): xong, đã commit, chưa push, chưa deploy.** AGY code review (gemini-4-neon-high, 2 vòng):
approve sau khi sửa 10 điểm. Thêm so với thiết kế: tab import có danh sách `closed` với nút `reopen` (về `paused`);
gói ở tuần cuối khi không còn internal active: gói 0.9, `external-devops` 0.1. URL job: chỉ http(s), số trong URL
không bị coi là số tài khoản. `~/ws/cv/build-seed.mjs` tự kiểm blocklist và schema của gói.
Deploy cần: push, `npm run rules` + deploy rules, deploy functions (từng hàm nếu hết quota CPU).

### P4b (chỉ khi đã có lịch phỏng vấn ngoài)

Mock theo **vòng**: screen (opening, motivation, cv 30 s: cần `short` trong `PrepMockView`), tech (sre-core, scenario,
cv), manager (behavioral, motivation). `PrepMock.round`; curveball theo vòng (tech: từ must-have `have: no`;
screen / manager: motivation hoặc behavioral, phải mở `CURVEBALL_SCHEMA`). Tùy chọn `round` trên câu `origin: 'real'`.

### Lịch trước buổi phỏng vấn ngoài

D-7: mock 45 phút của gói. D-3: ôn must-have chưa `●` + gap-bridge (quy tắc 5 ngày ở trên). D-1: cheat sheet + brief.
D-0: warm-up (P3).

### Tín hiệu thị trường (ngoài app)

Mỗi tháng, từ job apply_now/stretch: đếm kỹ năng hay gặp. Kỹ năng hay gặp mà CV chưa có → thêm câu gap-bridge
vào `external-devops` và đưa vào kế hoạch học (drill/learn của navi). Không lưu số liệu thị trường trong navi.

### Câu hỏi đã chốt (2026-12-05: chủ app đồng ý cả 3 đề xuất trong ngoặc)

- **Q1** Gói `active` luyện thế nào trước khi có lịch: trộn vào Today (~2 câu/ngày) hay chỉ mở tay cuối tuần?
  (Đề xuất: trộn vào Today, chỉ 1 gói.)
- **Q2** Gói `active` chưa có ngày phỏng vấn: lấy cả 30% hay chia với `external-devops`? Khi NAB và gói ngoài cùng vào
  7 ngày cuối: bên nào thắng? (Đề xuất: gói 20%, `external-devops` 10%; cùng tuần cuối thì buổi gần hơn được 60%.)
- **Q3** Đóng gói thì câu `real` của gói: giữ lưu trữ cùng gói, hay chuyển sang `external-devops` để vẫn ôn?
  (Đề xuất: chuyển sang `external-devops`, vì câu hỏi thật hay lặp lại ở công ty khác.)

### Ngoài phạm vi P4

Tạo gói trong app (dán JD, Gemini sinh câu); tự scrape; theo dõi đơn ứng tuyển trong navi.

## 10. Tính năng thêm (chủ app chọn)

Đã đưa vào phase: kiểm tra trung thực và số liệu, L3 hoài nghi, 2 độ dài, `gap`, `directStart`, curveball, sự cố tương tác,
nghe lại, cheat sheet, khởi động buổi sáng. Còn lại để chọn: độ phủ story (câu behavioral nào chưa có story); nhật ký buổi thật.

## 11. Góp ý ngày 2026-12-05: nhận và không nhận

| Góp ý | Kết luận |
|---|---|
| Kiểm tra trung thực mâu thuẫn bảo mật | Đã có cách: fact ranh giới đã làm sạch (D1). Thêm: mọi số liệu CV vào `facts`, duyệt seed bắt buộc |
| Coach chiều người dùng khi push back | Nhận. Luật cứng ở mục 6 |
| `●` quá dễ | Nhận. Chỉ `ready` nguội mới cho `●` |
| Dictation yếu, chạy Whisper local | Một nửa. Nhận: luôn sửa được chữ trước khi review. Không nhận Whisper: navi là web app (không chạy whisper.cpp), chủ app đã chấp nhận gửi audio, buổi phỏng vấn 100% tiếng Anh nên Dictation đủ dùng cho P1 |
| Transcript trên Firestore | Thành quyết định D6, mặc định lưu |
| 70/30 cố định, dừng sau ngày NAB | Nhận. Tỷ lệ đổi theo ngày, sau NAB chuyển hết sang bộ ngoài |
| Dàn ý ghim thành học thuộc | Nhận. Chỉ từ khoá + `recited` |
| Seed do AI sinh có thể nói quá | Nhận. Duyệt bắt buộc, `git init` `~/ws/cv` để có diff |
| Mô phỏng sự cố tương tác | Nhận, nhưng **dùng lại drill `incident` / `war-room`** đã có đáp án ẩn, không làm engine mới |
| Thiếu kiến thức hay thiếu cách nói | Nhận (P1) |
| Kiểm tra nhất quán giữa các câu trả lời | Gộp vào `honesty`: mọi con số nằm trong `facts`. Không làm bộ theo dõi riêng |
| Curveball | Nhận, trong mock (P2) |
| Nghe lại + câu đầu trả lời thẳng | Nhận: `directStart` ở P1, nghe lại ở P2 |
| Bài thiết kế SLO | Nhận, là một câu `scenario` trong seed, không cần tính năng mới |
| Chế độ áp lực | Để sau. Persona hoài nghi và L3 đã che một phần |
| Khởi động buổi sáng | Nhận, cùng cheat sheet (P3) |
| Bộ cụm tiếng Anh cho mỗi story | Nhận, nhưng qua **Anki** (quy định navi: từ vựng tiếng Anh ở Anki) + `language` trong review |

## Để sau

Parser CV trong app; màn duyệt đề xuất khi CV đổi; xuất Anki trong app; Google TTS; Gemini Live; đồng bộ hai chiều với Anki;
chấm phát âm; đưa checklist 30 ngày vào Today; chế độ áp lực (cắt ngang, nhắc giờ); Whisper local.
