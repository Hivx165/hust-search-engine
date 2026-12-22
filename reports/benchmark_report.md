# HUST Search Evaluation Report

- Generated: 2026-12-22T19:26:30.645537586+07:00
- Index: `storage/lucene_index` (opened read-only)
- Cutoff: Top-50
- Queries: 25
- Ground-truth judgments: 119 (88 relevant, 31 non-relevant)

## Aggregate result

| Ranking mode | MAP@50 |
| --- | ---: |
| BASELINE | 0.5925 |
| TITLE_BOOST_SHOULD | 0.5788 |

The boosted configuration changed MAP@50 by **-0.0137** relative to BASELINE. Per-query AP improved for 4 queries, was unchanged for 7, and decreased for 14.

## AP by query

| Query ID | Query | BASELINE AP@50 | TITLE_BOOST_SHOULD AP@50 |
| --- | --- | ---: | ---: |
| Q01 | tuyển sinh đại học | 0.2784 | 0.2589 |
| Q02 | học bổng sinh viên | 0.5909 | 0.6111 |
| Q03 | đăng ký học phần | 0.7222 | 0.7222 |
| Q04 | nghiên cứu khoa học sinh viên | 0.6361 | 0.6159 |
| Q05 | đánh giá tư duy | 0.6000 | 0.5909 |
| Q06 | đồ án tốt nghiệp | 0.3902 | 0.3811 |
| Q07 | lịch thi học kỳ | 0.5694 | 0.6095 |
| Q08 | học bổng khuyến khích | 0.8583 | 0.8444 |
| Q09 | hội nghị khoa học | 0.1227 | 0.1564 |
| Q10 | khởi nghiệp sinh viên | 0.3702 | 0.3577 |
| Q11 | tuyển sinh cao học | 0.6667 | 0.6667 |
| Q12 | seminar khoa học | 0.3798 | 0.2505 |
| Q13 | thực tập doanh nghiệp | 0.5193 | 0.5193 |
| Q14 | chuyển đổi số giáo dục | 0.7917 | 0.6667 |
| Q15 | hợp tác quốc tế | 0.6458 | 0.6338 |
| Q16 | ngày hội việc làm | 0.6095 | 0.5917 |
| Q17 | chương trình đào tạo đại học | 0.4798 | 0.4798 |
| Q18 | đăng ký tốt nghiệp | 0.6722 | 0.6500 |
| Q19 | quy chế tuyển sinh | 0.8056 | 0.8056 |
| Q20 | điều khiển tự động hóa | 0.4625 | 0.4588 |
| Q21 | vật liệu tiên tiến | 0.8611 | 0.8409 |
| Q22 | câu lạc bộ khởi nghiệp | 0.5000 | 0.5000 |
| Q23 | đăng ký học kỳ | 1.0000 | 1.0000 |
| Q24 | hội thảo quốc tế | 0.3641 | 0.3655 |
| Q25 | bảo vệ tốt nghiệp đại học | 0.9167 | 0.8929 |
| **MAP@50** | **Aggregate** | **0.5925** | **0.5788** |

## Interpretation and limitations

- AP counts only explicitly judged relevant IDs; retrieved but unjudged documents do not contribute to the relevant numerator. An unjudged document is not evidence of true irrelevance, so incomplete qrels can bias the measured score.
- The 119 judgments cover a sample of the retrieved documents, not every document in the index. MAP should therefore be read as a result on this labeled 25-query sample, not as a complete relevance assessment of the corpus.
- BASELINE omits the optional SHOULD clause; TITLE_BOOST_SHOULD uses the benchmark's title-boosted SHOULD configuration. Both use the same queries, index, qrels, and Top-50 cutoff.
- The AP and MAP charts and machine-readable values are in `ap_at_50_comparison.svg`, `map_at_50_comparison.svg`, and `ap_at_50.csv`.
