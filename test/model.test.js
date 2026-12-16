import test from "node:test";
import assert from "node:assert/strict";
import { ensureModel, isRequiredModel, REQUIRED_LABEL } from "../src/model.js";

// Minimal fake of the picker. `pinned` mimics a slider that cannot leave the
// selected model until it is chosen from the list.
function fakePage({ model = "6.2 Sol", power = "High", sliderWorks = true, pinned = false } = {}) {
  const state = { model, power, open: false, pinned, clicks: [] };
  const header = {
    isVisible: async () => state.open,
    waitFor: async () => {},
    click: async () => state.clicks.push("header"),
    innerText: async () => `${state.model}\n${state.power}`,
  };
  return {
    state,
    getByRole(role, { name }) {
      return {
        innerText: async () => state.power,
        click: async () => {
          state.clicks.push(name);
          if (role === "button") state.open = true;
          else Object.assign(state, { model: name.replace(/^GPT-/, ""), pinned: false });
        },
      };
    },
    locator(selector) {
      if (selector.includes("menuitem")) return { first: () => header };
      return { first: () => ({ focus: async () => {} }) };
    },
    keyboard: {
      press: async (key) => {
        if (key === "Escape") state.open = false;
        if (key !== "Home" || !sliderWorks) return;
        state.power = "Instant";
        if (!state.pinned) state.model = "6.2 Sol";
      },
    },
    waitForTimeout: async () => {},
  };
}

const quick = { attempts: 2, delayMs: 0 };

test("accepts only 6.2 Sol at Instant", () => {
  assert.equal(isRequiredModel("6.2 Sol\nInstant"), true);
  assert.equal(isRequiredModel("6.2 Sol / Instant"), true);
  assert.equal(isRequiredModel("6.2 Sol High"), false);
  assert.equal(isRequiredModel("6.3 Astra Instant"), false);
});

test("moves the slider to the lowest stop, even from another model", async () => {
  const page = fakePage({ model: "6.3 Astra", power: "Medium" });
  assert.equal(await ensureModel(page, quick), REQUIRED_LABEL);
  assert.equal(page.state.power, "Instant");
  assert.equal(page.state.model, "6.2 Sol");
});

test("falls back to the model list when the slider is pinned", async () => {
  const page = fakePage({ model: "6.3 Astra", pinned: true });
  assert.equal(await ensureModel(page, quick), REQUIRED_LABEL);
  assert.ok(page.state.clicks.includes("GPT-6.2 Sol"));
});

test("fails closed when Instant cannot be confirmed", async () => {
  await assert.rejects(ensureModel(fakePage({ sliderWorks: false }), quick), /nothing was sent/);
});
