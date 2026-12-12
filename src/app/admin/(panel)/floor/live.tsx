"use client";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { StaffFloor, type StaffDo } from "@/components/floor/staff";
import { useToast } from "@/components/ui/toast";
import type { StaffBoard } from "@/lib/availability";
import { floorTap } from "./actions";

/** The live floor inside the panel: the same component and the same actions as the staff screen. */
export function LiveFloor({ board }: { board: StaffBoard }) {
  const router = useRouter();
  const toast = useToast();
  const act = useCallback<StaffDo>(
    async (a) => {
      try {
        const r = await floorTap(a);
        if (r.error) toast(r.error, { tone: "bad" });
        else if (r.ok) toast(r.ok, { icon: "check" });
        router.refresh();
        return !r.error;
      } catch {
        toast("Nie udało się. Spróbuj jeszcze raz.", { tone: "bad" });
        return false;
      }
    },
    [router, toast],
  );
  return <StaffFloor board={board} act={act} wide />;
}
