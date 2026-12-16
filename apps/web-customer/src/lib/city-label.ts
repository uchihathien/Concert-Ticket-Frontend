/**
 * Tên hiển thị có dấu cho thành phố.
 *
 * Danh sách thành phố đến thẳng từ dữ liệu sự kiện do ban tổ chức nhập, nên có lúc lẫn bản không
 * dấu ("Da Nang") cạnh bản có dấu ("Đà Lạt"). Hàm này CHỈ đổi chữ hiển thị: giá trị gửi lên URL
 * (`?city=`) vẫn là chuỗi gốc backend trả về, nên bộ lọc khớp đúng như trước.
 */

/** Khoá đã gấp (bỏ dấu, chữ thường, bỏ khoảng trắng/dấu chấm) → tên chuẩn có dấu. */
const CANONICAL: Record<string, string> = {
  hanoi: 'Hà Nội',
  danang: 'Đà Nẵng',
  hochiminh: 'TP. Hồ Chí Minh',
  hochiminhcity: 'TP. Hồ Chí Minh',
  tphochiminh: 'TP. Hồ Chí Minh',
  tphcm: 'TP. Hồ Chí Minh',
  hcm: 'TP. Hồ Chí Minh',
  saigon: 'TP. Hồ Chí Minh',
  haiphong: 'Hải Phòng',
  hue: 'Huế',
  dalat: 'Đà Lạt',
  cantho: 'Cần Thơ',
  nhatrang: 'Nha Trang',
  vungtau: 'Vũng Tàu',
  quynhon: 'Quy Nhơn',
  halong: 'Hạ Long',
  phuquoc: 'Phú Quốc',
  hoian: 'Hội An',
  bienhoa: 'Biên Hòa',
  buonmathuot: 'Buôn Ma Thuột',
  ninhbinh: 'Ninh Bình',
  thainguyen: 'Thái Nguyên',
  hungyen: 'Hưng Yên',
  laocai: 'Lào Cai',
  phutho: 'Phú Thọ',
  vinhlong: 'Vĩnh Long',
  yenbai: 'Yên Bái',
  quangninh: 'Quảng Ninh',
  khanhhoa: 'Khánh Hòa',
  lamdong: 'Lâm Đồng',
  binhduong: 'Bình Dương',
  dongnai: 'Đồng Nai',
  thanhhoa: 'Thanh Hóa',
  nghean: 'Nghệ An',
  quangnam: 'Quảng Nam',
  binhdinh: 'Bình Định',
};

/** Gấp chữ để so: bỏ dấu, `đ` → `d`, bỏ mọi thứ không phải chữ/số. */
export function foldCity(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Tên đã có dấu thì giữ nguyên (đó là cách ban tổ chức muốn viết, vd. "TP. Hồ Chí Minh" hay
 * "Hồ Chí Minh"); chỉ thay bản thuần ASCII khi nhận ra nó.
 */
export function cityLabel(city: string): string {
  if (/[^ -~]/.test(city)) return city;
  return CANONICAL[foldCity(city)] ?? city;
}
