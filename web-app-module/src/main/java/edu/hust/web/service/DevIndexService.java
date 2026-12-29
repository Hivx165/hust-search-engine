package edu.hust.web.service;

import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import edu.hust.search.index.LuceneIndexManager;
import edu.hust.search.model.DocumentModel;
import edu.hust.search.query.LuceneSearchService;
import edu.hust.search.query.SearchResponseDTO;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.stream.Stream;

/**
 * Dịch vụ Dev Tool phục vụ bảo vệ / kiểm thử:
 * - Nạp bất kỳ file JSON nào (JSON Array 4 trường url/title/content/desc hoặc JSON Lines)
 *   vào một thư mục chỉ mục riêng (storage/dev_lucene_index) mà không ảnh hưởng chỉ mục chính.
 * - Đo chính xác số bản ghi, thời gian lập chỉ mục, dung lượng chỉ mục và hỗ trợ tìm kiếm trực tiếp.
 */
@Service
public class DevIndexService {

    private static final Logger log = LoggerFactory.getLogger(DevIndexService.class);
    private static final int BATCH_SIZE = 1000;

    public record DevIndexStats(
            boolean ready,
            String sourceName,
            int indexedDocs,
            int skippedDocs,
            long indexingTimeMs,
            long indexSizeBytes,
            String indexPath,
            String indexedAt
    ) {
        public static DevIndexStats empty(Path indexDir) {
            return new DevIndexStats(false, null, 0, 0, 0L, 0L, indexDir.toAbsolutePath().toString(), null);
        }
    }

    private final ObjectMapper objectMapper;
    private final Path devIndexDir;
    private LuceneSearchService devSearchService;
    private DevIndexStats currentStats;

    public DevIndexService() {
        this.objectMapper = new ObjectMapper();
        this.objectMapper.configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
        this.devIndexDir = resolveDevIndexDir();
        this.currentStats = DevIndexStats.empty(this.devIndexDir);
    }

    private Path resolveDevIndexDir() {
        Path direct = Paths.get("storage", "dev_lucene_index");
        if (Files.exists(Paths.get("storage"))) {
            return direct;
        }
        Path parent = Paths.get("..", "storage");
        if (Files.exists(parent)) {
            return parent.resolve("dev_lucene_index").normalize();
        }
        return direct;
    }

    public synchronized DevIndexStats getStatus() {
        return currentStats;
    }

    public synchronized DevIndexStats indexFromStream(InputStream inputStream, String sourceName) throws IOException {
        long startNanos = System.nanoTime();

        // Đóng SearchService cũ và xóa sạch thư mục chỉ mục dev trước khi lập chỉ mục mới
        closeDevSearchService();
        cleanDirectory(devIndexDir);
        Files.createDirectories(devIndexDir);

        int indexedCount = 0;
        int skippedCount = 0;

        try (LuceneIndexManager indexManager = new LuceneIndexManager(devIndexDir)) {
            JsonFactory factory = objectMapper.getFactory();
            try (JsonParser parser = factory.createParser(inputStream)) {
                JsonToken firstToken = parser.nextToken();
                if (firstToken == null) {
                    throw new IllegalArgumentException("File JSON rỗng, không có dữ liệu.");
                }

                List<DocumentModel> batch = new ArrayList<>(BATCH_SIZE);
                int rowIndex = 0;

                if (firstToken == JsonToken.START_ARRAY) {
                    // Định dạng JSON Array: [ { ... }, { ... } ]
                    while (parser.nextToken() != JsonToken.END_ARRAY) {
                        JsonNode node = objectMapper.readTree(parser);
                        rowIndex++;
                        DocumentModel model = toDocumentModel(node, rowIndex);
                        if (model != null) {
                            batch.add(model);
                            if (batch.size() >= BATCH_SIZE) {
                                indexedCount += indexManager.indexBatch(batch);
                                batch.clear();
                            }
                        } else {
                            skippedCount++;
                        }
                    }
                } else if (firstToken == JsonToken.START_OBJECT) {
                    // Định dạng JSON Lines (mỗi dòng 1 JSON object) hoặc 1 object đơn
                    JsonToken token = firstToken;
                    while (token == JsonToken.START_OBJECT) {
                        JsonNode node = objectMapper.readTree(parser);
                        rowIndex++;
                        DocumentModel model = toDocumentModel(node, rowIndex);
                        if (model != null) {
                            batch.add(model);
                            if (batch.size() >= BATCH_SIZE) {
                                indexedCount += indexManager.indexBatch(batch);
                                batch.clear();
                            }
                        } else {
                            skippedCount++;
                        }
                        token = parser.nextToken();
                    }
                } else {
                    throw new IllegalArgumentException("Định dạng JSON không hợp lệ (cần JSON Array [...] hoặc JSON Lines).");
                }

                if (!batch.isEmpty()) {
                    indexedCount += indexManager.indexBatch(batch);
                    batch.clear();
                }
            }
        }

        long elapsedMs = Math.max(1L, (System.nanoTime() - startNanos) / 1_000_000L);
        long sizeBytes = computeDirectorySize(devIndexDir);

        // Mở SearchService mới trên thư mục dev_lucene_index
        this.devSearchService = new LuceneSearchService(devIndexDir);
        this.currentStats = new DevIndexStats(
                indexedCount > 0,
                sourceName != null ? sourceName : "uploaded.json",
                indexedCount,
                skippedCount,
                elapsedMs,
                sizeBytes,
                devIndexDir.toAbsolutePath().toString(),
                Instant.now().toString()
        );

        log.info("DevIndexService indexed {} docs (skipped {}) from '{}' in {} ms ({} bytes)",
                indexedCount, skippedCount, sourceName, elapsedMs, sizeBytes);
        return this.currentStats;
    }

