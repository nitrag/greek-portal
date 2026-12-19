"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { confirmImport, previewImport, type ConfirmState, type PreviewState } from "./actions";

const ACTION_STYLE: Record<string, string> = {
  new: "bg-green-100 text-green-800",
  update: "bg-blue-100 text-blue-800",
  conflict: "bg-red-100 text-red-800",
  duplicate: "bg-amber-100 text-amber-800",
};

export function ImportClient() {
  const [preview, previewAction] = useActionState<PreviewState, FormData>(previewImport, null);

  return (
    <div className="space-y-6">
      <form action={previewAction} className="card flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="file" className="label">
            Members CSV
          </label>
          <input id="file" name="file" type="file" accept=".csv,text/csv" required className="text-sm" />
        </div>
        <SubmitButton>Preview import</SubmitButton>
      </form>

      {preview && !preview.ok && <p className="text-sm text-danger">{preview.error}</p>}

      {/* keyed by preview so a new preview starts a fresh confirm step */}
      {preview?.ok && <ConfirmStep key={preview.previewId} preview={preview} />}
    </div>
  );
}

type Preview = Extract<PreviewState, { ok: true }>;

function ConfirmStep({ preview }: { preview: Preview }) {
  const [done, confirmAction] = useActionState<ConfirmState, FormData>(confirmImport, null);

  if (done?.ok) {
    return (
      <div className="card space-y-3" role="status">
        <h2 className="font-semibold text-green-800">Import applied</h2>
        <p className="text-sm text-gray-700">
          <strong>{done.applied.new}</strong> new, <strong>{done.applied.update}</strong> updated,{" "}
          <strong>{done.applied.skipped}</strong> skipped.
        </p>
        <p className="text-sm text-gray-600">
          New and changed addresses are being placed on the map in the background. This can take a minute or two.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/admin/members" className="font-medium text-brand-primary underline">
            View members
          </Link>
          <span className="text-gray-500">To import another file, choose it above and preview again.</span>
        </div>
      </div>
    );
  }

  return (
    <form action={confirmAction} className="space-y-4">
      <input type="hidden" name="csv" value={preview.csv} />
      <div className="card flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          <strong>{preview.summary.new}</strong> new
        </span>
        <span>
          <strong>{preview.summary.update}</strong> updated
        </span>
        <span>
          <strong>{preview.summary.unchanged}</strong> unchanged
        </span>
        <span>
          <strong>{preview.summary.conflict}</strong> conflicts
        </span>
        <span>
          <strong>{preview.summary.duplicate}</strong> duplicates in file
        </span>
        <span>
          <strong>{preview.rowErrors.length}</strong> row errors
        </span>
      </div>

      {preview.rowErrors.length > 0 && (
        <ul className="card list-disc pl-6 text-sm text-gray-700">
          {preview.rowErrors.slice(0, 20).map((e, i) => (
            <li key={i}>
              Line {e.line}: {e.message}
            </li>
          ))}
        </ul>
      )}

      <div className="card overflow-x-auto !p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Line</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {preview.rows.map((r) => (
              <tr key={r.line}>
                <td className="px-3 py-2 text-gray-500">{r.line}</td>
                <td className="px-3 py-2">{r.name}</td>
                <td className="px-3 py-2">
                  <span className={`badge ${ACTION_STYLE[r.action] ?? ""}`}>{r.action}</span>
                </td>
                <td className="px-3 py-2 text-gray-600">
                  {[...r.notes, ...r.warnings].join("; ")}
                  {r.possibleDup && (
                    <label className="ml-2 inline-flex items-center gap-1 text-xs">
                      <input type="hidden" name="dup" value={r.line} />
                      <input type="checkbox" name="importAnyway" value={r.line} defaultChecked /> import anyway
                    </label>
                  )}
                </td>
              </tr>
            ))}
            {preview.rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                  Nothing to change.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-4">
        <SubmitButton>Confirm and apply</SubmitButton>
        {done && !done.ok && <FormMessage state={{ ok: false, error: done.message }} />}
      </div>
    </form>
  );
}
