import { revalidatePath, revalidateTag } from "next/cache";
import { REGISTER_TAG } from "@/lib/live";

/** After a register change: re-read the register and regenerate every page on its next visit. */
export function refreshSite() {
  try {
    revalidateTag(REGISTER_TAG);
    revalidatePath("/", "layout");
  } catch (err) {
    console.error("[refreshSite]", err);
  }
}
