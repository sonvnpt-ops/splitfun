# PRD – Webapp chia tiền nhóm

**Phiên bản:** 1.2 (bổ sung chức năng QR thanh toán cá nhân)  
**Ngày:** 29/11/2026  
**Ngôn ngữ sản phẩm:** Tiếng Việt và tiếng Anh  
**Trạng thái:** Đặc tả yêu cầu đã hoàn tất; cần rà soát công thức tài chính trước khi triển khai.

---

## 1. Tổng quan sản phẩm

### 1.1. Mục tiêu
Xây dựng webapp giúp các thành viên trong một chuyến đi hoặc sự kiện ghi nhận chi phí, theo dõi quỹ chung, tạm ứng và tự động tính nghĩa vụ thanh toán giữa các thành viên. Ứng dụng hướng tới quy trình minh bạch, dễ sử dụng trên máy tính, máy tính bảng và điện thoại.

### 1.2. Nguyên tắc
- Mỗi chuyến đi/sự kiện là một dự án độc lập; không có nhóm thành viên cố định dùng chung giữa các dự án.
- Thành viên đăng nhập bằng tài khoản trước khi xem hoặc tham gia dự án.
- Chi phí được chia đều cho những thành viên được chọn tham gia khoản chi.
- Tạm ứng là nghiệp vụ tiền quỹ riêng, không phải chi phí.
- Số liệu quyết toán được hệ thống tính tự động; người dùng không sửa trực tiếp số liệu tính toán.
- Các giao dịch tiền mặt/chuyển khoản diễn ra bên ngoài ứng dụng; webapp ghi nhận và xác nhận trạng thái.

### 1.3. Ngoài phạm vi MVP
- Ứng dụng native iOS/Android.
- Chat hoặc bình luận trong dự án.
- Xuất báo cáo Excel/PDF.
- Xuất dữ liệu tài chính JSON cho người dùng.
- Thanh toán trực tiếp trong ứng dụng.
- Ngân sách theo danh mục hoặc giới hạn tổng ngân sách dự án.
- So sánh tài chính giữa nhiều dự án.

## 2. Người dùng, tài khoản và xác thực

### 2.1. Phương thức đăng nhập
Hỗ trợ:
- Google OAuth.
- Facebook OAuth.
- Email và mật khẩu.

Mỗi tài khoản chỉ gắn với một phương thức đăng nhập; MVP không hỗ trợ liên kết nhiều phương thức cho cùng một tài khoản.

### 2.2. Đăng ký và bảo mật
- Đăng ký bằng email/mật khẩu phải xác minh OTP qua email.
- Quên mật khẩu sử dụng OTP qua email.
- Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số.
- Khóa tài khoản sau 10 lần đăng nhập sai liên tiếp; mở khóa bằng OTP email.
- Không hỗ trợ thay đổi email đăng nhập.
- Không triển khai xác thực hai yếu tố (2FA) trong MVP.
- Cho phép đăng xuất khỏi tất cả thiết bị.
- Phiên đăng nhập không hoạt động trong 30 ngày sẽ tự hết hạn.
- Người dùng phải đăng nhập bằng một trong các phương thức được hỗ trợ trước khi xem dự án.

### 2.3. Hồ sơ người dùng
- Tên hiển thị lấy từ tài khoản đăng nhập.
- Avatar lấy từ Google/Facebook; không hỗ trợ tải avatar riêng trong MVP.
- Người dùng có thể tải lên ảnh QR thanh toán cá nhân để thuận tiện nhận tiền và chia sẻ với thành viên dự án (xem mục 2.5).

### 2.4. Xóa tài khoản
Chỉ cho phép xóa tài khoản khi người dùng:
- Đã rời khỏi tất cả dự án.
- Đã hoàn tất nghĩa vụ tài chính.
- Không còn là Chủ dự án hoặc Thủ quỹ chưa bàn giao.

