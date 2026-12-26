import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FloatingPopover } from "@/components/ui/floating-popover";
import { Input } from "@/components/ui/input";
import { StatusText } from "@/components/ui/status-text";
import type { ImportXMomentResult } from "@/features/moments/schema/moments.schema";
import { orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";
import { momentErrorMessage } from "./moment-draft";
import { useMomentRefresh } from "./use-moment-refresh";

/**
 * Popover on the Moment composer toolbar for importing an X post by link.
 * Posts up to 1000 characters appear in Moments under author "X"; longer posts
 * are published under Category 「X推文」.
 */
export function MomentXImportPopover({
  open,
  anchor,
  onClose,
  onImported,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  onImported?: (result: ImportXMomentResult) => void;
}) {
  const refresh = useMomentRefresh();
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const importTweet = useMutation({
    mutationFn: (rawUrl: string) =>
      orpcClient.moments.admin.importX({ url: rawUrl.trim() }),
    onMutate: () => setError(null),
    onSuccess: async (result) => {
      setUrl("");
      setError(null);
      if (result.kind === "moment") {
        if (result.created) {
          toast.success(m.moment_admin_import_x_moment_created());
          await refresh();
        } else {
          toast.info(m.moment_admin_import_x_moment_exists());
        }
      } else if (result.created) {
        toast.success(
          m.moment_admin_import_x_post_created({ title: result.post.title }),
        );
      } else {
        toast.info(
          m.moment_admin_import_x_post_exists({ title: result.post.title }),
        );
      }
      onImported?.(result);
      onClose();
    },
    onError: (failure) => setError(momentErrorMessage(failure)),
  });

  const dismiss = () => {
    if (importTweet.isPending) return;
    setError(null);
    onClose();
  };

  return (
    <FloatingPopover
      open={open}
      anchor={anchor}
      onDismiss={dismiss}
      returnFocusOnEscape
      initialFocus={() => inputRef.current}
      role="dialog"
      aria-label={m.moment_admin_import_x()}
      className="w-96 max-w-[calc(100vw-1rem)] p-3"
    >
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!url.trim() || importTweet.isPending) return;
          importTweet.mutate(url);
        }}
      >
        <Input
          ref={inputRef}
          type="text"
          value={url}
          disabled={importTweet.isPending}
          aria-label={m.moment_admin_import_x()}
          placeholder={m.moment_admin_import_x_placeholder()}
          onChange={(event) => {
            setUrl(event.target.value);
            if (error) setError(null);
          }}
        />
        <p className="text-xs leading-relaxed fuwari-text-50">
          {m.moment_admin_import_x_hint()}
        </p>
        {error ? (
          <StatusText error className="text-xs">
            {error}
          </StatusText>
        ) : null}
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" disabled={importTweet.isPending} onClick={dismiss}>
            {m.common_cancel()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={importTweet.isPending}
            disabled={!url.trim() || importTweet.isPending}
          >
            {m.moment_admin_import_x_submit()}
          </Button>
        </div>
      </form>
    </FloatingPopover>
  );
}
