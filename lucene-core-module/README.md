# Lucene Core Module — Lập chỉ mục & Lõi Tìm kiếm (Apache Lucene 9.12)

Module lõi chịu trách nhiệm phân tích văn bản tiếng Việt, chuẩn hóa lược đồ tài liệu, quản lý Inverted Index trên đĩa (`FSDirectory`) và thực thi tìm kiếm toàn văn xếp hạng **BM25** cho hệ thống **HUST Search Engine**.

---

## Yêu cầu & Kiểm thử nhanh

Yêu cầu: **JDK 17+**, **Maven 3.9+** (hoặc dùng Maven Wrapper `./mvnw` sẵn có).

Chạy toàn bộ bộ kiểm thử từ thư mục gốc dự án:

```bash
# Linux / macOS
./mvnw test -pl lucene-core-module

# Windows PowerShell
.\mvnw.cmd test -pl lucene-core-module
```

---

## Cấu trúc mã nguồn

```text
lucene-core-module/src/main/java/edu/hust/search/
├── analyzer/
│   └── VietnameseLuceneAnalyzer.java   # WhitespaceTokenizer -> LowerCase -> PunctuationStrip -> StopFilter
├── model/
│   └── DocumentModel.java              # POJO chuẩn hóa dữ liệu đầu vào từ parser-module (JSON/JSONL)
├── index/
│   ├── DocumentSchema.java             # Lược đồ 8 trường chuẩn trong Lucene Document
│   ├── IndexStats.java                 # Record thống kê chỉ mục (numDocs, maxDoc, hasDeletions)
│   ├── LuceneIndexManager.java         # IndexWriter (256MB RAM buffer), upsert, batch import JSON/JSONL
│   └── MainIndexer.java                # CLI nạp dữ liệu JSON/JSONL vào storage/lucene_index
├── query/
│   ├── QueryBuilderHelper.java         # BooleanQuery (MUST/SHOULD/FILTER), Title Boost x2.0 & Phrase Boost
│   ├── LuceneSearchService.java        # IndexSearcher (BM25), phân trang, trích đoạn (snippet)
│   ├── SearchResponseDTO.java          # DTO kết quả phân trang (totalHits, page, pageSize, executionTimeMs)
│   └── SearchResultDTO.java            # DTO từng tài liệu trả về
└── util/
    └── MockDatasetGenerator.java       # Sinh tập dữ liệu giả lập phục vụ kiểm thử đơn vị
```

---

## 1. Phân tích tiếng Việt & Lược đồ tài liệu

### `VietnameseLuceneAnalyzer`
[`VietnameseLuceneAnalyzer.java`](src/main/java/edu/hust/search/analyzer/VietnameseLuceneAnalyzer.java) kế thừa `org.apache.lucene.analysis.Analyzer`, xử lý token theo chuỗi 4 bước:
1. **`WhitespaceTokenizer`**: tách theo khoảng trắng (giữ nguyên dấu `_` nếu đầu vào có từ ghép đã tách sẵn).
2. **`LowerCaseFilter`**: chuẩn hóa toàn bộ token về chữ thường.
3. **`PunctuationStripFilter`**: loại bỏ dấu câu đầu/cuối token nhưng vẫn giữ ký tự chữ, số và `_`.
4. **`StopFilter`**: loại bỏ từ dừng tiếng Việt nạp từ [`src/main/resources/vietnamese_stopwords.txt`](src/main/resources/vietnamese_stopwords.txt).

### `DocumentSchema`
[`DocumentSchema.java`](src/main/java/edu/hust/search/index/DocumentSchema.java) ánh xạ [`DocumentModel.java`](src/main/java/edu/hust/search/model/DocumentModel.java) thành 8 trường trong Lucene `Document`:

