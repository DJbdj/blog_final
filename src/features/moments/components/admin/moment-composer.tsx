import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { XIcon } from "@/components/common/brand-icon";
import { IconButton } from "@/components/ui/icon-button";
import { orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";
import type { MomentDraft } from "./moment-draft";
import { createInputOf, EMPTY_DRAFT, momentErrorMessage } from "./moment-draft";
import {
  clearStoredDraft,
  loadStoredDraft,
  saveStoredDraft,
} from "./moment-draft-storage";
import { MomentForm } from "./moment-form";
import { MomentXImportPopover } from "./moment-x-import-popover";
import { useMomentRefresh } from "./use-moment-refresh";

/**
 * The box above the timeline for a new Moment. What is typed and attached
 * stays in the browser until it is posted, and comes back the next time the
 * box opens. A post is public at once; the form is cleared and the page
 * refreshed when it went through, and kept as it was, with the reason, when
 * it did not.
 */
export function MomentComposer({ onPosted }: { onPosted?: () => void }) {
  const refresh = useMomentRefresh();
  // A new key is a new form: text and attachments start over.
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [xImportOpen, setXImportOpen] = useState(false);
  const [xImportAnchor, setXImportAnchor] = useState<HTMLElement | null>(null);
  // Read where the box mounts, which is in the browser: only the Admin's
  // session shows it, and that loads there.
  const [initial, setInitial] = useState(
    () => loadStoredDraft() ?? EMPTY_DRAFT,
  );

  const post = useMutation({
    mutationFn: (draft: MomentDraft) =>
      orpcClient.moments.admin.create(createInputOf(draft)),
    onMutate: () => setError(null),
    onSuccess: async () => {
      clearStoredDraft();
      toast.success(m.moment_admin_posted());
      setInitial(EMPTY_DRAFT);
      setFormKey((key) => key + 1);
      await refresh();
      onPosted?.();
    },
    onError: (failure) => setError(momentErrorMessage(failure)),
  });

  return (
    <>
      <MomentForm
        key={formKey}
        label={m.moment_admin_composer_label()}
        initial={initial}
        submitLabel={m.moment_admin_post()}
        submitting={post.isPending}
        collapsible
        keepOpen={xImportOpen}
        extraTools={
          <IconButton
            ref={setXImportAnchor}
            label={m.moment_admin_import_x()}
            disabled={post.isPending}
            aria-haspopup="dialog"
            aria-expanded={xImportOpen}
            onClick={() => setXImportOpen((open) => !open)}
          >
            <XIcon size={15} />
          </IconButton>
        }
        error={error}
        onSubmit={(draft) => post.mutate(draft)}
        onDraftChange={saveStoredDraft}
      />
      <MomentXImportPopover
        open={xImportOpen}
        anchor={xImportAnchor}
        onClose={() => setXImportOpen(false)}
        onImported={(result) => {
          if (result.kind === "moment" && result.created) {
            onPosted?.();
          }
        }}
      />
    </>
  );
}
