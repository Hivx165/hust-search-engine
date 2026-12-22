# HUST Search Engine — Hệ thống Thu thập và Tìm kiếm Thông tin Hệ sinh thái HUST

Hệ thống tìm kiếm toàn văn (Full-text Search Engine) viết bằng **Java** và **Apache Lucene**, phục vụ thu thập, trích xuất, lập chỉ mục, tìm kiếm xếp hạng và đánh giá thực nghiệm trên dữ liệu thuộc hệ sinh thái Đại học Bách Khoa Hà Nội (`*.hust.edu.vn`).

---

## Mục lục

1. [Tính năng chính](#1-tính-năng-chính)
2. [Kiến trúc hệ thống & Cấu trúc thư mục](#2-kiến-trúc-hệ-thống--cấu-trúc-thư-mục)
3. [Công nghệ sử dụng](#3-công-nghệ-sử-dụng)
4. [Thiết kế kỹ thuật cốt lõi](#4-thiết-kế-kỹ-thuật-cốt-lõi)
5. [Hướng dẫn Build, Kiểm thử & Chạy hệ thống](#5-hướng-dẫn-build-kiểm-thử--chạy-hệ-thống)
6. [REST API Endpoints](#6-rest-api-endpoints)
7. [Phân công thành viên & Tài liệu từng module](#7-phân-công-thành-viên--tài-liệu-từng-module)

---

## 1. Tính năng chính

- **Khám phá & Thu thập dữ liệu (`crawler-module`):**
  - Tự động phát hiện các subdomain `*.hust.edu.vn` qua Certificate Transparency (`crt.sh`, Cert Spotter), Wayback CDX, Common Crawl, DNS wordlist và liên kết nội bộ/Sitemap/RSS.
  - Hỗ trợ hàng đợi bền vững bằng SQLite (`frontier.db`), tuân thủ `robots.txt` và `Crawl-delay`, xử lý HTTP `429`/`503` (circuit breaker).
  - Phát hiện nội dung mới hoặc chỉnh sửa thông qua `ETag`/`Last-Modified` và mã băm `SHA-256`.
  - Tải lưu trang HTML và tệp đính kèm (`.pdf`, `.docx`, `.doc`, `.xlsx`).
- **Bóc tách & Tiền xử lý tiếng Việt (`parser-module`):**
  - Làm sạch thẻ rác HTML (`<header>`, `<footer>`, `<nav>`, `<script>`, `<style>`) bằng Jsoup.
  - Trích xuất văn bản thuần từ tệp nhị phân (`.pdf`, `.docx`) bằng **Apache Tika**.
  - Tách từ ghép tiếng Việt bằng **VnCoreNLP** (nối âm tiết bằng `_`, ví dụ `học_bổng`, `sinh_viên`) và lọc từ dừng (`vietnamese_stopwords.txt`).
- **Lập chỉ mục & Tìm kiếm nâng cao (`lucene-core-module`):**
  - Quản lý Inverted Index với `IndexWriter` (RAM buffer 256MB), cập nhật idempotent qua `updateDocument` và quản lý đọc đa luồng với `SearcherManager`.
  - Custom `VietnameseLuceneAnalyzer` (WhitespaceTokenizer $\rightarrow$ LowerCaseFilter $\rightarrow$ PunctuationStripFilter $\rightarrow$ StopFilter).
  - Truy vấn phức hợp `BooleanQuery` kết hợp `MUST`, `SHOULD`, `FILTER` (lọc theo `subdomain`), tự động escape ký tự đặc biệt chống lỗi `ParseException`.
  - Xếp hạng **BM25** (`BM25Similarity`) kết hợp trọng số **Title Boosting** ($Boost_{title} = 2.0$, $Boost_{content} = 1.0$).
  - Tích hợp **Lucene Highlighter** bọc thẻ `<mark>...</mark>` cho cả tiêu đề và đoạn trích (`snippet`, 160 ký tự).
- **Đánh giá thực nghiệm MAP (`evaluation-module`):**
  - Chạy tự động bộ câu truy vấn kiểm thử ($|Q| \sim 3$) và đối chiếu `ground_truth_relevance.csv`.
  - Tính $P@k$, $AP$ và **MAP (Mean Average Precision)** so sánh giữa Baseline và Title-Boosted Ranking; xuất báo cáo CSV, Markdown, HTML và biểu đồ SVG.
- **Giao diện Web & API (`web-app-module`):**
  - Spring Boot REST API (`/api/search`, `/api/subdomains`) phục vụ ở cổng `8088`.
  - Giao diện tìm kiếm phong cách Google, lọc theo viện/trường (`subdomain`), lịch sử tìm kiếm, phân trang và highlight từ khóa.

---

## 2. Kiến trúc hệ thống & Cấu trúc thư mục

### Luồng xử lý dữ liệu

```mermaid
flowchart LR
    A["*.hust.edu.vn<br>(HTML / PDF / DOCX)"] --> B["crawler-module<br>(Thu thập & SHA-256)"]
    B --> C["storage/<br>(raw_html, raw_files, crawler.db)"]
    C --> D["parser-module<br>(Tika, Jsoup, VnCoreNLP)"]
    D --> E["lucene-core-module<br>(LuceneIndexManager -> storage/lucene_index)"]
    E --> F["lucene-core-module<br>(LuceneSearchService, BM25, Highlighter)"]
    F --> G["web-app-module<br>(Spring Boot API & Web UI)"]
    E --> H["evaluation-module<br>(BenchmarkRunner & MapCalculator)"]
```

### Cấu trúc dự án Maven Multi-module

```text
hust-search-engine/
├── pom.xml                                  # Root Maven POM quản lý 5 module và phiên bản thư viện
├── mvnw / mvnw.cmd                          # Maven Wrapper (chạy không cần cài Maven trước)
├── scripts/                                 # Script vận hành crawler & khôi phục cache trên Windows
├── storage/                                 # Kho dữ liệu thu thập và thư mục chỉ mục Lucene cục bộ
│
├── crawler-module/                          # Module 1: Crawler, Subdomain Discovery & Change Detection
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/crawler/
│       ├── CrawlerMain.java                 # Điểm khởi chạy CLI của crawler
│       ├── HustWebCrawler.java              # Trình cào web & phát hiện liên kết
│       ├── ChangeDetectionService.java      # Phát hiện thay đổi bằng SHA-256 & ETag/Last-Modified
│       ├── PersistentCrawlFrontier.java     # Hàng đợi SQLite bền vững
│       └── CrawlerScheduler.java            # Lập lịch cào định kỳ
│
├── parser-module/                           # Module 2: Bóc tách Tika, làm sạch HTML & tách từ tiếng Việt
│   ├── pom.xml
│   ├── libs/VnCoreNLP-1.1.1.jar
│   └── src/main/java/edu/hust/parser/
│       ├── HtmlContentCleaner.java          # Lọc bỏ thẻ rác HTML bằng Jsoup
│       ├── TikaDocumentExtractor.java       # Bóc tách văn bản PDF, DOCX bằng Apache Tika
│       ├── VietnameseSegmenter.java         # Tách từ ghép tiếng Việt bằng VnCoreNLP
│       ├── StopwordFilter.java              # Lọc từ dừng tiếng Việt
│       ├── ParserPipeline.java              # Pipeline xử lý đơn tệp
│       └── BatchParser.java                 # Xử lý hàng loạt dữ liệu từ crawler
│
├── lucene-core-module/                      # Module 3 & 4: Chỉ mục hóa & Lõi Tìm kiếm Lucene
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/search/
│       ├── analyzer/VietnameseLuceneAnalyzer.java
│       ├── model/DocumentModel.java
│       ├── index/
│       │   ├── DocumentSchema.java          # Lược đồ 8 trường chuẩn trong Lucene Document
│       │   ├── LuceneIndexManager.java      # IndexWriter (256MB RAM buffer), SearcherManager
│       │   └── MainIndexer.java             # Nạp dữ liệu JSON vào thư mục chỉ mục
│       └── query/
│           ├── QueryBuilderHelper.java      # BooleanQuery (MUST/SHOULD/FILTER), Title Boost x2.0
│           ├── LuceneSearchService.java     # IndexSearcher (BM25), phân trang, Highlighter <mark>
│           ├── SearchResponseDTO.java       # DTO phản hồi phân trang
│           └── SearchResultDTO.java         # DTO từng kết quả tìm kiếm
│
├── evaluation-module/                       # Module 5a: Đo đạc thực nghiệm chỉ số MAP
│   ├── pom.xml
│   ├── README.md
│   └── src/main/java/edu/hust/evaluation/
│       ├── BenchmarkRunner.java             # Chạy thực nghiệm so sánh Baseline vs Title Boost
│       ├── MapCalculator.java               # Tính Precision@k, AP, MAP
│       └── EvaluationReportExporter.java    # Xuất báo cáo CSV, Markdown, HTML, SVG
│
└── web-app-module/                          # Module 5b: Giao diện Web & Spring Boot REST API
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
            └── static/                      # index.html, app.js, style.css
```

---

## 3. Công nghệ sử dụng

| Thành phần | Công nghệ / Thư viện | Phiên bản |
| :--- | :--- | :--- |
| Ngôn ngữ & Build | Java (JDK LTS) & Apache Maven | Java 17+, Maven 3.6+/3.9+ |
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
| :--- | :--- | :--- | :--- |
| `id` | `StringField` | `YES` | Mã định danh duy nhất (SHA-256 URL), làm khóa cho `updateDocument` |
| `url` | `StoredField` | `YES` | Đường dẫn bài viết gốc hiển thị trên giao diện |
| `title` | `TextField` | `YES` | Tiêu đề bài viết (được phân tích từ, boost $\times 2.0$ và highlight) |
| `content` | `TextField` | `YES` | Nội dung sạch sau tách từ (được tìm kiếm toàn văn và trích snippet) |
| `subdomain` | `StringField` | `YES` | Tên miền con (ví dụ `soict.hust.edu.vn`), phục vụ `Occur.FILTER` |
| `file_type` | `StringField` | `YES` | Loại tài liệu (`HTML`, `PDF`, `DOCX`) |
| `crawled_date` | `LongPoint` + `StoredField` + `NumericDocValuesField` | `YES` | Thời gian thu thập (epoch millis), hỗ trợ lọc khoảng & sắp xếp |
| `content_hash` | `StoredField` | `YES` | Mã băm SHA-256 nội dung phục vụ kiểm tra cập nhật |

### 4.2. Truy vấn `BooleanQuery`, BM25 & Highlight

- **Mô hình xếp hạng:** `BM25Similarity` mặc định của Apache Lucene.
- **Cấu trúc truy vấn (`QueryBuilderHelper`):**
  - `Occur.MUST`: Từ khóa bắt buộc phải xuất hiện.
  - `Occur.SHOULD`: Từ khóa phụ trợ giúp cộng thêm điểm xếp hạng.
  - `Occur.FILTER`: Lọc chính xác theo `subdomain` mà không ảnh hưởng điểm số BM25.
  - **Field Boosting:** Trường `title` được gán trọng số $Boost_{title} = 2.0$, trường `content` có $Boost_{content} = 1.0$.
- **Lucene Highlighter:** Sử dụng `SimpleHTMLFormatter("<mark>", "</mark>")`, `QueryScorer` và `SimpleSpanFragmenter` (160 ký tự) để làm nổi bật từ khóa trên cả tiêu đề và đoạn trích.

### 4.3. Đo lường chỉ số MAP (`MapCalculator`)

Độ chính xác xếp hạng được đánh giá qua Mean Average Precision ($MAP@K$) trên tập câu truy vấn kiểm thử:

$$AP = \frac{1}{|R|} \sum_{k=1}^{K} \Big( P@k \times rel(k) \Big), \qquad MAP = \frac{1}{|Q|} \sum_{q=1}^{|Q|} AP(q)$$

---

## 5. Hướng dẫn Build, Kiểm thử & Chạy hệ thống

### 5.1. Biên dịch và chạy toàn bộ Unit Tests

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
./mvnw test -pl evaluation-module
./mvnw test -pl web-app-module
```

### 5.2. Quy trình chạy từng bước

1. **Thu thập dữ liệu (`crawler-module`):**
   ```bash
   ./mvnw -pl crawler-module -am package -DskipTests
   java -jar crawler-module/target/crawler-module-1.0-SNAPSHOT.jar --max-documents 1000 --max-visits 10000
   ```
2. **Bóc tách dữ liệu & Nạp vào Lucene Index (`parser-module` → `lucene-core-module`):**
   *(Cần chạy 1 lần trên máy mới vì `storage/lucene_index/` không lưu trên Git.)*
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
| `GET` | `/api/search` | `keyword`, `subdomain` (tùy chọn), `page` (mặc định `1`), `size` (mặc định `10`) | Tìm kiếm toàn văn phân trang, trả về `SearchResponse` kèm danh sách kết quả đã highlight `<mark>` và thời gian thực thi (`ms`). |
| `GET` | `/api/subdomains` | — | Trả về danh sách các `subdomain` HUST phục vụ bộ lọc trên giao diện. |

---

## 7. Phân công thành viên & Tài liệu từng module

| Thành viên | Vai trò | Phạm vi phụ trách | Tài liệu chi tiết |
| :--- | :--- | :--- | :--- |
| **Thành viên 1** | Crawler Lead & Discovery | Khám phá subdomain `*.hust.edu.vn`, thu thập HTML/PDF/DOCX, phát hiện cập nhật SHA-256, lịch chạy định kỳ | [`crawler-module/README.md`](crawler-module/README.md) |
| **Thành viên 2** | Parser & Tiền xử lý tiếng Việt | Bóc tách tệp với Apache Tika, làm sạch HTML với Jsoup, tách từ VnCoreNLP, lọc stopwords | [`parser-module/`](parser-module/) |
| **Thành viên 3** | Kiến trúc Chỉ mục (Index Core) | Thiết kế `DocumentSchema`, `VietnameseLuceneAnalyzer`, `LuceneIndexManager` (`IndexWriter`, RAM buffer 256MB) | [`lucene-core-module/`](lucene-core-module/) |
| **Thành viên 4** | Lõi Tìm kiếm & Xếp hạng (Search Core) | `QueryBuilderHelper` (`BooleanQuery` MUST/SHOULD/FILTER, Title Boost x2.0), `LuceneSearchService` (BM25, phân trang, Highlighter `<mark>`), bộ unit tests | [`lucene-core-module/README.md`](lucene-core-module/README.md) |
| **Thành viên 5** | Web UI & Đánh giá MAP | Spring Boot REST API, Web UI tìm kiếm, bộ truy vấn đánh giá MAP (`BenchmarkRunner`, `MapCalculator`, xuất báo cáo) | [`web-app-module/README.md`](web-app-module/README.md), [`evaluation-module/README.md`](evaluation-module/README.md) |
