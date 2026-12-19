type B = { type: string; isOfficial: boolean; locked: boolean; hidden: boolean; pinned?: boolean; visibility?: string };

export function ThreadBadges({ t }: { t: B }) {
  return (
    <>
      {t.pinned && <span className="badge">Pinned</span>}
      {t.type === "announcement" && <span className="badge !bg-brand-primary !text-white">Announcement</span>}
      {t.isOfficial && <span className="badge !bg-brand-primary-soft !text-brand-primary">Official</span>}
      {t.visibility === "officers" && <span className="badge">Officers only</span>}
      {t.locked && <span className="badge">Locked</span>}
      {t.hidden && <span className="badge !bg-danger/10 !text-danger">Hidden</span>}
    </>
  );
}
