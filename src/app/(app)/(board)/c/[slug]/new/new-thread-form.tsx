"use client";

import { PostForm } from "@/components/discussion/composer";
import type { ActionResult } from "@/server/members";

export function NewThreadForm({
  action,
  channel,
  isOfficer,
}: {
  action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  channel: string;
  isOfficer: boolean;
}) {
  return (
    <PostForm action={action} hidden={{ channel }} defaultTitle="" submitLabel="Post thread" rows={8}>
      {isOfficer && (
        <fieldset className="grid gap-3 rounded-md border border-gray-200 p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-medium text-gray-500">Officer options</legend>
          <div>
            <label className="label" htmlFor="type">
              Type
            </label>
            <select id="type" name="type" className="input" defaultValue="discussion">
              <option value="discussion">Discussion</option>
              <option value="announcement">Announcement (notifies everyone)</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="visibility">
              Visibility
            </label>
            <select id="visibility" name="visibility" className="input" defaultValue="inherit">
              <option value="inherit">Same as channel</option>
              <option value="officers">Officers only</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="pinned" /> Pin to top
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isOfficial" /> Mark as official
          </label>
        </fieldset>
      )}
    </PostForm>
  );
}
