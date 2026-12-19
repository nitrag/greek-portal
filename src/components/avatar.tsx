import { avatarSrc, initialsOf } from "@/lib/avatar";

const SIZES = {
  sm: { box: "size-6 text-[10px]", px: 24 },
  md: { box: "size-10 text-sm", px: 40 },
  lg: { box: "size-28 text-3xl sm:size-32 sm:text-4xl", px: 128 },
} as const;

export type AvatarSize = keyof typeof SIZES;

/**
 * Member avatar: the uploaded photo (via the authenticated /api/avatars redirect) or brand-colored
 * initials. `photoVersion` is the photo's updated-at in ms (null = no photo).
 */
export function Avatar({
  memberId,
  name,
  photoVersion,
  size = "md",
  className = "",
}: {
  memberId: string;
  name: string;
  photoVersion: number | null;
  size?: AvatarSize;
  className?: string;
}) {
  const s = SIZES[size];
  const base = `${s.box} shrink-0 rounded-full ${className}`;
  if (photoVersion) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarSrc(memberId, photoVersion)}
        alt={name}
        width={s.px}
        height={s.px}
        loading="lazy"
        className={`${base} bg-brand-primary-soft object-cover`}
        data-testid="avatar-img"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      className={`${base} inline-flex select-none items-center justify-center bg-brand-primary-soft font-semibold text-brand-primary`}
      data-testid="avatar-initials"
    >
      {initialsOf(name)}
    </span>
  );
}