Khi xóa tài khoản, hệ thống ẩn danh hóa dữ liệu cá nhân: thay tên bằng “Thành viên đã xóa tài khoản”, bỏ avatar và thông tin cá nhân; vẫn giữ các giao dịch tài chính và dữ liệu quyết toán cần thiết. Dữ liệu được giữ trong thời hạn lưu trữ đã quy định (ví dụ 12 tháng) trước khi xóa vĩnh viễn.


### 2.5. Mã QR thanh toán cá nhân
- Người dùng có thể tải lên một ảnh QR thanh toán cá nhân của mình (ví dụ QR tài khoản ngân hàng hoặc ví điện tử).
- Ảnh QR là thông tin tùy chọn, do chính người dùng quản lý; người dùng có thể thêm, thay thế hoặc xóa ảnh bất cứ lúc nào.
- Hệ thống lưu ảnh và hiển thị bản xem trước trong hồ sơ cá nhân.
- Khi cần nhận tiền từ thành viên khác, người dùng có thể mở QR để hiển thị rõ trên màn hình hoặc chia sẻ QR qua các ứng dụng/chức năng chia sẻ có sẵn trên thiết bị.
- Trong ngữ cảnh dự án, thành viên có thể xem QR thanh toán của thành viên cần nhận tiền để thuận tiện chuyển khoản. Chỉ hiển thị cho người dùng đã đăng nhập và có quyền xem dự án liên quan; không công khai QR ra bên ngoài.
- QR chỉ phục vụ việc cung cấp thông tin nhận tiền. Ứng dụng không tự đọc QR để xác minh tài khoản, không thực hiện chuyển tiền và không tự xác nhận giao dịch.
- Trước khi chia sẻ, giao diện cần cho người dùng kiểm tra ảnh QR đang hiển thị. Có hướng dẫn người dùng chỉ tải lên QR thuộc quyền sử dụng của mình và kiểm tra kỹ thông tin nhận tiền.
- Giới hạn định dạng và dung lượng ảnh cần được cấu hình thống nhất với chính sách tải ảnh của ứng dụng; đề xuất hỗ trợ JPG/JPEG, PNG và WEBP, tối đa 5 MB/ảnh.

## 3. Dự án và thành viên

### 3.1. Tạo dự án
- Người tạo dự án mặc định là Chủ dự án.
- Chủ dự án mặc định đồng thời là Thủ quỹ.
- Có thể bàn giao vai trò Thủ quỹ cho thành viên khác theo quy trình bàn giao.
- Không bắt buộc nhập ngày bắt đầu/kết thúc dự án.

### 3.2. Trạng thái dự án
Các trạng thái:
1. Chuẩn bị.
2. Đang hoạt động.
3. Đã kết thúc.

Chủ dự án quyết định kết thúc hoặc mở lại dự án. Khi kết thúc:
- Khóa việc thêm/sửa/xóa khoản chi và mọi giao dịch tài chính.
- Không cho thêm thành viên.
- Vẫn cho phép xem báo cáo và dữ liệu.
- Muốn tiếp tục thao tác phải được Chủ dự án mở lại.

### 3.3. Mời và tham gia dự án
- Mỗi dự án có một mã QR riêng.
- QR giữ nguyên cho đến khi Chủ dự án thu hồi hoặc tạo mã mới.
- Người quét QR phải đăng nhập, xem thông tin dự án và gửi yêu cầu tham gia.
- Chủ dự án hoặc Quản trị viên duyệt/từ chối yêu cầu.
- Yêu cầu tham gia trùng được tự động từ chối và thông báo.
- Thành viên bắt buộc có tài khoản.
- Không giới hạn số thành viên theo nghiệp vụ.

### 3.4. Rời/xóa thành viên
- Thành viên có thể tự rời dự án nếu không còn nghĩa vụ tài chính chưa quyết toán.
- Chủ dự án có thể xóa thành viên khi đủ điều kiện.
- Không xóa thành viên còn nghĩa vụ tài chính chưa quyết toán.
- Không xóa Thủ quỹ khi chưa bàn giao xong.
- Chủ dự án không thể tự rời nếu chưa chuyển quyền sở hữu.
- Dữ liệu khoản chi cũ vẫn được giữ nguyên.
- Thành viên đã rời chỉ xem khoản chi và quyết toán liên quan đến mình; không được thao tác.

