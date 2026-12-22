import { afterEach, describe, expect, it, vi } from "vitest";
import { safeFetch } from "./fetchPage.js";

// IP literals keep these tests free of DNS lookups.
describe("safeFetch redirects", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never requests a private redirect target", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(safeFetch("http://93.184.216.34/")).rejects.toThrow("Private");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("follows a public redirect and reports the final URL", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/next" } }))
      .mockResolvedValueOnce(new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const result = await safeFetch("http://93.184.216.34/");
    expect(result.url).toBe("http://93.184.216.34/next");
    expect(await result.response.text()).toBe("ok");
  });
});
