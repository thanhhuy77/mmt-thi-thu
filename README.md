# Web Kiểm Tra Trắc Nghiệm — Mạng Máy Tính Căn Bản (NEES330380)

Ứng dụng web ôn thi trắc nghiệm **không giới hạn thời gian**, trích xuất đầy đủ **396 câu hỏi + 49 câu có hình sơ đồ** từ ngân hàng đề thi Moodle.

## Cách mở nhanh
- **Cách 1 (Khuyên dùng, không cần cài đặt):** Nhấp đúp trực tiếp vào file `index.html` để mở trên trình duyệt (Chrome, Edge, Firefox...).
- **Cách 2 (Chạy qua server nội bộ):** Mở terminal trong thư mục này và chạy:
  ```powershell
  python -m http.server 8080
  ```
  Sau đó truy cập `http://localhost:8080`.

## Tính năng chính
- **Bài kiểm tra Tổng hợp Tất cả:** Toàn bộ 396 câu (hoặc bản tinh gọn ẩn câu trùng lặp) kèm bảng phân tích độ chính xác theo từng chương sau khi nộp bài.
- **Bài kiểm tra theo từng chương:**
  - Phần 0: Câu hỏi Ghép nối tổng hợp (12 câu)
  - Chương 1: Tổng quan về Mạng máy tính (138 câu)
  - Chương 2: Địa chỉ IP (57 câu)
  - Chương 3: Các kỹ thuật phổ biến trên hạ tầng mạng (99 câu)
  - Chương 4: Dịch vụ mạng (44 câu)
  - Chương 5: Các mô hình quản trị hệ thống mạng (28 câu)
  - Chương 6: An ninh mạng (18 câu)
- **Không giới hạn thời gian:** Đồng hồ chỉ đếm tăng dần để theo dõi tốc độ, không tự nộp bài, tự động lưu tiến độ (`localStorage`).
- **2 chế độ làm bài:** Luyện tập (xem đáp án ngay) & Thi thử (nộp bài mới chấm).
- **2 chế độ đáp án cho ~25 câu lỗi Moodle (`⚠️`):** Chấm theo *Chuẩn kỹ thuật* hoặc *Key Moodle gốc*, kèm hộp giải thích đối chiếu rõ ràng.
- **Ôn tập thông minh:** Làm lại câu sai, luyện riêng nhóm câu bẫy `⚠️`, nhóm câu có sơ đồ (hỗ trợ nhấn vào hình để phóng to), nhóm câu chọn nhiều đáp án.