### 3.5. Nhân bản dự án
Có chức năng nhân bản dự án. Phạm vi sao chép được định hướng gồm tên dự án, danh mục chi phí và cấu hình vai trò; không sao chép thành viên hoặc dữ liệu tài chính. Cần xác nhận lại lựa chọn cho phép tạo dự án trắng/không dùng danh mục từ dự án khác trước khi triển khai.

### 3.6. Xóa dự án
- Chủ dự án có thể gửi yêu cầu xóa.
- Yêu cầu có xác nhận nhiều bước.
- Dự án ở trạng thái chờ xóa trong 7 ngày và có thể khôi phục trong thời gian này.
- Sau thời gian chờ, dữ liệu được xóa vĩnh viễn theo chính sách lưu trữ.

## 4. Vai trò và phân quyền

Có 4 vai trò cố định, không cho phép tùy chỉnh quyền:

| Vai trò | Quyền chính |
|---|---|
| Chủ dự án | Quản lý thông tin dự án, thành viên, trạng thái dự án, sao lưu/khôi phục và quyền sở hữu. Mặc định kiêm Thủ quỹ cho đến khi bàn giao. |
| Quản trị viên | Hỗ trợ quản lý thành viên và yêu cầu tham gia theo quyền được cấp; không sửa/xóa khoản chi của người khác, không quản lý quỹ hoặc quyết toán, không xem chi tiết tài chính. |
| Thủ quỹ | Phụ trách nghiệp vụ tài chính; xem toàn bộ tài chính; sửa/xóa mọi khoản chi; ghi nhận tạm ứng, nộp tiền, hoàn tiền và xác nhận thanh toán. |
| Thành viên | Tạo khoản chi; sửa/xóa khoản chi do mình tạo; xem tài chính của bản thân. |

### 4.1. Bàn giao Thủ quỹ
- Chủ dự án mặc định là Thủ quỹ.
- Bàn giao yêu cầu đối chiếu số dư.
- Thủ quỹ cũ xác nhận bàn giao.
- Thủ quỹ mới xác nhận tiếp nhận.
- Sau khi bàn giao, nghiệp vụ tài chính thuộc Thủ quỹ mới; Chủ dự án không trực tiếp xử lý nghiệp vụ tài chính.
- Tại một thời điểm chỉ có một Thủ quỹ chính.

### 4.2. Quyền xem tài chính
- Thành viên: chỉ xem dữ liệu tài chính của mình.
- Thủ quỹ và Chủ dự án: xem toàn bộ tài chính của dự án.
- Quản trị viên: không xem chi tiết tài chính.

## 5. Quản lý khoản chi

### 5.1. Thông tin khoản chi
Mỗi khoản chi gồm:
- Ngày.
- Nội dung.
- Danh mục.
- Người thanh toán.
- Số tiền.
- Danh sách thành viên chịu khoản chi.
- Ảnh chứng từ (không bắt buộc).
- Thông tin người tạo và thời điểm tạo/cập nhật.

Mỗi khoản chi do một thành viên trực tiếp thanh toán bằng tiền cá nhân. Thủ quỹ không trực tiếp thanh toán từ quỹ chung theo mô hình MVP.

### 5.2. Thành viên chịu chi
- Người thanh toán phải nằm trong danh sách thành viên chịu khoản chi; nếu không, không cho lưu.
- Chọn người chịu chi bằng checkbox.
- Có thao tác Chọn tất cả/Bỏ chọn tất cả.
- Phải chọn ít nhất một thành viên; nếu không, không cho lưu.
- Chia đều tự động cho các thành viên được chọn.
- Không hỗ trợ nhập tỷ lệ hoặc số tiền riêng cho từng thành viên.

### 5.3. Công thức phân bổ và làm tròn
- Phần chịu chi của từng người = Tổng tiền khoản chi / Số thành viên được chọn.
- Giữ phần thập phân trong dữ liệu tính toán nội bộ.
- Chỉ làm tròn khi hiển thị tổng quyết toán theo quy tắc thông thường: phần lẻ từ 0,5 trở lên làm tròn lên; dưới 0,5 làm tròn xuống.
- Hiển thị tiền nguyên.
- Chấp nhận sai lệch làm tròn; không phân bổ phần chênh lệch cho một thành viên cụ thể.

