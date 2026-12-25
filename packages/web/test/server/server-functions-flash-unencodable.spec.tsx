/**
 * A no-JS outcome JSON cannot encode degrades to the outcome flag (#3137).
 *
 * Runs against the built bundles like the other server-function specs.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { respond } from "@solidjs/web";
import {
  FLASH_COOKIE,
  decodeFlashCookie,
  handleServerFunctionRequest,
  registerServerFunction
} from "@solidjs/web/server-functions/server";

const RequestContext = Symbol.for("solid.RequestContext");

beforeAll(() => {
  (globalThis as any)[RequestContext] = new AsyncLocalStorage();
  (globalThis as any).__SOLID_SECRET__ = "flash-unencodable-spec-key";
});

afterAll(() => {
  delete (globalThis as any)[RequestContext];
  delete (globalThis as any).__SOLID_SECRET__;
});

function post(id: string) {
  return handleServerFunctionRequest(
    new Request(`https://app.example/_server/${id}`, {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": "same-origin",
        "Sec-Fetch-Mode": "navigate",
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: "https://app.example/todos"
      },
      body: "title=Milk"
    })
  );
}

function flashed(response: Response) {
  const cookie = response.headers
    .getSetCookie()
    .find(entry => entry.startsWith(`${FLASH_COOKIE}=`));
  return cookie ? decodeFlashCookie(cookie.split(";")[0]) : undefined;
}

describe("a no-JS outcome JSON cannot encode", () => {
  it("flashes a returned bigint as a success, keeping the input", async () => {
    registerServerFunction("flash-unencodable-returned", async () => ({ id: 7n }));

    const response = await post("flash-unencodable-returned");

    expect(response.status).toBe(303);
    const submission = await flashed(response);
    expect(submission).toMatchObject({
      url: "/_server/flash-unencodable-returned",
      result: true,
      error: undefined,
      truncated: true
    });
    expect(submission!.input[0].get("title")).toBe("Milk");
  });

  it("flashes a thrown respond() with a bigint as an error, keeping the input", async () => {
    registerServerFunction("flash-unencodable-thrown", async () => {
      throw respond({ seen: 7n }, { status: 400 });
    });

    const response = await post("flash-unencodable-thrown");

    expect(response.status).toBe(303);
    const submission = await flashed(response);
    expect(submission).toMatchObject({
      url: "/_server/flash-unencodable-thrown",
      result: undefined,
      error: true,
      truncated: true
    });
    expect(submission!.input[0].get("title")).toBe("Milk");
  });
});
