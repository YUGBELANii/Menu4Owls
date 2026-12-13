import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/server/admin-auth";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BUCKET = "menu-images";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

export async function POST(req: Request) {
  const admin = await getAdminUser(req);
  if (!admin) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Please upload a JPG, PNG, WEBP or GIF image." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image must be smaller than 5 MB." }, { status: 400 });
  }

  const ext = ALLOWED_TYPES.get(file.type) || "jpg";
  const path = `${Date.now()}-${crypto.randomUUID()}.${ext}`;

  try {
    const db = getServiceSupabase();
    const bytes = Buffer.from(await file.arrayBuffer());
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) throw error;
    const { data } = db.storage.from(BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) throw new Error("Public URL could not be generated.");
    return NextResponse.json({ url: data.publicUrl, path });
  } catch (e: any) {
    console.error("Admin image upload failed:", e?.message || e);
    return NextResponse.json({ error: "Could not upload image." }, { status: 500 });
  }
}
