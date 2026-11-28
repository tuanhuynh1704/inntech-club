import { connection } from "next/server";

import ApplicationForm from "@/components/community/application-form";
import { getCampaignState } from "@/lib/server/campaigns";
import { facebookUrl } from "@/data/site";
import { ArrowUpRight } from "@/components/icons";

import ui from "@/components/hub/hub-ui.module.css";
import styles from "./application-section.module.css";

type Props = {
  campaignSlug: string;
};

function formatInstant(value: string | null, timeZone: string): string | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return null;
  }
}

function FanpageCta({ label }: { label: string }) {
  return (
    <a
      className={ui.buttonGhost}
      href={facebookUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label}
      <span className={ui.buttonIcon}>
        <ArrowUpRight />
      </span>
    </a>
  );
}

/**
 * Server container: đọc trạng thái campaign mỗi request (không cache open).
 * Nằm trong <Suspense> để route giữ phần tĩnh; không đặt data-reveal ở đây.
 */
export default async function ApplicationSection({ campaignSlug }: Props) {
  await connection();
  const campaign = await getCampaignState(campaignSlug);

  if (campaign.open) {
    const opens = formatInstant(campaign.opensAt, campaign.timezone);
    const closes = formatInstant(campaign.closesAt, campaign.timezone);
    return (
      <div className={styles.openPanel}>
        <div className={styles.windowBox}>
          <p className={styles.windowLabel}>Đợt ứng tuyển đang mở</p>
          {opens || closes ? (
            <p className={styles.windowValue}>
              {opens ? <>Mở từ <strong>{opens}</strong></> : null}
              {opens && closes ? " — " : null}
              {closes ? <>Đóng lúc <strong>{closes}</strong></> : null}
              <span className={styles.timezone}>
                {" "}
                (giờ {campaign.timezone})
              </span>
            </p>
          ) : (
            <p className={styles.windowValue}>
              Hạn chót theo thông báo của CLB.
            </p>
          )}
        </div>
        <ApplicationForm campaignSlug={campaign.slug} />
      </div>
    );
  }

  if (campaign.status === "missing" || campaign.status === "error") {
    return (
      <div className={ui.callout} role="note">
        <p>
          Hiện chưa thể nhận ứng tuyển trực tuyến. Bạn vui lòng theo dõi
          fanpage của CLB để biết thời điểm mở đợt tiếp theo.
        </p>
        <FanpageCta label="Theo dõi fanpage" />
      </div>
    );
  }

  const notStarted = campaign.status === "draft";
  return (
    <div className={ui.callout} role="note">
      <p>
        {notStarted
          ? "Đợt ứng tuyển chưa mở. Hạn nộp và biểu mẫu sẽ được công bố trên fanpage khi đợt tuyển bắt đầu."
          : "Đợt ứng tuyển đã kết thúc. Mùa tuyển tiếp theo sẽ được công bố trên fanpage của CLB."}
      </p>
      <FanpageCta label="Theo dõi fanpage" />
    </div>
  );
}
