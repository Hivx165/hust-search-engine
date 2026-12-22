package edu.hust.parser;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;

public class BatchParser {

    private static final String DEFAULT_DB_PATH = "storage/crawler.db";
    private static final String DEFAULT_OUTPUT_PATH = "storage/json_data/parsed_documents.json";

    // 1. Đối tượng DTO lưu trữ dữ liệu sạch cuối cùng để truyền cho Lucene
    public static class ParsedDocumentDTO {
        public String id;
        public String url;
        public String title;
        public String subdomain;
        public String cleanContent;
        public String fileType;
        public String crawledAt;
        public String contentHash;

        public ParsedDocumentDTO(String url, String title, String subdomain, String cleanContent) {
            this(sha256Hex(url), url, title, subdomain, cleanContent, "HTML", "", "");
        }

        public ParsedDocumentDTO(String id, String url, String title, String subdomain,
                                 String cleanContent, String fileType, String crawledAt, String contentHash) {
            this.id = id;
            this.url = url;
            this.title = title;
            this.subdomain = subdomain;
            this.cleanContent = cleanContent;
            this.fileType = fileType;
            this.crawledAt = crawledAt;
            this.contentHash = contentHash;
        }
    }

    /**
     * Hàm xử lý hàng loạt: Đọc từ Database, chạy qua toàn bộ Pipeline và trả về danh sách dữ liệu sạch.
     * @param dbPath Đường dẫn tới file SQLite (vd: "storage/crawler.db")
     */
    public static List<ParsedDocumentDTO> parseAllFromDatabase(String dbPath) {
        return parseAllFromDatabase(dbPath, false);
    }

