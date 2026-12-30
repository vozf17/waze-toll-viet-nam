# Waze Toll Việt Nam

Công cụ cộng đồng để chỉnh phí đường bộ Việt Nam và chuẩn bị JSON Waze. Giấy phép [MIT](LICENSE).

[Trang dự án](https://waze-toll-viet-nam.vozf17.workers.dev/) · [Đăng ký thành viên](https://waze-toll-viet-nam.vozf17.workers.dev/register)

- Quản lý giá vé lượt xe loại 1 cho cao tốc và trạm lẻ, kèm liên kết và thông tin điểm thu phí WME.
- Đăng nhập bằng Google. Thành viên gửi yêu cầu tại `/register`. Quản trị viên duyệt hoặc thu hồi quyền tại `/members`.
- JSON cập nhật ngay trong trình duyệt. Thành viên được duyệt có thể tải JSON hoặc đọc bản đã lưu tại `/live/all.json` và `/live/<tên-file>.json`.
- D1 tự lưu sau khoảng 1,2 giây và kiểm tra bản chung mỗi 30 giây khi trang đang mở. Thay đổi ở các nhóm khác nhau có thể hợp nhất tự động. Khi sửa cùng một nhóm, hãy tải bản sao dự án và đối chiếu trước khi thay đổi lại.

Dữ liệu mẫu trong repo lấy từ [bảng tham chiếu VETC](https://tracuuphi-vetc.github.io/). Giá, chiều đi và các trường WME cần được người biên tập kiểm tra trước khi đưa vào Waze. Bản sao dự án có thể chứa liên kết và mã WME của nhóm. Chỉ lưu bản sao đó ở nơi được phép chia sẻ.

## Kiểm thử

Với Node.js 24, chạy `npm ci` và `npm test`. Bộ kiểm thử tạo phiên Google giả lập và cơ sở dữ liệu SQLite riêng, kiểm tra cả yêu cầu chờ duyệt, cập nhật giá, liên kết WME, lịch sử phiên bản và thu hồi quyền.

## Cloudflare Workers và D1

1. Tạo D1 `waze-toll-viet-nam`. Đặt UUID của cơ sở dữ liệu vào biến môi trường `D1_DATABASE_ID`.
2. Chạy `npm run deploy` trong phiên Wrangler đã xác thực. Lệnh chạy kiểm thử, áp dụng migration rồi triển khai. Workers và D1 hỗ trợ gói Free trong hạn mức của Cloudflare.
3. Trong Google Auth Platform, tạo ứng dụng Web OAuth cho đối tượng External. Thêm URL HTTPS của Worker vào **Authorized JavaScript origins**. Chuyển ứng dụng sang Production để các tài khoản Google khác có thể đăng nhập. Ứng dụng dùng Google Identity Services và chỉ yêu cầu thông tin hồ sơ đăng nhập.
4. Đặt `GOOGLE_CLIENT_ID` và `ADMIN_EMAIL` trong **Variables and Secrets** của Worker. Dùng Gmail đã xác minh cho quản trị viên. Có thể đặt `ADMIN_GOOGLE_SUB` để chỉ định mã Google bất biến của quản trị viên, kể cả với Google Workspace. Lưu cấu hình đăng nhập và mọi thông tin xác thực ở dịch vụ triển khai.
5. Trong **Settings → Builds**, kết nối repo GitHub với Worker, chọn nhánh `main` và đặt lệnh deploy là `npm run deploy:builds`. Thêm biến build `D1_DATABASE_ID` và dùng Node.js 24. Giữ tắt deploy nhánh xem trước để các nhánh khác không kết nối dữ liệu production. GitHub Actions chạy kiểm thử khi push và khi mở pull request. Token mặc định của Workers Builds không có quyền sửa D1. Hãy áp dụng migration D1 mới từ phiên Wrangler có quyền D1 trước khi đẩy thay đổi phụ thuộc vào migration.

Trang quyền riêng tư của ứng dụng ở `/privacy`.
