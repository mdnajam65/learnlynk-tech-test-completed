// backend/edge-functions/create-task/index.ts
// Supabase Edge Function (Deno) — create-task
// Uses Supabase REST (to avoid bundling ESM client) and the Service Role key.
// Adds a realtime-ish event by inserting into `task_events` table after creating a task.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const SUPABASE_URL = (Deno as any).env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = (Deno as any).env.get("SUPABASE_SERVICE_ROLE_KEY")!;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

type CreateTaskPayload = {
  application_id: string;
  task_type: string;
  due_at: string;
  title?: string | null;
};

const VALID_TYPES = ["call", "email", "review"];

const restHeaders = {
  "Content-Type": "application/json",
  apikey: SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
};

async function fetchApplication(application_id: string) {
  const url = `${SUPABASE_URL}/rest/v1/applications?id=eq.${encodeURIComponent(application_id)}&select=id,tenant_id`;
  const resp = await fetch(url, { method: "GET", headers: restHeaders });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Failed to fetch application: ${resp.status} ${txt}`);
  }
  const data = await resp.json();
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

async function insertTask(payload: Record<string, unknown>) {
  const url = `${SUPABASE_URL}/rest/v1/tasks`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      ...restHeaders,
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Failed to insert task: ${resp.status} ${txt}`);
  }
  const data = await resp.json();
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

async function insertTaskEvent(task_id: string, eventName = "task.created") {
  const url = `${SUPABASE_URL}/rest/v1/task_events`;
  const payload = { event: eventName, task_id };
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      ...restHeaders,
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Failed to insert task_event: ${resp.status} ${txt}`);
  }
  const data = await resp.json();
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const body = (await req.json().catch(() => null)) as Partial<CreateTaskPayload> | null;
    if (!body) {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { application_id, task_type, due_at, title } = body;

    // Basic validation
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!application_id || typeof application_id !== "string" || !uuidRegex.test(application_id)) {
      return new Response(JSON.stringify({ error: "application_id is required and must be a valid UUID" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!task_type || typeof task_type !== "string" || !VALID_TYPES.includes(task_type)) {
      return new Response(
        JSON.stringify({ error: `task_type must be one of: ${VALID_TYPES.join(", ")}` }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    if (!due_at || typeof due_at !== "string") {
      return new Response(JSON.stringify({ error: "due_at is required and must be an ISO timestamp string" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const dueDate = new Date(due_at);
    if (Number.isNaN(dueDate.getTime())) {
      return new Response(JSON.stringify({ error: "due_at is not a valid timestamp" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (dueDate.getTime() < Date.now()) {
      return new Response(JSON.stringify({ error: "due_at must be a future timestamp" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Fetch application to get tenant_id
    const application = await fetchApplication(application_id);
    if (!application) {
      return new Response(JSON.stringify({ error: "application_id not found" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Prepare task insert payload
    const insertPayload: Record<string, unknown> = {
      application_id,
      tenant_id: application.tenant_id,
      type: task_type,
      due_at: dueDate.toISOString(),
      status: "open",
    };
    if (title && typeof title === "string") insertPayload.title = title;

    // Insert task
    const inserted = await insertTask(insertPayload);
    if (!inserted || !inserted.id) {
      return new Response(JSON.stringify({ error: "Failed to create task" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Insert a task_events row to broadcast the "task.created" event (best-effort)
    try {
      await insertTaskEvent(inserted.id, "task.created");
    } catch (evErr) {
      console.error("Warning: failed to insert task_events row:", evErr);
    }

    // Success response
    return new Response(JSON.stringify({ success: true, task_id: inserted.id }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("Function error:", err?.message ?? err);
    return new Response(
      JSON.stringify({ error: "Internal server error", detail: err?.message ?? null }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
});