| Hằng số / Tên trường | Kiểu Lucene Field | Stored | Mục đích |
| :--- | :--- | :---: | :--- |
| `FIELD_ID` (`"id"`) | `StringField` | Có | Định danh duy nhất (`SHA-256(url)`), khóa cho `updateDocument` |
| `FIELD_URL` (`"url"`) | `StoredField` | Có | Đường dẫn gốc của bài viết/tài liệu |
| `FIELD_TITLE` (`"title"`) | `TextField` | Có | Tiêu đề (được phân tích từ, boost $\times 2.0$) |
| `FIELD_CONTENT` (`"content"`) | `TextField` | Có | Nội dung văn bản sạch (tìm kiếm toàn văn và trích snippet) |
| `FIELD_SUBDOMAIN` (`"subdomain"`) | `StringField` | Có | Tên miền con (ví dụ `soict.hust.edu.vn`), lọc bằng `Occur.FILTER` |
| `FIELD_FILE_TYPE` (`"file_type"`) | `StringField` | Có | Loại tệp (`HTML`, `PDF`, `DOCX`, ...) |
| `FIELD_CRAWLED_DATE` (`"crawled_date"`) | `LongPoint` + `StoredField` + `NumericDocValuesField` | Có | Thời điểm thu thập (epoch millis), hỗ trợ lọc khoảng & sắp xếp |
| `FIELD_CONTENT_HASH` (`"content_hash"`) | `StoredField` | Có | Mã băm SHA-256 nội dung phục vụ kiểm tra thay đổi |

---

## 2. Lập chỉ mục (`LuceneIndexManager` & `MainIndexer`)

- **[`LuceneIndexManager.java`](src/main/java/edu/hust/search/index/LuceneIndexManager.java)**:
  - Cấu hình `IndexWriterConfig` với `RAMBufferSizeMB = 256.0` và `OpenMode.CREATE_OR_APPEND`.
  - Hỗ trợ `upsertDocument(DocumentModel)` (idempotent theo `FIELD_ID`), `indexBatch(List<DocumentModel>)`, `deleteDocumentById(String)` và `importFromJsonFile(Path)` (tự động nhận diện cả JSON array và JSON Lines).
  - Cung cấp `getIndexStats()` trả về [`IndexStats.java`](src/main/java/edu/hust/search/index/IndexStats.java).
- **[`MainIndexer.java`](src/main/java/edu/hust/search/index/MainIndexer.java)**:
  - Chạy trực tiếp từ thư mục gốc dự án để nạp dữ liệu JSON/JSONL đã bóc tách vào `storage/lucene_index`:
    ```bash
    ./mvnw -pl lucene-core-module exec:java -Dexec.mainClass="edu.hust.search.index.MainIndexer"
    ```
  - Hỗ trợ truyền tùy chọn đường dẫn file JSON và thư mục chỉ mục qua tham số dòng lệnh:
    ```bash
    ./mvnw -pl lucene-core-module exec:java \
      -Dexec.mainClass="edu.hust.search.index.MainIndexer" \
      -Dexec.args="storage/json_data/parsed_documents.json storage/lucene_index"
    ```

---

## 3. Lõi tìm kiếm, Xếp hạng & Trích đoạn

### `QueryBuilderHelper`
[`QueryBuilderHelper.java`](src/main/java/edu/hust/search/query/QueryBuilderHelper.java) chuyển truy vấn thô thành cây `Query` của Lucene:
- **Phân tích truy vấn**: tách token và loại bỏ stopwords qua `VietnameseLuceneAnalyzer`.
- **Cấu trúc `BooleanQuery`**:
  - `Occur.MUST`: từ khóa bắt buộc xuất hiện (trong `title` hoặc `content`).
  - `Occur.SHOULD`: từ khóa phụ trợ cộng điểm xếp hạng trong `buildAdvancedQuery(...)`, đồng thời tự động cộng thêm `PhraseQuery` boost (cho cả `title` và `content`) khi truy vấn có từ 2 token trở lên.
  - `Occur.FILTER`: lọc chính xác theo `subdomain` mà không làm sai lệch điểm số BM25.
- **Field Boosting**: mặc định `DEFAULT_TITLE_BOOST = 2.0f`, `DEFAULT_CONTENT_BOOST = 1.0f`.

