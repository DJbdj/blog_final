import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  IMPORT_TOAST,
  importMarkdownWithMedia,
  showImportedDraftError,
  showImportError,
  showUnsavedImages,
} from "@/features/posts/utils/markdown-import-feedback";
import { toast } from "@/lib/toast";
import { orpc, orpcClient } from "@/lib/orpc";
import { m } from "@/paraglide/messages";

/**
 * Creates a Post and opens it in the editor: the sidebar's compose button,
 * the command palette, the overview and the Posts list all start here. With
 * files, the Post is the Markdown article among them, and it opens only if the
 * Admin is still on the Posts list.
 */
export function useCreatePost() {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (files: Array<File> | void) => {
      if (!files) {
        const { id } = await orpcClient.posts.admin.create();
        return { id, importedTitle: null };
      }
      const result = await importMarkdownWithMedia(files);
      if (result.error) {
        showImportError(result.error);
        return null;
      }
      const { post, unsavedImages } = result.data;
      const { id } = await orpcClient.posts.admin.create({ data: post });
      showUnsavedImages(unsavedImages);
      return { id, importedTitle: post.title };
    },
    onSettled: (_, _error, files) => {
      if (files)
        void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
    },
    onSuccess: (post) => {
      if (!post) return;
      void queryClient.invalidateQueries({
        queryKey: orpc.posts.admin.list.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.dashboard.overview.key(),
      });
      const open = () =>
        void navigate({
          to: "/admin/posts/edit/$id",
          params: { id: String(post.id) },
        });
      // An import can take a while; an Admin who went on to another page is not
      // pulled off it.
      const { pathname } = router.state.location;
      if (
        post.importedTitle === null ||
        pathname.replace(/\/$/, "") === "/admin/posts"
      ) {
        open();
        return;
      }
      toast.success(m.admin_posts_import_done({ title: post.importedTitle }), {
        ...IMPORT_TOAST,
        action: { label: m.admin_posts_import_open(), onClick: open },
      });
    },
    onError: (error, files) => {
      if (files) showImportedDraftError(error);
      else toast.error(m.admin_posts_create_failed());
    },
  });
}
