import { useApp } from "./app";
import { openJournal } from "./journal";
import { targetOf } from "./snooze";
import { showCarnet } from "./windowChrome";

/** Clic sur une notification : montre la tâche, l'événement ou la fiche qu'elle annonce. */
export async function openReminder(key: string) {
  await showCarnet();
  const { kind, id, when } = targetOf(key);
  const { setView, openPage } = useApp.getState();
  if (kind === "t") setView({ kind: "tasks", id });
  else if (kind === "e" && id.startsWith("base:")) openPage(id.split(":")[1]);
  else if (kind === "e") setView({ kind: "calendar", event: { id, start: when } });
  else if (kind === "d") setView({ kind: "tasks" });
  else if (kind === "j") void openJournal();
}