    public synchronized SearchResponseDTO search(String keyword, int page, int size) {
        long start = System.currentTimeMillis();
        int validPage = Math.max(1, page);
        int validSize = size <= 0 ? 10 : Math.min(size, 100);

        if (devSearchService == null || !currentStats.ready()) {
            return new SearchResponseDTO(keyword, 0L, validPage, validSize,
                    System.currentTimeMillis() - start, Collections.emptyList());
        }
        if (keyword == null || keyword.isBlank()) {
            return new SearchResponseDTO(keyword, 0L, validPage, validSize,
                    System.currentTimeMillis() - start, Collections.emptyList());
        }

        try {
            return devSearchService.searchPaged(keyword, null, validPage, validSize);
        } catch (Exception e) {
            log.error("Dev search failed for keyword='{}'", keyword, e);
            return new SearchResponseDTO(keyword, 0L, validPage, validSize,
                    System.currentTimeMillis() - start, Collections.emptyList());
        }
    }

    private DocumentModel toDocumentModel(JsonNode node, int rowIndex) {
        if (node == null || !node.isObject()) {
            return null;
        }
        String url = textOf(node, "url");
        String title = textOf(node, "title");
        String content = textOf(node, "content");
        String desc = textOf(node, "desc");
        if (desc.isEmpty()) {
            desc = textOf(node, "description");
        }

        // Kết hợp desc vào nội dung tìm kiếm nếu có và chưa nằm trong content
        String mergedContent;
        if (content.isEmpty()) {
            mergedContent = desc;
        } else if (!desc.isEmpty() && !content.contains(desc)) {
            mergedContent = desc + "\n" + content;
        } else {
            mergedContent = content;
        }

        if (url.isEmpty() && title.isEmpty() && mergedContent.isEmpty()) {
            return null;
        }

        String id = textOf(node, "id");
        if (id.isEmpty()) {
            id = !url.isEmpty() ? sha256(url) : "dev-doc-" + rowIndex;
        }

        String subdomain = textOf(node, "subdomain");
        if (subdomain.isEmpty() && !url.isEmpty()) {
            subdomain = extractHost(url);
        }

        String fileType = textOf(node, "file_type");
        if (fileType.isEmpty()) {
            fileType = detectFileType(url);
        }

        String crawledAt = textOf(node, "crawled_at");
        if (crawledAt.isEmpty()) {
            crawledAt = Instant.now().toString();
        }

        String contentHash = textOf(node, "content_hash");
        if (contentHash.isEmpty()) {
            contentHash = sha256(mergedContent);
        }

        if (title.isEmpty()) {
            title = !url.isEmpty() ? url : "Tài liệu #" + rowIndex;
        }

        return new DocumentModel(id, url, title, subdomain, mergedContent, fileType, crawledAt, contentHash);
    }

    private static String textOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return (v != null && !v.isNull()) ? v.asText("").trim() : "";
    }

    private static String extractHost(String url) {
        try {
            String host = URI.create(url).getHost();
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (Exception e) {
            return "";
        }
    }

    private static String detectFileType(String url) {
        String lower = url.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "PDF";
        if (lower.endsWith(".docx") || lower.endsWith(".doc")) return "DOCX";
        return "HTML";
    }

    private static String sha256(String input) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }

    private static void cleanDirectory(Path dir) throws IOException {
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                }
            });
        }
    }

    private static long computeDirectorySize(Path dir) {
        if (!Files.exists(dir)) return 0L;
        try (Stream<Path> walk = Files.walk(dir)) {
            return walk.filter(Files::isRegularFile)
                    .mapToLong(p -> {
                        try {
                            return Files.size(p);
                        } catch (IOException e) {
                            return 0L;
                        }
                    })
                    .sum();
        } catch (IOException e) {
            return 0L;
        }
    }

    private void closeDevSearchService() {
        if (this.devSearchService != null) {
            try {
                this.devSearchService.close();
            } catch (IOException ignored) {
            }
            this.devSearchService = null;
        }
    }

    @PreDestroy
    public synchronized void shutdown() {
        closeDevSearchService();
    }
}
