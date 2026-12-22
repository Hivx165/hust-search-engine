# HUST Search Evaluation Report

- Generated: 2026-12-23T06:58:21.754071368+07:00
- Index: `storage/lucene_index` (opened read-only)
- Cutoff: Top-50
- Queries: 25
- Ground-truth judgments: 118 (87 relevant, 31 non-relevant)

## Aggregate result

| Ranking mode | MAP@50 |
| --- | ---: |
| BASELINE | 0.5849 |
| TITLE_BOOST_SHOULD | 0.5881 |

The boosted configuration changed MAP@50 by **+0.0033** relative to BASELINE. Per-query AP improved for 8 queries, was unchanged for 5, and decreased for 12.

## AP by query

| Query ID | Query | BASELINE AP@50 | TITLE_BOOST_SHOULD AP@50 |
| --- | --- | ---: | ---: |
| Q01 | tuyển sinh đại học | 0.2992 | 0.4694 |
| Q02 | học bổng sinh viên | 0.5357 | 0.4242 |
| Q03 | đăng ký học phần | 0.6806 | 0.5556 |
| Q04 | nghiên cứu khoa học sinh viên | 0.6361 | 0.5238 |
| Q05 | đánh giá tư duy | 0.6250 | 0.6000 |
| Q06 | đồ án tốt nghiệp | 0.3738 | 0.3811 |
| Q07 | lịch thi học kỳ | 0.4709 | 0.9167 |
| Q08 | học bổng khuyến khích | 0.5561 | 0.9029 |
| Q09 | hội nghị khoa học | 0.0766 | 0.0903 |
| Q10 | khởi nghiệp sinh viên | 0.3702 | 0.1553 |
| Q11 | tuyển sinh cao học | 0.7500 | 0.6250 |
| Q12 | seminar khoa học | 0.2231 | 0.4125 |
| Q13 | thực tập doanh nghiệp | 0.5193 | 0.5193 |
| Q14 | chuyển đổi số giáo dục | 0.8095 | 0.6984 |
| Q15 | hợp tác quốc tế | 0.6604 | 0.7500 |
| Q16 | ngày hội việc làm | 0.9167 | 0.9167 |
| Q17 | chương trình đào tạo đại học | 0.4889 | 0.3207 |
| Q18 | đăng ký tốt nghiệp | 0.8167 | 0.7929 |
| Q19 | quy chế tuyển sinh | 0.7500 | 0.7500 |
| Q20 | điều khiển tự động hóa | 0.4588 | 0.3366 |
| Q21 | vật liệu tiên tiến | 0.8611 | 0.8333 |
| Q22 | câu lạc bộ khởi nghiệp | 0.5000 | 0.5000 |
| Q23 | đăng ký học kỳ | 1.0000 | 1.0000 |
| Q24 | hội thảo quốc tế | 0.2931 | 0.3125 |
| Q25 | bảo vệ tốt nghiệp đại học | 0.9500 | 0.9167 |
| **MAP@50** | **Aggregate** | **0.5849** | **0.5881** |

## Interpretation and limitations

- AP counts only explicitly judged relevant IDs; retrieved but unjudged documents do not contribute to the relevant numerator. An unjudged document is not evidence of true irrelevance, so incomplete qrels can bias the measured score.
- The 118 judgments cover a sample of the retrieved documents, not every document in the index. MAP should therefore be read as a result on this labeled 25-query sample, not as a complete relevance assessment of the corpus.
- BASELINE omits the optional SHOULD clause; TITLE_BOOST_SHOULD uses the benchmark's title-boosted SHOULD configuration. Both use the same queries, index, qrels, and Top-50 cutoff.
- The AP and MAP charts and machine-readable values are in `ap_at_50_comparison.svg`, `map_at_50_comparison.svg`, and `ap_at_50.csv`.
