// Polices d'Excalidraw servies par l'application (voir vite.config.ts) : aucun accès réseau.
// À importer partout où Excalidraw est utilisé.
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = `${window.location.origin}/excalidraw/`;
export {};
