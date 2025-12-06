import { useEffect, useState } from "react";
// import { supabase } from "../../../lib/supabaseClient";
import { supabase } from "../../lib/supabaseClient";

type Task = {
  id: string;
  title:string;
  type: string;
  status: string;
  application_id: string;
  due_at: string;
};

export default function TodayDashboard() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function fetchTasks() {
    setLoading(true);
    setError(null);

    try {
      // Calculate start and end of "today" in the user's local timezone
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      // Query Supabase for tasks due today where status != 'completed'
      const { data, error: fetchError } = await supabase
        .from<Task>("tasks")
        .select("id, title, type, status, application_id, due_at")
        .gte("due_at", start.toISOString())
        .lt("due_at", end.toISOString())
        .neq("status", "completed")
        .order("due_at", { ascending: true });

      if (fetchError) {
        console.error("Error fetching tasks:", fetchError);
        setError("Failed to load tasks from server.");
        setTasks([]);
        return;
      }

      setTasks(data ?? []);
    } catch (err: any) {
      console.error(err);
      setError("Failed to load tasks");
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }

  async function markComplete(id: string) {
    setUpdatingId(id);
    try {
      const { data, error: updateError } = await supabase
        .from("tasks")
        .update({ status: "completed", updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id, status")
        .single();

      if (updateError) {
        console.error("Failed to update task:", updateError);
        alert("Failed to update task");
        return;
      }

      // Optimistically update UI: remove completed task from today's list
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err: any) {
      console.error(err);
      alert("Failed to update task");
    } finally {
      setUpdatingId(null);
    }
  }

  useEffect(() => {
    fetchTasks();
    // Optionally refresh every X minutes:
    // const id = setInterval(fetchTasks, 1000 * 60 * 5);
    // return () => clearInterval(id);
  }, []);

  if (loading) return <div>Loading tasks...</div>;
  if (error) return <div style={{ color: "red" }}>{error}</div>;

  return (
    <main style={{ padding: "1.5rem" }}>
      <h1>Today&apos;s Tasks</h1>
      {tasks.length === 0 && <p>No tasks due today 🎉</p>}

      {tasks.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "8px" }}>Title</th>
              <th style={{ textAlign: "left", padding: "8px" }}>Type</th>
              <th style={{ textAlign: "left", padding: "8px" }}>Application</th>
              <th style={{ textAlign: "left", padding: "8px" }}>Due At</th>
              <th style={{ textAlign: "left", padding: "8px" }}>Status</th>
              <th style={{ textAlign: "left", padding: "8px" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id} style={{ borderTop: "1px solid #eee" }}>
                <td style={{ padding: "8px" }}>{t.title}</td>
                <td style={{ padding: "8px" }}>{t.type}</td>
                <td style={{ padding: "8px", fontFamily: "monospace" }}>
                  {t.application_id}
                </td>
                <td style={{ padding: "8px" }}>
                  {new Date(t.due_at).toLocaleString()}
                </td>
                <td style={{ padding: "8px" }}>{t.status}</td>
                <td style={{ padding: "8px" }}>
                  {t.status !== "completed" && (
                    <button
                      onClick={() => markComplete(t.id)}
                      disabled={updatingId === t.id}
                    >
                      {updatingId === t.id ? "Updating..." : "Mark Complete"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
