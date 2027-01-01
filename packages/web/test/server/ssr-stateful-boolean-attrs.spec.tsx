import { renderToString } from "@solidjs/web";

describe("SSR stateful boolean attributes", () => {
  test.each([0, NaN, ""])("omits a falsy checked value (%s)", async value => {
    const flag = () => value as unknown as boolean;
    const props = { checked: flag() };
    const html = await renderToString(() => (
      <div>
        <input type="checkbox" checked={flag()} />
        <input type="checkbox" {...props} />
        <input type="checkbox" {...{ checked: true }} checked={flag()} />
        <input type="checkbox" checked={true} />
        <x-flag checked={flag()} />
        <x-flag {...props} />
      </div>
    ));
    const inputs = html.match(/<input[^>]*>/g);
    expect(inputs).toHaveLength(4);
    expect(inputs?.slice(0, 3).every(input => !/\bchecked\b/.test(input))).toBe(true);
    expect(inputs?.[3]).toMatch(/\bchecked\b/);
    const custom = html.match(/<x-flag[^>]*>/g);
    expect(custom).toHaveLength(2);
    expect(custom?.every(tag => /\bchecked\b/.test(tag))).toBe(true);
  });

  test("keeps literal falsy bindings absent and boolean shorthand present", async () => {
    const html = await renderToString(() => (
      <div>
        <input type="checkbox" checked={0 as unknown as boolean} />
        <input type="checkbox" checked />
        <video muted={0 as unknown as boolean} />
        <option selected={0 as unknown as boolean}>No</option>
      </div>
    ));
    const inputs = html.match(/<input[^>]*>/g);
    expect(inputs).toHaveLength(2);
    expect(inputs?.[0]).not.toMatch(/\bchecked\b/);
    expect(inputs?.[1]).toMatch(/\bchecked\b/);
    expect(html).not.toMatch(/<video[^>]*\bmuted\b|<option[^>]*\bselected\b/);
  });
});
