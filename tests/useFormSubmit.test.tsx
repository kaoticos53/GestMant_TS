// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { useFormSubmit } from "@/hooks/use-form-submit";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("useFormSubmit", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  test("transiciona idle -> submitting -> error / idle sin estados inconsistentes", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let api!: ReturnType<typeof useFormSubmit>;

    function Harness() {
      api = useFormSubmit();
      return null;
    }

    await act(async () => {
      root.render(<Harness />);
    });
    expect(api.state).toEqual({ status: "idle" });
    expect(api.busy).toBe(false);
    expect(api.error).toBeNull();

    await act(async () => {
      api.setError("Campo requerido");
    });
    expect(api.state).toEqual({ status: "error", message: "Campo requerido" });
    expect(api.busy).toBe(false);
    expect(api.error).toBe("Campo requerido");

    await act(async () => {
      await api.submit(async () => {
        throw new Error("Fallo de red");
      });
    });
    expect(api.state).toEqual({ status: "error", message: "Fallo de red" });
    expect(api.busy).toBe(false);

    let value: number | undefined;
    await act(async () => {
      value = await api.submit(async () => 42);
    });
    expect(value).toBe(42);
    expect(api.state).toEqual({ status: "idle" });
    expect(api.error).toBeNull();

    await act(async () => {
      root.unmount();
    });
  });
});