### 5.4. Danh mục
Có danh mục mặc định dùng chung, ví dụ:
- Di chuyển.
- Ăn uống.
- Lưu trú.
- Vui chơi/tham quan.
- Mua sắm.
- Chi phí khác.

Dự án có thể có danh mục tùy chỉnh riêng.

### 5.5. Chứng từ ảnh
- Không bắt buộc đính kèm.
- Tối đa 3 ảnh cho mỗi giao dịch.
- Mỗi ảnh tối đa 5 MB.
- Định dạng: JPG/JPEG, PNG, WEBP, HEIC.
- Không nén ảnh.
- Có thumbnail, mở ảnh lớn, zoom/thu nhỏ và xoay.
- Có thể xem trước và xóa ảnh trước khi lưu.
- Người tạo giao dịch được xóa ảnh của giao dịch mình tạo.

### 5.6. Sửa và xóa khoản chi
- Người tạo được sửa/xóa khoản chi do mình tạo.
- Thủ quỹ được sửa/xóa mọi khoản chi.
- Quản trị viên không được sửa/xóa khoản chi của người khác.
- Chủ dự án quản lý dự án/thành viên; sau khi bàn giao không trực tiếp phụ trách nghiệp vụ tài chính.
- Không lưu lịch sử phiên bản before/after; dữ liệu mới thay thế dữ liệu cũ.

Khoản chi đã được sử dụng trong quyết toán không được sửa/xóa theo luồng thông thường. Chủ dự án có thể mở khóa khoản chi; sau đó hệ thống tính lại quyết toán. Các giao dịch thanh toán đã xác nhận phải được giữ nguyên và tạo giao dịch điều chỉnh riêng để Thủ quỹ kiểm tra/xác nhận.

### 5.7. Hạn mức
- Chủ dự án có thể đặt hạn mức cho từng khoản chi.
- Chỉ áp dụng cho từng khoản chi riêng lẻ, không áp dụng trần tổng dự án.
- Khoản chi vượt hạn mức không được lưu.
- Thay đổi hạn mức chỉ áp dụng cho khoản chi mới.
- Không đặt ngân sách theo danh mục.

### 5.8. Nhập liệu và tra cứu
- Mỗi lần nhập một khoản chi.
- Có chức năng sao chép khoản chi cũ thành giao dịch mới.
- Tìm kiếm theo nội dung hoặc người thanh toán.
- Lọc theo danh mục, khoảng thời gian, người thanh toán và người chịu chi.
- Sắp xếp mới nhất trước.
- Nếu hai người cùng sửa một bản ghi, áp dụng Last Write Wins.

## 6. Quỹ chung, tạm ứng và quyết toán

### 6.1. Quỹ chung
- Mỗi dự án có một quỹ chung.
- Mỗi thời điểm có một Thủ quỹ chính.
- Số dư quỹ phản ánh tiền Thủ quỹ đang giữ theo các giao dịch được ghi nhận.

### 6.2. Tạm ứng và nộp tiền
- Tạm ứng được theo dõi riêng, không phải chi phí.
- Chỉ Thủ quỹ được ghi nhận giao dịch tạm ứng và nộp tiền.
- Thành viên chuyển tiền cho Thủ quỹ bên ngoài webapp; Thủ quỹ xác nhận đã nhận.
- Thủ quỹ hoàn tiền bên ngoài webapp rồi xác nhận giao dịch hoàn tiền.
- Mọi giao dịch tài chính bắt buộc có ghi chú.
- Ảnh chứng từ tùy chọn, theo giới hạn ảnh tại mục 5.5.

