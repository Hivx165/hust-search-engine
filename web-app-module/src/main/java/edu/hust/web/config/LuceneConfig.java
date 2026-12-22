package edu.hust.web.config;

import edu.hust.search.query.LuceneSearchService;

import org.apache.lucene.index.DirectoryReader;
import org.apache.lucene.store.Directory;
import org.apache.lucene.store.FSDirectory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.Files;

@Configuration
public class LuceneConfig {

    @Bean
    public LuceneSearchService luceneSearchService(
            @Value("${lucene.index.path:storage/lucene_index}") String indexPath)
            throws IOException {
        Path rawPath = Paths.get(indexPath);
        Path path = rawPath.toAbsolutePath().normalize();

        // Fallback to parent directory when launched from web-app-module/ (e.g. mvnw -pl web-app-module spring-boot:run)
        if (!Files.isDirectory(path) && !rawPath.isAbsolute()) {
            Path parentCandidate = Paths.get("..").resolve(rawPath).toAbsolutePath().normalize();
            if (Files.isDirectory(parentCandidate)) {
                path = parentCandidate;
            }
        }

        if (!Files.isDirectory(path)) {
            throw new IOException("Không tìm thấy thư mục Lucene index: " + path);
        }

        try (Directory directory = FSDirectory.open(path)) {
            if (!DirectoryReader.indexExists(directory)) {
                throw new IOException("Không tìm thấy Lucene index hợp lệ tại: " + path);
            }
        }

        return new LuceneSearchService(path);
    }
}