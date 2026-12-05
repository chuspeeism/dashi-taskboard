import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { taskStatusLabel, useTaskboardI18n } from "../i18n";
import { TASK_STATUSES, type Task, type TaskDraft, type TaskStatus } from "../types";

const IssueSelectionContext = createContext<{
  tasks: Task[];
  selected: ReadonlySet<string>;
  busy: boolean;
  toggle: (id: string) => void;
} | null>(null);

export function useIssueSelection() { return useContext(IssueSelectionContext); }

export function IssueSelectionProvider({ scope, tasks, visibleTasks, onUpdate, children }: {
  scope: string;
  tasks: Task[];
  visibleTasks: Task[];
  onUpdate: (task: Task, changes: Partial<TaskDraft>) => Promise<Task>;
  children: ReactNode;
}) {
  const { language, text } = useTaskboardI18n();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => setSelected(new Set()), [scope]);
  const selectedTasks = tasks.filter((task) => selected.has(task.id));
  const value = useMemo(() => ({ tasks, selected, busy, toggle: (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  } }), [tasks, selected, busy]);

  async function changeStatus(status: TaskStatus) {
    setBusy(true);
    try {
      for (const task of selectedTasks) {
        if (task.status !== status) await onUpdate(task, { status });
        setSelected((current) => {
          const next = new Set(current); next.delete(task.id); return next;
        });
      }
    } catch {
      // The existing update path displays the error; unfinished items stay selected.
    } finally { setBusy(false); }
  }

  return <IssueSelectionContext.Provider value={value}>
    {children}
    {selectedTasks.length > 0 && <div className="issue-bulk-toolbar" role="toolbar" aria-label={text("批量操作", "Bulk actions")}>
      <strong>{text(`已选 ${selectedTasks.length} 项`, `${selectedTasks.length} selected`)}</strong>
      <button type="button" disabled={busy} onClick={() => setSelected(new Set(visibleTasks.map((task) => task.id)))}>{text("全选当前结果", "Select all results")}</button>
      <label>{text("修改状态", "Change status")} <select aria-label={text("批量修改状态", "Change selected issue status")} disabled={busy} value="" onChange={(event) => void changeStatus(event.target.value as TaskStatus)}>
        <option value="" disabled>{busy ? text("更新中…", "Updating…") : text("选择状态…", "Choose status…")}</option>
        {TASK_STATUSES.map((status) => <option key={status} value={status}>{taskStatusLabel(language, status)}</option>)}
      </select></label>
      <button type="button" disabled={busy} onClick={() => setSelected(new Set())}>{text("取消选择", "Clear selection")}</button>
    </div>}
  </IssueSelectionContext.Provider>;
}

export function IssueCheckbox({ task }: { task: Task }) {
  const selection = useIssueSelection();
  const { text } = useTaskboardI18n();
  if (!selection) return null;
  return <input className="issue-select-checkbox" type="checkbox"
    aria-label={text(`选择 ${task.externalKey ?? task.identifier}`, `Select ${task.externalKey ?? task.identifier}`)}
    checked={selection.selected.has(task.id)} disabled={selection.busy}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}
    onChange={() => selection.toggle(task.id)} />;
}