    /**
     * Hàm xử lý hàng loạt có tùy chọn bật/tắt tách từ ghép VnCoreNLP.
     */
    public static List<ParsedDocumentDTO> parseAllFromDatabase(String dbPath, boolean enableSegmentation) {
        List<ParsedDocumentDTO> results = new ArrayList<>();
        Path storageRoot = resolveStorageRoot(dbPath);

        try {
            VietnameseSegmenter segmenter = null;
            if (enableSegmentation) {
                try {
                    System.out.println("[INFO] Đang khởi tạo bộ model tách từ Tiếng Việt VnCoreNLP...");
                    segmenter = new VietnameseSegmenter();
                    System.out.println("[INFO] Khởi tạo VnCoreNLP hoàn tất.");
                } catch (Exception e) {
                    System.err.println("[WARN] Không thể khởi tạo VnCoreNLP (" + e.getMessage()
                            + "). Tiếp tục parse không nối gạch dưới để khớp truy vấn tìm kiếm.");
                }
            }

            StopwordFilter stopwordFilter = new StopwordFilter();
            System.out.println("[INFO] Bắt đầu xử lý dữ liệu từ: " + dbPath);

            String jdbcUrl = "jdbc:sqlite:" + dbPath;
            try (Connection conn = DriverManager.getConnection(jdbcUrl)) {
                java.util.Set<String> productionContentHashes = new java.util.HashSet<>();
                String prodHashSql = "SELECT DISTINCT content_hash FROM crawled_pages "
                        + "WHERE content_hash IS NOT NULL AND content_hash <> '' "
                        + "AND lower(subdomain) NOT LIKE '%-dev.%' AND lower(subdomain) NOT LIKE 'dev.%'";
                try (PreparedStatement hp = conn.prepareStatement(prodHashSql);
                     ResultSet hrs = hp.executeQuery()) {
                    while (hrs.next()) {
                        productionContentHashes.add(hrs.getString(1));
                    }
                }

                java.util.Set<String> httpsUrls = new java.util.HashSet<>();
                try (PreparedStatement up = conn.prepareStatement(
                        "SELECT url FROM crawled_pages WHERE url LIKE 'https://%'");
                     ResultSet urs = up.executeQuery()) {
                    while (urs.next()) {
                        httpsUrls.add(urs.getString(1));
                    }
                }

                String sql = "SELECT url, title, subdomain, local_path, content_type, last_scraped_at, content_hash "
                        + "FROM crawled_pages WHERE local_path IS NOT NULL";
                try (PreparedStatement pstmt = conn.prepareStatement(sql);
                     ResultSet rs = pstmt.executeQuery()) {

                    int count = 0;
                    int missingFiles = 0;
                    int skippedDevDuplicates = 0;
                    int skippedHttpDuplicates = 0;
                    while (rs.next()) {
                        String url = rs.getString("url");
                        String title = rs.getString("title");
                        String subdomain = rs.getString("subdomain");
                        String localPath = rs.getString("local_path");
                        String contentType = rs.getString("content_type");
                        String lastScrapedAt = rs.getString("last_scraped_at");
                        String contentHash = rs.getString("content_hash");

                        if (url != null && url.startsWith("http://")
                                && httpsUrls.contains("https://" + url.substring("http://".length()))) {
                            skippedHttpDuplicates++;
                            continue;
                        }

                        String subLower = subdomain != null ? subdomain.trim().toLowerCase() : "";
                        boolean isDevSubdomain = subLower.contains("-dev.") || subLower.startsWith("dev.");
                        if (isDevSubdomain && contentHash != null && productionContentHashes.contains(contentHash)) {
                            skippedDevDuplicates++;
                            continue;
                        }

                        Path resolvedPath = resolveLocalPath(localPath, storageRoot);
                        if (resolvedPath == null || !Files.isRegularFile(resolvedPath)) {
                            missingFiles++;
                            continue;
                        }

                        // Bước 1: Trích xuất Text thô từ file HTML/PDF/DOCX
                        String text = extractTextFromFile(resolvedPath);

                        if (text != null && !text.isBlank()) {
                            // Bước 2: Chuẩn hóa khoảng trắng
                            text = text.replaceAll("\\s+", " ").trim();

                            // Bước 3: Tách từ Tiếng Việt (tùy chọn)
                            String processedText = (segmenter != null) ? segmenter.segmentText(text) : text;

                            // Bước 4: Lọc bỏ từ vô nghĩa (Stopwords) khi bật segmentation;
                            // giữ nguyên câu tự nhiên giúp snippet hiển thị đẹp hơn trên Web UI
                            // (VietnameseLuceneAnalyzer đã có StopFilter riêng khi index/search).
                            String finalCleanText = (segmenter != null)
                                    ? stopwordFilter.removeStopwords(processedText)
                                    : processedText;

                            String safeTitle = normalizeTitle(title, url);
                            String fileType = detectFileType(resolvedPath, contentType);
                            String id = sha256Hex(url);

                            results.add(new ParsedDocumentDTO(
                                    id,
                                    url,
                                    safeTitle,
                                    subdomain != null ? subdomain.trim() : "",
                                    finalCleanText,
                                    fileType,
                                    lastScrapedAt != null ? lastScrapedAt : "",
                                    contentHash != null ? contentHash : ""));
                            count++;

                            if (count % 500 == 0) {
                                System.out.println("[PROGRESS] Đã xử lý " + count + " bài viết...");
                            }
                        }
                    }
                    System.out.println("[SUCCESS] Hoàn tất! Tổng số bài viết sạch thu được: " + count
                            + " (bỏ qua " + missingFiles + " file thiếu, "
                            + skippedDevDuplicates + " bản trùng dev, "
                            + skippedHttpDuplicates + " bản trùng http/https).");
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
        return results;
    }

    /**
     * Xuất danh sách tài liệu đã parse ra file JSON Lines (mỗi dòng 1 object JSON)
     * tương thích trực tiếp với LuceneIndexManager.importFromJsonFile().
     */
    public static void writeJsonLines(List<ParsedDocumentDTO> docs, Path outputPath) throws IOException {
        Path parent = outputPath.toAbsolutePath().getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        try (BufferedWriter writer = Files.newBufferedWriter(outputPath, StandardCharsets.UTF_8)) {
            for (ParsedDocumentDTO doc : docs) {
                writer.write('{');
                writer.write("\"id\":");
                writer.write(toJsonString(doc.id));
                writer.write(",\"url\":");
                writer.write(toJsonString(doc.url));
                writer.write(",\"title\":");
                writer.write(toJsonString(doc.title));
                writer.write(",\"subdomain\":");
                writer.write(toJsonString(doc.subdomain));
                writer.write(",\"content\":");
                writer.write(toJsonString(doc.cleanContent));
                writer.write(",\"file_type\":");
                writer.write(toJsonString(doc.fileType));
                writer.write(",\"crawled_at\":");
                writer.write(toJsonString(doc.crawledAt));
                writer.write(",\"content_hash\":");
                writer.write(toJsonString(doc.contentHash));
                writer.write('}');
                writer.newLine();
            }
        }
    }

    /**
     * Ánh xạ local_path (kể cả đường dẫn Windows cũ trong crawler.db) sang đường dẫn thực tế trên máy hiện tại.
     */
    static Path resolveLocalPath(String localPath, Path storageRoot) {
        if (localPath == null || localPath.isBlank()) {
            return null;
        }
        Path direct = Paths.get(localPath);
        if (Files.isRegularFile(direct)) {
            return direct;
        }

        String normalized = localPath.replace('\\', '/');
        String marker = "/storage/";
        int idx = normalized.toLowerCase().lastIndexOf(marker);
        if (idx >= 0) {
            String relative = normalized.substring(idx + marker.length());
            Path candidate = storageRoot.resolve(relative).normalize();
            if (Files.isRegularFile(candidate)) {
                return candidate;
            }
        } else if (normalized.toLowerCase().startsWith("storage/")) {
            String relative = normalized.substring("storage/".length());
            Path candidate = storageRoot.resolve(relative).normalize();
            if (Files.isRegularFile(candidate)) {
                return candidate;
            }
        }

        int lastSlash = normalized.lastIndexOf('/');
        String fileName = (lastSlash >= 0) ? normalized.substring(lastSlash + 1) : normalized;
        Path inRawHtml = storageRoot.resolve("raw_html").resolve(fileName);
        if (Files.isRegularFile(inRawHtml)) {
            return inRawHtml;
        }
        Path inRawFiles = storageRoot.resolve("raw_files").resolve(fileName);
        if (Files.isRegularFile(inRawFiles)) {
            return inRawFiles;
        }
        return null;
    }

    private static Path resolveStorageRoot(String dbPath) {
        Path parent = Paths.get(dbPath).toAbsolutePath().normalize().getParent();
        return parent != null ? parent : Paths.get("storage").toAbsolutePath().normalize();
    }

    static String normalizeTitle(String title, String url) {
        String candidate = (title != null) ? title.trim() : "";
        if (!candidate.isEmpty() && !candidate.startsWith("http://") && !candidate.startsWith("https://")) {
            return candidate;
        }
        String source = !candidate.isEmpty() ? candidate : (url != null ? url : "");
        try {
            String path = java.net.URI.create(source).getRawPath();
            if (path != null && !path.isBlank()) {
                String[] parts = path.split("/");
                for (int i = parts.length - 1; i >= 0; i--) {
                    if (!parts[i].isBlank()) {
                        String decoded = java.net.URLDecoder.decode(parts[i], StandardCharsets.UTF_8);
                        if (!decoded.isBlank()) {
                            return decoded;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Fallback to raw URL
        }
        return source;
    }

    private static String detectFileType(Path path, String contentType) {
        String name = path.getFileName().toString().toLowerCase();
        if (name.endsWith(".pdf")) return "PDF";
        if (name.endsWith(".docx")) return "DOCX";
        if (name.endsWith(".doc")) return "DOC";
        if (name.endsWith(".xlsx")) return "XLSX";
        if (name.endsWith(".html") || name.endsWith(".htm")) return "HTML";
        if (contentType != null && contentType.toLowerCase().contains("pdf")) return "PDF";
        return "HTML";
    }

    private static String sha256Hex(String input) {
        if (input == null) {
            return "";
        }
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    private static String toJsonString(String value) {
        if (value == null) {
            return "\"\"";
        }
        StringBuilder sb = new StringBuilder(value.length() + 16);
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    /**
     * Hàm phụ trợ: Đọc file dựa vào đuôi mở rộng
     */
    private static String extractTextFromFile(Path path) {
        try {
            if (!Files.exists(path)) return null;

            String name = path.getFileName().toString().toLowerCase();

            // Phân nhánh dựa theo định dạng file
            if (name.endsWith(".html") || name.endsWith(".htm")) {
                String html = readHtmlWithFallback(path);
                return HtmlContentCleaner.cleanHtml(html);

            } else if (name.endsWith(".pdf") || name.endsWith(".docx") || name.endsWith(".doc")) {
                try (InputStream stream = Files.newInputStream(path)) {
                    return TikaDocumentExtractor.extractTextFromStream(stream);
                }
            }
        } catch (Exception e) {
            System.err.println("[ERROR] Lỗi khi trích xuất file: " + path + " (" + e.getMessage() + ")");
        }
        return null;
    }

    private static String readHtmlWithFallback(Path path) throws IOException {
        try {
            return Files.readString(path, StandardCharsets.UTF_8);
        } catch (java.nio.charset.MalformedInputException e) {
            return Files.readString(path, StandardCharsets.ISO_8859_1);
        }
    }

    // Hàm Main để chạy pipeline parse và xuất JSON cho MainIndexer
    public static void main(String[] args) throws IOException {
        String dbPath = DEFAULT_DB_PATH;
        Path outputPath = Paths.get(DEFAULT_OUTPUT_PATH);
        boolean enableSegmentation = false;

        for (int i = 0; i < args.length; i++) {
            if ("--segment".equals(args[i])) {
                enableSegmentation = true;
            } else if ("--db".equals(args[i]) && i + 1 < args.length) {
                dbPath = args[++i];
            } else if ("--out".equals(args[i]) && i + 1 < args.length) {
                outputPath = Paths.get(args[++i]);
            }
        }

        List<ParsedDocumentDTO> parsedDocs = parseAllFromDatabase(dbPath, enableSegmentation);
        writeJsonLines(parsedDocs, outputPath);
        System.out.println("[EXPORT] Đã xuất " + parsedDocs.size() + " tài liệu ra: " + outputPath.toAbsolutePath());

        if (!parsedDocs.isEmpty()) {
            System.out.println("\n=== NGHIỆM THU KẾT QUẢ ĐẦU RA ===");
            ParsedDocumentDTO doc = parsedDocs.get(0);
            System.out.println("ID        : " + doc.id);
            System.out.println("URL       : " + doc.url);
            System.out.println("Tiêu đề   : " + doc.title);
            System.out.println("Subdomain : " + doc.subdomain);
            System.out.println("Nội dung  : " +
                    (doc.cleanContent.length() > 250 ? doc.cleanContent.substring(0, 250) + "..." : doc.cleanContent));
        }
    }
}