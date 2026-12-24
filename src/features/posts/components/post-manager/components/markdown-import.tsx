import { FileUp, FolderOpen, Upload } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import { ActionMenu } from "@/components/ui/action-menu";
import { buttonClass, type ButtonVariant } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { m } from "@/paraglide/messages";

export function MarkdownImport({
  disabled,
  onSelect,
  variant = "outline",
  className,
}: {
  disabled: boolean;
  onSelect: (files: Array<File>) => void;
  variant?: ButtonVariant;
  className?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const select = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (input.files?.length) onSelect(Array.from(input.files));
    input.value = "";
  };
  return (
    <>
      <ActionMenu
        label={m.admin_posts_import()}
        disabled={disabled}
        trigger={
          <>
            <Upload size={16} aria-hidden />
            <span>{m.admin_posts_import()}</span>
          </>
        }
        triggerClassName={buttonClass({ variant, className })}
        items={[
          {
            label: m.admin_posts_import_file(),
            icon: FileUp,
            onSelect: () => file.current?.click(),
          },
          {
            label: m.admin_posts_import_folder(),
            icon: FolderOpen,
            onSelect: () => folder.current?.click(),
          },
        ]}
      />
      <Input
        ref={file}
        hidden
        className="hidden"
        type="file"
        accept=".md,.markdown,text/markdown"
        onChange={select}
      />
      <Input
        ref={folder}
        hidden
        className="hidden"
        type="file"
        {...{ webkitdirectory: "" }}
        onChange={select}
      />
    </>
  );
}
