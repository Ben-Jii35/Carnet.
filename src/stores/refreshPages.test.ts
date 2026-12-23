// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { flush, schedule } from "../components/editor/autosave";
import { useApp } from "./app";

const page = (title: string) => ({ id: "p", title, trashedAt: null }) as PageMeta;
const title = () => useApp.getState().pages[0].title;

/** Coffre factice : le titre n'y arrive qu'avec l'enregistrement. */
let stored = "";
const type = (text: string) => {
  useApp.getState().upsertPage(page(text));
  schedule("title:p", async () => void (stored = text), 400);
};

beforeEach(() => {
  stored = "Ancien";
  useApp.setState({ pages: [page(stored)] });
});
afterEach(() => vi.restoreAllMocks());

it("relire les pages garde le titre qu'on vient de taper", async () => {
  vi.spyOn(api, "pagesList").mockImplementation(async () => [page(stored)]);
  type("Nouveau");
  await useApp.getState().refreshPages();
  expect(title()).toBe("Nouveau");
  await flush("title:p");
  // Une fois écrit, le coffre fait foi : un renommage fait ailleurs s'affiche.
  stored = "Renommé ailleurs";
  await useApp.getState().refreshPages();
  expect(title()).toBe("Renommé ailleurs");
});

it("même si le titre est tapé ou écrit pendant la relecture", async () => {
  let answer = () => {};
  const slow = () =>
    vi.spyOn(api, "pagesList").mockImplementation(() => {
      const list = [page(stored)];
      return new Promise((resolve) => (answer = () => resolve(list)));
    });
  slow();
  let reading = useApp.getState().refreshPages();
  type("Tapé pendant");
  answer();
  await reading;
  expect(title()).toBe("Tapé pendant");

  reading = useApp.getState().refreshPages();
  await flush("title:p");
  answer();
  await reading;
  expect(title()).toBe("Tapé pendant");
});
