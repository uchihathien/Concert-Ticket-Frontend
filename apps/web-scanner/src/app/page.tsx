import { SessionPicker } from '@/components/SessionPicker';
import { TopBar } from '@/components/TopBar';
import styles from './home.module.css';

/**
 * Màn chọn suất cho nhân viên soát vé.
 * Middleware đã chặn khách chưa đăng nhập ở `/login`, nên màn này luôn ở trạng thái "đã đăng nhập".
 */
export default function SessionPickerPage() {
  return (
    <div className={styles.screen}>
      <TopBar />

      <main className={styles.content}>
        <header className={styles.intro}>
          <div>
            <p className={styles.kicker}>Khu vực nhân viên</p>
            <h1 className={styles.title}>
              Bắt đầu ca <span>soát vé.</span>
            </h1>
          </div>
          <p className={styles.subtitle}>Chọn suất bạn được giao để mở camera soát vé.</p>
        </header>

        <div className={styles.form}>
          <SessionPicker />
        </div>
      </main>

      <footer className={styles.footer}>
        <p className={styles.footerLabel}>Quy tắc soát vé</p>
        <p className={styles.footerText}>
          Mỗi vé chỉ được chấp nhận một lần. Kết quả được xác thực trực tiếp với máy chủ.
        </p>
      </footer>
    </div>
  );
}