### 6.3. Quyết toán
- Hệ thống tự động tính quyết toán; không cho sửa trực tiếp số liệu tính toán.
- Trạng thái thanh toán chỉ gồm Đã thanh toán và Chưa thanh toán.
- Không hỗ trợ thanh toán một phần.
- Thủ quỹ xác nhận thanh toán sau khi giao dịch tiền mặt/chuyển khoản đã diễn ra bên ngoài ứng dụng.
- Khi xác nhận, hệ thống cập nhật trạng thái và số liệu liên quan.
- Sai lệch số dư chỉ hiển thị cảnh báo; không điều chỉnh trực tiếp số dư.

**Điểm cần chốt trước khi code:** Tạm ứng phải được cấn trừ vào nghĩa vụ nộp tiền hay được xử lý theo cơ chế khác. Cần định nghĩa rõ công thức để không tính trùng giữa khoản đã ứng, khoản đã chi hộ và nghĩa vụ quyết toán cuối cùng.

### 6.4. Lịch sử quỹ
- Hiển thị danh sách giao dịch và biểu đồ biến động số dư.
- Lọc theo loại giao dịch, thời gian và thành viên thực hiện.
- Tìm kiếm theo ghi chú.
- Khi dự án kết thúc, toàn bộ giao dịch tài chính bị khóa.


### 6.5. Chia sẻ QR nhận tiền
- Tại màn hình thông tin thành viên và các luồng cần thanh toán/quyết toán, cung cấp thao tác **Xem QR nhận tiền** nếu thành viên đã thiết lập QR cá nhân.
- Có thể phóng to QR để hiển thị trên màn hình cho người khác quét.
- Có thao tác chia sẻ ảnh QR qua chức năng chia sẻ của thiết bị/ứng dụng được hỗ trợ.
- Nếu thành viên chưa thiết lập QR, hiển thị trạng thái chưa có QR; không tạo QR thay mặt người dùng.
- QR cá nhân không thay thế thao tác xác nhận thanh toán của Thủ quỹ. Sau khi chuyển tiền bên ngoài ứng dụng, Thủ quỹ vẫn phải xác nhận theo quy trình tại mục 6.3.

## 7. Dashboard và thống kê

### 7.1. Dashboard dự án
Hiển thị:
- Tổng chi phí.
- Tổng tạm ứng.
- Số dư quỹ.
- Thành viên đã chi/phải chịu.
- Biểu đồ theo danh mục và thời gian.
- Khoản chi gần đây.
- Tiến độ quyết toán.

### 7.2. Thống kê thành viên
Mỗi thành viên xem được:
- Tổng đã thanh toán.
- Tổng phải chịu.
- Biểu đồ so sánh.
- Phân tích theo danh mục và thời gian.

Không có chức năng so sánh giữa các dự án.

### 7.3. Danh sách dự án
- Dạng card.
- Mỗi card hiển thị tên, trạng thái, số thành viên và tổng chi.
- Tìm kiếm theo tên.
- Lọc theo trạng thái.
- Sắp xếp theo ngày tạo, tên hoặc hoạt động gần đây.
- Infinite Scroll.
- Chọn card để mở dự án.
- Không có preview, pin, group hoặc dropdown chuyển dự án; người dùng quay lại Dashboard để đổi dự án.

## 8. Báo cáo và chia sẻ

- MVP chỉ xem báo cáo trên webapp.
- Không xuất Excel/PDF.
- Có thể tạo link báo cáo chỉ đọc.
- Người mở link phải đăng nhập và là thành viên của dự án.
- Chủ dự án hoặc Thủ quỹ có thể thu hồi link.
- Không xuất dữ liệu tài chính JSON cho người dùng; chỉ có backup nội bộ.

## 9. Thông báo và hoạt động

### 9.1. Thông báo
- Chỉ thông báo in-app; không email hoặc push notification.
- Có biểu tượng chuông và danh sách thông báo.
- Không hiển thị số lượng chưa đọc.
- Không có thao tác đánh dấu đã đọc hoặc xóa thủ công.
- Tự xóa sau 30 ngày.

