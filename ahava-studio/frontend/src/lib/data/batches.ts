import { z } from "zod";
import { supabase } from "@/lib/supabase";
export const stages = {
  received: "Recebido",
  downloaded: "Baixado",
  awaiting_edit: "Aguardando edição",
  edited: "Editado",
  ready_to_send: "Pronto para envio",
  sent: "Enviado",
  confirmed: "Confirmado",
  pending_identification: "Pendente de identificação",
  failed: "Falha",
};
export const batchId = z.string().uuid();
const brokerSchema = z.object({ id: batchId, full_name: z.string() });
export const stageSchema = z.enum(
  Object.keys(stages) as [keyof typeof stages, ...(keyof typeof stages)[]],
);
const countSchema = z.number().int().nonnegative();
const pageSchema = z.number().int().min(1).max(100000);
const batchSchema = z.object({
  id: batchId,
  status: stageSchema,
  detected_property_code: z.string().nullable(),
  expected_photo_count: countSchema,
  updated_at: z.string().datetime({ offset: true }),
  brokers: z.object({ full_name: z.string() }).nullable(),
  properties: z.object({ property_code: z.string(), cover_confirmed: z.boolean() }).nullable(),
});
const photoSchema = z.object({
  id: batchId,
  sequence_number: z.number().int().positive(),
  display_order: z.number().int().positive(),
  original_path: z.string().nullable(),
  edited_path: z.string().nullable(),
  status: z.enum([
    "pending_download",
    "downloaded",
    "corrupted",
    "editing",
    "edited",
    "edit_failed",
    "uploaded",
  ]),
  last_error: z.string().nullable(),
  width: countSchema.nullable(),
  height: countSchema.nullable(),
});
export async function brokerOptions() {
  const rows: z.infer<typeof brokerSchema>[] = [];
  for (let start = 0; ; start += 100) {
    const { data, error } = await supabase
      .from("brokers")
      .select("id,full_name")
      .order("full_name")
      .order("id")
      .range(start, start + 99);
    if (error) throw error;
    const chunk = brokerSchema.array().parse(data ?? []);
    rows.push(...chunk);
    if (chunk.length < 100) return rows;
  }
}
export async function batchActivity(id: string) {
  batchId.parse(id);
  const [h, e] = await Promise.all([
    supabase
      .from("stage_history")
      .select("id,to_status,created_at")
      .eq("batch_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("batch_exceptions")
      .select("id,message")
      .eq("batch_id", id)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (h.error || e.error) throw h.error ?? e.error;
  return {
    history: z
      .object({
        id: batchId,
        to_status: stageSchema,
        created_at: z.string().datetime({ offset: true }),
      })
      .array()
      .parse(h.data ?? []),
    exceptions: z
      .object({ id: batchId, message: z.string() })
      .array()
      .parse(e.data ?? []),
  };
}
export const filtersSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{0,30}$/)
    .default(""),
  broker: z.union([z.literal(""), batchId]).default(""),
  since: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default(""),
  pending: z.boolean().default(false),
});
export async function dashboardCounts() {
  const { data, error } = await supabase.rpc("get_dashboard_counts");
  if (error) throw error;
  return z
    .object({
      total_batches: countSchema,
      by_status: z.object(
        Object.fromEntries(Object.keys(stages).map((key) => [key, countSchema])) as Record<
          keyof typeof stages,
          typeof countSchema
        >,
      ),
      open_exceptions: countSchema,
    })
    .parse(data);
}
export async function filteredBatches(page: number, input: z.input<typeof filtersSchema>) {
  const f = filtersSchema.parse(input);
  pageSchema.parse(page);
  let q = supabase
    .from("photo_batches")
    .select(
      `id,status,detected_property_code,expected_photo_count,updated_at,brokers(full_name),properties(property_code,cover_confirmed)${f.pending ? ",batch_exceptions!inner(status)" : ""}`,
      { count: "exact" },
    );
  if (f.code) q = q.eq("detected_property_code", f.code);
  if (f.broker) q = q.eq("broker_id", f.broker);
  if (f.since) q = q.gte("created_at", `${f.since}T00:00:00Z`);
  if (f.pending) q = q.eq("batch_exceptions.status", "open");
  const { data, error, count } = await q
    .order("updated_at", { ascending: false })
    .order("id")
    .range((page - 1) * 20, page * 20 - 1);
  if (error) throw error;
  return { rows: batchSchema.array().parse(data ?? []), total: countSchema.parse(count ?? 0) };
}
export function safePath(path: string, id: string) {
  batchId.parse(id);
  const parts = path.split("/");
  if (
    parts[1] !== id ||
    parts.some((p) => !p || p === ".." || p === ".") ||
    path.includes("\\") ||
    path.includes("%")
  )
    throw new Error("Arquivo inválido");
  return path;
}
export async function listBatches(page: number) {
  pageSchema.parse(page);
  const { data, error, count } = await supabase
    .from("photo_batches")
    .select(
      "id,status,detected_property_code,expected_photo_count,updated_at,brokers(full_name),properties(property_code,cover_confirmed)",
      {
        count: "exact",
      },
    )
    .order("updated_at", { ascending: false })
    .order("id")
    .range((page - 1) * 20, page * 20 - 1);
  if (error) throw error;
  return { rows: batchSchema.array().parse(data ?? []), total: countSchema.parse(count ?? 0) };
}
export async function detail(id: string, page = 1) {
  pageSchema.parse(page);
  batchId.parse(id);
  const [b, p] = await Promise.all([
    supabase
      .from("photo_batches")
      .select(
        "id,status,detected_property_code,expected_photo_count,updated_at,integrity_verified_at,original_zip_path,edited_zip_path,brokers(full_name),properties(property_code,cover_confirmed)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("photos")
      .select(
        "id,sequence_number,display_order,original_path,edited_path,status,last_error,width,height",
        { count: "exact" },
      )
      .eq("batch_id", id)
      .order("display_order")
      .order("sequence_number")
      .range((page - 1) * 24, page * 24 - 1),
  ]);
  if (b.error || p.error) throw b.error ?? p.error;
  return {
    batch: batchSchema
      .extend({
        integrity_verified_at: z.string().datetime({ offset: true }).nullable(),
        original_zip_path: z.string().nullable(),
        edited_zip_path: z.string().nullable(),
      })
      .nullable()
      .parse(b.data),
    photos: photoSchema.array().parse(p.data ?? []),
    total: countSchema.parse(p.count ?? 0),
  };
}
export async function signed(bucket: string, path: string, id: string, download = false) {
  if (!["photos-original", "photos-edited", "batch-zips"].includes(bucket))
    throw new Error("Bucket inválido");
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(safePath(path, id), 300, download ? { download: true } : undefined);
  if (error || !data?.signedUrl) throw error ?? new Error("Arquivo indisponível");
  return data.signedUrl;
}

// A single thumbnail per visible card keeps private image requests bounded by the page size.
export async function batchPreview(id: string) {
  batchId.parse(id);
  const { data, error, count } = await supabase
    .from("photos")
    .select("original_path", { count: "exact" })
    .eq("batch_id", id)
    .not("original_path", "is", null)
    .order("display_order")
    .order("sequence_number")
    .limit(1);
  if (error) throw error;
  const rows = z
    .object({ original_path: z.string() })
    .array()
    .parse(data ?? []);
  return { path: rows[0]?.original_path ?? null, downloaded: countSchema.parse(count ?? 0) };
}
