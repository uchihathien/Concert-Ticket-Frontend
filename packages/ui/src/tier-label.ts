/**
 * Nhãn phụ cho tên hạng vé, in dưới tên khu: "Hạng FELLOW-C3".
 *
 * Nhiều ban tổ chức đã tự đặt tên bắt đầu bằng "Hạng" ("Hạng VIP (Không dành cho trẻ em…)") — thêm
 * tiền tố nữa thành "Hạng Hạng VIP". Tên đã có chữ "Hạng"/"Vé" ở đầu thì giữ nguyên.
 */
export function tierLabel(name: string): string {
  const trimmed = name.trim();
  return /^(hạng|vé)\s/iu.test(trimmed) ? trimmed : `Hạng ${trimmed}`;
}