Các sự kiện thông báo:
- Có khoản chi mới.
- Có yêu cầu tham gia dự án.
- Yêu cầu tham gia được duyệt/từ chối.
- Có thay đổi quyết toán.
- Thủ quỹ xác nhận đã nhận tiền.
- Nhắc quyết toán khi sắp kết thúc hoặc còn tiền chưa quyết toán.
- Thủ quỹ chủ động gửi nhắc thanh toán qua in-app.

Không có chat hoặc bình luận.

### 9.2. Activity Log
Ghi nhận:
- Tạo/sửa/xóa khoản chi.
- Thay đổi thành viên.
- Thay đổi phân quyền.
- Giao dịch quỹ.
- Quyết toán.

Mỗi bản ghi gồm người thực hiện, hành động, thời gian và đối tượng. Không lưu before/after; không ghi log việc xem hoặc tìm kiếm. Thời gian lưu: 3 tháng.

## 10. UX, nền tảng và khả năng sử dụng

### 10.1. Nền tảng
- Webapp responsive cho Desktop, Tablet và Smartphone.
- PWA; không phát triển native app trong MVP.
- Hỗ trợ Light Mode và Dark Mode; mặc định theo thiết lập thiết bị.

### 10.2. Điều hướng
- Desktop: Sidebar.
- Smartphone: Bottom Navigation tối đa 5 mục; các mục khác nằm trong menu phụ.
- Tablet: bố cục responsive.
- Breadcrumb trên Desktop/Tablet; không hiển thị trên Smartphone.

### 10.3. Offline và đồng bộ
- Offline chỉ xem dữ liệu đã tải trước.
- Không cho thêm/sửa/xóa khi offline.
- Tự kết nối và cập nhật khi online.
- Real-time tự cập nhật dữ liệu mà không cần tải lại trang.
- Không có cảnh báo dữ liệu chưa lưu và không tự lưu nháp.

### 10.4. Dữ liệu và hiển thị
- Lưu thời gian theo UTC; hiển thị theo múi giờ thiết bị.
- Tự định dạng tiền tệ.
- Hỗ trợ VND và USD.
- Ngôn ngữ MVP: Tiếng Việt và tiếng Anh; mặc định tiếng Việt.
- Định hướng tải toàn bộ dữ liệu một lần, không phân trang; cần kiểm tra hiệu năng và điều chỉnh nếu dữ liệu lớn.

## 11. Sao lưu và khôi phục

- Chủ dự án thực hiện backup thủ công; không tự động theo lịch.
- Tối đa 5 bản backup.
- Khi tạo bản thứ 6, xóa bản cũ nhất.
- Chỉ backup dữ liệu tài chính: khoản chi, tạm ứng, nộp tiền, hoàn tiền và quyết toán.
- Không backup thành viên, chứng từ, Activity Log hoặc cấu hình dự án.
- Restore ghi đè toàn bộ dữ liệu tài chính hiện tại; không merge.
- Trước khi restore, hiển thị rõ phạm vi dữ liệu bị ghi đè và yêu cầu xác nhận hai lần.
- Chỉ Chủ dự án được restore.

## 12. Help Center và Feedback

### 12.1. Help Center
Nội dung hướng dẫn theo trình tự:
1. Tạo dự án.
2. Mời thành viên.
3. Nhập khoản chi.
4. Quản lý quỹ/tạm ứng.
5. Theo dõi tài chính.
6. Quyết toán.
7. Kết thúc dự án.

Chỉ hỗ trợ nội dung văn bản và hình ảnh; không video, không chức năng tìm kiếm và không có mục FAQ riêng.

### 12.2. Feedback
Form phản hồi gồm:
- Mô tả góp ý/lỗi.
- Đính kèm tối đa 3 ảnh, mỗi ảnh tối đa 5 MB.

Sau khi gửi thành công:
- Hiển thị Toast.
- Cấp mã phản hồi.

Người dùng không theo dõi trạng thái xử lý trong ứng dụng.

### 12.3. Trang quản trị Feedback
Admin có thể:
- Xem danh sách và chi tiết phản hồi.
- Xem ảnh đính kèm.
- Tìm kiếm theo mã phản hồi hoặc email.
- Lọc theo Góp ý, Báo lỗi và Khác.

