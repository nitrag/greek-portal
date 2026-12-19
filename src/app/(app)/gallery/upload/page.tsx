import Link from "next/link";
import { requireMember } from "@/server/authz";
import { requireFeature } from "@/server/features";
import { listAllTags } from "@/server/photos";
import { UploadClient } from "./upload-client";

export const metadata = { title: "Upload photos" };

export default async function UploadPage() {
  await requireMember();
  await requireFeature("gallery");
  const suggestions = await listAllTags();
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">Upload photos</h1>
        <Link href="/gallery" className="text-sm text-brand-primary hover:underline">
          Back to gallery
        </Link>
      </div>
      <UploadClient suggestions={suggestions} />
    </div>
  );
}
