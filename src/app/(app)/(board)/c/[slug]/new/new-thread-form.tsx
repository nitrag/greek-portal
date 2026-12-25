"use client";

import { PostForm, type ConfirmPrompt } from "@/components/discussion/composer";
import type { ActionResult } from "@/server/members";

export function NewThreadForm({
  action,
  channel,
  channelOfficersOnly = false,
  isOfficer,
}: {
  action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  channel: string;
  /** the channel itself is visible to officers only */
  channelOfficersOnly?: boolean;
  isOfficer: boolean;
}) {
  /** An announcement notifies everyone who can see it (src/server/discussion/notify.ts): make the officer confirm. */
  const confirmAnnouncement = (form: HTMLFormElement): ConfirmPrompt | null => {
    const fd = new FormData(form);
    if (fd.get("type") !== "announcement") return null;
    const officersOnly = channelOfficersOnly || fd.get("visibility") === "officers";
    return officersOnly
      ? {
          title: "Notify all officers?",
          message: <p>This announcement is visible to officers only. Posting it will notify every officer.</p>,
          confirmLabel: "Post and notify officers",
        }
      : {
          title: "Notify all members?",
          message: (
            <p>
              Posting an announcement notifies <span className="font-medium">every active member</span>, including members who
              have never signed in, by email or push, unless they turned notifications off. Only the first post goes to everyone:
              replies go only to people who follow the thread.
            </p>
          ),
          confirmLabel: "Post and notify everyone",
        };
  };
  return (
    <PostForm action={action} hidden={{ channel }} defaultTitle="" submitLabel="Post thread" rows={8} confirm={confirmAnnouncement}>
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