MVP không có trạng thái xử lý hoặc chức năng phản hồi người gửi.

## 13. Admin Dashboard

Có Admin Dashboard dành cho chủ sở hữu/phát triển webapp. Không xây dựng vai trò Admin hệ thống độc lập trong mô hình phân quyền dự án. Các chức năng quản trị phản hồi được mô tả tại mục 12.3.

## 14. Yêu cầu phi chức năng và định hướng kỹ thuật

### 14.1. Yêu cầu phi chức năng
- Responsive trên các kích thước màn hình mục tiêu.
- Dữ liệu tài chính phải nhất quán; thao tác cập nhật cần được thực hiện theo transaction ở phía máy chủ.
- Phân quyền phải được kiểm tra ở backend/database, không chỉ ẩn nút trên giao diện.
- Dữ liệu cá nhân và chứng từ cần được bảo vệ theo quyền truy cập dự án.
- Có cơ chế xử lý lỗi mạng và đồng bộ lại khi online.
- Real-time không được làm lộ dữ liệu tài chính cho thành viên không có quyền.
- Có log cho các hành động nghiệp vụ quan trọng.

### 14.2. Tech stack đề xuất (cần xác minh trước khi chốt)
- Frontend: React + TypeScript + Vite.
- UI: Tailwind CSS và bộ component phù hợp.
- Backend/Database/Auth/Realtime/Storage: Supabase và PostgreSQL hoặc giải pháp tương đương.
- Hosting: Cloudflare Pages, Vercel hoặc Netlify.
- Cần kiểm tra giới hạn gói miễn phí, giới hạn lưu trữ, băng thông, realtime, email OTP và chi phí khi quy mô tăng trước khi quyết định.

## 15. Các điểm cần xác nhận trước khi triển khai

1. **Công thức tạm ứng và quyết toán:** xác định chính xác tạm ứng được cấn trừ vào nghĩa vụ nào, thời điểm cấn trừ và cách xử lý hoàn ứng để tránh tính trùng.
2. **Tiền thừa:** workbook có trường “Tiền thừa” nhưng chưa đủ thông tin xác định nguồn hình thành, chủ sở hữu và cách phân phối/xử lý. Không tự động chia tiền thừa khi chưa có quy tắc.
3. **Nhân bản dự án:** xác nhận lựa chọn tạo dự án trắng hay dùng lại danh mục/cấu hình từ dự án khác.
4. **Xóa dữ liệu:** chốt thời hạn lưu trữ cuối cùng và quy trình xóa vĩnh viễn.
5. **Tải toàn bộ dữ liệu:** kiểm thử hiệu năng với dự án có nhiều thành viên và giao dịch; cân nhắc tải theo đợt nếu cần.
6. **Tiền tệ:** xác định một dự án dùng một loại tiền tệ hay có thể trộn VND/USD; nếu hỗ trợ nhiều loại trong cùng dự án, phải xác định tỷ giá và cách tổng hợp.

---

# Phụ lục A – Phân tích workbook Excel

**Tệp tham chiếu:** `Quyết toán ăn chơi (for team)(1).xlsx`  
**Sheet:** `Project 01`  
**Kích thước được đọc:** 28 dòng × 23 cột. Vùng dữ liệu chính nằm ở các cột A:N và P.

## A1. Cấu trúc dữ liệu quan sát được

Workbook có các trường chính:
- Ngày.
- Sự kiện (trong workbook có lỗi chính tả ở tiêu đề).
- Người chi tiền.
- Số tiền.
- Các cột thành viên (ví dụ Sơn, Sanh, Lư, Phượng), đánh dấu `x` cho người tham gia/chịu khoản chi.
- Số người tham gia.
- Phần chi phí phân bổ cho từng người.

Dữ liệu mẫu có các khoản như taxi, vé máy bay và khách sạn; mỗi khoản có thể áp dụng cho toàn bộ hoặc một phần thành viên.

Workbook cũng có bảng tổng hợp theo thành viên và vùng nhập khoản chi mới ở cuối sheet.

## A2. Công thức và cách vận hành trong Excel

