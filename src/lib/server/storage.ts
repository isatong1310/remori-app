import "server-only";
import { supabase } from "./clients";
import { createMediaStorage } from "./media-storage.mjs";

export const mediaStorage = createMediaStorage({ legacy: supabase.storage });
