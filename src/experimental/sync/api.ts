// Appels au cœur Rust pour la synchro expérimentale (gardés à part de `src/api`
// pour pouvoir retirer la fonction d'un bloc).
import { invoke } from "@tauri-apps/api/core";

export type TransportConfig =
  | { kind: "folder"; path: string }
  | { kind: "webdav"; url: string; username: string; password: string };

export type TransportView = { kind: "folder"; path: string } | { kind: "webdav"; url: string; username: string };

export interface SyncConflict {
  at: number;
  table: string;
  label: string;
  kept: "local" | "remote";
  other: string;
}

export interface SyncStatus {
  enabled: boolean;
  deviceId: string;
  deviceName: string;
  spaceId: string | null;
  transport: TransportView | null;
  intervalMinutes: number;
  lastSync: number | null;
  lastError: string | null;
  conflicts: SyncConflict[];
}

export interface SpaceMeta {
  id: string;
  name: string;
  createdAt: number;
}

export interface DeviceInfo {
  id: string;
  name: string;
  lastSync: number;
  platform: string;
}

export interface SyncReport {
  sent: number;
  received: number;
  conflicts: number;
  files: number;
  pages: string[];
  at: number;
}

export const syncApi = {
  status: () => invoke<SyncStatus>("sync_status"),
  probe: (transport: TransportConfig) => invoke<SpaceMeta[]>("sync_probe", { transport }),
  setup: (transport: TransportConfig, passphrase: string, join: string | null, deviceName: string | null) =>
    invoke<SyncStatus>("sync_setup", { transport, passphrase, join, deviceName }),
  disable: () => invoke<void>("sync_disable"),
  options: (intervalMinutes: number | null, deviceName: string | null) =>
    invoke<SyncStatus>("sync_options", { intervalMinutes, deviceName }),
  now: () => invoke<SyncReport>("sync_now"),
  devices: () => invoke<DeviceInfo[]>("sync_devices"),
  clearConflicts: () => invoke<void>("sync_clear_conflicts"),
};
