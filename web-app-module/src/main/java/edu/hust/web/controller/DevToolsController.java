package edu.hust.web.controller;

import edu.hust.search.query.SearchResponseDTO;
import edu.hust.web.dto.SearchResponse;
import edu.hust.web.service.DevIndexService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/dev")
public class DevToolsController {

    private final DevIndexService devIndexService;

    public DevToolsController(DevIndexService devIndexService) {
        this.devIndexService = devIndexService;
    }

    @GetMapping("/status")
    public DevIndexService.DevIndexStats status() {
        return devIndexService.getStatus();
    }

    @PostMapping("/index/upload")
    public ResponseEntity<?> indexUpload(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn file JSON hợp lệ."));
        }
        try {
            DevIndexService.DevIndexStats stats = devIndexService.indexFromStream(
                    file.getInputStream(), file.getOriginalFilename());
            return ResponseEntity.ok(stats);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("message", "Lỗi khi lập chỉ mục: " + e.getMessage()));
        }
    }

    @GetMapping("/search")
    public SearchResponse search(
            @RequestParam(name = "keyword", required = false, defaultValue = "") String keyword,
            @RequestParam(name = "page", defaultValue = "1") int page,
            @RequestParam(name = "size", defaultValue = "10") int size) {
        long start = System.currentTimeMillis();
        SearchResponseDTO res = devIndexService.search(keyword, page, size);
        long elapsed = System.currentTimeMillis() - start;
        int validSize = Math.max(1, res.getPageSize());
        int totalPages = (int) Math.ceil((double) res.getTotalHits() / validSize);
        return new SearchResponse(
                keyword,
                (int) res.getTotalHits(),
                res.getPage(),
                totalPages,
                elapsed,
                res.getResults());
    }
}
