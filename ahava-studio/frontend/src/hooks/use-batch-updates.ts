import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
export function useBatchUpdates(refresh: () => void) {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const channel = supabase.channel(`batches-${crypto.randomUUID()}`);
    ["photo_batches", "photos", "batch_exceptions"].forEach((table) =>
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh),
    );
    channel.subscribe((status) => setConnected(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refresh]);
  return connected;
}
