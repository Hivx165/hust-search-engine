package edu.hust.parser;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class ParserModuleTest {

    @Test
    void htmlContentCleanerRemovesScriptsNavAndWordPressNoise() {
        String html = "<html><body>"
                + "<a class=\"skip-link\" href=\"#main\">Skip to content</a>"
                + "<div class=\"breadcrumbs\">Trang chủ » Tin tức</div>"
                + "<header>Menu chính</header>"
                + "<script>alert('xss')</script>"
                + "<main><h1>Học bổng HUST</h1><p>Thông báo học bổng khuyến khích.</p></main>"
                + "<footer>Bản quyền HUST</footer>"
                + "</body></html>";

        String cleaned = HtmlContentCleaner.cleanHtml(html);

        assertTrue(cleaned.contains("Học bổng HUST"));
        assertTrue(cleaned.contains("Thông báo học bổng khuyến khích."));
        assertFalse(cleaned.contains("Skip to content"));
        assertFalse(cleaned.contains("Trang chủ"));
        assertFalse(cleaned.contains("Menu chính"));
        assertFalse(cleaned.contains("alert"));
        assertFalse(cleaned.contains("Bản quyền HUST"));
    }

    @Test
    void htmlContentCleanerHandlesNullAndBlankSafely() {
        assertEquals("", HtmlContentCleaner.cleanHtml(null));
        assertEquals("", HtmlContentCleaner.cleanHtml("   "));
    }

    @Test
    void stopwordFilterRemovesVietnameseStopwords() throws IOException {
        StopwordFilter filter = new StopwordFilter();
        String result = filter.removeStopwords("Sinh viên và giảng viên của Đại học Bách khoa");

        assertTrue(result.contains("Sinh"));
        assertTrue(result.contains("viên"));
        assertFalse(result.contains(" và "));
        assertFalse(result.contains(" của "));
    }

    @Test
    void batchParserResolvesWindowsLocalPathToPortableStorage(@TempDir Path tempStorage) throws IOException {
        Path rawHtml = tempStorage.resolve("raw_html");
        Files.createDirectories(rawHtml);
        Path target = rawHtml.resolve("sample.html");
        Files.writeString(target, "<html><body>OK</body></html>");

        String windowsPath = "C:\\Users\\demo\\Downloads\\hust-search-engine\\storage\\raw_html\\sample.html";
        Path resolved = BatchParser.resolveLocalPath(windowsPath, tempStorage);

        assertEquals(target, resolved);
    }
}
