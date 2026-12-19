import { logoSrc, type Branding } from "@/lib/branding";

/**
 * The site's logo image, or its name as a text wordmark when no logo is uploaded.
 * A plain <img>: the source is a redirect to a presigned URL, so next/image cannot optimize it.
 */
export function BrandLogo({
  branding,
  imgClassName = "h-9",
  textClassName = "text-lg",
}: {
  branding: Pick<Branding, "siteName" | "logoKey" | "logoVersion">;
  imgClassName?: string;
  textClassName?: string;
}) {
  if (branding.logoKey) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logoSrc(branding.logoVersion)} alt={branding.siteName} data-testid="brand-logo" className={`${imgClassName} w-auto max-w-full object-contain`} />
    );
  }
  return (
    <span data-testid="brand-wordmark" className={`block max-w-[10rem] truncate font-bold tracking-tight text-brand-primary sm:max-w-[16rem] ${textClassName}`}>
      {branding.siteName}
    </span>
  );
}
