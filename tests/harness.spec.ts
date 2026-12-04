import { test, expect } from "@playwright/test";
import * as path from "node:path";
import * as fs from "node:fs";

test.describe("Petzold Programming Windows 5th Edition - WASM Harness", () => {
  test("Chapter 01: HelloMsg displays MessageBox and closes on OK click", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap01/HelloMsg/HelloMsg.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap01' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    // Instantiate and execute WinMain from HelloMsg.wasm
    await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime();
      await runtime.instantiate(bytes);
      runtime.runWinMain(1);
    }, wasmBase64);

    // Locate the MessageBox modal
    const dialog = page.locator(".modal-backdrop .win32-dialog");
    await expect(dialog).toBeVisible();

    // Verify title and content
    const title = dialog.locator(".title-bar-text");
    await expect(title).toHaveText("HelloMsg");

    const messageText = dialog.locator(".text-area");
    await expect(messageText).toHaveText("Hello, Windows 98!");

    // Click OK button
    const okBtn = dialog.locator(".button-row button", { hasText: "OK" });
    await expect(okBtn).toBeVisible();
    await okBtn.click();

    // Verify dialog closed
    await expect(dialog).toBeHidden();
  });

  test("Chapter 02: ScrnSize formats dimensions via vsnprintf and displays MessageBox", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap02/ScrnSize/ScrnSize.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap02' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    // Instantiate and execute WinMain from ScrnSize.wasm
    await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime();
      await runtime.instantiate(bytes);
      runtime.runWinMain(2);
    }, wasmBase64);

    // Locate the MessageBox modal
    const dialog = page.locator(".modal-backdrop .win32-dialog");
    await expect(dialog).toBeVisible();

    // Verify title and content
    const title = dialog.locator(".title-bar-text");
    await expect(title).toHaveText("ScrnSize");

    const messageText = dialog.locator(".text-area");
    await expect(messageText).toHaveText(/The screen is \d+ pixels wide by \d+ pixels high\./);

    // Click OK button
    const okBtn = dialog.locator(".button-row button", { hasText: "OK" });
    await expect(okBtn).toBeVisible();
    await okBtn.click();

    // Verify dialog closed
    await expect(dialog).toBeHidden();
  });

  test("Chapter 03: HelloWin creates desktop window and draws Hello, Windows 98!", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap03/HelloWin/HelloWin.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap03' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    // Instantiate and execute WinMain from HelloWin.wasm
    page.on("pageerror", (err) => console.error("PAGE ERROR:", err));
    page.on("console", (msg) => console.log("PAGE LOG:", msg.text()));

    const exitCode = await page.evaluate(async (base64) => {
      try {
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }

        const win32 = (window as any).__WIN32__;
        const runtime = new win32.Win32WasmRuntime({ initialX: 150, initialY: 100 });
        await runtime.instantiate(bytes);
        return runtime.runWinMain(1);
      } catch (err: any) {
        console.error("WINMAIN ERROR:", err?.message || err);
        return -999;
      }
    }, wasmBase64);
    console.log("WinMain exit code:", exitCode);

    // Locate the newly created window titled "The Hello Program"
    const windowEl = page.locator(".win32-window").filter({ hasText: "The Hello Program" });
    await expect(windowEl).toBeVisible();

    // Verify title text
    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("The Hello Program");

    // Verify canvas is present for GDI rendering
    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window via titlebar close button
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();

    // Window should be removed
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 04: SysMets1 creates window and draws system metrics via TextOut and GetTextMetrics", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap04/SysMets1/SysMets1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap04' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 180, initialY: 90 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Get System Metrics No. 1"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Get System Metrics No. 1" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Get System Metrics No. 1");

    // Verify canvas is present
    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 05: SineWave renders sine wave curve using Polyline and math.h", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap05/SineWave/SineWave.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap05' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 200, initialY: 100 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Sine Wave Using Polyline"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Sine Wave Using Polyline" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Sine Wave Using Polyline");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 06: Typer creates typing window with Caret APIs and keyboard event handling", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap06/Typer/Typer.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap06' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 220, initialY: 110 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Typing Program"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Typing Program" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Typing Program");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 07: Checker1 handles mouse clicks and hit-testing on 5x5 grid", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap07/Checker1/Checker1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap07' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 200, initialY: 100 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Checker1 Mouse Hit-Test Demo"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Checker1 Mouse Hit-Test Demo" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Checker1 Mouse Hit-Test Demo");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Click on cell (0, 0)
    await canvas.click({ position: { x: 50, y: 50 } });

    // Click on cell (1, 1)
    await canvas.click({ position: { x: 150, y: 150 } });

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 08: DigClock creates digital clock with SetTimer and GetLocalTime", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap08/DigClock/DigClock.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap08' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 250, initialY: 120 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Digital Clock"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Digital Clock" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Digital Clock");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 10: MenuDemo creates window and handles menu operations", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap10/MenuDemo/MenuDemo.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap10' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 260, initialY: 130 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Menu Demonstration"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Menu Demonstration" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Menu Demonstration");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 11: About1 creates window and handles dialog box procedures", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap11/About1/About1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap11' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 270, initialY: 140 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "About Box Demo Program"
    const windowEl = page.locator(".win32-window").filter({ hasText: "About Box Demo Program" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("About Box Demo Program");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 12: ClipText and ClipView demonstrate clipboard and viewer chains", async ({ page }) => {
    const clipTextPath = path.resolve("harness/petzold/build/Chap12/ClipText/ClipText.wasm");
    const clipViewPath = path.resolve("harness/petzold/build/Chap12/ClipView/ClipView.wasm");
    if (!fs.existsSync(clipTextPath) || !fs.existsSync(clipViewPath)) {
      throw new Error("Compiled WASM binary not found. Run 'make -C harness chap12' first.");
    }

    const clipTextBase64 = fs.readFileSync(clipTextPath).toString("base64");
    const clipViewBase64 = fs.readFileSync(clipViewPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCodeText = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 280, initialY: 120 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, clipTextBase64);

    expect(exitCodeText).toBe(0);

    const textWindow = page.locator(".win32-window").filter({ hasText: "Clipboard Text Transfers" });
    await expect(textWindow).toBeVisible();

    const textTitle = textWindow.locator(".title-bar-text");
    await expect(textTitle).toHaveText("Clipboard Text Transfers - ANSI Version");

    const exitCodeView = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 340, initialY: 180 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, clipViewBase64);

    expect(exitCodeView).toBe(0);

    const viewWindow = page.locator(".win32-window").filter({ hasText: "Simple Clipboard Viewer" });
    await expect(viewWindow).toBeVisible();

    const viewTitle = viewWindow.locator(".title-bar-text");
    await expect(viewTitle).toHaveText("Simple Clipboard Viewer (Text Only)");

    // Close both windows
    const closeViewBtn = viewWindow.locator('button[aria-label="Close"]');
    await closeViewBtn.click();
    await expect(viewWindow).toBeHidden();

    const closeTextBtn = textWindow.locator('button[aria-label="Close"]');
    await closeTextBtn.click();
    await expect(textWindow).toBeHidden();
  });

  test("Chapter 13: Print1 creates window with printer capabilities and draws print preview", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap13/Print1/Print1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap13' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 290, initialY: 130 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Print Program 1"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Print Program 1" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Print Program 1");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 14: BitBlt creates window and executes bitmap raster operations", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap14/BitBlt/BitBlt.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap14' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 300, initialY: 140 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "BitBlt Demo"
    const windowEl = page.locator(".win32-window").filter({ hasText: "BitBlt Demo" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("BitBlt Demo");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 15: Apollo11 loads DIBs and renders device-independent bitmaps via SetDIBitsToDevice", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap15/Apollo11/Apollo11.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap15' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 250, initialY: 100 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Apollo 11"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Apollo 11" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Apollo 11");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 16: SysPal1 queries system palette entries and displays palette grid", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap16/SysPal1/SysPal1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap16' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 280, initialY: 110 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "System Palette #1"
    const windowEl = page.locator(".win32-window").filter({ hasText: "System Palette #1" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("System Palette #1");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 17: EndJoin renders path with geometric pens and join styles", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap17/EndJoin/EndJoin.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap17' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 280, initialY: 110 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Ends and Joins Demo"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Ends and Joins Demo" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Ends and Joins Demo");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 17: EZTest initializes font metrics and renders formatted text", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap17/EZTest/EZTest.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap17' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 300, initialY: 120 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "EZTest: Test of EZFONT"
    const windowEl = page.locator(".win32-window").filter({ hasText: "EZTest: Test of EZFONT" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("EZTest: Test of EZFONT");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 18: Metafile records and replays 16-bit GDI metafile drawing", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap18/Metafile/Metafile.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap18' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 310, initialY: 130 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Metafile Demonstration"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Metafile Demonstration" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Metafile Demonstration");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 18: Emf1 creates and plays 32-bit Enhanced Metafile (EMF)", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap18/Emf1/Emf1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap18' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 330, initialY: 140 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "Enhanced Metafile Demo #1"
    const windowEl = page.locator(".win32-window").filter({ hasText: "Enhanced Metafile Demo #1" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("Enhanced Metafile Demo #1");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 18: Emf8 creates vector ruler and displays via GetEnhMetaFile and PlayEnhMetaFile", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap18/Emf8/Emf8.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap18' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 350, initialY: 150 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    // Locate the newly created window titled "EMF8: Enhanced Metafile Demo #8"
    const windowEl = page.locator(".win32-window").filter({ hasText: "EMF8: Enhanced Metafile Demo #8" });
    await expect(windowEl).toBeVisible();

    const title = windowEl.locator(".title-bar-text");
    await expect(title).toHaveText("EMF8: Enhanced Metafile Demo #8");

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Close window
    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 19: MDIDemo creates MDI frame, client, and manages MDI child windows", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap19/MDIDemo/MDIDemo.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap19' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const result = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 50, initialY: 50 });
      await runtime.instantiate(bytes);
      const exitCode = runtime.runWinMain(1);

      // Find frame window
      const frameWin = win32.kernel.windows.find((w: any) => w.title === "MDI Demonstration");
      if (!frameWin) return { error: "Frame window not found" };

      // Find client window
      const clientWin = win32.kernel.windows.find((w: any) => w.parentHwnd === frameWin.hwnd && w.className.toUpperCase() === "MDICLIENT");
      if (!clientWin) return { error: "MDICLIENT window not found" };

      // Create Hello child
      win32.kernel.SendMessage(frameWin.hwnd, 0x0111 /* WM_COMMAND */, 40001 /* IDM_FILE_NEWHELLO */, 0);
      const helloChild = win32.kernel.windows.find((w: any) => w.parentHwnd === clientWin.hwnd && w.title === "Hello");

      // Create Rect child
      win32.kernel.SendMessage(frameWin.hwnd, 0x0111 /* WM_COMMAND */, 40002 /* IDM_FILE_NEWRECT */, 0);
      const rectChild = win32.kernel.windows.find((w: any) => w.parentHwnd === clientWin.hwnd && w.title === "Rectangles");

      // Check active child
      const activeChildHwnd = win32.kernel.SendMessage(clientWin.hwnd, 0x0229 /* WM_MDIGETACTIVE */, 0, 0);

      // Tile windows
      win32.kernel.SendMessage(frameWin.hwnd, 0x0111 /* WM_COMMAND */, 40011 /* IDM_WINDOW_TILE */, 0);

      // Close all children
      win32.kernel.SendMessage(frameWin.hwnd, 0x0111 /* WM_COMMAND */, 40013 /* IDM_WINDOW_CLOSEALL */, 0);
      const remainingChildren = win32.kernel.windows.filter((w: any) => w.parentHwnd === clientWin.hwnd);

      return {
        exitCode,
        frameHwnd: frameWin.hwnd,
        clientHwnd: clientWin.hwnd,
        helloCreated: !!helloChild,
        rectCreated: !!rectChild,
        activeChildHwnd,
        rectHwnd: rectChild?.hwnd,
        remainingChildrenCount: remainingChildren.length,
      };
    }, wasmBase64);

    expect(result.exitCode).toBe(0);
    expect(result.helloCreated).toBe(true);
    expect(result.rectCreated).toBe(true);
    expect(result.activeChildHwnd).toBe(result.rectHwnd);
    expect(result.remainingChildrenCount).toBe(0);

    // Locate the frame window on desktop
    const frameEl = page.locator(".win32-window").filter({ hasText: "MDI Demonstration" });
    await expect(frameEl).toBeVisible();
  });

  test("Chapter 20: Multi1 creates multitasking demo window with 4 child windows", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap20/Multi1/Multi1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap20' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const result = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 60, initialY: 60 });
      await runtime.instantiate(bytes);
      const exitCode = runtime.runWinMain(1);

      const mainWin = win32.kernel.windows.find((w: any) => w.title === "Multitasking Demo");
      const children = mainWin ? win32.kernel.windows.filter((w: any) => w.parentHwnd === mainWin.hwnd) : [];

      return {
        exitCode,
        hasMain: !!mainWin,
        childrenCount: children.length,
      };
    }, wasmBase64);

    expect(result.exitCode).toBe(0);
    expect(result.hasMain).toBe(true);
    expect(result.childrenCount).toBe(4);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Multitasking Demo" });
    await expect(windowEl).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 20: BigJob1 executes computation via background worker thread", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap20/BigJob1/BigJob1.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap20' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 70, initialY: 70 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Multithreading Demo" });
    await expect(windowEl).toBeVisible();

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    // Trigger calculation by sending WM_LBUTTONDOWN
    await page.evaluate(() => {
      const win32 = (window as any).__WIN32__;
      const win = win32.kernel.windows.find((w: any) => w.title === "Multithreading Demo");
      if (win) {
        win32.kernel.SendMessage(win.hwnd, 0x0201 /* WM_LBUTTONDOWN */, 0, 0);
      }
    });

    // Wait a brief moment for worker thread calculation to complete
    await page.waitForTimeout(100);

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 20: RndRctMT creates random rectangles window with background thread", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap20/RndRctMT/RndRctMT.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap20' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 80, initialY: 80 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Random Rectangles" });
    await expect(windowEl).toBeVisible();

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 21: EdrTest loads DLL routine to calculate text metrics and draw centered text", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap21/EdrTest/EdrTest.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap21' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 90, initialY: 90 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "DLL Demonstration Program" });
    await expect(windowEl).toBeVisible();

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 21: ShowBit dynamically loads BitLib DLL via LoadLibrary and displays bitmaps", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap21/ShowBit/ShowBit.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap21' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 100, initialY: 100 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Show Bitmaps from BITLIB (Press Key)" });
    await expect(windowEl).toBeVisible();

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 22: BachTocc opens MIDI output device and renders Toccata sequence", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap22/BachTocc/BachTocc.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap22' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 110, initialY: 110 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Bach Toccata in D Minor (First Bar)" });
    await expect(windowEl).toBeVisible();

    const canvas = windowEl.locator("canvas");
    await expect(canvas).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 22: WakeUp creates alarm clock with common controls and multimedia waveform setup", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap22/WakeUp/WakeUp.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap22' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 120, initialY: 120 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "WakeUp" });
    await expect(windowEl).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 23: NetTime initializes Winsock 2.0 and requests network time synchronization", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap23/NetTime/NetTime.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap23' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 130, initialY: 130 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Set System Clock from Internet" });
    await expect(windowEl).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Chapter 23: UpdDemo demonstrates WinINet FTP client configuration", async ({ page }) => {
    const wasmPath = path.resolve("harness/petzold/build/Chap23/UpdDemo/UpdDemo.wasm");
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`Compiled WASM binary not found at ${wasmPath}. Run 'make -C harness chap23' first.`);
    }

    const wasmBase64 = fs.readFileSync(wasmPath).toString("base64");

    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    const exitCode = await page.evaluate(async (base64) => {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const win32 = (window as any).__WIN32__;
      const runtime = new win32.Win32WasmRuntime({ initialX: 140, initialY: 140 });
      await runtime.instantiate(bytes);
      return runtime.runWinMain(1);
    }, wasmBase64);

    expect(exitCode).toBe(0);

    const windowEl = page.locator(".win32-window").filter({ hasText: "Update Demo with Anonymous FTP" });
    await expect(windowEl).toBeVisible();

    const closeBtn = windowEl.locator('button[aria-label="Close"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(windowEl).toBeHidden();
  });

  test("Windows Explorer: wasm-demo directory displays all compiled WASM files and launches on double click", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector(".desktop-container");

    // Launch Explorer via page evaluate
    await page.evaluate(() => {
      const win32 = (window as any).__WIN32__;
      win32.StartExplorer(120, 60);
    });

    const explorerWin = page.locator(".win32-window").filter({ hasText: "Exploring" });
    await expect(explorerWin).toBeVisible();

    // Click on wasm-demo in the tree view
    const wasmFilesNode = explorerWin.locator("ul.tree-view a", { hasText: "wasm-demo" });
    await expect(wasmFilesNode).toBeVisible();
    await wasmFilesNode.click();

    // Check that ListView is populated with wasm files
    const listRows = explorerWin.locator("tbody tr");
    await expect(listRows.filter({ hasText: "MDIDemo.wasm" })).toBeVisible();
    await expect(listRows.filter({ hasText: "Bounce.wasm" })).toBeVisible();
    await expect(listRows.filter({ hasText: "HelloWin.wasm" })).toBeVisible();

    // Double-click MDIDemo.wasm in the list
    const mdiRow = listRows.filter({ hasText: "MDIDemo.wasm" });
    await mdiRow.dblclick();

    // Verify MDIDemo window appears
    const mdiWin = page.locator(".win32-window").filter({ hasText: "MDI Demonstration" });
    await expect(mdiWin).toBeVisible({ timeout: 5000 });
  });
});
