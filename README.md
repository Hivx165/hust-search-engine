# HUST Search Engine — Hệ thống Thu thập và Tìm kiếm Thông tin Hệ sinh thái HUST

Hệ thống tìm kiếm toàn văn (Full-text Search Engine) viết bằng **Java** và **Apache Lucene 9.12**, phục vụ thu thập, trích xuất, lập chỉ mục, tìm kiếm xếp hạng và đánh giá thực nghiệm trên dữ liệu thuộc hệ sinh thái Đại học Bách Khoa Hà Nội (`*.hust.edu.vn`).

---

## Mục lục

1. [Tính năng chính](#1-tính-năng-chính)
2. [Kiến trúc hệ thống & Cấu trúc thư mục](#2-kiến-trúc-hệ-thống--cấu-trúc-thư-mục)
3. [Công nghệ sử dụng](#3-công-nghệ-sử-dụng)
4. [Thiết kế kỹ thuật cốt lõi](#4-thiết-kế-kỹ-thuật-cốt-lõi)
5. [Hướng dẫn Build, Kiểm thử & Chạy hệ thống](#5-hướng-dẫn-build-kiểm-thử--chạy-hệ-thống)
6. [REST API Endpoints](#6-rest-api-endpoints)
7. [Tài liệu chi tiết từng module](#7-tài-liệu-chi-tiết-từng-module)

---

## 1. Tính năng chính

- **Khám phá & Thu thập dữ liệu (`crawler-module`):**
  - Tự động phát hiện các subdomain `*.hust.edu.vn` qua Certificate Transparency (`crt.sh`, Cert Spotter), Wayback CDX, Common Crawl, DNS wordlist và liên kết nội bộ/Sitemap/RSS.
  - Hỗ trợ hàng đợi bền vững bằng SQLite (`frontier.db`), tuân thủ `robots.txt` và `Crawl-delay`, xử lý HTTP `429`/`503` (circuit breaker).
  - Phát hiện nội dung mới hoặc chỉnh sửa thông qua `ETag`/`Last-Modified` và mã băm `SHA-256`.
  - Tải lưu trang HTML và tệp đính kèm (`.pdf`, `.docx`, `.doc`, `.xlsx`).
- **Bóc tách & Tiền xử lý tiếng Việt (`parser-module`):**
  - Làm sạch thẻ rác HTML (`<header>`, `<footer>`, `<nav>`, `<script>`, `<style>`, breadcrumb, skip-link) bằng Jsoup.
  - Trích xuất văn bản thuần từ tệp nhị phân (`.pdf`, `.docx`, `.doc`) bằng **Apache Tika**, hỗ trợ fallback encoding (UTF-8 → ISO-8859-1) và khử trùng bản sao từ subdomain dev.
  - Hỗ trợ tùy chọn tách từ ghép tiếng Việt bằng **VnCoreNLP** (`--segment`) và lọc từ dừng (`vietnamese_stopwords.txt`).
  - Xuất dữ liệu sạch ra định dạng JSON Lines (`storage/json_data/parsed_documents.json`) tương thích trực tiếp với `lucene-core-module`.
- **Lập chỉ mục & Tìm kiếm nâng cao (`lucene-core-module`):**
  - Quản lý Inverted Index với `IndexWriter` (RAM buffer 256MB), cập nhật idempotent qua `updateDocument` và tự động làm mới reader (`DirectoryReader.openIfChanged`).
  - Custom `VietnameseLuceneAnalyzer` (`WhitespaceTokenizer` → `LowerCaseFilter` → `PunctuationStripFilter` → `StopFilter`).
  - Truy vấn phức hợp `BooleanQuery` kết hợp `MUST`, `SHOULD`, `FILTER` (lọc theo `subdomain`), tự động áp dụng `PhraseQuery` boost cho cụm từ nhiều token.
  - Xếp hạng **BM25** (`BM25Similarity`) kết hợp **Title Boosting** ($Boost_{title} = 2.0$, $Boost_{content} = 1.0$).
  - Giữ nguyên toàn bộ tiêu đề gốc đầy đủ và trích đoạn `snippet` sạch (160 ký tự) bằng Lucene `Highlighter` (`SimpleSpanFragmenter`).
- **Đánh giá thực nghiệm MAP (`evaluation-module`):**
  - Chạy tự động bộ **25** câu truy vấn kiểm thử (`test_queries.json`) và đối chiếu **118** nhãn đánh giá (`ground_truth_relevance.csv`).
  - Tính $P@k$, $AP@50$ và **MAP@50 (Mean Average Precision)** so sánh giữa Baseline (`0.5849`) và Title + Phrase Boost (`0.5881`); xuất báo cáo CSV, Markdown, HTML Dashboard và biểu đồ SVG vào thư mục `reports/`.
- **Giao diện Web & API (`web-app-module`):**
  - Spring Boot REST API (`/api/search`, `/api/subdomains`) phục vụ ở cổng `8088`.
  - Giao diện tìm kiếm gọn nhẹ, bộ lọc **21** trường/viện/đơn vị HUST, lịch sử tìm kiếm, phân trang và chống XSS.

---

## 2. Kiến trúc hệ thống & Cấu trúc thư mục

### Luồng xử lý dữ liệu

```mermaid
flowchart LR
    A["*.hust.edu.vn<br>(HTML / PDF / DOCX)"] --> B["crawler-module<br>(Thu thập & SHA-256)"]
    B --> C["storage/<br>(raw_html, raw_files, crawler.db)"]
    C --> D["parser-module<br>(BatchParser -> parsed_documents.json)"]
    D --> E["lucene-core-module<br>(MainIndexer -> storage/lucene_index)"]
    E --> F["lucene-core-module<br>(LuceneSearchService, BM25, Snippet)"]
    F --> G["web-app-module<br>(Spring Boot API & Web UI)"]
    E --> H["evaluation-module<br>(BenchmarkRunner -> reports/)"]
```

### Cấu trúc dự án Maven Multi-module

```text
hust-search-engine/
├── pom.xml                                  # Root Maven POM quản lý 5 module và phiên bản thư viện thống nhất
├── mvnw / mvnw.cmd                          # Maven Wrapper (chạy không cần cài Maven trước)
├── scripts/                                 # Script vận hành crawler & khôi phục cache trên Windows
├── storage/                                 # Kho dữ liệu thu thập, JSON sạch và thư mục chỉ mục Lucene cục bộ
├── reports/                                 # Báo cáo đánh giá MAP@50 (CSV, Markdown, HTML Dashboard, SVG)
│
├── crawler-module/                          # Thu thập web, khám phá subdomain & phát hiện cập nhật
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/crawler/
│       ├── CrawlerMain.java                 # Điểm khởi chạy CLI của crawler
│       ├── HustWebCrawler.java              # Trình cào web & phát hiện liên kết
│       ├── ChangeDetectionService.java      # Phát hiện thay đổi bằng SHA-256 & ETag/Last-Modified
│       ├── PersistentCrawlFrontier.java     # Hàng đợi SQLite bền vững
│       └── CrawlerScheduler.java            # Lập lịch cào định kỳ
│
├── parser-module/                           # Bóc tách Tika, làm sạch HTML & tiền xử lý tiếng Việt
│   ├── pom.xml
│   ├── libs/VnCoreNLP-1.1.1.jar
│   └── src/main/java/edu/hust/parser/
│       ├── HtmlContentCleaner.java          # Lọc bỏ thẻ rác HTML & nhiễu điều hướng bằng Jsoup
│       ├── TikaDocumentExtractor.java       # Bóc tách văn bản PDF, DOCX bằng Apache Tika
│       ├── VietnameseSegmenter.java         # Tách từ ghép tiếng Việt bằng VnCoreNLP
│       ├── StopwordFilter.java              # Lọc từ dừng tiếng Việt
│       ├── ParserPipeline.java              # Pipeline xử lý đơn tệp
│       └── BatchParser.java                 # Đọc crawler.db và xuất JSONL cho Lucene
│
├── lucene-core-module/                      # Lập chỉ mục & Lõi Tìm kiếm Apache Lucene
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/search/
│       ├── analyzer/VietnameseLuceneAnalyzer.java
│       ├── model/DocumentModel.java
│       ├── index/
│       │   ├── DocumentSchema.java          # Lược đồ 8 trường chuẩn trong Lucene Document
│       │   ├── LuceneIndexManager.java      # IndexWriter (256MB RAM buffer), upsert & batch import
│       │   └── MainIndexer.java             # CLI nạp dữ liệu JSON/JSONL vào storage/lucene_index
│       └── query/
│           ├── QueryBuilderHelper.java      # BooleanQuery (MUST/SHOULD/FILTER), Title & Phrase Boost
│           ├── LuceneSearchService.java     # IndexSearcher (BM25), phân trang, trích đoạn snippet
│           ├── SearchResponseDTO.java       # DTO phản hồi phân trang
│           └── SearchResultDTO.java         # DTO từng kết quả tìm kiếm
│
├── evaluation-module/                       # Đo đạc thực nghiệm chỉ số MAP@50
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/evaluation/
│       ├── BenchmarkRunner.java             # Chạy thực nghiệm so sánh Baseline vs Title+Phrase Boost
│       ├── MapCalculator.java               # Tính Precision@k, AP, MAP
│       └── EvaluationReportExporter.java    # Xuất báo cáo CSV, Markdown, HTML, SVG
│
└── web-app-module/                          # Giao diện Web & Spring Boot REST API
    ├── pom.xml
    ├── README.md
    └── src/main/
        ├── java/edu/hust/web/
        │   ├── SearchEngineApplication.java # Spring Boot Application (port 8088)
        │   ├── config/LuceneConfig.java
        │   ├── controller/
        │   │   ├── SearchApiController.java # GET /api/search
        │   │   └── SubdomainController.java # GET /api/subdomains
        │   └── service/SearchService.java
        └── resources/
            ├── application.yml
            ├── data/subdomains.json         # Danh sách 21 trường/viện/đơn vị HUST
            └── static/                      # index.html, app.js, style.css
```

---

## 3. Công nghệ sử dụng

| Thành phần | Công nghệ / Thư viện | Phiên bản |
| :--- | :--- | :--- |
| Ngôn ngữ & Build | Java (target JDK 17, tương thích JDK 17/21/25) & Apache Maven | Java 17+, Maven 3.9+ |
| Lõi tìm kiếm & Chỉ mục | Apache Lucene (`core`, `analysis-common`, `queryparser`, `highlighter`) | `9.12.0` |
| Bóc tách tài liệu | Apache Tika (`tika-core`, `tika-parsers-standard-package`) | `2.9.1` |
| Thu thập & Lọc HTML | Jsoup, Java `HttpClient`, SQLite JDBC | `1.18.3` / `3.47.1.0` |
| Xử lý tiếng Việt | VnCoreNLP | `1.1.1` |
| Web Framework & API | Spring Boot (`spring-boot-starter-web`) | `3.2.0` |
| Kiểm thử | JUnit 5 (Jupiter), AssertJ | `5.10.2` / `5.11.4` |

---

## 4. Thiết kế kỹ thuật cốt lõi

### 4.1. Lược đồ tài liệu (`DocumentSchema`)

Mỗi tài liệu được chuẩn hóa qua [`DocumentModel.java`](lucene-core-module/src/main/java/edu/hust/search/model/DocumentModel.java) và ánh xạ thành 8 trường trong Lucene Document ([`DocumentSchema.java`](lucene-core-module/src/main/java/edu/hust/search/index/DocumentSchema.java)):

| Tên trường | Kiểu Lucene Field | Lưu trữ (`Store`) | Mục đích |
| :--- | :--- | :---: | :--- |
| `id` | `StringField` | Có | Mã định danh duy nhất (`SHA-256(url)`), làm khóa cho `updateDocument` |
| `url` | `StoredField` | Có | Đường dẫn bài viết gốc hiển thị trên giao diện |
| `title` | `TextField` | Có | Tiêu đề bài viết (được phân tích từ, boost $\times 2.0$, giữ nguyên khi hiển thị) |
| `content` | `TextField` | Có | Nội dung sạch (được tìm kiếm toàn văn và trích snippet) |
| `subdomain` | `StringField` | Có | Tên miền con (ví dụ `soict.hust.edu.vn`), phục vụ `Occur.FILTER` |
| `file_type` | `StringField` | Có | Loại tài liệu (`HTML`, `PDF`, `DOCX`) |
| `crawled_date` | `LongPoint` + `StoredField` + `NumericDocValuesField` | Có | Thời gian thu thập (epoch millis), hỗ trợ lọc khoảng & sắp xếp |
| `content_hash` | `StoredField` | Có | Mã băm SHA-256 nội dung phục vụ kiểm tra cập nhật |

### 4.2. Truy vấn `BooleanQuery`, BM25 & Trích đoạn

- **Mô hình xếp hạng:** `BM25Similarity` mặc định của Apache Lucene.
- **Cấu trúc truy vấn (`QueryBuilderHelper`):**
  - `Occur.MUST`: Từ khóa bắt buộc phải xuất hiện.
  - `Occur.SHOULD`: Từ khóa phụ trợ và `PhraseQuery` boost giúp tăng điểm cho tài liệu khớp sát cụm từ truy vấn.
  - `Occur.FILTER`: Lọc chính xác theo `subdomain` mà không ảnh hưởng điểm số BM25.
  - **Field Boosting:** Trường `title` được gán trọng số $Boost_{title} = 2.0$, trường `content` có $Boost_{content} = 1.0$.
- **Trích đoạn (`snippet`):** Sử dụng `QueryScorer`, `SimpleSpanFragmenter` (160 ký tự) và `SimpleHTMLFormatter("", "")` để trích đoạn văn bản sạch liên quan nhất từ `content`, đồng thời giữ nguyên toàn bộ tiêu đề gốc (`title`) không cắt ngắn.

### 4.3. Đo lường chỉ số MAP (`MapCalculator`)

Độ chính xác xếp hạng được đánh giá qua Mean Average Precision ($MAP@50$) trên tập 25 câu truy vấn kiểm thử:

$$AP = \frac{1}{|R|} \sum_{k=1}^{K} \Big( P@k \times rel(k) \Big), \qquad MAP = \frac{1}{|Q|} \sum_{q=1}^{|Q|} AP(q)$$

Kết quả thực nghiệm trên tập chỉ mục thực tế (**7.150** tài liệu HUST sau khi khử trùng `http/https` và subdomain dev):
- **Baseline**: `MAP@50 = 0.5849`
- **Title + Phrase Boost**: `MAP@50 = 0.5881` (`+0.0032`)

Xem dashboard trực quan tại [`reports/benchmark_dashboard.html`](reports/benchmark_dashboard.html).

---

## 5. Hướng dẫn Build, Kiểm thử & Chạy hệ thống

### 5.1. Biên dịch và chạy toàn bộ Unit Tests (132 tests)

Từ thư mục gốc dự án:

```bash
# Linux / macOS
./mvnw clean test

# Windows PowerShell
.\mvnw.cmd clean test
```

Kiểm thử riêng từng module:

```bash
./mvnw test -pl lucene-core-module
./mvnw test -pl crawler-module
./mvnw test -pl parser-module
./mvnw test -pl evaluation-module
./mvnw test -pl web-app-module
```

### 5.2. Quy trình chạy từng bước

1. **Thu thập dữ liệu (`crawler-module`, tùy chọn nếu muốn cập nhật thêm dữ liệu mới):**
   ```bash
   ./mvnw -pl crawler-module -am package -DskipTests
   java -jar crawler-module/target/crawler-module-1.0-SNAPSHOT.jar --max-documents 1000 --max-visits 10000
   ```
2. **Bóc tách dữ liệu & Nạp vào Lucene Index (`parser-module` → `lucene-core-module`):**
   *(Cần chạy 1 lần trên máy mới clone repo vì `storage/lucene_index/` không lưu trên Git.)*
   ```bash
   ./mvnw install -DskipTests -pl lucene-core-module,crawler-module,web-app-module,parser-module
   ./mvnw -pl parser-module exec:java -Dexec.mainClass="edu.hust.parser.BatchParser"
   ./mvnw -pl lucene-core-module exec:java -Dexec.mainClass="edu.hust.search.index.MainIndexer"
   ```
   - `BatchParser` đọc `storage/crawler.db` + `storage/raw_html/`, `storage/raw_files/` và xuất `storage/json_data/parsed_documents.json`.
   - [`MainIndexer.java`](lucene-core-module/src/main/java/edu/hust/search/index/MainIndexer.java) nạp toàn bộ dữ liệu sạch vào `storage/lucene_index`.
3. **Chạy đánh giá MAP (`evaluation-module`):**
   ```bash
   ./mvnw -pl evaluation-module -am verify
   ```
4. **Khởi chạy Web App (`web-app-module`):**
   ```bash
   ./mvnw -pl web-app-module spring-boot:run
   ```
   Truy cập giao diện tìm kiếm tại: `http://localhost:8088`

---

## 6. REST API Endpoints

| Phương thức | Đường dẫn | Tham số | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/search` | `keyword`, `subdomain` (tùy chọn), `page` (mặc định `1`), `size` (mặc định `10`, tối đa `100`) | Tìm kiếm toàn văn phân trang, trả về `SearchResponse` gồm tổng kết quả, tiêu đề đầy đủ, đoạn trích liên quan và thời gian thực thi (`ms`). |
| `GET` | `/api/subdomains` | — | Trả về danh sách 21 `subdomain` HUST phục vụ bộ lọc trên giao diện. |

---

## 7. Tài liệu chi tiết từng module

| Module | Phạm vi chức năng | Tài liệu |
| :--- | :--- | :--- |
| `crawler-module` | Khám phá subdomain `*.hust.edu.vn`, thu thập HTML/PDF/DOCX, phát hiện cập nhật SHA-256, lập lịch | [`crawler-module/README.md`](crawler-module/README.md) |
| `parser-module` | Bóc tách tệp với Apache Tika, làm sạch HTML với Jsoup, tiền xử lý tiếng Việt & xuất JSONL | [`parser-module/`](parser-module/) |
| `lucene-core-module` | `DocumentSchema`, `VietnameseLuceneAnalyzer`, `LuceneIndexManager`, `QueryBuilderHelper`, `LuceneSearchService` | [`lucene-core-module/README.md`](lucene-core-module/README.md) |
| `evaluation-module` | Đo đạc thực nghiệm MAP@50 (`BenchmarkRunner`, `MapCalculator`, xuất báo cáo vào `reports/`) | [`evaluation-module/README.md`](evaluation-module/README.md) |
| `web-app-module` | Spring Boot REST API và giao diện tìm kiếm Web UI (`http://localhost:8088`) | [`web-app-module/README.md`](web-app-module/README.md) |