- Số người tham gia được đếm bằng `COUNTIF(...,"x")`.
- Chi phí từng người được chia đều theo tổng tiền chia cho số người tham gia.
- Excel dùng `ROUND(tổng tiền / số người tham gia, 0)` tại từng dòng.
- “Chi sự kiện” tổng hợp các khoản chi mà thành viên là người thanh toán.
- “Chi tạm ứng” là một dòng riêng, có ghi chú “tạm ứng cho thủ quỹ”.
- “Cá nhân đã chi tiền” = Chi sự kiện + Chi tạm ứng.
- “Tổng chi phí” là tổng phần chi phí được phân bổ cho thành viên.
- “Quyết toán” = Tổng chi phí − Cá nhân đã chi tiền.
- Có cột đánh dấu hoàn thành quyết toán bằng `x`.
- Có một ô “Tiền thừa” tổng hợp.

## A3. Những điểm được kế thừa vào webapp

- Một khoản chi có một người thanh toán.
- Có thể chọn một nhóm con thành viên chịu khoản chi.
- Số người chịu chi được xác định từ danh sách đã chọn.
- Chi phí chia đều cho các thành viên được chọn.
- Có tổng hợp số đã thanh toán và số phải chịu theo từng thành viên.
- Có thể theo dõi tình trạng hoàn tất quyết toán.

## A4. Những khác biệt giữa Excel và quyết định sản phẩm

### Làm tròn
Excel làm tròn từng dòng chi phí. Trong yêu cầu webapp đã thống nhất, hệ thống giữ phần thập phân trong tính toán nội bộ và chỉ làm tròn khi hiển thị tổng quyết toán. Quy tắc webapp được ưu tiên thay vì sao chép cách làm tròn từng dòng của Excel.

### Tạm ứng
Excel cộng “Chi tạm ứng” vào “Cá nhân đã chi tiền”. Trong yêu cầu webapp, tạm ứng phải được theo dõi riêng và không phải chi phí. Cần xác định công thức cấn trừ tạm ứng để không tính trùng giữa tiền đã ứng, khoản đã chi hộ và nghĩa vụ thanh toán cuối cùng.

### Tiền thừa
Excel có trường “Tiền thừa” nhưng chưa đủ căn cứ để xác định tiền thừa thuộc về ai, được hình thành từ nghiệp vụ nào và xử lý ra sao. Webapp không được tự suy diễn hoặc tự động phân phối khoản này khi chưa có quy tắc nghiệp vụ.

### Thành viên
Excel sử dụng các cột thành viên cố định. Webapp phải hỗ trợ danh sách thành viên động theo từng dự án.

### Trạng thái quyết toán
Excel dùng dấu `x` để thể hiện hoàn thành. Webapp dùng trạng thái Đã thanh toán/Chưa thanh toán; Thủ quỹ xác nhận giao dịch sau khi tiền được chuyển/hoàn bên ngoài ứng dụng.

### Chứng từ và danh mục
Workbook không thể hiện đầy đủ danh mục chi phí và ảnh chứng từ. Webapp bổ sung danh mục mặc định/tùy chỉnh và chứng từ ảnh tùy chọn theo yêu cầu đã thống nhất.

## A5. Kết luận
Workbook là tài liệu tham chiếu hữu ích cho cấu trúc khoản chi, phân bổ theo thành viên và tổng hợp quyết toán. Tuy nhiên, các quy tắc đã chốt trong quá trình phỏng vấn là nguồn ưu tiên khi có khác biệt, đặc biệt đối với làm tròn và tạm ứng. Trước khi lập trình phần tài chính, cần hoàn thiện công thức tạm ứng, quyết toán và xử lý tiền thừa.


## 16. Nhật ký cập nhật
- **v1.2:** Bổ sung QR thanh toán cá nhân: tải ảnh QR lên hồ sơ, xem/phóng to trên màn hình và chia sẻ qua ứng dụng trên thiết bị; giới hạn quyền xem trong phạm vi thành viên dự án; QR không thay thế xác nhận thanh toán của Thủ quỹ.
