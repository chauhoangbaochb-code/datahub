# E-learning Data Hub - Tổng quan Ứng dụng & Nguyên tắc Hệ thống

## 1. Giới thiệu chung
**E-learning Data Hub** là một nền tảng quản trị dữ liệu tập trung, được thiết kế để xử lý, liên kết và phân tích kết quả học tập của học viên từ các báo cáo CSV xuất ra từ hệ thống E-learning. Ứng dụng cung cấp các bảng điều khiển (dashboard) trực quan, bộ lọc nâng cao và khả năng quản lý lịch sử tiến độ.

## 2. Các Tính năng Chính
### A. Bảng điều khiển (Dashboard)
*   **KPIs Tổng quan**: Hiển thị tổng số người dùng, lượt đăng ký, tỷ lệ hoàn thành trung bình và số lượng học viên chưa bắt đầu.
*   **Biểu đồ Phân tích**:
    *   **Xu hướng hoàn thành**: Biểu đồ đường hiển thị tiến độ theo thời gian.
    *   **Trạng thái khóa học**: Biểu đồ tròn phân loại (Đã hoàn thành, Đang học, Chưa bắt đầu).
    *   **Phễu hoàn thành**: Phân bổ học viên theo các mức độ phần trăm hoàn thành (0-20%, 20-40%, ...).
    *   **Phân bổ đăng ký**: Thống kê số lượng học viên đăng ký bao nhiêu khóa học.
*   **Bảng xếp hạng**: Top học viên xuất sắc và các khóa học có hiệu suất cao/thấp nhất.

### B. Khám phá & Lọc dữ liệu
*   **Bộ lọc Nâng cao**: Cho phép lọc dữ liệu theo logic **AND/OR** với nhiều tiêu chí (Thông tin cá nhân, Tiến độ khóa học, Ngày hoàn thành...).
*   **Chế độ Xem**:
    *   **Chế độ Học viên**: Xem danh sách tổng hợp theo từng cá nhân.
    *   **Chế độ Khóa học**: Nhóm dữ liệu theo từng khóa học cụ thể.
*   **Chi tiết Học viên**: Xem hồ sơ chi tiết, biểu đồ lịch sử tiến độ riêng của từng học viên cho từng khóa học.

### C. Quản lý Dữ liệu (Settings)
*   **Tải lên dữ liệu**: Hỗ trợ tải file **Master** (danh sách gốc) và nhiều file **Child** (tiến độ khóa học).
*   **Snapshot**: Lưu lại trạng thái dữ liệu tại thời điểm hiện tại để đối chiếu và so sánh với dữ liệu mới sau này.
*   **Quản lý nhóm**: Thêm/Xóa thành viên có quyền truy cập vào hệ thống.

## 3. Các Nguyên tắc & Quy tắc Hệ thống (Logic)

### 3.1. Liên kết Dữ liệu (Data Mapping)
*   **Khóa chính**: Hệ thống sử dụng **Email** làm định danh duy nhất để liên kết học viên giữa file Master và các file Child.
*   **Chuẩn hóa**: Tên khóa học được trích xuất tự động từ tên file CSV (loại bỏ tiền tố "e-learning" và các ký tự thừa) nhưng vẫn cho phép người dùng chỉnh sửa thủ công trước khi xử lý.

### 3.2. Quản lý Lịch sử (History Tracking)
*   Mỗi khi dữ liệu được cập nhật (Process Data), hệ thống sẽ so sánh với dữ liệu hiện tại trong Firestore.
*   Tiến độ cũ sẽ được đẩy vào mảng `history` (tối đa 20 bản ghi gần nhất) để phục vụ việc vẽ biểu đồ xu hướng cá nhân.

### 3.3. Bảo mật & Truy cập (Security)
*   **Xác thực**: Sử dụng Google Authentication.
*   **Phân quyền**: Chỉ những email nằm trong danh sách `ALLOWED_EMAILS` (cứng trong code) hoặc nằm trong collection `team_members` (do admin thêm vào) mới có quyền truy cập dữ liệu.

### 3.4. Xử lý Dữ liệu lớn (Performance)
*   Sử dụng **Firestore WriteBatch** với kích thước chunk là **400 tài liệu** mỗi batch để đảm bảo hiệu suất và tuân thủ giới hạn của Firebase khi cập nhật hàng ngàn học viên cùng lúc.

### 3.5. Lưu trữ Lịch sử (Snapshots)
*   Mỗi lần nhấn "Process Data", một `Snapshot` mới sẽ được tạo ra chứa toàn bộ các chỉ số KPIs tại thời điểm đó. Điều này cho phép hệ thống tính toán sự chênh lệch (tăng/giảm %) so với phiên bản dữ liệu trước.

---
*Tài liệu này được tạo tự động dựa trên phân tích mã nguồn dự án.*
