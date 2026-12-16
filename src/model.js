// Every prompt runs on 6.2 Instant. ChatGPT's picker is one "Power" slider that
// spans models and effort levels; its lowest stop is "6.2 Sol Instant".
// There is deliberately no override, and the check fails closed: no prompt is
// sent unless the picker confirms the model.
export const REQUIRED_LABEL = "6.2 Sol Instant";
const MODEL_ITEM = "GPT-6.2 Sol";

const normalize = (text) => String(text).replace(/[\s/]+/g, " ").trim();

export const isRequiredModel = (text) => normalize(text) === REQUIRED_LABEL;

export async function ensureModel(page, { attempts = 10, delayMs = 200 } = {}) {
  // The button's accessible name is stable; its visible text is the current level.
  const button = page.getByRole("button", { name: "Select ChatGPT model" });
  const header = page.locator('[role="menuitem"]').first();
  let seen = "nothing";

  async function open() {
    if (!(await header.isVisible())) await button.click({ timeout: 15000 });
    await header.waitFor({ state: "visible", timeout: 10000 });
  }
  async function lowest() {
    await page.locator('[role="slider"]').first().focus({ timeout: 10000 });
    await page.keyboard.press("Home");
    for (let i = 0; i < attempts; i++) {
      seen = normalize(await header.innerText());
      if (isRequiredModel(seen)) return true;
      await page.waitForTimeout(delayMs);
    }
    return false;
  }

  try {
    await open();
    let ok = await lowest();
    if (!ok) {
      // Fallback: the slider is pinned to another model. Pick ours in the list
      // (hidden until the header is clicked), then move the slider again.
      await header.click({ timeout: 10000 });
      await page.getByRole("menuitemradio", { name: MODEL_ITEM }).click({ timeout: 10000 });
      await open();
      ok = await lowest();
    }
    if (ok) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(delayMs);
      seen = normalize(await button.innerText());
      if (/\bInstant\b/.test(seen)) return REQUIRED_LABEL;
    }
  } catch (e) {
    seen = `${seen} (${String(e.message || e).split("\n")[0]})`;
  }
  throw new Error(`Could not select ${REQUIRED_LABEL}; nothing was sent. Picker showed: ${seen}. The ChatGPT UI may have changed.`);
}
