package edu.hust.web.service;

import edu.hust.search.query.SearchResponseDTO;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class DevIndexServiceTest {

    @Test
    void indexesFourFieldJsonArrayWithoutIdAndSearchesDescAndContent() throws Exception {
        String sampleJson = """
                [
                  {
                    "url": "https://hust.edu.vn",
                    "title": "ĐHBKHN",
                    "content": "Đại học Bách khoa Hà Nội đào tạo kỹ sư tài năng",
                    "desc": "Trang chủ chính thức của BKHN"
                  },
                  {
                    "url": "https://soict.hust.edu.vn/nckh",
                    "title": "Nghiên cứu khoa học sinh viên",
                    "content": "Thông báo hội nghị nghiên cứu khoa học sinh viên năm 2026",
                    "desc": "Trường Công nghệ Thông tin và Truyền thông"
                  }
                ]
                """;

        DevIndexService service = new DevIndexService();
        try {
            DevIndexService.DevIndexStats stats = service.indexFromStream(
                    new ByteArrayInputStream(sampleJson.getBytes(StandardCharsets.UTF_8)),
                    "teacher_sample.json");

            assertTrue(stats.ready());
            assertEquals(2, stats.indexedDocs());
            assertEquals(0, stats.skippedDocs());
            assertTrue(stats.indexingTimeMs() >= 1L);
            assertTrue(stats.indexSizeBytes() > 0L);

            // Tìm theo nội dung trong content
            SearchResponseDTO res1 = service.search("nghiên cứu khoa học", 1, 10);
            assertEquals(1, res1.getTotalHits());
            assertEquals("https://soict.hust.edu.vn/nckh", res1.getResults().get(0).getUrl());

            // Tìm theo văn bản giới thiệu trong desc
            SearchResponseDTO res2 = service.search("trang chủ", 1, 10);
            assertEquals(1, res2.getTotalHits());
            assertEquals("https://hust.edu.vn", res2.getResults().get(0).getUrl());
        } finally {
            service.shutdown();
        }
    }
}
