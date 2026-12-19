/**
 * @jsxImportSource @solidjs/web
 */
import { bench } from "vitest";
import { omit } from "solid-js";
import { renderToString } from "@solidjs/web";

const cards = Array.from({ length: 1000 }, (_, i) => ({
  id: `item-${i}`,
  title: "Example",
  size: "md",
  class: "primary"
}));

function Card(props: (typeof cards)[number]) {
  const rest = omit(props, "class", "size");
  return <div {...rest} data-size={props.size} data-slot="card" class={`card ${props.class}`} />;
}

bench("single omit spread: 1000 cards (renderToString)", () => {
  renderToString(() => cards.map(Card));
});
