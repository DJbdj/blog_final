import { createFileRoute } from "@tanstack/react-router";
import { handleUmamiSend } from "@/features/post-popularity/umami-send-handler";

export const Route = createFileRoute("/api/send")({
  server: {
    handlers: {
      ANY: ({ request, context }) => handleUmamiSend(request, context),
    },
  },
});
