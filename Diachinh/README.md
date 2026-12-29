# Website trích xuất dữ liệu bản đồ địa chính PDF

Đây là website tĩnh gồm `index.html`, `style.css`, `app.js` và thư mục `vendor` chứa các thư viện chạy cục bộ. Không cần Firebase, cơ sở dữ liệu, tài khoản hoặc máy chủ xử lý PDF.

## 1. Cách chạy trong Visual Studio Code

1. Giải nén toàn bộ thư mục `dia-chinh-ocr`.
2. Mở thư mục này bằng **Visual Studio Code** (`File > Open Folder`).
3. Cài tiện ích **Live Server** nếu máy chưa có.
4. Nhấn chuột phải vào `index.html` > **Open with Live Server**. Trình duyệt sẽ mở website.
5. **Không bắt buộc có Internet** khi chọn chế độ OCR tiếng Anh có sẵn (bỏ chọn ô *Ưu tiên OCR tiếng Việt*). Nếu bật OCR tiếng Việt, trình duyệt cần Internet để tải thêm gói ngôn ngữ. File Excel `.xlsx` được tạo ngay trên máy, không dùng máy chủ.

Có thể chạy bằng máy chủ web tĩnh khác thay Live Server, ví dụ `python -m http.server 5500` rồi mở `http://localhost:5500`.

## 2. Sử dụng

1. Nhấn vùng **Chọn file PDF**, tải bản đồ địa chính cần xử lý.
2. Xem bản đồ trên khung bên phải; nút `+`/`−` dùng để phóng to hoặc thu nhỏ.
3. Chọn **Toàn bộ trang PDF**, hoặc kéo chuột khoanh vùng và chọn **Chỉ vùng đã khoanh** để quét khu vực dày đặc nhãn thửa.
4. Nhấn **Xuất dữ liệu** để trích xuất và hiển thị bảng.
5. Kiểm tra bảng theo bản đồ gốc. Có thể sửa trực tiếp từng ô, xóa dòng, thêm dòng. Khi quét vùng tiếp theo, giữ chọn **Giữ các dòng đã trích xuất** để cộng dồn dữ liệu.
6. Nhấn **Tải Excel (.xlsx)** hoặc **Tải CSV**. File chỉ có đúng sáu cột: STT, Tờ bản đồ số, Thửa đất số, Người sử dụng, Diện tích, Loại đất.

## 3. Cách website đọc thông tin

- Ưu tiên trích xuất dữ liệu chữ có sẵn trong PDF.
- Khi PDF chứa chữ dạng nét vẽ (như bản đồ mẫu của anh), dùng OCR trên ảnh render độ phân giải cao. Thư mục `vendor` có sẵn bộ OCR tiếng Anh để làm việc khi ngoại tuyến; nếu có Internet thì có thể chọn bộ tiếng Việt để hỗ trợ đọc tên.
- Cố gắng nhận dạng hai kiểu ký hiệu: `CLN` + `56` trên `320,6` và `LUC 130/237,5` trên một dòng.
- Nhận dạng các mã loại đất gồm `LUC`, `CLN`, `NTS`, `ODT`, `DGT`, `DTL`, v.v. Hỗ trợ mã kết hợp như `ODT+CLN`.
- Tìm tên chủ sử dụng gần thông tin nhãn thửa. Việc gán tên này **chưa thể chính xác tuyệt đối** khi chữ trùng, bị xoay, nhiều người cùng thửa hoặc bản đồ quá dày.
- **Tờ bản đồ số** không thể suy ra từ danh sách nhiều tờ in ở tiêu đề bản đồ; nếu không xác định riêng cho từng thửa, cột này được để trống. Chỉ nhập ô mặc định nếu tất cả thửa được quét thuộc cùng một tờ.

## 4. Giới hạn của bản 1.0

**Đây là bản thử nghiệm có khả năng gợi ý dữ liệu tự động, không phải công cụ chuẩn hóa dữ liệu địa chính đã được nghiệm thu.**

- Ở PDF mẫu, chữ được chuyển thành đường nét và rất nhỏ. OCR có thể bỏ sót, đọc nhầm số hoặc loại đất, và không chắc ghép đúng tên người sử dụng với thửa đất.
- Chữ xoay 90 độ, nhãn chồng nhau, đường ranh giới chạy qua chữ sẽ làm kết quả xấu đi. Hãy thử khoanh từng vùng nhỏ.
- Website chưa xác định bằng hình học đường ranh giới của từng thửa, chưa kiểm tra diện tích với dữ liệu đo đạc, chưa xử lý đầy đủ nhiều người chung quyền sử dụng.
- Không tự tạo hoặc đoán dữ liệu thiếu; anh cần kiểm tra và bổ sung bằng hồ sơ gốc.
- Trang PDF quá lớn có thể sử dụng nhiều RAM và mất thời gian OCR.
- Chưa tự lưu bảng khi đóng trình duyệt; cần tải Excel/CSV trước khi thoát.

Nếu có file **DGN/DWG**, dữ liệu thửa dạng **SHP/GML/GeoJSON**, hoặc bảng thuộc tính từ phần mềm địa chính, nên kết hợp nguồn dữ liệu đó để nâng độ chính xác. Nguồn dữ liệu cấu trúc đáng tin cậy hơn OCR trên PDF.

## 5. Bảo mật và Firebase

Website xử lý PDF và bảng ở máy người dùng. Mã ứng dụng không gửi nội dung PDF hoặc dữ liệu thửa lên server. Thư viện chính được đóng gói tại `vendor`; nếu bật OCR tiếng Việt thì Tesseract chỉ tải tệp nhận dạng ngôn ngữ qua Internet.

**Chưa dùng Firebase** vì hiện tại chỉ cần xử lý và xuất dữ liệu. Có thể bổ sung Firestore sau nếu anh muốn có tài khoản, lưu lịch sử bản đồ, lưu kết quả chỉnh sửa hoặc đồng bộ giữa nhiều cán bộ.
