// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";

function Harness({
  value,
  delayMs,
  onValue,
}: {
  value: string;
  delayMs?: number;
  onValue: (next: string) => void;
}) {
  const debounced = useDebouncedSearch(value, delayMs);
  onValue(debounced);
  return null;
}

describe("useDebouncedSearch", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  test("aplica debounce al texto recortado y limpia inmediatamente cuando queda vacío", async () => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let latest = "";

    await act(async () => {
      root.render(<Harness value="" delayMs={160} onValue={(v) => (latest = v)} />);
    });
    expect(latest).toBe("");

    await act(async () => {
      root.render(
        <Harness value="  filtro  " delayMs={160} onValue={(v) => (latest = v)} />,
      );
    });
    expect(latest).toBe("");

    await act(async () => {
      vi.advanceTimersByTime(160);
    });
    expect(latest).toBe("filtro");

    await act(async () => {
      root.render(<Harness value="   " delayMs={160} onValue={(v) => (latest = v)} />);
    });
    expect(latest).toBe("");

    await act(async () => {
      root.unmount();
    });
  });
});
