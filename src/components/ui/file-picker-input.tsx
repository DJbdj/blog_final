import type { ComponentProps, Ref } from "react";

/** Hidden file picker primitive kept inside `src/components/ui`. */
export function FilePickerInput({
  ref,
  className = "sr-only",
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  ref?: Ref<HTMLInputElement>;
}) {
  return <input ref={ref} type="file" className={className} {...props} />;
}