### `LuceneSearchService`
[`LuceneSearchService.java`](src/main/java/edu/hust/search/query/LuceneSearchService.java) thực thi tìm kiếm trên `FSDirectory` hoặc `ByteBuffersDirectory`:
- **Mô hình xếp hạng**: `BM25Similarity`.
- **Tự động làm mới chỉ mục**: gọi `refreshReader()` (`DirectoryReader.openIfChanged(...)`) trước mỗi truy vấn để nhận dữ liệu mới mà không cần khởi động lại ứng dụng.
- **Phân trang an toàn (`searchPaged`)**: cắt `ScoreDoc[]` theo `(page, pageSize)` với trần bảo vệ `MAX_TOP_K = 10_000`, trả về [`SearchResponseDTO.java`](src/main/java/edu/hust/search/query/SearchResponseDTO.java) gồm `totalHits`, `page`, `pageSize`, `executionTimeMs` và danh sách [`SearchResultDTO.java`](src/main/java/edu/hust/search/query/SearchResultDTO.java).
- **Tiêu đề & Đoạn trích (`snippet`)**:
  - Giữ nguyên **toàn bộ tiêu đề gốc (`title`)** để tránh bị cắt ngắn trên giao diện.
  - Dùng `Highlighter` với `SimpleHTMLFormatter("", "")`, `QueryScorer` và `SimpleSpanFragmenter` (160 ký tự) để chọn đoạn văn bản sạch liên quan nhất từ `content` (fallback về 160 ký tự đầu nếu không trích được đoạn khớp).

---

## 4. Tích hợp với các module khác

- **`web-app-module`**: khởi tạo bean `LuceneSearchService` trong `LuceneConfig` (mặc định đọc `storage/lucene_index`, có fallback `../storage/lucene_index`), gọi `searchPaged(keyword, subdomain, page, size)` qua `SearchService` và phục vụ REST API `GET /api/search`.
- **`evaluation-module`**: mở chỉ mục ở chế độ read-only, dùng `VietnameseLuceneAnalyzer` và `QueryBuilderHelper.buildAdvancedQuery(...)` để đánh giá `MAP@50` trên 25 câu truy vấn (`test_queries.json`) và 118 nhãn đánh giá (`ground_truth_relevance.csv`).

---

## 5. Bộ kiểm thử tự động (20 test cases)

Toàn bộ unit test chạy độc lập trong bộ nhớ (`ByteBuffersDirectory`) hoặc thư mục tạm (`@TempDir`), không cần mạng hay chỉ mục sẵn có:

- **[`LuceneIndexManagerTest`](src/test/java/edu/hust/search/index/LuceneIndexManagerTest.java) (6 tests)**:
  - Kiểm thử `VietnameseLuceneAnalyzer` (giữ `_`, chuẩn hóa chữ thường, bỏ dấu câu và stopwords).
  - Đánh chỉ mục hàng loạt 1.050 tài liệu và kiểm tra `IndexStats`.
  - Upsert idempotent theo `id` (cập nhật không làm tăng `numDocs`).
  - Import từ file JSON.
  - Truy vấn khoảng `LongPoint` và sắp xếp `NumericDocValuesField` theo `crawled_date`.
  - Xóa tài liệu theo `id`.
- **[`QueryBuilderHelperTest`](src/test/java/edu/hust/search/query/QueryBuilderHelperTest.java) (6 tests)**:
  - Tách token & lọc stopwords, `BooleanQuery` (`MUST` / `SHOULD`), bộ lọc `subdomain` (`FILTER`), `buildAdvancedQuery` có Title Boost và xử lý truy vấn rỗng (`MatchAllDocsQuery`).
- **[`LuceneSearchServiceTest`](src/test/java/edu/hust/search/query/LuceneSearchServiceTest.java) (8 tests)**:
  - Tìm kiếm cơ bản, Title Boosting (khớp tiêu đề điểm BM25 cao hơn khớp nội dung), tìm kiếm nâng cao `MUST` + `SHOULD`, lọc `subdomain`, giữ nguyên tiêu đề đầy đủ & trích đoạn sạch không chứa `<mark>`, phân trang (`searchPaged`), bảo toàn từ ghép tiếng Việt + `PhraseQuery` boost và kiểm tra tốc độ phản hồi (< 100ms).
